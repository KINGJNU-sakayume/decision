import { strToU8, zipSync } from 'fflate';
import type { DecisionDB } from './schema';
import { predictionRows, weightedScores } from './decision';
import { currentProbability, initialProbability } from './forecast';
import { chosenOption, latestSatisfaction } from './retrospective';
import { addDays } from './util';

export const exportJSON = (db: DecisionDB) => JSON.stringify(db, null, 2);

// ───────────── CSV ─────────────

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'string' ? v : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const authorStr = (a: { kind: string; model?: string }) => (a.kind === 'llm' ? `llm:${a.model ?? ''}` : 'user');

export function exportCSVFiles(db: DecisionDB): Record<string, string> {
  const files: Record<string, string> = {};
  files['forecasts.csv'] = toCSV(
    ['id', 'statement', 'domain', 'created_at', 'resolve_by', 'initial_p', 'current_p', 'revisions', 'status', 'outcome', 'resolved_at', 'resolution_criteria', 'resolution_source', 'rationale', 'counter_arguments', 'tags', 'is_sample'],
    db.forecasts.map((f) => [
      f.id, f.statement, f.domain, f.createdAt, f.resolveBy, initialProbability(f), currentProbability(f), f.revisions.length,
      f.cancelled ? 'cancelled' : f.resolution ? 'resolved' : 'open', f.resolution?.outcome ?? '', f.resolution?.resolvedAt ?? '',
      f.resolutionCriteria, f.resolutionSource, f.rationale, f.counterArguments, f.tags.join(';'), f.isSample ? 1 : 0,
    ]),
  );
  files['forecast_revisions.csv'] = toCSV(
    ['forecast_id', 'revision_index', 'revision_id', 'at', 'probability', 'reason', 'author', 'hash'],
    db.forecasts.flatMap((f) => f.revisions.map((r, i) => [f.id, i, r.id, r.at, r.probability, r.reason, authorStr(r.author), r.hash])),
  );
  files['decisions.csv'] = toCSV(
    ['id', 'title', 'question', 'status', 'chosen_option', 'decided_at', 'next_review_at', 'options', 'check_ins', 'created_at', 'is_sample'],
    db.decisions.map((d) => [
      d.id, d.title, d.question, d.status, d.options.find((o) => o.id === d.chosenOptionId)?.label ?? '', d.decidedAt ?? '', d.nextReviewAt ?? '',
      d.options.map((o) => o.label).join(' | '), d.checkIns.length, d.createdAt, d.isSample ? 1 : 0,
    ]),
  );
  files['decision_options.csv'] = toCSV(
    ['decision_id', 'option_id', 'label', 'weighted_score', 'pros', 'cons', 'cost', 'risk', 'expected_effect', 'chosen'],
    db.decisions.flatMap((d) => {
      const ws = weightedScores(d);
      return d.options.map((o) => [d.id, o.id, o.label, ws.find((w) => w.optionId === o.id)?.weighted ?? '', o.pros, o.cons, o.cost, o.risk, o.expectedEffect, d.chosenOptionId === o.id ? 1 : 0]);
    }),
  );
  files['decision_predictions.csv'] = toCSV(
    ['decision_id', 'prediction_id', 'metric', 'kind', 'expected', 'unit', 'latest_actual', 'actual_date', 'diff', 'abs_pct_error'],
    db.decisions.flatMap((d) => predictionRows(d).map((r) => [d.id, r.prediction.id, r.prediction.metric, r.prediction.kind, r.prediction.expected, r.prediction.unit, r.actual, r.actualDate, r.diff, r.absPctError])),
  );
  files['decision_checkins.csv'] = toCSV(
    ['decision_id', 'checkin_id', 'date', 'satisfaction', 'note', 'actuals'],
    db.decisions.flatMap((d) => d.checkIns.map((c) => [d.id, c.id, c.date, c.satisfaction, c.note, c.actuals])),
  );
  files['retrospectives.csv'] = toCSV(
    ['id', 'title', 'decided_on', 'chosen_option', 'other_options', 'reasoning', 'values', 'expected_outcome', 'actual_outcome', 'latest_satisfaction', 'lessons', 'is_sample'],
    db.retrospectives.map((r) => [
      r.id, r.title, r.decidedOn ?? '', chosenOption(r)?.label ?? '', r.options.filter((o) => !o.chosen).map((o) => o.label).join(' | '),
      r.reasoning, r.values, r.expectedOutcome, r.actualOutcome, latestSatisfaction(r), r.lessons.map((l) => `[${authorStr(l.author)}] ${l.text}`).join('\n'), r.isSample ? 1 : 0,
    ]),
  );
  files['retrospective_counterfactuals.csv'] = toCSV(
    ['retrospective_id', 'id', 'option', 'speculation', 'confidence', 'hypothetical', 'author'],
    db.retrospectives.flatMap((r) => r.counterfactuals.map((c) => [r.id, c.id, r.options.find((o) => o.id === c.optionId)?.label ?? c.optionId, c.speculation, c.confidence, 'true', authorStr(c.author)])),
  );
  files['reviews.csv'] = toCSV(
    ['id', 'target_type', 'target_id', 'author', 'kind', 'created_at', 'summary', 'body'],
    db.reviews.map((r) => [r.id, r.targetType, r.targetId, authorStr(r.author), r.kind, r.createdAt, r.structured?.summary ?? '', r.body]),
  );
  return files;
}

/** Zip of UTF-8 CSVs with BOM so that Excel opens Korean text correctly. */
export function exportCSVZip(db: DecisionDB): Uint8Array {
  const files = exportCSVFiles(db);
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, s]) => [name, strToU8('\uFEFF' + s)])));
}

// ───────────── Markdown ─────────────

