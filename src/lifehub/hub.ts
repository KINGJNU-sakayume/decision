/**
 * The Life Hub bridge (loaded on demand): connects, runs the passes and keeps hubView (bus.ts) current.
 *
 * One run, in order: device sync (pull + merge, then push) → rejections → open proposals → auto-apply the ones the
 * owner approved in a Claude card → receipts → the `forecasts` list for cards → the board manifest.
 * Auto-apply waits for the sync pull (the merged gate), so a proposal is never saved on top of a stale journal.
 *
 * When: on boot, when the tab becomes visible again (proposals at most once a minute), 5 s after a change to the
 * journal, on "Sync now"; failures retry from 10 s, doubling up to 10 min. Only the real workspace takes part.
 */
import { store } from '../store/store';
import { defaultCtx } from '../domain/util';
import { translate } from '../i18n/i18n';
import type { MessageKey } from '../i18n/messages';
import type { DecisionDB } from '../domain/schema';
import { toast } from '../ui/Toast';
import { hubView, setHubView, type HubItem } from './bus';
import {
  BOARD_SCOPE, LifeHubError, SYNC_SCOPE, beginConnect, browserDeps, completeStoredCallback, disconnect, grantedScopes, isConnected, mayHaveScope, type Deps,
} from './remote';
import { applyProposal, autoApplicable, planProposal, type Proposal } from './proposals';
import { clearHalt, readSyncState, resetSyncState, syncPass, type SyncHost } from './sync';
import { fetchProposals, queueRejection, resetInboxState, sendReceipts, sendRejections, uploadRefs } from './inbox';
import { readBoardState, resetBoardState, uploadBoard } from './boardUpload';

const AUTO_KEY = 'decision.lifehub.auto-apply.v1';
const CHANGE_DELAY_MS = 5_000;
const INBOX_EVERY_MS = 60_000;
const RETRY_MIN_MS = 10_000;
const RETRY_MAX_MS = 10 * 60_000;

let deps: Deps = browserDeps();
const t = (key: MessageKey, vars?: Record<string, string | number>) => translate(store.getState().settings.lang, key, vars);
const nowIso = () => new Date(deps.now()).toISOString();

interface RunOptions { inbox: boolean; daily: boolean }
let started = false;
let running = false;
let rerun: RunOptions | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let timerAt = Infinity;
let queued: RunOptions = { inbox: false, daily: false };
let retryMs = RETRY_MIN_MS;
let lastInboxAt = 0;
let proposals: Proposal[] = [];
let syncScopeMissing = false;

const autoApplyOn = () => deps.storage.getItem(AUTO_KEY) !== 'off';
/** The real journal, when it is loaded. */
function realDB(): DecisionDB | null {
  const s = store.getState();
  return s.status === 'ready' && s.workspace === 'real' ? s.db : null;
}

const host: SyncHost = {
  getDB: realDB,
  applyDB(db, expected) {
    if (realDB() !== expected) return false;
    store.replace(db);
    return true;
  },
  ctx: defaultCtx,
};

function needsReconnect() {
  const scopes = grantedScopes(deps);
  const missing = scopes !== null && (!scopes.includes(SYNC_SCOPE) || !scopes.includes(BOARD_SCOPE));
  return missing || syncScopeMissing || readBoardState(deps).halt === 'no_scope';
}

/** Proposals still to decide here, planned against the journal as it is now. */
function itemsFor(db: DecisionDB | null): HubItem[] {
  if (!db) return [];
  const at = nowIso();
  return proposals.map((proposal) => ({ proposal, plan: planProposal(db, proposal, at) })).filter((x) => x.plan.kind !== 'done');
}

function refresh(patch: Parameters<typeof setHubView>[0] = {}) {
  setHubView({
    connected: isConnected(deps),
    items: itemsFor(realDB()),
    needsReconnect: isConnected(deps) && needsReconnect(),
    sync: readSyncState(deps),
    autoApply: autoApplyOn(),
    ...patch,
  });
}

function schedule(ms: number, opts: Partial<RunOptions> = {}) {
  queued = { inbox: queued.inbox || !!opts.inbox, daily: queued.daily || !!opts.daily };
  const at = Date.now() + ms;
  if (timer && timerAt <= at) return;
  if (timer) clearTimeout(timer);
  timerAt = at;
  timer = setTimeout(() => {
    timer = null;
    timerAt = Infinity;
    const o = queued;
    queued = { inbox: false, daily: false };
    void run(o);
  }, ms);
}

