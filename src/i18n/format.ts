export const fmtPct = (p: number | null | undefined, digits = 0) =>
  p === null || p === undefined ? '–' : `${(p * 100).toFixed(digits)}%`;
export const fmtNum = (x: number | null | undefined, digits = 3) => (x === null || x === undefined ? '–' : x.toFixed(digits));
export const fmtDate = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : '–');
export const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
export const fmtValue = (v: number | string | null | undefined, unit = '') =>
  v === null || v === undefined || v === '' ? '–' : typeof v === 'number' ? `${v.toLocaleString()}${unit}` : v;
export const splitTags = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

/**
 * Korean object particle for a word: 을 after a final consonant, 를 after a vowel.
 * Trailing brackets/quotes are skipped ("인턴십 (A사)" → 사 → 를). Words that do not end in
 * Hangul (English names, numbers) keep the neutral "을(를)".
 */
export function objectParticle(word: string): '을' | '를' | '을(를)' {
  const core = word.trim().replace(/[\s)\]}"'’”」』]+$/u, '');
  const last = core.charCodeAt(core.length - 1);
  if (!(last >= 0xac00 && last <= 0xd7a3)) return '을(를)';
  return (last - 0xac00) % 28 === 0 ? '를' : '을';
}
