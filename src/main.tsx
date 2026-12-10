import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App';
import { store } from './store/store';
import { applyTheme } from './store/settings';

applyTheme(store.getState().settings.theme);
document.documentElement.lang = store.getState().settings.lang;
void store.load();
registerSW({ immediate: true });
window.addEventListener('beforeunload', (e) => {
  if (store.pendingWrites > 0) e.preventDefault();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
