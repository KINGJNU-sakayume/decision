import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * The "saved" toast shows as soon as the change is applied in memory; the IndexedDB write
 * finishes a moment later. Wait for the stored document to hold `text` before reloading,
 * or a slow runner can reload mid-write and lose the change.
 */
async function stored(page: Page, text: string) {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<string>((resolve) => {
            const open = indexedDB.open('decision');
            open.onerror = () => resolve('');
            open.onsuccess = () => {
              const conn = open.result;
              if (!conn.objectStoreNames.contains('documents')) return resolve('');
              const req = conn.transaction('documents').objectStore('documents').get('db:real');
              req.onsuccess = () => { conn.close(); resolve(JSON.stringify(req.result ?? '')); };
              req.onerror = () => { conn.close(); resolve(''); };
            };
          }),
      ),
    )
    .toContain(text);
}

async function fresh(page: Page) {
  await page.goto('./');
  await page.evaluate(() => {
    localStorage.clear();
    // queued until the app's open connection closes on reload, then runs before the app reopens
    indexedDB.deleteDatabase('decision');
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Decision에 오신 것을 환영합니다' })).toBeVisible();
}

test('forecast lifecycle in sheets: create → revise → resolve → insights miss card → post-mortem', async ({ page }) => {
  await fresh(page);
  await page.goto('./#/forecasts/new');
  await page.getByLabel(/예측 명제/).fill('E2E: 이번 달 안에 책 2권을 읽는다');
  await page.getByRole('spinbutton').fill('80');
  await page.getByLabel(/객관적 판정 기준/).fill('독서 기록 앱 완독 2권 이상');
  await page.getByRole('button', { name: '예측 저장' }).click();
  await expect(page.getByRole('heading', { name: 'E2E: 이번 달 안에 책 2권을 읽는다', level: 1 })).toBeVisible();
  // the detail page is a summary; inputs only appear in a sheet
  await expect(page.getByLabel(/수정 사유/)).toHaveCount(0);

  await page.getByRole('button', { name: '확률 수정', exact: true }).click();
  const revise = page.getByRole('dialog');
  await revise.getByRole('spinbutton').fill('60');
  await revise.getByLabel(/수정 사유/).fill('시험 기간');
  await revise.getByRole('button', { name: '수정 기록' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.reload();
  await page.getByRole('button', { name: /수정 이력/ }).click();
  await expect(page.getByRole('dialog').getByText('시험 기간')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: '결과 판정', exact: true }).click();
  const resolve = page.getByRole('dialog');
  await resolve.getByRole('radio', { name: 'No', exact: true }).click();
  await resolve.getByLabel(/판정 메모/).fill('1권만 읽음');
  await resolve.getByRole('button', { name: '판정 기록' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '확률 수정', exact: true })).toHaveCount(0);

  await page.goto('./#/insights');
  // final p = 0.6, outcome no → Brier 0.36 → skill 1 − 0.36/0.25 = −44%
  await expect(page.getByText('동전 던지기보다 44% 아쉬운 판단')).toBeVisible();
  await page.getByRole('button', { name: /무엇을 간과했나\?/ }).click();
  const pm = page.getByRole('dialog');
  await pm.getByLabel('무엇을 간과했나요?').fill('시험 일정');
  await pm.getByRole('button', { name: '저장' }).click();
  await expect(page.getByText('1개 중 1개를 되짚었어요')).toBeVisible();
});

test('cover image shows on the overview card and never on the detail page', async ({ page, baseURL }) => {
  await fresh(page);
  await page.goto('./#/forecasts/new');
  await page.getByLabel(/예측 명제/).fill('E2E 커버 예측');
  await page.getByLabel(/객관적 판정 기준/).fill('기준');
  await page.getByText('선택 항목 더 보기').click();
  const url = new URL('icon-192.png', baseURL).href;
  await page.getByLabel('커버 이미지 URL').fill(url);
  await page.getByRole('button', { name: '예측 저장' }).click();
  await expect(page.getByRole('heading', { name: 'E2E 커버 예측', level: 1 })).toBeVisible();
  await expect(page.locator('img')).toHaveCount(0);
  await expect(page.getByTestId('cover')).toHaveCount(0);

  await page.goto('./#/');
  await expect(page.locator(`img[src="${url}"]`).first()).toBeVisible();
});

test('header + button fans out three ways to add', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: '빠른 등록' }).click();
  const items = page.getByRole('menu').getByRole('menuitem');
  await expect(items).toHaveCount(3);
  await items.nth(1).click();
  await expect(page).toHaveURL(/#\/decisions\/new/);
});

