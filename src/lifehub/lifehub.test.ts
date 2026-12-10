import { describe, expect, it } from 'vitest';
import * as A from '../domain/actions';
import { emptyDB, type DecisionDB } from '../domain/schema';
import { testCtx } from '../domain/testCtx';
import { verifyDB } from '../domain/integrity';
import { currentProbability } from '../domain/forecast';
import {
  applyProposal, autoApplicable, forecastRefs, isFromLifeHub, keyOfId, lifeHubId, matchForecast, parseProposal, planProposal, receiptsFromDB, type Proposal,
} from './proposals';
import { applyDeletions, contentKey, mergeJournals } from './syncDoc';
import { readSyncState, syncPass, type SyncHost } from './sync';
import { fetchProposals, queueRejection, sendReceipts, sendRejections, uploadRefs } from './inbox';
import { buildBoardTiles } from './board';
import { readBoardState, uploadBoard } from './boardUpload';
import type { Deps, KV } from './remote';
import { validateManifest } from './testing/boardSchema.js';

/* ---------- fixtures (all invented) ---------- */

const NOW = '2026-03-01T09:00:00.000Z';
const forecastItem = (over: Record<string, unknown> = {}, status = 'pending', id = 'k-forecast-0001') => ({
  key: `claude:${id}`,
  status,
  needs_app_review: false,
  candidate: {
    schema_version: 1, source: 'claude', idempotency_key: id, created_at: '2026-02-28T10:00:00Z', candidate_type: 'forecast',
    payload: { statement: '가상 도시 A의 새 다리가 연말까지 개통한다', resolve_by: '2026-12-31', resolution_criteria: '시청 공지로 확인', probability: 62.5, domain: 'society', ...over },
  },
  final_candidate: null,
});
const revisionItem = (forecast: string, over: Record<string, unknown> = {}, status = 'approved', id = 'k-revision-0001') => ({
  key: `claude:${id}`,
  status,
  needs_app_review: false,
  candidate: {
    schema_version: 1, source: 'claude', idempotency_key: id, created_at: '2026-02-28T12:00:00Z', candidate_type: 'forecast_revision',
    payload: { forecast, probability: 40, reason: '공사 지연 기사를 봤다', date: '2026-02-28', ...over },
  },
  final_candidate: null,
});

function seed() {
  const ctx = testCtx('2026-01-10T00:00:00.000Z');
  let db = emptyDB('real', ctx.now());
  [db] = A.createForecast(db, { statement: '가상 도시 A의 새 다리가 연말까지 개통한다', domain: 'society', resolveBy: '2026-12-31', resolutionCriteria: 'c', probability: 0.6 }, ctx);
  [db] = A.createForecast(db, { statement: '가상 회사 B의 매출이 연말까지 늘어난다', domain: 'economy', resolveBy: '2026-06-30', resolutionCriteria: 'c', probability: 0.3 }, ctx);
  ctx.set(NOW);
  return { db, ctx };
}
const must = (p: Proposal | null): Proposal => {
  if (!p) throw new Error('not parsed');
  return p;
};

/* ---------- proposals ---------- */

