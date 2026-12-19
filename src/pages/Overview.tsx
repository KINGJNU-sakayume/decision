import { lazy, Suspense, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowRight, CircleCheck, History, NotebookPen, Scale, Sparkles, Target, TrendingDown, TrendingUp } from 'lucide-react';
import { isReviewDue, predictionRows } from '../domain/decision';
import { currentProbability, forecastStatus } from '../domain/forecast';
import { hasPostmortem } from '../domain/insights';
import { awaitingTrade, latestQuote } from '../domain/market';
import { probabilityAt } from '../domain/scoring';
import type { Decision, Forecast } from '../domain/schema';
import { daysBetween, localDate } from '../domain/util';
import { fmtPct, fmtValue } from '../i18n/format';
import { domainLabel, useT } from '../i18n/i18n';
import { store, useStore } from '../store/store';
import { useDB, useTitle, useToday } from '../ui/hooks';
import { useTrade, VsAi } from '../ui/market';
import { Badge, Button, cx, ErrorText, LinkButton, Notice, PageHeader, SectionTitle } from '../ui/ui';
import { criteriaSummary, FeaturedCarousel, ForecastCard, OptionOdds, Thumb, type FeaturedItem } from './cards';
import { deadlineText, DecisionStatus, longDate } from './common';

// Sheets are fetched the first time one opens (they are not needed to paint the overview).
const ReviseSheet = lazy(() => import('../ui/forecastSheets').then((m) => ({ default: m.ReviseSheet })));
const ResolveSheet = lazy(() => import('../ui/forecastSheets').then((m) => ({ default: m.ResolveSheet })));
const PostmortemSheet = lazy(() => import('../ui/forecastSheets').then((m) => ({ default: m.PostmortemSheet })));
const TradeSheet = lazy(() => import('../ui/marketSheets').then((m) => ({ default: m.TradeSheet })));
const QuoteSheet = lazy(() => import('../ui/marketSheets').then((m) => ({ default: m.QuoteSheet })));
const CheckInSheet = lazy(() => import('../ui/decisionSheets').then((m) => ({ default: m.CheckInSheet })));

type SheetState =
  | { kind: 'revise' | 'resolve' | 'postmortem'; f: Forecast }
  | { kind: 'checkin'; d: Decision }
  | { kind: 'trade'; f: Forecast }
  | { kind: 'quote' }
  | null;