test('decision in sheets: draft → expectation → commit → check-in compares expected vs actual', async ({ page }) => {
  await fresh(page);
  await page.goto('./#/decisions/new');
  await page.getByLabel(/결정 제목/).fill('E2E 통학 방법');
  await page.getByLabel('대안 1').fill('버스');
  await page.getByLabel('대안 2').fill('자전거');
  await page.getByRole('button', { name: '초안 저장' }).click();
  await expect(page.getByRole('heading', { name: 'E2E 통학 방법', level: 1 })).toBeVisible();

  await page.getByRole('button', { name: /결정 전 예상 결과/ }).click();
  const preds = page.getByRole('dialog');
  await preds.getByRole('button', { name: /예상 지표 추가/ }).click();
  await preds.getByLabel('지표 1').fill('편도 통학시간');
  await preds.getByLabel('예상 1').fill('40');
  await preds.getByLabel('단위 1').fill('분');
  await preds.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: /결정 확정/ }).click();
  const decide = page.getByRole('dialog');
  await decide.getByRole('radio', { name: /버스/ }).click();
  await decide.getByRole('button', { name: '확정', exact: true }).click();
  await expect(page.getByText('결정됨 · 추적 중').first()).toBeVisible();

  await page.getByRole('button', { name: /체크인/ }).first().click();
  const ci = page.getByRole('dialog');
  await ci.getByLabel(/편도 통학시간/).fill('50');
  await ci.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('listitem').filter({ hasText: '편도 통학시간' })).toContainText(/▲\s*10\s*\(25%\)/);
});

test('two tabs: a stale tab does not overwrite the other tab', async ({ context, page }) => {
  await fresh(page);
  const other = await context.newPage();
  await other.goto('./#/forecasts');
  await page.goto('./#/forecasts/new');
  await page.getByLabel(/예측 명제/).fill('탭 A 예측');
  await page.getByLabel(/객관적 판정 기준/).fill('기준');
  await page.getByRole('button', { name: '예측 저장' }).click();
  await expect(page.getByRole('heading', { name: '탭 A 예측', level: 1 })).toBeVisible();
  // the other tab picks the change up by itself
  await expect(other.getByRole('link', { name: /탭 A 예측/ })).toBeVisible();
  await other.close();
});