describe('parseProposal', () => {
  it('reads both types, takes the card edit and converts percent', () => {
    const p = must(parseProposal(forecastItem()));
    expect(p).toMatchObject({ type: 'forecast', probability: 0.625, resolveBy: '2026-12-31', status: 'pending', tags: [] });
    const edited = { ...forecastItem({}, 'approved'), final_candidate: { ...forecastItem().candidate, payload: { ...forecastItem().candidate.payload, probability: 70 } } };
    expect(must(parseProposal(edited)).probability).toBe(0.7);
    expect(must(parseProposal(revisionItem('다리')))).toMatchObject({ type: 'forecast_revision', probability: 0.4, status: 'approved' });
  });

  it('accepts sports and maps the removed climate domain to other', () => {
    expect(must(parseProposal(forecastItem({ domain: 'sports' })))).toMatchObject({ type: 'forecast', domain: 'sports' });
    expect(must(parseProposal(forecastItem({ domain: 'climate' })))).toMatchObject({ type: 'forecast', domain: 'other' });
    expect(must(parseProposal(forecastItem({ domain: 'real_estate' })))).toMatchObject({ type: 'forecast', domain: 'economy' });
    for (const d of ['career', 'culture', 'health']) expect(must(parseProposal(forecastItem({ domain: d })))).toMatchObject({ type: 'forecast', domain: d });
  });

  it('refuses anything outside the contract', () => {
    expect(parseProposal(forecastItem({ probability: 101 }))).toBeNull();
    expect(parseProposal(forecastItem({ probability: 33.33 }))).toBeNull();
    expect(parseProposal(forecastItem({ domain: 'astrology' }))).toBeNull();
    expect(parseProposal(forecastItem({ extra: 1 }))).toBeNull();
    expect(parseProposal(forecastItem({ resolve_by: '2026-02-30' }))).toBeNull();
    expect(parseProposal({ ...forecastItem(), key: 'claude:other-key-01' })).toBeNull();
    expect(parseProposal({ ...forecastItem(), status: 'rejected' })).toBeNull();
    expect(parseProposal(revisionItem('x', { reason: '' }))).toBeNull();
  });
});

describe('ids', () => {
  it('round-trip a key and fit the receipt id pattern', () => {
    const id = lifeHubId('claude:k-forecast-0001');
    expect(id).toMatch(/^[A-Za-z0-9_-]{1,128}$/);
    expect(keyOfId(id)).toBe('claude:k-forecast-0001');
    expect(keyOfId('3f2a-uuid')).toBeNull();
    expect(isFromLifeHub(id + '.r0')).toBe(true);
    expect(keyOfId(id + '.r0')).toBeNull();
  });
});

describe('matchForecast', () => {
  it('prefers exact statements, then phrases, ignoring spacing and symbols', () => {
    const { db } = seed();
    expect(matchForecast('가상 도시 A의 새 다리가 연말까지 개통한다!', db.forecasts)).toHaveLength(1);
    expect(matchForecast('새 다리가', db.forecasts).map((f) => f.domain)).toEqual(['society']);
    expect(matchForecast('연말까지', db.forecasts)).toHaveLength(2);
    expect(matchForecast('새 다리', db.forecasts)).toHaveLength(0); // under 4 letters
  });
});

