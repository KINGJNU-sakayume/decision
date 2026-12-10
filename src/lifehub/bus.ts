/**
 * The small part of the Life Hub bridge that ships in the entry bundle: what the top bar and Settings read, and when to
 * load the rest (hub.ts and everything it imports load on demand, so the first-visit budget is unchanged).
 */
import { useSyncExternalStore } from 'react';
import type { Plan, Proposal } from './proposals';
import type { SyncState } from './sync';

export interface HubItem { proposal: Proposal; plan: Plan }
export interface HubView {
  booted: boolean;
  connected: boolean;
  busy: boolean;
  error: { kind: string; message: string } | null;
  /** Open proposals still to decide here (saved ones drop out). */
  items: HubItem[];
  unreadable: number;
  lastRunAt: number | null;
  /** The grant lacks sync or board permission: reconnecting fixes it. */
  needsReconnect: boolean;
  sync: SyncState | null;
  autoApply: boolean;
  /** The proposals sheet is open (the top-bar badge or Settings opens it). */
  sheetOpen: boolean;
}

let view: HubView = {
  booted: false, connected: false, busy: false, error: null, items: [], unreadable: 0, lastRunAt: null, needsReconnect: false, sync: null, autoApply: true, sheetOpen: false,
};
const listeners = new Set<() => void>();
export const hubView = () => view;
export function setHubView(patch: Partial<HubView>) {
  view = { ...view, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export function useHub<T>(select: (v: HubView) => T): T {
  return useSyncExternalStore(subscribe, () => select(view));
}

const TOKENS_KEY = 'decision.lifehub.tokens.v1';
const CALLBACK_KEY = 'decision.lifehub.callback.v1';
/** Whether this browser is connected, or is coming back from the sign-in page. Cheap: no import. */
export function lifeHubInUse(): boolean {
  try {
    return localStorage.getItem(TOKENS_KEY) !== null || sessionStorage.getItem(CALLBACK_KEY) !== null;
  } catch {
    return false;
  }
}
export const loadHub = () => import('./hub');