async function run(opts: RunOptions): Promise<void> {
  if (running) {
    rerun = { inbox: (rerun?.inbox ?? false) || opts.inbox, daily: (rerun?.daily ?? false) || opts.daily };
    return;
  }
  if (!isConnected(deps)) return refresh({ items: [] });
  if (!realDB()) return refresh();
  running = true;
  setHubView({ busy: true });
  try {
    // 1. Device sync. A failure ends the run here, so nothing below acts on an unmerged journal.
    // Without the permission (an older grant) there is nothing to wait for.
    if (mayHaveScope(deps, SYNC_SCOPE) && !syncScopeMissing) {
      try {
        await syncPass(deps, host);
      } catch (e) {
        if (!(e instanceof LifeHubError && e.kind === 'no_sync_scope')) throw e;
        syncScopeMissing = true;
      }
    }
    // 2–3. Rejections first, so a rejected proposal is not listed again.
    await sendRejections(deps);
    if (opts.inbox || deps.now() - lastInboxAt >= INBOX_EVERY_MS) {
      const inbox = await fetchProposals(deps);
      proposals = inbox.proposals;
      lastInboxAt = deps.now();
      setHubView({ unreadable: inbox.unreadable });
    }
    // 4. Auto-apply what the owner approved in a Claude card.
    let applied = 0;
    if (autoApplyOn())
      for (const p of proposals) {
        const db = realDB();
        if (!db) break;
        const at = nowIso();
        if (!autoApplicable(p, planProposal(db, p, at))) continue;
        try {
          store.apply((d, ctx) => applyProposal(d, p, planProposal(d, p, at), ctx));
          applied++;
        } catch {
          /* a domain rule refused it: it stays in the list for the owner */
        }
      }
    if (applied) toast(t('lh.autoApplied', { n: applied }), { tone: 'info', duration: 4000 });
    // 5–7. Receipts, the card's forecast list and the board, from the journal as it is now.
    const db = realDB();
    if (db) {
      await sendReceipts(deps, db);
      await uploadRefs(deps, db);
      const board = await uploadBoard(deps, db, { daily: opts.daily });
      if (board.result === 'throttled') schedule(Math.max(1000, board.retryAt - deps.now()));
    }
    retryMs = RETRY_MIN_MS;
    refresh({ error: null, lastRunAt: deps.now() });
  } catch (e) {
    const err = e instanceof LifeHubError ? e : new LifeHubError('server', (e as Error)?.message ?? String(e));
    refresh({ error: { kind: err.kind, message: err.message } });
    if (err.kind !== 'not_connected') {
      schedule(retryMs);
      retryMs = Math.min(retryMs * 2, RETRY_MAX_MS);
    }
  } finally {
    running = false;
    setHubView({ busy: false });
    if (rerun) {
      const o = rerun;
      rerun = null;
      void run(o);
    }
  }
}

let lastDB: DecisionDB | null = null;
let lastWorkspace: string | null = null;
function onStoreChange() {
  const s = store.getState();
  if (s.db === lastDB && s.workspace === lastWorkspace) return;
  const switched = s.workspace !== lastWorkspace;
  lastDB = s.db;
  lastWorkspace = s.workspace;
  refresh();
  if (isConnected(deps) && realDB()) schedule(switched ? 0 : CHANGE_DELAY_MS, { inbox: switched });
}

/** Starts the bridge once per page: finishes a sign-in that just came back, then the first run. */
export async function boot(testDeps?: Deps): Promise<void> {
  if (testDeps) deps = testDeps;
  if (started) return;
  started = true;
  try {
    if (await completeStoredCallback(deps)) {
      syncScopeMissing = false;
      toast(t('lh.connected'), { tone: 'success' });
    }
  } catch (e) {
    const err = e as LifeHubError;
    setHubView({ error: { kind: err.kind ?? 'server', message: err.message } });
  }
  lastDB = store.getState().db;
  lastWorkspace = store.getState().workspace;
  store.subscribe(onStoreChange);
  if (typeof document !== 'undefined')
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && isConnected(deps)) schedule(0, { daily: true });
    });
  if (typeof window !== 'undefined') window.addEventListener('online', () => isConnected(deps) && schedule(0));
  refresh({ booted: true });
  if (isConnected(deps)) schedule(0, { inbox: true, daily: true });
}

/* ---------- actions for the UI ---------- */

export async function connect(): Promise<void> {
  location.assign(await beginConnect(deps));
}

export function disconnectHub(): void {
  disconnect(deps);
  resetSyncState(deps);
  resetInboxState(deps);
  resetBoardState(deps);
  proposals = [];
  syncScopeMissing = false;
  refresh({ error: null, items: [], unreadable: 0, lastRunAt: null });
}

export function syncNow(): Promise<void> {
  return run({ inbox: true, daily: true });
}

export function setAutoApply(on: boolean): void {
  deps.storage.setItem(AUTO_KEY, on ? 'on' : 'off');
  refresh();
  if (on) schedule(0);
}

/** Save one proposal the owner chose to record here. `chosenId` picks the forecast of an ambiguous revision. Throws DomainError. */
export function record(key: string, chosenId?: string): void {
  const p = proposals.find((x) => x.key === key);
  if (!p || !realDB()) return;
  const at = nowIso();
  store.apply((d, ctx) => {
    const plan = planProposal(d, p, at, chosenId);
    if (plan.kind !== 'create' && plan.kind !== 'revise') throw new LifeHubError('server', t('lh.cannotRecord'));
    return applyProposal(d, p, plan, ctx);
  });
  refresh();
  schedule(0);
}

export function reject(key: string): void {
  queueRejection(deps, key);
  proposals = proposals.filter((p) => p.key !== key);
  refresh();
  schedule(0);
}

/** After the owner dealt with a halted sync (e.g. trimmed the journal), try again. */
export function resumeSync(): Promise<void> {
  clearHalt(deps);
  refresh();
  return syncNow();
}

export const hubSnapshot = hubView;
