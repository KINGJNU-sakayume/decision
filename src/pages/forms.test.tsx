import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { store } from '../store/store';
import { ForecastNew } from './Forecasts';
import { ForecastDetail } from './ForecastDetail';
import { Insights } from './Insights';
import { Overview } from './Overview';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<Overview />} />
        <Route path="/forecasts/new" element={<ForecastNew />} />
        <Route path="/forecasts/:id" element={<ForecastDetail />} />
        <Route path="/insights" element={<Insights />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(async () => {
  localStorage.clear();
  await store.switchWorkspace('real');
  await store.resetWorkspace();
});

const dialog = () => screen.getByRole('dialog');

describe('forecast forms and sheets', () => {
  it('shows validation errors and does not save an incomplete forecast', async () => {
    const user = userEvent.setup();
    renderAt('/forecasts/new');
    await user.click(screen.getByRole('button', { name: '예측 저장' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('예측 명제를 입력하세요');
    expect(store.getState().db.forecasts).toHaveLength(0);
  });

  it('creates a forecast, revises it in a sheet, resolves it in a sheet', async () => {
    const user = userEvent.setup();
    renderAt('/forecasts/new');
    await user.type(screen.getByLabelText(/예측 명제/), '테스트 명제');
    const pct = screen.getByRole('spinbutton');
    await user.clear(pct);
    await user.type(pct, '70');
    await user.type(screen.getByLabelText(/객관적 판정 기준/), '공식 발표');
    await user.click(screen.getByRole('button', { name: '예측 저장' }));

    const f = store.getState().db.forecasts[0]!;
    expect(f.statement).toBe('테스트 명제');
    expect(f.revisions[0]!.probability).toBe(0.7);
    expect(await screen.findByRole('heading', { name: '테스트 명제', level: 1 })).toBeInTheDocument();
    // detail page is a summary: no input form until an action is chosen
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/수정 사유/)).not.toBeInTheDocument();

    // revise in a sheet; reason required
    await user.click(screen.getByRole('button', { name: '확률 수정' }));
    const revise = within(dialog());
    const input = revise.getByRole('spinbutton');
    await user.clear(input);
    await user.type(input, '85');
    await user.click(revise.getByRole('button', { name: '수정 기록' }));
    expect(await revise.findByRole('alert')).toHaveTextContent('사유를 입력하세요');
    await user.type(revise.getByLabelText(/수정 사유/), '새 데이터');
    await user.click(revise.getByRole('button', { name: '수정 기록' }));
    expect(store.getState().db.forecasts[0]!.revisions.map((r) => r.probability)).toEqual([0.7, 0.85]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // resolve in a sheet
    await user.click(screen.getByRole('button', { name: '결과 판정' }));
    const resolve = within(dialog());
    expect(resolve.getByRole('button', { name: '판정 기록' })).toBeDisabled();
    await user.type(resolve.getByLabelText(/판정 메모/), '발표 확인');
    await user.click(resolve.getByRole('button', { name: '판정 기록' }));
    expect(store.getState().db.forecasts[0]!.resolution?.outcome).toBe('yes');
    expect(screen.queryByRole('button', { name: '확률 수정' })).not.toBeInTheDocument();
    // a correct resolved forecast offers a post-mortem
    expect(screen.getByRole('button', { name: /사후검토 쓰기/ })).toBeInTheDocument();
  });

  it('never renders the cover image on the detail page', async () => {
    const { createForecast } = await import('../domain/actions');
    const f = store.create((db, ctx) => createForecast(db, { statement: 'img', domain: 'personal', resolveBy: '2099-01-01', resolutionCriteria: 'c', probability: 0.6, imageUrl: 'https://example.com/x.jpg' }, ctx));
    const { unmount } = renderAt(`/forecasts/${f.id}`);
    expect(screen.queryByTestId('cover')).not.toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
    unmount();
    renderAt('/');
    expect(screen.getAllByTestId('cover').length).toBeGreaterThan(0);
    expect(document.querySelector('img[src="https://example.com/x.jpg"]')).not.toBeNull();
  });
});

describe('overview', () => {
  it('the + button fans out the three ways to add', async () => {
    const user = userEvent.setup();
    const { createForecast } = await import('../domain/actions');
    store.create((db, ctx) => createForecast(db, { statement: 's', domain: 'economy', resolveBy: '2099-01-01', resolutionCriteria: 'c', probability: 0.6 }, ctx));
    renderAt('/');
    await user.click(screen.getByRole('button', { name: '빠른 등록' }));
    const items = within(screen.getByRole('menu')).getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual([expect.stringContaining('새 예측'), expect.stringContaining('새 의사결정'), expect.stringContaining('과거 결정 기록')]);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

describe('insights', () => {
  it('describes skill in words and lists a confident miss with a post-mortem prompt', async () => {
    const user = userEvent.setup();
    const { createForecast, resolveForecast } = await import('../domain/actions');
    store.apply((db, ctx) => {
      const [d1, a] = createForecast(db, { statement: '맞힌 예측', domain: 'economy', resolveBy: '2099-01-01', resolutionCriteria: 'c', probability: 0.8 }, ctx);
      const d2 = resolveForecast(d1, a.id, { outcome: 'yes', note: 'n' }, ctx);
      const [d3, b] = createForecast(d2, { statement: '틀린 예측', domain: 'economy', resolveBy: '2099-01-01', resolutionCriteria: 'c', probability: 0.9 }, ctx);
      return resolveForecast(d3, b.id, { outcome: 'no', note: 'n' }, ctx);
    });
    renderAt('/insights');
    // Brier = (0.04 + 0.81) / 2 = 0.425 → skill = 1 − 1.7 = −70%
    expect(screen.getByText('동전 던지기보다 70% 아쉬운 판단')).toBeInTheDocument();
    expect(screen.getByText('2개 중 0개를 되짚었어요'.replace('2', '1'))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /무엇을 간과했나\?/ }));
    const pm = within(dialog());
    await user.type(pm.getByLabelText('무엇을 간과했나요?'), '금리 발표 일정');
    await user.click(pm.getByRole('button', { name: '저장' }));
    const rv = store.getState().db.reviews[0]!;
    expect(rv.author.kind).toBe('user');
    expect(rv.structured?.missingVariables).toEqual(['금리 발표 일정']);
    expect(screen.getByText('1개 중 1개를 되짚었어요')).toBeInTheDocument();
  });
});
