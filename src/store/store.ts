/**
 * Browser persistence: one DecisionDB document per workspace in IndexedDB.
 * - 'real' and 'demo' never share storage; the demo workspace is seeded with sample data.
 * - Every mutation goes through apply(), which runs a pure domain action and saves.
 * A future sync adapter (Cloudflare / GitHub) or Life Hub bridge plugs in here.
 */
import { createStore, del, get, set } from 'idb-keyval';
import { useSyncExternalStore } from 'react';
import { DecisionDB as DBSchema, emptyDB, type DecisionDB, type Workspace } from '../domain/schema';
import { verifyDB, type IntegrityIssue } from '../domain/integrity';
import { defaultCtx, type Ctx } from '../domain/util';
import { buildSampleDB } from '../demo/sample';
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

export class Store {
  private state: State;
  private listeners = new Set<() => void>();
  /** Number of IndexedDB writes still in flight (used to warn before closing the tab). */
  pendingWrites = 0;
  constructor(private ctx: Ctx = defaultCtx) {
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
  private setState(patch: Partial<State>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  async load(ws: Workspace = this.state.workspace) {
    this.setState({ status: 'loading', workspace: ws });
    try {
      const raw = await get(dbKey(ws), idb);
      let db: DecisionDB;
      if (raw === undefined) {
        db = ws === 'demo' ? buildSampleDB(this.ctx) : emptyDB(ws, this.ctx.now());
        if (ws === 'demo') await set(dbKey(ws), db, idb);
      } else {
        const parsed = DBSchema.safeParse(raw);
        if (!parsed.success) {
          this.setState({
            status: 'error',
            loadError: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('\n'),
          });
          return;
        }
        db = parsed.data;
      }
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

  private async persist(db: DecisionDB) {
    this.pendingWrites++;
    try {
      await set(dbKey(db.workspace), db, idb);
      if (this.state.saveError) this.setState({ saveError: null });
    } catch (e) {
      this.setState({ saveError: (e as Error).message });
    } finally {
      this.pendingWrites--;
    }
  }

  async resetWorkspace() {
    const ws = this.state.workspace;
    await del(dbKey(ws), idb);
    await this.load(ws);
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
