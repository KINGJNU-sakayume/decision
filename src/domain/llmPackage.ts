/**
 * Manual, provider-agnostic LLM workflow (no API keys):
 * 1. buildReviewPackage → user copies the prompt+record into any LLM (GPT, Claude, Gemini…)
 * 2. parseLlmResponse  → user pastes the answer back; it becomes a Review authored by kind=llm
 * For whole-file edits, buildDatabasePackage + importMerge (source=llm) are used instead.
 */
import { z } from 'zod';
import { DecisionDB as DecisionDBSchema, LlmReviewResponse, type DecisionDB, type StructuredReview, type TargetType } from './schema';
import { predictionRows, weightedScores } from './decision';
import { DomainError } from './util';

const stripHashes = (v: unknown): unknown =>
  JSON.parse(JSON.stringify(v, (k, val) => (k === 'hash' || k === 'prevHash' || k === 'lockHash' ? undefined : val)));

export function responseJsonSchema() {
  return z.toJSONSchema(LlmReviewResponse, { io: 'input' });
}

export function databaseJsonSchema() {
  return z.toJSONSchema(DecisionDBSchema, { io: 'input' });
}

function recordFor(db: DecisionDB, type: TargetType, id: string) {
  if (type === 'forecast') {
    const f = db.forecasts.find((x) => x.id === id);
    if (!f) throw new DomainError('not_found');
    return stripHashes(f);
  }
  if (type === 'decision') {
    const d = db.decisions.find((x) => x.id === id);
    if (!d) throw new DomainError('not_found');
    return {
      ...(stripHashes(d) as object),
      _derived: {
        note: 'Computed by the app from the record; not user-written.',
        weightedScores: weightedScores(d),
        expectedVsActual: predictionRows(d).map((r) => ({ metric: r.prediction.metric, expected: r.prediction.expected, actual: r.actual, diff: r.diff, absPctError: r.absPctError })),
      },
    };
  }
  const r = db.retrospectives.find((x) => x.id === id);
  if (!r) throw new DomainError('not_found');
  return stripHashes(r);
}

const INSTRUCTIONS_KO = `당신은 개인의 의사결정과 예측을 복기하도록 돕는 분석가입니다. 아래 기록을 검토하고 다음을 분석하세요.

1. **결과론적 편향 (hindsight bias)**: 결과를 알게 된 뒤 당시 판단을 과대·과소평가하고 있는 부분
2. **누락된 변수 (missing variables)**: 당시 고려했어야 하지만 빠진 요인
3. **잘못된 가정 (wrong assumptions)**: 판단의 전제 중 틀렸거나 검증되지 않은 것
4. **교훈 (lessons)**: 비슷한 결정을 다시 할 때 쓸 수 있는 구체적이고 실행 가능한 원칙
5. **가상 결과 메모 (counterfactualNotes)**: 선택하지 않은 대안에 대한 추론

규칙:
- 실제로 관찰된 결과와 가상의 결과(선택하지 않은 대안)를 반드시 구분하세요. 선택하지 않은 대안의 결과를 사실처럼 단정하지 마세요.
- 기록에 없는 사실, 수치, 확률을 만들어내지 마세요. 필요한 정보가 없으면 questionsForUser에 질문으로 남기세요.
- 결과가 좋았다고 판단이 좋았다고, 결과가 나빴다고 판단이 나빴다고 결론 내리지 마세요. 과정과 결과를 분리해 평가하세요.
- "_derived" 항목은 앱이 계산한 값이며 사용자가 작성한 내용이 아닙니다.`;

const INSTRUCTIONS_EN = `You are an analyst helping a person review their own decisions and forecasts. Review the record below and analyse:

1. **hindsightBias** — where knowing the outcome distorts the evaluation of the original judgment
2. **missingVariables** — factors that should have been considered but were not
3. **wrongAssumptions** — premises that were wrong or untested
4. **lessons** — concrete, actionable principles for similar future decisions
5. **counterfactualNotes** — reasoning about options NOT taken

Rules:
- Keep observed outcomes strictly separate from hypothetical outcomes of options not taken. Never state a counterfactual as fact.
- Do not invent facts, numbers or probabilities that are not in the record. Ask in questionsForUser instead.
- Evaluate process separately from outcome: a good outcome does not prove a good decision, and vice versa.
- "_derived" fields are computed by the app, not written by the user.`;

