import { describe, expect, it } from 'vitest';
import { createForecast, resolveForecast, reviseProbability } from './forecast';
import { createDecision, decide } from './decision';
import { verifyDB, verifyDecision, verifyForecast } from './integrity';
import { emptyDB, Forecast } from './schema';
import { testCtx } from './testCtx';

function sample() {
  const ctx = testCtx();
  let f = createForecast({ statement: 'S', domain: 'economy', resolveBy: '2026-12-31', resolutionCriteria: 'C', probability: 0.3 }, ctx);
  ctx.advance(1);
  f = reviseProbability(f, { probability: 0.4, reason: 'r1' }, ctx);
  ctx.advance(1);
  f = reviseProbability(f, { probability: 0.5, reason: 'r2' }, ctx);
  return { f, ctx };
}

describe('removed domains', () => {
  it('moves climate records to other when read, without breaking the hash chain', () => {
    const { f } = sample();
    const read = Forecast.parse({ ...f, domain: 'climate' });
    expect(read.domain).toBe('other');
    expect(verifyForecast(read)).toEqual([]);
    expect(Forecast.parse({ ...f, domain: 'real_estate' }).domain).toBe('economy');
    for (const d of ['sports', 'career', 'culture', 'health']) expect(Forecast.parse({ ...f, domain: d }).domain).toBe(d);
    expect(Forecast.parse({ ...f, domain: 'my-custom' }).domain).toBe('my-custom');
  });
});

describe('integrity', () => {
  it('detects editing the initial probability after the fact', () => {
    const { f } = sample();
    const tampered = structuredClone(f);
    tampered.revisions[0]!.probability = 0.9;
    expect(verifyForecast(tampered).map((i) => i.code)).toContain('revision_hash_mismatch');
  });

  it('detects editing a locked field (statement / criteria / deadline)', () => {
    const { f } = sample();
    expect(verifyForecast({ ...f, statement: 'S (edited)' }).map((i) => i.code)).toContain('lock_mismatch');
    expect(verifyForecast({ ...f, resolveBy: '2027-12-31' }).map((i) => i.code)).toContain('lock_mismatch');
  });

  it('detects removing a revision from the middle of the history', () => {
    const { f } = sample();
    const cut = { ...f, revisions: [f.revisions[0]!, f.revisions[2]!] };
    expect(verifyForecast(cut).map((i) => i.code)).toContain('revision_chain_broken');
  });

  it('detects changing the resolution outcome', () => {
    const { f, ctx } = sample();
    const r = resolveForecast(f, { outcome: 'no', note: 'n' }, ctx);
    expect(verifyForecast(r)).toEqual([]);
    const flipped = { ...r, resolution: { ...r.resolution!, outcome: 'yes' as const } };
    expect(verifyForecast(flipped).map((i) => i.code)).toContain('resolution_hash_mismatch');
  });

  it('detects edits to a decided decision', () => {
    const ctx = testCtx();
    let d = createDecision({ title: 'T', options: [{ label: 'A' }, { label: 'B' }], predictions: [{ metric: '통학시간', kind: 'number', expected: 40, unit: '분' }] }, ctx);
    d = decide(d, { chosenOptionId: d.options[0]!.id }, ctx);
    expect(verifyDecision(d)).toEqual([]);
    const t = structuredClone(d);
    t.predictions[0]!.expected = 25;
    expect(verifyDecision(t).map((i) => i.code)).toEqual(['decision_lock_mismatch']);
    const db = { ...emptyDB('real', ctx.now()), decisions: [t] };
    expect(verifyDB(db).get(t.id)).toBeDefined();
  });
});
