import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { store } from '../store/store';
import { ForecastNew } from './Forecasts';
import { ForecastDetail } from './ForecastDetail';
import { Insights } from './Insights';
import { Overview } from './Overview';
import { ForecastList } from './Forecasts';
import { DecisionDetail } from './DecisionDetail';
import { Layout } from '../ui/Layout';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Overview />} />
          <Route path="/forecasts" element={<ForecastList />} />
          <Route path="/forecasts/new" element={<ForecastNew />} />
          <Route path="/forecasts/:id" element={<ForecastDetail />} />
          <Route path="/decisions/:id" element={<DecisionDetail />} />
          <Route path="/insights" element={<Insights />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const mk = async (statement: string, domain: string) => {
  const { createForecast } = await import('../domain/actions');
  return store.create((db, ctx) => createForecast(db, { statement, domain, resolveBy: '2099-01-01', resolutionCriteria: 'c', probability: 0.6 }, ctx));
};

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
    // a revision needs a reason: the button stays off until one is typed
    expect(revise.getByRole('button', { name: '수정 기록' })).toBeDisabled();
    await user.type(revise.getByLabelText(/수정 사유/), '새 데이터');
    await user.click(revise.getByRole('button', { name: '수정 기록' }));
    expect(store.getState().db.forecasts[0]!.revisions.map((r) => r.probability)).toEqual([0.7, 0.85]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // resolve in a sheet
    await user.click(screen.getByRole('button', { name: '결과 판정' }));
    const resolve = within(dialog());
    expect(resolve.getByRole('button', { name: '판정 기록' })).toBeDisabled();
    // no outcome is preselected
    expect(resolve.queryByRole('radio', { checked: true })).not.toBeInTheDocument();
    await user.type(resolve.getByLabelText(/판정 메모/), '발표 확인');
    expect(resolve.getByRole('button', { name: '판정 기록' })).toBeDisabled();
    await user.click(resolve.getByRole('radio', { name: 'Yes' }));
    await user.click(resolve.getByRole('button', { name: '판정 기록' }));
    expect(store.getState().db.forecasts[0]!.resolution?.outcome).toBe('yes');
    expect(screen.queryByRole('button', { name: '확률 수정' })).not.toBeInTheDocument();
    // a correct resolved forecast offers a post-mortem
    expect(screen.getByRole('button', { name: /사후검토 쓰기/ })).toBeInTheDocument();
  });

  it('clearing the probability box does not jump to 0%', async () => {
    const user = userEvent.setup();
    renderAt('/forecasts/new');
    const pct = screen.getByRole('spinbutton');
    await user.clear(pct);
    expect(pct).toHaveValue(null);
    expect(screen.getByRole('slider')).toHaveValue('50');
    await user.type(pct, '35');
    expect(screen.getByRole('slider')).toHaveValue('35');
    await user.clear(pct);
    await user.tab();
    expect(pct).toHaveValue(35);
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

describe('top bar', () => {
  it('the + button in the header fans out the three ways to add', async () => {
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

  it('domain chips filter the forecast list through the URL', async () => {
    const user = userEvent.setup();
    await mk('경제 예측', 'economy');
    await mk('개인 예측', 'personal');
    renderAt('/forecasts');
    expect(screen.getByText('경제 예측')).toBeInTheDocument();
    expect(screen.getByText('개인 예측')).toBeInTheDocument();
    const chips = within(screen.getByRole('group', { name: '분야' }));
    await user.click(chips.getByRole('button', { name: /경제/ }));
    expect(chips.getByRole('button', { name: /경제/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('경제 예측')).toBeInTheDocument();
    expect(screen.queryByText('개인 예측')).not.toBeInTheDocument();
    await user.click(chips.getByRole('button', { name: /전체/ }));
    expect(screen.getByText('개인 예측')).toBeInTheDocument();
  });

  it('record search opens the matching record', async () => {
    const user = userEvent.setup();
    await mk('토익 850점 이상', 'personal');
    await mk('금리 인하', 'economy');
    renderAt('/');
    const box = screen.getByRole('combobox', { name: '기록 검색' });
    await user.type(box, '토익');
    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent('토익 850점 이상');
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('heading', { name: '토익 850점 이상', level: 1 })).toBeInTheDocument();
    await user.type(screen.getByRole('combobox', { name: '기록 검색' }), '없는말');
    expect(screen.getByText('일치하는 기록이 없습니다')).toBeInTheDocument();
  });

  it('ignores Enter while a Korean syllable is still being composed', async () => {
    await mk('토익 850점 이상', 'personal');
    renderAt('/');
    const box = screen.getByRole('combobox', { name: '기록 검색' });
    fireEvent.change(box, { target: { value: '토' } });
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(1);
    // the IME still owns this Enter (it commits the syllable); it must not open the result
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(box, { key: 'Enter', keyCode: 229 });
    expect(screen.queryByRole('heading', { name: '토익 850점 이상', level: 1 })).not.toBeInTheDocument();
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(await screen.findByRole('heading', { name: '토익 850점 이상', level: 1 })).toBeInTheDocument();
  });
});

describe('background section', () => {
  it('shows what was written per option, hides empty fields, marks the chosen option', async () => {
    const { createDecision, decide } = await import('../domain/actions');
    const d = store.create((db, ctx) =>
      createDecision(db, {
        title: '여름방학',
        question: '방학 8주를 어떻게 보낼까?',
        options: [
          { id: 'o1', label: '인턴십', pros: '실무 경력', cost: '교통비 월 10만원' },
          { id: 'o2', label: '계절학기', cons: '휴식 없음' },
          { id: 'o3', label: '여행' },
        ],
      }, ctx),
    );
    const { unmount } = renderAt(`/decisions/${d.id}`);
    const bg = within(screen.getByRole('heading', { name: '배경 지식' }).closest('section')!);
    expect(bg.getByText('방학 8주를 어떻게 보낼까?')).toBeInTheDocument();
    expect(bg.getByRole('heading', { name: '인턴십을 하면' })).toBeInTheDocument();
    expect(bg.getByRole('heading', { name: '계절학기를 하면' })).toBeInTheDocument();
    // an option with nothing written gets no card
    expect(bg.queryByRole('heading', { name: '여행을 하면' })).not.toBeInTheDocument();
    const intern = within(bg.getByRole('heading', { name: '인턴십을 하면' }).closest('div.rounded-2xl') as HTMLElement);
    expect(intern.getByText('장점')).toBeInTheDocument();
    expect(intern.getByText('교통비 월 10만원')).toBeInTheDocument();
    expect(intern.queryByText('단점')).not.toBeInTheDocument();
    expect(bg.queryByText('선택함')).not.toBeInTheDocument();
    unmount();

    store.apply((db, ctx) => decide(db, d.id, { chosenOptionId: 'o2' }, ctx));
    renderAt(`/decisions/${d.id}`);
    const bg2 = within(screen.getByRole('heading', { name: '배경 지식' }).closest('section')!);
    const chosen = within(bg2.getByRole('heading', { name: '계절학기를 하면' }).parentElement!);
    expect(chosen.getByText('선택함')).toBeInTheDocument();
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
    // belief → result in big numbers: red for the miss, green for the hit
    const drop = screen.getByRole('img', { name: '믿음 90%, 결과 0%, 90%p 빗나감' });
    expect(drop.querySelector('.text-bad')).not.toBeNull();
    expect(drop).toHaveTextContent('수정 없음');
    const hit = screen.getByRole('img', { name: '믿음 80%, 결과 100%, 20%p 차이로 적중' });
    expect(hit.querySelector('.text-good')).not.toBeNull();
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
