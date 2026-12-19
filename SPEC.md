# Decision — 설계 명세 (SPEC)

버전: MVP (schemaVersion 1)

## 1. 목적과 원칙

개인의 과거 결정, 현재 결정, 미래 예측을 기록하고 실제 결과와 비교해 판단력을 검증한다.

설계 원칙:
1. **사후 수정 금지**: 결과를 알고 난 뒤 최초 예측을 고칠 수 없다. 변경은 추가만 할 수 있고(append-only), 모든 이력을 보존한다.
2. **관찰과 추측의 분리**: 실제 결과와 가상 결과(선택하지 않은 대안)를 데이터 모델과 화면 양쪽에서 구분한다.
3. **작성자 구분**: 모든 리뷰, 교훈, 가상 결과에 `author: {kind: 'user'|'llm', model?}`을 붙인다.
4. **제공업체 독립**: LLM API를 호출하지 않는다. 텍스트 패키지와 JSON 스키마로 어떤 LLM과도 함께 쓸 수 있다.
5. **데이터 소유**: 서버 없이 브라우저에 저장하고, JSON/CSV/Markdown/ICS로 언제든 내보낼 수 있다.
6. **장식 금지**: 화면의 모든 요소는 실제로 동작한다. 아직 구현하지 않은 기능(Forecast Lab 등)은 메뉴에 넣지 않는다.

## 2. 아키텍처

```
GitHub Pages (정적 호스팅, PWA)
└─ React SPA (HashRouter)
   ├─ pages/ui ──────────► store (useSyncExternalStore)
   │                         ├─ apply(fn): fn = 도메인 액션 (DecisionDB → DecisionDB)
   │                         ├─ verifyDB() → 무결성 경고 맵
   │                         └─ IndexedDB: documents/db:real, documents/db:demo
   └─ domain/ (순수 함수, React 비의존, 테스트 대상)
```

- 데이터는 **하나의 JSON 문서**(`DecisionDB`)다. 워크스페이스마다 IndexedDB 키 하나에 통째로 저장한다. 개인 데이터는 수천 건 수준이므로 이 단순한 방식으로 충분하다.
- 도메인 함수는 `Ctx { now(), id() }`를 주입받으므로 테스트에서 결정적으로 동작한다.
- 해시는 동기 SHA-256(자체 구현, FIPS 벡터로 테스트)으로 계산한다. 리듀서가 동기 순수 함수로 유지된다.
- **첫 로딩 경량화**: 라우트, 시트, 내보내기 코드(CSV·ICS·zip·JSON Schema), 데모 데이터, zod 스키마는 필요할 때 받는다. 런타임 상수(`USER`, `FORECAST_DOMAINS`, `SCHEMA_VERSION`, `emptyDB`)는 `domain/constants.ts`에 있고 도메인·UI는 스키마를 `import type`으로만 쓴다. `store.read()`는 IndexedDB 읽기와 병렬로 `import('../domain/schema')`를 받아 검증한다. react·react-dom·react-router는 `vendor` 청크로 분리해 배포 사이 캐시를 유지한다. `scripts/check-size.mjs`가 첫 방문 JS(gzip) 예산을 CI에서 확인한다.
- Life Hub 연동(`src/lifehub/`)은 `store` 위에 붙는다. 도메인 계층은 바꾸지 않고, 기존 액션(`createForecast`·`reviseForecast`)에 출처 정보(`RecordOrigin`: 결정적 id, 말한 시각, 감사 로그 표기)만 넘길 수 있게 했다. 진입 번들에는 `lifehub/bus.ts`(상태와 배지)만 들어가고 나머지는 연결한 브라우저에서만 지연 로드한다.
  - 제안: Claude 커넥터가 만든 `forecast`·`forecast_revision` 후보를 `GET /decision/v1/candidates?status=open`으로 받아 `proposals.ts`가 다시 검증한다. 소유자가 앱에서 [기록]하거나, Claude 카드에서 승인한 것은 조건이 맞으면 자동 기록한다(설정에서 끔). 저장한 레코드의 id는 `lh_<base64url(제안 key)>`(새 예측의 첫 revision은 `<id>.r0`)이고, 영수증은 이 id로 기록에서 다시 만든다.
  - 수정 제안의 revision 시각은 제안이 만들어진 시각(사용자가 말한 때)이다. 그 시각이 마지막 revision보다 이르거나, 판정 기한 뒤이거나, 예측이 판정·취소됐으면 기록하지 않고 사유를 보여 준다(거절만 가능).
  - 기기 간 동기화(Life Hub P6, `PUT /decision/v1/sync`)와 Life Board 타일(P7, `PUT /decision/v1/board`)은 §6.1과 README를 보라.

