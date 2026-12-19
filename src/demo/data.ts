/**
 * VIRTUAL SAMPLE SCENARIO — one invented student's year and a half of records.
 * Loaded only into the separate 'demo' workspace (banner on every screen, isSample on every record,
 * real workspaces refuse to import it). People, outcomes and numbers are made up; nothing here
 * describes a real organisation's actual events. Day offsets are relative to "today", so the demo
 * always shows open, overdue and resolved records whenever it is opened.
 */
import type { StructuredReview } from '../domain/schema';

type Outcome = 'yes' | 'no' | 'annulled' | 'ambiguous';
type Review = Partial<StructuredReview> & { summary: string; llm?: boolean };

export interface ForecastSpec {
  s: string;
  domain: string;
  tags?: string[];
  /** day offset of creation (negative = past) */
  created: number;
  /** days from creation to the deadline */
  horizon: number;
  p: number;
  why?: string;
  criteria: string;
  source: string;
  rationale?: string;
  counter?: string;
  /** [days after creation, new probability, reason] */
  revs?: [number, number, string][];
  /** [days after creation, text] */
  clarify?: [number, string][];
  /** AI market prices: [days after creation, probability, note] (revisions after one read as trades) */
  ai?: [number, number, string][];
  outcome?: Outcome;
  note?: string;
  cancel?: string;
  review?: Review;
}

