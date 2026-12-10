import { describe, expect, it } from 'vitest';
import { addClarification, cancelForecast, createForecast, currentProbability, forecastStatus, initialProbability, resolveForecast, reviseProbability, updateForecastMeta } from './forecast';
import { verifyForecast } from './integrity';
import { testCtx } from './testCtx';
import { DomainError } from './util';

const base = {
  statement: '2026년 말 한국은행 기준금리가 2.5% 이하이다',
  domain: 'economy',
  resolveBy: '2026-12-31',
  resolutionCriteria: '한국은행 공식 발표 기준금리',
  probability: 0.6,
};

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as DomainError).code;
  }
  return null;
};

describe('forecast lifecycle', () => {
  it('creates a forecast with a verifiable initial revision', () => {
    const ctx = testCtx();
    const f = createForecast(base, ctx);
    expect(f.revisions).toHaveLength(1);
    expect(initialProbability(f)).toBe(0.6);
    expect(f.revisions[0]!.prevHash).toBe(f.lockHash);
    expect(verifyForecast(f)).toEqual([]);
  });

  it('rejects invalid input', () => {
    const ctx = testCtx();
    expect(code(() => createForecast({ ...base, statement: '  ' }, ctx))).toBe('statement_required');
    expect(code(() => createForecast({ ...base, resolutionCriteria: '' }, ctx))).toBe('criteria_required');
    expect(code(() => createForecast({ ...base, probability: 1.2 }, ctx))).toBe('invalid_probability');
    expect(code(() => createForecast({ ...base, resolveBy: '2025-12-31' }, ctx))).toBe('deadline_in_past');
  });

  it('appends revisions and preserves the initial forecast', () => {
    const ctx = testCtx();
    let f = createForecast(base, ctx);
    ctx.advance(10);
    f = reviseProbability(f, { probability: 0.7, reason: '물가 둔화' }, ctx);
    ctx.advance(10);
    f = reviseProbability(f, { probability: 0.45, reason: '환율 급등' }, ctx);
    expect(f.revisions.map((r) => r.probability)).toEqual([0.6, 0.7, 0.45]);
    expect(initialProbability(f)).toBe(0.6);
    expect(currentProbability(f)).toBe(0.45);
    expect(verifyForecast(f)).toEqual([]);
  });

  it('requires a reason for every revision', () => {
    const ctx = testCtx();
    const f = createForecast(base, ctx);
    expect(code(() => reviseProbability(f, { probability: 0.5, reason: ' ' }, ctx))).toBe('reason_required');
  });

  it('blocks revisions after resolution, after cancellation, and after the deadline', () => {
    const ctx = testCtx();
    const f = createForecast(base, ctx);
    const resolved = resolveForecast(f, { outcome: 'yes', note: '12월 금통위 2.5% 동결' }, ctx);
    expect(code(() => reviseProbability(resolved, { probability: 0.9, reason: 'x' }, ctx))).toBe('forecast_resolved');
    const cancelled = cancelForecast(f, '명제가 모호함', ctx);
    expect(code(() => reviseProbability(cancelled, { probability: 0.9, reason: 'x' }, ctx))).toBe('forecast_cancelled');
    ctx.set('2027-01-02T12:00:00.000Z');
    expect(code(() => reviseProbability(f, { probability: 0.9, reason: 'x' }, ctx))).toBe('past_deadline');
  });

  it('requires evidence or a note to resolve, and cannot resolve twice', () => {
    const ctx = testCtx();
    const f = createForecast(base, ctx);
    expect(code(() => resolveForecast(f, { outcome: 'no' }, ctx))).toBe('evidence_required');
    const r = resolveForecast(f, { outcome: 'no', evidence: [{ url: 'https://www.bok.or.kr' }] }, ctx);
    expect(r.resolution?.outcome).toBe('no');
    expect(verifyForecast(r)).toEqual([]);
    expect(code(() => resolveForecast(r, { outcome: 'yes', note: 'x' }, ctx))).toBe('forecast_resolved');
    expect(code(() => cancelForecast(r, 'x', ctx))).toBe('forecast_resolved');
  });

  it('allows clarifications and metadata changes without touching locked content', () => {
    const ctx = testCtx();
    let f = createForecast(base, ctx);
    f = addClarification(f, '기준금리는 연말 마지막 금통위 결정 기준', ctx);
    f = updateForecastMeta(f, { domain: 'politics', tags: ['금리'] }, ctx);
    expect(f.statement).toBe(base.statement);
    expect(f.clarifications).toHaveLength(1);
    expect(verifyForecast(f)).toEqual([]);
  });

  it('computes status including overdue', () => {
    const ctx = testCtx();
    const f = createForecast(base, ctx);
    expect(forecastStatus(f, '2026-06-01')).toBe('open');
    expect(forecastStatus(f, '2027-01-01')).toBe('overdue');
    expect(forecastStatus(cancelForecast(f, 'x', ctx), '2026-06-01')).toBe('cancelled');
  });
});

describe('cover image URL', () => {
  it('accepts http(s) URLs, rejects others, and never touches locked hashes', () => {
    const ctx = testCtx();
    expect(code(() => createForecast({ ...base, imageUrl: 'javascript:alert(1)' }, ctx))).toBe('invalid_url');
    expect(code(() => createForecast({ ...base, imageUrl: 'not a url' }, ctx))).toBe('invalid_url');
    const f = createForecast({ ...base, imageUrl: '  https://example.com/a.jpg ' }, ctx);
    expect(f.imageUrl).toBe('https://example.com/a.jpg');
    const g = updateForecastMeta(f, { imageUrl: '' }, ctx);
    expect(g.imageUrl).toBe('');
    expect(g.lockHash).toBe(f.lockHash);
    expect(verifyForecast(g)).toEqual([]);
    const r = resolveForecast(f, { outcome: 'yes', note: 'ok' }, ctx);
    const h = updateForecastMeta(r, { imageUrl: 'http://example.com/b.png' }, ctx);
    expect(verifyForecast(h)).toEqual([]);
    expect(code(() => updateForecastMeta(f, { imageUrl: 'ftp://x/y' }, ctx))).toBe('invalid_url');
  });
});
