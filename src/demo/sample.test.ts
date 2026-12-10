import { describe, expect, it } from 'vitest';
import { buildSampleDB } from './sample';
import { DecisionDB } from '../domain/schema';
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
    expect(misses.filter((m) => m.reviewed)).toHaveLength(1);
    expect(longGame(db.forecasts, today).filter((b) => b.remainingDays > 180).length).toBeGreaterThanOrEqual(2);
    expect(longResolved(db.forecasts, db.reviews).length).toBeGreaterThanOrEqual(1);
    expect(decisionBiases(db.decisions).length).toBeGreaterThan(0);
    expect(db.forecasts.some((f) => f.resolution?.outcome === 'annulled')).toBe(true);
    expect(db.forecasts.some((f) => f.cancelled)).toBe(true);
    expect(db.forecasts.every((f) => f.imageUrl === '')).toBe(true);
  });
});
