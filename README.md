# Decision — 개인 판단력 연구소

과거의 의사결정, 현재의 의사결정, 미래 예측을 기록하고 **실제 결과와 비교**해 장기적으로 판단력을 개선하기 위한 개인용 웹앱입니다. 일기장이나 주식 예측 서비스가 아니라, 내 사고방식과 예측 능력을 정량적·정성적으로 검증하는 도구입니다.

- **Retrospective**: 과거 결정을 복기합니다. 실제 결과(관찰)와 가상 결과(선택하지 않은 대안)를 분리하고, 만족도 추이와 교훈을 기록합니다.
- **Decisions**: 대안과 평가 기준, 가중 비교표를 만들고 **결정 전 예상치**를 적어 잠급니다. 이후 실제 결과를 체크인해 예상과 비교합니다.
- **Forecasts**: 확률 예측을 등록하고, 사유를 남기며 확률을 수정하고, 객관적 기준으로 판정합니다. 최초 예측과 모든 수정 이력은 해시 체인으로 보존됩니다.
- **Performance**: Brier score, 적중률, 보정 곡선, 과신 지수, 분야별·예측 기간별 성적, 의사결정 예상 오차를 보여 줍니다.
- **LLM 복기 (API 없이)**: 복기 패키지를 원하는 LLM에 붙여넣고, 받은 답변을 다시 붙여넣습니다. 이 내용은 "LLM 작성"으로 구분해 저장됩니다.

> 금융 관련 예측은 판단력 연구·검증 목적의 기록입니다. 투자 조언이나 수익 보장이 아니며, 자동 매매 기능은 없습니다.

## 실행

요구 사항: Node 22 이상, pnpm 10

```bash
pnpm install
```

```bash
pnpm dev          # http://localhost:5173/decision/
```

| 명령 | 설명 |
|---|---|
| `pnpm test` | Vitest 단위·컴포넌트 테스트 (도메인 로직, 채점, 무결성, 가져오기, 폼) |
| `pnpm e2e` | Playwright e2e 테스트. 빌드 후 미리보기 서버를 띄워 데스크톱과 모바일 뷰포트로 실행 |
| `pnpm typecheck` / `pnpm lint` | 타입 검사, ESLint |
| `pnpm build` / `pnpm preview` | 프로덕션 빌드(`dist/`)와 미리보기 |
| `pnpm schema` | `public/decision.schema.json`(데이터 JSON Schema) 재생성 |

## 배포 (GitHub Pages)

`main`에 푸시하면 `.github/workflows/deploy.yml`이 테스트, 빌드, 배포를 차례로 실행합니다.
처음 한 번은 저장소 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 바꿔야 합니다.
배포 주소는 `https://<owner>.github.io/decision/`입니다. 다른 경로에 배포하려면 빌드할 때 `BASE_PATH=/경로/`를 지정하세요.

설치형 웹앱(PWA)이라 휴대폰에서 "홈 화면에 추가"하면 앱처럼 쓸 수 있고, 오프라인에서도 동작합니다.

## 데이터는 어디에 저장되나

- 모든 기록은 **이 브라우저의 IndexedDB**에만 저장됩니다. 서버로 전송되지 않으며, 저장소가 공개되어 있어도 공개되는 것은 코드뿐입니다.
- 브라우저 데이터를 지우면 기록도 사라집니다. **Settings → 내보내기 → JSON**으로 정기적으로 백업하세요. 마지막 백업 후 14일이 지나면 Overview에 경고가 표시됩니다.
- 기기 간 이동: 한 기기에서 JSON을 내보내고 다른 기기의 **Settings → 가져오기 → 병합**으로 넣습니다. 확률 수정 이력과 체크인은 합쳐지고, 잠긴 기록을 바꾸려는 변경은 거부됩니다.
- 내보내기 형식: JSON(전체 백업), CSV(zip, Excel 호환 BOM 포함), Markdown 보고서, `.ics` 캘린더(회고 예정일·판정 기한 알림), JSON Schema.

### 가상 데이터와 실제 데이터의 구분

**Settings → 워크스페이스 → 가상 데이터(데모)**로 전환하면 데모 데이터가 들어 있는 별도 워크스페이스가 열립니다.
- 데모 데이터는 IndexedDB의 다른 키에 저장되며, 화면 상단에 항상 "가상 데이터 모드" 배너가 표시됩니다.
- 모든 데모 레코드에는 `isSample: true` 표시가 붙고, 제목은 `[예시]`로 시작합니다. 데모에서 내보낸 파일에는 `workspace: "demo"`가 기록됩니다.
- 가상 데이터는 실제 워크스페이스로 가져올 수 없습니다. 앱이 차단합니다.
- 첫 실행은 빈 실제 워크스페이스로 시작합니다.

## LLM으로 복기하기

API 키 없이, 어떤 LLM으로도 쓸 수 있는 수동 방식입니다.

1. 회고·결정·예측 상세 화면의 **LLM 복기 → ① 복기 패키지 복사**를 누릅니다. 지침, 기록 JSON, 응답 JSON Schema가 함께 복사됩니다.
2. GPT, Claude, Gemini 등 원하는 LLM에 붙여넣습니다.
3. 답변을 **② LLM 응답 붙여넣기**에 넣고 모델명을 적습니다. JSON 블록이 있으면 구조화된 리뷰(결과론적 편향, 누락 변수, 잘못된 가정, 교훈 등)로 저장되고, 없으면 자유 서술 리뷰로 저장됩니다. 리뷰에 나온 교훈은 "교훈으로 채택" 버튼으로 회고에 옮길 수 있으며, 옮겨도 LLM 작성자 표시는 유지됩니다.

전체 데이터를 LLM에 맡기려면 **Settings → LLM용 전체 데이터 패키지**를 복사해 붙여넣고, LLM이 돌려준 JSON을 **가져오기 → 출처: LLM이 수정한 JSON**으로 넣으세요. 리뷰, 교훈, 가상 결과의 *추가*만 반영되고 나머지 변경은 모두 거부됩니다.

## 기술 스택

Vite, React 19, TypeScript(strict), Tailwind CSS 4, Zod 4(스키마, 검증, JSON Schema), idb-keyval(IndexedDB), fflate(zip), vite-plugin-pwa를 씁니다. 테스트는 Vitest, Testing Library, Playwright로 합니다.
자세한 설계는 [SPEC.md](./SPEC.md), 개발 단계는 [ROADMAP.md](./ROADMAP.md)를 보세요.

## 디렉터리

```
src/domain/   순수 도메인 로직(스키마, 예측·결정·회고, 무결성, 채점, 가져오기/내보내기, LLM 패키지)과 테스트
src/store/    IndexedDB 저장소, 워크스페이스, 설정
src/pages/    화면 (Overview, Retrospective, Decisions, Forecasts, Performance, Settings)
src/ui/       공용 컴포넌트, 차트(SVG), LLM 리뷰 패널
src/i18n/     한국어/영어 문자열
src/demo/     가상 데이터 생성기 (demo 워크스페이스 전용)
e2e/          Playwright 테스트
```