## 3. 데이터 모델

정본은 `src/domain/schema.ts`의 Zod 스키마다. JSON Schema는 `public/decision.schema.json`이다(`pnpm schema`로 생성).

### 3.1 문서

```ts
DecisionDB {
  app: 'decision', schemaVersion: 1, workspace: 'real' | 'demo',
  createdAt, updatedAt,
  retrospectives[], decisions[], forecasts[], reviews[], events[]
}
```

모든 레코드의 공통 필드: `id, createdAt, updatedAt, author, tags[], isSample?`

### 3.2 Forecast (미래 예측)

| 필드 | 설명 | 변경 |
|---|---|---|
| statement | 예측 명제 | 🔒 |
| resolveBy | 판정 기한 (YYYY-MM-DD) | 🔒 |
| resolutionCriteria | 객관적 판정 기준 | 🔒 |
| resolutionSource | 판정 데이터 출처 | 🔒 |
| rationale / counterArguments | 예측 근거 / 반대 근거 | 🔒 |
| createdAt | 최초 작성 시각 | 🔒 |
| forecasterId | 예측자 (`'me'`; Forecast Lab 대비) | 🔒 |
| lockHash | 위 잠긴 필드의 해시 | – |
| revisions[] | `{id, at, probability, reason, author, prevHash, hash}`. 첫 항목이 최초 예측 | 추가만 |
| clarifications[] | 명제를 고치는 대신 덧붙이는 보충 설명 | 추가만 |
| resolution | `{outcome: yes/no/annulled/ambiguous, resolvedAt, evidence[{url,note}], note, author, hash}` | 1회 |
| cancelled | `{at, reason, hash}` | 1회 |
| domain, tags | 분류 정보 | 수정 가능 |
| imageUrl | Overview 카드 커버 이미지 URL(http/https만, 빈 값이면 분야별 자동 커버). 잠금 대상이 아니라 lockHash에 영향이 없고 판정 뒤에도 바꿀 수 있다. 상세 화면에는 렌더링하지 않는다 | 수정 가능 |

규칙:
- 확률은 0–1이다(UI에서는 0–100%). 모든 수정에는 **사유가 필수**다.
- 판정이나 취소 뒤에는 확률을 수정할 수 없다. 판정 기한(현지 날짜 기준)이 지난 뒤에도 수정할 수 없다.
- yes/no 판정에는 검증 자료 URL이나 판정 메모 중 하나가 필요하다.
- `annulled`(판정 불가), `ambiguous`(모호), 취소는 **오답이 아니며 채점에서 제외**하고 따로 집계한다.
- 예측은 삭제할 수 없다. 잘못 만든 예측은 사유를 남기고 취소한다.

### 3.3 Decision (현재 의사결정)

- `status`: `draft` → `decided` → `closed`
- `criteria[] {id, name, weight 0–10}`, `options[] {id, label, pros, cons, cost, risk, expectedEffect, scores{criterionId: 1–5}}`
- `predictions[] {id, metric, kind: number|scale(1–10)|text, expected, unit}`: 결정 전에 적는 예상 결과
- `decide()`를 하면 `chosenOptionId, decisionReason, decidedAt`이 정해지고 `lockHash = H(criteria, options, choice, reason, decidedAt, predictions)`가 저장된다. 이후 대안, 점수, 예상은 **수정할 수 없다**.
- `checkIns[] {id, date, actuals{predictionId: value}, satisfaction, note}`: 결정 후 실제 값
- `reviewIntervalDays`, `nextReviewAt`: 회고 주기. 체크인할 때마다 `nextReviewAt = 마지막 체크인 + 주기`로 갱신한다.
- 가중 평균: `Σ(score × weight) / Σ(weight)`. 점수를 매긴 기준만 계산에 넣고, 빠진 기준 수는 따로 표시한다.
- 초안만 삭제할 수 있다.

