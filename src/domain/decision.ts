import { USER } from './constants';
import type { Author, Criterion, Decision, DecisionOption, Prediction } from './schema';
import { computeDecisionLock } from './integrity';
import { addDays, DomainError, localDate, type Ctx } from './util';

type OptionInput = Partial<Omit<DecisionOption, 'id'>> & { id?: string; label: string };
type CriterionInput = { id?: string; name: string; weight: number };
type PredictionInput = { id?: string; metric: string; kind: Prediction['kind']; expected: number | string; unit?: string };

export interface NewDecisionInput {
  title: string;
  question?: string;
  context?: string;
  options?: OptionInput[];
  criteria?: CriterionInput[];
  predictions?: PredictionInput[];
  reviewIntervalDays?: number | null;
  tags?: string[];
  isSample?: boolean;
}

const normOption = (o: OptionInput, ctx: Ctx): DecisionOption => ({
  id: o.id ?? ctx.id(),
  label: o.label.trim(),
  description: o.description ?? '',
  pros: o.pros ?? '',
  cons: o.cons ?? '',
  cost: o.cost ?? '',
  risk: o.risk ?? '',
  expectedEffect: o.expectedEffect ?? '',
  scores: o.scores ?? {},
});
const normCriterion = (c: CriterionInput, ctx: Ctx): Criterion => {
  if (!(c.weight >= 0 && c.weight <= 10)) throw new DomainError('invalid_weight');
  return { id: c.id ?? ctx.id(), name: c.name.trim(), weight: c.weight };
};
const normPrediction = (p: PredictionInput, ctx: Ctx): Prediction => {
  if (!p.metric.trim()) throw new DomainError('metric_required');
  if (p.kind !== 'text' && (typeof p.expected !== 'number' || !Number.isFinite(p.expected))) throw new DomainError('expected_must_be_number');
  if (p.kind === 'scale' && (Number(p.expected) < 1 || Number(p.expected) > 10)) throw new DomainError('scale_out_of_range');
  return { id: p.id ?? ctx.id(), metric: p.metric.trim(), kind: p.kind, expected: p.expected, unit: p.unit ?? '' };
};

function validateScores(options: DecisionOption[], criteria: Criterion[]) {
  const ids = new Set(criteria.map((c) => c.id));
  for (const o of options) {
    for (const [cid, s] of Object.entries(o.scores)) {
      if (!ids.has(cid)) throw new DomainError('unknown_criterion');
      if (!(Number.isInteger(s) && s >= 1 && s <= 5)) throw new DomainError('invalid_score');
    }
  }
}

export function createDecision(input: NewDecisionInput, ctx: Ctx, author: Author = USER): Decision {
  const title = input.title.trim();
  if (!title) throw new DomainError('title_required');
  const now = ctx.now();
  const criteria = (input.criteria ?? []).filter((c) => c.name.trim()).map((c) => normCriterion(c, ctx));
  const options = (input.options ?? []).filter((o) => o.label.trim()).map((o) => normOption(o, ctx));
  validateScores(options, criteria);
  return {
    id: ctx.id(),
    createdAt: now,
    updatedAt: now,
    author,
    tags: input.tags ?? [],
    ...(input.isSample ? { isSample: true } : {}),
    title,
    question: input.question?.trim() ?? '',
    context: input.context?.trim() ?? '',
    status: 'draft',
    criteria,
    options,
    chosenOptionId: null,
    decisionReason: '',
    decidedAt: null,
    predictions: (input.predictions ?? []).map((p) => normPrediction(p, ctx)),
    lockHash: null,
    checkIns: [],
    reviewIntervalDays: input.reviewIntervalDays ?? null,
    nextReviewAt: null,
    closedAt: null,
    closingNote: '',
  };
}

export interface DecisionPatch {
  title?: string;
  question?: string;
  context?: string;
  tags?: string[];
  reviewIntervalDays?: number | null;
  options?: OptionInput[];
  criteria?: CriterionInput[];
  predictions?: PredictionInput[];
}

/** Locked fields (options, criteria, predictions) are editable only while draft. */
export function updateDecision(d: Decision, patch: DecisionPatch, ctx: Ctx): Decision {
  const touchesLocked = patch.options !== undefined || patch.criteria !== undefined || patch.predictions !== undefined;
  if (touchesLocked && d.status !== 'draft') throw new DomainError('decision_locked');
  if (patch.title !== undefined && !patch.title.trim()) throw new DomainError('title_required');
  const criteria = patch.criteria ? patch.criteria.filter((c) => c.name.trim()).map((c) => normCriterion(c, ctx)) : d.criteria;
  const options = patch.options ? patch.options.filter((o) => o.label.trim()).map((o) => normOption(o, ctx)) : d.options;
  // drop scores for removed criteria
  const cids = new Set(criteria.map((c) => c.id));
  const cleaned = options.map((o) => ({ ...o, scores: Object.fromEntries(Object.entries(o.scores).filter(([k]) => cids.has(k))) }));
  validateScores(cleaned, criteria);
  const next: Decision = {
    ...d,
    updatedAt: ctx.now(),
    title: patch.title?.trim() ?? d.title,
    question: patch.question ?? d.question,
    context: patch.context ?? d.context,
    tags: patch.tags ?? d.tags,
    reviewIntervalDays: patch.reviewIntervalDays !== undefined ? patch.reviewIntervalDays : d.reviewIntervalDays,
    criteria,
    options: cleaned,
    predictions: patch.predictions ? patch.predictions.map((p) => normPrediction(p, ctx)) : d.predictions,
  };
  if (patch.reviewIntervalDays !== undefined && d.status === 'decided') {
    const base = d.checkIns.length ? d.checkIns[d.checkIns.length - 1]!.date : localDate(d.decidedAt!);
    next.nextReviewAt = patch.reviewIntervalDays ? addDays(base, patch.reviewIntervalDays) : null;
  }
  return next;
}

