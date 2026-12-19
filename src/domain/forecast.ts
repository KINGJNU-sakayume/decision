import { USER } from './constants';
import type { Author, Forecast, Outcome } from './schema';
import { cancelHash, computeLockHash, lastHash, resolutionHash, revisionHash } from './integrity';
import { DomainError, localDate, type Ctx } from './util';

export interface NewForecastInput {
  statement: string;
  domain: string;
  resolveBy: string;
  resolutionCriteria: string;
  resolutionSource?: string;
  rationale?: string;
  counterArguments?: string;
  probability: number;
  initialReason?: string;
  tags?: string[];
  imageUrl?: string;
  isSample?: boolean;
}

/** Cover images are optional; when given they must be absolute http(s) URLs. */
export function normImageUrl(url: string | undefined): string {
  const u = (url ?? '').trim();
  if (!u) return '';
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error();
  } catch {
    throw new DomainError('invalid_url');
  }
  return u;
}

function checkProbability(p: number) {
  if (!Number.isFinite(p) || p < 0 || p > 1) throw new DomainError('invalid_probability');
}

export function createForecast(input: NewForecastInput, ctx: Ctx, author: Author = USER): Forecast {
  const statement = input.statement.trim();
  const criteria = input.resolutionCriteria.trim();
  if (!statement) throw new DomainError('statement_required');
  if (!criteria) throw new DomainError('criteria_required');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.resolveBy)) throw new DomainError('invalid_date');
  checkProbability(input.probability);
  const imageUrl = normImageUrl(input.imageUrl);
  const now = ctx.now();
  if (input.resolveBy < localDate(now)) throw new DomainError('deadline_in_past');

  const core = {
    id: ctx.id(),
    createdAt: now,
    statement,
    resolveBy: input.resolveBy,
    resolutionCriteria: criteria,
    resolutionSource: (input.resolutionSource ?? '').trim(),
    rationale: (input.rationale ?? '').trim(),
    counterArguments: (input.counterArguments ?? '').trim(),
    forecasterId: 'me',
  };
  const lockHash = computeLockHash(core);
  const revId = ctx.id();
  const rev = { id: revId, at: now, probability: input.probability, reason: (input.initialReason ?? '').trim() || '최초 예측', author };
  return {
    ...core,
    updatedAt: now,
    author,
    tags: input.tags ?? [],
    ...(input.isSample ? { isSample: true } : {}),
    domain: input.domain,
    imageUrl,
    lockHash,
    revisions: [{ ...rev, prevHash: lockHash, hash: revisionHash(rev, lockHash) }],
    clarifications: [],
    aiQuotes: [],
    resolution: null,
    cancelled: null,
  };
}

export function assertOpen(f: Forecast) {
  if (f.resolution) throw new DomainError('forecast_resolved');
  if (f.cancelled) throw new DomainError('forecast_cancelled');
}

export function reviseProbability(f: Forecast, input: { probability: number; reason: string }, ctx: Ctx, author: Author = USER): Forecast {
  assertOpen(f);
  checkProbability(input.probability);
  const reason = input.reason.trim();
  if (!reason) throw new DomainError('reason_required');
  const at = ctx.now();
  if (localDate(at) > f.resolveBy) throw new DomainError('past_deadline');
  const prev = f.revisions[f.revisions.length - 1]!;
  if (at < prev.at) throw new DomainError('clock_before_last_revision');
  const rev = { id: ctx.id(), at, probability: input.probability, reason, author };
  const prevHash = lastHash(f);
  return {
    ...f,
    updatedAt: at,
    revisions: [...f.revisions, { ...rev, prevHash, hash: revisionHash(rev, prevHash) }],
  };
}

export interface ResolveInput {
  outcome: Outcome;
  evidence?: { url: string; note?: string }[];
  note?: string;
}

export function resolveForecast(f: Forecast, input: ResolveInput, ctx: Ctx, author: Author = USER): Forecast {
  assertOpen(f);
  const evidence = (input.evidence ?? [])
    .map((e) => ({ url: e.url.trim(), note: (e.note ?? '').trim() }))
    .filter((e) => e.url || e.note);
  const note = (input.note ?? '').trim();
  if (!evidence.length && !note) throw new DomainError('evidence_required');
  const resolvedAt = ctx.now();
  const body = { outcome: input.outcome, resolvedAt, evidence, note, author };
  return { ...f, updatedAt: resolvedAt, resolution: { ...body, hash: resolutionHash(body, lastHash(f)) } };
}

export function cancelForecast(f: Forecast, reason: string, ctx: Ctx): Forecast {
  assertOpen(f);
  const r = reason.trim();
  if (!r) throw new DomainError('reason_required');
  const at = ctx.now();
  const c = { at, reason: r };
  return { ...f, updatedAt: at, cancelled: { ...c, hash: cancelHash(c, lastHash(f)) } };
}

export function addClarification(f: Forecast, text: string, ctx: Ctx, author: Author = USER): Forecast {
  assertOpen(f);
  const t = text.trim();
  if (!t) throw new DomainError('text_required');
  const at = ctx.now();
  return { ...f, updatedAt: at, clarifications: [...f.clarifications, { id: ctx.id(), at, text: t, author }] };
}

export interface ForecastMetaInput {
  domain?: string;
  tags?: string[];
  imageUrl?: string;
}

/** Only non-locked metadata may change after creation (also after resolution). */
export function updateForecastMeta(f: Forecast, input: ForecastMetaInput, ctx: Ctx): Forecast {
  return {
    ...f,
    updatedAt: ctx.now(),
    domain: input.domain ?? f.domain,
    tags: input.tags ?? f.tags,
    imageUrl: input.imageUrl !== undefined ? normImageUrl(input.imageUrl) : f.imageUrl,
  };
}

export type ForecastStatus = 'open' | 'overdue' | 'resolved' | 'cancelled';

export function forecastStatus(f: Forecast, today: string): ForecastStatus {
  if (f.cancelled) return 'cancelled';
  if (f.resolution) return 'resolved';
  return today > f.resolveBy ? 'overdue' : 'open';
}

export const initialProbability = (f: Forecast) => f.revisions[0]!.probability;
export const currentProbability = (f: Forecast) => f.revisions[f.revisions.length - 1]!.probability;