### 3.4 Retrospective (과거 의사결정)

- `options[] {id, label, description, chosen}`: 선택한 대안은 정확히 하나여야 한다.
- `reasoning, values, expectedOutcome`: 당시의 판단
- `actualOutcome`: **선택한 대안에서 관찰된 결과만** 적는다.
- `counterfactuals[] {optionId, speculation, confidence, hypothetical: true}`: **선택하지 않은 대안에만** 기록할 수 있다. 가상 결과가 연결된 대안은 선택 상태로 바꿀 수 없다.
- `satisfaction[]`: 시점별 만족도 이력 (1–10)
- `lessons[] {text, author}`
- 회고는 원래 사후에 쓰는 기록이므로 서술 필드는 수정할 수 있다. 모든 변경은 감사 로그에 남는다.

### 3.5 Review

`{targetType, targetId, author, kind: free|structured, body, structured?}`. 저장한 뒤에는 수정할 수 없다.
`structured`: `summary, hindsightBias[], missingVariables[], wrongAssumptions[], lessons[], counterfactualNotes[], questionsForUser[]`

**사후검토(post-mortem)**는 판정된 예측에 사용자가 쓰는 structured 리뷰다(작성자 user). 스키마는 같다: 무엇을 간과했나 → `missingVariables`(틀린 경우), 틀렸던/맞았던 가정 → `wrongAssumptions`, 당시에도 알 수 있었던 신호인가 → `hindsightBias`, 교훈 → `lessons`. 예측에 user가 쓴 structured 리뷰가 하나라도 있으면 "되짚음"으로 본다(`insights.hasPostmortem`).

### 3.6 AuditEvent

`{id, at, type, entityType, entityId, summary, author}`. 앱을 통한 모든 변경을 추가만 하는 방식으로 기록한다(예: `forecast.revised`, `decision.checkin`, `import.merge`).

### 3.7 AI 시세 (프로토타입)

확률을 처음부터 만드는 대신, AI가 낸 확률(시세)을 보고 사거나 파는 방식으로 예측한다. 코드는 `src/domain/market.ts`, `src/domain/marketPackage.ts`다.

- `Forecast.aiQuotes[] {id, at, probability, model, note}`: AI가 낸 시세다. 추가만 할 수 있고, 판정·취소·기한 뒤에는 받지 않는다. 해시 체인과 `lockHash` 밖에 있으며, 감사 로그 작성자는 해당 모델(`author.kind = 'llm'`)이다. 가져오기 병합은 양쪽 시세를 id로 합친다.
- **시세 받기 (API 없이)**: 진행 중인 예측 전체를 담은 요청서를 LLM에 붙여넣고, 받은 JSON(`{model, quotes: [{id, probability, note}]}`)을 다시 붙여넣는다. 요청서에는 사용자의 확률·근거·수정 이력을 넣지 않는다(AI 시세가 사용자의 메아리가 되지 않게). AI가 판단할 정보가 없으면 `probability: null`로 건너뛴다.
- **거래 = 확률 수정**: 거래는 일반 revision으로 저장된다(사유 자동 작성, 메모 선택). 그래서 사후 수정 금지·기한·판정 규칙과 Brier·보정 통계가 그대로 적용된다. `Yes 사기`는 현재 시세에서 확률을 올리고 `No 사기`는 내린다(조금 5%p, 많이 15%p, 1–99% 범위). `동의`는 최신 AI 시세로 맞춘다.
- **채점 (LMSR, 시장 점수 규칙)**: 시세 테이프는 사용자 revision과 AI 시세를 시간순으로 합친 것이다(같은 시각이면 AI가 먼저). 첫 AI 시세 이후의 사용자 revision마다, 직전 테이프 가격 p에서 q로 움직인 대가로 `100 × ln(q/p)`(Yes) 또는 `100 × ln((1−q)/(1−p))`(No)를 받는다. 이는 로그 점수 차이이므로 적정 점수 규칙이다. 동의만 하면 0점이다. Insights의 "AI와의 승부"는 판정된 Yes/No 시장의 점수 합과, 같은 시장에서 내 마지막 확률과 AI 마지막 시세의 Brier를 비교한다.
- 첫 AI 시세 전에 만든 예측의 최초 확률은 거래가 아니므로 점수에 넣지 않는다.