test('JSON export → reset → import restores data; demo data cannot enter real workspace', async ({ page }) => {
  test.setTimeout(60_000); // the demo backup is a few hundred KB
  await fresh(page);
  await page.goto('./#/retro/new');
  await page.getByLabel(/결정 제목/).fill('E2E 과거 결정');
  await page.getByRole('textbox', { name: '대안 1' }).fill('A');
  await page.getByRole('textbox', { name: '대안 2' }).fill('B');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'E2E 과거 결정' })).toBeVisible();

  await page.goto('./#/settings');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON (전체 백업)' }).click()]);
  const json = readFileSync((await dl.path())!, 'utf8');
  expect(JSON.parse(json).retrospectives).toHaveLength(1);

  await page.getByLabel(/모든 기록을 삭제하려면/).fill('삭제');
  await page.getByRole('button', { name: '이 워크스페이스 초기화' }).click();
  await page.goto('./#/retro');
  await expect(page.getByText(/아직 회고가 없습니다/)).toBeVisible();

  await page.goto('./#/settings');
  // localized file picker: the chosen file name is shown next to the button
  await expect(page.getByText('선택한 파일 없음')).toBeVisible();
  await page.getByLabel('JSON 파일 선택').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await expect(page.getByText('backup.json')).toBeVisible();
  await expect(page.getByLabel('또는 JSON 붙여넣기')).toHaveValue(json);
  await page.getByLabel('또는 JSON 붙여넣기').fill(json);
  await page.getByRole('button', { name: '변경 내용 확인' }).click();
  await expect(page.getByTestId('import-plan')).toContainText('E2E 과거 결정');
  await page.getByRole('button', { name: '적용' }).click();
  await page.goto('./#/retro');
  await expect(page.getByRole('link', { name: /E2E 과거 결정/ })).toBeVisible();

  // demo workspace: banner visible, export blocked from real
  await page.goto('./#/settings');
  await page.getByRole('radio', { name: '가상 데이터 (데모)' }).click();
  await expect(page.getByTestId('demo-banner')).toBeVisible();
  const [demoDl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON (전체 백업)' }).click()]);
  const demoJson = readFileSync((await demoDl.path())!, 'utf8');
  await page.getByRole('radio', { name: '실제 데이터' }).click();
  await expect(page.getByTestId('demo-banner')).toHaveCount(0);
  await page.getByLabel('JSON 파일 선택').setInputFiles({ name: 'demo.json', mimeType: 'application/json', buffer: Buffer.from(demoJson) });
  await page.getByRole('button', { name: '변경 내용 확인' }).click();
  await expect(page.getByRole('alert')).toContainText('가상 데이터 파일은 실제 워크스페이스로 가져올 수 없습니다');
});

test('menu labels switch between Korean, English and both', async ({ page }) => {
  await fresh(page);
  await page.goto('./#/settings');
  const nav = page.getByRole('navigation', { name: 'main' });
  await expect(nav.getByText('Forecasts')).toBeVisible();
  await page.getByRole('radio', { name: '한국어' }).first().click();
  await expect(nav.getByText('예측', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: '병기' }).click();
  await expect(nav.getByText('Forecasts')).toBeVisible();
  await expect(nav.getByText('예측', { exact: true })).toBeVisible();
});

test('demo workspace: top nav, domain chips, featured carousel, record search, background section', async ({ page }) => {
  await fresh(page);
  await page.goto('./#/settings');
  await page.getByRole('radio', { name: '가상 데이터 (데모)' }).click();
  await expect(page.getByTestId('demo-banner')).toBeVisible();

  // top nav (no sidebar): menu items + gear for settings
  const nav = page.getByRole('navigation', { name: 'main' });
  await nav.getByRole('link', { name: 'Overview' }).click();
  await expect(page).toHaveURL(/#\/$/);

  // featured carousel pages with ‹ ›
  const carousel = page.locator('[aria-roledescription="carousel"]');
  await expect(carousel.getByText(/^1 \/ \d$/)).toBeVisible();
  await carousel.getByRole('button', { name: '다음' }).click();
  await expect(carousel.getByText(/^2 \/ \d$/)).toBeVisible();
  // ← / → page while focus is inside the carousel
  await page.keyboard.press('ArrowRight');
  await expect(carousel.getByText(/^3 \/ 3$/)).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(carousel.getByText(/^1 \/ 3$/)).toBeVisible();

  // domain chips filter through the URL
  const chips = page.getByRole('group', { name: '분야' });
  await chips.getByRole('button', { name: /기타/ }).click();
  await expect(page).toHaveURL(/d=other/);
  await page.getByRole('navigation', { name: 'main' }).getByRole('link', { name: 'Forecasts' }).click();
  await chips.getByRole('button', { name: /기타/ }).click();
  await expect(page.getByRole('link', { name: /첫눈/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /토익/ })).toHaveCount(0);
  // demo records read like real ones: no per-card "가상" badge, no [예시] prefix; the banner still marks the workspace
  await expect(page.getByTestId('demo-banner')).toBeVisible();
  await expect(page.locator('main').getByText('가상', { exact: true })).toHaveCount(0);
  await expect(page.locator('main').getByText(/\[예시\]/)).toHaveCount(0);

  // record search → decision detail → background section, labels not colour-coded
  const search = page.getByRole('combobox', { name: '기록 검색' });
  await search.fill('여름방학');
  await page.getByRole('option', { name: /여름방학/ }).click();
  await expect(page.getByRole('heading', { name: /여름방학/, level: 1 })).toBeVisible();
  const bg = page.locator('section').filter({ has: page.getByRole('heading', { name: '배경 지식' }) });
  await expect(bg.getByText('이번 여름방학 8주를 어떻게 보낼까?')).toBeVisible();
  await expect(bg.getByRole('heading', { name: '인턴십을 하면' })).toBeVisible();
  await expect(bg.getByRole('heading', { name: '계절학기를 하면' })).toBeVisible();
  await expect(bg.getByText('수강료 약 60만원')).toBeVisible();

  // forecast detail: rules + timeline instead of the old "원문" sheet
  await search.fill('평점');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /평점/, level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: '판정 규칙' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '타임라인' })).toBeVisible();
  await expect(page.getByText('중간고사 성적 발표 — 평균 4.2')).toBeVisible();

  // gear opens settings
  await page.getByRole('link', { name: '설정' }).click();
  await expect(page).toHaveURL(/#\/settings/);
});

