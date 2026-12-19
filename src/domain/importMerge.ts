/**
 * Import pipeline: parse → schema-validate → integrity-check → plan (diff) → apply.
 * Used for device-to-device transfer (file) and for JSON returned by an LLM (llm).
 *
 * Merge rules (SPEC.md §Import):
 * - Locked content (forecast core, revisions, resolution; decided decisions) can only grow
 *   append-only. Any change to it is rejected, never silently applied.
 * - Revision histories merge only when one is a prefix of the other.
 * - Mutable fields take the version with the newer updatedAt; child lists merge by id (additive).
 * - LLM imports may only ADD reviews, retrospective lessons and counterfactuals; those are
 *   stamped author={kind:'llm', model}. Everything else an LLM changed is rejected.
 */
import { z } from 'zod';
import { DecisionDB as DecisionDBSchema, type Author, type Decision, type DecisionDB, type Forecast, type Retrospective, type Review } from './schema';
import { verifyDecision, verifyForecast } from './integrity';
import { addDays, canonicalJSON, localDate, type Ctx } from './util';

export type ParseResult = { ok: true; db: DecisionDB } | { ok: false; errors: string[] };

export function parseDB(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [`JSON parse error: ${(e as Error).message}`] };
  }
  const r = DecisionDBSchema.safeParse(raw);
  if (!r.success) {
    return { ok: false, errors: r.error.issues.slice(0, 20).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) };
  }
  return { ok: true, db: r.data };
}

export type ImportSource = { kind: 'file' } | { kind: 'llm'; model: string };
export type MergeReason =
  | 'integrity'
  | 'locked_changed'
  | 'revision_conflict'
  | 'resolution_conflict'
  | 'immutable'
  | 'orphan'
  | 'llm_not_allowed';

export interface MergeItem {
  entityType: 'forecast' | 'decision' | 'retrospective' | 'review' | 'lesson' | 'counterfactual';
  id: string;
  label: string;
  reason?: MergeReason;
  detail?: string;
}

export interface MergePlan {
  ok: true;
  mode: 'merge' | 'replace';
  added: MergeItem[];
  updated: MergeItem[];
  rejected: MergeItem[];
  unchanged: number;
  /** Records in the incoming file whose hashes do not verify. */
  integrityWarnings: MergeItem[];
  result: DecisionDB;
}

export type PlanResult = MergePlan | { ok: false; errors: string[] };

const same = (a: unknown, b: unknown) => canonicalJSON(a) === canonicalJSON(b);
const newer = <T extends { updatedAt: string }>(a: T, b: T) => (b.updatedAt > a.updatedAt ? b : a);

function unionById<T extends { id: string }>(a: T[], b: T[]): T[] {
  const ids = new Set(a.map((x) => x.id));
  return [...a, ...b.filter((x) => !ids.has(x.id))];
}

function isPrefix<T extends { id: string; hash: string }>(short: T[], long: T[]) {
  return short.length <= long.length && short.every((x, i) => long[i]!.id === x.id && long[i]!.hash === x.hash);
}

interface Acc {
  added: MergeItem[];
  updated: MergeItem[];
  rejected: MergeItem[];
  unchanged: number;
}

