import type { DecisionDB } from './schema';

export interface SearchHit {
  kind: 'forecast' | 'decision' | 'retrospective';
  id: string;
  title: string;
  /** Domain for forecasts (icon), otherwise empty. */
  domain: string;
  to: string;
}

const norm = (s: string) => s.normalize('NFC').toLowerCase();

/**
 * Case-insensitive substring search over titles, statements, questions and tags.
 * Every whitespace-separated word must appear. Title hits rank before body hits,
 * then the most recently updated first.
 */
export function searchRecords(db: DecisionDB, query: string, limit = 8): SearchHit[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const scored: { hit: SearchHit; rank: number; at: string }[] = [];
  const consider = (hit: SearchHit, title: string, body: string[], at: string) => {
    const t = norm(title);
    const all = norm([title, ...body].join(' '));
    if (!words.every((w) => all.includes(w))) return;
    scored.push({ hit, rank: words.every((w) => t.includes(w)) ? 0 : 1, at });
  };
  for (const f of db.forecasts) consider({ kind: 'forecast', id: f.id, title: f.statement, domain: f.domain, to: `/forecasts/${f.id}` }, f.statement, [...f.tags, f.resolutionCriteria], f.updatedAt);
  for (const d of db.decisions) consider({ kind: 'decision', id: d.id, title: d.title, domain: '', to: `/decisions/${d.id}` }, d.title, [d.question, ...d.options.map((o) => o.label)], d.updatedAt);
  for (const r of db.retrospectives) consider({ kind: 'retrospective', id: r.id, title: r.title, domain: '', to: `/retro/${r.id}` }, r.title, [r.context, ...r.options.map((o) => o.label)], r.updatedAt);
  return scored
    .sort((a, b) => a.rank - b.rank || b.at.localeCompare(a.at))
    .slice(0, limit)
    .map((s) => s.hit);
}
