import { describe, expect, it } from 'vitest';
import * as A from './actions';
import { emptyDB } from './schema';
import { testCtx } from './testCtx';

describe('document actions', () => {
  it('append an audit event for every change, with author', () => {
    const ctx = testCtx();
    let db = emptyDB('real', ctx.now());
    let f;
    [db, f] = A.createForecast(db, { statement: 's', domain: 'economy', resolveBy: '2026-12-31', resolutionCriteria: 'c', probability: 0.5 }, ctx);
    db = A.reviseForecast(db, f.id, { probability: 0.6, reason: 'r' }, ctx);
    [db] = A.addReview(db, { targetType: 'forecast', targetId: f.id, body: 'LLM says' }, ctx, { kind: 'llm', model: 'Claude' });
    expect(db.events.map((e) => e.type)).toEqual(['forecast.created', 'forecast.revised', 'review.added']);
    expect(db.events[2]!.author).toMatchObject({ kind: 'llm', model: 'Claude' });
    expect(db.reviews[0]!.author.kind).toBe('llm');
    expect(f.isSample).toBeUndefined();
  });

  it('flags records created in the demo workspace as sample data', () => {
    const ctx = testCtx();
    const [, f] = A.createForecast(emptyDB('demo', ctx.now()), { statement: 's', domain: 'x', resolveBy: '2026-12-31', resolutionCriteria: 'c', probability: 0.5 }, ctx);
    expect(f.isSample).toBe(true);
  });

  it('requires a model name for LLM reviews and only deletes draft decisions', () => {
    const ctx = testCtx();
    let db = emptyDB('real', ctx.now());
    let d;
    [db, d] = A.createDecision(db, { title: 't', options: [{ id: 'a', label: 'A' }] }, ctx);
    expect(() => A.addReview(db, { targetType: 'decision', targetId: d.id, body: 'x' }, ctx, { kind: 'llm', model: ' ' })).toThrow('model_required');
    const decided = A.decide(db, d.id, { chosenOptionId: 'a' }, ctx);
    expect(() => A.deleteEntity(decided, 'decisions', d.id, ctx)).toThrow('only_draft_deletable');
    expect(A.deleteEntity(db, 'decisions', d.id, ctx).decisions).toHaveLength(0);
  });
});
