/**
 * Life Hub proposals for Decision (contract v1, mirrors life-hub src/adapters/decision.js):
 * - `forecast`: a new forecast with the probability the user stated (percent).
 * - `forecast_revision`: a new probability for an open forecast, named by its statement (no ids from the assistant).
 *
 * Everything here is pure: parse what the hub sent, decide what saving would do (`planProposal`), save it with the
 * app's own domain actions (`applyProposal`), and rebuild receipts from the records (`receiptsFromDB`).
 *
 * A record saved from a proposal gets a deterministic id, `lh_<base64url(proposal key)>` (the forecast, or the new
 * revision; a created forecast's first revision is `<id>.r0`). Two devices that apply the same proposal therefore make
 * the same record, which the device sync merges into one, and receipts can always be rebuilt from the data.
 */
import type { DecisionDB, Forecast } from '../domain/schema';
import { FORECAST_DOMAINS, normDomain } from '../domain/constants';
import { forecastStatus } from '../domain/forecast';
import { createForecast, reviseForecast } from '../domain/actions';
import { localDate, type Ctx } from '../domain/util';

export type ProposalStatus = 'pending' | 'approved';
interface Base {
  key: string;
  createdAt: string;
  status: ProposalStatus;
  /** Life Hub asks the app for a last check (e.g. the card could not tell which forecast). */
  needsAppReview: boolean;
  note: string | null;
}
export interface ForecastProposal extends Base {
  type: 'forecast';
  statement: string;
  resolveBy: string;
  resolutionCriteria: string;
  /** 0–1 (the hub carries percent). */
  probability: number;
  domain: string;
  resolutionSource: string;
  rationale: string;
  counterArguments: string;
  tags: string[];
}
export interface RevisionProposal extends Base {
  type: 'forecast_revision';
  forecast: string;
  probability: number;
  reason: string;
  date: string;
}
export type Proposal = ForecastProposal | RevisionProposal;

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const only = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).every((k) => keys.includes(k));
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const optText = (v: unknown, max: number) => v === undefined || text(v, max);
const opt = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const date = (v: unknown): v is string => typeof v === 'string' && DATE.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const percent = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 && Math.round(v * 10) === v * 10;
const KEY = /^(claude|chatgpt|codex|manual):[A-Za-z0-9_.:-]{8,128}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const toProb = (p: number) => Math.round(p * 10) / 1000;

/** One item from `GET /candidates`, validated again; null for anything outside the contract. The card edit wins. */
export function parseProposal(item: unknown): Proposal | null {
  if (!obj(item) || typeof item.key !== 'string' || !KEY.test(item.key)) return null;
  if (item.status !== 'pending' && item.status !== 'approved') return null;
  const c = item.final_candidate ?? item.candidate;
  if (!obj(c) || c.schema_version !== 1 || typeof c.source !== 'string' || `${c.source}:${String(c.idempotency_key)}` !== item.key ||
    typeof c.created_at !== 'string' || !ISO.test(c.created_at) || Number.isNaN(Date.parse(c.created_at)) || !obj(c.payload)) return null;
  const p = c.payload;
  const base = { key: item.key, createdAt: new Date(c.created_at).toISOString(), status: item.status, needsAppReview: item.needs_app_review === true } as const;
  if (c.candidate_type === 'forecast') {
    if (!only(p, ['statement', 'resolve_by', 'resolution_criteria', 'probability', 'domain', 'resolution_source', 'rationale', 'counter_arguments', 'tags', 'note']) ||
      !text(p.statement, 300) || !date(p.resolve_by) || !text(p.resolution_criteria, 500) || !percent(p.probability) ||
      typeof p.domain !== 'string' || !(FORECAST_DOMAINS as readonly unknown[]).includes(normDomain(p.domain)) || !optText(p.resolution_source, 300) || !optText(p.rationale, 1000) ||
      !optText(p.counter_arguments, 1000) || !optText(p.note, 300)) return null;
    const tags = p.tags;
    if (tags !== undefined && (!Array.isArray(tags) || tags.length > 5 || !tags.every((t) => text(t, 30)))) return null;
    return {
      ...base, type: 'forecast', note: p.note ? opt(p.note) : null,
      statement: opt(p.statement), resolveBy: p.resolve_by, resolutionCriteria: opt(p.resolution_criteria), probability: toProb(p.probability),
      domain: normDomain(p.domain), resolutionSource: opt(p.resolution_source), rationale: opt(p.rationale), counterArguments: opt(p.counter_arguments),
      tags: [...new Set(((tags ?? []) as string[]).map((t) => t.trim()))],
    };
  }
  if (c.candidate_type === 'forecast_revision') {
    if (!only(p, ['forecast', 'probability', 'reason', 'date', 'note']) || !text(p.forecast, 300) || !percent(p.probability) ||
      !text(p.reason, 500) || !date(p.date) || !optText(p.note, 300)) return null;
    return { ...base, type: 'forecast_revision', note: p.note ? opt(p.note) : null, forecast: opt(p.forecast), probability: toProb(p.probability), reason: opt(p.reason), date: p.date };
  }
  return null;
}

