import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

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

test('forecast lifecycle: create → revise → resolve → scored, survives reload', async ({ page }) => {
  await fresh(page);
  await page.goto('./#/forecasts/new');
  await page.getByLabel(/예측 명제/).fill('E2E: 이번 달 안에 책 2권을 읽는다');
  await page.getByRole('spinbutton').fill('80');
  await page.getByLabel(/객관적 판정 기준/).fill('독서 기록 앱 완독 2권 이상');
  await page.getByRole('button', { name: '예측 저장' }).click();
  await expect(page.getByRole('heading', { name: 'E2E: 이번 달 안에 책 2권을 읽는다' })).toBeVisible();

  const revise = page.locator('form', { has: page.getByRole('button', { name: '수정 기록' }) });
  await revise.getByRole('spinbutton').fill('60');
  await revise.getByLabel(/수정 사유/).fill('시험 기간');
  await revise.getByRole('button', { name: '수정 기록' }).click();
  await expect(page.getByRole('cell', { name: '시험 기간' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('cell', { name: '시험 기간' })).toBeVisible();

  await page.getByLabel('결과', { exact: true }).selectOption('no');
  await page.getByLabel(/판정 메모/).fill('1권만 읽음');
  await page.getByRole('button', { name: '판정 기록' }).click();
  await expect(page.getByText('미발생 (No)').first()).toBeVisible();

  await page.goto('./#/performance');
  // final p = 0.6, outcome no → (0.6)^2 = 0.36
  await expect(page.getByText('0.360').first()).toBeVisible();
});

test('decision: draft → add expectation → commit → check-in compares expected vs actual', async ({ page }) => {
  await fresh(page);
  await page.goto('./#/decisions/new');
  await page.getByLabel(/결정 제목/).fill('E2E 통학 방법');
  await page.getByLabel('대안 1').fill('버스');
  await page.getByLabel('대안 2').fill('자전거');
  await page.getByRole('button', { name: '초안 저장' }).click();
  await expect(page.getByRole('heading', { name: 'E2E 통학 방법' })).toBeVisible();

  await page.getByRole('button', { name: '+ 예상 지표 추가' }).click();
  await page.getByLabel('지표 1').fill('편도 통학시간');
  await page.getByLabel('예상 1').fill('40');
  await page.getByLabel('단위').fill('분');
  await page.getByLabel(/선택할 대안/).selectOption({ label: '버스' });
  await page.getByRole('button', { name: '결정 확정' }).click();
  await expect(page.getByText('결정됨 · 추적 중')).toBeVisible();

  await page.getByLabel(/편도 통학시간/).fill('50');
  await page.getByRole('button', { name: '체크인 저장' }).click();
  await expect(page.getByRole('cell', { name: '+10' })).toBeVisible();
  await expect(page.getByRole('cell', { name: '25%' })).toBeVisible();
});

test('JSON export → reset → import restores data; demo data cannot enter real workspace', async ({ page }) => {
  await fresh(page);
  await page.goto('./#/retro/new');
  await page.getByLabel(/결정 제목/).fill('E2E 과거 결정');
  await page.getByLabel('대안 1').fill('A');
  await page.getByLabel('대안 2').fill('B');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'E2E 과거 결정' })).toBeVisible();

  await page.goto('./#/settings');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON (전체 백업)' }).click()]);
  const json = readFileSync((await dl.path())!, 'utf8');
  expect(JSON.parse(json).retrospectives).toHaveLength(1);

  await page.getByLabel(/모든 기록을 삭제하려면/).fill('삭제');
  await page.getByRole('button', { name: '이 워크스페이스 초기화' }).click();
  await page.goto('./#/retro');
  await expect(page.getByText('아직 기록이 없습니다.')).toBeVisible();

  await page.goto('./#/settings');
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
  await page.getByLabel('또는 JSON 붙여넣기').fill(demoJson);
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
