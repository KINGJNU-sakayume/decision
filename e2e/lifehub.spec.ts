import { expect, test, type Page, type Route } from '@playwright/test';

// A fake Life Hub (page.route): open proposals, receipts, refs, the sync document and the board. All data invented.
const HUB = 'https://life-hub-api.213303.workers.dev';
const STATEMENT = 'E2E 가상 도시의 새 도서관이 내년 안에 문을 연다';

function fakeHub() {
  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const nextYear = `${new Date(now).getFullYear() + 1}-12-31`;
  const state = {
    candidates: [
      {
        key: 'claude:e2e-forecast-0001', status: 'pending', needs_app_review: false, final_candidate: null,
        candidate: {
          schema_version: 1, source: 'claude', idempotency_key: 'e2e-forecast-0001', created_at: iso(now - 3_600_000), candidate_type: 'forecast',
          payload: { statement: STATEMENT, resolve_by: nextYear, resolution_criteria: '시 공지로 개관 확인', probability: 65, domain: 'society' },
        },
      },
      {
        key: 'claude:e2e-revision-0001', status: 'approved', needs_app_review: false, final_candidate: null,
        candidate: {
          schema_version: 1, source: 'claude', idempotency_key: 'e2e-revision-0001', created_at: iso(now - 1_800_000), candidate_type: 'forecast_revision',
          payload: { forecast: '새 도서관이 내년 안에', probability: 72, reason: '예산 통과 기사', date: iso(now).slice(0, 10) },
        },
      },
    ],
    receipts: [] as Array<{ key: string; entity_type: string }>,
    rejections: [] as string[],
    sync: null as null | { version: number; body: string },
    refs: null as null | { items: unknown[] },
    board: null as null | { tiles: Array<{ id: string }> },
  };
  const handle = async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/decision/v1', '');
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers: { 'Access-Control-Allow-Origin': '*' } });
    if (req.method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT' } });
    if (path === '/candidates') return json(200, { candidates: state.candidates.filter((c) => !state.rejections.includes(c.key) && !state.receipts.some((r) => r.key === c.key)) });
    if (path === '/receipts') return (state.receipts.push(req.postDataJSON()), json(200, {}));
    if (path === '/rejections') return (state.rejections.push(req.postDataJSON().key), json(200, {}));
    if (path === '/refs/forecasts') return ((state.refs = req.postDataJSON()), json(200, {}));
    if (path === '/board') return ((state.board = req.postDataJSON()), json(200, {}));
    if (path === '/sync/meta') return state.sync ? json(200, { version: state.sync.version, sha256: '0'.repeat(64) }) : json(404, {});
    if (path === '/sync' && req.method() === 'GET') return state.sync ? json(200, { version: state.sync.version, size_bytes: 1, doc: JSON.parse(state.sync.body) }) : json(404, {});
    if (path === '/sync' && req.method() === 'PUT') {
      const h = req.headers();
      const ok = state.sync ? h['if-match'] === `"${state.sync.version}"` : h['if-none-match'] === '*';
      if (!ok) return json(412, { current: state.sync?.version });
      state.sync = { version: (state.sync?.version ?? 0) + 1, body: req.postData() ?? '' };
      return json(200, { version: state.sync.version });
    }
    return json(404, { error: 'Not found' });
  };
  return { state, handle };
}

async function connected(page: Page, hub: ReturnType<typeof fakeHub>) {
  await page.route(`${HUB}/**`, hub.handle);
  await page.goto('./');
  await page.evaluate(() => {
    localStorage.clear();
    indexedDB.deleteDatabase('decision');
    localStorage.setItem('decision.lifehub.tokens.v1', JSON.stringify({ access_token: 'e2e', refresh_token: 'e2e', access_expires_at: Date.now() + 3_600_000, scope: 'decision:inbox decision:sync decision:board' }));
  });
  await page.reload();
}

test('Life Hub: badge → record a proposal → the approved revision follows on its own → receipts, sync and board', async ({ page }) => {
  const hub = fakeHub();
  await connected(page, hub);

  const badge = page.getByTestId('lh-badge');
  await expect(badge).toHaveText('2');
  await badge.click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText(STATEMENT)).toBeVisible();
  // the revision cannot be saved yet: there is no open forecast to revise
  await expect(sheet.getByText('고칠 수 있는 진행 중 예측이 없어요.')).toBeVisible();
  await sheet.getByTestId('lh-proposal').filter({ hasText: STATEMENT }).getByRole('button', { name: '기록' }).click();

  // the approved revision now has exactly one target and is recorded without asking
  await expect(page.getByText('Life Hub 제안 1건을 기록했어요')).toBeVisible();
  await expect(badge).toHaveCount(0);
  await page.keyboard.press('Escape');

  await expect.poll(() => hub.state.receipts.map((r) => r.entity_type).sort()).toEqual(['forecast', 'forecast_revision']);
  await expect.poll(() => hub.state.sync?.body ?? '').toContain(STATEMENT);
  await expect.poll(() => hub.state.board?.tiles.map((t) => t.id) ?? []).toContain('due');
  expect(hub.state.refs?.items).toHaveLength(1);

  await page.goto('./#/forecasts');
  await page.getByText(STATEMENT).first().click();
  await expect(page.getByText('72%').first()).toBeVisible();
  await page.getByRole('button', { name: /수정 이력/ }).click();
  await expect(page.getByRole('dialog').getByText('예산 통과 기사')).toBeVisible();
  await expect(page.getByRole('dialog').locator('.lh-badge')).toHaveCount(2);
});

test('Life Hub: rejecting a proposal sends a rejection; Settings shows the connection', async ({ page }) => {
  const hub = fakeHub();
  await connected(page, hub);
  await page.getByTestId('lh-badge').click();
  await page.getByTestId('lh-proposal').filter({ hasText: STATEMENT }).getByRole('button', { name: '거절' }).click();
  await expect.poll(() => hub.state.rejections).toEqual(['claude:e2e-forecast-0001']);
  await page.keyboard.press('Escape');

  await page.goto('./#/settings');
  await expect(page.getByRole('button', { name: /지금 동기화/ })).toBeVisible();
  await expect(page.getByRole('button', { name: '연결 해제' })).toBeVisible();
});