const pct = (p: number) => `${Math.round(p * 1000) / 10}%`;
const authorTag = (a: { kind: string; model?: string }) => (a.kind === 'llm' ? ` _(LLM: ${a.model ?? '?'})_` : '');

export function exportMarkdown(db: DecisionDB): string {
  const out: string[] = [];
  out.push(`# Decision 기록 보고서`, '', `- 워크스페이스: ${db.workspace === 'demo' ? '**가상 데이터 (demo)**' : '실제 데이터'}`, `- 내보낸 시각: ${db.updatedAt}`, '');

  out.push(`## 과거 의사결정 (Retrospective) — ${db.retrospectives.length}건`, '');
  for (const r of db.retrospectives) {
    out.push(`### ${r.title}${r.isSample ? ' `가상`' : ''}`, '');
    if (r.decidedOn) out.push(`- 결정 시점: ${r.decidedOn}`);
    out.push(`- 선택: **${chosenOption(r)?.label ?? '-'}** / 다른 대안: ${r.options.filter((o) => !o.chosen).map((o) => o.label).join(', ') || '-'}`);
    if (r.reasoning) out.push(`- 판단 근거: ${r.reasoning}`);
    if (r.values) out.push(`- 가치관: ${r.values}`);
    if (r.expectedOutcome) out.push(`- 기대했던 결과: ${r.expectedOutcome}`);
    if (r.actualOutcome) out.push(`- **실제 결과 (관찰)**: ${r.actualOutcome}`);
    for (const c of r.counterfactuals) out.push(`- _가상 결과 — ${r.options.find((o) => o.id === c.optionId)?.label}: ${c.speculation} (확신도 ${c.confidence})_${authorTag(c.author)}`);
    const s = latestSatisfaction(r);
    if (s !== null) out.push(`- 현재 만족도: ${s}/10`);
    if (r.lessons.length) {
      out.push('', '교훈:');
      for (const l of r.lessons) out.push(`  - ${l.text}${authorTag(l.author)}`);
    }
    out.push('');
  }

  out.push(`## 현재 의사결정 (Decisions) — ${db.decisions.length}건`, '');
  for (const d of db.decisions) {
    out.push(`### ${d.title}${d.isSample ? ' `가상`' : ''}`, '', `- 상태: ${d.status}`);
    if (d.question) out.push(`- 질문: ${d.question}`);
    const ws = weightedScores(d);
    for (const o of d.options) {
      const w = ws.find((x) => x.optionId === o.id)?.weighted;
      out.push(`- ${d.chosenOptionId === o.id ? '✅ ' : ''}${o.label}${w != null ? ` (가중 점수 ${w.toFixed(2)}/5)` : ''}`);
    }
    const rows = predictionRows(d);
    if (rows.length) {
      out.push('', '| 지표 | 예상 | 실제 | 차이 |', '|---|---|---|---|');
      for (const r of rows) out.push(`| ${r.prediction.metric} | ${r.prediction.expected}${r.prediction.unit} | ${r.actual ?? '-'} | ${r.diff ?? '-'} |`);
    }
    out.push('');
  }

  out.push(`## 예측 (Forecasts) — ${db.forecasts.length}건`, '');
  for (const f of db.forecasts) {
    const st = f.cancelled ? '취소' : f.resolution ? `판정: ${f.resolution.outcome}` : '진행 중';
    out.push(`### ${f.statement}${f.isSample ? ' `가상`' : ''}`, '', `- 분야: ${f.domain} · 기한: ${f.resolveBy} · ${st}`, `- 판정 기준: ${f.resolutionCriteria}`);
    out.push(`- 확률 이력: ${f.revisions.map((r) => `${r.at.slice(0, 10)} ${pct(r.probability)}`).join(' → ')}`);
    if (f.resolution?.evidence.length) out.push(`- 근거 자료: ${f.resolution.evidence.map((e) => e.url || e.note).join(', ')}`);
    out.push('');
  }

  out.push(`## 리뷰 — ${db.reviews.length}건`, '');
  for (const r of db.reviews) {
    out.push(`- [${r.targetType}] ${r.structured?.summary || r.body.slice(0, 120)}${authorTag(r.author)}`);
  }
  out.push('');
  return out.join('\n');
}

// ───────────── iCalendar (review reminders without a server) ─────────────

function icsEscape(s: string) {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold lines longer than 75 octets (RFC 5545 §3.1). */
function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (parts.length ? 74 : 75)) {
      parts.push(cur);
      cur = ch;
    } else cur += ch;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

export function exportICS(db: DecisionDB, nowIso: string): string {
  const stamp = nowIso.replace(/[-:]/g, '').replace(/\.\d+/, '').replace(/Z?$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//decision//personal judgment lab//KO', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Decision 회고·판정'];
  const event = (uid: string, date: string, summary: string, desc: string) => {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}@decision`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${date.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${addDays(date, 1).replace(/-/g, '')}`,
      `SUMMARY:${icsEscape(summary)}`,
      `DESCRIPTION:${icsEscape(desc)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${icsEscape(summary)}`,
      'TRIGGER:PT9H',
      'END:VALARM',
      'END:VEVENT',
    );
  };
  for (const d of db.decisions) {
    if (d.status === 'decided' && d.nextReviewAt) event(`review-${d.id}-${d.nextReviewAt}`, d.nextReviewAt, `[회고] ${d.title}`, `결정 회고 예정일. 실제 결과를 체크인하세요.`);
  }
  for (const f of db.forecasts) {
    if (!f.resolution && !f.cancelled) event(`resolve-${f.id}`, f.resolveBy, `[판정] ${f.statement}`, `판정 기준: ${f.resolutionCriteria}`);
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
