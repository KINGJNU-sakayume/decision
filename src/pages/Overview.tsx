import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, CircleCheck, History, NotebookPen, Scale, Settings as Gear, Sparkles, Target } from 'lucide-react';
import { isReviewDue, predictionRows } from '../domain/decision';
import { currentProbability, forecastStatus, initialProbability } from '../domain/forecast';
import { hasPostmortem } from '../domain/insights';
import { probabilityAt } from '../domain/scoring';
import type { Decision, Forecast } from '../domain/schema';
import { daysBetween, localDate } from '../domain/util';
import { fmtPct, fmtValue } from '../i18n/format';
import { domainLabel, useT } from '../i18n/i18n';
import { store, useStore } from '../store/store';
import { ProbabilityTimeline } from '../ui/charts/ProbabilityTimeline';
import { Gauge } from '../ui/charts/Gauge';
import { ForecastSparkline } from '../ui/charts/Sparkline';
import { Cover } from '../ui/Cover';
import { CheckInSheet, ScoreBars } from '../ui/decisionSheets';
import { exportBackupJSON } from '../ui/exportActions';
import { PostmortemSheet, ResolveSheet, ReviseSheet } from '../ui/forecastSheets';
import { useDB, useTitle, useToday } from '../ui/hooks';
import { Badge, Button, cx, LinkButton, Notice, PageHeader, SectionTitle } from '../ui/ui';
import { deadlineText, DecisionStatus, longDate, QuickAddMenu } from './common';

type SheetState =
  | { kind: 'revise' | 'resolve' | 'postmortem'; f: Forecast }
  | { kind: 'checkin'; d: Decision }
  | null;

function Delta({ f }: { f: Forecast }) {
  const d = Math.round(currentProbability(f) * 100) - Math.round(initialProbability(f) * 100);
  if (d === 0) return null;
  return <span className={cx('tnum text-[13px] font-semibold', d > 0 ? 'text-good' : 'text-bad')}>{d > 0 ? '▲' : '▼'} {Math.abs(d)}%p</span>;
}

/** Hero: the open forecast whose deadline is closest, with a big cover and its trajectory. */
function Featured({ f, today, onRevise }: { f: Forecast; today: string; onRevise: () => void }) {
  const t = useT();
  return (
    <article className="relative overflow-hidden rounded-2xl bg-surface shadow-card md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <Cover forecast={f} className="h-44 w-full md:h-full md:min-h-[260px]" iconSize={56} />
      <div className="flex min-w-0 flex-col p-5 md:p-6">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
          <Badge tone="accent">{t('ov.featured')}</Badge>
          <span>{domainLabel(t, f.domain)}</span>·<span className="tnum">{deadlineText(t, f, today)}</span>
        </div>
        <h3 className="text-[22px] leading-snug font-bold tracking-tight">
          <Link to={`/forecasts/${f.id}`} className="after:absolute after:inset-0 hover:opacity-80">{f.statement}</Link>
        </h3>
        <div className="mt-3 flex items-end gap-3">
          <span className="tnum text-[40px] leading-none font-bold tracking-tight">{Math.round(currentProbability(f) * 100)}<span className="text-[22px] text-ink-2">%</span></span>
          <span className="mb-1 text-[15px] text-ink-2">{t('ov.chance')}</span>
          <span className="mb-1"><Delta f={f} /></span>
        </div>
        <div className="mt-3 -mx-1 min-w-0"><ProbabilityTimeline forecast={f} today={today} height={150} /></div>
        <div className="relative z-10 mt-2 flex justify-end">
          <Button variant="tinted" size="sm" onClick={onRevise}>{t('fc.revise')}</Button>
        </div>
      </div>
    </article>
  );
}

