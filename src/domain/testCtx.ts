import type { Ctx } from './util';

/** Deterministic clock/id source for tests: each now() call can be advanced explicitly. */
export function testCtx(start = '2026-01-01T00:00:00.000Z') {
  let t = Date.parse(start);
  let n = 0;
  const ctx: Ctx & { set(iso: string): void; advance(days: number): void } = {
    now: () => new Date(t).toISOString(),
    id: () => `id-${++n}`,
    set: (iso) => {
      t = Date.parse(iso);
    },
    advance: (days) => {
      t += days * 86_400_000;
    },
  };
  return ctx;
}
