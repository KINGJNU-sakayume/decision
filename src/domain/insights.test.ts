import { describe, expect, it } from 'vitest';
import { bestCalls, calibrationStatements, decisionBiases, domainStrengths, hasPostmortem, longGame, longResolved, painfulMisses, rollingSkill, skillScore } from './insights';
import { createForecast, resolveForecast, reviseProbability } from './forecast';
import { addCheckIn, createDecision, decide } from './decision';
import { createReview } from './review';
import type { Forecast } from './schema';
import type { ScoredForecast } from './scoring';
import { testCtx } from './testCtx';

const item = (p: number, o: 0 | 1, domain = 'economy'): ScoredForecast => ({ id: `${p}-${o}-${domain}`, p, o, domain, horizonDays: 30 });

function resolved(ctx: ReturnType<typeof testCtx>, p: number, outcome: 'yes' | 'no' | 'annulled', resolveBy = '2026-03-01'): Forecast {
  const f = createForecast({ statement: `p=${p} ${outcome}`, domain: 'personal', resolveBy, resolutionCriteria: 'c', probability: p }, ctx);
  ctx.advance(1);
  return resolveForecast(f, { outcome, note: 'n' }, ctx);
}

describe('skill score', () => {
  it('is 0 for a coin flip, 1 for perfect, negative when worse', () => {
    expect(skillScore([item(0.5, 1), item(0.5, 0)])).toBeCloseTo(0);
    expect(skillScore([item(1, 1), item(0, 0)])).toBeCloseTo(1);
    expect(skillScore([item(0.9, 0)])).toBeCloseTo(1 - 0.81 / 0.25);
    expect(skillScore([])).toBeNull();
  });

  it('accumulates in resolution order', () => {
    const ctx = testCtx();
    const a = resolved(ctx, 0.8, 'yes'); // loss .04
    const b = resolved(ctx, 0.8, 'no'); // loss .64
    const pts = rollingSkill([b, a]);
    expect(pts.map((x) => x.n)).toEqual([1, 2]);
    expect(pts[0]!.skill).toBeCloseTo(1 - 0.04 / 0.25);
    expect(pts[1]!.skill).toBeCloseTo(1 - 0.34 / 0.25);
  });
});

describe('best calls and painful misses', () => {
  it('splits confident calls by correctness and sorts by loss', () => {
    const ctx = testCtx();
    const fs = [
      resolved(ctx, 0.9, 'yes'), // best, loss .01
      resolved(ctx, 0.7, 'yes'), // best, loss .09
      resolved(ctx, 0.55, 'yes'), // not confident → neither
      resolved(ctx, 0.2, 'no'), // best (confident "no"), loss .04
      resolved(ctx, 0.95, 'no'), // miss, loss .9025
      resolved(ctx, 0.3, 'yes'), // miss, loss .49
      resolved(ctx, 0.5, 'no'), // 50% → neither
      resolved(ctx, 0.9, 'annulled'), // excluded
    ];
    expect(bestCalls(fs, []).map((m) => m.p)).toEqual([0.9, 0.2, 0.7]);
    expect(painfulMisses(fs, []).map((m) => m.p)).toEqual([0.95, 0.3]);
  });

  it('uses the final probability by default and initial on request', () => {
    const ctx = testCtx();
    let f = createForecast({ statement: 's', domain: 'personal', resolveBy: '2026-03-01', resolutionCriteria: 'c', probability: 0.9 }, ctx);
    ctx.advance(1);
    f = reviseProbability(f, { probability: 0.4, reason: 'new info' }, ctx);
    ctx.advance(1);
    f = resolveForecast(f, { outcome: 'no', note: 'n' }, ctx);
    // final 0.4 on a "no" outcome is a confident-enough correct call; initial 0.9 was a confident miss
    expect(bestCalls([f], []).map((m) => m.p)).toEqual([0.4]);
    expect(painfulMisses([f], [])).toHaveLength(0);
    expect(painfulMisses([f], [], 'initial').map((m) => m.p)).toEqual([0.9]);
  });

  it('marks forecasts that have a user-written post-mortem', () => {
    const ctx = testCtx();
    const f = resolved(ctx, 0.9, 'no');
    const llm = createReview({ targetType: 'forecast', targetId: f.id, body: 'llm says' }, ctx, { kind: 'llm', model: 'X' });
    expect(hasPostmortem(f.id, [llm])).toBe(false);
    const mine = createReview({ targetType: 'forecast', targetId: f.id, body: '간과한 것' }, ctx);
    expect(hasPostmortem(f.id, [llm, mine])).toBe(true);
    expect(painfulMisses([f], [mine])[0]!.reviewed).toBe(true);
  });
});

