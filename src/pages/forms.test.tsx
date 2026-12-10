import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { store } from '../store/store';
import { ForecastNew } from './Forecasts';
import { ForecastDetail } from './ForecastDetail';
import { Performance } from './Performance';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/forecasts/new" element={<ForecastNew />} />
        <Route path="/forecasts/:id" element={<ForecastDetail />} />
        <Route path="/performance" element={<Performance />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(async () => {
  localStorage.clear();
  await store.switchWorkspace('real');
  await store.resetWorkspace();
});

describe('forecast forms', () => {
  it('shows validation errors and does not save an incomplete forecast', async () => {
    const user = userEvent.setup();
    renderAt('/forecasts/new');
    await user.click(screen.getByRole('button', { name: '예측 저장' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('예측 명제를 입력하세요');
    expect(store.getState().db.forecasts).toHaveLength(0);
  });

  it('creates a forecast, records a revision, resolves it, and scores it', async () => {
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
    // navigated to the detail page
    expect(await screen.findByRole('heading', { name: '테스트 명제' })).toBeInTheDocument();

    // revision requires a reason
    const reviseCard = screen.getByRole('button', { name: '수정 기록' }).closest('form')!;
    const reviseInput = within(reviseCard).getByRole('spinbutton');
    await user.clear(reviseInput);
    await user.type(reviseInput, '85');
    await user.click(within(reviseCard).getByRole('button', { name: '수정 기록' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('사유를 입력하세요');
    await user.type(within(reviseCard).getByLabelText(/수정 사유/), '새 데이터');
    await user.click(within(reviseCard).getByRole('button', { name: '수정 기록' }));
    expect(store.getState().db.forecasts[0]!.revisions.map((r) => r.probability)).toEqual([0.7, 0.85]);

    // resolve
    await user.type(screen.getByLabelText(/판정 메모/), '발표 확인');
    await user.click(screen.getByRole('button', { name: '판정 기록' }));
    expect(store.getState().db.forecasts[0]!.resolution?.outcome).toBe('yes');
    expect(screen.queryByRole('button', { name: '수정 기록' })).not.toBeInTheDocument();
  });

  it('performance page shows the Brier score of resolved forecasts', async () => {
    const { createForecast, resolveForecast } = await import('../domain/actions');
    store.apply((db, ctx) => {
      const [d1, f] = createForecast(db, { statement: 's', domain: 'economy', resolveBy: '2099-01-01', resolutionCriteria: 'c', probability: 0.8 }, ctx);
      return resolveForecast(d1, f.id, { outcome: 'yes', note: 'n' }, ctx);
    });
    renderAt('/performance');
    expect(screen.getAllByText('0.040').length).toBeGreaterThan(0);
  });
});