describe('planProposal and applyProposal', () => {
  it('creates a forecast with a deterministic id, the stated time and a valid hash chain', () => {
    const { db, ctx } = seed();
    const p = must(parseProposal(forecastItem({}, 'approved')));
    const plan = planProposal(db, p, ctx.now());
    expect(plan).toEqual({ kind: 'create', at: '2026-02-28T10:00:00.000Z' });
    expect(autoApplicable(p, plan)).toBe(true);
    const next = applyProposal(db, p, plan, ctx);
    const f = next.forecasts.find((x) => x.id === lifeHubId(p.key))!;
    expect(f.createdAt).toBe('2026-02-28T10:00:00.000Z');
    expect(f.revisions[0]!.id).toBe(f.id + '.r0');
    expect(f.updatedAt).toBe(NOW);
    expect(verifyDB(next).size).toBe(0);
    expect(next.events.at(-1)!.summary).toContain('Life Hub');
    expect(planProposal(next, p, ctx.now())).toEqual({ kind: 'done' });
    expect(receiptsFromDB(next)).toEqual([{ key: p.key, entity_type: 'forecast', entity_id: f.id }]);
  });

  it('two devices applying the same proposal make the same record', () => {
    const a = seed();
    const b = seed();
    const p = must(parseProposal(forecastItem()));
    const fa = applyProposal(a.db, p, planProposal(a.db, p, NOW), a.ctx).forecasts.at(-1)!;
    const fb = applyProposal(b.db, p, planProposal(b.db, p, NOW), b.ctx).forecasts.at(-1)!;
    expect(fa).toEqual(fb);
  });

  it('revises the one matching forecast at the stated time', () => {
    const { db, ctx } = seed();
    const p = must(parseProposal(revisionItem('새 다리가 연말까지 개통')));
    const plan = planProposal(db, p, ctx.now());
    expect(plan.kind).toBe('revise');
    const next = applyProposal(db, p, plan, ctx);
    const f = next.forecasts[0]!;
    expect(currentProbability(f)).toBe(0.4);
    expect(f.revisions.at(-1)).toMatchObject({ id: lifeHubId(p.key), at: '2026-02-28T12:00:00.000Z' });
    expect(verifyDB(next).size).toBe(0);
    expect(receiptsFromDB(next)).toEqual([{ key: p.key, entity_type: 'forecast_revision', entity_id: lifeHubId(p.key) }]);
  });

  it('asks the owner when the words fit several forecasts, and applies the chosen one', () => {
    const { db, ctx } = seed();
    const p = must(parseProposal(revisionItem('연말까지')));
    const plan = planProposal(db, p, ctx.now());
    expect(plan).toMatchObject({ kind: 'choose', candidates: [{}, {}] });
    expect(autoApplicable(p, plan)).toBe(false);
    const chosen = planProposal(db, p, ctx.now(), db.forecasts[1]!.id);
    expect(chosen.kind).toBe('revise');
    expect(currentProbability(applyProposal(db, p, chosen, ctx).forecasts[1]!)).toBe(0.4);
  });

  it('blocks a revision said before the last revision, after judging, or past the deadline', () => {
    const { ctx } = seed();
    let { db } = seed();
    db = A.reviseForecast(db, db.forecasts[0]!.id, { probability: 0.7, reason: 'later news' }, ctx); // at NOW, after the proposal
    const p = must(parseProposal(revisionItem('새 다리가 연말까지 개통')));
    expect(planProposal(db, p, ctx.now())).toMatchObject({ kind: 'blocked', reason: 'revised_since' });
    let judged = seed().db;
    judged = A.resolveForecast(judged, judged.forecasts[0]!.id, { outcome: 'yes', note: 'n' }, ctx);
    expect(planProposal(judged, p, ctx.now())).toMatchObject({ kind: 'blocked', reason: 'resolved' });
    const old = must(parseProposal(forecastItem({ resolve_by: '2026-02-01' })));
    expect(planProposal(seed().db, old, ctx.now())).toMatchObject({ kind: 'blocked', reason: 'deadline_passed' });
  });

  it('never auto-applies a pending proposal or one the hub wants checked in the app', () => {
    const { db } = seed();
    const pending = must(parseProposal(forecastItem()));
    expect(autoApplicable(pending, planProposal(db, pending, NOW))).toBe(false);
    const review = must(parseProposal({ ...forecastItem({}, 'approved'), needs_app_review: true }));
    expect(autoApplicable(review, planProposal(db, review, NOW))).toBe(false);
  });

  it('publishes refs without probabilities', () => {
    const { db } = seed();
    const refs = forecastRefs(db, '2026-03-01');
    expect(refs).toHaveLength(2);
    expect(Object.keys(refs[0]!).sort()).toEqual(['group', 'id', 'label']);
  });
});

/* ---------- sync merge ---------- */

