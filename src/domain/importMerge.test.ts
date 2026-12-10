import { describe, expect, it } from 'vitest';
import * as A from './actions';
import { parseDB, planImport, type MergePlan } from './importMerge';
import { emptyDB, type DecisionDB } from './schema';
import { testCtx } from './testCtx';
import { exportJSON } from './export';

function seed() {
  const ctx = testCtx();
  let db = emptyDB('real', ctx.now());
  let f;
  [db, f] = A.createForecast(db, { statement: 'S', domain: 'economy', resolveBy: '2026-12-31', resolutionCriteria: 'C', probability: 0.4 }, ctx);
  let d;
  [db, d] = A.createDecision(db, { title: 'D', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], predictions: [{ id: 'p', metric: 'm', kind: 'number', expected: 10 }] }, ctx);
  db = A.decide(db, d.id, { chosenOptionId: 'a' }, ctx);
  let r;
  [db, r] = A.createRetrospective(db, { title: 'R', options: [{ id: 'x', label: 'X', chosen: true }, { id: 'y', label: 'Y', chosen: false }] }, ctx);
  return { db, ctx, f, d, r };
}

const ok = (p: ReturnType<typeof planImport>): MergePlan => {
  if (!p.ok) throw new Error(p.errors.join(','));
  return p;
};
const clone = (db: DecisionDB) => structuredClone(db);

describe('parseDB', () => {
  it('rejects invalid JSON and schema violations, accepts own export', () => {
    expect(parseDB('{nope').ok).toBe(false);
    const bad = parseDB(JSON.stringify({ app: 'decision', schemaVersion: 1, workspace: 'real' }));
    expect(bad.ok).toBe(false);
    const { db } = seed();
    const round = parseDB(exportJSON(db));
    expect(round.ok).toBe(true);
    if (round.ok) expect(round.db).toEqual(db);
  });
});

describe('planImport (file)', () => {
  it('blocks demo data from entering the real workspace', () => {
    const { db, ctx } = seed();
    const demo = { ...emptyDB('demo', ctx.now()) };
    expect(planImport(db, demo, { mode: 'merge', source: { kind: 'file' }, ctx })).toEqual({ ok: false, errors: ['demo_into_real'] });
    const sneaky = clone(db);
    sneaky.forecasts[0]!.isSample = true;
    expect(planImport(emptyDB('real', ctx.now()), sneaky, { mode: 'merge', source: { kind: 'file' }, ctx })).toEqual({ ok: false, errors: ['sample_records_in_real'] });
  });

  it('merges new revisions from another device (prefix extension)', () => {
    const { db, ctx, f } = seed();
    ctx.advance(3);
    const phone = A.reviseForecast(clone(db), f.id, { probability: 0.55, reason: '새 지표' }, ctx);
    const plan = ok(planImport(db, phone, { mode: 'merge', source: { kind: 'file' }, ctx }));
    expect(plan.updated.map((u) => u.id)).toEqual([f.id]);
    expect(plan.result.forecasts[0]!.revisions).toHaveLength(2);
    // importing the older copy back changes nothing
    const back = ok(planImport(plan.result, db, { mode: 'merge', source: { kind: 'file' }, ctx }));
    expect(back.updated).toHaveLength(0);
    expect(back.rejected).toHaveLength(0);
  });

  it('rejects edits to locked forecast fields and tampered probabilities', () => {
    const { db, ctx, f } = seed();
    const edited = clone(db);
    edited.forecasts[0]!.statement = 'S (rewritten after the fact)';
    let plan = ok(planImport(db, edited, { mode: 'merge', source: { kind: 'file' }, ctx }));
    expect(plan.rejected[0]).toMatchObject({ id: f.id });
    expect(plan.result.forecasts[0]!.statement).toBe('S');

    const tampered = clone(db);
    tampered.forecasts[0]!.revisions[0]!.probability = 0.99;
    plan = ok(planImport(db, tampered, { mode: 'merge', source: { kind: 'file' }, ctx }));
    expect(plan.integrityWarnings.map((w) => w.id)).toContain(f.id);
    expect(plan.rejected[0]).toMatchObject({ id: f.id });
    expect(plan.result.forecasts[0]!.revisions[0]!.probability).toBe(0.4);
  });

  it('rejects diverging revision histories', () => {
    const { db, ctx, f } = seed();
    ctx.advance(1);
    const pc = A.reviseForecast(clone(db), f.id, { probability: 0.5, reason: 'pc' }, ctx);
    const phone = A.reviseForecast(clone(db), f.id, { probability: 0.6, reason: 'phone' }, ctx);
    const plan = ok(planImport(pc, phone, { mode: 'merge', source: { kind: 'file' }, ctx }));
    expect(plan.rejected[0]).toMatchObject({ id: f.id, reason: 'revision_conflict' });
  });

  it('unions decision check-ins and rejects changes to locked predictions', () => {
    const { db, ctx, d } = seed();
    const a = A.addCheckIn(clone(db), d.id, { date: '2026-01-05', actuals: { p: 12 } }, ctx);
    const b = A.addCheckIn(clone(db), d.id, { date: '2026-01-09', actuals: { p: 14 } }, ctx);
    const plan = ok(planImport(a, b, { mode: 'merge', source: { kind: 'file' }, ctx }));
    expect(plan.result.decisions[0]!.checkIns.map((c) => c.date)).toEqual(['2026-01-05', '2026-01-09']);

    const edited = clone(db);
    edited.decisions[0]!.predictions[0]!.expected = 99;
    const p2 = ok(planImport(db, edited, { mode: 'merge', source: { kind: 'file' }, ctx }));
    expect(p2.rejected.map((r) => r.id)).toContain(d.id);
    expect(p2.result.decisions[0]!.predictions[0]!.expected).toBe(10);
  });

  it('replace mode restores a backup', () => {
    const { db, ctx } = seed();
    const plan = ok(planImport(emptyDB('real', ctx.now()), db, { mode: 'replace', source: { kind: 'file' }, ctx }));
    expect(plan.result.forecasts).toHaveLength(1);
    expect(plan.result.events.at(-1)!.type).toBe('import.replace');
  });
});