## 4. 무결성 (불변성의 구현과 한계)

정적 웹앱이므로 사용자가 원본 JSON을 직접 편집하는 것까지는 막을 수 없다. 그래서 두 겹으로 다룬다.

1. **앱 안에서 차단**: 도메인 함수가 규칙 위반을 `DomainError`로 거부한다.
2. **변조 탐지**:
   - `lockHash = SHA256(canonicalJSON(잠긴 필드))`
   - `revision[i].hash = SHA256(revision 내용 + prevHash)`, `revision[0].prevHash = lockHash`
   - `resolution.hash`와 `cancelled.hash`는 마지막 revision 해시에 이어 붙는다.
   - 결정의 `lockHash`는 결정을 확정할 때의 스냅샷이다.

   앱을 불러올 때와 가져올 때마다 검증한다. 실패한 레코드에는 "무결성 경고"를 표시한다. 가져오기에서는 해당 레코드를 거부한다.

해시는 비밀키가 없는 체크섬이다. 우발적이거나 무심한 사후 수정은 드러내지만, 해시까지 다시 계산하는 의도적 위조는 막지 못한다. 2단계에서 외부 타임스탬프(예: GitHub 커밋 이력)를 도입해 보강할 수 있다.

## 5. 채점

정의는 `src/domain/scoring.ts`에 있다.

- 대상은 `outcome ∈ {yes, no}`인 예측이다. o = 1(yes) 또는 0(no).
- 확률 p는 두 기준 중 하나를 고른다.
  - `initial`: 최초 확률
  - `final`: 판정 시각과 `asOf` 이전, 그리고 기한 이전에 마지막으로 기록한 확률
- **Brier** = mean((p − o)²). 0이 완벽하고, 0.25는 항상 50%라고 답한 수준이다.
- **적중률**: p > 0.5이면 yes, p < 0.5이면 no를 예측한 것으로 본다. **p = 0.5는 제외**한다.
- **보정 곡선**: [0,.1), …, [.9,1.0]의 10개 구간마다 평균 p, 관측 빈도, n을 계산한다(p = 1.0은 마지막 구간에 넣는다).
- **과신 지수** = mean(max(p, 1−p)) − 적중률. 양수면 과신, 음수면 과소신이다.
- **예측 기간**: 작성일부터 기한까지의 일수로 <30일, 30–180일, 180–365일, >365일로 나눈다.
- **의사결정 예상 정확도**: 숫자형은 |실제 − 예상| / |예상|의 평균, 척도형은 (실제 − 예상)의 평균이다. 예상마다 가장 최근 체크인 값을 쓴다.
- 채점된 예측이 20건 미만이면 "우연의 영향이 크다"는 경고를 띄운다.
- 서로 다른 예측자를 비교하는 함수는 `forecasterId`와 `asOf`를 받는다. 같은 명제를 같은 시점에서 비교하기 위해서다(Forecast Lab 대비).

### 5.1 Insights (`src/domain/insights.ts`)

평가표가 아니라 판단 과정을 돌아보게 하는 화면이다. 정의는 다음과 같다.