export function buildReviewPackage(db: DecisionDB, type: TargetType, id: string, lang: 'ko' | 'en' = 'ko'): string {
  const record = recordFor(db, type, id);
  const priorReviews = db.reviews.filter((r) => r.targetId === id).map((r) => stripHashes(r));
  const schema = JSON.stringify(responseJsonSchema(), null, 2);
  const ko = lang === 'ko';
  return [
    ko ? '# Decision — LLM 복기 요청' : '# Decision — LLM review request',
    '',
    ko ? INSTRUCTIONS_KO : INSTRUCTIONS_EN,
    '',
    ko ? '## 응답 형식' : '## Response format',
    ko
      ? '분석을 자유롭게 서술한 뒤, 마지막에 아래 JSON Schema를 따르는 JSON을 ```json 코드블록 하나로 출력하세요. 응답 언어는 한국어로 하세요.'
      : 'Write your analysis, then end with exactly one ```json code block that follows this JSON Schema.',
    '',
    '```json',
    schema,
    '```',
    '',
    ko ? `## 기록 (${type})` : `## Record (${type})`,
    '',
    '```json',
    JSON.stringify(record, null, 2),
    '```',
    ...(priorReviews.length
      ? ['', ko ? '## 이전 리뷰' : '## Previous reviews', '', '```json', JSON.stringify(priorReviews, null, 2), '```']
      : []),
    '',
  ].join('\n');
}

export function buildDatabasePackage(db: DecisionDB, lang: 'ko' | 'en' = 'ko'): string {
  const ko = lang === 'ko';
  const rules = ko
    ? `아래는 개인 의사결정·예측 기록 앱 "Decision"의 전체 데이터(JSON)입니다. 이 데이터를 복기하고 결과를 **같은 JSON 형식으로** 돌려주세요.

허용되는 변경 (이것 외의 변경은 앱이 가져올 때 모두 거부합니다):
- reviews 배열에 새 리뷰 추가: { "id": "llm-<고유값>", "createdAt": ISO 시각, "targetType": "retrospective"|"decision"|"forecast", "targetId": 대상 id, "author": {"kind":"llm","model":"<모델명>"}, "kind": "structured", "body": "", "structured": { summary, hindsightBias[], missingVariables[], wrongAssumptions[], lessons[], counterfactualNotes[], questionsForUser[] } }
- retrospectives[].lessons에 새 교훈 추가 (id는 "llm-"로 시작)
- retrospectives[].counterfactuals에 선택하지 않은 대안(chosen=false)에 대한 가상 결과 추가 (hypothetical: true)

금지:
- 기존 필드 수정·삭제, 예측 확률·판정·이력 변경, 새 예측/결정 생성
- 기록에 없는 사실·수치·확률 지어내기
- 실제 결과와 가상 결과 혼동

응답은 전체 JSON 하나를 \`\`\`json 코드블록으로만 출력하세요.`
    : `Below is the full data (JSON) of "Decision", a personal decision & forecasting journal. Review it and return the result **in the same JSON format**.

Allowed changes (anything else is rejected on import):
- append new items to "reviews" (id starting with "llm-", author {"kind":"llm","model":"<model>"}, kind "structured")
- append new lessons to retrospectives[].lessons (id starting with "llm-")
- append counterfactuals for options with chosen=false (hypothetical: true)

Forbidden: editing/removing existing fields, changing probabilities/resolutions/history, creating forecasts or decisions, inventing facts, mixing actual and hypothetical outcomes.

Return only the full JSON in one \`\`\`json code block.`;
  return [rules, '', '```json', JSON.stringify(db, null, 2), '```', ''].join('\n');
}

export type ParsedLlmResponse =
  | { kind: 'structured'; structured: StructuredReview; prose: string }
  | { kind: 'free'; body: string }
  | { kind: 'invalid'; errors: string[]; body: string };

/** Extracts the last ```json block (or a bare JSON object) from an LLM answer. */
export function extractJson(text: string): { json: string; prose: string } | null {
  const fence = /```(?:json|JSON)?\s*\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  let last: RegExpExecArray | null = null;
  while ((m = fence.exec(text))) last = m;
  if (last) {
    const inner = last[1]!.trim();
    if (inner.startsWith('{') || inner.startsWith('[')) {
      return { json: inner, prose: (text.slice(0, last.index) + text.slice(last.index + last[0].length)).trim() };
    }
  }
  const t = text.trim();
  if (t.startsWith('{') && t.endsWith('}')) return { json: t, prose: '' };
  return null;
}

export function parseLlmResponse(text: string): ParsedLlmResponse {
  const body = text.trim();
  if (!body) return { kind: 'invalid', errors: ['empty'], body };
  const ex = extractJson(body);
  if (!ex) return { kind: 'free', body };
  let raw: unknown;
  try {
    raw = JSON.parse(ex.json);
  } catch (e) {
    return { kind: 'invalid', errors: [`JSON parse error: ${(e as Error).message}`], body };
  }
  const r = LlmReviewResponse.safeParse(raw);
  if (!r.success) return { kind: 'invalid', errors: r.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`), body };
  return { kind: 'structured', structured: r.data, prose: ex.prose };
}