/** Polymarket-style market card: thumbnail, question, gauge, trajectory. */
function MarketCard({ f, today }: { f: Forecast; today: string }) {
  const t = useT();
  return (
    <article className="press relative flex min-w-0 flex-col rounded-2xl bg-surface p-4 shadow-card hover:shadow-pop">
      <div className="flex items-start gap-3">
        <Cover forecast={f} className="h-12 w-12 rounded-[10px]" iconSize={22} />
        <h3 className="line-clamp-3 min-w-0 flex-1 text-[15px] leading-snug font-semibold">
          <Link to={`/forecasts/${f.id}`} className="after:absolute after:inset-0">{f.statement}</Link>
        </h3>
        <Gauge p={currentProbability(f)} size={58} />
      </div>
      <div className="mt-3 mb-2 min-w-0 flex-1"><ForecastSparkline forecast={f} today={today} height={40} /></div>
      <div className="flex items-center gap-2 text-[12px] text-ink-2">
        <span className="truncate">{domainLabel(t, f.domain)}</span>
        <span>·</span>
        <span className="tnum shrink-0">{deadlineText(t, f, today)}</span>
        <span className="ml-auto"><Delta f={f} /></span>
      </div>
    </article>
  );
}

function ResolveCard({ f, today, onResolve }: { f: Forecast; today: string; onResolve: () => void }) {
  const t = useT();
  return (
    <article className="relative flex w-[280px] shrink-0 flex-col gap-3 rounded-2xl bg-surface p-4 shadow-card">
      <div className="flex items-start gap-3">
        <Cover forecast={f} className="h-10 w-10 rounded-[9px]" iconSize={18} />
        <Link to={`/forecasts/${f.id}`} className="line-clamp-2 min-w-0 flex-1 text-[15px] leading-snug font-semibold after:absolute after:inset-0">{f.statement}</Link>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] text-ink-2"><span className="tnum font-semibold text-ink">{fmtPct(currentProbability(f))}</span> · <span className="text-warn-ink">{deadlineText(t, f, today)}</span></span>
        <Button variant="filled" size="sm" className="relative z-10" onClick={onResolve}>{t('fc.resolveShort')}</Button>
      </div>
    </article>
  );
}

