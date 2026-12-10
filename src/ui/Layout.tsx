import { Link, NavLink, Outlet, useLocation, useSearchParams } from 'react-router';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { History, House, Inbox, Lightbulb, Scale, Search as SearchIcon, Settings as Gear, Target, TriangleAlert, type LucideIcon } from 'lucide-react';
import { FORECAST_DOMAINS } from '../domain/constants';
import { domainLabel, useMenuLabel, useT } from '../i18n/i18n';
import { QuickAddMenu } from '../pages/common';
import { useDB } from './hooks';
import { Search } from './Search';
import type { MessageKey } from '../i18n/messages';
import { store, useStore } from '../store/store';
import { Toaster } from './Toast';
import { cx } from './ui';
import { setHubView, useHub } from '../lifehub/bus';

const LifeHubSheet = lazy(() => import('./LifeHub').then((m) => ({ default: m.LifeHubSheet })));

/** Shown only while Life Hub has proposals to decide; opens the proposals sheet. */
function LifeHubBadge() {
  const t = useT();
  const n = useHub((v) => v.items.length);
  const ws = useStore((s) => s.workspace);
  if (!n || ws !== 'real') return null;
  return (
    <button
      type="button"
      onClick={() => setHubView({ sheetOpen: true })}
      aria-label={t('lh.badge', { n })}
      data-testid="lh-badge"
      className="relative flex h-9 items-center gap-1.5 rounded-full bg-accent-wash px-3 text-[14px] font-semibold text-accent-ink hover:brightness-95"
    >
      <Inbox size={17} aria-hidden />
      <span className="tnum">{n}</span>
    </button>
  );
}

function LifeHubLayer() {
  const open = useHub((v) => v.sheetOpen);
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <LifeHubSheet />
    </Suspense>
  );
}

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

/** Domain chips (Kalshi's category row). Only domains that have forecasts; selection lives in ?d=. */
function DomainChips() {
  const t = useT();
  const db = useDB();
  const [params, setParams] = useSearchParams();
  const current = params.get('d') ?? '';
  const domains = FORECAST_DOMAINS.filter((d) => db.forecasts.some((f) => f.domain === d));
  // fade the right edge while more chips are hidden off-screen (phones)
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const measure = useCallback(() => {
    const el = row.current;
    setMore(!!el && el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure, domains.length]);
  if (domains.length < 2) return null;
  const pick = (d: string) => {
    const next = new URLSearchParams(params);
    if (d) next.set('d', d);
    else next.delete('d');
    setParams(next, { replace: true });
  };
  return (
    <div ref={row} onScroll={measure} role="group" aria-label={t('fc.domain')} className={cx('scroll-x mx-auto flex max-w-[1280px] gap-1 overflow-x-auto px-3 pb-2.5 md:px-6', more && 'fade-right')}>
      {['', ...domains].map((d) => {
        const on = d === current;
        return (
          <button
            key={d || 'all'}
            type="button"
            aria-pressed={on}
            onClick={() => pick(d)}
            className={cx('press h-8 shrink-0 rounded-full px-3.5 text-[14px] font-medium whitespace-nowrap', on ? 'bg-ink text-surface' : 'text-ink hover:bg-fill')}
          >
            {d ? domainLabel(t, d) : t('common.all')}
          </button>
        );
      })}
    </div>
  );
}

export function Layout({ children }: { children?: ReactNode }) {
  const t = useT();
  const loc = useLocation();
  const [searching, setSearching] = useState(false);
  const isActive = (to: string) => (to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(to));
  const chips = loc.pathname === '/' || loc.pathname === '/forecasts';
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-chrome-line bg-chrome backdrop-blur-2xl backdrop-saturate-150">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center gap-3 px-4 md:h-16 md:gap-6 md:px-8">
          <Link to="/" className="text-[20px] font-extrabold tracking-tight md:text-[22px]">Decision</Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label="main">
            {NAV.filter((n) => n.to !== '/settings').map((n) => {
              const on = isActive(n.to);
              return (
                <NavLink key={n.to} to={n.to} aria-current={on ? 'page' : undefined} className={cx('rounded-lg px-3 py-1.5 text-[15px]', on ? 'bg-fill font-bold text-ink' : 'font-medium text-ink-2 hover:text-ink')}>
                  <Label k={n.key} />
                </NavLink>
              );
            })}
          </nav>
          <Search className="ml-auto hidden w-full max-w-[420px] lg:block" />
          <div className="ml-auto flex shrink-0 items-center gap-2 lg:ml-0">
            <button type="button" onClick={() => setSearching((v) => !v)} aria-label={t('search.label')} aria-expanded={searching} className="flex h-9 w-9 items-center justify-center rounded-full text-ink hover:bg-fill lg:hidden">
              <SearchIcon size={20} />
            </button>
            <LifeHubBadge />
            <QuickAddMenu />
            <NavLink to="/settings" aria-label={t('nav.settings')} className={({ isActive: on }) => cx('flex h-9 w-9 items-center justify-center rounded-full', on ? 'bg-ink text-surface' : 'bg-fill text-ink hover:bg-fill-strong')}>
              <Gear size={19} />
            </NavLink>
          </div>
        </div>
        {searching && (
          <div className="mx-auto max-w-[1280px] px-4 pb-3 md:px-8 lg:hidden">
            <Search autoFocus onDone={() => setSearching(false)} />
          </div>
        )}
        {chips && <DomainChips />}
      </header>
      <DemoBanner />
      <SaveError />
      <main className="mx-auto w-full max-w-[1280px] px-4 pt-6 pb-[calc(96px+env(safe-area-inset-bottom))] md:px-8 md:pt-8 md:pb-16">
        <Suspense fallback={<div className="py-20 text-center text-ink-2">{t('common.loading')}</div>}>{children ?? <Outlet />}</Suspense>
      </main>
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
      <LifeHubLayer />
      <Toaster />
    </div>
  );
}
