import { describe, expect, it } from 'vitest';
import { buildSampleDB } from './sample';
import { DecisionDB } from '../domain/schema';
import { verifyDB } from '../domain/integrity';
import { scoredForecasts } from '../domain/scoring';
import { defaultCtx } from '../domain/util';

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
});