function mergeForecast(cur: Forecast, inc: Forecast): { value: Forecast; reason?: MergeReason; detail?: string } {
  if (inc.lockHash !== cur.lockHash || !same(
    [inc.statement, inc.resolveBy, inc.resolutionCriteria, inc.resolutionSource, inc.rationale, inc.counterArguments, inc.createdAt],
    [cur.statement, cur.resolveBy, cur.resolutionCriteria, cur.resolutionSource, cur.rationale, cur.counterArguments, cur.createdAt],
  )) return { value: cur, reason: 'locked_changed' };

  let revisions = cur.revisions;
  if (isPrefix(cur.revisions, inc.revisions)) revisions = inc.revisions;
  else if (!isPrefix(inc.revisions, cur.revisions)) return { value: cur, reason: 'revision_conflict' };

  let resolution = cur.resolution;
  if (inc.resolution && cur.resolution && inc.resolution.hash !== cur.resolution.hash) return { value: cur, reason: 'resolution_conflict' };
  if (!resolution && inc.resolution) resolution = inc.resolution;
  let cancelled = cur.cancelled;
  if (inc.cancelled && cur.cancelled && inc.cancelled.hash !== cur.cancelled.hash) return { value: cur, reason: 'resolution_conflict' };
  if (!cancelled && inc.cancelled) cancelled = inc.cancelled;

  const meta = newer(cur, inc);
  const value: Forecast = {
    ...cur,
    domain: meta.domain,
    tags: meta.tags,
    imageUrl: meta.imageUrl,
    updatedAt: meta.updatedAt,
    revisions,
    resolution,
    cancelled,
    clarifications: unionById(cur.clarifications, inc.clarifications).sort((a, b) => (a.at < b.at ? -1 : 1)),
    aiQuotes: unionById(cur.aiQuotes, inc.aiQuotes).sort((a, b) => (a.at < b.at ? -1 : 1)),
  };
  const issues = verifyForecast(value);
  if (issues.length) return { value: cur, reason: 'integrity', detail: issues.map((i) => i.code).join(',') };
  return { value };
}

function mergeDecision(cur: Decision, inc: Decision): { value: Decision; reason?: MergeReason; detail?: string } {
  if (cur.status === 'draft' && inc.status === 'draft') return { value: newer(cur, inc) };
  if (cur.status === 'draft') return { value: inc }; // incoming already committed (verified by caller)
  if (inc.status === 'draft') return { value: cur }; // incoming is an older snapshot
  if (cur.lockHash !== inc.lockHash) return { value: cur, reason: 'locked_changed' };
  const meta = newer(cur, inc);
  const closedSrc = cur.status === 'closed' ? cur : inc.status === 'closed' ? inc : null;
  const checkIns = unionById(cur.checkIns, inc.checkIns).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt < b.createdAt ? -1 : 1));
  const value: Decision = {
    ...cur,
    title: meta.title,
    question: meta.question,
    context: meta.context,
    tags: meta.tags,
    reviewIntervalDays: meta.reviewIntervalDays,
    updatedAt: meta.updatedAt,
    checkIns,
    status: closedSrc ? 'closed' : 'decided',
    closedAt: closedSrc?.closedAt ?? null,
    closingNote: closedSrc?.closingNote ?? '',
  };
  if (closedSrc) value.nextReviewAt = null;
  else if (value.reviewIntervalDays) {
    const base = checkIns.length ? checkIns[checkIns.length - 1]!.date : localDate(value.decidedAt!);
    value.nextReviewAt = addDays(base, value.reviewIntervalDays);
  }
  return { value };
}

function mergeRetro(cur: Retrospective, inc: Retrospective): Retrospective {
  const meta = newer(cur, inc);
  return {
    ...meta,
    counterfactuals: unionById(cur.counterfactuals, inc.counterfactuals),
    satisfaction: unionById(cur.satisfaction, inc.satisfaction).sort((a, b) => (a.at < b.at ? -1 : 1)),
    lessons: unionById(cur.lessons, inc.lessons),
  };
}

function llmAuthor(model: string, now: string): Author {
  return { kind: 'llm', model, importedAt: now };
}

