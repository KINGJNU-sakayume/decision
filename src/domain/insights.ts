/**
 * Insights: reflective views on top of scoring.ts (SPEC.md §Insights).
 * The goal is not a report card but pointers back to specific judgments worth revisiting:
 * confident calls that worked, confident calls that failed (with a post-mortem prompt),
 * and long-running bets still in play.
 */
import type { Decision, Forecast, Review } from './schema';
import { predictionRows } from './decision';
import { forecastStatus } from './forecast';
import { brierScore, calibrationBins, byDomain, probabilityAt, scoredForecasts, type ProbabilityMode, type ScoredForecast } from './scoring';
import { daysBetween, localDate } from './util';

/** Brier of always answering 50%. */
export const COIN_FLIP_BRIER = 0.25;
/** A call counts as "confident" from this probability (or 1 − this) onwards. */
export const CONFIDENT = 0.6;
/** Horizon from which a forecast counts as a long-term bet. */
export const LONG_HORIZON_DAYS = 180;

/** 1 − Brier / 0.25: 0 = coin flip, 1 = perfect, negative = worse than a coin flip. */
export function skillScore(items: ScoredForecast[]): number | null {
  const b = brierScore(items);
  return b === null ? null : 1 - b / COIN_FLIP_BRIER;
}

export interface SkillPoint {
  at: string;
  n: number;
  skill: number;
}

/** Cumulative skill after each resolution, in resolution order. */
export function rollingSkill(forecasts: Forecast[], mode: ProbabilityMode = 'final'): SkillPoint[] {
  const items = scoredForecasts(forecasts, { mode });
  const byId = new Map(forecasts.map((f) => [f.id, f]));
  const ordered = items
    .map((i) => ({ i, at: byId.get(i.id)!.resolution!.resolvedAt }))
    .sort((a, b) => a.at.localeCompare(b.at));
  const out: SkillPoint[] = [];
  let sum = 0;
  ordered.forEach(({ i, at }, k) => {
    sum += (i.p - i.o) ** 2;
    out.push({ at, n: k + 1, skill: 1 - sum / (k + 1) / COIN_FLIP_BRIER });
  });
  return out;
}

export function hasPostmortem(forecastId: string, reviews: Review[]): boolean {
  return reviews.some((r) => r.targetType === 'forecast' && r.targetId === forecastId && r.author.kind === 'user');
}

export interface Moment {
  forecast: Forecast;
  /** probability used for scoring */
  p: number;
  o: 0 | 1;
  /** max(p, 1 − p) */
  confidence: number;
  /** (p − o)² */
  loss: number;
  correct: boolean;
  reviewed: boolean;
}

function moments(forecasts: Forecast[], reviews: Review[], mode: ProbabilityMode): Moment[] {
  return forecasts
    .filter((f) => f.forecasterId === 'me' && !f.cancelled && (f.resolution?.outcome === 'yes' || f.resolution?.outcome === 'no'))
    .map((f) => {
      const p = probabilityAt(f, mode);
      const o: 0 | 1 = f.resolution!.outcome === 'yes' ? 1 : 0;
      return {
        forecast: f,
        p,
        o,
        confidence: Math.max(p, 1 - p),
        loss: (p - o) ** 2,
        correct: p !== 0.5 && (p > 0.5 ? 1 : 0) === o,
        reviewed: hasPostmortem(f.id, reviews),
      };
    });
}

const recentFirst = (a: Moment, b: Moment) => b.forecast.resolution!.resolvedAt.localeCompare(a.forecast.resolution!.resolvedAt);

/** Confident and right ("명장면"): smallest loss first. */
export function bestCalls(forecasts: Forecast[], reviews: Review[], mode: ProbabilityMode = 'final'): Moment[] {
  return moments(forecasts, reviews, mode)
    .filter((m) => m.correct && m.confidence >= CONFIDENT)
    .sort((a, b) => a.loss - b.loss || recentFirst(a, b));
}

/** Confident and wrong ("뼈아픈 오답"): largest loss first. */
export function painfulMisses(forecasts: Forecast[], reviews: Review[], mode: ProbabilityMode = 'final'): Moment[] {
  return moments(forecasts, reviews, mode)
    .filter((m) => !m.correct && m.p !== 0.5 && m.confidence >= CONFIDENT)
    .sort((a, b) => b.loss - a.loss || recentFirst(a, b));
}

