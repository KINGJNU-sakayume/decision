import { USER } from './constants';
import type { Author, Counterfactual, Retrospective, RetroOption } from './schema';
import { DomainError, type Ctx } from './util';

/**
 * Retrospectives are written in hindsight, so their narrative fields stay editable
 * (every change is audit-logged). The hard rule is the split between the observed
 * outcome of the chosen option and hypothetical outcomes of options not taken.
 */

type OptionInput = { id?: string; label: string; description?: string; chosen: boolean };

export interface RetroInput {
  title: string;
  decidedOn?: string | null;
  context?: string;
  options?: OptionInput[];
  reasoning?: string;
  values?: string;
  expectedOutcome?: string;
  actualOutcome?: string;
  tags?: string[];
  isSample?: boolean;
}

function normOptions(opts: OptionInput[], ctx: Ctx): RetroOption[] {
  const out = opts
    .filter((o) => o.label.trim())
    .map((o) => ({ id: o.id ?? ctx.id(), label: o.label.trim(), description: (o.description ?? '').trim(), chosen: o.chosen }));
  if (out.length && out.filter((o) => o.chosen).length !== 1) throw new DomainError('exactly_one_chosen');
  return out;
}

function checkDate(d: string | null | undefined) {
  if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new DomainError('invalid_date');
}

export function createRetrospective(input: RetroInput, ctx: Ctx, author: Author = USER): Retrospective {
  const title = input.title.trim();
  if (!title) throw new DomainError('title_required');
  checkDate(input.decidedOn);
  const now = ctx.now();
  return {
    id: ctx.id(),
    createdAt: now,
    updatedAt: now,
    author,
    tags: input.tags ?? [],
    ...(input.isSample ? { isSample: true } : {}),
    title,
    decidedOn: input.decidedOn || null,
    context: input.context ?? '',
    options: normOptions(input.options ?? [], ctx),
    reasoning: input.reasoning ?? '',
    values: input.values ?? '',
    expectedOutcome: input.expectedOutcome ?? '',
    actualOutcome: input.actualOutcome ?? '',
    counterfactuals: [],
    satisfaction: [],
    lessons: [],
  };
}

export function updateRetrospective(r: Retrospective, patch: Partial<RetroInput>, ctx: Ctx): Retrospective {
  if (patch.title !== undefined && !patch.title.trim()) throw new DomainError('title_required');
  checkDate(patch.decidedOn);
  const options = patch.options ? normOptions(patch.options, ctx) : r.options;
  const ids = new Set(options.filter((o) => !o.chosen).map((o) => o.id));
  // counterfactuals must keep pointing at an option that was NOT chosen
  if (r.counterfactuals.some((c) => !ids.has(c.optionId))) throw new DomainError('counterfactual_option_conflict');
  return {
    ...r,
    updatedAt: ctx.now(),
    title: patch.title?.trim() ?? r.title,
    decidedOn: patch.decidedOn !== undefined ? patch.decidedOn || null : r.decidedOn,
    context: patch.context ?? r.context,
    options,
    reasoning: patch.reasoning ?? r.reasoning,
    values: patch.values ?? r.values,
    expectedOutcome: patch.expectedOutcome ?? r.expectedOutcome,
    actualOutcome: patch.actualOutcome ?? r.actualOutcome,
    tags: patch.tags ?? r.tags,
  };
}

export function addCounterfactual(
  r: Retrospective,
  input: { optionId: string; speculation: string; confidence: Counterfactual['confidence'] },
  ctx: Ctx,
  author: Author = USER,
): Retrospective {
  const opt = r.options.find((o) => o.id === input.optionId);
  if (!opt) throw new DomainError('unknown_option');
  if (opt.chosen) throw new DomainError('counterfactual_on_chosen');
  const speculation = input.speculation.trim();
  if (!speculation) throw new DomainError('text_required');
  const now = ctx.now();
  return {
    ...r,
    updatedAt: now,
    counterfactuals: [
      ...r.counterfactuals,
      { id: ctx.id(), optionId: opt.id, speculation, confidence: input.confidence, hypothetical: true, author, createdAt: now },
    ],
  };
}

export function addSatisfaction(r: Retrospective, input: { score: number; note?: string }, ctx: Ctx): Retrospective {
  if (!(Number.isInteger(input.score) && input.score >= 1 && input.score <= 10)) throw new DomainError('invalid_satisfaction');
  const now = ctx.now();
  return {
    ...r,
    updatedAt: now,
    satisfaction: [...r.satisfaction, { id: ctx.id(), at: now, score: input.score, note: (input.note ?? '').trim() }],
  };
}

export function addLesson(r: Retrospective, text: string, ctx: Ctx, author: Author = USER): Retrospective {
  const t = text.trim();
  if (!t) throw new DomainError('text_required');
  const now = ctx.now();
  return { ...r, updatedAt: now, lessons: [...r.lessons, { id: ctx.id(), text: t, author, createdAt: now }] };
}

export function removeLesson(r: Retrospective, lessonId: string, ctx: Ctx): Retrospective {
  return { ...r, updatedAt: ctx.now(), lessons: r.lessons.filter((l) => l.id !== lessonId) };
}

export const chosenOption = (r: Retrospective) => r.options.find((o) => o.chosen) ?? null;
export const latestSatisfaction = (r: Retrospective) => r.satisfaction[r.satisfaction.length - 1]?.score ?? null;
