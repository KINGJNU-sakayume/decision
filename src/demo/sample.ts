/**
 * VIRTUAL SAMPLE DATA — loaded only into the separate 'demo' workspace.
 * Every record is flagged isSample:true, the UI shows a permanent "가상 데이터" banner,
 * and real workspaces refuse to import it. The scenario lives in ./data.ts; outcomes are invented.
 */
import * as A from '../domain/actions';
import { emptyDB } from '../domain/constants';
import type { DecisionDB, StructuredReview } from '../domain/schema';
import { addDays, localDate, type Ctx } from '../domain/util';
import { DECISIONS, FORECASTS, RETROS, type ForecastSpec } from './data';

const EMPTY_REVIEW: StructuredReview = {
  summary: '',
  hindsightBias: [],
  missingVariables: [],
  wrongAssumptions: [],
  lessons: [],
  counterfactualNotes: [],
  questionsForUser: [],
};

function badSpec(what: string, s: string): never {
  throw new Error(`demo data: ${what} — ${s}`);
}

export function buildSampleDB(real: Ctx): DecisionDB {
  const today = localDate(real.now());
  let clock = Date.parse(`${addDays(today, -500)}T03:00:00.000Z`);
  let n = 0;
  const ctx: Ctx = { now: () => new Date(clock).toISOString(), id: () => `sample-${++n}-${Math.random().toString(36).slice(2, 8)}` };
  const at = (offset: number, hour = 3) => {
    clock = Date.parse(`${addDays(today, offset)}T${String(hour).padStart(2, '0')}:00:00.000Z`);
  };

  let db = emptyDB('demo', ctx.now());

  // ── retrospectives
  for (const r of RETROS) {
    at(r.created);
    let rec;
    [db, rec] = A.createRetrospective(db, {
      title: r.title,
      decidedOn: addDays(today, r.decidedOn),
      context: r.context,
      options: r.options,
      reasoning: r.reasoning,
      values: r.values,
      expectedOutcome: r.expectedOutcome,
      actualOutcome: r.actualOutcome,
      tags: r.tags,
    }, ctx);
    if (r.counterfactual) {
      const opt = db.retrospectives.find((x) => x.id === rec.id)!.options.find((o) => o.label === r.counterfactual!.label);
      if (!opt) badSpec('unknown counterfactual option', r.title);
      db = A.addCounterfactual(db, rec.id, { optionId: opt.id, speculation: r.counterfactual.speculation, confidence: r.counterfactual.confidence }, ctx);
    }
    r.satisfaction.forEach(([day, score, note], i) => {
      at(day, 4 + i);
      db = A.addSatisfaction(db, rec.id, { score, note }, ctx);
    });
    for (const lesson of r.lessons) db = A.addLesson(db, rec.id, lesson, ctx);
  }
  const college = db.retrospectives.find((r) => r.title.startsWith('대학 선택'))!;
  at(-110);
  [db] = A.addReview(db, {
    targetType: 'retrospective',
    targetId: college.id,
    structured: {
      ...EMPTY_REVIEW,
      summary: '판단 과정은 합리적이었으나 생활비 추정이 낙관적이었다.',
      hindsightBias: ['현재 만족도가 높아 당시 비용 추정의 오류를 과소평가할 수 있음'],
      missingVariables: ['귀향 빈도와 교통비', '주거 형태별 비용'],
      wrongAssumptions: ['생활비가 지역과 무관하게 비슷할 것이라는 가정'],
      lessons: ['선택하지 않은 대안의 결과는 관찰할 수 없으므로 만족도 비교에 신중할 것'],
      counterfactualNotes: ['다른 학교를 선택했을 때의 전공 만족도 하락은 추정일 뿐 확인 불가'],
      questionsForUser: ['당시 다른 고려 대상 학교가 있었나요?'],
    },
  }, ctx, { kind: 'llm', model: 'Example-LLM (sample)' });

  // ── decisions
  for (const d of DECISIONS) {
    at(d.created);
    let rec;
    [db, rec] = A.createDecision(db, {
      title: d.title,
      question: d.question,
      context: d.context,
      criteria: d.criteria,
      options: d.options,
      predictions: d.predictions,
      reviewIntervalDays: d.reviewIntervalDays,
    }, ctx);
    if (!d.decide) continue;
    at(d.decide.day, 5);
    db = A.decide(db, rec.id, { chosenOptionId: d.decide.option, reason: d.decide.reason }, ctx);
    for (const c of d.checkIns ?? []) {
      at(c.day, 6);
      db = A.addCheckIn(db, rec.id, { date: addDays(today, c.day), actuals: c.actuals, satisfaction: c.satisfaction ?? null, note: c.note }, ctx);
    }
    if (d.close) {
      at(d.close.day, 7);
      db = A.closeDecision(db, rec.id, d.close.note, ctx);
    }
  }

  // ── forecasts
  const resolveDay = (x: ForecastSpec) => x.created + x.horizon;
  for (const x of FORECASTS) {
    const end = resolveDay(x);
    if (x.outcome && end > 0) badSpec('resolved forecast with a future deadline', x.s);
    at(x.created);
    let f;
    [db, f] = A.createForecast(db, {
      statement: x.s,
      domain: x.domain,
      tags: x.tags,
      resolveBy: addDays(today, end),
      resolutionCriteria: x.criteria,
      resolutionSource: x.source,
      rationale: x.rationale ?? '',
      counterArguments: x.counter ?? '',
      initialReason: x.why,
      probability: x.p,
    }, ctx);
    // revisions and clarifications in date order
    const steps = [
      ...(x.revs ?? []).map(([d, p, reason]) => ({ d, run: () => A.reviseForecast(db, f.id, { probability: p, reason }, ctx), hour: 4 })),
      ...(x.clarify ?? []).map(([d, text]) => ({ d, run: () => A.clarifyForecast(db, f.id, text, ctx), hour: 5 })),
      ...(x.ai ?? []).map(([d, p, note]) => ({ d, run: () => A.quoteForecast(db, f.id, { probability: p, model: 'Example-LLM (sample)', note }, ctx), hour: 3 })),
    ].sort((a, b) => a.d - b.d || a.hour - b.hour);
    for (const s of steps) {
      const day = x.created + s.d;
      if (day > Math.min(end, 0)) badSpec(`step on day +${s.d} is after the deadline or today`, x.s);
      at(day, s.hour);
      db = s.run();
    }
    if (x.cancel) {
      at(x.created + 10, 6);
      db = A.cancelForecast(db, f.id, x.cancel, ctx);
    } else if (x.outcome) {
      at(end, 9);
      db = A.resolveForecast(db, f.id, { outcome: x.outcome, note: x.note ?? '' }, ctx);
    }
    if (x.review) {
      const { llm, ...rest } = x.review;
      at(Math.min(end + 7, 0), 10);
      [db] = A.addReview(db, { targetType: 'forecast', targetId: f.id, structured: { ...EMPTY_REVIEW, ...rest } }, ctx, llm ? { kind: 'llm', model: 'Example-LLM (sample)' } : undefined);
    }
  }

  // restore "now" so the import / switch event carries the real time
  clock = Date.parse(real.now());
  return db;
}