/* ---------- ids ---------- */

const enc = (s: string) => {
  let bin = '';
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const dec = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
};
/** The id of the record a proposal makes. Fits Life Hub's receipt entity_id (`[A-Za-z0-9_-]{1,128}`). */
export const lifeHubId = (key: string) => 'lh_' + enc(key);
/** The proposal key behind a record id, or null for records typed in the app. */
export function keyOfId(id: string): string | null {
  if (!/^lh_[A-Za-z0-9_-]+$/.test(id)) return null;
  try {
    const key = dec(id.slice(3));
    return KEY.test(key) ? key : null;
  } catch {
    return null;
  }
}
export const isFromLifeHub = (id: string) => keyOfId(id.replace(/\.r0$/, '')) !== null;

/* ---------- matching ---------- */

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/**
 * Open forecasts a revision names, the same rule as life-hub `forecastMatches`: exact statements win; otherwise a
 * phrase of at least 4 letters inside a statement, or a long statement at the start of what was said.
 */
export function matchForecast(words: string, forecasts: Forecast[]): Forecast[] {
  const wanted = norm(words);
  if (!wanted) return [];
  const list = forecasts.map((f) => ({ f, n: norm(f.statement) })).filter((x) => x.n);
  const exact = list.filter((x) => x.n === wanted);
  if (exact.length) return exact.map((x) => x.f);
  return list.filter((x) => (wanted.length >= 4 && x.n.includes(wanted)) || (x.n.length >= 20 && wanted.startsWith(x.n))).map((x) => x.f);
}
export const openForecasts = (db: DecisionDB, today: string) => db.forecasts.filter((f) => forecastStatus(f, today) === 'open');

/* ---------- plan ---------- */

export type BlockReason = 'deadline_passed' | 'resolved' | 'cancelled' | 'past_deadline' | 'revised_since' | 'no_match';
export type Plan =
  | { kind: 'done' }
  | { kind: 'create'; at: string }
  | { kind: 'revise'; forecast: Forecast; at: string }
  /** The words mean several open forecasts (or none): the owner picks one. */
  | { kind: 'choose'; candidates: Forecast[] }
  | { kind: 'blocked'; reason: BlockReason; forecast?: Forecast };

const hasRevision = (db: DecisionDB, id: string) => db.forecasts.some((f) => f.revisions.some((r) => r.id === id));
/** When the user said it: the proposal time, never in the future. */
const statedAt = (p: Proposal, now: string) => (p.createdAt < now ? p.createdAt : now);

/**
 * What saving a proposal would do now. `chosenId` is the forecast the owner picked for a revision. A revision is timed
 * when the user said it, so it may not come before the forecast's last revision, after its deadline, or after it was
 * judged or cancelled: those are blocked (the owner can only reject).
 */