describe('mergeJournals', () => {
  it('is commutative in content and keeps the local object when nothing is new', async () => {
    const base = seed();
    const ctxA = testCtx('2026-03-02T00:00:00.000Z');
    const ctxB = testCtx('2026-03-03T00:00:00.000Z');
    let a = structuredClone(base.db);
    let b = structuredClone(base.db);
    [a] = A.createForecast(a, { statement: '기기 A 예측', domain: 'other', resolveBy: '2026-09-01', resolutionCriteria: 'c', probability: 0.5 }, { ...ctxA, id: () => 'a-' + Math.random().toString(36).slice(2) });
    b = A.reviseForecast(b, b.forecasts[1]!.id, { probability: 0.45, reason: '기기 B' }, { ...ctxB, id: () => 'b-' + Math.random().toString(36).slice(2) });
    const ab = (await mergeJournals(a, b, ctxA)).db;
    const ba = (await mergeJournals(b, a, ctxB)).db;
    expect(contentKey(ab)).toBe(contentKey(ba));
    expect(ab.forecasts).toHaveLength(3);
    expect(currentProbability(ab.forecasts.find((f) => f.id === b.forecasts[1]!.id)!)).toBe(0.45);
    expect(ab.events.some((e) => e.type === 'import.merge')).toBe(false);
    expect((await mergeJournals(ab, ba, ctxA)).db).toBe(ab);
  });

  it('carries deletions through the audit log', async () => {
    const { db, ctx } = seed();
    let withRetro;
    let r;
    [withRetro, r] = A.createRetrospective(db, { title: '가상 회고', options: [{ id: 'x', label: 'X', chosen: true }] }, ctx);
    const other = structuredClone(withRetro);
    const deleted = A.deleteEntity(withRetro, 'retrospectives', r.id, ctx);
    const merged = (await mergeJournals(other, deleted, ctx)).db;
    expect(merged.retrospectives).toHaveLength(0);
    expect(applyDeletions(merged)).toBe(merged);
  });
});

/* ---------- fake Hub ---------- */

const memory = (): KV & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, String(v)), removeItem: (k) => void map.delete(k) };
};

interface HubState {
  sync: { version: number; body: string } | null;
  candidates: unknown[];
  receipts: unknown[];
  rejections: string[];
  refs: { revision: number; items: unknown[] } | null;
  board: unknown;
  calls: string[];
}
function fakeHub() {
  const hub: HubState = { sync: null, candidates: [], receipts: [], rejections: [], refs: null, board: null, calls: [] };
  const json = (status: number, v: unknown) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json' } });
  const fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const path = url.pathname.replace('/decision/v1', '');
    const headers = new Headers(init.headers);
    hub.calls.push(`${method} ${path}`);
    if (path === '/sync/meta') return hub.sync ? json(200, { version: hub.sync.version, sha256: 'x'.repeat(64) }) : json(404, {});
    if (path === '/sync' && method === 'GET') return hub.sync ? json(200, { version: hub.sync.version, size_bytes: hub.sync.body.length, doc: JSON.parse(hub.sync.body) }) : json(404, {});
    if (path === '/sync' && method === 'PUT') {
      const match = headers.get('If-Match');
      const ok = hub.sync ? match === `"${hub.sync.version}"` : headers.get('If-None-Match') === '*';
      if (!ok) return json(412, { current: hub.sync?.version });
      hub.sync = { version: (hub.sync?.version ?? 0) + 1, body: String(init.body) };
      return json(200, { version: hub.sync.version });
    }
    if (path === '/candidates') return json(200, { candidates: hub.candidates });
    if (path === '/receipts') return (hub.receipts.push(JSON.parse(String(init.body))), json(200, {}));
    if (path === '/rejections') return (hub.rejections.push(JSON.parse(String(init.body)).key), json(200, {}));
    if (path === '/refs/forecasts') return ((hub.refs = JSON.parse(String(init.body))), json(200, {}));
    if (path === '/board') return ((hub.board = JSON.parse(String(init.body))), json(200, {}));
    return json(404, {});
  }) as typeof globalThis.fetch;
  return { hub, fetch };
}
function deviceDeps(fetch: typeof globalThis.fetch, clock: { t: number }): Deps {
  const storage = memory();
  storage.setItem('decision.lifehub.tokens.v1', JSON.stringify({ access_token: 'a', refresh_token: 'r', access_expires_at: 8e15, scope: 'decision:inbox decision:sync decision:board' }));
  return {
    fetch, storage, session: memory(), now: () => clock.t, random: (n) => new Uint8Array(n),
    sha256: async (d) => new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(d))),
  };
}
function device(db: DecisionDB) {
  const box = { db };
  const host: SyncHost = {
    getDB: () => box.db,
    applyDB: (next, expected) => (box.db === expected ? ((box.db = next), true) : false),
    ctx: testCtx(NOW),
  };
  return { box, host };
}

