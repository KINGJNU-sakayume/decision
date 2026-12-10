import { expect, test } from '@playwright/test';

test('mobile: + menu in the header → new forecast → it appears in the list', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => {
    localStorage.clear();
    indexedDB.deleteDatabase('decision');
  });
  await page.reload();
  await page.getByRole('button', { name: '빠른 등록' }).click();
  await page.getByRole('menuitem', { name: /새 예측/ }).click();
  await page.getByLabel(/예측 명제/).fill('모바일 예측');
  await page.getByLabel(/객관적 판정 기준/).fill('기준');
  await page.getByRole('button', { name: '예측 저장' }).click();
  await expect(page.getByRole('heading', { name: '모바일 예측', level: 1 })).toBeVisible();

  // sheets open as bottom sheets and close with Cancel
  await page.getByRole('button', { name: '확률 수정', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: '취소' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('navigation', { name: 'mobile' }).getByRole('link', { name: /Forecasts/ }).click();
  await expect(page.getByRole('link', { name: /모바일 예측/ })).toBeVisible();

  // search sits behind a button on small screens
  await page.getByRole('button', { name: '기록 검색' }).click();
  await page.getByRole('combobox', { name: '기록 검색' }).fill('모바일');
  await page.getByRole('option', { name: /모바일 예측/ }).click();
  await expect(page.getByRole('heading', { name: '모바일 예측', level: 1 })).toBeVisible();
});
