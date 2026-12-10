import { describe, expect, it } from 'vitest';
import { buildSampleDB } from './sample';
import { DecisionDB } from '../domain/schema';
import { FORECAST_DOMAINS } from '../domain/constants';
import { verifyDB } from '../domain/integrity';
import { scoredForecasts } from '../domain/scoring';
import { defaultCtx, localDate } from '../domain/util';
import { bestCalls, decisionBiases, longGame, longResolved, painfulMisses } from '../domain/insights';

describe('sample data', () => {
  it('is schema-valid, integrity-clean, and every record is flagged as sample', () => {
    const db = buildSampleDB(defaultCtx);
    expect(DecisionDB.safeParse(db).success).toBe(true);
    expect(db.workspace).toBe('demo');
    expect(verifyDB(db).size).toBe(0);
    const all = [...db.forecasts, ...db.decisions, ...db.retrospectives, ...db.reviews];
    expect(all.length).toBeGreaterThan(20);
    expect(all.every((x) => x.isSample === true)).toBe(true);
    expect(scoredForecasts(db.forecasts).length).toBeGreaterThan(10);
  });

  it('has something to show in every Insights section, without image URLs', () => {
    const db = buildSampleDB(defaultCtx);
    const today = localDate(defaultCtx.now());
    const misses = painfulMisses(db.forecasts, db.reviews);
    expect(bestCalls(db.forecasts, db.reviews).length).toBeGreaterThanOrEqual(3);
    expect(misses.length).toBeGreaterThanOrEqual(3);
    expect(misses.filter((m) => m.reviewed).length).toBeGreaterThanOrEqual(2);
    expect(misses.some((m) => !m.reviewed)).toBe(true);
    expect(longGame(db.forecasts, today).filter((b) => b.remainingDays > 180).length).toBeGreaterThanOrEqual(2);
    expect(longResolved(db.forecasts, db.reviews).length).toBeGreaterThanOrEqual(1);
    expect(decisionBiases(db.decisions).length).toBeGreaterThan(0);
    expect(db.forecasts.some((f) => f.resolution?.outcome === 'annulled')).toBe(true);
    expect(db.forecasts.some((f) => f.cancelled)).toBe(true);
    expect(db.forecasts.every((f) => f.imageUrl === '')).toBe(true);
  });

  it('feels like real, dense records: no [예시] prefix, every domain, details filled in', () => {
    const db = buildSampleDB(defaultCtx);
    expect(db.forecasts.length).toBeGreaterThanOrEqual(50);
    expect(db.decisions).toHaveLength(6);
    expect(db.retrospectives).toHaveLength(7);
    const titles = [...db.forecasts.map((f) => f.statement), ...db.decisions.map((d) => d.title), ...db.retrospectives.map((r) => r.title)];
    expect(titles.some((t) => t.includes('[예시]'))).toBe(false);
    for (const d of FORECAST_DOMAINS) expect(db.forecasts.some((f) => f.domain === d)).toBe(true);
    // real-looking detail pages: concrete criteria, sources, revision reasons and resolution notes
    expect(db.forecasts.every((f) => f.resolutionCriteria.length > 10 && f.resolutionSource.length > 2)).toBe(true);
    expect(db.forecasts.flatMap((f) => f.revisions.slice(1)).every((r) => r.reason.trim().length > 3 && !r.reason.startsWith('데모'))).toBe(true);
    expect(db.forecasts.filter((f) => f.resolution).every((f) => (f.resolution!.note ?? '').length > 3)).toBe(true);
    expect(db.forecasts.filter((f) => f.resolution).length).toBeGreaterThanOrEqual(35);
    expect(db.forecasts.some((f) => f.clarifications.length > 0)).toBe(true);
    // decisions in every state, with filled-in options
    expect(db.decisions.map((d) => d.status).sort()).toEqual(['closed', 'decided', 'decided', 'decided', 'draft', 'draft']);
    expect(db.decisions.every((d) => d.question && d.context && d.options.every((o) => o.pros && o.cons))).toBe(true);
    expect(db.retrospectives.every((r) => r.lessons.length > 0 && r.satisfaction.length > 0 && r.actualOutcome)).toBe(true);
  });
});
