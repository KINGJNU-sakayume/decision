/**
 * One device-sync pass against Life Hub (`/decision/v1/sync`, life-hub docs/P6_SYNC.md):
 * meta → (if the server moved) download + merge → conditional PUT (`If-Match: "<version>"`, or `If-None-Match: *` for
 * the first write) → on 412 start over, at most 3 times. The Hub only judges versions; merging is ours (syncDoc.ts).
 *
 * A lost PUT response is harmless: the next pass downloads that version, the merge finds nothing new, nothing is sent.
 */
import type { DecisionDB } from '../domain/schema';
import type { Ctx } from '../domain/util';
import type { MergeItem } from '../domain/importMerge';
import { LifeHubError, hex, readJson, scopedRequest, type Deps } from './remote';
import { buildSyncDoc, contentKey, mergeJournals } from './syncDoc';

const STATE_KEY = 'decision.lifehub.sync.v1';
/** Workers have 10 ms of CPU per request; elosorter's 900 KiB cap leaves room for parsing and hashing (P6 §9). */
export const MAX_SYNC_BYTES = 900 * 1024;
const MAX_ATTEMPTS = 3;

export interface SyncState {
  /** Server version this device last wrote or merged. */
  version: number;
  /** contentKey hash of the journal at that moment. */
  syncedHash: string | null;
  lastSyncAt: number | null;
  /** Bytes of the last document sent or received. */
  bytes: number;
  /** Stop syncing until the owner acts. */
  halt: 'too_large' | 'invalid_remote' | null;
  /** Items the last merge refused (kept as they are here). */
  rejected: MergeItem[];
}
const EMPTY: SyncState = { version: 0, syncedHash: null, lastSyncAt: null, bytes: 0, halt: null, rejected: [] };
export const readSyncState = (deps: Pick<Deps, 'storage'>): SyncState => ({ ...EMPTY, ...(readJson<SyncState>(deps.storage, STATE_KEY) ?? {}) });
const writeState = (deps: Pick<Deps, 'storage'>, s: SyncState) => deps.storage.setItem(STATE_KEY, JSON.stringify(s));
export const resetSyncState = (deps: Pick<Deps, 'storage'>) => deps.storage.removeItem(STATE_KEY);

export interface SyncHost {
  /** The real workspace's journal, or null when it is not loaded (demo workspace, loading). */
  getDB(): DecisionDB | null;
  /** Save a merged journal; false when the journal changed meanwhile (the next pass merges again). */
  applyDB(db: DecisionDB, expected: DecisionDB): boolean;
  ctx: Ctx;
}
export type PassResult = 'idle' | 'pulled' | 'pushed' | 'pushed+pulled' | 'skipped' | 'halted';

const hasRecords = (db: DecisionDB) => db.forecasts.length + db.decisions.length + db.retrospectives.length > 0;
async function hashText(deps: Deps, text: string) {
  return hex(await deps.sha256(new TextEncoder().encode(text)));
}
interface Meta { version: number; sha256: string }
const isMeta = (v: unknown): v is Meta => !!v && typeof v === 'object' && Number.isInteger((v as Meta).version) && typeof (v as Meta).sha256 === 'string';

async function readMeta(deps: Deps): Promise<Meta | null> {
  const r = await scopedRequest(deps, 'sync', 'GET', '/sync/meta');
  if (r.status === 404) return null;
  if (!r.ok) throw new LifeHubError('server', `Life Hub 동기화 오류 (${r.status})`);
  const body = await r.json().catch(() => null);
  if (!isMeta(body)) throw new LifeHubError('server', 'Life Hub 응답 형식이 올바르지 않아요.');
  return body;
}

