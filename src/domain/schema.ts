import { z } from 'zod';
import { SCHEMA_VERSION, normDomain } from './constants';

export { SCHEMA_VERSION, USER, FORECAST_DOMAINS, emptyDB } from './constants';

/**
 * Single source of truth for the Decision data document.
 * The same schemas validate imports / LLM responses at runtime and produce TS types.
 * `pnpm schema` turns DecisionDB into public/decision.schema.json for LLMs and Life Hub.
 */


const dateRe = /^\d{4}-\d{2}-\d{2}$/;
export const DateStr = z.string().regex(dateRe, 'YYYY-MM-DD');
export const DateTimeStr = z.iso.datetime({ offset: true });
const Id = z.string().min(1);
const Text = z.string();

export const Author = z.object({
  kind: z.enum(['user', 'llm']),
  /** For kind=llm: the model name the user reported, e.g. "GPT-5", "Claude", "Gemini". */
  model: z.string().optional(),
  importedAt: DateTimeStr.optional(),
});
export type Author = z.infer<typeof Author>;

const Base = {
  id: Id,
  createdAt: DateTimeStr,
  updatedAt: DateTimeStr,
  author: Author,
  tags: z.array(z.string()).default([]),
  /** true for sample (virtual) data. Real workspaces never contain sample records. */
  isSample: z.boolean().optional(),
};

// ───────────────────────── Forecast ─────────────────────────

export const Revision = z.object({
  id: Id,
  at: DateTimeStr,
  probability: z.number().min(0).max(1),
  reason: Text,
  author: Author,
  prevHash: z.string(),
  hash: z.string(),
});
export type Revision = z.infer<typeof Revision>;

export const Outcome = z.enum(['yes', 'no', 'annulled', 'ambiguous']);
export type Outcome = z.infer<typeof Outcome>;

export const Evidence = z.object({ url: z.string(), note: Text.default('') });

export const Resolution = z.object({
  outcome: Outcome,
  resolvedAt: DateTimeStr,
  evidence: z.array(Evidence).default([]),
  note: Text.default(''),
  author: Author,
  hash: z.string(),
});
export type Resolution = z.infer<typeof Resolution>;

export const Clarification = z.object({ id: Id, at: DateTimeStr, text: Text, author: Author });

/** A price an AI posted on a forecast (AI market, see domain/market.ts). Append-only, never the user's number. */
export const AiQuote = z.object({
  id: Id,
  at: DateTimeStr,
  probability: z.number().min(0).max(1),
  model: Text.min(1),
  note: Text.default(''),
});
export type AiQuote = z.infer<typeof AiQuote>;


export const Forecast = z.object({
  ...Base,
  statement: Text.min(1),
  /** Removed domains (e.g. climate) are mapped to their replacement whenever data is read. */
  domain: z.string().min(1).transform(normDomain),
  resolveBy: DateStr,
  resolutionCriteria: Text.min(1),
  resolutionSource: Text.default(''),
  rationale: Text.default(''),
  counterArguments: Text.default(''),
  /** 'me' for the user's own forecasts. Forecast Lab (phase 2) adds other forecasters on the same question. */
  forecasterId: z.string().default('me'),
  /** Optional cover image (http/https URL) shown only on Overview cards. Mutable metadata, not locked. */
  imageUrl: z.string().default(''),
  /** Hash over the immutable core fields; first revision chains from it. */
  lockHash: z.string(),
  revisions: z.array(Revision).min(1),
  clarifications: z.array(Clarification).default([]),
  /** AI market prices. Not part of the hash chain; the user's trades are ordinary revisions. */
  aiQuotes: z.array(AiQuote).default([]),
  resolution: Resolution.nullable().default(null),
  cancelled: z.object({ at: DateTimeStr, reason: Text, hash: z.string() }).nullable().default(null),
});
export type Forecast = z.infer<typeof Forecast>;

// ───────────────────────── Decision ─────────────────────────

export const Criterion = z.object({ id: Id, name: Text.min(1), weight: z.number().min(0).max(10) });
export type Criterion = z.infer<typeof Criterion>;

export const DecisionOption = z.object({
  id: Id,
  label: Text.min(1),
  description: Text.default(''),
  pros: Text.default(''),
  cons: Text.default(''),
  cost: Text.default(''),
  risk: Text.default(''),
  expectedEffect: Text.default(''),
  /** criterionId → score 1..5 */
  scores: z.record(z.string(), z.number().min(1).max(5)).default({}),
});
export type DecisionOption = z.infer<typeof DecisionOption>;

export const Prediction = z.object({
  id: Id,
  metric: Text.min(1),
  kind: z.enum(['number', 'scale', 'text']),
  expected: z.union([z.number(), z.string()]),
  unit: Text.default(''),
});
export type Prediction = z.infer<typeof Prediction>;

export const CheckIn = z.object({
  id: Id,
  date: DateStr,
  /** predictionId → observed value */
  actuals: z.record(z.string(), z.union([z.number(), z.string()])).default({}),
  satisfaction: z.number().int().min(1).max(10).nullable().default(null),
  note: Text.default(''),
  author: Author,
  createdAt: DateTimeStr,
});
export type CheckIn = z.infer<typeof CheckIn>;

