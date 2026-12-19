/**
 * AI market prices without an API: copy a package into any LLM, paste its JSON reply back.
 * One round trip prices every open forecast at once (a weekly refresh is one copy-paste).
 *
 * The package never contains the user's own probabilities, rationale or revision history,
 * so the AI's price is an independent baseline rather than an echo of the user.
 */
import { forecastStatus } from './forecast';
import { extractJson } from './llmPackage';
import type { DecisionDB, Forecast } from './schema';

export function quotableForecasts(db: DecisionDB, today: string): Forecast[] {
  return db.forecasts
    .filter((f) => f.forecasterId === 'me' && forecastStatus(f, today) === 'open')
    .sort((a, b) => a.resolveBy.localeCompare(b.resolveBy));
}

export function buildQuotePackage(db: DecisionDB, today: string, lang: 'ko' | 'en' = 'ko'): string {
  const items = quotableForecasts(db, today).map((f) => ({
    id: f.id,
    statement: f.statement,
    resolutionCriteria: f.resolutionCriteria,
    resolutionSource: f.resolutionSource || undefined,
    resolveBy: f.resolveBy,
    domain: f.domain,
    clarifications: f.clarifications.length ? f.clarifications.map((c) => c.text) : undefined,
  }));
  const ko = [
    `# 예측 시장 시세 요청 (기준일 ${today})`,
    '',
    '당신은 예측 시장의 시장 조성자입니다. 아래 각 명제가 판정 기준에 따라 "Yes"로 판정될 확률을 매겨 주세요.',
    '',
    '규칙:',
    '- 웹 검색을 쓸 수 있으면 최신 정보를 확인하세요. 기준일 이후의 일은 알 수 없다고 가정합니다.',
    '- 기준율(비슷한 일이 과거에 얼마나 자주 일어났는지)에서 출발해 현재 정보로 조정하세요.',
    '- 개인적인 일이라 판단할 정보가 없으면 probability를 null로 두세요. 추측으로 채우지 마세요.',
    '- probability는 0.01–0.99 사이의 숫자입니다. note에는 가장 큰 근거를 한 문장으로 적으세요.',
    '- 마지막에 아래 형식의 JSON 블록 하나만 출력하세요.',
  ];
  const en = [
    `# Prediction market price request (as of ${today})`,
    '',
    'You are the market maker of a prediction market. For each statement below, give the probability that it resolves "Yes" under its resolution criteria.',
    '',
    'Rules:',
    '- Use web search if you can. Assume nothing after the as-of date is known.',
    '- Start from a base rate (how often similar things happened), then adjust for current information.',
    '- If it is a personal matter you have no information about, set probability to null. Do not guess.',
    '- probability is a number between 0.01 and 0.99. In note, give the single strongest reason in one sentence.',
    '- End with exactly one JSON block in the format below.',
  ];
  return [
    ...(lang === 'en' ? en : ko),
    '',
    '```json',
    JSON.stringify({ model: 'your model name', quotes: [{ id: '<id>', probability: 0.62, note: '…' }] }, null, 2),
    '```',
    '',
    lang === 'en' ? '## Statements' : '## 명제',
    '',
    '```json',
    JSON.stringify(items, null, 2),
    '```',
  ].join('\n');
}

export interface ParsedQuote {
  forecast: Forecast;
  probability: number;
  note: string;
}

export interface ParsedQuotes {
  model: string;
  quotes: ParsedQuote[];
  /** ids the AI declined to price (probability null) */
  skipped: number;
  errors: string[];
}

export function parseQuoteResponse(text: string, db: DecisionDB, today: string): ParsedQuotes {
  const out: ParsedQuotes = { model: '', quotes: [], skipped: 0, errors: [] };
  const ex = extractJson(text.trim());
  if (!ex) return { ...out, errors: ['no_json'] };
  let raw: unknown;
  try {
    raw = JSON.parse(ex.json);
  } catch (e) {
    return { ...out, errors: [`JSON: ${(e as Error).message}`] };
  }
  const obj = (Array.isArray(raw) ? { quotes: raw } : raw) as { model?: unknown; quotes?: unknown };
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.quotes)) return { ...out, errors: ['no_quotes'] };
  if (typeof obj.model === 'string' && obj.model.trim() && obj.model !== 'your model name') out.model = obj.model.trim();
  const open = new Map(quotableForecasts(db, today).map((f) => [f.id, f]));
  const seen = new Set<string>();
  for (const q of obj.quotes as { id?: unknown; probability?: unknown; note?: unknown }[]) {
    const id = typeof q?.id === 'string' ? q.id : '';
    const f = open.get(id);
    if (!f) {
      out.errors.push(`unknown_id: ${id || '(none)'}`);
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    if (q.probability === null || q.probability === undefined) {
      out.skipped++;
      continue;
    }
    const p = Number(q.probability);
    // accept 0–1, or 0–100 written as a percentage
    const prob = Number.isFinite(p) ? (p > 1 && p <= 100 ? p / 100 : p) : NaN;
    if (!(prob >= 0 && prob <= 1)) {
      out.errors.push(`invalid_probability: ${id}`);
      continue;
    }
    out.quotes.push({ forecast: f, probability: Math.round(prob * 100) / 100, note: typeof q.note === 'string' ? q.note.trim() : '' });
  }
  return out;
}