- **동전 대비 판단력(skill)** = 1 − Brier / 0.25. 0이면 항상 50%라고 답한 것과 같고, 양수면 그보다 낫다. "동전 던지기보다 32% 나은 판단"처럼 문장으로 보여 준다. 추세선은 판정 순서대로 누적한 skill이다. 채점된 예측이 20건 미만이면 "아직 우연의 영향이 큰 단계"와 진행 막대(n/20)를 함께 보여 준다.
- **확신(confidence)** = max(p, 1 − p). 손실 = (p − o)².
- **명장면**: 확신 ≥ 0.6이고 맞힌 예측, 손실이 작은 순.
- **뼈아픈 오답**: 확신 ≥ 0.6이고 틀린 예측(p = 0.5 제외), 손실이 큰 순. 사후검토가 없으면 "무엇을 간과했나?" 버튼을 보여 주고, 위에 "오답 n개 중 m개를 되짚었어요" 진행률을 둔다.
- **믿음 → 결과 블록**(명장면·오답 카드 공통): 믿음 `p`(최종/최초 전환을 따름)와 결과(o = 1이면 100%, 0이면 0%)를 큰 숫자로 나란히 쓰고 사이에 ↗/↘ 화살표를 둔다. 화살표와 결과 숫자만 명장면은 good(초록), 오답은 bad(빨강). 오른쪽에 작게 반대쪽 확률("처음 80%"/"마지막 85%")과 수정 횟수 또는 "수정 없음". `role="img"`와 "믿음 85%, 결과 0%, 85%p 빗나감" 형식의 aria-label.
- **장기전 보드**: 진행 중인 예측을 판정까지 남은 일수가 많은 순으로. 진행률 = 경과 일수 / (작성일 → 기한 일수). "가장 오래 버틴 예측"은 진행 중인 것 중 작성일이 가장 오래된 것. "판정된 장기 예측"은 기간 ≥ 180일인 판정 예측 중 방향을 맞힌 수.
- **확률 감각**: 보정 구간을 5개(20%p 폭)로 묶고 n ≥ 3인 구간만 "70% 안팎이라고 한 일은 실제로 52% 일어났어요"처럼 차이가 큰 순으로 쓴다. 분야별은 n ≥ 3인 분야의 skill.
- **결정할 때의 예상 습관**: 숫자형은 (실제 − 예상) / |예상|, 척도형은 실제 − 예상(점). 차이가 반올림해서 0이면 "예상과 같음".
- 판정 불가·모호·취소는 오답이 아니며 각주로만 센다. Brier, 보정 곡선(표 포함), 분야별·기간별 표는 "자세한 통계" 시트에 있다.

## 6. 가져오기와 병합

`parseDB` → Zod 검증 → `planImport`(diff 미리보기) → 적용

- `demo` 파일이나 `isSample` 레코드는 실제 워크스페이스로 가져올 수 없다.
- **교체(replace)**: 백업 복원용이다. LLM 출처로는 사용할 수 없다.
- **병합(merge, 출처 = 파일)**:
  - Forecast: 잠긴 필드가 다르면 거부한다. revisions는 **한쪽이 다른 쪽의 접두어일 때만** 긴 쪽을 택하고, 갈라졌으면 거부한다(`revision_conflict`). 판정은 한쪽에만 있으면 채택하고 서로 다르면 거부한다. domain과 tags는 `updatedAt`이 최신인 쪽을 쓰고, clarifications는 id 기준 합집합이다. 병합 결과도 해시 검증을 통과해야 한다.
  - Decision: 양쪽이 초안이면 최신 것을 쓴다. 한쪽만 확정됐으면 확정본을 쓴다. 양쪽 다 확정됐으면 lockHash가 같아야 하고, 체크인은 합집합, 종료 상태는 진행된 쪽을 따른다.
  - Retrospective: 서술 필드는 최신 쪽을 쓰고, 교훈, 가상 결과, 만족도는 id 기준 합집합이다. 합집합이므로 다른 기기에서 지운 교훈이 다시 나타날 수 있다.
  - Review: id 기준으로 추가만 한다. 같은 id에 내용이 다르면 거부한다.
- **병합(출처 = LLM)**: 리뷰, 회고의 교훈, 가상 결과(선택하지 않은 대안 대상)의 **추가만** 허용한다. 추가된 항목의 author는 `{kind:'llm', model, importedAt}`으로 덮어쓴다. 그 밖의 추가, 수정, 삭제는 모두 `llm_not_allowed`로 거부하고 미리보기에 보여 준다.

### 6.1 기기 간 동기화 (Life Hub P6)