async function download(deps: Deps): Promise<{ version: number; db: DecisionDB; bytes: number } | 'invalid' | null> {
  const r = await scopedRequest(deps, 'sync', 'GET', '/sync');
  if (r.status === 404) return null;
  if (!r.ok) throw new LifeHubError('server', `Life Hub 동기화 오류 (${r.status})`);
  const body = (await r.json().catch(() => null)) as { version?: unknown; size_bytes?: unknown; doc?: { app?: unknown; version?: unknown; db?: unknown } } | null;
  if (!body || !Number.isInteger(body.version) || body.doc?.app !== 'decision' || body.doc.version !== 1) return 'invalid';
  const { DecisionDB } = await import('../domain/schema');
  const parsed = DecisionDB.safeParse(body.doc.db);
  if (!parsed.success) return 'invalid';
  return { version: body.version as number, db: parsed.data, bytes: typeof body.size_bytes === 'number' ? body.size_bytes : 0 };
}

export async function syncPass(deps: Deps, host: SyncHost): Promise<PassResult> {
  let state = readSyncState(deps);
  if (state.halt) return 'halted';
  let pulled = false;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const local = host.getDB();
    if (!local) return 'skipped';
    const localHash = await hashText(deps, contentKey(local));
    const meta = await readMeta(deps);
    if (meta && meta.version === state.version && localHash === state.syncedHash) {
      writeState(deps, ({ ...state, lastSyncAt: deps.now() }));
      return pulled ? 'pulled' : 'idle';
    }
    let current = local;
    let base = 0;
    let remoteHash: string | null = null;
    if (meta && meta.version !== state.version) {
      const remote = await download(deps);
      if (remote === 'invalid') {
        writeState(deps, ({ ...state, halt: 'invalid_remote' }));
        return 'halted';
      }
      if (remote) {
        const merged = await mergeJournals(local, remote.db, host.ctx);
        current = merged.db;
        base = remote.version;
        remoteHash = await hashText(deps, contentKey(remote.db));
        state = { ...state, rejected: merged.rejected, bytes: remote.bytes };
        if (current !== local) {
          if (!host.applyDB(current, local)) continue; // edited meanwhile: merge again
          pulled = true;
        }
      }
    } else if (meta) base = meta.version;
    const currentHash = current === local ? localHash : await hashText(deps, contentKey(current));
    // Nothing of ours to add: the server already holds this content (or there is nothing at all yet).
    if (currentHash === remoteHash || (!meta && !hasRecords(current))) {
      writeState(deps, ({ ...state, version: base, syncedHash: currentHash, lastSyncAt: deps.now() }));
      return pulled ? 'pulled' : 'idle';
    }
    const body = JSON.stringify(buildSyncDoc(current));
    const bytes = new TextEncoder().encode(body).length;
    if (bytes > MAX_SYNC_BYTES) {
      writeState(deps, ({ ...state, halt: 'too_large', bytes }));
      return 'halted';
    }
    const r = await scopedRequest(deps, 'sync', 'PUT', '/sync', {
      body,
      headers: { ...(base ? { 'If-Match': `"${base}"` } : { 'If-None-Match': '*' }), 'X-Device-Label': 'decision-web' },
    });
    if (r.status === 412) continue;
    if (r.status === 413) {
      writeState(deps, ({ ...state, halt: 'too_large', bytes }));
      return 'halted';
    }
    if (!r.ok) throw new LifeHubError('server', `Life Hub 동기화 오류 (${r.status})`);
    const written = (await r.json().catch(() => null)) as { version?: unknown } | null;
    if (!written || !Number.isInteger(written.version)) throw new LifeHubError('server', 'Life Hub 응답 형식이 올바르지 않아요.');
    writeState(deps, ({ ...state, version: written.version as number, syncedHash: currentHash, lastSyncAt: deps.now(), bytes }));
    return pulled ? 'pushed+pulled' : 'pushed';
  }
  throw new LifeHubError('server', '다른 기기와 동시에 저장하고 있어요. 잠시 뒤 다시 시도해요.');
}

/** Clears a halt after the owner dealt with it (e.g. exported and trimmed the journal). */
export function clearHalt(deps: Pick<Deps, 'storage'>) {
  writeState(deps, { ...readSyncState(deps), halt: null });
}