test('domain and tags stay editable on forecast, decision and retrospective', async ({ page }) => {
  await fresh(page);
  await page.goto('./#/forecasts/new');
  await page.getByLabel(/예측 명제/).fill('E2E: 분야 수정 확인');
  await page.getByLabel(/객관적 판정 기준/).fill('공식 발표 기준');
  await page.getByRole('button', { name: '예측 저장' }).click();
  await expect(page.getByRole('heading', { name: 'E2E: 분야 수정 확인', level: 1 })).toBeVisible();
  await expect(page.getByText(/^개인 ·/)).toBeVisible();

  // resolve first: classification must still be editable afterwards
  await page.getByRole('button', { name: '결과 판정', exact: true }).click();
  await page.getByRole('dialog').getByRole('radio', { name: 'Yes', exact: true }).click();
  await page.getByRole('dialog').getByLabel(/판정 메모/).fill('확인함');
  await page.getByRole('dialog').getByRole('button', { name: '판정 기록' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: '더 보기' }).click();
  await page.getByRole('menuitem', { name: '분야 · 태그' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('분야').selectOption('economy');
  await sheet.getByLabel(/태그/).fill('금리, 연구');
  await sheet.getByRole('button', { name: /^(저장|완료)$/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(/^경제 ·/)).toBeVisible();
  await expect(page.getByText('#금리')).toBeVisible();
  await expect(page.getByText('저장했습니다')).toBeVisible();
  await stored(page, '연구');
  await page.reload();
  await expect(page.getByText('#연구')).toBeVisible();

  // decision: tags in the basics sheet
  await page.goto('./#/decisions/new');
  await page.getByLabel(/결정 제목/).fill('E2E 의사결정');
  await page.getByRole('button', { name: /초안 저장/ }).click();
  await expect(page.getByRole('heading', { name: 'E2E 의사결정', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: '더 보기' }).click();
  await page.getByRole('menuitem', { name: /제목 · 배경/ }).click();
  await page.getByRole('dialog').getByLabel(/태그/).fill('진로, 돈');
  await page.getByRole('dialog').getByRole('button', { name: /^(저장|완료)$/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('저장했습니다')).toBeVisible();
  await stored(page, '진로');
  await page.reload();
  await page.getByRole('button', { name: '더 보기' }).click();
  await page.getByRole('menuitem', { name: /제목 · 배경/ }).click();
  await expect(page.getByRole('dialog').getByLabel(/태그/)).toHaveValue('진로, 돈');

  // retrospective: tags in the edit sheet
  await page.goto('./#/retro/new');
  await page.getByLabel(/결정 제목/).fill('E2E 회고');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'E2E 회고', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: '더 보기' }).click();
  await page.getByRole('menuitem', { name: '수정', exact: true }).click();
  await page.getByRole('dialog').getByLabel(/태그/).fill('학교, 진학');
  await page.getByRole('dialog').getByRole('button', { name: /^(저장|완료)$/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('저장했습니다')).toBeVisible();
  await stored(page, '진학');
  await page.reload();
  await page.getByRole('button', { name: '더 보기' }).click();
  await page.getByRole('menuitem', { name: '수정', exact: true }).click();
  await expect(page.getByRole('dialog').getByLabel(/태그/)).toHaveValue('학교, 진학');
});

test('AI market: paste AI prices → triage on Overview → trade in a sheet → Insights vs AI', async ({ page }) => {
  await fresh(page);
  await page.goto('./#/forecasts/new');
  await page.getByLabel(/예측 명제/).fill('E2E: 동네 축제가 예정대로 열린다');
  await page.getByRole('spinbutton').fill('50');
  await page.getByLabel(/객관적 판정 기준/).fill('구청 공지 기준');
  await page.getByRole('button', { name: '예측 저장' }).click();
  await expect(page.getByRole('heading', { name: 'E2E: 동네 축제가 예정대로 열린다', level: 1 })).toBeVisible();
  const id = decodeURIComponent(page.url().split('/forecasts/')[1]!);

  // one LLM round trip prices every open forecast
  await page.goto('./#/forecasts');
  await page.getByRole('button', { name: /AI 시세 받기/ }).click();
  const quote = page.getByRole('dialog');
  await quote.getByLabel(/LLM 응답 붙여넣기/).fill('```json\n' + JSON.stringify({ model: 'E2E-LLM', quotes: [{ id, probability: 0.7, note: '작년에도 열렸다' }] }) + '\n```');
  await expect(quote.getByText('시세 1개를 읽었어요')).toBeVisible();
  await quote.getByRole('button', { name: '시세 1개 기록' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Overview asks for an answer; one tap buys a little Yes from the AI price
  await page.goto('./#/');
  const market = page.locator('section[aria-labelledby="ov-market"]');
  await expect(market.getByText('E2E: 동네 축제가 예정대로 열린다')).toBeVisible();
  await expect(market.getByText('70%', { exact: false }).first()).toBeVisible();
  await market.getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page.getByText('70% → 75% 거래했습니다')).toBeVisible();
  await expect(market.getByText('새 시세를 모두 확인했어요.')).toBeVisible();

  // detail: trade a lot of No with a memo; the payoff preview shows both outcomes
  await page.goto(`./#/forecasts/${id}`);
  await expect(page.getByText('AI 시세 70%')).toBeVisible();
  await page.getByRole('button', { name: '거래', exact: true }).click();
  const trade = page.getByRole('dialog');
  await expect(trade.getByRole('button', { name: '거래 기록' })).toBeDisabled();
  await trade.getByRole('radio', { name: /No 사기/ }).click();
  await trade.getByRole('radio', { name: /많이/ }).click();
  await expect(trade.getByText('75% → 60%')).toBeVisible();
  await expect(trade.getByText(/No로 판정되면/)).toContainText('+');
  await trade.getByLabel(/메모/).fill('비 예보');
  await trade.getByRole('button', { name: '거래 기록' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: /수정 이력/ }).click();
  await expect(page.getByRole('dialog').getByText('75% → No 사기 60% — 비 예보')).toBeVisible();
  await page.keyboard.press('Escape');

  // resolve No: trading 70 → 75 → 60 against a 70% AI price scores 100·ln(0.4/0.3) ≈ +29
  await page.getByRole('button', { name: '결과 판정', exact: true }).click();
  await page.getByRole('dialog').getByRole('radio', { name: 'No', exact: true }).click();
  await page.getByRole('dialog').getByLabel(/판정 메모/).fill('우천 취소');
  await page.getByRole('dialog').getByRole('button', { name: '판정 기록' }).click();
  await page.goto('./#/insights');
  await expect(page.locator('section[aria-labelledby="in-market"]').getByText('AI 대비 +29점')).toBeVisible();
});
