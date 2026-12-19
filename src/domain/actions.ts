/**
 * Document-level operations: DecisionDB → DecisionDB.
 * Every change appends an AuditEvent. In the demo workspace, new records are flagged isSample.
 */
import { USER } from './constants';
import type { Author, AuditEvent, Decision, DecisionDB, Forecast, Retrospective, Review } from './schema';
import * as F from './forecast';
import * as M from './market';
import * as D from './decision';
import * as R from './retrospective';
import { createReview, type ReviewInput } from './review';
import { DomainError, type Ctx } from './util';

type Collection = 'forecasts' | 'decisions' | 'retrospectives';
type EntityOf<C extends Collection> = C extends 'forecasts' ? Forecast : C extends 'decisions' ? Decision : Retrospective;
const entityType: Record<Collection, string> = { forecasts: 'forecast', decisions: 'decision', retrospectives: 'retrospective' };

function log(db: DecisionDB, ctx: Ctx, e: Omit<AuditEvent, 'id' | 'at' | 'author'> & { author?: Author }): DecisionDB {
  const at = ctx.now();
  return { ...db, updatedAt: at, events: [...db.events, { ...e, id: ctx.id(), at, author: e.author ?? USER }] };
}

function sample<T extends object>(db: DecisionDB, x: T): T {
  return db.workspace === 'demo' ? { ...x, isSample: true } : x;
}

export function find<C extends Collection>(db: DecisionDB, c: C, id: string): EntityOf<C> {
  const x = (db[c] as EntityOf<C>[]).find((e) => e.id === id);
  if (!x) throw new DomainError('not_found');
  return x;
}

function put<C extends Collection>(db: DecisionDB, c: C, entity: EntityOf<C>): DecisionDB {
  const list = db[c] as EntityOf<C>[];
  const exists = list.some((e) => e.id === entity.id);
  return { ...db, [c]: exists ? list.map((e) => (e.id === entity.id ? entity : e)) : [...list, entity] };
}

function update<C extends Collection>(
  db: DecisionDB,
  c: C,
  id: string,
  fn: (e: EntityOf<C>) => EntityOf<C>,
  ctx: Ctx,
  type: string,
  summary: string,
  author?: Author,
): DecisionDB {
  const next = fn(find(db, c, id));
  return log(put(db, c, next), ctx, { type, entityType: entityType[c], entityId: id, summary, author });
}

const pct = (p: number) => `${Math.round(p * 1000) / 10}%`;

// ── Forecasts
/**
 * Where a record came from, for records saved from a Life Hub proposal: a deterministic id (so two devices applying
 * the same proposal make the same record), the time the user stated it (`at`, used for the locked createdAt or the
 * revision time; the document's own updatedAt and the audit event stay at the real save time) and a label for the
 * audit summary. Omitted for everything typed in the app.
 */
export interface RecordOrigin {
  id?: string;
  at?: string;
  via?: string;
  author?: Author;
}
/** A Ctx whose clock reads `origin.at` and whose ids start with `ids`, for the domain function only. */
function originCtx(ctx: Ctx, origin: RecordOrigin, ids: string[]): Ctx {
  const queue = [...ids];
  return { now: () => origin.at ?? ctx.now(), id: () => queue.shift() ?? ctx.id() };
}
const via = (summary: string, origin: RecordOrigin) => (origin.via ? `${summary} · ${origin.via}` : summary);

export function createForecast(db: DecisionDB, input: F.NewForecastInput, ctx: Ctx, origin: RecordOrigin = {}): [DecisionDB, Forecast] {
  const ids = origin.id ? [origin.id, `${origin.id}.r0`] : [];
  const made = F.createForecast({ ...input, isSample: db.workspace === 'demo' || input.isSample }, originCtx(ctx, origin, ids), origin.author ?? USER);
  const f = origin.at ? { ...made, updatedAt: ctx.now() } : made;
  return [log(put(db, 'forecasts', f), ctx, { type: 'forecast.created', entityType: 'forecast', entityId: f.id, summary: via(`${f.statement} — ${pct(f.revisions[0]!.probability)}`, origin) }), f];
}
export const reviseForecast = (db: DecisionDB, id: string, input: { probability: number; reason: string }, ctx: Ctx, origin: RecordOrigin = {}) =>
  update(db, 'forecasts', id, (f) => {
    const next = F.reviseProbability(f, input, originCtx(ctx, origin, origin.id ? [origin.id] : []), origin.author ?? USER);
    return origin.at ? { ...next, updatedAt: ctx.now() > f.updatedAt ? ctx.now() : f.updatedAt } : next;
  }, ctx, 'forecast.revised', via(`→ ${pct(input.probability)}: ${input.reason}`, origin));
export const resolveForecast = (db: DecisionDB, id: string, input: F.ResolveInput, ctx: Ctx) =>
  update(db, 'forecasts', id, (f) => F.resolveForecast(f, input, ctx), ctx, 'forecast.resolved', `outcome=${input.outcome}`);
export const cancelForecast = (db: DecisionDB, id: string, reason: string, ctx: Ctx) =>
  update(db, 'forecasts', id, (f) => F.cancelForecast(f, reason, ctx), ctx, 'forecast.cancelled', reason);
export const clarifyForecast = (db: DecisionDB, id: string, text: string, ctx: Ctx) =>
  update(db, 'forecasts', id, (f) => F.addClarification(f, text, ctx), ctx, 'forecast.clarified', text);
