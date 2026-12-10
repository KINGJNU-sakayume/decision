import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useState, type ReactNode } from 'react';
import { useMenuLabel, useT } from '../i18n/i18n';
import type { MessageKey } from '../i18n/messages';
import { store, useStore } from '../store/store';
import { Button, cx } from './ui';

const NAV: { to: string; key: MessageKey; icon: string; mobile: boolean }[] = [
  { to: '/', key: 'nav.overview', icon: '◎', mobile: true },
  { to: '/retro', key: 'nav.retrospective', icon: '↺', mobile: true },
  { to: '/decisions', key: 'nav.decisions', icon: '⊞', mobile: true },
  { to: '/forecasts', key: 'nav.forecasts', icon: '%', mobile: true },
  { to: '/performance', key: 'nav.performance', icon: '▤', mobile: true },
  { to: '/settings', key: 'nav.settings', icon: '⚙', mobile: false },
];

function Label({ k }: { k: MessageKey }) {
  const label = useMenuLabel()(k);
  return (
    <span className="flex min-w-0 flex-col leading-tight">
      <span className="truncate">{label.primary}</span>
      {label.secondary && <span className="truncate text-[11px] font-normal opacity-70">{label.secondary}</span>}
    </span>
  );
}

function DemoBanner() {
  const t = useT();
  const ws = useStore((s) => s.workspace);
  if (ws !== 'demo') return null;
  return (
    <div role="note" data-testid="demo-banner" className="sticky top-0 z-30 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-sample-wash px-4 py-2 text-center text-[13px] font-medium text-sample-ink">
      <span>⚠ {t('demo.banner')}</span>
      <button className="underline" onClick={() => void store.switchWorkspace('real')}>{t('demo.exit')}</button>
    </div>
  );
}

function SaveError() {
  const t = useT();
  const err = useStore((s) => s.saveError);
  if (!err) return null;
  return <div role="alert" className="bg-bad px-4 py-2 text-center text-sm text-white">{t('save.error', { msg: err })}</div>;
}

function QuickAdd() {
  const t = useT();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const go = (to: string) => {
    setOpen(false);
    nav(to);
  };
  return (
    <div className="fixed right-4 bottom-20 z-40 flex flex-col items-end gap-2 md:hidden">
      {open && (
        <div className="flex flex-col gap-1.5 rounded-lg border border-line bg-surface p-2 shadow-xl">
          <Button variant="ghost" className="justify-start" onClick={() => go('/forecasts/new')}>% {t('fc.new')}</Button>
          <Button variant="ghost" className="justify-start" onClick={() => go('/decisions/new')}>⊞ {t('dc.new')}</Button>
          <Button variant="ghost" className="justify-start" onClick={() => go('/retro/new')}>↺ {t('rt.new')}</Button>
        </div>
      )}
      <button
        type="button"
        aria-label={t('common.quickAdd')}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-3xl leading-none text-white shadow-lg hover:brightness-110"
      >
        {open ? '×' : '+'}
      </button>
    </div>
  );
}

export function Layout({ children }: { children?: ReactNode }) {
  const t = useT();
  const loc = useLocation();
  const ws = useStore((s) => s.workspace);
  const isActive = (to: string) => (to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(to));
  return (
    <div className="min-h-dvh">
      <DemoBanner />
      <SaveError />
      <div className="mx-auto flex max-w-[1400px]">
        <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-line px-3 py-5 md:flex">
          <div className="mb-6 px-2">
            <div className="text-lg font-bold tracking-tight">Decision</div>
            <div className="text-xs text-ink-2">{t('app.tagline')}</div>
          </div>
          <nav className="flex flex-col gap-0.5" aria-label="main">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                className={cx('flex items-center gap-3 rounded-md px-2.5 py-2 text-sm font-medium', isActive(n.to) ? 'bg-accent-wash text-accent-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')}
              >
                <span aria-hidden className="w-4 text-center font-mono">{n.icon}</span>
                <Label k={n.key} />
              </NavLink>
            ))}
          </nav>
          <div className="mt-6 flex flex-col gap-1 border-t border-line pt-4">
            <div className="px-2 pb-1 text-xs font-semibold text-ink-2">+ {t('common.quickAdd')}</div>
            <NavLink to="/forecasts/new" className="rounded-md px-2.5 py-1.5 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink">% {t('fc.new')}</NavLink>
            <NavLink to="/decisions/new" className="rounded-md px-2.5 py-1.5 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink">⊞ {t('dc.new')}</NavLink>
            <NavLink to="/retro/new" className="rounded-md px-2.5 py-1.5 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink">↺ {t('rt.new')}</NavLink>
          </div>
          <div className="mt-auto px-2 text-xs text-ink-2">
            {ws === 'demo' ? t('st.ws.demo') : t('st.ws.real')} · IndexedDB
          </div>
        </aside>
        <div className="min-w-0 flex-1">
          <header className="flex items-center justify-between border-b border-line px-4 py-3 md:hidden">
            <div className="font-bold tracking-tight">Decision</div>
            <NavLink to="/settings" className="rounded-md px-2 py-1 text-sm text-ink-2" aria-label={t('nav.settings')}>⚙ <Label k="nav.settings" /></NavLink>
          </header>
          <main className="px-4 pt-5 pb-28 md:px-8 md:pt-8 md:pb-16">{children ?? <Outlet />}</main>
        </div>
      </div>
      <nav aria-label="mobile" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface md:hidden">
        {NAV.filter((n) => n.mobile).map((n) => (
          <NavLink key={n.to} to={n.to} className={cx('flex flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-medium', isActive(n.to) ? 'text-accent-ink' : 'text-ink-2')}>
            <span aria-hidden className="font-mono text-base leading-none">{n.icon}</span>
            <Label k={n.key} />
          </NavLink>
        ))}
      </nav>
      <QuickAdd />
    </div>
  );
}