export const Decision = z.object({
  ...Base,
  title: Text.min(1),
  question: Text.default(''),
  context: Text.default(''),
  status: z.enum(['draft', 'decided', 'closed']),
  criteria: z.array(Criterion).default([]),
  options: z.array(DecisionOption).default([]),
  chosenOptionId: z.string().nullable().default(null),
  decisionReason: Text.default(''),
  decidedAt: DateTimeStr.nullable().default(null),
  predictions: z.array(Prediction).default([]),
  /** Set when status becomes 'decided': hash over options, criteria, choice and predictions. */
  lockHash: z.string().nullable().default(null),
  checkIns: z.array(CheckIn).default([]),
  reviewIntervalDays: z.number().int().positive().nullable().default(null),
  nextReviewAt: DateStr.nullable().default(null),
  closedAt: DateTimeStr.nullable().default(null),
  closingNote: Text.default(''),
});
export type Decision = z.infer<typeof Decision>;

// ───────────────────────── Retrospective ─────────────────────────

export const RetroOption = z.object({
  id: Id,
  label: Text.min(1),
  description: Text.default(''),
  chosen: z.boolean(),
});
export type RetroOption = z.infer<typeof RetroOption>;

export const Counterfactual = z.object({
  id: Id,
  optionId: Id,
  /** Speculation about an option NOT taken. Never observed — always hypothetical. */
  speculation: Text.min(1),
  confidence: z.enum(['low', 'medium', 'high']),
  hypothetical: z.literal(true).default(true),
  author: Author,
  createdAt: DateTimeStr,
});
export type Counterfactual = z.infer<typeof Counterfactual>;

export const SatisfactionPoint = z.object({
  id: Id,
  at: DateTimeStr,
  score: z.number().int().min(1).max(10),
  note: Text.default(''),
});

export const Lesson = z.object({ id: Id, text: Text.min(1), author: Author, createdAt: DateTimeStr });
export type Lesson = z.infer<typeof Lesson>;

export const Retrospective = z.object({
  ...Base,
  title: Text.min(1),
  /** When the past decision was made (approximate dates allowed as YYYY-MM-01). */
  decidedOn: DateStr.nullable().default(null),
  context: Text.default(''),
  options: z.array(RetroOption).default([]),
  reasoning: Text.default(''),
  values: Text.default(''),
  expectedOutcome: Text.default(''),
  /** Observed result of the chosen option only. */
  actualOutcome: Text.default(''),
  counterfactuals: z.array(Counterfactual).default([]),
  satisfaction: z.array(SatisfactionPoint).default([]),
  lessons: z.array(Lesson).default([]),
});
export type Retrospective = z.infer<typeof Retrospective>;

// ───────────────────────── Review (user or LLM) ─────────────────────────

export const StructuredReview = z.object({
  summary: Text.default(''),
  hindsightBias: z.array(Text).default([]),
  missingVariables: z.array(Text).default([]),
  wrongAssumptions: z.array(Text).default([]),
  lessons: z.array(Text).default([]),
  counterfactualNotes: z.array(Text).default([]),
  questionsForUser: z.array(Text).default([]),
});
export type StructuredReview = z.infer<typeof StructuredReview>;

export const TargetType = z.enum(['retrospective', 'decision', 'forecast']);
export type TargetType = z.infer<typeof TargetType>;

export const Review = z.object({
  id: Id,
  createdAt: DateTimeStr,
  targetType: TargetType,
  targetId: Id,
  author: Author,
  kind: z.enum(['free', 'structured']),
  body: Text.default(''),
  structured: StructuredReview.nullable().default(null),
  isSample: z.boolean().optional(),
});
export type Review = z.infer<typeof Review>;

// ───────────────────────── Audit log ─────────────────────────

export const AuditEvent = z.object({
  id: Id,
  at: DateTimeStr,
  type: z.string(),
  entityType: z.string(),
  entityId: z.string(),
  summary: Text,
  author: Author,
});
export type AuditEvent = z.infer<typeof AuditEvent>;

// ───────────────────────── Document ─────────────────────────

export const Workspace = z.enum(['real', 'demo']);
export type Workspace = z.infer<typeof Workspace>;

export const DecisionDB = z.object({
  app: z.literal('decision'),
  schemaVersion: z.literal(SCHEMA_VERSION),
  workspace: Workspace,
  createdAt: DateTimeStr,
  updatedAt: DateTimeStr,
  retrospectives: z.array(Retrospective).default([]),
  decisions: z.array(Decision).default([]),
  forecasts: z.array(Forecast).default([]),
  reviews: z.array(Review).default([]),
  events: z.array(AuditEvent).default([]),
});
export type DecisionDB = z.infer<typeof DecisionDB>;


/** Response format we ask LLMs to return in the manual review workflow. */
export const LlmReviewResponse = StructuredReview.extend({
  summary: Text.min(1),
});
