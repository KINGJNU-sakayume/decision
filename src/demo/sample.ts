/**
 * VIRTUAL SAMPLE DATA — loaded only into the separate 'demo' workspace.
 * Every record is flagged isSample:true, the UI shows a permanent "가상 데이터" banner,
 * and real workspaces refuse to import it. Outcomes here are invented and are not facts.
 */
import * as A from '../domain/actions';
import { emptyDB } from '../domain/constants';
import type { DecisionDB } from '../domain/schema';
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
    context: '집에서 학교까지 약 18km. 1교시 수업이 주 3회 있고, 저녁에는 학원 아르바이트가 있다.',
    criteria: [
      { id: 'c-time', name: '통학 시간', weight: 4 },
      { id: 'c-cost', name: '비용', weight: 3 },
      { id: 'c-fatigue', name: '피로도', weight: 3 },
    ],
    options: [
      { id: 'o-bus', label: '버스 통학', pros: '저렴, 이동 중 독서', cons: '배차 간격', cost: '월 5.5만원', risk: '출퇴근 혼잡', expectedEffect: '생활비를 아껴 저축을 이어 갈 수 있다', scores: { 'c-time': 3, 'c-cost': 5, 'c-fatigue': 3 } },
      { id: 'o-room', label: '학교 앞 자취', pros: '시간 절약', cons: '월세', cost: '월 45만원', risk: '계약 기간', expectedEffect: '하루 1시간 반을 공부나 휴식에 쓸 수 있다', scores: { 'c-time': 5, 'c-cost': 1, 'c-fatigue': 5 } },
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
    question: '이번 여름방학 8주를 어떻게 보낼까?',
    context: '3학년 1학기를 마치면 졸업까지 18학점이 남는다. 하반기 공채를 준비하려면 경력 한 줄이 필요하다는 조언을 들었고, 계절학기를 들으면 4학년 2학기에 여유가 생긴다.',
    criteria: [
      { id: 'c-career', name: '경력', weight: 5 },
      { id: 'c-grad', name: '졸업 일정', weight: 3 },
      { id: 'c-rest', name: '휴식', weight: 2 },
    ],
    options: [
      {
        label: '인턴십',
        description: '지역 IT 회사 8주 인턴 (합격 통보 받음)',
        pros: '실무 경력과 추천서를 얻는다',
        cons: '계절학기로 학점을 채울 수 없다',
        cost: '교통비 월 10만원 (급여 있음)',
        risk: '업무가 단순 반복일 수도 있다',
        expectedEffect: '하반기 공채 이력서에 경력 한 줄이 생긴다',
        scores: { 'c-career': 5, 'c-grad': 2, 'c-rest': 2 },
      },
      {
        label: '계절학기',
        description: '전공 선택 2과목',
        pros: '최대 6학점을 미리 채운다',
        cons: '방학에 쉬는 시간이 거의 없다',
        cost: '수강료 약 60만원',
        risk: '짧은 기간에 성적 부담이 크다',
        expectedEffect: '4학년 2학기 시간표가 여유로워진다',
        scores: { 'c-career': 2, 'c-grad': 5, 'c-rest': 3 },
      },
    ],
    predictions: [{ metric: '방학 후 만족도', kind: 'scale', expected: 8 }],
    reviewIntervalDays: 30,
  }, ctx);

  // ── Forecasts. Invented, personal-life statements; outcomes are made up for the demo.
  // The mix is chosen so every Insights section has something to show:
  // confident hits (best calls), confident misses (painful misses), coin-flips, an annulled one,
  // long-horizon bets still open, and a long bet already resolved.
  type Spec = {
    s: string;
    domain: string;
    created: number;
    horizon: number;
    p: number[];
    outcome?: 'yes' | 'no' | 'annulled' | 'ambiguous';
    cancel?: string;
    rationale?: string;
    counter?: string;
    criteria?: string;
  };
  const specs: Spec[] = [
    // resolved: confident and right
    { s: '이번 달 책 4권을 완독한다', domain: 'personal', created: -380, horizon: 30, p: [0.75, 0.85], outcome: 'yes', rationale: '출퇴근 독서 시간이 하루 40분 있다', counter: '시험 기간과 겹치면 독서 시간이 줄어든다' },
    { s: '여행 당일 제주행 항공편이 결항되지 않는다', domain: 'climate', created: -350, horizon: 40, p: [0.9], outcome: 'yes' },
    { s: '동네 단골 카페 아메리카노 가격이 연내 오른다', domain: 'economy', created: -400, horizon: 200, p: [0.75, 0.8], outcome: 'yes', rationale: '원두 가격 상승 뉴스, 주변 카페들 인상' },
    { s: '기숙사 1지망 호실에 배정된다', domain: 'personal', created: -320, horizon: 25, p: [0.25, 0.2], outcome: 'no', rationale: '1지망 경쟁률이 작년 3:1' },
    { s: '토익 850점 이상을 받는다', domain: 'personal', created: -300, horizon: 60, p: [0.65, 0.75], outcome: 'yes' },
    { s: '팀 프로젝트 데모를 마감 하루 전까지 완성한다', domain: 'science_tech', created: -150, horizon: 35, p: [0.6, 0.7], outcome: 'yes' },
    // resolved: confident and wrong
    { s: '처음 지원한 동아리 면접에 합격한다', domain: 'society', created: -390, horizon: 20, p: [0.85], outcome: 'no', rationale: '선배 추천을 받았다' },
    { s: '석 달 연속 생활비를 월 80만원 이하로 유지한다', domain: 'economy', created: -360, horizon: 95, p: [0.75, 0.7], outcome: 'no' },
    { s: '하프마라톤을 2시간 안에 완주한다', domain: 'personal', created: -250, horizon: 90, p: [0.8, 0.85], outcome: 'no', rationale: '연습 기록 1시간 54분', counter: '대회 코스는 연습 코스와 다르다' },
    { s: '쓰던 노트북을 중고로 40만원 이상에 판다', domain: 'economy', created: -210, horizon: 30, p: [0.7], outcome: 'no' },
    // resolved: uncertain calls
    { s: '신작 스마트폰이 출시 첫 주에 품절된다', domain: 'science_tech', created: -340, horizon: 30, p: [0.55], outcome: 'yes' },
    { s: '수강신청에서 원하는 교양 3과목을 모두 잡는다', domain: 'personal', created: -270, horizon: 10, p: [0.4], outcome: 'yes' },
    { s: '여름 동안 주 3회 수영을 유지한다', domain: 'personal', created: -240, horizon: 70, p: [0.6, 0.5], outcome: 'no' },
    { s: '겨울 자취방 전기요금이 한 달 7만원을 넘는다', domain: 'real_estate', created: -230, horizon: 70, p: [0.45], outcome: 'yes' },
    { s: '학기 공모전에서 입상한다', domain: 'personal', created: -300, horizon: 120, p: [0.3, 0.25], outcome: 'no' },
    { s: '동기 모임 6명이 모두 참석한다', domain: 'society', created: -160, horizon: 14, p: [0.35], outcome: 'no' },
    { s: '2학기 성적 장학금 심사에 통과한다', domain: 'personal', created: -330, horizon: 200, p: [0.6, 0.7], outcome: 'yes' },
    // research only: a paper (mock) portfolio, never investment advice
    { s: '모의투자 ETF 포트폴리오가 6개월 뒤 플러스 수익률이다 (연구용)', domain: 'stocks', created: -380, horizon: 185, p: [0.6, 0.55], outcome: 'yes' },
    // not wrong, not right: kept apart from scoring
    { s: '학교 앞 신규 버스 노선이 연내 개통된다', domain: 'society', created: -420, horizon: 300, p: [0.6], outcome: 'annulled' },
    { s: '연말 공연 티켓 예매에 성공한다', domain: 'personal', created: -100, horizon: 40, p: [0.5], cancel: '공연이 취소되어 예측을 철회' },
    // open: long-game bets
    { s: '졸업 전까지 정보처리기사 자격증을 딴다', domain: 'personal', created: -150, horizon: 540, p: [0.6, 0.7], rationale: '필기 기출 3회분 평균 72점', counter: '실기는 합격률이 낮고 졸업 학기에 시간이 부족하다' },
    { s: '2년 안에 부모님 집에서 독립한다', domain: 'real_estate', created: -90, horizon: 700, p: [0.45] },
    { s: '내년 여름까지 1,000만원을 모은다', domain: 'economy', created: -200, horizon: 400, p: [0.5, 0.4], rationale: '현재 420만원, 매달 45만원 저축 중', counter: '방학 아르바이트를 못 하면 목표에 못 미친다' },
    { s: '사이드 프로젝트 앱을 6개월 안에 출시한다', domain: 'science_tech', created: -60, horizon: 180, p: [0.4, 0.35] },
    { s: '다음 달 독서 모임 발제를 맡게 된다', domain: 'society', created: -8, horizon: 25, p: [0.35] },
    { s: '영어 단어 하루 30개 습관을 100일 이어간다', domain: 'personal', created: -40, horizon: 100, p: [0.5, 0.6] },
    { s: '이번 겨울 첫눈이 12월 셋째 주 안에 내린다', domain: 'climate', created: -12, horizon: 18, p: [0.55], rationale: '최근 5년 중 3년은 셋째 주 안에 첫눈', counter: '올겨울은 평년보다 따뜻하다는 장기 예보' },
    { s: '이번 학기 평점이 4.0 이상이다', domain: 'personal', created: -30, horizon: 70, p: [0.55, 0.65, 0.6], criteria: '학기 성적 발표일에 포털에 표시된 학기 평점 (4.5 만점) 기준', rationale: '중간고사 평균 4.2. 출석과 과제 점수도 만점', counter: '기말 비중이 40%이고 팀 과제 2개가 남아 있다' },
    // open but past its deadline: shows up under "판정할 차례"
    { s: '한 달 동안 운동을 12회 이상 기록한다', domain: 'personal', created: -32, horizon: 30, p: [0.7] },
  ];
  const ids = new Map<string, string>();
  for (const x of specs) {
    at(day(x.created));
    let f;
    [db, f] = A.createForecast(db, {
      statement: `[예시] ${x.s}`,
      domain: x.domain,
      resolveBy: day(x.created + x.horizon),
      resolutionCriteria: x.criteria ?? '가상 판정 기준 (데모용)',
      resolutionSource: '데모 데이터 (실제 출처 없음)',
      rationale: x.rationale ?? '',
      counterArguments: x.counter ?? '',
      probability: x.p[0]!,
    }, ctx);
    ids.set(x.s, f.id);
    const end = Math.min(x.created + x.horizon, 0);
    x.p.slice(1).forEach((p, k) => {
      at(day(x.created + Math.round(((end - x.created) * (k + 1)) / x.p.length)), 4);
      db = A.reviseForecast(db, f.id, { probability: p, reason: '데모: 새 정보 반영' }, ctx);
    });
    if (x.cancel) {
      at(day(x.created + 10), 6);
      db = A.cancelForecast(db, f.id, x.cancel, ctx);
    } else if (x.outcome) {
      at(day(x.created + x.horizon), 5 + Math.floor(rnd() * 4));
      db = A.resolveForecast(db, f.id, { outcome: x.outcome, note: x.outcome === 'annulled' ? '노선 계획이 철회되어 판정 불가 (가상)' : '데모 판정 (가상 결과)' }, ctx);
    }
  }
  // one painful miss already looked back on, so the "되짚기" progress is visible
  at(day(-155));
  [db] = A.addReview(db, {
    targetType: 'forecast',
    targetId: ids.get('하프마라톤을 2시간 안에 완주한다')!,
    structured: {
      summary: '연습 기록만 보고 대회 당일 조건을 빼먹었다.',
      missingVariables: ['대회 당일 기온 (연습 때보다 9도 높음)', '코스 후반 오르막'],
      wrongAssumptions: ['평지 연습 페이스가 그대로 유지될 것'],
      hindsightBias: ['결과를 알고 나니 더워서 당연히 못 했다고 느껴짐. 당시 예보는 확인하지 않았다'],
      lessons: ['체력 관련 예측은 당일 환경 변수를 따로 적는다'],
      counterfactualNotes: [],
      questionsForUser: [],
    },
  }, ctx);

  // restore "now" so the import / switch event carries the real time
  clock = Date.parse(real.now());
  return db;
}