export function planImport(
  current: DecisionDB,
  incoming: DecisionDB,
  opts: { mode: 'merge' | 'replace'; source: ImportSource; ctx: Ctx },
): PlanResult {
  const { mode, source, ctx } = opts;
  const now = ctx.now();
  if (current.workspace === 'real' && incoming.workspace === 'demo') return { ok: false, errors: ['demo_into_real'] };
  if (current.workspace === 'real') {
    const hasSample = [...incoming.forecasts, ...incoming.decisions, ...incoming.retrospectives, ...incoming.reviews].some((x) => x.isSample);
    if (hasSample) return { ok: false, errors: ['sample_records_in_real'] };
  }
  if (source.kind === 'llm' && mode === 'replace') return { ok: false, errors: ['llm_cannot_replace'] };
  if (source.kind === 'llm' && !source.model.trim()) return { ok: false, errors: ['model_required'] };

  const integrityWarnings: MergeItem[] = [];
  for (const f of incoming.forecasts) {
    const issues = verifyForecast(f);
    if (issues.length) integrityWarnings.push({ entityType: 'forecast', id: f.id, label: f.statement, reason: 'integrity', detail: issues.map((i) => i.code).join(',') });
  }
  for (const d of incoming.decisions) {
    const issues = verifyDecision(d);
    if (issues.length) integrityWarnings.push({ entityType: 'decision', id: d.id, label: d.title, reason: 'integrity', detail: issues.map((i) => i.code).join(',') });
  }

  const event = (summary: string) => ({
    id: ctx.id(),
    at: now,
    type: `import.${mode}`,
    entityType: 'db',
    entityId: '-',
    summary,
    author: source.kind === 'llm' ? llmAuthor(source.model, now) : ({ kind: 'user' } as Author),
  });

  if (mode === 'replace') {
    const result: DecisionDB = { ...incoming, workspace: current.workspace, updatedAt: now };
    result.events = [...result.events, event(`replace: ${incoming.forecasts.length} forecasts, ${incoming.decisions.length} decisions, ${incoming.retrospectives.length} retrospectives`)];
    return {
      ok: true,
      mode,
      added: [],
      updated: [],
      rejected: [],
      unchanged: 0,
      integrityWarnings,
      result,
    };
  }

  const acc: Acc = { added: [], updated: [], rejected: [], unchanged: 0 };
  const llm = source.kind === 'llm';
  const badIds = new Set(integrityWarnings.map((w) => w.id));

  // Forecasts
  const forecasts = [...current.forecasts];
  for (const inc of incoming.forecasts) {
    const idx = forecasts.findIndex((f) => f.id === inc.id);
    const item: MergeItem = { entityType: 'forecast', id: inc.id, label: inc.statement };
    if (idx < 0) {
      if (llm) acc.rejected.push({ ...item, reason: 'llm_not_allowed' });
      else if (badIds.has(inc.id)) acc.rejected.push({ ...item, reason: 'integrity' });
      else {
        forecasts.push(inc);
        acc.added.push(item);
      }
      continue;
    }
    const cur = forecasts[idx]!;
    if (same(cur, inc)) {
      acc.unchanged++;
      continue;
    }
    if (llm) {
      acc.rejected.push({ ...item, reason: 'llm_not_allowed' });
      continue;
    }
    const m = mergeForecast(cur, inc);
    if (m.reason) acc.rejected.push({ ...item, reason: m.reason, detail: m.detail });
    else if (same(m.value, cur)) acc.unchanged++;
    else {
      forecasts[idx] = m.value;
      acc.updated.push(item);
    }
  }

  // Decisions
  const decisions = [...current.decisions];
  for (const inc of incoming.decisions) {
    const idx = decisions.findIndex((d) => d.id === inc.id);
    const item: MergeItem = { entityType: 'decision', id: inc.id, label: inc.title };
    if (idx < 0) {
      if (llm) acc.rejected.push({ ...item, reason: 'llm_not_allowed' });
      else if (badIds.has(inc.id)) acc.rejected.push({ ...item, reason: 'integrity' });
      else {
        decisions.push(inc);
        acc.added.push(item);
      }
      continue;
    }
    const cur = decisions[idx]!;
    if (same(cur, inc)) {
      acc.unchanged++;
      continue;
    }
    if (llm) {
      acc.rejected.push({ ...item, reason: 'llm_not_allowed' });
      continue;
    }
    if (badIds.has(inc.id)) {
      acc.rejected.push({ ...item, reason: 'integrity' });
      continue;
    }
    const m = mergeDecision(cur, inc);
    if (m.reason) acc.rejected.push({ ...item, reason: m.reason, detail: m.detail });
    else if (same(m.value, cur)) acc.unchanged++;
    else {
      decisions[idx] = m.value;
      acc.updated.push(item);
    }
  }

  // Retrospectives
  const retros = [...current.retrospectives];
  for (const inc of incoming.retrospectives) {
    const idx = retros.findIndex((r) => r.id === inc.id);
    const item: MergeItem = { entityType: 'retrospective', id: inc.id, label: inc.title };
    if (idx < 0) {
      if (llm) acc.rejected.push({ ...item, reason: 'llm_not_allowed' });
      else {
        retros.push(inc);
        acc.added.push(item);
      }
      continue;
    }
    const cur = retros[idx]!;
    if (same(cur, inc)) {
      acc.unchanged++;
      continue;
    }
    if (!llm) {
      const merged = mergeRetro(cur, inc);
      if (same(merged, cur)) acc.unchanged++;
      else {
        retros[idx] = merged;
        acc.updated.push(item);
      }
      continue;
    }
    // LLM: only additions of lessons / counterfactuals are accepted.
    const author = llmAuthor(source.model, now);
    const curLessonIds = new Set(cur.lessons.map((l) => l.id));
    const curCfIds = new Set(cur.counterfactuals.map((c) => c.id));
    const unchosen = new Set(cur.options.filter((o) => !o.chosen).map((o) => o.id));
    const newLessons = inc.lessons.filter((l) => !curLessonIds.has(l.id)).map((l) => ({ ...l, author, createdAt: now }));
    const newCfs = inc.counterfactuals.filter((c) => !curCfIds.has(c.id));
    const okCfs = newCfs.filter((c) => unchosen.has(c.optionId)).map((c) => ({ ...c, hypothetical: true as const, author, createdAt: now }));
    for (const c of newCfs.filter((c) => !unchosen.has(c.optionId))) {
      acc.rejected.push({ entityType: 'counterfactual', id: c.id, label: c.speculation, reason: 'orphan' });
    }
    const scalarKeys = ['title', 'decidedOn', 'context', 'options', 'reasoning', 'values', 'expectedOutcome', 'actualOutcome', 'satisfaction', 'tags'] as const;
    const changed = scalarKeys.filter((k) => !same(cur[k], inc[k]));
    const removedLessons = cur.lessons.some((l) => !inc.lessons.some((x) => x.id === l.id && same(x, l)));
    const removedCfs = cur.counterfactuals.some((c) => !inc.counterfactuals.some((x) => x.id === c.id && same(x, c)));
    if (changed.length || removedLessons || removedCfs) {
      acc.rejected.push({ ...item, reason: 'llm_not_allowed', detail: [...changed, removedLessons ? 'lessons(edit/remove)' : '', removedCfs ? 'counterfactuals(edit/remove)' : ''].filter(Boolean).join(', ') });
    }
    if (newLessons.length || okCfs.length) {
      retros[idx] = { ...cur, updatedAt: now, lessons: [...cur.lessons, ...newLessons], counterfactuals: [...cur.counterfactuals, ...okCfs] };
      newLessons.forEach((l) => acc.added.push({ entityType: 'lesson', id: l.id, label: l.text }));
      okCfs.forEach((c) => acc.added.push({ entityType: 'counterfactual', id: c.id, label: c.speculation }));
    }
  }

  // Reviews (immutable, additive)
  const targetIds = new Set([...forecasts, ...decisions, ...retros].map((x) => x.id));
  const reviews: Review[] = [...current.reviews];
  for (const inc of incoming.reviews) {
    const cur = reviews.find((r) => r.id === inc.id);
    const item: MergeItem = { entityType: 'review', id: inc.id, label: inc.structured?.summary || inc.body.slice(0, 80) };
    if (cur) {
      if (same(cur, inc)) acc.unchanged++;
      else acc.rejected.push({ ...item, reason: 'immutable' });
      continue;
    }
    if (!targetIds.has(inc.targetId)) {
      acc.rejected.push({ ...item, reason: 'orphan' });
      continue;
    }
    reviews.push(llm ? { ...inc, author: llmAuthor(source.model, now), createdAt: now } : inc);
    acc.added.push(item);
  }

  const events = unionById(current.events, llm ? [] : incoming.events).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const result: DecisionDB = {
    ...current,
    updatedAt: now,
    forecasts,
    decisions,
    retrospectives: retros,
    reviews,
    events: [...events, event(`merge (${source.kind}${llm ? `: ${source.model}` : ''}): +${acc.added.length} ~${acc.updated.length} ✕${acc.rejected.length}`)],
  };
  return { ok: true, mode, ...acc, integrityWarnings, result };
}

/** Thin re-export so callers can show schema problems uniformly. */
export const formatZodError = (e: z.ZodError) => e.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