/** Commit to an option. Options, criteria, scores and predictions become immutable. */
export function decide(d: Decision, input: { chosenOptionId: string; reason?: string }, ctx: Ctx): Decision {
  if (d.status !== 'draft') throw new DomainError('already_decided');
  if (!d.options.some((o) => o.id === input.chosenOptionId)) throw new DomainError('unknown_option');
  const now = ctx.now();
  const next: Decision = {
    ...d,
    status: 'decided',
    chosenOptionId: input.chosenOptionId,
    decisionReason: (input.reason ?? '').trim(),
    decidedAt: now,
    updatedAt: now,
    nextReviewAt: d.reviewIntervalDays ? addDays(localDate(now), d.reviewIntervalDays) : null,
  };
  return { ...next, lockHash: computeDecisionLock(next) };
}

export interface CheckInInput {
  date: string;
  actuals: Record<string, number | string>;
  satisfaction?: number | null;
  note?: string;
}

export function addCheckIn(d: Decision, input: CheckInInput, ctx: Ctx, author: Author = USER): Decision {
  if (d.status !== 'decided') throw new DomainError('not_decided');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new DomainError('invalid_date');
  if (input.date < localDate(d.decidedAt!)) throw new DomainError('checkin_before_decision');
  const actuals: Record<string, number | string> = {};
  for (const [pid, v] of Object.entries(input.actuals)) {
    const p = d.predictions.find((x) => x.id === pid);
    if (!p) throw new DomainError('unknown_prediction');
    if (v === '' || v === null || v === undefined) continue;
    if (p.kind !== 'text') {
      if (typeof v !== 'number' || !Number.isFinite(v)) throw new DomainError('actual_must_be_number');
      if (p.kind === 'scale' && (v < 1 || v > 10)) throw new DomainError('scale_out_of_range');
    }
    actuals[pid] = v;
  }
  const s = input.satisfaction ?? null;
  if (s !== null && !(Number.isInteger(s) && s >= 1 && s <= 10)) throw new DomainError('invalid_satisfaction');
  if (!Object.keys(actuals).length && s === null && !(input.note ?? '').trim()) throw new DomainError('empty_checkin');
  const now = ctx.now();
  const checkIns = [
    ...d.checkIns,
    { id: ctx.id(), date: input.date, actuals, satisfaction: s, note: (input.note ?? '').trim(), author, createdAt: now },
  ].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt < b.createdAt ? -1 : 1));
  const latest = checkIns[checkIns.length - 1]!.date;
  return {
    ...d,
    updatedAt: now,
    checkIns,
    nextReviewAt: d.reviewIntervalDays ? addDays(latest, d.reviewIntervalDays) : d.nextReviewAt,
  };
}

export function closeDecision(d: Decision, note: string, ctx: Ctx): Decision {
  if (d.status !== 'decided') throw new DomainError('not_decided');
  const now = ctx.now();
  return { ...d, status: 'closed', closedAt: now, closingNote: note.trim(), nextReviewAt: null, updatedAt: now };
}

export interface OptionScore {
  optionId: string;
  /** Weighted mean score on the 1–5 scale, null if nothing scored. */
  weighted: number | null;
  /** criteria (with weight > 0) left unscored */
  missing: number;
}

export function weightedScores(d: Pick<Decision, 'options' | 'criteria'>): OptionScore[] {
  const active = d.criteria.filter((c) => c.weight > 0);
  return d.options.map((o) => {
    let num = 0;
    let den = 0;
    let missing = 0;
    for (const c of active) {
      const s = o.scores[c.id];
      if (s === undefined) missing++;
      else {
        num += s * c.weight;
        den += c.weight;
      }
    }
    return { optionId: o.id, weighted: den ? num / den : null, missing };
  });
}

export interface PredictionRow {
  prediction: Prediction;
  actual: number | string | null;
  actualDate: string | null;
  /** actual − expected for number/scale */
  diff: number | null;
  /** |actual − expected| / |expected| for number kind */
  absPctError: number | null;
}

/** Compares each prediction with the latest check-in that observed it. */
export function predictionRows(d: Decision): PredictionRow[] {
  return d.predictions.map((p) => {
    const ci = [...d.checkIns].reverse().find((c) => c.actuals[p.id] !== undefined);
    const actual = ci ? ci.actuals[p.id]! : null;
    let diff: number | null = null;
    let absPctError: number | null = null;
    if (actual !== null && p.kind !== 'text' && typeof actual === 'number' && typeof p.expected === 'number') {
      diff = actual - p.expected;
      if (p.kind === 'number' && p.expected !== 0) absPctError = Math.abs(diff) / Math.abs(p.expected);
    }
    return { prediction: p, actual, actualDate: ci?.date ?? null, diff, absPctError };
  });
}

export function isReviewDue(d: Decision, today: string): boolean {
  return d.status === 'decided' && d.nextReviewAt !== null && d.nextReviewAt <= today;
}
