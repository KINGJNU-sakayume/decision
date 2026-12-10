/**
 * Market-style building blocks shared by Overview and the Forecasts list
 * (Kalshi featured card, Polymarket grid card, multi-outcome rows for decisions).
 */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronLeft, ChevronRight, Flag, Pencil } from 'lucide-react';
import { weightedScores } from '../domain/decision';
import { currentProbability, forecastStatus, initialProbability } from '../domain/forecast';
import { probabilityAt } from '../domain/scoring';
import type { Decision, Forecast } from '../domain/schema';
import { daysBetween, localDate } from '../domain/util';

import { domainLabel, useT } from '../i18n/i18n';
import { ProbabilityTimeline } from '../ui/charts/ProbabilityTimeline';
import { Cover } from '../ui/Cover';
import { DomainIcon } from '../ui/icons';
import { Button, cx } from '../ui/ui';
import { deadlineText } from './common';

/** Overview may show the forecast's cover image; everywhere else the domain line icon. */
export function Thumb({ f, image, size = 40 }: { f: Forecast; image?: boolean; size?: number }) {
  if (image && f.imageUrl) return <Cover forecast={f} className="rounded-[10px]" iconSize={Math.round(size * 0.5)} style={{ width: size, height: size }} />;
  return (
    <span className="flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <DomainIcon domain={f.domain} size={Math.round(size * 0.62)} />
    </span>
  );
}

export function Delta({ f, suffix }: { f: Forecast; suffix?: string }) {
  const d = Math.round(currentProbability(f) * 100) - Math.round(initialProbability(f) * 100);
  if (d === 0) return <span className="text-[13px] text-ink-3">–</span>;
  return (
    <span className={cx('tnum text-[13px] font-semibold', d > 0 ? 'text-good' : 'text-bad')}>
      {d > 0 ? '▲' : '▼'} {Math.abs(d)}%p{suffix && <span className="ml-1 font-normal text-ink-2">{suffix}</span>}
    </span>
  );
}

/** Polymarket-style Yes/No split. */
export function YesNoBar({ p, labels, height = 6 }: { p: number; labels?: boolean; height?: number }) {
  const t = useT();
  const yes = Math.round(p * 100);
  return (
    <div>
      <div className="flex gap-[2px] overflow-hidden rounded-full" style={{ height }} aria-hidden>
        <span className="h-full bg-good-fill" style={{ width: `${yes}%` }} />
        <span className="h-full bg-bad-fill opacity-55" style={{ width: `${100 - yes}%` }} />
      </div>
      {labels && (
        <div className="tnum mt-1.5 flex justify-between text-[13px] font-semibold">
          <span className="text-good">{t('fc.outcomeShort.yes')} {yes}%</span>
          <span className="text-bad">{t('fc.outcomeShort.no')} {100 - yes}%</span>
        </div>
      )}
    </div>
  );
}

const OutcomePill = ({ f }: { f: Forecast }) => {
  const t = useT();
  const o = f.resolution?.outcome;
  if (!o) return <span className="rounded-full bg-fill px-2.5 py-1 text-[12px] font-semibold text-ink-2">{t('fc.status.cancelled')}</span>;
  return <span className={cx('rounded-full px-2.5 py-1 text-[12px] font-bold text-white', o === 'yes' ? 'bg-good-fill' : o === 'no' ? 'bg-bad-fill' : 'bg-ink-3')}>{t(`fc.outcomeShort.${o}`)}</span>;
};

/** Polymarket-style compact card: icon, question, big %, Yes/No split, change. */
export function ForecastCard({ f, today, image, accessory }: { f: Forecast; today: string; image?: boolean; accessory?: ReactNode }) {
  const t = useT();
  const s = forecastStatus(f, today);
  const done = s === 'resolved' || s === 'cancelled';
  const p = done ? probabilityAt(f, 'final') : currentProbability(f);
  return (
    <article className="press relative flex min-w-0 flex-col gap-3 rounded-2xl bg-surface p-4 shadow-card hover:shadow-pop">
      <div className="flex items-start gap-3">
        <Thumb f={f} image={image} />
        <h3 className="line-clamp-2 min-h-[40px] min-w-0 flex-1 text-[15px] leading-snug font-semibold">
          <Link to={`/forecasts/${f.id}`} className="after:absolute after:inset-0">{f.statement}</Link>
        </h3>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="tnum text-[30px] leading-none font-extrabold tracking-tight">
          {Math.round(p * 100)}<span className="text-[15px] text-ink-2">%</span>
        </span>
        {done ? <OutcomePill f={f} /> : <Delta f={f} />}
      </div>
      <YesNoBar p={p} />
      <div className="tnum flex items-center justify-between gap-2 text-[12px] text-ink-2">
        <span className="flex min-w-0 items-center gap-1.5">{accessory}<span className="truncate">{domainLabel(t, f.domain)} · {done ? (f.resolution?.resolvedAt ?? f.cancelled?.at ?? '').slice(0, 10) : deadlineText(t, f, today)}</span></span>
        <span className="shrink-0">{t('fc.revisionsN', { n: f.revisions.length - 1 })}</span>
      </div>
    </article>
  );
}

export interface FeaturedItem {
  f: Forecast;
  reason: string;
}