describe('syncPass', () => {
  it('first device uploads, second merges, then both are idle', async () => {
    const { hub, fetch } = fakeHub();
    const clock = { t: Date.parse(NOW) };
    const a = device(seed().db);
    const depsA = deviceDeps(fetch, clock);
    expect(await syncPass(depsA, a.host)).toBe('pushed');
    expect(hub.sync!.version).toBe(1);

    const ctx = testCtx('2026-03-05T00:00:00.000Z');
    let other = emptyDB('real', ctx.now());
    [other] = A.createForecast(other, { statement: '기기 B만의 가상 예측', domain: 'other', resolveBy: '2026-10-01', resolutionCriteria: 'c', probability: 0.8 }, { ...ctx, id: () => 'b-' + Math.random().toString(36).slice(2) });
    const b = device(other);
    const depsB = deviceDeps(fetch, clock);
    expect(await syncPass(depsB, b.host)).toBe('pushed+pulled');
    expect(b.box.db.forecasts).toHaveLength(3);
    expect(await syncPass(depsA, a.host)).toBe('pulled');
    expect(contentKey(a.box.db)).toBe(contentKey(b.box.db));
    expect(await syncPass(depsA, a.host)).toBe('idle');
    expect(await syncPass(depsB, b.host)).toBe('idle');
    expect(readSyncState(depsB).version).toBe(2);
  });

  it('sends nothing when there are no records on either side, and halts on an unreadable document', async () => {
    const { hub, fetch } = fakeHub();
    const clock = { t: Date.parse(NOW) };
    const empty = device(emptyDB('real', NOW));
    expect(await syncPass(deviceDeps(fetch, clock), empty.host)).toBe('idle');
    expect(hub.sync).toBeNull();
    hub.sync = { version: 3, body: JSON.stringify({ app: 'decision', version: 1, db: { nope: true } }) };
    const deps = deviceDeps(fetch, clock);
    expect(await syncPass(deps, device(seed().db).host)).toBe('halted');
    expect(readSyncState(deps).halt).toBe('invalid_remote');
  });
});

/* ---------- inbox ---------- */

describe('inbox', () => {
  it('lists proposals, hides queued rejections, sends receipts once and refs on change', async () => {
    const { hub, fetch } = fakeHub();
    const clock = { t: Date.parse(NOW) };
    const deps = deviceDeps(fetch, clock);
    hub.candidates = [forecastItem(), revisionItem('새 다리'), { key: 'claude:bad-item-01', status: 'pending' }];
    let inbox = await fetchProposals(deps);
    expect(inbox.proposals).toHaveLength(2);
    expect(inbox.unreadable).toBe(1);

    queueRejection(deps, 'claude:k-revision-0001');
    inbox = await fetchProposals(deps);
    expect(inbox.proposals.map((p) => p.type)).toEqual(['forecast']);
    expect(await sendRejections(deps)).toBe(1);
    expect(hub.rejections).toEqual(['claude:k-revision-0001']);

    const { db, ctx } = seed();
    const p = inbox.proposals[0]!;
    const saved = applyProposal(db, p, planProposal(db, p, NOW), ctx);
    expect(await sendReceipts(deps, saved)).toBe(1);
    expect(await sendReceipts(deps, saved)).toBe(0);
    expect(hub.receipts).toEqual([{ key: p.key, entity_type: 'forecast', entity_id: lifeHubId(p.key) }]);

    expect(await uploadRefs(deps, saved)).toBe(true);
    expect(await uploadRefs(deps, saved)).toBe(false);
    expect(hub.refs!.items).toHaveLength(3);
  });
});

/* ---------- board ---------- */

const POLICY = { linkOrigins: ['https://kingjnu-sakayume.github.io'], imageOrigins: [] };