export const FORECASTS: ForecastSpec[] = [
  // ───────────── resolved: confident and right
  {
    s: '이번 달 책 4권을 완독한다', domain: 'personal', tags: ['독서', '습관'], created: -380, horizon: 30, p: 0.75,
    why: '지난달 3권, 이번 달은 출퇴근 독서 시간을 늘렸다',
    criteria: '독서 기록 앱에서 이번 달 "완독" 표시된 책이 4권 이상이면 Yes', source: '독서 기록 앱 월간 통계',
    rationale: '버스 통학 중 하루 40분 독서 시간이 확보돼 있다', counter: '월말에 시험 기간이 겹치면 독서 시간이 줄어든다',
    revs: [[14, 0.85, '2주 만에 3권 완독']], outcome: 'yes', note: '독서 앱 기록: 4권 완독 (마지막 권 29일째)',
  },
  {
    s: '여행 당일 제주행 항공편이 결항되지 않는다', domain: 'other', tags: ['여행'], created: -350, horizon: 40, p: 0.9,
    why: '봄철이라 결항이 드물다',
    criteria: '예약한 항공편이 결항 처리되지 않으면 Yes (지연은 Yes로 본다)', source: '항공사 앱 예약 내역',
    rationale: '같은 시기 작년 결항 공지가 거의 없었다', counter: '바람이 강한 날이 잦은 시기다',
    clarify: [[20, '출발편만 본다. 돌아오는 편은 따로 기록하지 않는다']], outcome: 'yes', note: '정상 출발 (20분 지연)',
  },
  {
    s: '동네 단골 카페 아메리카노 가격이 연내 오른다', domain: 'economy', tags: ['물가', '동네'], created: -400, horizon: 200, p: 0.75,
    why: '원두 가격이 올랐다는 사장님 말씀',
    criteria: '연말까지 메뉴판의 아메리카노 가격이 지금(4,500원)보다 높아지면 Yes', source: '매장 메뉴판 사진',
    rationale: '주변 카페들이 이미 가격을 올렸다', counter: '단골 손님이 많아 가격을 버틸 수도 있다',
    revs: [[90, 0.8, '옆 카페 두 곳이 500원 인상']], outcome: 'yes', note: '11월부터 4,500원 → 4,800원',
  },
  {
    s: '기숙사 1지망 호실에 배정된다', domain: 'personal', tags: ['기숙사'], created: -320, horizon: 25, p: 0.25,
    why: '1지망 경쟁률이 작년 3:1이었다',
    criteria: '기숙사 포털 배정 결과에서 1지망 호실이면 Yes', source: '기숙사 포털 배정 결과',
    rationale: '성적 우선 배정인데 내 성적은 중간 정도', counter: '올해는 신청자가 줄었다는 소문',
    revs: [[10, 0.2, '신청자 수 공지: 경쟁률 3.4:1']], outcome: 'no', note: '2지망 호실 배정',
  },
  {
    s: '토익 850점 이상을 받는다', domain: 'career', tags: ['영어', '취업'], created: -300, horizon: 60, p: 0.65,
    why: '지난 시험 810점, 두 달 집중하면 가능',
    criteria: '정기 시험 성적표의 총점이 850점 이상이면 Yes', source: '시험 주관사 성적 조회',
    rationale: 'LC는 이미 450점대, RC만 올리면 된다', counter: 'RC 시간 배분이 계속 부족하다',
    revs: [[30, 0.75, '모의고사 3회 평균 865점']], outcome: 'yes', note: '성적 발표: 875점 (LC 460 / RC 415)',
    review: { summary: '모의고사 점수를 근거로 확률을 올린 것이 맞았다.', lessons: ['시험형 예측은 실전과 같은 조건의 모의고사 3회 평균을 기준으로 삼는다'] },
  },
  {
    s: '팀 프로젝트 데모를 마감 하루 전까지 완성한다', domain: 'science_tech', tags: ['수업', '개발'], created: -150, horizon: 35, p: 0.6,
    why: '팀원 4명, 역할 분담은 끝났다',
    criteria: '마감 24시간 전까지 시연 영상과 배포 링크를 제출 게시판에 올리면 Yes', source: '수업 제출 게시판 업로드 시각',
    rationale: '지난 학기 같은 팀으로 기한을 지켰다', counter: '중간고사 기간과 일정이 겹친다',
    revs: [[12, 0.7, '백엔드 API 완성'], [28, 0.8, '통합 테스트 통과']], outcome: 'yes', note: '마감 이틀 전 배포·영상 제출',
  },
  {
    s: '2학기 성적 장학금 심사에 통과한다', domain: 'career', tags: ['장학금'], created: -330, horizon: 200, p: 0.6,
    why: '기준 평점 3.8, 지난 학기 3.9',
    criteria: '학교 장학 공지의 선정자 명단에 포함되면 Yes', source: '학교 장학 공지',
    rationale: '전공 과목 비중이 큰 학기라 유리하다', counter: '같은 과 지원자가 늘었다',
    revs: [[120, 0.7, '1학기 평점 4.05 확정']], outcome: 'yes', note: '장학 공지에서 선정 확인',
  },
  {
    s: '학생회 선거 투표율이 50%를 넘는다', domain: 'politics', tags: ['학교', '선거'], created: -260, horizon: 20, p: 0.3,
    why: '단독 출마라 관심이 낮다',
    criteria: '선거관리위원회가 공지한 최종 투표율이 50%를 넘으면 Yes', source: '선거관리위원회 공지',
    rationale: '지난 두 번의 선거 투표율이 40% 안팎', counter: '올해 처음 모바일 투표를 도입한다',
    outcome: 'no', note: '최종 투표율 41.3%',
    review: { summary: '과거 투표율이라는 기준점을 쓰고, 새 제도의 효과를 과대평가하지 않았다.', lessons: ['새 제도 도입 효과는 첫해에 작게 잡는다'] },
    ai: [[1, 0.45, '최근 3년 투표율이 44–52% 사이']],
    revs: [[2, 0.3, 'AI 45% → No 사기 30% — 이번엔 단독 출마라 관심이 적다']],
  },
  {
    s: '원룸 관리비가 재계약 때 오른다', domain: 'economy', tags: ['자취', '주거'], created: -290, horizon: 60, p: 0.8,
    why: '집주인이 공용 전기요금이 올랐다고 했다',
    criteria: '재계약서의 월 관리비가 지금(5만원)보다 높으면 Yes', source: '재계약서',
    rationale: '같은 건물 옆방은 이미 인상됐다', counter: '오래 산 세입자는 동결해 주기도 한다',
    outcome: 'yes', note: '관리비 5만원 → 6만원',
  },
  {
    s: '이사 갈 때 보증금을 기한 안에 돌려받는다', domain: 'economy', tags: ['자취', '주거'], created: -300, horizon: 15, p: 0.85,
    why: '다음 세입자가 이미 정해졌다',
    criteria: '계약 만료일까지 보증금 전액이 계좌에 들어오면 Yes', source: '은행 입금 내역',
    rationale: '집주인이 그동안 약속을 잘 지켰다', counter: '수리비 정산으로 늦어질 수 있다',
    outcome: 'yes', note: '만료일 오전 전액 입금',
  },
  {
    s: '동네 도서관 리모델링이 예정대로 3월에 끝난다', domain: 'society', tags: ['동네'], created: -270, horizon: 90, p: 0.35,
    why: '공사가 늦게 시작했다',
    criteria: '3월 31일까지 도서관이 다시 문을 열면 Yes', source: '도서관 홈페이지 공지',
    rationale: '착공이 한 달 늦었다', counter: '겨울 공사는 실내 위주라 빨리 끝날 수 있다',
    revs: [[45, 0.25, '현장 안내문: 공정률 50%']], outcome: 'no', note: '5월 재개관으로 연기 공지',
  },
  {
    s: '모의투자 ETF 포트폴리오가 6개월 뒤 플러스 수익률이다 (연구용)', domain: 'stocks', tags: ['모의투자'], created: -380, horizon: 185, p: 0.6,
    why: '분산된 지수형 위주 구성',
    criteria: '모의투자 계좌의 6개월 누적 수익률이 0%보다 크면 Yes', source: '모의투자 앱 수익률 화면 (가상 계좌)',
    rationale: '지수형은 6개월 단위로 플러스인 경우가 많았다', counter: '시작 시점이 고점일 수 있다',
    revs: [[60, 0.55, '모의계좌 −3%'], [150, 0.6, '모의계좌 +2%로 회복']], outcome: 'yes', note: '6개월 누적 +4.1% (가상 계좌)',
  },
  {
    s: '모의투자 포트폴리오 변동성이 비교 지수보다 낮다 (연구용)', domain: 'stocks', tags: ['모의투자'], created: -150, horizon: 90, p: 0.65,
    why: '채권형을 30% 섞었다',
    criteria: '3개월 일간 수익률 표준편차가 비교 지수보다 작으면 Yes', source: '모의투자 앱 리포트 (가상 계좌)',
    outcome: 'yes', note: '포트폴리오 0.8% / 지수 1.1% (가상)',
  },
  {
    s: '올여름 열대야가 열흘을 넘는다', domain: 'other', tags: ['날씨'], created: -190, horizon: 75, p: 0.6,
    why: '작년에도 12일이었다',
    criteria: '동네 날씨 앱 기록에서 밤 최저기온 25도 이상인 날이 10일을 넘으면 Yes', source: '동네 날씨 앱 월별 기록',
    revs: [[30, 0.7, '7월 초에 벌써 4일']], outcome: 'yes', note: '열대야 14일 기록',
  },
  {
    s: '아르바이트 시급이 연초에 오른다', domain: 'economy', tags: ['알바', '돈'], created: -130, horizon: 40, p: 0.7,
    why: '사장님이 "새해에 맞춰 올려 주겠다"고 했다',
    criteria: '1월 급여 명세서의 시급이 12월보다 높으면 Yes', source: '급여 명세서',
    outcome: 'yes', note: '시급 400원 인상',
    ai: [[3, 0.85, '다음 해 최저임금 인상이 이미 확정됨']],
    revs: [[4, 0.85, 'AI 85%에 동의']],
  },
  {
    s: '구 주민참여예산 투표에서 동네 공원 정비 안건이 선정된다', domain: 'politics', tags: ['동네'], created: -220, horizon: 45, p: 0.55,
    why: '설명회에서 반응이 좋았다',
    criteria: '구청 발표 선정 목록에 해당 안건이 있으면 Yes', source: '구청 주민참여예산 결과 공지',
    rationale: '아이 키우는 집이 많은 동네', counter: '도로 정비 안건과 표가 갈린다',
    revs: [[20, 0.65, '설명회 참석자 대부분 찬성']], outcome: 'yes', note: '선정 목록 3위로 확정',
  },

  // ───────────── resolved: confident and wrong
  {
    s: '처음 지원한 동아리 면접에 합격한다', domain: 'society', tags: ['동아리'], created: -390, horizon: 20, p: 0.85,
    why: '선배 추천을 받았다',
    criteria: '동아리 합격 문자를 받으면 Yes', source: '동아리 합격 문자',
    rationale: '추천받은 지원자는 대부분 붙는다고 들었다', counter: '올해 지원자가 두 배라는 말이 있었다',
    outcome: 'no', note: '불합격 문자 (지원자 3배)',
    review: {
      llm: true,
      summary: '추천이라는 단일 신호에 크게 기댔고, 지원자 수 변화라는 기저율 정보를 반영하지 않았다.',
      missingVariables: ['올해 지원자 수', '모집 인원 변화'],
      wrongAssumptions: ['추천이 있으면 합격률이 높다는 가정'],
      lessons: ['경쟁형 예측은 지원자 수 대비 모집 인원부터 확인한다'],
      hindsightBias: ['결과를 알고 나면 경쟁률을 당연히 알았어야 했다고 느끼기 쉽다'],
    },
  },
  {
    s: '석 달 연속 생활비를 월 80만원 이하로 유지한다', domain: 'economy', tags: ['돈', '가계부'], created: -360, horizon: 95, p: 0.75,
    why: '가계부 앱으로 지출을 매일 확인 중',
    criteria: '가계부 앱의 월 지출 합계가 3개월 모두 80만원 이하이면 Yes', source: '가계부 앱 월간 리포트',
    rationale: '고정비가 50만원이고 식비를 줄였다', counter: '경조사나 큰 지출이 갑자기 생길 수 있다',
    revs: [[40, 0.7, '첫 달 78만원 (아슬아슬)']], outcome: 'no', note: '3번째 달 친구 결혼식·병원비로 94만원',
  },
  {
    s: '하프마라톤을 2시간 안에 완주한다', domain: 'sports', tags: ['운동'], created: -250, horizon: 90, p: 0.8,
    why: '연습 페이스로 계산하면 1시간 55분',
    criteria: '대회 공식 기록이 2시간 미만이면 Yes', source: '대회 기록 조회',
    rationale: '연습 기록이 꾸준히 나아지고 있다', counter: '대회 당일 날씨와 코스를 아직 모른다',
    revs: [[60, 0.85, '연습 기록 1시간 54분']], outcome: 'no', note: '공식 기록 2시간 9분 (당일 기온 27도)',
    review: {
      summary: '연습 기록만 보고 대회 당일 조건을 빼먹었다.',
      missingVariables: ['대회 당일 기온 (연습 때보다 9도 높음)', '코스 후반 오르막'],
      wrongAssumptions: ['평지 연습 페이스가 그대로 유지될 것'],
      hindsightBias: ['결과를 알고 나니 더워서 당연히 못 했다고 느껴짐. 당시 예보는 확인하지 않았다'],
      lessons: ['체력 관련 예측은 당일 환경 변수를 따로 적는다'],
    },
  },
  {
    s: '쓰던 태블릿을 중고로 25만원 이상에 판다', domain: 'economy', tags: ['중고거래'], created: -210, horizon: 30, p: 0.7,
    why: '같은 모델 시세가 27만원',
    criteria: '30일 안에 25만원 이상으로 거래를 마치면 Yes', source: '중고거래 앱 거래 완료 내역',
    outcome: 'no', note: '최고 제시가 21만원, 판매 보류',
  },
  {
    s: '정보처리기사 필기에 한 번에 합격한다', domain: 'career', tags: ['자격증', '취업'], created: -190, horizon: 45, p: 0.8,
    why: '기출문제 점수가 안정적이다',
    criteria: '필기 합격자 발표에서 합격이면 Yes', source: '자격시험 합격자 발표',
    rationale: '기출 5회분 평균 78점', counter: '한 과목이라도 40점 미만이면 과락',
    revs: [[30, 0.85, '기출 5회분 평균 78점']], outcome: 'no', note: '평균 61점이었으나 한 과목 35점으로 과락',
    review: {
      summary: '평균 점수만 보고 과목별 과락 기준을 무시했다.',
      missingVariables: ['과목별 최저 점수 (데이터베이스 과목이 매번 45점 안팎)'],
      wrongAssumptions: ['평균이 높으면 합격한다'],
      lessons: ['과락이 있는 시험은 가장 약한 과목 점수로 확률을 잡는다'],
    },
  },
  {
    s: '첫 인턴 공채 코딩테스트를 통과한다', domain: 'career', tags: ['취업', '개발'], created: -170, horizon: 21, p: 0.75,
    why: '알고리즘 문제를 매일 풀었다',
    criteria: '코딩테스트 결과 안내 메일에서 합격이면 Yes', source: '채용 사이트 결과 메일',
    rationale: '연습 사이트 중급 문제 정답률 70%', counter: '실전은 시간 제한이 더 빡빡하다',
    outcome: 'no', note: '4문항 중 2문항 해결, 탈락',
  },
  {
    s: '총학생회가 시험 기간 24시간 열람실 운영을 확정한다', domain: 'politics', tags: ['학교'], created: -110, horizon: 30, p: 0.7,
    why: '공약 사항이었다',
    criteria: '총학생회 공지에 시험 기간 24시간 운영이 확정되면 Yes', source: '총학생회 공지',
    outcome: 'no', note: '안전 문제로 자정까지 운영으로 결정',
    ai: [[2, 0.55, '작년엔 운영했지만 올해 예산 축소 논의가 있다']],
    revs: [[3, 0.7, 'AI 55% → Yes 사기 70% — 학생회 공약이었다']],
  },

  // ───────────── resolved: uncertain calls
  {
    s: '신작 스마트폰이 출시 첫 주에 품절된다', domain: 'science_tech', tags: ['기기'], created: -340, horizon: 30, p: 0.55,
    criteria: '출시 7일 안에 공식 온라인몰 기본 모델이 "품절"로 표시되면 Yes', source: '공식 온라인몰 화면 캡처',
    outcome: 'yes', note: '출시 3일째 기본 모델 품절 표시',
    ai: [[2, 0.7, '전작이 3세대 연속 출시 첫 주에 품절']],
    revs: [[3, 0.75, 'AI 70% → Yes 사기 75% — 사전예약 대기가 길다는 후기가 많다']],
  },
  {
    s: '수강신청에서 원하는 교양 3과목을 모두 잡는다', domain: 'career', tags: ['수강신청'], created: -270, horizon: 10, p: 0.4,
    why: '인기 과목이 둘이다',
    criteria: '수강신청 마감 시점 시간표에 3과목이 모두 있으면 Yes', source: '수강신청 확인서',
    outcome: 'yes', note: '정정 기간에 마지막 과목까지 확보',
  },
  {
    s: '여름 동안 주 3회 수영을 유지한다', domain: 'sports', tags: ['운동', '습관'], created: -240, horizon: 70, p: 0.6,
    criteria: '수영장 출입 기록이 10주 중 8주 이상 주 3회면 Yes', source: '수영장 출입 기록',
    revs: [[35, 0.5, '장마 기간에 두 주 연속 2회']], outcome: 'no', note: '10주 중 6주만 주 3회',
  },
  {
    s: '겨울 자취방 전기요금이 한 달 7만원을 넘는다', domain: 'economy', tags: ['자취', '공과금'], created: -230, horizon: 70, p: 0.45,
    criteria: '1월 전기요금 고지서 금액이 7만원을 넘으면 Yes', source: '전기요금 고지서',
    outcome: 'yes', note: '1월 고지서 7만 8천원',
    ai: [[5, 0.6, '겨울 전기요금 단가 인상 공지']],
    revs: [[6, 0.55, 'AI 60% → No 사기 55% — 전기장판 위주로 쓸 계획']],
  },
  {
    s: '학기 공모전에서 입상한다', domain: 'career', tags: ['공모전'], created: -300, horizon: 120, p: 0.3,
    criteria: '공모전 결과 발표에서 장려상 이상이면 Yes', source: '공모전 결과 발표',
    revs: [[60, 0.25, '지원 팀이 예상보다 많음 (48팀)']], outcome: 'no', note: '본선 진출, 입상 못 함',
  },
  {
    s: '동기 모임 6명이 모두 참석한다', domain: 'society', tags: ['친구'], created: -160, horizon: 14, p: 0.35,
    criteria: '모임 당일 6명 전원이 오면 Yes', source: '모임 단체 사진',
    outcome: 'no', note: '5명 참석 (1명 야근)',
  },
  {
    s: '장마가 7월 둘째 주 전에 시작된다', domain: 'other', tags: ['날씨'], created: -200, horizon: 30, p: 0.5,
    criteria: '동네 날씨 앱에 "장마 시작" 알림이 7월 둘째 주 전에 오면 Yes', source: '동네 날씨 앱 알림 기록',
    revs: [[15, 0.6, '남쪽 지역 장마 시작 소식']], outcome: 'yes', note: '7월 첫째 주 금요일 장마 시작 알림',
  },
  {
    s: '이번 학기 전공 3과목 모두 A 이상을 받는다', domain: 'career', tags: ['성적'], created: -140, horizon: 100, p: 0.35,
    criteria: '성적 발표 화면에서 전공 3과목 모두 A0 이상이면 Yes', source: '학교 포털 성적 조회',
    outcome: 'no', note: '자료구조 B+, 나머지 두 과목 A',
  },
  {
    s: '친구 결혼식이 있는 이번 달 지출이 100만원을 넘는다', domain: 'economy', tags: ['돈'], created: -100, horizon: 30, p: 0.4,
    criteria: '가계부 앱의 이번 달 지출 합계가 100만원을 넘으면 Yes', source: '가계부 앱 월간 리포트',
    outcome: 'yes', note: '103만원 (축의금·교통비 포함)',
  },
  {
    s: '동네에 새로 생긴 무인 라면집이 3개월 안에 문을 닫는다', domain: 'economy', tags: ['동네'], created: -180, horizon: 90, p: 0.5,
    criteria: '3개월 안에 폐업 안내문이 붙거나 간판이 내려가면 Yes', source: '직접 확인 (사진)',
    revs: [[40, 0.4, '저녁마다 손님이 꽤 있다']], outcome: 'no', note: '3개월 뒤에도 영업 중',
  },
  {
    s: '휴대폰 데이터 사용량이 한 달 20GB를 넘는다', domain: 'science_tech', tags: ['통신'], created: -120, horizon: 30, p: 0.3,
    criteria: '통신사 앱의 이번 달 데이터 사용량이 20GB를 넘으면 Yes', source: '통신사 앱 사용량 화면',
    outcome: 'no', note: '14.2GB 사용',
  },
  {
    s: '동네 길고양이 중성화 신청이 이번 달 안에 처리된다', domain: 'other', tags: ['동네'], created: -95, horizon: 30, p: 0.5,
    criteria: '구청 담당자에게서 수술 완료 연락을 받으면 Yes', source: '구청 담당자 문자',
    outcome: 'yes', note: '신청 3주 만에 수술 완료 연락',
  },
  {
    s: '전공 서적 5권을 중고 거래로 모두 판다', domain: 'other', tags: ['중고거래'], created: -250, horizon: 20, p: 0.6,
    criteria: '20일 안에 5권 모두 거래를 마치면 Yes', source: '중고거래 앱 거래 완료 내역',
    outcome: 'no', note: '3권 판매, 2권은 개정판이 나와 안 팔림',
  },
  {
    s: '스터디 모임이 한 학기 동안 흩어지지 않는다', domain: 'society', tags: ['스터디'], created: -280, horizon: 110, p: 0.7,
    criteria: '학기 마지막 주까지 주 1회 모임이 이어지면 Yes', source: '스터디 단체방 출석 기록',
    revs: [[50, 0.55, '6명 중 2명 이탈']], outcome: 'yes', note: '4명이 끝까지 진행',
  },
  {
    s: '모의투자 반도체 섹터 바스켓이 분기 수익률 +5% 이상이다 (연구용)', domain: 'stocks', tags: ['모의투자'], created: -260, horizon: 92, p: 0.4,
    criteria: '모의투자 앱의 해당 바스켓 3개월 수익률이 +5% 이상이면 Yes', source: '모의투자 앱 수익률 화면 (가상 계좌)',
    outcome: 'no', note: '분기 수익률 +1.8% (가상 계좌)',
  },
  {
    s: '겨울방학 동안 하루 1시간 코딩을 40일 이상 한다', domain: 'personal', tags: ['개발', '습관'], created: -330, horizon: 60, p: 0.55,
    criteria: '습관 앱 체크 기록이 60일 중 40일 이상이면 Yes', source: '습관 앱 기록',
    outcome: 'no', note: '31일 체크',
  },
  {
    s: '지도교수 면담에서 대학원 진학을 권유받는다', domain: 'career', tags: ['진로'], created: -200, horizon: 30, p: 0.4,
    criteria: '면담 중 교수님이 대학원 진학을 직접 권하면 Yes', source: '면담 메모',
    outcome: 'ambiguous', note: '"관심 있으면 연구실에 들러 보라"는 말만 들어 판정이 애매함',
  },

  // ───────────── not scored: annulled / cancelled
  {
    s: '학교 앞 신규 버스 노선이 연내 개통된다', domain: 'society', tags: ['교통', '동네'], created: -420, horizon: 300, p: 0.6,
    criteria: '연말까지 학교 앞 정류장에 신규 노선 버스가 운행을 시작하면 Yes', source: '구청 교통 공지',
    outcome: 'annulled', note: '노선 계획 자체가 철회되어 판정 불가',
  },
  {
    s: '연말 공연 티켓 예매에 성공한다', domain: 'culture', tags: ['공연'], created: -100, horizon: 40, p: 0.5,
    criteria: '예매 오픈 당일 원하는 날짜 좌석 2장을 결제하면 Yes', source: '예매 사이트 결제 내역',
    cancel: '공연이 취소되어 예측을 철회',
  },

  // ───────────── open but past the deadline: "판정할 차례"
  {
    s: '한 달 동안 운동을 12회 이상 기록한다', domain: 'health', tags: ['운동', '습관'], created: -32, horizon: 30, p: 0.7,
    why: '헬스장 등록 첫 달',
    criteria: '운동 기록 앱의 30일 기록이 12회 이상이면 Yes', source: '운동 기록 앱',
  },
  {
    s: '중고 거래 정산금이 이번 주 안에 들어온다', domain: 'economy', tags: ['중고거래'], created: -9, horizon: 5, p: 0.8,
    criteria: '안전결제 정산금이 5일 안에 계좌에 들어오면 Yes', source: '은행 입금 내역',
  },

  // ───────────── open
  {
    s: '이번 겨울 첫눈이 12월 셋째 주 안에 내린다', domain: 'other', tags: ['날씨'], created: -12, horizon: 18, p: 0.55,
    why: '최근 5년 중 3년은 셋째 주 안에 첫눈',
    criteria: '동네 날씨 앱 관측 기록에 12월 셋째 주 일요일까지 "눈"이 있으면 Yes', source: '동네 날씨 앱 관측 기록',
    rationale: '최근 5년 중 3년은 셋째 주 안에 첫눈이 왔다', counter: '올겨울은 평년보다 따뜻하다는 장기 예보',
    clarify: [[3, '진눈깨비도 "눈"으로 본다. 쌓이지 않아도 된다']],
    ai: [[10, 0.7, '이번 주 후반 한파와 눈 소식이 있는 중기 예보']],
  },
  {
    s: '다음 달 독서 모임 발제를 맡게 된다', domain: 'society', tags: ['독서'], created: -8, horizon: 25, p: 0.35,
    criteria: '다음 달 모임 공지에 발제자로 내 이름이 있으면 Yes', source: '독서 모임 단체방 공지',
    rationale: '지원자가 없으면 순번제로 정한다', counter: '이번 달 발제자가 다음 달도 하겠다고 했다',
  },
  {
    s: '이번 학기 평점이 4.0 이상이다', domain: 'career', tags: ['성적'], created: -30, horizon: 70, p: 0.55,
    why: '지난 학기 4.05, 이번 학기 전공이 더 어렵다',
    criteria: '학기 성적 발표일에 포털에 표시된 학기 평점 (4.5 만점) 기준', source: '학교 포털 성적 조회',
    rationale: '중간고사 평균 4.2. 출석과 과제 점수도 만점', counter: '기말 비중이 40%이고 팀 과제 2개가 남아 있다',
    revs: [[14, 0.65, '중간고사 성적 발표 — 평균 4.2'], [24, 0.6, '팀 과제 2개 마감이 같은 주로 겹침']],
    clarify: [[16, '계절학기 성적은 포함하지 않는다']],
  },
  {
    s: '영어 단어 하루 30개 습관을 100일 이어간다', domain: 'career', tags: ['영어', '습관'], created: -40, horizon: 100, p: 0.5,
    criteria: '단어 앱 연속 학습일이 100일에 도달하면 Yes', source: '단어 앱 연속 기록',
    revs: [[20, 0.6, '20일 연속 달성']],
  },
  {
    s: '졸업 전까지 정보처리기사 자격증을 딴다', domain: 'career', tags: ['자격증', '취업'], created: -150, horizon: 540, p: 0.6,
    why: '필기는 이번에 붙을 것 같고 실기가 관건',
    criteria: '졸업일 전에 최종 합격 발표를 받으면 Yes', source: '자격시험 합격자 발표',
    rationale: '전공 과목과 범위가 겹친다', counter: '실기 합격률이 낮고 졸업 학기에 시간이 부족하다',
    revs: [[40, 0.5, '필기 첫 시험 과락으로 불합격'], [120, 0.7, '필기 재시험 합격 (82점)']],
  },
  {
    s: '2년 안에 전세로 옮긴다', domain: 'economy', tags: ['주거'], created: -90, horizon: 700, p: 0.45,
    criteria: '2년 안에 전세 계약서에 서명하면 Yes', source: '임대차 계약서',
    rationale: '월세를 계속 내는 것보다 유리하다', counter: '보증금을 모으려면 취업이 먼저다',
  },
  {
    s: '내년 여름까지 1,000만원을 모은다', domain: 'economy', tags: ['돈', '저축'], created: -200, horizon: 400, p: 0.5,
    why: '매달 45만원 저축 중',
    criteria: '내년 6월 30일 예금·적금 잔액 합계가 1,000만원 이상이면 Yes', source: '은행 앱 잔액',
    rationale: '현재 420만원, 매달 45만원 저축', counter: '방학 아르바이트를 못 하면 목표에 못 미친다',
    revs: [[60, 0.45, '노트북 수리비 32만원 지출'], [150, 0.4, '알바 시간이 주 15시간으로 줄어듦']],
    clarify: [[70, '모의투자 계좌는 포함하지 않는다']],
  },
  {
    s: '사이드 프로젝트 앱을 6개월 안에 출시한다', domain: 'science_tech', tags: ['개발'], created: -60, horizon: 180, p: 0.4,
    criteria: '앱 마켓에 공개 출시되면 Yes (비공개 테스트는 No)', source: '앱 마켓 페이지',
    rationale: '기획과 디자인은 끝났다', counter: '혼자 개발하고 학기 중이다',
    revs: [[30, 0.35, '로그인 기능 구현에서 2주 지연']],
  },
  {
    s: '하반기 인턴십 서류에 2곳 이상 붙는다', domain: 'career', tags: ['취업'], created: -20, horizon: 60, p: 0.5,
    criteria: '서류 합격 안내를 2곳 이상에서 받으면 Yes', source: '채용 사이트 결과 메일',
    rationale: '6곳 지원 예정, 작년보다 프로젝트 경험이 늘었다', counter: '코딩테스트 결과가 아직 불안하다',
    revs: [[10, 0.55, '포트폴리오 첨삭을 받음']],
  },
  {
    s: '다음 학생회 선거에 후보가 2팀 이상 나온다', domain: 'politics', tags: ['학교', '선거'], created: -15, horizon: 75, p: 0.45,
    criteria: '선거관리위원회 후보 등록 공고에 2팀 이상이면 Yes', source: '선거관리위원회 공고',
    rationale: '지난 선거 단독 출마에 대한 비판이 많았다', counter: '출마 준비 소문이 한 팀뿐이다',
    ai: [[13, 0.6, '최근 5년 중 3번이 경선이었다']],
  },
  {
    s: '동네 무인 아이스크림 가게 가격이 내년 3월까지 오른다', domain: 'economy', tags: ['물가', '동네'], created: -25, horizon: 110, p: 0.6,
    criteria: '3월 말까지 가장 많이 사는 콘 가격이 지금(1,200원)보다 높으면 Yes', source: '매장 가격표 사진',
    ai: [[20, 0.5, '원재료 가격이 안정세이고 주변 가게 가격도 그대로']],
  },
  {
    s: '모의투자 배당 포트폴리오가 1년 뒤 플러스다 (연구용)', domain: 'stocks', tags: ['모의투자'], created: -70, horizon: 365, p: 0.6,
    criteria: '모의투자 계좌의 1년 누적 수익률(배당 포함)이 0%보다 크면 Yes', source: '모의투자 앱 수익률 화면 (가상 계좌)',
    revs: [[40, 0.65, '모의계좌 +4% (가상)']],
  },
  {
    s: '내년 봄 동네 벚꽃이 3월 안에 핀다', domain: 'other', tags: ['날씨'], created: -5, horizon: 120, p: 0.5,
    criteria: '동네 공원 벚나무가 3월 31일까지 개화하면 Yes (직접 확인)', source: '직접 촬영한 사진',
    ai: [[3, 0.4, '평년 개화일은 4월 초, 최근 5년 중 2번만 3월 개화']],
  },
  {
    s: '쓰는 노트북 배터리가 학기 끝까지 버틴다', domain: 'science_tech', tags: ['기기'], created: -45, horizon: 60, p: 0.4,
    criteria: '학기 마지막 날까지 배터리 교체 없이 2시간 이상 쓰면 Yes', source: '배터리 상태 리포트',
    revs: [[30, 0.3, '배터리 성능 71%로 떨어짐']],
  },
  {
    s: '반려식물 몬스테라가 겨울을 넘긴다', domain: 'other', tags: ['식물'], created: -35, horizon: 120, p: 0.7,
    criteria: '3월 말에 새 잎이 나 있으면 Yes', source: '직접 촬영한 사진',
  },
  {
    s: '다니는 헬스장이 연간 회원권 할인 행사를 한다', domain: 'other', tags: ['운동'], created: -18, horizon: 45, p: 0.55,
    criteria: '45일 안에 헬스장 공지에 연간 회원권 할인이 올라오면 Yes', source: '헬스장 공지 게시판',
    ai: [[10, 0.75, '연초 회원권 할인은 업계 관행']],
    revs: [[12, 0.8, 'AI 75% → Yes 사기 80% — 트레이너가 1월 행사를 언급']],
  },
];

