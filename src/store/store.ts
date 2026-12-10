/**
 * Browser persistence: one DecisionDB document per workspace in IndexedDB.
 * - 'real' and 'demo' never share storage; the demo workspace is seeded with sample data.
 * - Every mutation goes through apply(), which runs a pure domain action and saves.
 * A future sync adapter (Cloudflare / GitHub) or Life Hub bridge plugs in here.
 */
import { createStore, del, get, set, update } from 'idb-keyval';
import { useSyncExternalStore } from 'react';
import type { DecisionDB, Workspace } from '../domain/schema';
import { emptyDB } from '../domain/constants';
import { verifyDB, type IntegrityIssue } from '../domain/integrity';
import { defaultCtx, type Ctx } from '../domain/util';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, applyTheme, type Settings } from './settings';

export interface State {
  status: 'loading' | 'ready' | 'error';
  workspace: Workspace;
  db: DecisionDB;
  integrity: Map<string, IntegrityIssue[]>;
  loadError: string | null;
  saveError: string | null;
  settings: Settings;
}

const WS_KEY = 'decision:workspace';
const idb = typeof indexedDB !== 'undefined' ? createStore('decision', 'documents') : undefined;
const dbKey = (ws: Workspace) => `db:${ws}`;

function initialWorkspace(): Workspace {
  try {
    return localStorage.getItem(WS_KEY) === 'demo' ? 'demo' : 'real';
  } catch {
    return 'real';
  }
}

/** Things the UI should tell the user about (shown as toasts). */
export type StoreNotice = 'otherTab' | 'conflict';

interface StoreOptions {
  /** Cross-tab change notifications. Off in tests that simulate two tabs by hand. */
  broadcast?: boolean;
  /** Ask the browser not to evict data once the first real record is saved. */
  autoPersist?: boolean;
}

type ChannelMsg = { workspace: Workspace; updatedAt: string };

