/**
 * Device sync document for Life Hub (life-hub docs/P6_SYNC.md, docs/P3_DECISION.md):
 * `{ app: 'decision', version: 1, exportedAt, db, tombstones: [] }` where `db` is the real workspace's DecisionDB.
 *
 * Merge = the file import merge (`planImport`, mode merge), which already refuses anything that would rewrite a locked
 * forecast or decided decision, plus deletions. Deletions need no separate tombstones: every delete is in the audit log
 * (`decision.deleted`, `retrospective.deleted`, `retro.lesson_removed`), events merge as a union by id, and deleted ids
 * are never reused (UUIDs), so the merged log says what to remove on both sides. `tombstones` stays empty and is kept
 * only for the Hub's shape check and later formats.
 *
 * The merge must not change anything when both sides hold the same content, or two devices would rewrite the
 * document forever: `planImport`'s own audit event and timestamp are dropped, and comparison uses `contentKey`, which
 * ignores array order (by id) and the document's timestamps.
 */
import type { DecisionDB } from '../domain/schema';
import { canonicalJSON, type Ctx } from '../domain/util';
import type { MergeItem } from '../domain/importMerge';

export interface SyncDoc {
  app: 'decision';
  version: 1;
  exportedAt: string;
  db: DecisionDB;
  tombstones: unknown[];
}

export const buildSyncDoc = (db: DecisionDB): SyncDoc => ({ app: 'decision', version: 1, exportedAt: db.updatedAt, db: { ...db, workspace: 'real' }, tombstones: [] });

/** Arrays of objects with ids sorted by id (revisions keep their order: they are a chain). */
function sortDeep(v: unknown, key = ''): unknown {
  if (Array.isArray(v)) {
    const items = v.map((x) => sortDeep(x));
    if (key !== 'revisions' && items.every((x) => !!x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string'))
      return [...items].sort((a, b) => ((a as { id: string }).id < (b as { id: string }).id ? -1 : 1));
    return items;
  }
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, sortDeep(x, k)]));
  return v;
}
/** What the journal holds, regardless of order and of the document's own timestamps. */
export function contentKey(db: DecisionDB): string {
  const rest: Partial<DecisionDB> = { ...db };
  delete rest.updatedAt;
  delete rest.createdAt;
  delete rest.workspace;
  return canonicalJSON(sortDeep(rest));
}

/** Removes what the (merged) audit log says was deleted. Idempotent. */
export function applyDeletions(db: DecisionDB): DecisionDB {
  const gone = new Set<string>();
  const lessons = new Map<string, Set<string>>();
  for (const e of db.events) {
    if (e.type === 'decision.deleted' || e.type === 'retrospective.deleted') gone.add(e.entityId);
    else if (e.type === 'retro.lesson_removed') {
      const set = lessons.get(e.entityId) ?? new Set<string>();
      set.add(e.summary);
      lessons.set(e.entityId, set);
    }
  }
  if (!gone.size && !lessons.size) return db;
  const decisions = db.decisions.filter((d) => !gone.has(d.id));
  const retrospectives = db.retrospectives
    .filter((r) => !gone.has(r.id))
    .map((r) => (lessons.has(r.id) && r.lessons.some((l) => lessons.get(r.id)!.has(l.id)) ? { ...r, lessons: r.lessons.filter((l) => !lessons.get(r.id)!.has(l.id)) } : r));
  const reviews = db.reviews.filter((r) => !gone.has(r.targetId));
  if (decisions.length === db.decisions.length && reviews.length === db.reviews.length && retrospectives.every((r, i) => r === db.retrospectives[i]) && retrospectives.length === db.retrospectives.length) return db;
  return { ...db, decisions, retrospectives, reviews };
}

export interface MergeOutcome {
  db: DecisionDB;
  /** Items the merge refused (they stay as they are on this device). */
  rejected: MergeItem[];
}

/**
 * Merge a remote journal into the local one. Pure apart from the lazily loaded import code. The result keeps the local
 * document when nothing changed (same object), so callers can compare by identity too.
 */
export async function mergeJournals(local: DecisionDB, remote: DecisionDB, ctx: Ctx): Promise<MergeOutcome> {
  const { planImport } = await import('../domain/importMerge');
  const base = applyDeletions(local);
  const incoming = applyDeletions({ ...remote, workspace: 'real' });
  const plan = planImport(base, incoming, { mode: 'merge', source: { kind: 'file' }, ctx });
  if (!plan.ok) throw new Error(plan.errors.join(', '));
  // Drop planImport's own "import.merge" event and timestamp (see the header).
  const events = plan.result.events.slice(0, -1);
  const updatedAt = local.updatedAt > remote.updatedAt ? local.updatedAt : remote.updatedAt;
  const merged = applyDeletions({ ...plan.result, events, updatedAt });
  const db = contentKey(merged) === contentKey(local) ? local : merged;
  return { db, rejected: plan.rejected };
}