// ─────────────────────────────── decisions

export interface DecisionSpec {
  title: string;
  question: string;
  context: string;
  created: number;
  criteria: { id: string; name: string; weight: number }[];
  options: { id: string; label: string; description?: string; pros: string; cons: string; cost: string; risk: string; expectedEffect: string; scores: Record<string, number> }[];
  predictions: { id: string; metric: string; kind: 'number' | 'scale' | 'text'; expected: number | string; unit?: string }[];
  reviewIntervalDays: number;
  decide?: { day: number; option: string; reason: string };
  checkIns?: { day: number; actuals: Record<string, number | string>; satisfaction?: number; note: string }[];
  close?: { day: number; note: string };
}

export const DECISIONS: DecisionSpec[] = [
  {
    title: '교대 인근에서 버스로 통학',
    question: '이번 학기 통학 방법을 무엇으로 할 것인가?',
    context: '집에서 학교까지 약 18km. 1교시 수업이 주 3회 있고, 저녁에는 학원 아르바이트가 있다.',
    created: -62,
    criteria: [{ id: 'd1-time', name: '통학 시간', weight: 4 }, { id: 'd1-cost', name: '비용', weight: 3 }, { id: 'd1-fatigue', name: '피로도', weight: 3 }],
    options: [
      { id: 'd1-bus', label: '버스 통학', description: '집 앞에서 광역버스 1회 환승', pros: '저렴, 이동 중 독서', cons: '배차 간격 15분', cost: '월 5.5만원', risk: '출퇴근 시간 혼잡', expectedEffect: '생활비를 아껴 저축을 이어 갈 수 있다', scores: { 'd1-time': 3, 'd1-cost': 5, 'd1-fatigue': 3 } },
      { id: 'd1-room', label: '학교 앞 자취', description: '학교 정문 도보 5분 원룸', pros: '시간 절약', cons: '월세 부담', cost: '월 45만원', risk: '1년 계약에 묶임', expectedEffect: '하루 1시간 반을 공부나 휴식에 쓸 수 있다', scores: { 'd1-time': 5, 'd1-cost': 1, 'd1-fatigue': 5 } },
      { id: 'd1-car', label: '자가용', description: '부모님 차를 빌려 쓰기', pros: '자유로움', cons: '학교 주차 자리 부족', cost: '월 25만원 (기름값·주차)', risk: '사고 시 보험료 인상', expectedEffect: '아르바이트 이동이 편해진다', scores: { 'd1-time': 4, 'd1-cost': 2, 'd1-fatigue': 3 } },
    ],
    predictions: [
      { id: 'd1-p-time', metric: '편도 통학시간', kind: 'number', expected: 40, unit: '분' },
      { id: 'd1-p-cost', metric: '월 교통비', kind: 'number', expected: 55000, unit: '원' },
      { id: 'd1-p-fatigue', metric: '피로도', kind: 'scale', expected: 4 },
      { id: 'd1-p-sat', metric: '만족도', kind: 'scale', expected: 7 },
    ],
    reviewIntervalDays: 14,
    decide: { day: -60, option: 'd1-bus', reason: '가중 점수 최고, 비용 차이가 크다' },
    checkIns: [
      { day: -45, actuals: { 'd1-p-time': 52, 'd1-p-fatigue': 6, 'd1-p-sat': 6 }, satisfaction: 6, note: '환승 대기가 길다' },
      { day: -32, actuals: { 'd1-p-time': 47, 'd1-p-cost': 61000, 'd1-p-fatigue': 5, 'd1-p-sat': 7 }, satisfaction: 7, note: '시간표를 조정해 1교시를 줄였다' },
      { day: -18, actuals: { 'd1-p-time': 45, 'd1-p-cost': 59000, 'd1-p-fatigue': 5, 'd1-p-sat': 7 }, satisfaction: 7, note: '버스에서 책 2권 완독' },
    ],
  },
  {
    title: '여름방학: 인턴십 vs 계절학기',
    question: '이번 여름방학 8주를 어떻게 보낼까?',
    context: '3학년 1학기를 마치면 졸업까지 18학점이 남는다. 하반기 공채를 준비하려면 경력 한 줄이 필요하다는 조언을 들었고, 계절학기를 들으면 4학년 2학기에 여유가 생긴다.',
    created: -5,
    criteria: [{ id: 'd2-career', name: '경력', weight: 5 }, { id: 'd2-grad', name: '졸업 일정', weight: 3 }, { id: 'd2-rest', name: '휴식', weight: 2 }],
    options: [
      { id: 'd2-intern', label: '인턴십', description: '지역 IT 회사 8주 인턴 (합격 통보 받음)', pros: '실무 경력과 추천서를 얻는다', cons: '계절학기로 학점을 채울 수 없다', cost: '교통비 월 10만원 (급여 있음)', risk: '업무가 단순 반복일 수도 있다', expectedEffect: '하반기 공채 이력서에 경력 한 줄이 생긴다', scores: { 'd2-career': 5, 'd2-grad': 2, 'd2-rest': 2 } },
      { id: 'd2-summer', label: '계절학기', description: '전공 선택 2과목', pros: '최대 6학점을 미리 채운다', cons: '방학에 쉬는 시간이 거의 없다', cost: '수강료 약 60만원', risk: '짧은 기간에 성적 부담이 크다', expectedEffect: '4학년 2학기 시간표가 여유로워진다', scores: { 'd2-career': 2, 'd2-grad': 5, 'd2-rest': 3 } },
    ],
    predictions: [{ id: 'd2-p-sat', metric: '방학 후 만족도', kind: 'scale', expected: 8 }],
    reviewIntervalDays: 30,
  },
  {
    title: '노트북 교체: 새로 살까, 고쳐 쓸까',
    question: '배터리가 71%까지 떨어진 노트북을 어떻게 할까?',
    context: '2년 전 산 가성비 노트북. 개발 수업에서 빌드가 느리고 배터리가 2시간을 못 버틴다. 저축 목표(1,000만원)와 충돌한다.',
    created: -10,
    criteria: [{ id: 'd3-perf', name: '성능', weight: 4 }, { id: 'd3-cost', name: '비용', weight: 4 }, { id: 'd3-port', name: '휴대성', weight: 2 }],
    options: [
      { id: 'd3-air', label: '가벼운 고성능 노트북', description: '학생 할인 적용', pros: '배터리 10시간 이상, 빌드 속도 2배', cons: '목돈이 든다', cost: '약 150만원', risk: '저축 목표가 4개월 밀린다', expectedEffect: '졸업까지 4년 이상 쓸 수 있다', scores: { 'd3-perf': 5, 'd3-cost': 2, 'd3-port': 5 } },
      { id: 'd3-game', label: '게이밍 노트북', description: '중고 상급 모델', pros: '성능 대비 저렴', cons: '무겁고 배터리가 짧다', cost: '약 90만원', risk: '중고 상태 편차', expectedEffect: '집에서는 데스크톱처럼 쓸 수 있다', scores: { 'd3-perf': 4, 'd3-cost': 3, 'd3-port': 1 } },
      { id: 'd3-fix', label: '배터리 교체 + 램 증설', description: '지금 노트북 수리', pros: '가장 싸다', cons: 'CPU 성능은 그대로', cost: '약 22만원', risk: '1년 안에 또 바꿔야 할 수도', expectedEffect: '이번 학기는 버틸 수 있다', scores: { 'd3-perf': 2, 'd3-cost': 5, 'd3-port': 3 } },
    ],
    predictions: [
      { id: 'd3-p-build', metric: '프로젝트 빌드 시간', kind: 'number', expected: 40, unit: '초' },
      { id: 'd3-p-sat', metric: '만족도', kind: 'scale', expected: 8 },
    ],
    reviewIntervalDays: 30,
  },
  {
    title: '헬스장 등록: 학교 체육관 vs 동네 PT',
    question: '꾸준히 운동하려면 어디에 등록할까?',
    context: '하프마라톤 실패 뒤 근력 운동이 필요하다고 느꼈다. 혼자서는 작심삼일이 잦다.',
    created: -105,
    criteria: [{ id: 'd4-keep', name: '꾸준함', weight: 5 }, { id: 'd4-cost', name: '비용', weight: 3 }, { id: 'd4-near', name: '거리', weight: 2 }],
    options: [
      { id: 'd4-school', label: '학교 체육관', description: '학기 단위 등록', pros: '저렴하고 수업 사이에 갈 수 있다', cons: '방학에는 운영 시간이 짧다', cost: '학기 6만원', risk: '혼자 하면 빠지기 쉽다', expectedEffect: '주 3회 운동', scores: { 'd4-keep': 3, 'd4-cost': 5, 'd4-near': 4 } },
      { id: 'd4-pt', label: '동네 헬스장 PT 10회', description: '자취방에서 도보 3분', pros: '예약이 있어 빠지기 어렵다', cons: '비싸다', cost: '10회 45만원 + 월 4만원', risk: 'PT가 끝나면 다시 흐지부지', expectedEffect: '자세를 제대로 배운다', scores: { 'd4-keep': 5, 'd4-cost': 1, 'd4-near': 5 } },
      { id: 'd4-home', label: '홈트레이닝', description: '앱 + 덤벨', pros: '시간 제약이 없다', cons: '공간이 좁다', cost: '장비 8만원', risk: '의지에 전적으로 달림', expectedEffect: '비용을 아낀다', scores: { 'd4-keep': 2, 'd4-cost': 5, 'd4-near': 5 } },
    ],
    predictions: [
      { id: 'd4-p-freq', metric: '주당 운동 횟수', kind: 'number', expected: 3, unit: '회' },
      { id: 'd4-p-cost', metric: '월 운동 비용', kind: 'number', expected: 40000, unit: '원' },
      { id: 'd4-p-sat', metric: '만족도', kind: 'scale', expected: 8 },
    ],
    reviewIntervalDays: 21,
    decide: { day: -100, option: 'd4-pt', reason: '꾸준함 가중치가 가장 크고, 지난 실패 원인이 혼자 운동한 것' },
    checkIns: [
      { day: -86, actuals: { 'd4-p-freq': 3, 'd4-p-cost': 49000, 'd4-p-sat': 8 }, satisfaction: 8, note: 'PT 첫 2주, 근육통' },
      { day: -70, actuals: { 'd4-p-freq': 3, 'd4-p-cost': 49000, 'd4-p-sat': 8 }, satisfaction: 8, note: '스쿼트 자세 교정' },
      { day: -50, actuals: { 'd4-p-freq': 2, 'd4-p-cost': 40000, 'd4-p-sat': 6 }, satisfaction: 6, note: 'PT 종료 후 횟수가 줄었다' },
      { day: -30, actuals: { 'd4-p-freq': 2, 'd4-p-cost': 40000, 'd4-p-sat': 6 }, satisfaction: 6, note: '시험 기간' },
      { day: -9, actuals: { 'd4-p-freq': 3, 'd4-p-cost': 40000, 'd4-p-sat': 7 }, satisfaction: 7, note: '친구와 같이 가기 시작' },
    ],
  },
  {
    title: '알바 변경: 카페에서 학원 조교로',
    question: '저녁 카페 알바를 계속할까, 학원 조교로 옮길까?',
    context: '카페는 주 20시간·마감 근무라 다음 날 1교시가 힘들다. 학원 조교는 시급이 조금 높고 시간이 짧지만 채점 업무가 많다고 한다.',
    created: -50,
    criteria: [{ id: 'd5-pay', name: '수입', weight: 4 }, { id: 'd5-time', name: '공부 시간', weight: 4 }, { id: 'd5-fit', name: '적성', weight: 2 }],
    options: [
      { id: 'd5-cafe', label: '카페 계속', pros: '익숙하고 동료가 좋다', cons: '마감 근무로 늦게 잔다', cost: '없음', risk: '학점 하락', expectedEffect: '월 수입 유지', scores: { 'd5-pay': 4, 'd5-time': 2, 'd5-fit': 3 } },
      { id: 'd5-academy', label: '학원 조교', description: '평일 오후 4시간', pros: '저녁 시간이 생긴다', cons: '채점 업무가 지루할 수 있다', cost: '교통비 월 3만원 증가', risk: '시험 기간에 업무가 몰린다', expectedEffect: '공부 시간 주 6시간 확보', scores: { 'd5-pay': 3, 'd5-time': 5, 'd5-fit': 4 } },
    ],
    predictions: [
      { id: 'd5-p-pay', metric: '월 수입', kind: 'number', expected: 900000, unit: '원' },
      { id: 'd5-p-hours', metric: '주당 근무 시간', kind: 'number', expected: 16, unit: '시간' },
      { id: 'd5-p-tired', metric: '피로도', kind: 'scale', expected: 4 },
    ],
    reviewIntervalDays: 14,
    decide: { day: -45, option: 'd5-academy', reason: '공부 시간을 우선. 수입 차이는 월 10만원 정도로 예상' },
    checkIns: [
      { day: -30, actuals: { 'd5-p-pay': 840000, 'd5-p-hours': 15, 'd5-p-tired': 4 }, satisfaction: 7, note: '채점이 생각보다 많지만 저녁이 생겼다' },
      { day: -15, actuals: { 'd5-p-pay': 820000, 'd5-p-hours': 15, 'd5-p-tired': 5 }, satisfaction: 7, note: '시험 기간이라 업무가 몰렸다' },
    ],
  },
  {
    title: '밴드 동아리를 그만둘까',
    question: '3학년 때도 밴드 동아리 활동을 계속할까?',
    context: '주 2회 합주, 학기마다 공연 1회. 3학년이 되면서 전공과 취업 준비 시간이 부족하다.',
    created: -230,
    criteria: [{ id: 'd6-time', name: '시간 여유', weight: 5 }, { id: 'd6-joy', name: '즐거움', weight: 3 }, { id: 'd6-people', name: '인간관계', weight: 2 }],
    options: [
      { id: 'd6-quit', label: '탈퇴', pros: '주 6시간 확보', cons: '공연의 즐거움이 사라진다', cost: '없음', risk: '친구들과 멀어질 수 있다', expectedEffect: '전공 공부와 취업 준비에 집중', scores: { 'd6-time': 5, 'd6-joy': 1, 'd6-people': 2 } },
      { id: 'd6-stay', label: '계속', pros: '스트레스 해소', cons: '시간이 부족하다', cost: '회비 학기 5만원', risk: '학점 하락', expectedEffect: '대학 생활 만족도 유지', scores: { 'd6-time': 1, 'd6-joy': 5, 'd6-people': 5 } },
    ],
    predictions: [
      { id: 'd6-p-study', metric: '주당 추가 공부 시간', kind: 'number', expected: 6, unit: '시간' },
      { id: 'd6-p-sat', metric: '만족도', kind: 'scale', expected: 7 },
    ],
    reviewIntervalDays: 30,
    decide: { day: -225, option: 'd6-quit', reason: '시간 여유 가중치가 가장 크다' },
    checkIns: [
      { day: -200, actuals: { 'd6-p-study': 4, 'd6-p-sat': 6 }, satisfaction: 6, note: '확보한 시간 일부는 그냥 쉬는 데 썼다' },
      { day: -170, actuals: { 'd6-p-study': 5, 'd6-p-sat': 7 }, satisfaction: 7, note: '공연 날은 조금 아쉬웠다' },
    ],
    close: { day: -160, note: '추가 공부 시간은 예상보다 적었지만(주 5시간), 결정 자체에는 만족. 추적 종료.' },
  },
];