export interface LongBet {
  forecast: Forecast;
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
  /** elapsed share of the forecast window, 0..1 */
  progress: number;
  revisions: number;
}

/** Open forecasts ordered by time left until the deadline (longest first). */
export function longGame(forecasts: Forecast[], today: string): LongBet[] {
  return forecasts
    .filter((f) => f.forecasterId === 'me' && forecastStatus(f, today) === 'open')
    .map((f) => {
      const start = localDate(f.createdAt);
      const totalDays = Math.max(1, daysBetween(start, f.resolveBy));
      const elapsedDays = Math.max(0, daysBetween(start, today));
      return {
        forecast: f,
        totalDays,
        elapsedDays,
        remainingDays: daysBetween(today, f.resolveBy),
        progress: Math.min(1, elapsedDays / totalDays),
        revisions: f.revisions.length - 1,
      };
    })
    .sort((a, b) => b.remainingDays - a.remainingDays || b.totalDays - a.totalDays);
}

/** Resolved yes/no forecasts whose window was at least LONG_HORIZON_DAYS. */
export function longResolved(forecasts: Forecast[], reviews: Review[], mode: ProbabilityMode = 'final'): Moment[] {
  return moments(forecasts, reviews, mode)
    .filter((m) => daysBetween(m.forecast.createdAt, m.forecast.resolveBy) >= LONG_HORIZON_DAYS)
    .sort(recentFirst);
}

export interface CalibrationStatement {
  /** mean stated probability in the bucket */
  said: number;
  /** observed frequency */
  happened: number;
  n: number;
  /** happened − said: negative = overconfident on "yes" side */
  gap: number;
}

/**
 * "When you said ~70%, it happened 52% of the time (n=6)."
 * Uses 5 buckets so that each has a usable sample; only buckets with n ≥ minN are kept.
 */
export function calibrationStatements(items: ScoredForecast[], minN = 3): CalibrationStatement[] {
  return calibrationBins(items, 5)
    .filter((b) => b.n >= minN && b.meanP !== null && b.observed !== null)
    .map((b) => ({ said: b.meanP!, happened: b.observed!, n: b.n, gap: b.observed! - b.meanP! }))
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
}

export interface DomainInsight {
  domain: string;
  n: number;
  skill: number;
}

/** Domains with at least minN scored forecasts, best skill first. */
export function domainStrengths(items: ScoredForecast[], minN = 3): DomainInsight[] {
  return byDomain(items)
    .filter((g) => g.n >= minN && g.brier !== null)
    .map((g) => ({ domain: g.key, n: g.n, skill: 1 - g.brier! / COIN_FLIP_BRIER }))
    .sort((a, b) => b.skill - a.skill);
}

export interface ExpectationGap {
  decisionId: string;
  decisionTitle: string;
  metric: string;
  kind: 'number' | 'scale';
  expected: number;
  actual: number;
  unit: string;
  /** number: (actual − expected) / |expected|; scale: actual − expected */
  gap: number;
}

/** Where decision expectations missed reality, largest relative miss first. */
export function decisionBiases(decisions: Decision[]): ExpectationGap[] {
  const out: ExpectationGap[] = [];
  for (const d of decisions) {
    for (const r of predictionRows(d)) {
      const p = r.prediction;
      if (p.kind === 'text' || typeof r.actual !== 'number' || typeof p.expected !== 'number' || r.diff === null) continue;
      if (p.kind === 'number' && p.expected === 0) continue;
      out.push({
        decisionId: d.id,
        decisionTitle: d.title,
        metric: p.metric,
        kind: p.kind,
        expected: p.expected,
        actual: r.actual,
        unit: p.unit,
        gap: p.kind === 'number' ? r.diff / Math.abs(p.expected) : r.diff,
      });
    }
  }
  // scale gaps (points out of 10) are put on a comparable footing by dividing by 10
  const weight = (g: ExpectationGap) => Math.abs(g.kind === 'number' ? g.gap : g.gap / 10);
  return out.sort((a, b) => weight(b) - weight(a));
}
