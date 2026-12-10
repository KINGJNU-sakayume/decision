import { lazy } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router';
import { Layout } from './ui/Layout';
import { Overview } from './pages/Overview';
import { useStore, store } from './store/store';
import { useT } from './i18n/i18n';
import { Button, Card, download } from './ui/ui';

// Route-level code splitting: Overview ships in the entry chunk, the rest loads on demand.
const named = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));
const ForecastList = named(() => import('./pages/Forecasts'), 'ForecastList');
const ForecastNew = named(() => import('./pages/Forecasts'), 'ForecastNew');
const ForecastDetail = named(() => import('./pages/ForecastDetail'), 'ForecastDetail');
const DecisionList = named(() => import('./pages/Decisions'), 'DecisionList');
const DecisionNew = named(() => import('./pages/Decisions'), 'DecisionNew');
const DecisionDetail = named(() => import('./pages/DecisionDetail'), 'DecisionDetail');
const RetroList = named(() => import('./pages/Retrospectives'), 'RetroList');
const RetroNew = named(() => import('./pages/Retrospectives'), 'RetroNew');
const RetroDetail = named(() => import('./pages/RetroDetail'), 'RetroDetail');
const Insights = named(() => import('./pages/Insights'), 'Insights');
const Settings = named(() => import('./pages/Settings'), 'Settings');

function LoadGate({ children }: { children: React.ReactNode }) {
  const t = useT();
  const status = useStore((s) => s.status);
  const err = useStore((s) => s.loadError);
  if (status === 'loading') return <div className="p-10 text-center text-ink-2">{t('common.loading')}</div>;
  if (status === 'error')
    return (
      <div className="mx-auto max-w-xl p-6">
        <Card title={t('load.error')}>
          <pre className="mb-3 overflow-auto rounded-[10px] bg-fill p-3 text-xs whitespace-pre-wrap">{err}</pre>
          <p className="mb-3 text-[14px] text-ink-2">{t('load.errorHelp')}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={async () => download('decision-raw.json', JSON.stringify(await store.rawDocument(), null, 2), 'application/json')}>{t('load.downloadRaw')}</Button>
            <Button variant="destructive" onClick={() => { if (confirm(t('st.reset') + '?')) void store.resetWorkspace(); }}>{t('st.reset')}</Button>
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
            <Route path="insights" element={<Insights />} />
            <Route path="performance" element={<Navigate to="/insights" replace />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Overview />} />
          </Route>
        </Routes>
      </LoadGate>
    </HashRouter>
  );
}