// ─────────────────────────────── retrospectives

export interface RetroSpec {
  title: string;
  created: number;
  decidedOn: number;
  context: string;
  options: { label: string; description?: string; chosen: boolean }[];
  reasoning: string;
  values: string;
  expectedOutcome: string;
  actualOutcome: string;
  tags?: string[];
  counterfactual?: { label: string; speculation: string; confidence: 'low' | 'medium' | 'high' };
  satisfaction: [number, number, string][];
  lessons: string[];
}

export const RETROS: RetroSpec[] = [
  {
    title: '대학 선택: 남부 국립대 vs 고향 근처 국립대',
    created: -400,
    decidedOn: -1500,
    context: '두 학교 모두 합격. 학과 커리큘럼, 거리, 비용, 장학금이 고려 대상이었다.',
    options: [
      { label: '남부 국립대', description: '장학금, 원하는 전공 세부 트랙', chosen: true },
      { label: '고향 근처 국립대', description: '집에서 가까움, 생활비 절감', chosen: false },
    ],
    reasoning: '전공 트랙과 장학금이 4년 총비용 차이보다 크다고 판단했다.',
    values: '배우고 싶은 것을 우선, 비용은 감당 가능한 범위면 괜찮다',
    expectedOutcome: '전공 만족도 높음, 생활비 부담은 중간 정도',
    actualOutcome: '전공 만족도는 기대 이상. 다만 주거비와 귀향 교통비가 예상보다 1.5배 정도 들었다.',
    tags: ['진학'],
    counterfactual: { label: '고향 근처 국립대', speculation: '생활비는 줄었겠지만 원하는 세부 트랙이 없어 전공 만족도는 낮았을 가능성', confidence: 'low' },
    satisfaction: [[-400, 6, '1학년'], [-120, 8, '전공 심화 후']],
    lessons: ['비용 비교는 학비만이 아니라 4년 총 생활비·교통비로 계산한다'],
  },
  {
    title: '노트북 구매: 고사양 vs 가성비',
    created: -200,
    decidedOn: -700,
    context: '입학 선물 예산 120만원. 주로 과제 문서 작업을 할 거라고 생각했다.',
    options: [
      { label: '가성비 노트북', description: '70만원대, 가볍다', chosen: true },
      { label: '고사양 노트북', description: '130만원대, 개발용으로 넉넉', chosen: false },
    ],
    reasoning: '주 용도는 문서 작업이라 고사양이 필요 없다고 봤다.',
    values: '돈을 아끼는 게 우선',
    expectedOutcome: '4년 사용',
    actualOutcome: '2년 차에 프로그래밍 수업으로 성능 부족을 느꼈고, 배터리도 빨리 닳았다.',
    tags: ['기기', '돈'],
    counterfactual: { label: '고사양 노트북', speculation: '처음 비용은 컸겠지만 지금 교체 고민은 없었을 것', confidence: 'medium' },
    satisfaction: [[-200, 7, '1년 차'], [-40, 4, '빌드가 느려짐']],
    lessons: ['기기는 지금 용도가 아니라 졸업까지의 용도로 고른다'],
  },
  {
    title: '첫 자취방: 원룸 vs 셰어하우스',
    created: -380,
    decidedOn: -900,
    context: '2학년 때 기숙사에서 나와야 했다. 원룸은 월세가 높고, 셰어하우스는 싸지만 공용 공간을 나눠 쓴다.',
    options: [
      { label: '원룸', description: '월세 45만원, 학교 도보 10분', chosen: true },
      { label: '셰어하우스', description: '월세 30만원, 4인 공용 주방', chosen: false },
    ],
    reasoning: '시험 기간에 혼자 조용히 공부할 공간이 필요했다.',
    values: '사생활과 수면이 중요',
    expectedOutcome: '공부 집중도가 올라감',
    actualOutcome: '집중은 잘 됐지만 1년 동안 월세 차이로 180만원을 더 썼고, 생각보다 외로웠다.',
    tags: ['주거', '돈'],
    counterfactual: { label: '셰어하우스', speculation: '돈은 아꼈겠지만 소음 때문에 시험 기간에 도서관을 더 자주 갔을 것', confidence: 'medium' },
    satisfaction: [[-380, 7, '입주 6개월'], [-150, 6, '재계약 앞두고']],
    lessons: ['주거 선택은 월 차액을 1년 총액으로 바꿔 비교한다', '혼자 사는 것의 비용에는 외로움도 들어간다'],
  },
  {
    title: '복수전공: 통계학 vs 경영학',
    created: -300,
    decidedOn: -400,
    context: '컴퓨터공학 주전공에 복수전공 하나를 더하려 했다. 데이터 쪽 취업을 생각하고 있었다.',
    options: [
      { label: '통계학', description: '데이터 분석과 연결', chosen: true },
      { label: '경영학', description: '선택지가 넓고 친구들이 많이 듦', chosen: false },
    ],
    reasoning: '데이터 직무에서 통계 지식이 직접 쓰인다고 봤다.',
    values: '전문성 쪽을 택한다',
    expectedOutcome: '학점은 조금 떨어지지만 취업 준비에 도움',
    actualOutcome: '수리통계가 예상보다 어려워 한 과목 재수강. 대신 프로젝트에서 통계 지식을 바로 써먹었다.',
    tags: ['진로', '학업'],
    counterfactual: { label: '경영학', speculation: '학점은 더 좋았겠지만 데이터 프로젝트 경험은 적었을 것', confidence: 'low' },
    satisfaction: [[-300, 5, '수리통계 중간고사 후'], [-60, 7, '프로젝트에서 활용']],
    lessons: ['어려운 길을 고를 때는 재수강 같은 비용까지 미리 적어 둔다'],
  },
  {
    title: '교환학생 지원을 포기한 일',
    created: -350,
    decidedOn: -1100,
    context: '1학년 겨울, 2학년 2학기 교환학생 공고가 났다. 어학 점수와 비용이 걸렸다.',
    options: [
      { label: '지원 포기', description: '국내에서 학점과 알바에 집중', chosen: true },
      { label: '지원', description: '어학 점수를 급히 만들어 지원', chosen: false },
    ],
    reasoning: '어학 점수를 두 달 안에 만들기 어렵고, 생활비가 걱정됐다.',
    values: '안정적인 것이 먼저',
    expectedOutcome: '학점 관리가 수월함',
    actualOutcome: '학점은 잘 받았지만, 다녀온 친구들 이야기를 들을 때마다 아쉬움이 남는다.',
    tags: ['진로'],
    counterfactual: { label: '지원', speculation: '어학 점수가 모자라 떨어졌을 가능성도 크다. 붙었다면 생활비로 빚이 생겼을 수도', confidence: 'low' },
    satisfaction: [[-350, 5, '친구 귀국 후'], [-100, 6, '지금은 덜 아쉽다']],
    lessons: ['기회형 선택은 "준비가 안 됐다"보다 "준비하는 데 무엇이 필요한가"를 먼저 적는다'],
  },
  {
    title: '첫 해외여행: 패키지 vs 자유여행',
    created: -420,
    decidedOn: -600,
    context: '친구 둘과 4박 5일. 셋 다 해외여행이 처음이었다.',
    options: [
      { label: '자유여행', description: '항공·숙소 직접 예약', chosen: true },
      { label: '패키지', description: '가이드 동행', chosen: false },
    ],
    reasoning: '일정이 자유롭고 1인당 20만원 정도 싸다고 봤다.',
    values: '경험과 자유',
    expectedOutcome: '비용 절약, 원하는 곳 위주로 다님',
    actualOutcome: '첫날 교통편을 잘못 타서 반나절을 날렸지만 나머지는 만족. 실제 절약은 1인 8만원 정도.',
    tags: ['여행'],
    satisfaction: [[-420, 8, '다녀온 직후']],
    lessons: ['첫 경험은 절약액을 보수적으로 잡고, 첫날 일정은 여유 있게 둔다'],
  },
  {
    title: '휴대폰 요금제를 알뜰폰으로 바꾼 일',
    created: -90,
    decidedOn: -250,
    context: '월 6만 5천원 요금제를 쓰고 있었다. 데이터는 월 15GB 정도 쓴다.',
    options: [
      { label: '알뜰폰 요금제', description: '월 2만 2천원, 데이터 15GB', chosen: true },
      { label: '기존 통신사 유지', description: '결합 할인 가능', chosen: false },
    ],
    reasoning: '데이터 사용량이 일정하고 통화가 적어서 비싼 요금제가 필요 없었다.',
    values: '고정비를 줄인다',
    expectedOutcome: '월 4만원 절약, 불편함 거의 없음',
    actualOutcome: '월 4만 3천원 절약. 고객센터 연결이 느린 것 말고는 불편 없음.',
    tags: ['돈', '통신'],
    counterfactual: { label: '기존 통신사 유지', speculation: '가족 결합 할인을 받아도 월 2만원 이상 더 냈을 것', confidence: 'high' },
    satisfaction: [[-200, 8, '첫 달'], [-90, 9, '반년 사용']],
    lessons: ['고정비는 실제 사용량 3개월치를 보고 줄인다'],
  },
];
