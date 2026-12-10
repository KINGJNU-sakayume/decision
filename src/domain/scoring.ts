import type { Decision, Forecast } from './schema';
import { predictionRows } from './decision';
import { daysBetween, localDate, mean } from './util';

/**
 * Scoring rules (see SPEC.md §Scoring):
 * - Only forecasts resolved yes/no are scored. annulled / ambiguous / cancelled are
 *   excluded and reported separately — they are not wrong answers.
 * - "initial" uses the first probability; "final" uses the last revision made before
 *   the resolution (and not after the deadline).
 * - `asOf` lets different forecasters be compared at the same evaluation time.
 */

export type ProbabilityMode = 'initial' | 'final';

export interface ScoredForecast {
  id: string;
  domain: string;
  p: number;
  o: 0 | 1;
  horizonDays: number;
}

export interface ScoreOptions {
  mode?: ProbabilityMode;
  forecasterId?: string;
  /** ISO datetime; for mode 'final', ignore revisions after this instant. */
  asOf?: string;
}

export function probabilityAt(f: Forecast, mode: ProbabilityMode, asOf?: string): number {
  if (mode === 'initial') return f.revisions[0]!.probability;
  const cutoffs = [f.resolution?.resolvedAt, asOf].filter(Boolean) as string[];
  const cutoff = cutoffs.sort()[0];
  let p = f.revisions[0]!.probability;
  for (const r of f.revisions) {
    if (cutoff && r.at > cutoff) break;
    if (localDate(r.at) > f.resolveBy) break;
    p = r.probability;
  }
  return p;
}

export function scoredForecasts(forecasts: Forecast[], opts: ScoreOptions = {}): ScoredForecast[] {
  const mode = opts.mode ?? 'final';
  const who = opts.forecasterId ?? 'me';
  return forecasts
    .filter((f) => f.forecasterId === who && !f.cancelled && (f.resolution?.outcome === 'yes' || f.resolution?.outcome === 'no'))
    .map((f) => ({
      id: f.id,
      domain: f.domain,
      p: probabilityAt(f, mode, opts.asOf),
      o: f.resolution!.outcome === 'yes' ? 1 : 0,
      horizonDays: daysBetween(f.createdAt, f.resolveBy),
    }));
}

export const brierScore = (items: ScoredForecast[]) => mean(items.map((i) => (i.p - i.o) ** 2));

/** Share of correct directional calls; p = 0.5 expresses no direction and is excluded. */
export function hitRate(items: ScoredForecast[]): { rate: number | null; n: number } {
  const directional = items.filter((i) => i.p !== 0.5);
  const hits = directional.filter((i) => (i.p > 0.5 ? 1 : 0) === i.o).length;
  return { rate: directional.length ? hits / directional.length : null, n: directional.length };
}

export interface CalibrationBin {
  lo: number;
  hi: number;
  n: number;
  meanP: number | null;
  observed: number | null;
}

/** Equal-width bins [0,.1), [.1,.2) … [.9,1.0]. */
export function calibrationBins(items: ScoredForecast[], bins = 10): CalibrationBin[] {
  const out: CalibrationBin[] = Array.from({ length: bins }, (_, i) => ({ lo: i / bins, hi: (i + 1) / bins, n: 0, meanP: null, observed: null }));
  const groups: ScoredForecast[][] = Array.from({ length: bins }, () => []);
  for (const it of items) groups[Math.min(Math.floor(it.p * bins), bins - 1)]!.push(it);
  groups.forEach((g, i) => {
    out[i]!.n = g.length;
    out[i]!.meanP = mean(g.map((x) => x.p));
    out[i]!.observed = mean(g.map((x) => x.o));
  });
  return out;
}

/**
 * Overconfidence = mean confidence − hit rate, where confidence = max(p, 1−p).
 * Positive → overconfident, negative → underconfident. Excludes p = 0.5.
 */
export function overconfidence(items: ScoredForecast[]): number | null {
  const d = items.filter((i) => i.p !== 0.5);
  const conf = mean(d.map((i) => Math.max(i.p, 1 - i.p)));
  const hr = hitRate(d).rate;
  return conf === null || hr === null ? null : conf - hr;
}

export const HORIZON_BUCKETS = [
  { key: 'lt30', max: 30 },
  { key: 'm1to6', max: 180 },
  { key: 'm6to12', max: 365 },
  { key: 'gt12', max: Infinity },
] as const;
export type HorizonKey = (typeof HORIZON_BUCKETS)[number]['key'];

export const horizonBucket = (days: number): HorizonKey => HORIZON_BUCKETS.find((b) => days < b.max)!.key;

export interface GroupStat {
  key: string;
  n: number;
  brier: number | null;
  hitRate: number | null;
}

function groupStats(items: ScoredForecast[], keyOf: (i: ScoredForecast) => string): GroupStat[] {
  const m = new Map<string, ScoredForecast[]>();
  for (const it of items) m.set(keyOf(it), [...(m.get(keyOf(it)) ?? []), it]);
  return [...m.entries()].map(([key, g]) => ({ key, n: g.length, brier: brierScore(g), hitRate: hitRate(g).rate }));
}

export const byDomain = (items: ScoredForecast[]) => groupStats(items, (i) => i.domain).sort((a, b) => b.n - a.n);
export function byHorizon(items: ScoredForecast[]): GroupStat[] {
  const stats = groupStats(items, (i) => horizonBucket(i.horizonDays));
  return HORIZON_BUCKETS.map((b) => stats.find((s) => s.key === b.key) ?? { key: b.key, n: 0, brier: null, hitRate: null });
}

export interface ForecastCounts {
  total: number;
  open: number;
  overdue: number;
  scored: number;
  yes: number;
  no: number;
  annulled: number;
  ambiguous: number;
  cancelled: number;
}

export function forecastCounts(forecasts: Forecast[], today: string, forecasterId = 'me'): ForecastCounts {
  const c: ForecastCounts = { total: 0, open: 0, overdue: 0, scored: 0, yes: 0, no: 0, annulled: 0, ambiguous: 0, cancelled: 0 };
  for (const f of forecasts) {
    if (f.forecasterId !== forecasterId) continue;
    c.total++;
    if (f.cancelled) c.cancelled++;
    else if (f.resolution) {
      c[f.resolution.outcome]++;
      if (f.resolution.outcome === 'yes' || f.resolution.outcome === 'no') c.scored++;
    } else if (today > f.resolveBy) c.overdue++;
    else c.open++;
  }
  return c;
}

export interface DecisionAccuracy {
  numberN: number;
  meanAbsPctError: number | null;
  scaleN: number;
  meanScaleDiff: number | null;
  meanAbsScaleDiff: number | null;
}

/** How far decision outcome predictions were from what actually happened. */
export function decisionAccuracy(decisions: Decision[]): DecisionAccuracy {
  const pct: number[] = [];
  const scale: number[] = [];
  for (const d of decisions) {
    for (const row of predictionRows(d)) {
      if (row.prediction.kind === 'number' && row.absPctError !== null) pct.push(row.absPctError);
      if (row.prediction.kind === 'scale' && row.diff !== null) scale.push(row.diff);
    }
  }
  return {
    numberN: pct.length,
    meanAbsPctError: mean(pct),
    scaleN: scale.length,
    meanScaleDiff: mean(scale),
    meanAbsScaleDiff: mean(scale.map(Math.abs)),
  };
}

/** Minimum sample before the UI treats aggregates as more than anecdotes. */
export const MIN_SAMPLE = 20;
