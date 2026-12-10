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
- 2단계 동기화(Cloudflare/GitHub)와 Life Hub 연동은 `store` 아래에 어댑터를 추가하는 방식으로 붙인다. 도메인 계층은 바꾸지 않는다.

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

### 3.6 AuditEvent

`{id, at, type, entityType, entityId, summary, author}`. 앱을 통한 모든 변경을 추가만 하는 방식으로 기록한다(예: `forecast.revised`, `decision.checkin`, `import.merge`).

## 4. 무결성 (불변성의 구현과 한계)

정적 웹앱이므로 사용자가 원본 JSON을 직접 편집하는 것까지는 막을 수 없다. 그래서 두 겹으로 다룬다.

1. **앱 안에서 차단**: 도메인 함수가 규칙 위반을 `DomainError`로 거부한다.
2. **변조 탐지**:
   - `lockHash = SHA256(canonicalJSON(잠긴 필드))`
   - `revision[i].hash = SHA256(revision 내용 + prevHash)`, `revision[0].prevHash = lockHash`
   - `resolution.hash`와 `cancelled.hash`는 마지막 revision 해시에 이어 붙는다.
   - 결정의 `lockHash`는 결정을 확정할 때의 스냅샷이다.

   앱을 불러올 때와 가져올 때마다 검증한다. 실패한 레코드에는 "무결성 경고"를 표시하고 Performance 화면에 건수를 보여 준다. 가져오기에서는 해당 레코드를 거부한다.

해시는 비밀키가 없는 체크섬이다. 우발적이거나 무심한 사후 수정은 드러내지만, 해시까지 다시 계산하는 의도적 위조는 막지 못한다. 2단계에서 외부 타임스탬프(예: GitHub 커밋 이력)를 도입해 보강할 수 있다.

## 5. 채점 (Performance)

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
| Overview | 진행 중, 판정 대기, 도래한 회고, Brier 카드 / 할 일(기한 지난 예측, 회고 예정 결정) / 다가오는 예측 / 최근 활동 타임라인 / 백업 경고 / 첫 실행 안내 |
| Retrospective | 타임라인 목록 / 상세: 당시 판단, **실제 결과(실선)와 가상 결과(점선) 2단 구분**, 만족도 추이, 교훈, 리뷰와 LLM 복기 |
| Decisions | 상태 필터 카드 목록 / 초안 편집: 대안(장단점, 비용, 위험, 기대효과), 기준과 가중치, **대안 비교표(가중 평균)**, 예상 지표, 회고 주기, 결정 확정 / 추적: 예상 vs 실제 표, 잠긴 비교표, 체크인 폼과 이력, 만족도 추이, 종료 |
| Forecasts | 분야·상태 필터 표 / 새 예측(필수 항목만 먼저, 선택 항목은 접어 둠) / 상세: **확률 변화 차트(계단형, 기한선)**, 수정 이력 표(해시), 잠긴 원문, 확률 수정, 판정, 보충 설명, 취소, 리뷰 |
| Performance | 최초/최종 확률 전환, Brier, 적중률, 과신 지수, 채점 대상과 제외 건수, **보정 곡선(표 보기 포함)**, 분야별·기간별 표, 의사결정 예상 정확도, 표본 수·무결성 경고 |
| Settings | 메뉴 표기(한국어/English/병기), 본문 언어, 테마, 워크스페이스, 내보내기 5종, 가져오기(미리보기 → 적용), LLM 전체 패키지, 영구 저장 요청, 감사 로그, 초기화(확인 단어 입력) |

모바일에서는 하단 탭바와 플로팅 "+ 빠른 등록" 버튼을 쓰고, 데스크톱에서는 사이드바에 빠른 등록 메뉴를 둔다.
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
| 감사 로그, 데모 표시 | `domain/actions.test.ts`, `demo/sample.test.ts` |
| 폼(검증, 생성, 수정, 판정, 성적) | `pages/forms.test.tsx` |
| E2E(데스크톱/모바일) | `e2e/*.spec.ts` |