export class Store {
  private state: State;
  private listeners = new Set<() => void>();
  private noticeListeners = new Set<(n: StoreNotice) => void>();
  /** Number of IndexedDB writes still in flight (used to warn before closing the tab). */
  pendingWrites = 0;
  /** updatedAt of the stored document this tab last read or wrote; a mismatch means another tab wrote. */
  private stamp: string | null = null;
  /** Writes run one after another so the stamp check always sees this tab's previous write. */
  private writes: Promise<void> = Promise.resolve();
  private channel: BroadcastChannel | null = null;
  private persistAsked = false;
  /** Bumped on conflict so writes queued from the stale copy are skipped. */
  private epoch = 0;
  constructor(
    private ctx: Ctx = defaultCtx,
    private opts: StoreOptions = {},
  ) {
    if ((opts.broadcast ?? true) && typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel('decision');
      this.channel.onmessage = (e: MessageEvent<ChannelMsg>) => void this.onRemoteChange(e.data);
    }
    const ws = initialWorkspace();
    this.state = {
      status: 'loading',
      workspace: ws,
      db: emptyDB(ws, ctx.now()),
      integrity: new Map(),
      loadError: null,
      saveError: null,
      settings: typeof localStorage !== 'undefined' ? loadSettings() : DEFAULT_SETTINGS,
    };
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = () => this.state;
  onNotice = (fn: (n: StoreNotice) => void) => {
    this.noticeListeners.add(fn);
    return () => this.noticeListeners.delete(fn);
  };
  private notify(n: StoreNotice) {
    this.noticeListeners.forEach((l) => l(n));
  }
  private setState(patch: Partial<State>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  /** quiet: refresh in place (another tab changed the data) without showing the loading screen. */
  async load(ws: Workspace = this.state.workspace, quiet = false) {
    if (!quiet) this.setState({ status: 'loading', workspace: ws });
    await this.writes;
    await this.read(ws);
  }

  private async read(ws: Workspace) {
    try {
      // zod is not in the entry bundle: fetch the schema while IndexedDB is read
      const schema = import('../domain/schema');
      const raw = await get(dbKey(ws), idb);
      let db: DecisionDB;
      if (raw === undefined) {
        if (ws === 'demo') {
          const { buildSampleDB } = await import('../demo/sample');
          db = buildSampleDB(this.ctx);
          await set(dbKey(ws), db, idb);
        } else db = emptyDB(ws, this.ctx.now());
      } else {
        const parsed = (await schema).DecisionDB.safeParse(raw);
        if (!parsed.success) {
          this.setState({
            status: 'error',
            loadError: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('\n'),
          });
          return;
        }
        db = parsed.data;
      }
      if (ws !== this.state.workspace) return; // the user switched workspace meanwhile
      this.stamp = raw === undefined && ws !== 'demo' ? null : db.updatedAt;
      this.setState({ status: 'ready', db, integrity: verifyDB(db), loadError: null });
    } catch (e) {
      this.setState({ status: 'error', loadError: (e as Error).message });
    }
  }

  async switchWorkspace(ws: Workspace) {
    localStorage.setItem(WS_KEY, ws);
    await this.load(ws);
  }

  /** Run a domain action. Domain errors propagate to the caller (forms show them). */
  apply(fn: (db: DecisionDB, ctx: Ctx) => DecisionDB) {
    const next = fn(this.state.db, this.ctx);
    this.commit(next);
    return next;
  }

  /** Like apply, for actions that also return the created entity. */
  create<T>(fn: (db: DecisionDB, ctx: Ctx) => [DecisionDB, T]): T {
    const [next, entity] = fn(this.state.db, this.ctx);
    this.commit(next);
    return entity;
  }

  replace(db: DecisionDB) {
    this.commit({ ...db, workspace: this.state.workspace });
  }

  private commit(db: DecisionDB) {
    this.setState({ db, integrity: verifyDB(db) });
    void this.persist(db);
  }

  private persist(db: DecisionDB) {
    this.pendingWrites++;
    const epoch = this.epoch;
    this.writes = this.writes
      .then(() => (epoch === this.epoch ? this.write(db) : undefined))
      .finally(() => this.pendingWrites--);
    if (db.workspace === 'real') this.askPersistence();
    return this.writes;
  }

  private async write(db: DecisionDB) {
    const expected = this.stamp;
    let conflict = false;
    try {
      // get + compare + set in one IndexedDB transaction
      await update<DecisionDB | undefined>(
        dbKey(db.workspace),
        (stored) => {
          const storedStamp = stored?.updatedAt ?? null;
          if (storedStamp !== expected) {
            conflict = true;
            return stored;
          }
          return db;
        },
        idb,
      );
      if (this.state.saveError) this.setState({ saveError: null });
    } catch (e) {
      this.setState({ saveError: (e as Error).message });
      return;
    }
    if (conflict) {
      // Another tab saved since we last read: never overwrite its work.
      // Drop this write and any queued after it (they build on the stale copy), then reload.
      this.epoch++;
      await this.read(db.workspace);
      this.notify('conflict');
      return;
    }
    this.stamp = db.updatedAt;
    this.channel?.postMessage({ workspace: db.workspace, updatedAt: db.updatedAt } satisfies ChannelMsg);
  }

  /** Resolves once every queued write has finished. */
  flush() {
    return this.writes;
  }

  private async onRemoteChange(msg: ChannelMsg) {
    if (msg.workspace !== this.state.workspace || msg.updatedAt === this.stamp || this.state.status !== 'ready') return;
    await this.load(msg.workspace, true);
    this.notify('otherTab');
  }

  private askPersistence() {
    if (this.persistAsked || !(this.opts.autoPersist ?? true)) return;
    this.persistAsked = true;
    const s = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (!s?.persist) return;
    void s
      .persisted()
      .then((ok) => (ok ? true : s.persist()))
      .catch(() => false);
  }

  async resetWorkspace() {
    const ws = this.state.workspace;
    await this.writes;
    await del(dbKey(ws), idb);
    this.stamp = null;
    await this.load(ws);
    this.channel?.postMessage({ workspace: ws, updatedAt: `reset:${this.ctx.now()}` } satisfies ChannelMsg);
  }

  /** Discards an unreadable document (after the user had a chance to copy it). */
  async rawDocument(): Promise<unknown> {
    return get(dbKey(this.state.workspace), idb);
  }

  updateSettings(patch: Partial<Settings>) {
    const settings = { ...this.state.settings, ...patch };
    saveSettings(settings);
    if (patch.theme) applyTheme(settings.theme);
    this.setState({ settings });
  }
}

export const store = new Store();

export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(store.subscribe, () => selector(store.getState()));
}
