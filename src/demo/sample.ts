/**
 * VIRTUAL SAMPLE DATA — loaded only into the separate 'demo' workspace.
 * Every record is flagged isSample:true, the UI shows a permanent "가상 데이터" banner,
 * and real workspaces refuse to import it. Outcomes here are invented and are not facts.
 */
import * as A from '../domain/actions';
import { emptyDB, type DecisionDB } from '../domain/schema';
import { addDays, localDate, type Ctx } from '../domain/util';

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildSampleDB(real: Ctx): DecisionDB {
  const today = localDate(real.now());
  let clock = Date.parse(`${addDays(today, -420)}T03:00:00.000Z`);
  let n = 0;
  const ctx: Ctx = { now: () => new Date(clock).toISOString(), id: () => `sample-${++n}-${Math.random().toString(36).slice(2, 8)}` };
  const at = (date: string, hour = 3) => {
    clock = Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00.000Z`);
  };
  const day = (offset: number) => addDays(today, offset);
  const rnd = mulberry32(42);

  let db = emptyDB('demo', ctx.now());

  // ── Retrospective 1
  at(day(-400));
  let r1;
  [db, r1] = A.createRetrospective(db, {
    title: '[예시] 대학 선택: 전남대학교 vs 충북대학교',
    decidedOn: day(-1500),
    context: '두 학교 모두 합격. 학과 커리큘럼, 거리, 비용, 장학금이 고려 대상이었다.',
    options: [
      { label: '전남대학교', description: '장학금, 원하는 전공 세부 트랙', chosen: true },
      { label: '충북대학교', description: '집에서 가까움, 생활비 절감', chosen: false },
    ],
    reasoning: '전공 트랙과 장학금이 4년 총비용 차이보다 크다고 판단했다.',
    values: '배우고 싶은 것을 우선, 비용은 감당 가능한 범위면 OK',
    expectedOutcome: '전공 만족도 높음, 생활비 부담은 중간 정도',
    actualOutcome: '전공 만족도는 기대 이상. 다만 주거비와 귀향 교통비가 예상보다 1.5배 정도 들었다.',
  }, ctx);
  const cbnu = db.retrospectives.find((r) => r.id === r1.id)!.options.find((o) => !o.chosen)!.id;
  db = A.addCounterfactual(db, r1.id, { optionId: cbnu, speculation: '생활비는 줄었겠지만 원하는 세부 트랙이 없어 전공 만족도는 낮았을 가능성', confidence: 'low' }, ctx);
  db = A.addSatisfaction(db, r1.id, { score: 6, note: '1학년' }, ctx);
  at(day(-120));
  db = A.addSatisfaction(db, r1.id, { score: 8, note: '전공 심화 후' }, ctx);
  db = A.addLesson(db, r1.id, '비용 비교는 학비만이 아니라 4년 총 생활비·교통비로 계산한다', ctx);
  [db] = A.addReview(db, {
    targetType: 'retrospective',
    targetId: r1.id,
    structured: {
      summary: '[예시 LLM 출력] 판단 과정은 합리적이었으나 생활비 추정이 낙관적이었다.',
      hindsightBias: ['현재 만족도가 높아 당시 비용 추정의 오류를 과소평가할 수 있음'],
      missingVariables: ['귀향 빈도와 교통비', '주거 형태별 비용'],
      wrongAssumptions: ['생활비가 지역과 무관하게 비슷할 것이라는 가정'],
      lessons: ['선택하지 않은 대안의 결과는 관찰할 수 없으므로 만족도 비교에 신중할 것'],
      counterfactualNotes: ['충북대 선택 시 전공 만족도 하락은 추정일 뿐 확인 불가'],
      questionsForUser: ['당시 다른 고려 대상 학교가 있었나요?'],
    },
  }, ctx, { kind: 'llm', model: 'Example-LLM (sample)' });

  // ── Retrospective 2
  at(day(-200));
  [db] = A.createRetrospective(db, {
    title: '[예시] 노트북 구매: 고사양 vs 가성비',
    decidedOn: day(-700),
    options: [
      { label: '가성비 노트북', chosen: true },
      { label: '고사양 노트북', chosen: false },
    ],
    reasoning: '주 용도는 문서 작업이라 고사양이 필요 없다고 봤다.',
    expectedOutcome: '4년 사용',
    actualOutcome: '2년 차에 프로그래밍 수업으로 성능 부족을 느낌.',
  }, ctx);

  // ── Decision 1: decided, with check-ins
  at(day(-60));
  let d1;
  [db, d1] = A.createDecision(db, {
    title: '[예시] 교대 인근에서 버스로 통학',
    question: '이번 학기 통학 방법을 무엇으로 할 것인가?',
    criteria: [
      { id: 'c-time', name: '통학 시간', weight: 4 },
      { id: 'c-cost', name: '비용', weight: 3 },
      { id: 'c-fatigue', name: '피로도', weight: 3 },
    ],
    options: [
      { id: 'o-bus', label: '버스 통학', pros: '저렴, 이동 중 독서', cons: '배차 간격', cost: '월 5.5만원', risk: '출퇴근 혼잡', scores: { 'c-time': 3, 'c-cost': 5, 'c-fatigue': 3 } },
      { id: 'o-room', label: '학교 앞 자취', pros: '시간 절약', cons: '월세', cost: '월 45만원', risk: '계약 기간', scores: { 'c-time': 5, 'c-cost': 1, 'c-fatigue': 5 } },
      { id: 'o-car', label: '자가용', pros: '자유로움', cons: '주차', cost: '월 25만원', risk: '사고', scores: { 'c-time': 4, 'c-cost': 2, 'c-fatigue': 3 } },
    ],
    predictions: [
      { id: 'p-time', metric: '편도 통학시간', kind: 'number', expected: 40, unit: '분' },
      { id: 'p-cost', metric: '월 교통비', kind: 'number', expected: 55000, unit: '원' },
      { id: 'p-fatigue', metric: '피로도', kind: 'scale', expected: 4 },
      { id: 'p-sat', metric: '만족도', kind: 'scale', expected: 7 },
    ],
    reviewIntervalDays: 14,
  }, ctx);
  db = A.decide(db, d1.id, { chosenOptionId: 'o-bus', reason: '가중 점수 최고, 비용 차이가 큼' }, ctx);
  at(day(-45));
  db = A.addCheckIn(db, d1.id, { date: day(-45), actuals: { 'p-time': 52, 'p-fatigue': 6, 'p-sat': 6 }, satisfaction: 6, note: '환승 대기가 길다' }, ctx);
  at(day(-25));
  db = A.addCheckIn(db, d1.id, { date: day(-25), actuals: { 'p-time': 47, 'p-cost': 61000, 'p-fatigue': 5, 'p-sat': 7 }, satisfaction: 7, note: '시간표 조정 후 개선' }, ctx);

  // ── Decision 2: draft
  at(day(-5));
  [db] = A.createDecision(db, {
    title: '[예시] 여름방학: 인턴십 vs 계절학기',
    criteria: [
      { id: 'c-career', name: '경력', weight: 5 },
      { id: 'c-grad', name: '졸업 일정', weight: 3 },
      { id: 'c-rest', name: '휴식', weight: 2 },
    ],
    options: [
      { label: '인턴십', scores: { 'c-career': 5, 'c-grad': 2, 'c-rest': 2 } },
      { label: '계절학기', scores: { 'c-career': 2, 'c-grad': 5, 'c-rest': 3 } },
    ],
    predictions: [{ metric: '방학 후 만족도', kind: 'scale', expected: 8 }],
    reviewIntervalDays: 30,
  }, ctx);

  // ── Forecasts: generated, resolved (outcomes are random draws, slightly overconfident forecaster)
  const domains = ['economy', 'politics', 'science_tech', 'society', 'climate', 'stocks', 'real_estate', 'personal'];
  for (let i = 1; i <= 24; i++) {
    const created = -400 + i * 12;
    const horizon = [20, 60, 120, 200, 380][i % 5]!;
    at(day(created));
    const domain = domains[i % domains.length]!;
    const pTrue = 0.1 + 0.8 * rnd();
    const stated = Math.min(0.97, Math.max(0.03, pTrue + (pTrue > 0.5 ? 0.12 : -0.12)));
    const p0 = Math.round(stated * 20) / 20;
    let f;
    const resolveBy = day(created + horizon);
    [db, f] = A.createForecast(db, {
      statement: `[예시] 가상 명제 #${String(i).padStart(2, '0')} (${domain})`,
      domain,
      resolveBy,
      resolutionCriteria: '가상 판정 기준 — 데모용',
      resolutionSource: '데모 데이터 (실제 출처 없음)',
      rationale: '데모용 근거',
      counterArguments: '데모용 반대 근거',
      probability: p0,
    }, ctx);
    if (created + horizon >= 0) continue; // still open
    at(day(created + Math.floor(horizon / 2)));
    const p1 = Math.round(Math.min(0.98, Math.max(0.02, p0 + (rnd() - 0.5) * 0.3)) * 20) / 20;
    db = A.reviseForecast(db, f.id, { probability: p1, reason: '데모: 중간 정보 반영' }, ctx);
    at(day(created + horizon), 5);
    const roll = rnd();
    const outcome = i % 11 === 0 ? 'annulled' : roll < pTrue ? 'yes' : 'no';
    db = A.resolveForecast(db, f.id, { outcome, note: '데모 판정 (가상 결과)' }, ctx);
  }

  // ── Forecasts: open, human-readable
  at(day(-30));
  let f1;
  [db, f1] = A.createForecast(db, {
    statement: '[예시] 이번 학기 평점이 4.0 이상이다',
    domain: 'personal',
    resolveBy: day(40),
    resolutionCriteria: '학사 시스템 성적 공시 기준 평점 4.0/4.5 이상',
    resolutionSource: '학교 학사 시스템',
    rationale: '중간고사 결과가 좋았다',
    counterArguments: '기말 과제가 많다',
    probability: 0.55,
  }, ctx);
  at(day(-10));
  db = A.reviseForecast(db, f1.id, { probability: 0.65, reason: '팀 과제 A 받음' }, ctx);
  at(day(-2));
  db = A.reviseForecast(db, f1.id, { probability: 0.6, reason: '기말 범위가 넓음' }, ctx);

  at(day(-20));
  [db] = A.createForecast(db, {
    statement: '[예시] 다음 달 안에 운동 12회 이상 기록한다',
    domain: 'personal',
    resolveBy: day(-1),
    resolutionCriteria: '운동 앱 기록 12회 이상',
    probability: 0.7,
  }, ctx);

  // restore "now" so the import / switch event carries the real time
  clock = Date.parse(real.now());
  return db;
}