describe('board tiles', () => {
  it('pass the board validator', () => {
    const { db, ctx } = seed();
    let judged = A.resolveForecast(db, db.forecasts[1]!.id, { outcome: 'no', note: 'n' }, ctx);
    judged = A.reviseForecast(judged, judged.forecasts[0]!.id, { probability: 0.7, reason: 'r' }, ctx);
    const m = buildBoardTiles(judged, NOW);
    const v = validateManifest(m, POLICY);
    expect(v.errors).toEqual([]);
    expect(v.tiles.map((t) => t.id)).toEqual(['due', 'todo', 'skill', 'recent']);
    expect(v.tiles.find((t) => t.id === 'recent')!.show).toBe(false);
    expect(JSON.stringify(m)).not.toContain('"c"'); // criteria never leave the device
  });

  it('upload once, skip unchanged, throttle within 10 minutes', async () => {
    const { hub, fetch } = fakeHub();
    const clock = { t: Date.parse(NOW) };
    const deps = deviceDeps(fetch, clock);
    expect(await uploadBoard(deps, emptyDB('real', NOW))).toEqual({ result: 'skipped' });
    const { db, ctx } = seed();
    expect(await uploadBoard(deps, db)).toEqual({ result: 'sent' });
    expect(validateManifest(hub.board, POLICY).errors).toEqual([]);
    clock.t += 60_000;
    expect(await uploadBoard(deps, db)).toEqual({ result: 'unchanged' });
    const changed = A.reviseForecast(db, db.forecasts[0]!.id, { probability: 0.9, reason: 'r' }, ctx);
    expect((await uploadBoard(deps, changed)).result).toBe('throttled');
    clock.t += 10 * 60_000;
    expect(await uploadBoard(deps, changed)).toEqual({ result: 'sent' });
    expect(readBoardState(deps).halt).toBeNull();
  });
});

/* ---------- OAuth ---------- */

describe('remote', () => {
  it('signs in with PKCE, keeps the token on a missing sync scope and revokes on disconnect', async () => {
    const R = await import('./remote');
    const calls: Array<{ url: string; body: string }> = [];
    let syncStatus = 200;
    const fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
      calls.push({ url: String(input), body: String(init.body ?? '') });
      if (String(input).endsWith('/oauth/token')) {
        const body = new URLSearchParams(String(init.body));
        if (body.has('token')) return new Response('', { status: 200 });
        return new Response(JSON.stringify({ access_token: 'acc', refresh_token: 'ref', token_type: 'Bearer', expires_in: 300, scope: 'decision:inbox' }), { status: 200 });
      }
      return new Response('{}', { status: syncStatus, headers: syncStatus === 403 ? { 'WWW-Authenticate': 'Bearer error="insufficient_scope"' } : {} });
    }) as typeof globalThis.fetch;
    const deps: Deps = { ...deviceDeps(fetch, { t: Date.parse(NOW) }), storage: memory() };
    const url = new URL(await R.beginConnect(deps));
    expect(url.origin + url.pathname).toBe(R.LIFEHUB_ORIGIN + '/authorize');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('scope')).toBe('decision:inbox decision:sync decision:board');
    expect(url.searchParams.get('redirect_uri')).toBe('https://kingjnu-sakayume.github.io/decision/lifehub/');

    deps.session.setItem(R.CALLBACK_KEY, `?code=abc&state=${url.searchParams.get('state')}`);
    expect(await R.completeStoredCallback(deps)).toBe(true);
    expect(R.isConnected(deps)).toBe(true);
    expect(R.mayHaveScope(deps, R.SYNC_SCOPE)).toBe(false);

    syncStatus = 403;
    await expect(R.scopedRequest(deps, 'sync', 'GET', '/sync/meta')).rejects.toMatchObject({ kind: 'no_sync_scope' });
    expect(R.isConnected(deps)).toBe(true);

    R.disconnect(deps);
    expect(R.isConnected(deps)).toBe(false);
    expect(calls.at(-1)!.body).toContain('token=ref');
  });

  it('refuses a callback from another sign-in', async () => {
    const R = await import('./remote');
    const deps: Deps = { ...deviceDeps(fakeHub().fetch, { t: Date.parse(NOW) }), storage: memory() };
    await R.beginConnect(deps);
    deps.session.setItem(R.CALLBACK_KEY, '?code=abc&state=forged');
    await expect(R.completeStoredCallback(deps)).rejects.toMatchObject({ kind: 'state' });
  });
});