/** AI market: record a price posted by an AI. The audit event is authored by the model. */
export const quoteForecast = (db: DecisionDB, id: string, input: M.AiQuoteInput, ctx: Ctx) =>
  update(db, 'forecasts', id, (f) => M.addAiQuote(f, input, ctx), ctx, 'forecast.ai_quote', `AI ${pct(input.probability)}${input.note ? `: ${input.note}` : ''}`, M.aiAuthor(input.model.trim() || 'AI'));
export const updateForecastMeta = (db: DecisionDB, id: string, input: F.ForecastMetaInput, ctx: Ctx) =>
  update(db, 'forecasts', id, (f) => F.updateForecastMeta(f, input, ctx), ctx, 'forecast.meta', Object.keys(input).join(', '));

// ── Decisions
export function createDecision(db: DecisionDB, input: D.NewDecisionInput, ctx: Ctx): [DecisionDB, Decision] {
  const d = D.createDecision({ ...input, isSample: db.workspace === 'demo' || input.isSample }, ctx);
  return [log(put(db, 'decisions', d), ctx, { type: 'decision.created', entityType: 'decision', entityId: d.id, summary: d.title }), d];
}
export const updateDecision = (db: DecisionDB, id: string, patch: D.DecisionPatch, ctx: Ctx) =>
  update(db, 'decisions', id, (d) => D.updateDecision(d, patch, ctx), ctx, 'decision.updated', Object.keys(patch).join(', '));
export function decide(db: DecisionDB, id: string, input: { chosenOptionId: string; reason?: string }, ctx: Ctx) {
  return update(db, 'decisions', id, (d) => D.decide(d, input, ctx), ctx, 'decision.decided',
    find(db, 'decisions', id).options.find((o) => o.id === input.chosenOptionId)?.label ?? input.chosenOptionId);
}
export const addCheckIn = (db: DecisionDB, id: string, input: D.CheckInInput, ctx: Ctx) =>
  update(db, 'decisions', id, (d) => D.addCheckIn(d, input, ctx), ctx, 'decision.checkin', input.date);
export const closeDecision = (db: DecisionDB, id: string, note: string, ctx: Ctx) =>
  update(db, 'decisions', id, (d) => D.closeDecision(d, note, ctx), ctx, 'decision.closed', note);

// ── Retrospectives
export function createRetrospective(db: DecisionDB, input: R.RetroInput, ctx: Ctx): [DecisionDB, Retrospective] {
  const r = R.createRetrospective({ ...input, isSample: db.workspace === 'demo' || input.isSample }, ctx);
  return [log(put(db, 'retrospectives', r), ctx, { type: 'retro.created', entityType: 'retrospective', entityId: r.id, summary: r.title }), r];
}
export const updateRetrospective = (db: DecisionDB, id: string, patch: Partial<R.RetroInput>, ctx: Ctx) =>
  update(db, 'retrospectives', id, (r) => R.updateRetrospective(r, patch, ctx), ctx, 'retro.updated', Object.keys(patch).join(', '));
export const addCounterfactual = (db: DecisionDB, id: string, input: Parameters<typeof R.addCounterfactual>[1], ctx: Ctx, author: Author = USER) =>
  update(db, 'retrospectives', id, (r) => R.addCounterfactual(r, input, ctx, author), ctx, 'retro.counterfactual', input.speculation, author);
export const addSatisfaction = (db: DecisionDB, id: string, input: { score: number; note?: string }, ctx: Ctx) =>
  update(db, 'retrospectives', id, (r) => R.addSatisfaction(r, input, ctx), ctx, 'retro.satisfaction', String(input.score));
export const addLesson = (db: DecisionDB, id: string, text: string, ctx: Ctx, author: Author = USER) =>
  update(db, 'retrospectives', id, (r) => R.addLesson(r, text, ctx, author), ctx, 'retro.lesson', text, author);
export const removeLesson = (db: DecisionDB, id: string, lessonId: string, ctx: Ctx) =>
  update(db, 'retrospectives', id, (r) => R.removeLesson(r, lessonId, ctx), ctx, 'retro.lesson_removed', lessonId);

// ── Reviews
export function addReview(db: DecisionDB, input: ReviewInput, ctx: Ctx, author: Author = USER): [DecisionDB, Review] {
  const coll: Collection = input.targetType === 'forecast' ? 'forecasts' : input.targetType === 'decision' ? 'decisions' : 'retrospectives';
  find(db, coll, input.targetId);
  const rv = sample(db, createReview(input, ctx, author));
  const next = { ...db, reviews: [...db.reviews, rv] };
  return [log(next, ctx, { type: 'review.added', entityType: input.targetType, entityId: input.targetId, summary: rv.author.kind === 'llm' ? `LLM review (${rv.author.model})` : 'user review', author: rv.author }), rv];
}

// ── Deletion: only drafts/retros may be deleted; forecasts are never deleted (cancel instead).
export function deleteEntity(db: DecisionDB, c: 'decisions' | 'retrospectives', id: string, ctx: Ctx): DecisionDB {
  const e = find(db, c, id);
  if (c === 'decisions' && (e as Decision).status !== 'draft') throw new DomainError('only_draft_deletable');
  const next = {
    ...db,
    [c]: (db[c] as { id: string }[]).filter((x) => x.id !== id),
    reviews: db.reviews.filter((r) => r.targetId !== id),
  } as DecisionDB;
  return log(next, ctx, { type: `${entityType[c]}.deleted`, entityType: entityType[c], entityId: id, summary: 'title' in e ? e.title : id });
}
