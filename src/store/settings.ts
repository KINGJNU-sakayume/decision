export type Lang = 'ko' | 'en';
export type MenuMode = 'ko' | 'en' | 'both';
export type Theme = 'system' | 'light' | 'dark';

export interface Settings {
  lang: Lang;
  menuMode: MenuMode;
  theme: Theme;
  lastExportAt: string | null;
}

const KEY = 'decision:settings';
export const DEFAULT_SETTINGS: Settings = { lang: 'ko', menuMode: 'en', theme: 'system', lastExportAt: null };

export function loadSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
}
