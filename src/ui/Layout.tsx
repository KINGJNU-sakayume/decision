import { NavLink, Outlet, useLocation } from 'react-router';
import { Suspense, type ReactNode } from 'react';
import { History, House, Lightbulb, Scale, Settings as Gear, Target, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useMenuLabel, useT } from '../i18n/i18n';
import type { MessageKey } from '../i18n/messages';
import { store, useStore } from '../store/store';
import { Toaster } from './Toast';
import { cx } from './ui';

export const NAV: { to: string; key: MessageKey; icon: LucideIcon; color: string; mobile: boolean }[] = [
  { to: '/', key: 'nav.overview', icon: House, color: '#007aff', mobile: true },
  { to: '/forecasts', key: 'nav.forecasts', icon: Target, color: '#ff9500', mobile: true },
  { to: '/decisions', key: 'nav.decisions', icon: Scale, color: '#34c759', mobile: true },
  { to: '/retro', key: 'nav.retrospective', icon: History, color: '#af52de', mobile: true },
  { to: '/insights', key: 'nav.insights', icon: Lightbulb, color: '#ffcc00', mobile: true },
  { to: '/settings', key: 'nav.settings', icon: Gear, color: '#8e8e93', mobile: false },
];

function Label({ k, compact }: { k: MessageKey; compact?: boolean }) {
  const label = useMenuLabel()(k);
  return (
    <span className="flex min-w-0 flex-col leading-tight">
      <span className="truncate">{label.primary}</span>
      {label.secondary && <span className={cx('truncate font-normal opacity-70', compact ? 'text-[9px]' : 'text-[11px]')}>{label.secondary}</span>}
    </span>
  );
}

function DemoBanner() {
  const t = useT();
  const ws = useStore((s) => s.workspace);
  if (ws !== 'demo') return null;
  return (
    <div role="note" data-testid="demo-banner" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-sample-wash px-4 py-2 text-center text-[13px] font-medium text-sample-ink">
      <span className="inline-flex items-center gap-1.5"><TriangleAlert size={14} aria-hidden /> {t('demo.banner')}</span>
      <button className="font-semibold underline" onClick={() => void store.switchWorkspace('real')}>{t('demo.exit')}</button>
    </div>
  );
}

function SaveError() {
  const t = useT();
  const err = useStore((s) => s.saveError);
  if (!err) return null;
  return <div role="alert" className="bg-bad-fill px-4 py-2 text-center text-[14px] text-white">{t('save.error', { msg: err })}</div>;
}

export function Layout({ children }: { children?: ReactNode }) {
  const t = useT();
  const loc = useLocation();
  const ws = useStore((s) => s.workspace);
  const isActive = (to: string) => (to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(to));
  return (
    <div className="min-h-dvh">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[248px] flex-col border-r border-chrome-line bg-chrome px-3 pt-6 pb-4 backdrop-blur-2xl backdrop-saturate-150 md:flex">
        <div className="mb-6 px-3">
          <div className="text-[22px] font-bold tracking-tight">Decision</div>
          <div className="text-[13px] text-ink-2">{t('app.tagline')}</div>
        </div>
        <nav className="flex flex-col gap-0.5" aria-label="main">
          {NAV.map((n) => {
            const on = isActive(n.to);
            const Icon = n.icon;
            return (
              <NavLink
                key={n.to}
                to={n.to}
                className={cx('flex items-center gap-3 rounded-lg px-2.5 py-[7px] text-[15px] font-medium', on ? 'bg-fill-strong text-ink' : 'text-ink hover:bg-fill')}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-white" style={{ background: n.color }} aria-hidden>
                  <Icon size={16} strokeWidth={2.2} />
                </span>
                <Label k={n.key} />
              </NavLink>
            );
          })}
        </nav>
        <div className="mt-auto px-3 text-[12px] text-ink-2">
          {ws === 'demo' ? t('st.ws.demo') : t('st.ws.real')} · {t('st.localOnly')}
        </div>
      </aside>
      <div className="md:pl-[248px]">
        {/* inside the content column so the fixed sidebar is never covered */}
        <DemoBanner />
        <SaveError />
        <main className="mx-auto w-full max-w-[1120px] px-4 pt-6 pb-[calc(96px+env(safe-area-inset-bottom))] md:px-10 md:pt-10 md:pb-16">
          <Suspense fallback={<div className="py-20 text-center text-ink-2">{t('common.loading')}</div>}>{children ?? <Outlet />}</Suspense>
        </main>
      </div>
      <nav aria-label="mobile" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-chrome-line bg-chrome pb-[env(safe-area-inset-bottom)] backdrop-blur-2xl backdrop-saturate-150 md:hidden">
        {NAV.filter((n) => n.mobile).map((n) => {
          const Icon = n.icon;
          const on = isActive(n.to);
          return (
            <NavLink key={n.to} to={n.to} className={cx('flex flex-col items-center gap-0.5 px-1 pt-1.5 pb-1 text-[10px] font-medium', on ? 'text-accent' : 'text-ink-2')}>
              <Icon size={24} strokeWidth={on ? 2.3 : 1.8} aria-hidden />
              <Label k={n.key} compact />
            </NavLink>
          );
        })}
      </nav>
      <Toaster />
    </div>
  );
}