/** Kalshi-style featured card with ‹ 1 of 3 › paging (no auto-advance). */
export function FeaturedCarousel({ items, today, image, onRevise, onResolve }: { items: FeaturedItem[]; today: string; image?: boolean; onRevise: (f: Forecast) => void; onResolve: (f: Forecast) => void }) {
  const t = useT();
  const [i, setI] = useState(0);
  const idx = Math.min(i, items.length - 1);
  const item = items[idx];
  if (!item) return null;
  const { f } = item;
  const status = forecastStatus(f, today);
  const age = Math.max(0, daysBetween(localDate(f.createdAt), today));
  const page = (d: number) => setI((idx + d + items.length) % items.length);
  return (
    <section
      aria-roledescription="carousel"
      aria-label={t('ov.featured')}
      // ← / → page while focus is anywhere inside the card (buttons, links, chart)
      onKeyDown={(e) => {
        if (items.length < 2 || e.altKey || e.metaKey || e.ctrlKey) return;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          page(e.key === 'ArrowLeft' ? -1 : 1);
        }
      }}
      className="rounded-2xl bg-surface p-5 shadow-card md:p-7"
    >
      <div className="mb-3 flex items-center gap-2.5">
        <Thumb f={f} image={image} size={30} />
        <span className="text-[13px] font-semibold tracking-wide text-ink-2">{domainLabel(t, f.domain)} · {item.reason}</span>
        {items.length > 1 && (
          <div className="ml-auto flex items-center gap-2 text-[14px] text-ink-2">
            <button type="button" onClick={() => page(-1)} aria-label={t('common.prev')} className="flex h-8 w-8 items-center justify-center rounded-full border border-line-strong hover:bg-fill"><ChevronLeft size={18} /></button>
            <span className="tnum" aria-live="polite">{t('ov.pageOf', { i: idx + 1, n: items.length })}</span>
            <button type="button" onClick={() => page(1)} aria-label={t('common.next')} className="flex h-8 w-8 items-center justify-center rounded-full border border-line-strong hover:bg-fill"><ChevronRight size={18} /></button>
          </div>
        )}
      </div>
      <div className="grid gap-6 md:grid-cols-[minmax(0,380px)_minmax(0,1fr)] md:gap-9">
        <div className="min-w-0">
          <h2 className="text-[24px] leading-tight font-extrabold tracking-tight md:text-[28px]">
            <Link to={`/forecasts/${f.id}`} className="hover:opacity-80">{f.statement}</Link>
          </h2>
          <div className="mt-4 mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="tnum text-[48px] leading-none font-extrabold tracking-tight md:text-[52px]">{Math.round(currentProbability(f) * 100)}<span className="text-[24px] text-ink-2">%</span></span>
            <Delta f={f} suffix={t('ov.sinceFirst')} />
          </div>
          <YesNoBar p={currentProbability(f)} labels height={8} />
          <p className="tnum mt-4 text-[13px] text-ink-2">
            {t('fc.revisionsN', { n: f.revisions.length - 1 })} · {t('ov.ageN', { n: age })} · <span className={status === 'overdue' ? 'text-warn-ink' : undefined}>{deadlineText(t, f, today)}</span>
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {status === 'open' && <Button variant="filled" size="sm" onClick={() => onRevise(f)}><Pencil size={15} /> {t('fc.revise')}</Button>}
            <Button variant={status === 'overdue' ? 'filled' : 'tinted'} size="sm" onClick={() => onResolve(f)}><Flag size={15} /> {t('fc.resolve')}</Button>
          </div>
        </div>
        <div className="min-w-0"><ProbabilityTimeline forecast={f} today={today} height={230} /></div>
      </div>
    </section>
  );
}

const OPTION_COLORS = ['#007aff', '#ff9500', '#34c759', '#af52de', '#ff2d55', '#5ac8fa', '#a2845e'];

/** Kalshi multi-outcome rows: option name with a coloured underline and its weighted score in a pill. */
export function OptionOdds({ d, limit, footer }: { d: Decision; limit?: number; footer?: ReactNode }) {
  const t = useT();
  const ws = weightedScores(d);
  const rows = d.options
    .map((o, k) => ({ o, w: ws.find((x) => x.optionId === o.id)!, color: OPTION_COLORS[k % OPTION_COLORS.length]! }))
    .sort((a, b) => (b.w.weighted ?? -1) - (a.w.weighted ?? -1))
    .slice(0, limit);
  if (!rows.length) return <p className="text-[15px] text-ink-2">{t('dc.noOptions')}</p>;
  const best = rows[0]!.w.weighted;
  return (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)_88px] pb-1.5 text-[12px] text-ink-2">
        <span>{t('dc.option')}</span>
        <span className="text-center">{t('dc.weighted')}</span>
      </div>
      <ul>
        {rows.map(({ o, w, color }) => {
          const lead = best !== null && w.weighted === best;
          return (
            <li key={o.id} className="grid grid-cols-[minmax(0,1fr)_88px] items-center py-2">
              <div className="min-w-0 pr-3">
                <div className={cx('truncate text-[16px]', lead && 'font-semibold')}>{o.label}</div>
                <div className="mt-1.5 h-[3px] rounded-full" style={{ width: `${w.weighted ? (w.weighted / 5) * 100 : 6}%`, background: color }} aria-hidden />
              </div>
              <span className="tnum flex h-9 items-center justify-center justify-self-center rounded-full border-[1.5px] px-3 text-[15px] font-bold" style={{ borderColor: color, minWidth: 76 }}>
                {w.weighted !== null ? w.weighted.toFixed(2) : <span className="text-[12px] font-medium text-ink-2">{t('dc.unscored')}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      {footer && <div className="mt-1.5 text-[12px] text-ink-2">{footer}</div>}
    </div>
  );
}

/** "5점 만점 · 경력 ×5, 졸업 일정 ×3" */
export function criteriaSummary(t: ReturnType<typeof useT>, d: Decision) {
  const crit = d.criteria.filter((c) => c.weight > 0).map((c) => `${c.name} ×${c.weight}`).join(', ');
  return [t('dc.weightedHint'), crit].filter(Boolean).join(' · ');
}

