import { beforeEach, describe, expect, it } from 'vitest';
import { Store, type StoreNotice } from './store';
import { createForecast } from '../domain/actions';
import type { Ctx } from '../domain/util';

/** Distinct, increasing timestamps so every save gets a new updatedAt. */
let tick = 0;
const ctx: Ctx = {
  now: () => new Date(Date.UTC(2026, 0, 1) + ++tick * 1000).toISOString(),
  id: () => crypto.randomUUID(),
};
const input = (statement: string) => ({ statement, domain: 'personal' as const, resolveBy: '2099-01-01', resolutionCriteria: 'c', probability: 0.6 });

function tab() {
  const s = new Store(ctx, { broadcast: false, autoPersist: false });
  const notices: StoreNotice[] = [];
  s.onNotice((n) => notices.push(n));
  return { s, notices };
}

beforeEach(async () => {
  localStorage.clear();
  const { s } = tab();
  await s.load('real');
  await s.resetWorkspace();
});

describe('two tabs on the same workspace', () => {
  it('a stale tab never overwrites the other tab, and reloads instead', async () => {
    const a = tab();
    const b = tab();
    await a.s.load('real');
    await b.s.load('real');

    a.s.create((db, c) => createForecast(db, input('from A'), c));
    await a.s.flush();

    // B still holds the copy from before A saved
    b.s.create((db, c) => createForecast(db, input('from B'), c));
    b.s.create((db, c) => createForecast(db, input('from B again'), c));
    await b.s.flush();

    expect(b.notices).toEqual(['conflict']);
    expect(b.s.getState().db.forecasts.map((f) => f.statement)).toEqual(['from A']);

    const fresh = tab();
    await fresh.s.load('real');
    expect(fresh.s.getState().db.forecasts.map((f) => f.statement)).toEqual(['from A']);

    // after reloading, B can save again on top of A's work
    b.s.create((db, c) => createForecast(db, input('B after reload'), c));
    await b.s.flush();
    await fresh.s.load('real');
    expect(fresh.s.getState().db.forecasts.map((f) => f.statement).sort()).toEqual(['B after reload', 'from A']);
  });

  it('consecutive saves in one tab do not conflict with themselves', async () => {
    const a = tab();
    await a.s.load('real');
    for (let i = 0; i < 5; i++) a.s.create((db, c) => createForecast(db, input(`n${i}`), c));
    await a.s.flush();
    expect(a.notices).toEqual([]);
    const fresh = tab();
    await fresh.s.load('real');
    expect(fresh.s.getState().db.forecasts).toHaveLength(5);
  });
});

describe('loading (schema and demo data are fetched lazily)', () => {
  it('validates stored data with the lazily loaded schema and fills defaults', async () => {
    const { createStore, set } = await import('idb-keyval');
    const idb = createStore('decision', 'documents');
    const a = tab();
    await a.s.load('real');
    a.s.create((db, c) => createForecast(db, input('kept'), c));
    await a.s.flush();
    const stored = structuredClone(a.s.getState().db) as unknown as { forecasts: Record<string, unknown>[] };
    delete stored.forecasts[0]!.counterArguments; // older record without a newer optional field
    await set('db:real', stored, idb);

    const b = tab();
    await b.s.load('real');
    expect(b.s.getState().status).toBe('ready');
    expect(b.s.getState().db.forecasts[0]!.counterArguments).toBe('');
  });

  it('reports invalid stored data instead of loading it', async () => {
    const { createStore, set } = await import('idb-keyval');
    await set('db:real', { schemaVersion: 1, forecasts: 'nope' }, createStore('decision', 'documents'));
    const b = tab();
    await b.s.load('real');
    expect(b.s.getState().status).toBe('error');
    expect(b.s.getState().loadError).toMatch(/forecasts/);
  });

  it('builds the demo workspace on first open', async () => {
    const { createStore, del } = await import('idb-keyval');
    await del('db:demo', createStore('decision', 'documents'));
    const b = tab();
    await b.s.load('demo');
    const db = b.s.getState().db;
    expect(b.s.getState().status).toBe('ready');
    expect(db.forecasts.length).toBeGreaterThan(10);
    expect(db.forecasts.every((f) => f.isSample)).toBe(true);
  });
});
