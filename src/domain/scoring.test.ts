import { describe, expect, it } from 'vitest';
import { brierScore, byDomain, byHorizon, calibrationBins, decisionAccuracy, forecastCounts, hitRate, horizonBucket, overconfidence, probabilityAt, scoredForecasts, type ScoredForecast } from './scoring';
import { cancelForecast, createForecast, resolveForecast, reviseProbability } from './forecast';
import { addCheckIn, createDecision, decide } from './decision';
import { testCtx } from './testCtx';

const item = (p: number, o: 0 | 1, domain = 'economy', horizonDays = 100): ScoredForecast => ({ id: `${p}-${o}`, p, o, domain, horizonDays });

describe('Brier score', () => {
  it('matches hand-computed values', () => {
    expect(brierScore([item(0.8, 1)])).toBeCloseTo(0.04);
    expect(brierScore([item(0.8, 0)])).toBeCloseTo(0.64);
    expect(brierScore([item(0.8, 1), item(0.3, 0), item(0.5, 1)])).toBeCloseTo((0.04 + 0.09 + 0.25) / 3);
    expect(brierScore([])).toBeNull();
  });
});

describe('hit rate & overconfidence', () => {
  it('excludes 50% forecasts from hit rate', () => {
    expect(hitRate([item(0.5, 1), item(0.7, 1), item(0.2, 1)])).toEqual({ rate: 0.5, n: 2 });
  });
  it('is positive when confidence exceeds accuracy', () => {
    // 90% confident on 4 forecasts, only 2 right → conf 0.9, hit 0.5
    const xs = [item(0.9, 1), item(0.9, 0), item(0.1, 0), item(0.1, 1)];
    expect(overconfidence(xs)).toBeCloseTo(0.4);
    // 60% confident but always right → underconfident
    expect(overconfidence([item(0.6, 1), item(0.4, 0)])).toBeCloseTo(-0.4);
  });
});

describe('calibration bins', () => {
  it('puts boundaries in the upper bin and 1.0 in the last bin', () => {
    const bins = calibrationBins([item(0.1, 0), item(0.0, 0), item(0.95, 1), item(1, 1), item(0.95, 0)]);
    expect(bins).toHaveLength(10);
    expect(bins[0]!.n).toBe(1);
    expect(bins[1]!.n).toBe(1);
    expect(bins[9]!.n).toBe(3);
    expect(bins[9]!.observed).toBeCloseTo(2 / 3);
    expect(bins[5]!.meanP).toBeNull();
  });
});

describe('grouping', () => {
  it('groups by domain and horizon bucket', () => {
    expect(horizonBucket(29)).toBe('lt30');
    expect(horizonBucket(30)).toBe('m1to6');
    expect(horizonBucket(364)).toBe('m6to12');
    expect(horizonBucket(400)).toBe('gt12');
    const xs = [item(0.8, 1, 'economy', 10), item(0.6, 0, 'politics', 200), item(0.7, 1, 'economy', 500)];
    expect(byDomain(xs)[0]).toMatchObject({ key: 'economy', n: 2 });
    expect(byHorizon(xs).map((g) => g.n)).toEqual([1, 0, 1, 1]);
  });
});

describe('scoredForecasts', () => {
  it('excludes annulled, ambiguous, cancelled and open forecasts; separates counts', () => {
    const ctx = testCtx();
    const mk = (p: number) => createForecast({ statement: 's', domain: 'economy', resolveBy: '2026-06-30', resolutionCriteria: 'c', probability: p }, ctx);
    const fs = [
      resolveForecast(mk(0.8), { outcome: 'yes', note: 'n' }, ctx),
      resolveForecast(mk(0.3), { outcome: 'no', note: 'n' }, ctx),
      resolveForecast(mk(0.9), { outcome: 'annulled', note: '판정 불가' }, ctx),
      resolveForecast(mk(0.9), { outcome: 'ambiguous', note: '모호' }, ctx),
      cancelForecast(mk(0.9), '취소', ctx),
      mk(0.5),
    ];
    const items = scoredForecasts(fs);
    expect(items).toHaveLength(2);
    expect(brierScore(items)).toBeCloseTo((0.04 + 0.09) / 2);
    expect(forecastCounts(fs, '2026-03-01')).toMatchObject({ total: 6, scored: 2, yes: 1, no: 1, annulled: 1, ambiguous: 1, cancelled: 1, open: 1 });
    expect(forecastCounts(fs, '2026-07-01')).toMatchObject({ open: 0, overdue: 1 });
  });

  it('uses initial vs final probability, ignoring revisions after asOf', () => {
    const ctx = testCtx();
    let f = createForecast({ statement: 's', domain: 'x', resolveBy: '2026-12-31', resolutionCriteria: 'c', probability: 0.2 }, ctx);
    ctx.advance(30);
    const mid = ctx.now();
    f = reviseProbability(f, { probability: 0.6, reason: 'r' }, ctx);
    ctx.advance(30);
    f = reviseProbability(f, { probability: 0.9, reason: 'r' }, ctx);
    f = resolveForecast(f, { outcome: 'yes', note: 'n' }, ctx);
    expect(probabilityAt(f, 'initial')).toBe(0.2);
    expect(probabilityAt(f, 'final')).toBe(0.9);
    expect(probabilityAt(f, 'final', mid)).toBe(0.6);
    expect(scoredForecasts([f], { mode: 'initial' })[0]!.p).toBe(0.2);
    expect(scoredForecasts([f], { forecasterId: 'claude' })).toHaveLength(0);
  });
});

describe('decisionAccuracy', () => {
  it('computes mean absolute % error for numbers and mean diff for scales', () => {
    const ctx = testCtx();
    let d = createDecision({
      title: '버스 통학',
      options: [{ label: '버스' }, { label: '자취' }],
      predictions: [
        { metric: '통학시간', kind: 'number', expected: 40, unit: '분' },
        { metric: '피로도', kind: 'scale', expected: 4 },
        { metric: '느낌', kind: 'text', expected: '괜찮을 것' },
      ],
    }, ctx);
    d = decide(d, { chosenOptionId: d.options[0]!.id }, ctx);
    const [t, fat, feel] = d.predictions.map((p) => p.id) as [string, string, string];
    ctx.advance(14);
    d = addCheckIn(d, { date: '2026-01-15', actuals: { [t]: 50, [fat]: 7, [feel]: '힘듦' } }, ctx);
    const acc = decisionAccuracy([d]);
    expect(acc.numberN).toBe(1);
    expect(acc.meanAbsPctError).toBeCloseTo(0.25);
    expect(acc.meanScaleDiff).toBe(3);
  });
});
