import { describe, expect, it } from 'vitest';
import { emptyDB } from './constants';
import { createForecast, resolveForecast, reviseProbability } from './forecast';
import { verifyForecast } from './integrity';
import { addAiQuote, awaitingTrade, marketPrice, marketResult, marketSummary, payoff, tape, tradeTarget } from './market';
import { buildQuotePackage, parseQuoteResponse } from './marketPackage';
import { planImport } from './importMerge';
import type { DecisionDB } from './schema';
import { testCtx } from './testCtx';
import { DomainError } from './util';

const base = { statement: '새 다리가 연말까지 개통한다', domain: 'society', resolveBy: '2026-12-31', resolutionCriteria: '시 공식 발표', probability: 0.5 };

describe('AI market', () => {
  it('LMSR payoff is the log-score improvement and is zero for no move', () => {
    const pay = payoff(0.5, 0.8);
    expect(pay.ifYes).toBeCloseTo(100 * Math.log(0.8 / 0.5));
    expect(pay.ifNo).toBeCloseTo(100 * Math.log(0.2 / 0.5));
    expect(payoff(0.62, 0.62)).toEqual({ ifYes: 0, ifNo: 0 });
  });

  it('trade targets step from the price and stay inside 1–99%', () => {
    expect(tradeTarget(0.62, 'yes', 'small')).toBe(0.67);
    expect(tradeTarget(0.62, 'no', 'big')).toBe(0.47);
    expect(tradeTarget(0.95, 'yes', 'big')).toBe(0.99);
    expect(tradeTarget(0.03, 'no', 'small')).toBe(0.01);
  });

  it('a quote waits for an answer; a trade is a revision priced from the quote', () => {
    const ctx = testCtx();
    let f = createForecast(base, ctx);
    expect(awaitingTrade(f)).toBe(false);
    ctx.advance(1);
    f = addAiQuote(f, { probability: 0.7, model: 'Claude', note: '공정률 95%' }, ctx);
    expect(awaitingTrade(f)).toBe(true);
    expect(marketPrice(f)).toBe(0.7);
    ctx.advance(1);
    f = reviseProbability(f, { probability: tradeTarget(marketPrice(f), 'yes', 'small'), reason: 'AI 70% → Yes 매수' }, ctx);
    expect(awaitingTrade(f)).toBe(false);
    expect(marketPrice(f)).toBe(0.75);
    expect(tape(f).map((x) => x.by)).toEqual(['me', 'ai', 'me']);
    // quotes sit outside the hash chain: the record still verifies
    expect(verifyForecast(f)).toEqual([]);
  });

  it('rejects quotes on closed or overdue forecasts and without a model', () => {
    const ctx = testCtx();
    const f = createForecast(base, ctx);
    const code = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as DomainError).code; } return null; };
    expect(code(() => addAiQuote(f, { probability: 0.5, model: ' ' }, ctx))).toBe('model_required');
    ctx.set('2027-01-02T00:00:00.000Z');
    expect(code(() => addAiQuote(f, { probability: 0.5, model: 'x' }, ctx))).toBe('past_deadline');
  });

  it('scores trades against the price right before them', () => {
    const ctx = testCtx();
    let f = createForecast(base, ctx); // my 50% before any AI price: not a trade
    ctx.advance(1);
    f = addAiQuote(f, { probability: 0.6, model: 'AI' }, ctx);
    ctx.advance(1);
    f = reviseProbability(f, { probability: 0.75, reason: 'buy' }, ctx); // 0.6 → 0.75
    ctx.advance(1);
    f = addAiQuote(f, { probability: 0.8, model: 'AI' }, ctx);
    ctx.advance(1);
    f = reviseProbability(f, { probability: 0.8, reason: 'agree' }, ctx); // 0.8 → 0.8, zero
    ctx.advance(1);
    f = resolveForecast(f, { outcome: 'yes', note: 'opened' }, ctx);
    const r = marketResult(f)!;
    expect(r.trades).toBe(2);
    expect(r.points).toBeCloseTo(100 * Math.log(0.75 / 0.6));
    expect(r.ai).toBe(0.8);
    expect(r.me).toBe(0.8);
    const s = marketSummary([f]);
    expect(s.traded).toBe(1);
    expect(s.wins).toBe(1);
    expect(s.myBrier).toBeCloseTo(0.04);
  });

  it('import merge keeps AI quotes from both sides', () => {
    const ctx = testCtx();
    const f = createForecast(base, ctx);
    ctx.advance(1);
    const a = addAiQuote(f, { probability: 0.6, model: 'A' }, ctx);
    ctx.advance(1);
    const b = addAiQuote(f, { probability: 0.4, model: 'B' }, ctx);
    const db = (x: typeof f): DecisionDB => ({ ...emptyDB('real', ctx.now()), forecasts: [x] });
    const plan = planImport(db(a), db(b), { mode: 'merge', source: { kind: 'file' }, ctx });
    expect(plan.ok).toBe(true);
    if (plan.ok) expect(plan.result.forecasts[0]!.aiQuotes.map((q) => q.model)).toEqual(['A', 'B']);
  });
});

describe('AI price package', () => {
  const ctx = testCtx();
  const f = createForecast({ ...base, rationale: '내 비밀 근거' }, ctx);
  const db: DecisionDB = { ...emptyDB('real', ctx.now()), forecasts: [f] };

  it('lists open statements without the user’s own numbers or rationale', () => {
    const pkg = buildQuotePackage(db, '2026-01-02');
    expect(pkg).toContain(f.id);
    expect(pkg).toContain('시 공식 발표');
    expect(pkg).not.toContain('내 비밀 근거');
    expect(pkg).not.toContain('"probability": 0.5');
  });

  it('parses a fenced reply, accepts percentages, skips nulls and flags unknown ids', () => {
    const reply = `근거는 이렇습니다.\n\`\`\`json\n${JSON.stringify({ model: 'Claude', quotes: [{ id: f.id, probability: 72, note: '공정률' }, { id: 'nope', probability: 0.3 }] })}\n\`\`\``;
    const p = parseQuoteResponse(reply, db, '2026-01-02');
    expect(p.model).toBe('Claude');
    expect(p.quotes).toHaveLength(1);
    expect(p.quotes[0]!.probability).toBe(0.72);
    expect(p.errors).toEqual(['unknown_id: nope']);
    const skip = parseQuoteResponse(JSON.stringify({ quotes: [{ id: f.id, probability: null }] }), db, '2026-01-02');
    expect(skip.skipped).toBe(1);
    expect(parseQuoteResponse('그냥 글', db, '2026-01-02').errors).toEqual(['no_json']);
  });
});
