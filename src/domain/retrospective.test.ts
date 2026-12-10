import { describe, expect, it } from 'vitest';
import { addCounterfactual, addLesson, addSatisfaction, chosenOption, createRetrospective, latestSatisfaction, updateRetrospective } from './retrospective';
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

const input = {
  title: '대학 선택',
  decidedOn: '2021-02-01',
  options: [
    { id: 'jnu', label: '전남대학교', chosen: true },
    { id: 'cbnu', label: '충북대학교', chosen: false },
  ],
  actualOutcome: '전공 만족, 통학 부담',
};

describe('retrospective tags', () => {
  it('can be replaced and cleared through update', () => {
    const ctx = testCtx('2026-03-01T09:00:00.000Z');
    const r = createRetrospective({ ...input, tags: ['진학'] }, ctx);
    const next = updateRetrospective(r, { tags: ['진학', '학교'] }, ctx);
    expect(next.tags).toEqual(['진학', '학교']);
    expect(updateRetrospective(next, { tags: [] }, ctx).tags).toEqual([]);
    expect(updateRetrospective(next, { title: '대학 선택 복기' }, ctx).tags).toEqual(['진학', '학교']);
  });
});

describe('retrospective', () => {
  it('requires exactly one chosen option', () => {
    const ctx = testCtx();
    expect(code(() => createRetrospective({ ...input, options: input.options.map((o) => ({ ...o, chosen: true })) }, ctx))).toBe('exactly_one_chosen');
    expect(chosenOption(createRetrospective(input, ctx))!.label).toBe('전남대학교');
  });

  it('keeps counterfactuals hypothetical and only for options not taken', () => {
    const ctx = testCtx();
    let r = createRetrospective(input, ctx);
    expect(code(() => addCounterfactual(r, { optionId: 'jnu', speculation: 'x', confidence: 'low' }, ctx))).toBe('counterfactual_on_chosen');
    r = addCounterfactual(r, { optionId: 'cbnu', speculation: '집에서 가까웠을 것', confidence: 'medium' }, ctx);
    expect(r.counterfactuals[0]).toMatchObject({ hypothetical: true, optionId: 'cbnu' });
    // switching the chosen option would turn a counterfactual into the "actual" path → refused
    expect(code(() => updateRetrospective(r, { options: input.options.map((o) => ({ ...o, chosen: !o.chosen })) }, ctx))).toBe('counterfactual_option_conflict');
  });

  it('tracks satisfaction history and lessons with authorship', () => {
    const ctx = testCtx();
    let r = createRetrospective(input, ctx);
    r = addSatisfaction(r, { score: 6 }, ctx);
    r = addSatisfaction(r, { score: 8, note: '취업 후' }, ctx);
    expect(latestSatisfaction(r)).toBe(8);
    expect(code(() => addSatisfaction(r, { score: 11 }, ctx))).toBe('invalid_satisfaction');
    r = addLesson(r, '통학 비용을 4년 총액으로 계산할 것', ctx, { kind: 'llm', model: 'Claude' });
    expect(r.lessons[0]!.author).toEqual({ kind: 'llm', model: 'Claude' });
  });
});
