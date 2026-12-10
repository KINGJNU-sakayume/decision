import type { Author, Decision, DecisionDB, Forecast, Outcome, Revision } from './schema';
import { hashOf } from './util';

/**
 * Tamper evidence. A static app cannot stop someone from editing the raw JSON,
 * so locked content is hashed and chained; verification flags any record whose
 * locked content no longer matches its hashes.
 */

export function forecastCore(f: Pick<Forecast,
  'id' | 'createdAt' | 'statement' | 'resolveBy' | 'resolutionCriteria' | 'resolutionSource' | 'rationale' | 'counterArguments' | 'forecasterId'>) {
  return {
    id: f.id,
    createdAt: f.createdAt,
    statement: f.statement,
    resolveBy: f.resolveBy,
    resolutionCriteria: f.resolutionCriteria,
    resolutionSource: f.resolutionSource,
    rationale: f.rationale,
    counterArguments: f.counterArguments,
    forecasterId: f.forecasterId,
  };
}

export const computeLockHash = (f: Parameters<typeof forecastCore>[0]) => hashOf({ kind: 'forecast-core', ...forecastCore(f) });

export function revisionHash(r: { id: string; at: string; probability: number; reason: string; author: Author }, prevHash: string) {
  return hashOf({ kind: 'revision', id: r.id, at: r.at, probability: r.probability, reason: r.reason, author: r.author, prevHash });
}

export function resolutionHash(
  r: { outcome: Outcome; resolvedAt: string; evidence: { url: string; note: string }[]; note: string; author: Author },
  prevHash: string,
) {
  return hashOf({ kind: 'resolution', outcome: r.outcome, resolvedAt: r.resolvedAt, evidence: r.evidence, note: r.note, author: r.author, prevHash });
}

export function cancelHash(c: { at: string; reason: string }, prevHash: string) {
  return hashOf({ kind: 'cancel', at: c.at, reason: c.reason, prevHash });
}

export function lastHash(f: Pick<Forecast, 'revisions'>): string {
  return (f.revisions[f.revisions.length - 1] as Revision).hash;
}

export type IntegrityCode =
  | 'lock_mismatch'
  | 'revision_chain_broken'
  | 'revision_hash_mismatch'
  | 'revision_out_of_order'
  | 'revision_after_close'
  | 'resolution_hash_mismatch'
  | 'cancel_hash_mismatch'
  | 'resolved_and_cancelled'
  | 'decision_lock_mismatch'
  | 'decision_lock_missing';

export interface IntegrityIssue {
  code: IntegrityCode;
  index?: number;
}

export function verifyForecast(f: Forecast): IntegrityIssue[] {
  const issues: IntegrityIssue[] = [];
  if (computeLockHash(f) !== f.lockHash) issues.push({ code: 'lock_mismatch' });
  let prev = f.lockHash;
  f.revisions.forEach((r, i) => {
    if (r.prevHash !== prev) issues.push({ code: 'revision_chain_broken', index: i });
    if (revisionHash(r, r.prevHash) !== r.hash) issues.push({ code: 'revision_hash_mismatch', index: i });
    const before = f.revisions[i - 1];
    if (before && before.at > r.at) issues.push({ code: 'revision_out_of_order', index: i });
    prev = r.hash;
  });
  const closedAt = f.resolution?.resolvedAt ?? f.cancelled?.at;
  if (closedAt) {
    f.revisions.forEach((r, i) => {
      if (r.at > closedAt) issues.push({ code: 'revision_after_close', index: i });
    });
  }
  if (f.resolution && resolutionHash(f.resolution, prev) !== f.resolution.hash) issues.push({ code: 'resolution_hash_mismatch' });
  if (f.cancelled && cancelHash(f.cancelled, prev) !== f.cancelled.hash) issues.push({ code: 'cancel_hash_mismatch' });
  if (f.resolution && f.cancelled) issues.push({ code: 'resolved_and_cancelled' });
  return issues;
}

export function decisionLockPayload(d: Decision) {
  return {
    kind: 'decision-lock',
    id: d.id,
    criteria: d.criteria,
    options: d.options,
    chosenOptionId: d.chosenOptionId,
    decisionReason: d.decisionReason,
    decidedAt: d.decidedAt,
    predictions: d.predictions,
  };
}

export const computeDecisionLock = (d: Decision) => hashOf(decisionLockPayload(d));

export function verifyDecision(d: Decision): IntegrityIssue[] {
  if (d.status === 'draft') return [];
  if (!d.lockHash) return [{ code: 'decision_lock_missing' }];
  return computeDecisionLock(d) === d.lockHash ? [] : [{ code: 'decision_lock_mismatch' }];
}

/** entityId → issues, only for entities with problems. */
export function verifyDB(db: DecisionDB): Map<string, IntegrityIssue[]> {
  const out = new Map<string, IntegrityIssue[]>();
  for (const f of db.forecasts) {
    const issues = verifyForecast(f);
    if (issues.length) out.set(f.id, issues);
  }
  for (const d of db.decisions) {
    const issues = verifyDecision(d);
    if (issues.length) out.set(d.id, issues);
  }
  return out;
}