- 문서: `{ app: 'decision', version: 1, exportedAt, db, tombstones: [] }`. `db`는 실제 워크스페이스의 `DecisionDB` 전체다. 데모는 보내지 않는다.
- 한 번의 패스: meta 확인 → 서버 버전이 바뀌었으면 받아서 Zod 검증 → 병합 → `If-Match: "<버전>"`(처음이면 `If-None-Match: *`)으로 PUT → 412면 다시 병합, 최대 3회. 받은 문서가 검증을 통과하지 못하면 동기화를 멈추고 이 기기의 기록은 건드리지 않는다.
- 병합은 파일 병합(`planImport`, merge)을 그대로 쓴다. 거부된 항목은 이 기기 쪽을 유지하고 Settings에 "동기화 충돌"로 보여 준다. 병합 자체의 `import.merge` 이벤트와 시각은 버리고, 비교는 배열 순서와 문서 시각을 무시하는 `contentKey`로 한다. 그래야 두 기기가 같은 내용을 서로 끝없이 다시 쓰지 않는다.
- 삭제: 별도 tombstone 없이 감사 로그로 전한다. `decision.deleted`·`retrospective.deleted`·`retro.lesson_removed` 이벤트는 id 합집합으로 합쳐지므로, 병합 뒤 그 이벤트가 가리키는 레코드를 양쪽에서 지운다. 그래서 동기화에서는 지운 교훈이 다시 나타나지 않는다.
- 크기: Hub 한도는 1 MiB, 앱은 900 KiB에서 멈춘다(80%에서 경고). 감사 로그가 가장 빨리 커진다.
- 시점: 앱을 열 때, 탭이 다시 보일 때, 기록을 바꾼 지 5초 뒤, 「지금 동기화」. 실패하면 10초부터 두 배씩 최대 10분 간격으로 다시 시도한다.

## 7. LLM 워크플로

