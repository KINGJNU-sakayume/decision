import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App';
import { store } from './store/store';
import { applyTheme } from './store/settings';
import { translate, type TFn } from './i18n/i18n';
import { toast } from './ui/Toast';
import { lifeHubInUse, loadHub } from './lifehub/bus';

const t: TFn = (key, vars) => translate(store.getState().settings.lang, key, vars);

applyTheme(store.getState().settings.theme);
document.documentElement.lang = store.getState().settings.lang;
void store.load();
// The Life Hub bridge loads only for a browser that connected (or is coming back from signing in).
if (lifeHubInUse()) void loadHub().then((h) => h.boot());

store.onNotice((n) => toast(t(n === 'conflict' ? 'toast.conflict' : 'toast.otherTab'), { tone: n === 'conflict' ? 'warn' : 'info', duration: n === 'conflict' ? 8000 : 3000 }));

// A new version waits for the user's go-ahead instead of reloading mid-edit.
const updateSW = registerSW({
  onNeedRefresh() {
    toast(t('toast.updateReady'), { duration: 0, action: { label: t('toast.reload'), run: () => void updateSW(true) } });
  },
});

window.addEventListener('beforeunload', (e) => {
  if (store.pendingWrites > 0) e.preventDefault();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
