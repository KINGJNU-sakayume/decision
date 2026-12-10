import { useCallback } from 'react';
import { messages, type MessageKey } from './messages';
import { useStore } from '../store/store';
import { DomainError } from '../domain/util';
import type { Lang } from '../store/settings';

export type TFn = (key: MessageKey, vars?: Record<string, string | number>) => string;

export function translate(lang: Lang, key: MessageKey, vars?: Record<string, string | number>): string {
  const pair = messages[key] as readonly [string, string] | undefined;
  let s = pair ? pair[lang === 'ko' ? 0 : 1] : key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export function useT(): TFn {
  const lang = useStore((s) => s.settings.lang);
  return useCallback((key, vars) => translate(lang, key, vars), [lang]);
}

/** Menu label honouring the "menu labels" setting (ko / en / both). */
export function useMenuLabel() {
  const mode = useStore((s) => s.settings.menuMode);
  return useCallback(
    (key: MessageKey) => {
      const [ko, en] = messages[key] as readonly [string, string];
      return mode === 'ko' ? { primary: ko } : mode === 'en' ? { primary: en } : { primary: en, secondary: ko };
    },
    [mode],
  );
}

export function errorMessage(t: TFn, e: unknown): string {
  if (e instanceof DomainError) {
    const key = `err.${e.code}` as MessageKey;
    return key in messages ? t(key) : t('err.unknown', { msg: e.code });
  }
  return t('err.unknown', { msg: (e as Error)?.message ?? String(e) });
}

export function domainLabel(t: TFn, d: string) {
  const key = `domain.${d}` as MessageKey;
  return key in messages ? t(key) : d;
}
