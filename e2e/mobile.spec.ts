import { expect, test } from '@playwright/test';

test('mobile: quick-add a forecast from the floating button', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => {
    localStorage.clear();
    indexedDB.deleteDatabase('decision');
  });
  await page.reload();
  await page.getByRole('button', { name: '빠른 등록' }).click();
  await page.getByRole('button', { name: /새 예측/ }).click();
  await page.getByLabel(/예측 명제/).fill('모바일 예측');
  await page.getByLabel(/객관적 판정 기준/).fill('기준');
  await page.getByRole('button', { name: '예측 저장' }).click();
  await expect(page.getByRole('heading', { name: '모바일 예측' })).toBeVisible();
  await page.getByRole('navigation', { name: 'mobile' }).getByRole('link', { name: /Forecasts/ }).click();
  await expect(page.getByRole('link', { name: '모바일 예측' })).toBeVisible();
});
