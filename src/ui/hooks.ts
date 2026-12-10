import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { localDate } from '../domain/util';
import { errorMessage, useT } from '../i18n/i18n';
import { useStore } from '../store/store';

const todayNow = () => localDate(new Date().toISOString());

/** Local date that stays correct across midnight and when a backgrounded tab returns. */
function subscribeToday(cb: () => void) {
  const id = setInterval(cb, 60_000);
  document.addEventListener('visibilitychange', cb);
  window.addEventListener('focus', cb);
  return () => {
    clearInterval(id);
    document.removeEventListener('visibilitychange', cb);
    window.removeEventListener('focus', cb);
  };
}
export const useToday = () => useSyncExternalStore(subscribeToday, todayNow, todayNow);
export const useDB = () => useStore((s) => s.db);

/** Wraps a mutation: returns [run, error]; run returns true on success. */
export function useAction() {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(
    (fn: () => void) => {
      try {
        fn();
        setError(null);
        return true;
      } catch (e) {
        setError(errorMessage(t, e));
        return false;
      }
    },
    [t],
  );
  return [run, error, setError] as const;
}

/** Which sheet is open on a page (one at a time). */
export function useSheets<K extends string>() {
  const [open, setOpen] = useState<K | null>(null);
  return {
    open,
    is: (k: K) => open === k,
    show: (k: K) => setOpen(k),
    close: () => setOpen(null),
  };
}

/** Sets document.title for the current page. */
export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Decision` : 'Decision';
  }, [title]);
}