function ResolveCard({ f, today, onResolve }: { f: Forecast; today: string; onResolve: () => void }) {
  const t = useT();
  return (
    <article className="relative flex w-[280px] shrink-0 flex-col gap-3 rounded-2xl bg-surface p-4 shadow-card">
      <div className="flex items-start gap-3">
        <Thumb f={f} image size={36} />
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
  const rows = predictionRows(d).filter((r) => r.actual !== null && r.prediction.kind !== 'text').slice(0, 3);
  return (
    <article className="relative flex min-w-0 flex-col rounded-2xl bg-surface p-5 shadow-card md:p-6">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <DecisionStatus d={d} />
        {due && <Badge tone="warn">{t('ov.reviewDue')}</Badge>}
        {d.status === 'decided' && d.nextReviewAt && !due && <span className="tnum text-[12px] text-ink-2">{t('dc.nextReview')} {d.nextReviewAt.slice(5)}</span>}
      </div>
      <h3 className="mb-3 text-[20px] leading-snug font-extrabold tracking-tight">
        <Link to={`/decisions/${d.id}`} className="after:absolute after:inset-0">{d.title}</Link>
      </h3>
      {d.status === 'draft' ? (
        <OptionOdds d={d} limit={4} footer={criteriaSummary(t, d)} />
      ) : (
        <>
          <p className="mb-2 text-[14px] text-ink-2">✓ <span className="font-medium text-ink">{chosen?.label}</span> · {t('dc.dayN', { n: Math.max(0, daysBetween(localDate(d.decidedAt!), today)) })}</p>
          {rows.length > 0 && (
            <ul>
              {rows.map((r) => {
                const gap = r.diff !== null && typeof r.prediction.expected === 'number' && r.prediction.kind === 'number' && r.prediction.expected !== 0 ? Math.round((r.diff / Math.abs(r.prediction.expected)) * 100) : null;
                const up = (r.diff ?? 0) > 0;
                return (
                  <li key={r.prediction.id} className="grid grid-cols-[minmax(0,1fr)_auto_64px] items-center gap-3 border-t border-line py-2.5 text-[15px]">
                    <span className="min-w-0 truncate">{r.prediction.metric}</span>
                    <span className="tnum"><span className="text-ink-2">{fmtValue(r.prediction.expected, r.prediction.unit)}</span> → <span className="font-semibold">{fmtValue(r.actual, r.prediction.unit)}</span></span>
                    <span className={cx('tnum justify-self-end text-[14px] font-bold', r.diff === 0 ? 'text-good' : up ? 'text-warn-ink' : 'text-accent-ink')}>
                      {gap !== null ? `${gap > 0 ? '+' : ''}${gap}%` : r.diff !== null ? `${r.diff > 0 ? '+' : ''}${r.diff}` : ''}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {due && (
        <div className="relative z-10 mt-3">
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
      <Thumb f={f} image size={40} />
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

/** AI market triage: one tap per card — buy a little Yes, agree, or buy a little No. */
function MarketCard({ f, onTrade, onTraded, onSkip }: { f: Forecast; onTrade: () => void; onTraded: () => void; onSkip: () => void }) {
  const t = useT();
  const [run, error] = useTrade();
  const trade = (...args: Parameters<typeof run>) => {
    if (run(...args)) onTraded();
  };
  const q = latestQuote(f)!;
  return (
    <article className="relative flex w-[300px] shrink-0 flex-col gap-3 rounded-2xl bg-surface p-4 shadow-card">
      <div className="flex items-start gap-3">
        <Thumb f={f} image size={36} />
        <Link to={`/forecasts/${f.id}`} className="line-clamp-2 min-w-0 flex-1 text-[15px] leading-snug font-semibold">{f.statement}</Link>
      </div>
      <div className="flex items-end justify-between gap-2">
        <div>
          <div className="flex items-center gap-1 text-[12px] font-semibold text-ink-2"><Sparkles size={12} /> {t('mk.aiPrice')}</div>
          <div className="tnum text-[30px] leading-none font-extrabold tracking-tight">{Math.round(q.probability * 100)}<span className="text-[15px] text-ink-2">%</span></div>
        </div>
        <div className="text-right text-[12px] text-ink-2">
          <div>{t('mk.myPrice')} <span className="tnum font-semibold text-ink">{fmtPct(currentProbability(f))}</span></div>
          <VsAi f={f} />
        </div>
      </div>
      {q.note && <p className="line-clamp-2 text-[13px] leading-snug text-ink-2">{q.note}</p>}
      <div className="mt-auto grid grid-cols-3 gap-2">
        <button type="button" onClick={() => trade(f, 'no')} className="press flex h-10 items-center justify-center gap-1 rounded-xl bg-bad/12 text-[14px] font-bold text-bad"><TrendingDown size={16} /> No</button>
        <button type="button" onClick={() => trade(f, 'agree')} className="press h-10 rounded-xl bg-fill text-[14px] font-semibold">{t('mk.agree')}</button>
        <button type="button" onClick={() => trade(f, 'yes')} className="press flex h-10 items-center justify-center gap-1 rounded-xl bg-good/12 text-[14px] font-bold text-good"><TrendingUp size={16} /> Yes</button>
      </div>
      <div className="flex items-center justify-between text-[13px]">
        <button type="button" onClick={() => { onTraded(); onTrade(); }} className="font-medium text-accent-ink">{t('mk.trade')}…</button>
        <button type="button" onClick={onSkip} className="text-ink-2">{t('mk.skip')}</button>
      </div>
      <ErrorText>{error}</ErrorText>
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
      <PageHeader title={t('ov.welcome')} />
      <p className="mb-6 max-w-2xl text-[17px] leading-relaxed text-ink-2">{t('ov.welcomeBody')}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {tiles.map((x) => (
          <Link key={x.to} to={x.to} className="press flex flex-col gap-3 rounded-2xl bg-surface p-5 shadow-card hover:shadow-pop">
            <x.icon size={28} strokeWidth={2.4} style={{ color: x.color }} aria-hidden />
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

export function Overview() {
  const t = useT();
  const db = useDB();
  const today = useToday();
  const ws = useStore((s) => s.workspace);
  const lang = useStore((s) => s.settings.lang);
  const lastExport = useStore((s) => s.settings.lastExportAt);
  const [params] = useSearchParams();
  const domain = params.get('d') ?? '';
  const [sheet, setSheet] = useState<SheetState>(null);
  // AI prices answered or skipped during this visit (skips stay hidden until the next visit)
  const [skipped, setSkipped] = useState<string[]>([]);
  const [answered, setAnswered] = useState(false);
  useTitle(t('ov.title'));

  const recordCount = db.forecasts.length + db.decisions.length + db.retrospectives.length;
  if (recordCount === 0) return <Welcome />;

  const forecasts = domain ? db.forecasts.filter((f) => f.domain === domain) : db.forecasts;
  const open = forecasts.filter((f) => forecastStatus(f, today) === 'open').sort((a, b) => a.resolveBy.localeCompare(b.resolveBy));
  const overdue = forecasts.filter((f) => forecastStatus(f, today) === 'overdue').sort((a, b) => a.resolveBy.localeCompare(b.resolveBy));
  // AI prices waiting for an answer: biggest disagreement first
  const gap = (f: Forecast) => Math.abs(latestQuote(f)!.probability - currentProbability(f));
  const queue = open.filter((f) => awaitingTrade(f) && !skipped.includes(f.id)).sort((a, b) => gap(b) - gap(a));
  const showQueue = queue.length > 0 || answered || skipped.length > 0;
  const lastRevised = (f: Forecast) => f.revisions[f.revisions.length - 1]!.at;

  // Featured: the next deadline, the most recently revised, and the oldest overdue (deduplicated).
  const featured: FeaturedItem[] = [];
  const push = (f: Forecast | undefined, reason: string) => {
    if (f && !featured.some((x) => x.f.id === f.id)) featured.push({ f, reason });
  };
  push(open[0], t('ov.reasonSoon'));
  push([...open].filter((f) => f.revisions.length > 1).sort((a, b) => lastRevised(b).localeCompare(lastRevised(a)))[0], t('ov.reasonRecent'));
  push(overdue[0], t('ov.reasonOverdue'));
  // the grid previews every open forecast (featured ones included), up to two rows of four
  const grid = open.slice(0, 8);

  const decisions = db.decisions
    .filter((d) => d.status !== 'closed')
    .sort((a, b) => Number(isReviewDue(b, today)) - Number(isReviewDue(a, today)) || b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 4);
  const results = forecasts
    .filter((f) => f.resolution)
    .sort((a, b) => b.resolution!.resolvedAt.localeCompare(a.resolution!.resolvedAt))
    .slice(0, 4);
  const backupAge = lastExport ? daysBetween(localDate(lastExport), today) : null;
  const close = () => setSheet(null);
  const seeAll = (to: string, label = t('ov.seeAll')) => <Link to={to} className="text-[15px] text-accent-ink">{label}</Link>;

  return (
    <>
      <PageHeader title={t('ov.title')} subtitle={domain ? t('ov.filtered', { d: domainLabel(t, domain) }) : longDate(today, lang)} />
      <div className="flex flex-col gap-10">
        {ws === 'real' && (backupAge === null || backupAge > 14) && (
          <Notice tone="warn">
            <span className="mr-2">{backupAge === null ? t('ov.backupNever') : t('ov.backupOld', { n: backupAge })}</span>
            <button className="font-semibold underline" onClick={() => void import('../ui/exportActions').then((m) => m.exportBackupJSON())}>{t('ov.backupNow')}</button>
          </Notice>
        )}

        {showQueue && (
          <section aria-labelledby="ov-market">
            <SectionTitle id="ov-market" action={<button type="button" onClick={() => setSheet({ kind: 'quote' })} className="text-[15px] text-accent-ink">{t('mk.refresh')}</button>}>
              {t('mk.queue')} <span className="text-ink-3">{queue.length}</span>
            </SectionTitle>
            {queue.length === 0 ? (
              <p className="rounded-2xl bg-surface p-5 text-[15px] text-ink-2 shadow-card">{t('mk.queueDone')}</p>
            ) : (
              <>
                <p className="-mt-1 mb-3 text-[14px] text-ink-2">{t('mk.queueHelp')}</p>
                <div className="scroll-x -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
                  {queue.map((f) => <MarketCard key={f.id} f={f} onTrade={() => setSheet({ kind: 'trade', f })} onTraded={() => setAnswered(true)} onSkip={() => setSkipped((x) => [...x, f.id])} />)}
                </div>
              </>
            )}
          </section>
        )}

        {featured.length > 0 && (
          <FeaturedCarousel items={featured} today={today} image onRevise={(f) => setSheet({ kind: 'revise', f })} onResolve={(f) => setSheet({ kind: 'resolve', f })} />
        )}

        {overdue.length > 0 && (
          <section aria-labelledby="ov-resolve">
            <SectionTitle id="ov-resolve">{t('ov.toResolve')} <span className="text-ink-3">{overdue.length}</span></SectionTitle>
            <div className="scroll-x -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
              {overdue.map((f) => <ResolveCard key={f.id} f={f} today={today} onResolve={() => setSheet({ kind: 'resolve', f })} />)}
            </div>
          </section>
        )}

        {grid.length > 0 && (
          <section aria-labelledby="ov-open">
            <SectionTitle
              id="ov-open"
              action={
                <span className="flex items-center gap-4">
                  {!showQueue && <button type="button" onClick={() => setSheet({ kind: 'quote' })} className="inline-flex items-center gap-1 text-[15px] text-accent-ink"><Sparkles size={15} /> {t('mk.refresh')}</button>}
                  {seeAll(domain ? `/forecasts?d=${domain}` : '/forecasts')}
                </span>
              }
            >
              {t('ov.inPlay')}
            </SectionTitle>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {grid.map((f) => <ForecastCard key={f.id} f={f} today={today} image />)}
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
            <SectionTitle id="ov-dc" action={seeAll('/decisions')}>{t('ov.decisions')}</SectionTitle>
            <div className="grid gap-3 md:grid-cols-2">
              {decisions.map((d) => <DecisionCard key={d.id} d={d} today={today} onCheckIn={() => setSheet({ kind: 'checkin', d })} />)}
            </div>
          </section>
        )}

        {results.length > 0 && (
          <section aria-labelledby="ov-results">
            <SectionTitle id="ov-results" action={seeAll('/insights', t('nav.insights'))}>{t('ov.results')}</SectionTitle>
            <div className="grid gap-3 sm:grid-cols-2">
              {results.map((f) => <ResultCard key={f.id} f={f} reviewed={hasPostmortem(f.id, db.reviews)} onPostmortem={() => setSheet({ kind: 'postmortem', f })} />)}
            </div>
          </section>
        )}
      </div>

      <Suspense fallback={null}>
        {sheet?.kind === 'revise' && <ReviseSheet f={sheet.f} open onClose={close} />}
        {sheet?.kind === 'resolve' && <ResolveSheet f={sheet.f} open onClose={close} />}
        {sheet?.kind === 'postmortem' && <PostmortemSheet f={sheet.f} open onClose={close} />}
        {sheet?.kind === 'checkin' && <CheckInSheet d={sheet.d} open onClose={close} />}
        {sheet?.kind === 'trade' && <TradeSheet f={db.forecasts.find((x) => x.id === sheet.f.id) ?? sheet.f} open onClose={close} />}
        {sheet?.kind === 'quote' && <QuoteSheet open onClose={close} />}
      </Suspense>
    </>
  );
}