| 단계 | 함수 | 내용 |
|---|---|---|
| 패키지 | `buildReviewPackage(db, type, id, lang)` | 지침(결과론적 편향, 누락 변수, 잘못된 가정, 교훈, 관찰과 가상의 구분, 사실이나 확률을 지어내지 않기), 응답 JSON Schema, 기록 JSON(해시 제외)과 앱 계산값(`_derived`, 사용자 작성 아님으로 명시), 이전 리뷰 |
| 응답 해석 | `parseLlmResponse(text)` | 마지막 ```json 블록 또는 순수 JSON 객체를 찾는다. 스키마에 맞으면 structured, JSON이 없으면 free, 형식 오류면 invalid(자유 서술로 저장할 수 있음) |
| 전체 패키지 | `buildDatabasePackage(db)` | 전체 JSON과 허용 변경 규칙. 돌려받은 JSON은 출처 = LLM으로 가져온다 |

LLM들의 답이 서로 독립적이라고 가정하지 않는다. 비교 분석은 2단계 Forecast Lab에서 다룬다.

## 8. 화면

| 화면 | 주요 요소 |
|---|---|
| 상단 바 | 데스크톱: 로고, 메뉴 5개, 기록 검색(`domain/search.ts`, 모든 단어 포함·제목 일치 우선, ↑↓ Enter Esc, `/` 단축키), + 메뉴, 설정 기어 / 분야 칩(기록이 있는 분야만, `?d=` 쿼리, Overview·Forecasts). 모바일: 하단 탭바, 검색은 돋보기 버튼 |
| Overview | 피처드 캐러셀(곧 판정·최근 수정·판정할 차례, 최대 3개, ‹ i / n ›, 오른쪽 % 축·점선 그리드 차트, 자동 넘김 없음) / 판정할 차례 / 진행 중인 예측 4열 카드(분야 아이콘 또는 커버 썸네일, 큰 %, Yes/No 막대, 최초 대비 ▲▼, D-day, 수정 n회) / 진행 중인 결정(초안: 대안별 색 밑줄 + 가중 점수 알약, 추적: 예상→실제와 차이 %) / 최근 결과 / 첫 실행 안내 |
| Retrospective | 연도별 목록 / 상세: **실제 결과(실선)와 가상 결과(점선) 2단 카드**, 만족도, 교훈. 편집·가상 결과·만족도·교훈·리뷰·LLM 복기는 시트. 하단 배경 지식: 당시 배경·이유·가치관·예상 결과 |
| Decisions | 상태 필터 목록 / 초안: 대안별 가중 점수(색 밑줄 + 알약) + [결정 확정], 대안·기준과 점수·예상 결과·기본 정보는 각각 시트에서 **저장 즉시 반영** / 추적: 선택한 대안, 지표별 예상→실제, [체크인] 시트, 잠긴 비교표·체크인 기록·리뷰는 시트, ⋯ 메뉴에서 추적 종료. 하단 배경 지식: 질문·배경, 대안별 "〈대안〉을(를) 하면" 카드(장점/단점/비용/위험/기대효과, 비어 있는 항목과 대안은 숨김, 선택한 대안은 강조) |
| Forecasts | 상태 필터 + 분야 칩, 카드 그리드 / 새 예측(필수 항목만 먼저, 커버 이미지 URL 등은 접어 둠) / 상세: 큰 현재 확률, **확률 변화 차트(계단형, 기한선)**, [확률 수정]·[결과 판정] 시트, 수정 이력(해시 포함)·보충 설명·리뷰 행(시트), ⋯ 메뉴(보충 설명, 커버 이미지, LLM 복기, 취소), 판정 뒤 사후검토. 하단 배경 지식: 판정 규칙(기준·출처·기한, 🔒), 타임라인(작성 → 수정 → 판정/취소 → 남은 기한), 근거/반대 근거, 같은 분야의 다른 예측 3개 |
| Insights | §5.1. `/performance`는 `/insights`로 넘어간다 |
| Settings | 메뉴 표기(한국어/English/병기), 본문 언어, 테마, 워크스페이스, 내보내기 5종, 가져오기(미리보기 → 적용), LLM 전체 패키지, 영구 저장 요청, 감사 로그, 초기화(확인 단어 입력) |

디자인은 Apple 기본 앱을 따른다(시스템 색, inset grouped 리스트, 세그먼트 컨트롤, 반투명 상단 바와 탭바, Large Title). 아이콘은 배경 없이 분야 색(`--d-<domain>`, 라이트는 어둡게·다크는 밝게)의 두꺼운 선(2.4)으로 그린다. 배경 지식의 라벨(장점, 단점 등)은 색을 입히지 않은 회색이다. 입력은 모두 네이티브 `<dialog>` 시트에서 한다(포커스 가둠, Esc·배경 클릭으로 닫기, 닫으면 여는 버튼으로 포커스 복귀). 빠른 등록은 상단 바의 + 메뉴 하나로 통일했다(모바일도 같음). 저장 결과는 토스트로 알린다.
차트는 의존성 없는 SVG로 그린다. 계열이 하나라 범례는 없다. 마커는 r ≥ 4에 표면색 링을 두르고, hover/focus 툴팁을 제공하며, 같은 값을 표로도 볼 수 있다. 라이트·다크 팔레트를 각각 지정했다.

## 9. i18n

`src/i18n/messages.ts`의 `key → [한국어, English]` 사전을 쓴다. 메뉴 표기 모드(`ko`/`en`/`both`)는 본문 언어와 따로 설정하므로 두 표기를 직접 비교해 볼 수 있다. 기본값은 메뉴 English, 본문 한국어다.

## 10. 테스트

| 영역 | 파일 |
|---|---|
| SHA-256 벡터 | `domain/sha256.test.ts` |
| 예측 수명주기와 잠금 | `domain/forecast.test.ts` |
| 변조 탐지 | `domain/integrity.test.ts` |
| 채점(Brier, 적중률, 보정, 과신, 그룹, 제외 규칙, asOf) | `domain/scoring.test.ts` |
| 결정 비교표, 잠금, 체크인 | `domain/decision.test.ts` |
| 회고(실제/가상 분리) | `domain/retrospective.test.ts` |
| 가져오기와 병합(LLM 규칙 포함) | `domain/importMerge.test.ts` |
| LLM 패키지와 응답 해석 | `domain/llmPackage.test.ts` |
| CSV/Markdown/ICS | `domain/export.test.ts` |
| 감사 로그, 데모 표시, 데모 밀도(예측 50개 이상·결정 6·회고 7, 모든 분야, `[예시]` 없음, 판정 메모·수정 사유 채움) | `domain/actions.test.ts`, `demo/sample.test.ts` |
| Insights(skill, 명장면/오답, 장기전, 보정 문장, 결정 습관) | `domain/insights.test.ts`, 믿음 → 결과 블록 색·문구는 `pages/forms.test.tsx` |
| 기록 검색 | `domain/search.test.ts` |
| 두 탭 충돌 방지, 지연 로드한 스키마로 검증, 데모 생성 | `store/store.test.ts` |
| 화면(검증, 시트로 수정·판정, 상단 + 메뉴, 분야 칩, 검색, 배경 지식, 커버 노출 위치, 사후검토) | `pages/forms.test.tsx` |
| E2E(데스크톱/모바일, 시트 흐름, 두 탭, 상단 내비·칩·캐러셀·검색·배경 지식) | `e2e/*.spec.ts` |
