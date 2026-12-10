import { describe, expect, it } from 'vitest';
import { addCheckIn, closeDecision, createDecision, decide, isReviewDue, predictionRows, updateDecision, weightedScores } from './decision';
import { testCtx } from './testCtx';
import type { DomainError } from './util';

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as DomainError).code;
  }
  return null;
};

function draft() {
  const ctx = testCtx('2026-03-01T09:00:00.000Z');
  const d = createDecision(
    {
      title: '교대 인근 버스 통학',
      criteria: [{ id: 'c-time', name: '시간', weight: 3 }, { id: 'c-cost', name: '비용', weight: 1 }],
      options: [
        { id: 'bus', label: '버스 통학', scores: { 'c-time': 2, 'c-cost': 5 } },
        { id: 'room', label: '자취', scores: { 'c-time': 5, 'c-cost': 1 } },
        { id: 'bike', label: '자전거', scores: { 'c-time': 4 } },
      ],
      predictions: [
        { id: 'p-time', metric: '편도 통학시간', kind: 'number', expected: 40, unit: '분' },
        { id: 'p-fatigue', metric: '피로도', kind: 'scale', expected: 4 },
      ],
      reviewIntervalDays: 14,
    },
    ctx,
  );
  return { d, ctx };
}

describe('weighted comparison', () => {
  it('computes weighted means and missing scores', () => {
    const { d } = draft();
    const ws = weightedScores(d);
    expect(ws.find((w) => w.optionId === 'bus')!.weighted).toBeCloseTo((2 * 3 + 5 * 1) / 4);
    expect(ws.find((w) => w.optionId === 'room')!.weighted).toBeCloseTo((5 * 3 + 1) / 4);
    expect(ws.find((w) => w.optionId === 'bike')).toMatchObject({ weighted: 4, missing: 1 });
  });
  it('rejects scores outside 1–5', () => {
    const ctx = testCtx();
    expect(code(() => createDecision({ title: 't', criteria: [{ id: 'c', name: 'c', weight: 1 }], options: [{ label: 'a', scores: { c: 6 } }] }, ctx))).toBe('invalid_score');
  });
});

describe('tags after the decision is locked', () => {
  it('can still be edited and cleared', () => {
    const { d, ctx } = draft();
    const decided = decide(d, { chosenOptionId: 'bus', reason: '비용' }, ctx);
    const tagged = updateDecision(decided, { tags: ['통학', '학교'] }, ctx);
    expect(tagged.tags).toEqual(['통학', '학교']);
    expect(updateDecision(tagged, { tags: [] }, ctx).tags).toEqual([]);
    expect(updateDecision(tagged, { title: '버스 통학 확정' }, ctx).tags).toEqual(['통학', '학교']);
  });
});

describe('decide & lock', () => {
  it('locks options, criteria and predictions after deciding', () => {
    const { d, ctx } = draft();
    const decided = decide(d, { chosenOptionId: 'bus', reason: '비용' }, ctx);
    expect(decided.status).toBe('decided');
    expect(decided.lockHash).toBeTruthy();
    expect(decided.nextReviewAt).toBe('2026-03-15');
    expect(code(() => updateDecision(decided, { predictions: [] }, ctx))).toBe('decision_locked');
    expect(code(() => updateDecision(decided, { options: [{ label: 'x' }] }, ctx))).toBe('decision_locked');
    expect(updateDecision(decided, { title: '새 제목' }, ctx).title).toBe('새 제목');
    expect(code(() => decide(decided, { chosenOptionId: 'room' }, ctx))).toBe('already_decided');
  });
  it('rejects unknown options', () => {
    const { d, ctx } = draft();
    expect(code(() => decide(d, { chosenOptionId: 'nope' }, ctx))).toBe('unknown_option');
  });
});

describe('check-ins', () => {
  it('records actuals, compares with expectations and schedules the next review', () => {
    const { d, ctx } = draft();
    let x = decide(d, { chosenOptionId: 'bus' }, ctx);
    expect(code(() => addCheckIn(d, { date: '2026-03-10', actuals: {} }, ctx))).toBe('not_decided');
    x = addCheckIn(x, { date: '2026-03-14', actuals: { 'p-time': 55, 'p-fatigue': 6 }, satisfaction: 5, note: '환승이 김' }, ctx);
    const rows = predictionRows(x);
    expect(rows[0]).toMatchObject({ actual: 55, diff: 15 });
    expect(rows[0]!.absPctError).toBeCloseTo(0.375);
    expect(rows[1]).toMatchObject({ actual: 6, diff: 2, absPctError: null });
    expect(x.nextReviewAt).toBe('2026-03-28');
    expect(isReviewDue(x, '2026-03-27')).toBe(false);
    expect(isReviewDue(x, '2026-03-28')).toBe(true);
  });
  it('validates check-in values', () => {
    const { d, ctx } = draft();
    const x = decide(d, { chosenOptionId: 'bus' }, ctx);
    expect(code(() => addCheckIn(x, { date: '2026-03-10', actuals: { nope: 1 } }, ctx))).toBe('unknown_prediction');
    expect(code(() => addCheckIn(x, { date: '2026-03-10', actuals: { 'p-fatigue': 11 } }, ctx))).toBe('scale_out_of_range');
    expect(code(() => addCheckIn(x, { date: '2026-02-01', actuals: { 'p-time': 30 } }, ctx))).toBe('checkin_before_decision');
    expect(code(() => addCheckIn(x, { date: '2026-03-10', actuals: {} }, ctx))).toBe('empty_checkin');
  });
  it('closes a decision and stops reminders', () => {
    const { d, ctx } = draft();
    const closed = closeDecision(decide(d, { chosenOptionId: 'bus' }, ctx), '한 학기 완료', ctx);
    expect(closed).toMatchObject({ status: 'closed', nextReviewAt: null });
    expect(code(() => addCheckIn(closed, { date: '2026-04-01', actuals: { 'p-time': 1 } }, ctx))).toBe('not_decided');
  });
});
