import { HashRouter, Route, Routes } from 'react-router';
import { Layout } from './ui/Layout';
import { Overview } from './pages/Overview';
import { ForecastList, ForecastNew } from './pages/Forecasts';
import { ForecastDetail } from './pages/ForecastDetail';
import { DecisionList, DecisionNew } from './pages/Decisions';
import { DecisionDetail } from './pages/DecisionDetail';
import { RetroList, RetroNew } from './pages/Retrospectives';
import { RetroDetail } from './pages/RetroDetail';
import { Performance } from './pages/Performance';
import { Settings } from './pages/Settings';
import { useStore, store } from './store/store';
import { useT } from './i18n/i18n';
import { Button, Card, download } from './ui/ui';

function LoadGate({ children }: { children: React.ReactNode }) {
  const t = useT();
  const status = useStore((s) => s.status);
  const err = useStore((s) => s.loadError);
  if (status === 'loading') return <div className="p-10 text-center text-ink-2">{t('common.loading')}</div>;
  if (status === 'error')
    return (
      <div className="mx-auto max-w-xl p-6">
        <Card title={t('load.error')}>
          <pre className="mb-3 overflow-auto rounded bg-surface-2 p-3 text-xs whitespace-pre-wrap">{err}</pre>
          <p className="mb-3 text-sm text-ink-2">{t('load.errorHelp')}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={async () => download('decision-raw.json', JSON.stringify(await store.rawDocument(), null, 2), 'application/json')}>{t('load.downloadRaw')}</Button>
            <Button variant="danger" onClick={() => { if (confirm(t('st.reset') + '?')) void store.resetWorkspace(); }}>{t('st.reset')}</Button>
          </div>
        </Card>
      </div>
    );
  return <>{children}</>;
}

export default function App() {
  return (
    <HashRouter>
      <LoadGate>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Overview />} />
            <Route path="forecasts" element={<ForecastList />} />
            <Route path="forecasts/new" element={<ForecastNew />} />
            <Route path="forecasts/:id" element={<ForecastDetail />} />
            <Route path="decisions" element={<DecisionList />} />
            <Route path="decisions/new" element={<DecisionNew />} />
            <Route path="decisions/:id" element={<DecisionDetail />} />
            <Route path="retro" element={<RetroList />} />
            <Route path="retro/new" element={<RetroNew />} />
            <Route path="retro/:id" element={<RetroDetail />} />
            <Route path="performance" element={<Performance />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Overview />} />
          </Route>
        </Routes>
      </LoadGate>
    </HashRouter>
  );
}