function DecisionCard({ d, today, onCheckIn }: { d: Decision; today: string; onCheckIn: () => void }) {
  const t = useT();
  const due = isReviewDue(d, today);
  const chosen = d.options.find((o) => o.id === d.chosenOptionId);
  const rows = predictionRows(d).filter((r) => r.actual !== null && r.prediction.kind !== 'text').slice(0, 2);
  return (
    <article className="relative flex min-w-0 flex-col rounded-2xl bg-surface p-4 shadow-card">
      <div className="mb-2 flex items-center gap-2">
        <DecisionStatus d={d} />
        {due && <Badge tone="warn">{t('ov.reviewDue')}</Badge>}
        {d.status === 'decided' && d.nextReviewAt && !due && <span className="tnum text-[12px] text-ink-2">{t('dc.nextReview')} {d.nextReviewAt.slice(5)}</span>}
      </div>
      <h3 className="text-[16px] leading-snug font-semibold">
        <Link to={`/decisions/${d.id}`} className="after:absolute after:inset-0">{d.title}</Link>
      </h3>
      {d.status === 'draft' ? (
        <div className="mt-3"><ScoreBars d={d} limit={3} /></div>
      ) : (
        <>
          <p className="mt-1 text-[14px] text-ink-2">✓ <span className="font-medium text-ink">{chosen?.label}</span> · {t('dc.dayN', { n: Math.max(0, daysBetween(localDate(d.decidedAt!), today)) })}</p>
          {rows.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1.5">
              {rows.map((r) => {
                const up = (r.diff ?? 0) > 0;
                return (
                  <li key={r.prediction.id} className="flex items-baseline justify-between gap-2 text-[14px]">
                    <span className="min-w-0 truncate text-ink-2">{r.prediction.metric}</span>
                    <span className="tnum shrink-0">
                      <span className="text-ink-2">{fmtValue(r.prediction.expected, r.prediction.unit)}</span>
                      {' → '}
                      <span className="font-semibold">{fmtValue(r.actual, r.prediction.unit)}</span>
                      {r.diff !== null && r.diff !== 0 && <span className={cx('ml-1 text-[12px]', up ? 'text-warn-ink' : 'text-accent-ink')}>{up ? '▲' : '▼'}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {due && (
        <div className="relative z-10 mt-3 flex justify-end">
          <Button variant="filled" size="sm" onClick={onCheckIn}>{t('ov.checkin')}</Button>
        </div>
      )}
    </article>
  );
}

function ResultCard({ f, reviewed, onPostmortem }: { f: Forecast; reviewed: boolean; onPostmortem: () => void }) {
  const t = useT();
  const o = f.resolution!.outcome;
  const p = probabilityAt(f, 'final');
  const scored = o === 'yes' || o === 'no';
  const right = scored && p !== 0.5 && (p > 0.5) === (o === 'yes');
  return (
    <article className="relative flex min-w-0 items-center gap-3 rounded-2xl bg-surface p-4 shadow-card">
      <Cover forecast={f} className="h-11 w-11 rounded-[10px]" iconSize={20} />
      <div className="min-w-0 flex-1">
        <Link to={`/forecasts/${f.id}`} className="line-clamp-2 text-[15px] leading-snug font-semibold after:absolute after:inset-0">{f.statement}</Link>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-2">
          <span>{t('pm.youSaid')} <span className="tnum font-semibold text-ink">{fmtPct(p)}</span></span>
          {scored && <span className={right ? 'text-good' : 'text-bad'}>{right ? t('ov.called') : t('ov.missed')}</span>}
          {reviewed ? (
            <span className="inline-flex items-center gap-0.5 text-accent-ink"><CircleCheck size={12} /> {t('ov.reviewed')}</span>
          ) : scored ? (
            <button type="button" onClick={onPostmortem} className="relative z-10 inline-flex items-center gap-0.5 font-semibold text-accent-ink"><NotebookPen size={12} /> {t('pm.write')}</button>
          ) : null}
        </div>
      </div>
      <span className={cx('shrink-0 rounded-full px-2.5 py-1 text-[13px] font-bold text-white', o === 'yes' ? 'bg-good-fill' : o === 'no' ? 'bg-bad-fill' : 'bg-ink-3')}>
        {t(`fc.outcomeShort.${o}`)}
      </span>
    </article>
  );
}

function Welcome() {
  const t = useT();
  const ws = useStore((s) => s.workspace);
  const tiles = [
    { to: '/forecasts/new', icon: Target, color: '#ff9500', title: t('ov.firstForecast'), body: t('qa.forecastHint') },
    { to: '/decisions/new', icon: Scale, color: '#34c759', title: t('ov.firstDecision'), body: t('qa.decisionHint') },
    { to: '/retro/new', icon: History, color: '#af52de', title: t('ov.firstRetro'), body: t('qa.retroHint') },
  ];
  return (
    <>
      <PageHeader title={t('ov.welcome')} actions={<HeaderActions />} />
      <p className="mb-6 max-w-2xl text-[17px] leading-relaxed text-ink-2">{t('ov.welcomeBody')}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {tiles.map((x) => (
          <Link key={x.to} to={x.to} className="press flex flex-col gap-3 rounded-2xl bg-surface p-5 shadow-card hover:shadow-pop">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: x.color }}><x.icon size={22} /></span>
            <span className="text-[17px] font-semibold">{x.title}</span>
            <span className="text-[14px] text-ink-2">{x.body}</span>
          </Link>
        ))}
      </div>
      {ws === 'real' && (
        <button type="button" onClick={() => void store.switchWorkspace('demo')} className="mt-6 inline-flex items-center gap-1.5 text-[16px] font-medium text-accent-ink hover:opacity-70">
          <Sparkles size={18} /> {t('demo.try')} <ArrowRight size={16} />
        </button>
      )}
    </>
  );
}

/** Top-right of the overview: Settings (mobile has no Settings tab) and the + menu. */
function HeaderActions() {
  const t = useT();
  return (
    <>
      <LinkButton to="/settings" variant="gray" size="sm" className="h-9 w-9 rounded-full !px-0 md:hidden" aria-label={t('nav.settings')}><Gear size={19} /></LinkButton>
      <QuickAddMenu />
    </>
  );
}

export function Overview() {
  const t = useT();
  const db = useDB();
  const today = useToday();
  const ws = useStore((s) => s.workspace);
  const lang = useStore((s) => s.settings.lang);
  const lastExport = useStore((s) => s.settings.lastExportAt);
  const [sheet, setSheet] = useState<SheetState>(null);
  useTitle(t('ov.title'));

  const recordCount = db.forecasts.length + db.decisions.length + db.retrospectives.length;
  if (recordCount === 0) return <Welcome />;

  const open = db.forecasts.filter((f) => forecastStatus(f, today) === 'open').sort((a, b) => a.resolveBy.localeCompare(b.resolveBy));
  const overdue = db.forecasts.filter((f) => forecastStatus(f, today) === 'overdue').sort((a, b) => a.resolveBy.localeCompare(b.resolveBy));
  const [featured, ...rest] = open;
  const decisions = db.decisions
    .filter((d) => d.status !== 'closed')
    .sort((a, b) => Number(isReviewDue(b, today)) - Number(isReviewDue(a, today)) || b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 4);
  const results = db.forecasts
    .filter((f) => f.resolution)
    .sort((a, b) => b.resolution!.resolvedAt.localeCompare(a.resolution!.resolvedAt))
    .slice(0, 4);
  const backupAge = lastExport ? daysBetween(localDate(lastExport), today) : null;
  const close = () => setSheet(null);

  return (
    <>
      <PageHeader
        title={t('ov.title')}
        subtitle={longDate(today, lang)}
        actions={<HeaderActions />}
      />
      <div className="flex flex-col gap-10">
        {ws === 'real' && (backupAge === null || backupAge > 14) && (
          <Notice tone="warn">
            <span className="mr-2">{backupAge === null ? t('ov.backupNever') : t('ov.backupOld', { n: backupAge })}</span>
            <button className="font-semibold underline" onClick={exportBackupJSON}>{t('ov.backupNow')}</button>
          </Notice>
        )}

        {featured && <Featured f={featured} today={today} onRevise={() => setSheet({ kind: 'revise', f: featured })} />}

        {overdue.length > 0 && (
          <section aria-labelledby="ov-resolve">
            <SectionTitle id="ov-resolve">{t('ov.toResolve')} <span className="text-ink-3">{overdue.length}</span></SectionTitle>
            <div className="scroll-x -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
              {overdue.map((f) => <ResolveCard key={f.id} f={f} today={today} onResolve={() => setSheet({ kind: 'resolve', f })} />)}
            </div>
          </section>
        )}

        {rest.length > 0 && (
          <section aria-labelledby="ov-open">
            <SectionTitle id="ov-open" action={<Link to="/forecasts" className="text-[15px] text-accent-ink">{t('ov.seeAll')}</Link>}>{t('ov.inPlay')}</SectionTitle>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {rest.slice(0, 9).map((f) => <MarketCard key={f.id} f={f} today={today} />)}
            </div>
          </section>
        )}
        {open.length === 0 && overdue.length === 0 && (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface p-5 shadow-card">
            <span className="text-[15px] text-ink-2">{t('ov.noOpen')}</span>
            <LinkButton to="/forecasts/new" variant="tinted" size="sm">{t('fc.new')}</LinkButton>
          </div>
        )}

        {decisions.length > 0 && (
          <section aria-labelledby="ov-dc">
            <SectionTitle id="ov-dc" action={<Link to="/decisions" className="text-[15px] text-accent-ink">{t('ov.seeAll')}</Link>}>{t('ov.decisions')}</SectionTitle>
            <div className="grid gap-3 sm:grid-cols-2">
              {decisions.map((d) => <DecisionCard key={d.id} d={d} today={today} onCheckIn={() => setSheet({ kind: 'checkin', d })} />)}
            </div>
          </section>
        )}

        {results.length > 0 && (
          <section aria-labelledby="ov-results">
            <SectionTitle id="ov-results" action={<Link to="/insights" className="text-[15px] text-accent-ink">{t('nav.insights')}</Link>}>{t('ov.results')}</SectionTitle>
            <div className="grid gap-3 sm:grid-cols-2">
              {results.map((f) => <ResultCard key={f.id} f={f} reviewed={hasPostmortem(f.id, db.reviews)} onPostmortem={() => setSheet({ kind: 'postmortem', f })} />)}
            </div>
          </section>
        )}
      </div>

      {sheet?.kind === 'revise' && <ReviseSheet f={sheet.f} open onClose={close} />}
      {sheet?.kind === 'resolve' && <ResolveSheet f={sheet.f} open onClose={close} />}
      {sheet?.kind === 'postmortem' && <PostmortemSheet f={sheet.f} open onClose={close} />}
      {sheet?.kind === 'checkin' && <CheckInSheet d={sheet.d} open onClose={close} />}
    </>
  );
}