export function planProposal(db: DecisionDB, p: Proposal, now: string, chosenId?: string): Plan {
  const id = lifeHubId(p.key);
  const at = statedAt(p, now);
  if (p.type === 'forecast') {
    if (db.forecasts.some((f) => f.id === id)) return { kind: 'done' };
    if (p.resolveBy < localDate(now)) return { kind: 'blocked', reason: 'deadline_passed' };
    return { kind: 'create', at };
  }
  if (hasRevision(db, id)) return { kind: 'done' };
  let target: Forecast | undefined;
  if (chosenId) target = db.forecasts.find((f) => f.id === chosenId);
  else {
    const hits = matchForecast(p.forecast, openForecasts(db, localDate(now)));
    if (hits.length !== 1) {
      // A forecast already closed may be the one meant: say why instead of offering a choice.
      const closed = matchForecast(p.forecast, db.forecasts.filter((f) => forecastStatus(f, localDate(now)) !== 'open'));
      if (!hits.length && closed.length === 1) return blockedFor(closed[0]!, at) ?? { kind: 'revise', forecast: closed[0]!, at };
      return { kind: 'choose', candidates: hits.length ? hits : openForecasts(db, localDate(now)) };
    }
    target = hits[0];
  }
  if (!target) return { kind: 'blocked', reason: 'no_match' };
  return blockedFor(target, at) ?? { kind: 'revise', forecast: target, at };
}
function blockedFor(f: Forecast, at: string): Plan | null {
  if (f.resolution) return { kind: 'blocked', reason: 'resolved', forecast: f };
  if (f.cancelled) return { kind: 'blocked', reason: 'cancelled', forecast: f };
  if (localDate(at) > f.resolveBy) return { kind: 'blocked', reason: 'past_deadline', forecast: f };
  if (at < f.revisions[f.revisions.length - 1]!.at) return { kind: 'blocked', reason: 'revised_since', forecast: f };
  return null;
}

/** Whether a proposal approved in a Claude card may be saved without asking. */
export function autoApplicable(p: Proposal, plan: Plan): boolean {
  return p.status === 'approved' && !p.needsAppReview && (plan.kind === 'create' || plan.kind === 'revise');
}

export const VIA = 'Life Hub';

/** Save a proposal with the app's own domain actions (same rules and hashes as typing it). Throws DomainError. */
export function applyProposal(db: DecisionDB, p: Proposal, plan: Plan, ctx: Ctx): DecisionDB {
  const id = lifeHubId(p.key);
  if (p.type === 'forecast' && plan.kind === 'create') {
    const input = {
      statement: p.statement, domain: p.domain, resolveBy: p.resolveBy, resolutionCriteria: p.resolutionCriteria,
      resolutionSource: p.resolutionSource, rationale: p.rationale, counterArguments: p.counterArguments,
      probability: p.probability, tags: p.tags,
    };
    return createForecast(db, input, ctx, { id, at: plan.at, via: VIA })[0];
  }
  if (p.type === 'forecast_revision' && plan.kind === 'revise')
    return reviseForecast(db, plan.forecast.id, { probability: p.probability, reason: p.reason }, ctx, { id, at: plan.at, via: VIA });
  return db;
}

/* ---------- receipts ---------- */

export interface Receipt { key: string; entity_type: 'forecast' | 'forecast_revision'; entity_id: string }
/** Every record saved from a proposal, as a receipt. Rebuilt from the data each time, so nothing can be lost. */
export function receiptsFromDB(db: DecisionDB): Receipt[] {
  const out: Receipt[] = [];
  for (const f of db.forecasts) {
    const fk = keyOfId(f.id);
    if (fk) out.push({ key: fk, entity_type: 'forecast', entity_id: f.id });
    for (const r of f.revisions) {
      const rk = keyOfId(r.id);
      if (rk) out.push({ key: rk, entity_type: 'forecast_revision', entity_id: r.id });
    }
  }
  return out;
}

/** Open forecasts as Life Hub refs for the card: id, statement (80), domain. Never probabilities. */
export function forecastRefs(db: DecisionDB, today: string): Array<{ id: string; label: string; group: string }> {
  return openForecasts(db, today)
    .slice(-500)
    // Life Hub ref ids are at most 64 characters; a proposal-made id (71) is cut, which stays unique (the card matches by label).
    .map((f) => ({ id: f.id.slice(0, 64), label: f.statement.trim().slice(0, 80), group: f.domain.slice(0, 40) || 'other' }));
}
