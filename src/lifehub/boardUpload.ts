/**
 * When to upload the board manifest (PUT /decision/v1/board, scope decision:board). The tiles come from board.ts;
 * this module only decides whether to send now:
 * - at most once per 10 minutes (a throttled change says when to try again);
 * - not when the content (everything but `generated_at`) equals the last upload, unless that was over a day ago and
 *   this run is a daily check (app opened, tab shown), because the board marks lists the Hub received long ago as stale;
 * - never without records, and never in the demo workspace (the caller passes only the real journal);
 * - a missing board permission pauses uploads until a reconnect grants it, without dropping the token.
 * State is in localStorage: hashes and times only, no personal data.
 */
import type { DecisionDB } from '../domain/schema';
import { buildBoardTiles, hasRecords, type BoardManifest } from './board';
import { BOARD_SCOPE, LifeHubError, grantedScopes, hex, readJson, scopedRequest, type Deps } from './remote';

const KEY = 'decision.lifehub.board.v1';
export const MIN_INTERVAL_MS = 10 * 60 * 1000;
export const DAILY_MS = 24 * 60 * 60 * 1000;
export const MAX_BODY_BYTES = 64 * 1024;

export interface BoardState {
  sha: string | null;
  lastOkAt: number | null;
  lastSentAt: number | null;
  halt: 'no_scope' | null;
  /** Content the Hub refused (400/413): not sent again. */
  rejectedSha: string | null;
}
const EMPTY: BoardState = { sha: null, lastOkAt: null, lastSentAt: null, halt: null, rejectedSha: null };
export const readBoardState = (deps: Pick<Deps, 'storage'>): BoardState => ({ ...EMPTY, ...(readJson<BoardState>(deps.storage, KEY) ?? {}) });
const write = (deps: Pick<Deps, 'storage'>, patch: Partial<BoardState>) => deps.storage.setItem(KEY, JSON.stringify({ ...readBoardState(deps), ...patch }));
export const resetBoardState = (deps: Pick<Deps, 'storage'>) => deps.storage.removeItem(KEY);

export async function manifestHash(m: BoardManifest, sha256: Deps['sha256']): Promise<string> {
  const { generated_at: _skip, ...rest } = m;
  void _skip;
  return hex(await sha256(new TextEncoder().encode(JSON.stringify(rest))));
}

export type BoardResult =
  | { result: 'sent' | 'unchanged' | 'skipped' | 'rejected' | 'no_scope' }
  | { result: 'throttled'; retryAt: number };

/** One attempt. Throws LifeHubError only for network and server failures (the caller retries later). */
export async function uploadBoard(deps: Deps, db: DecisionDB, opts: { daily?: boolean } = {}): Promise<BoardResult> {
  let state = readBoardState(deps);
  if (state.halt === 'no_scope') {
    if (!grantedScopes(deps)?.includes(BOARD_SCOPE)) return { result: 'no_scope' };
    write(deps, { halt: null });
    state = readBoardState(deps);
  }
  if (!hasRecords(db)) return { result: 'skipped' };
  const now = deps.now();
  const manifest = buildBoardTiles(db, new Date(now).toISOString());
  const sha = await manifestHash(manifest, deps.sha256);
  if (sha === state.rejectedSha) return { result: 'rejected' };
  const stale = state.lastOkAt === null || now - state.lastOkAt > DAILY_MS;
  if (sha === state.sha && !(opts.daily && stale)) return { result: 'unchanged' };
  if (state.lastSentAt !== null && now - state.lastSentAt < MIN_INTERVAL_MS) return { result: 'throttled', retryAt: state.lastSentAt + MIN_INTERVAL_MS };
  const body = JSON.stringify(manifest);
  if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) {
    write(deps, { rejectedSha: sha });
    return { result: 'rejected' };
  }
  write(deps, { lastSentAt: now });
  let r: Response;
  try {
    r = await scopedRequest(deps, 'board', 'PUT', '/board', { body });
  } catch (e) {
    if (e instanceof LifeHubError && e.kind === 'no_board_scope') {
      write(deps, { halt: 'no_scope' });
      return { result: 'no_scope' };
    }
    throw e;
  }
  // 409: the Hub already holds a newer list (another device); this content is not worth resending.
  if (r.ok || r.status === 409) {
    write(deps, { sha, lastOkAt: now, rejectedSha: null });
    return { result: 'sent' };
  }
  if (r.status === 400 || r.status === 413) {
    write(deps, { rejectedSha: sha });
    return { result: 'rejected' };
  }
  throw new LifeHubError('server', `Life Hub 보드 오류 (${r.status})`);
}
