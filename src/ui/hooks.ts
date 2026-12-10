import { useCallback, useState } from 'react';
import { localDate } from '../domain/util';
import { errorMessage, useT } from '../i18n/i18n';
import { useStore } from '../store/store';

export const useToday = () => localDate(new Date().toISOString());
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