describe('long game', () => {
  it('lists open forecasts by time remaining with elapsed progress', () => {
    const ctx = testCtx('2026-01-01T00:00:00.000Z');
    const near = createForecast({ statement: 'near', domain: 'personal', resolveBy: '2026-02-01', resolutionCriteria: 'c', probability: 0.5 }, ctx);
    const far = createForecast({ statement: 'far', domain: 'personal', resolveBy: '2027-01-01', resolutionCriteria: 'c', probability: 0.5 }, ctx);
    const done = resolved(ctx, 0.8, 'yes', '2026-06-01');
    const rows = longGame([near, far, done], '2026-01-11');
    expect(rows.map((r) => r.forecast.statement)).toEqual(['far', 'near']);
    expect(rows[1]!.elapsedDays).toBe(10);
    expect(rows[1]!.totalDays).toBe(31);
    expect(rows[1]!.progress).toBeCloseTo(10 / 31);
    expect(rows[0]!.remainingDays).toBe(355);
    // overdue forecasts are not "in play"
    expect(longGame([near], '2026-02-02')).toHaveLength(0);
  });

  it('collects resolved long-horizon forecasts', () => {
    const ctx = testCtx('2026-01-01T00:00:00.000Z');
    const short = resolved(ctx, 0.8, 'yes', '2026-03-01');
    const long = resolved(ctx, 0.8, 'yes', '2026-12-01');
    expect(longResolved([short, long], []).map((m) => m.forecast.id)).toEqual([long.id]);
  });
});

describe('calibration statements and domains', () => {
  it('reports buckets with enough samples, largest gap first', () => {
    const xs = [item(0.7, 1), item(0.7, 0), item(0.7, 0), item(0.72, 0), item(0.1, 0), item(0.1, 0), item(0.15, 0), item(0.9, 1)];
    const st = calibrationStatements(xs, 3);
    expect(st).toHaveLength(2);
    expect(st[0]!.n).toBe(4);
    expect(st[0]!.said).toBeCloseTo(0.705);
    expect(st[0]!.happened).toBeCloseTo(0.25);
  });

  it('ranks domains by skill with a minimum sample', () => {
    const xs = [item(0.9, 1, 'a'), item(0.9, 1, 'a'), item(0.1, 0, 'a'), item(0.6, 0, 'b'), item(0.6, 0, 'b'), item(0.6, 1, 'b'), item(0.9, 1, 'c')];
    expect(domainStrengths(xs).map((d) => d.domain)).toEqual(['a', 'b']);
  });
});

describe('decision expectation gaps', () => {
  it('computes signed relative gaps for numbers and point gaps for scales', () => {
    const ctx = testCtx();
    let d = createDecision({
      title: 'commute',
      options: [{ id: 'o', label: 'bus' }],
      predictions: [
        { id: 't', metric: 'time', kind: 'number', expected: 40, unit: '분' },
        { id: 's', metric: 'sat', kind: 'scale', expected: 7 },
        { id: 'x', metric: 'note', kind: 'text', expected: 'fine' },
      ],
    }, ctx);
    d = decide(d, { chosenOptionId: 'o' }, ctx);
    ctx.advance(3);
    d = addCheckIn(d, { date: '2026-01-04', actuals: { t: 50, s: 6, x: 'ok' } }, ctx);
    const gaps = decisionBiases([d]);
    expect(gaps.map((g) => g.metric)).toEqual(['time', 'sat']);
    expect(gaps[0]!.gap).toBeCloseTo(0.25);
    expect(gaps[1]!.gap).toBe(-1);
  });
});
