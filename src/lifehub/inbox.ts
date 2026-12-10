/**
 * The Life Hub inbox for Decision (`/decision/v1`, life-hub src/inbox/api.js):
 * - open proposals (`GET /candidates?status=open`), parsed again by proposals.ts;
 * - receipts for every record saved from a proposal, rebuilt from the journal (proposals.receiptsFromDB);
 * - rejections the owner made here, kept in an outbox until the Hub has them;
 * - the `forecasts` reference list for the Claude card, sent only when it changed.
 * Every write is idempotent on the Hub, so a lost response is simply sent again. localStorage holds keys and hashes only.
 */
import type { DecisionDB } from '../domain/schema';
import { localDate } from '../domain/util';
import { forecastRefs, parseProposal, receiptsFromDB, type Proposal } from './proposals';
import { LifeHubError, api, hex, readJson, type Deps } from './remote';

const SETTLED_KEY = 'decision.lifehub.receipts.v1';
const REJECT_KEY = 'decision.lifehub.rejections.v1';
const REFS_KEY = 'decision.lifehub.refs.v1';

const serverError = (r: Response) => new LifeHubError('server', `Life Hub 오류 (${r.status})`);
const strings = (deps: Pick<Deps, 'storage'>, key: string) => {
  const v = readJson<unknown>(deps.storage, key);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
};

export interface Inbox {
  proposals: Proposal[];
  /** Items outside the contract (an older or newer Hub): left alone, counted for the status line. */
  unreadable: number;
}

export async function fetchProposals(deps: Deps): Promise<Inbox> {
  const r = await api(deps, 'GET', '/candidates?status=open&limit=100');
  if (!r.ok) throw serverError(r);
  const body = (await r.json().catch(() => null)) as { candidates?: unknown } | null;
  if (!body || !Array.isArray(body.candidates)) throw new LifeHubError('server', 'Life Hub 응답 형식이 올바르지 않아요.');
  const proposals: Proposal[] = [];
  let unreadable = 0;
  for (const item of body.candidates) {
    const p = parseProposal(item);
    if (p) proposals.push(p);
    else unreadable++;
  }
  const rejected = new Set(pendingRejections(deps));
  return { proposals: proposals.filter((p) => !rejected.has(p.key)), unreadable };
}

/**
 * Sends the receipts the Hub may not have yet. 404 (no such proposal on this Hub) and 409 (rejected, or confirmed as
 * another record) are final answers too: they are not sent again. Returns how many were confirmed.
 */
export async function sendReceipts(deps: Deps, db: DecisionDB): Promise<number> {
  const receipts = receiptsFromDB(db);
  const settled = new Set(strings(deps, SETTLED_KEY));
  let sent = 0;
  try {
    for (const receipt of receipts) {
      if (settled.has(receipt.key)) continue;
      const r = await api(deps, 'POST', '/receipts', receipt);
      if (!r.ok && r.status !== 404 && r.status !== 409) throw serverError(r);
      if (r.ok) sent++;
      settled.add(receipt.key);
    }
  } finally {
    // Forget keys whose records are gone, so the list never outgrows the journal.
    const live = new Set(receipts.map((x) => x.key));
    deps.storage.setItem(SETTLED_KEY, JSON.stringify([...settled].filter((k) => live.has(k))));
  }
  return sent;
}

export const pendingRejections = (deps: Pick<Deps, 'storage'>) => strings(deps, REJECT_KEY);
export function queueRejection(deps: Pick<Deps, 'storage'>, key: string) {
  const keys = pendingRejections(deps);
  if (!keys.includes(key)) deps.storage.setItem(REJECT_KEY, JSON.stringify([...keys, key]));
}

/** 404 and 409 (already confirmed) end a rejection too: there is nothing left to reject. */
export async function sendRejections(deps: Deps): Promise<number> {
  let sent = 0;
  for (const key of pendingRejections(deps)) {
    const r = await api(deps, 'POST', '/rejections', { key });
    if (!r.ok && r.status !== 404 && r.status !== 409) throw serverError(r);
    if (r.ok) sent++;
    deps.storage.setItem(REJECT_KEY, JSON.stringify(pendingRejections(deps).filter((k) => k !== key)));
  }
  return sent;
}

const REFS_MAX_CHARS = 32_000;
interface RefsState { revision: number; sha: string }
/** Publishes the open forecasts for the card when the list changed. Returns whether it sent. */
export async function uploadRefs(deps: Deps, db: DecisionDB): Promise<boolean> {
  const items = forecastRefs(db, localDate(new Date(deps.now()).toISOString()));
  // The Hub takes at most 32 KB of body: drop the oldest forecasts until the list fits.
  while (items.length && JSON.stringify({ revision: Number.MAX_SAFE_INTEGER, items }).length > REFS_MAX_CHARS) items.shift();
  const sha = hex(await deps.sha256(new TextEncoder().encode(JSON.stringify(items))));
  const state = readJson<RefsState>(deps.storage, REFS_KEY);
  if (state?.sha === sha) return false;
  const revision = Math.max(deps.now(), (state?.revision ?? 0) + 1);
  const r = await api(deps, 'PUT', '/refs/forecasts', { revision, items });
  // 409: another device stored a newer list; it carries the same journal once synced.
  if (!r.ok && r.status !== 409) throw serverError(r);
  deps.storage.setItem(REFS_KEY, JSON.stringify({ revision, sha } satisfies RefsState));
  return r.ok;
}

/** Forget what this browser sent (on disconnect: another Hub account starts from nothing). */
export function resetInboxState(deps: Pick<Deps, 'storage'>) {
  for (const key of [SETTLED_KEY, REJECT_KEY, REFS_KEY]) deps.storage.removeItem(key);
}