describe('planImport (llm)', () => {
  it('accepts only added reviews/lessons/counterfactuals and stamps them as LLM-authored', () => {
    const { db, ctx, r, f } = seed();
    const fromLlm = clone(db);
    const retro = fromLlm.retrospectives[0]!;
    retro.lessons.push({ id: 'llm-1', text: '대안별 4년 총비용을 계산하라', author: { kind: 'user' }, createdAt: ctx.now() });
    retro.counterfactuals.push({ id: 'llm-2', optionId: 'y', speculation: 'Y였다면 통학이 짧았을 것', confidence: 'low', hypothetical: true, author: { kind: 'user' }, createdAt: ctx.now() });
    retro.counterfactuals.push({ id: 'llm-3', optionId: 'x', speculation: '선택한 대안에 대한 가상결과', confidence: 'low', hypothetical: true, author: { kind: 'user' }, createdAt: ctx.now() });
    retro.actualOutcome = 'LLM이 고쳐 쓴 실제 결과';
    fromLlm.reviews.push({ id: 'llm-4', createdAt: ctx.now(), targetType: 'retrospective', targetId: r.id, author: { kind: 'user' }, kind: 'structured', body: '', structured: { summary: '요약', hindsightBias: [], missingVariables: ['통학비'], wrongAssumptions: [], lessons: [], counterfactualNotes: [], questionsForUser: [] } });
    fromLlm.forecasts[0]!.revisions[0]!.probability = 0.9;

    const plan = ok(planImport(db, fromLlm, { mode: 'merge', source: { kind: 'llm', model: 'GPT-5' }, ctx }));
    const res = plan.result;
    const rr = res.retrospectives[0]!;
    expect(rr.actualOutcome).toBe('');
    expect(rr.lessons).toHaveLength(1);
    expect(rr.lessons[0]!.author).toMatchObject({ kind: 'llm', model: 'GPT-5' });
    expect(rr.counterfactuals.map((c) => c.id)).toEqual(['llm-2']);
    expect(res.reviews[0]!.author).toMatchObject({ kind: 'llm', model: 'GPT-5' });
    expect(res.forecasts[0]!.revisions[0]!.probability).toBe(0.4);
    expect(plan.rejected.map((x) => x.id)).toEqual(expect.arrayContaining([f.id, r.id, 'llm-3']));
  });

  it('cannot replace the database', () => {
    const { db, ctx } = seed();
    expect(planImport(db, db, { mode: 'replace', source: { kind: 'llm', model: 'x' }, ctx }).ok).toBe(false);
  });
});
