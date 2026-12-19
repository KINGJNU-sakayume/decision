import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowDownRight, ArrowUpRight, ChevronRight, CircleCheck, Flame, Hourglass, Lightbulb, NotebookPen, Scale, Telescope, Trophy } from 'lucide-react';
import { bestCalls, calibrationStatements, decisionBiases, domainStrengths, longGame, longResolved, painfulMisses, rollingSkill, skillScore, type ExpectationGap, type Moment } from '../domain/insights';
import { brierScore, byDomain, byHorizon, calibrationBins, forecastCounts, hitRate, MIN_SAMPLE, overconfidence, scoredForecasts, type GroupStat, type ProbabilityMode } from '../domain/scoring';
import type { Forecast } from '../domain/schema';
import { fmtNum, fmtPct, fmtValue } from '../i18n/format';
import { marketSummary } from '../domain/market';
import { domainLabel, useT } from '../i18n/i18n';
import type { MessageKey } from '../i18n/messages';
import { useStore } from '../store/store';
import { CalibrationChart } from '../ui/charts/CalibrationChart';
import { ForecastSparkline, TrendLine } from '../ui/charts/Sparkline';
import { PostmortemSheet } from '../ui/forecastSheets';
import { useDB, useTitle, useToday } from '../ui/hooks';
import { fmtPts } from '../ui/market';
import { Sheet } from '../ui/Sheet';
import { Badge, Button, cx, Notice, PageHeader, SectionTitle, Segmented } from '../ui/ui';
import { deadlineText } from './common';

function skillSentence(t: ReturnType<typeof useT>, s: number) {
  const pct = Math.round(Math.abs(s) * 100);
  if (pct < 3) return t('in.skill.even');
  return s > 0 ? t('in.skill.better', { n: pct }) : t('in.skill.worse', { n: pct });
}

function GroupTable({ rows, label }: { rows: { key: string; label: string; s: GroupStat }[]; label: string }) {
  const t = useT();
  return (
    <table className="w-full text-[14px]">
      <thead className="text-left text-[12px] text-ink-2">
        <tr>
          <th className="py-1 pr-3 font-medium">{label}</th>
          <th className="py-1 pr-3 text-right font-medium">n</th>
          <th className="py-1 pr-3 text-right font-medium">{t('in.skillShort')}</th>
          <th className="py-1 pr-3 text-right font-medium">Brier</th>
          <th className="py-1 text-right font-medium">{t('pf.hitRate')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ key, label: l, s }) => (
          <tr key={key} className="tnum border-t border-line">
            <td className="py-2 pr-3">{l}</td>
            <td className="py-2 pr-3 text-right">{s.n}</td>
            <td className="py-2 pr-3 text-right">{s.brier !== null ? `${Math.round((1 - s.brier / 0.25) * 100)}%` : '–'}</td>
            <td className="py-2 pr-3 text-right text-ink-2">{fmtNum(s.brier)}</td>
            <td className="py-2 text-right">{fmtPct(s.hitRate)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DetailsSheet({ open, onClose, mode }: { open: boolean; onClose: () => void; mode: ProbabilityMode }) {
  const t = useT();
  const db = useDB();
  const today = useToday();
  const items = scoredForecasts(db.forecasts, { mode });
  const bins = calibrationBins(items);
  const counts = forecastCounts(db.forecasts, today);
  return (
    <Sheet open={open} onClose={onClose} title={t('in.details')} wide>
      <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-line text-center">
        {[[t('pf.brier'), fmtNum(brierScore(items))], [t('pf.hitRate'), fmtPct(hitRate(items).rate)], [t('pf.scored'), String(items.length)]].map(([k, v]) => (
          <div key={k} className="bg-surface px-2 py-3"><div className="tnum text-[20px] font-semibold">{v}</div><div className="text-[12px] text-ink-2">{k}</div></div>
        ))}
      </div>
      <p className="px-4 text-[12px] text-ink-2">{t('pf.brierHelp')} {t('in.skillHelp')}</p>
      <div className="rounded-xl bg-surface p-4">
        <div className="mb-1 text-[15px] font-semibold">{t('pf.calibration')}</div>
        <p className="mb-3 text-[13px] text-ink-2">{t('pf.calibrationHelp')}</p>
        {items.length ? <CalibrationChart bins={bins} xLabel={t('pf.predicted')} yLabel={t('pf.observed')} /> : <p className="text-[15px] text-ink-3">{t('pf.noData')}</p>}
        <table className="mt-3 w-full text-[13px]">
          <thead className="text-left text-[12px] text-ink-2"><tr><th className="py-1 font-medium">{t('pf.bin')}</th><th className="py-1 text-right font-medium">n</th><th className="py-1 text-right font-medium">{t('pf.predicted')}</th><th className="py-1 text-right font-medium">{t('pf.observed')}</th></tr></thead>
          <tbody>
            {bins.filter((b) => b.n > 0).map((b) => (
              <tr key={b.lo} className="tnum border-t border-line"><td className="py-1">{fmtPct(b.lo)}–{fmtPct(b.hi)}</td><td className="py-1 text-right">{b.n}</td><td className="py-1 text-right">{fmtPct(b.meanP, 1)}</td><td className="py-1 text-right">{fmtPct(b.observed, 1)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="rounded-xl bg-surface p-4">
        <div className="mb-2 text-[15px] font-semibold">{t('pf.byDomain')}</div>
        <GroupTable label={t('fc.domain')} rows={byDomain(items).map((s) => ({ key: s.key, label: domainLabel(t, s.key), s }))} />
      </div>
      <div className="rounded-xl bg-surface p-4">
        <div className="mb-2 text-[15px] font-semibold">{t('pf.byHorizon')}</div>
        <GroupTable label={t('in.horizon')} rows={byHorizon(items).map((s) => ({ key: s.key, label: t(`pf.horizon.${s.key}` as MessageKey), s }))} />
      </div>
      <p className="px-4 text-[12px] text-ink-2">{t('pf.excluded')}: {t('pf.excludedDetail', { a: counts.annulled, b: counts.ambiguous, c: counts.cancelled })} · {t('pf.compareLater')}</p>
    </Sheet>
  );
}

/** "믿음 → 결과" in big numbers: what you believed, where reality landed, coloured by right (green) / wrong (red). */
function BeliefDrop({ m, kind, mode }: { m: Moment; kind: 'best' | 'miss'; mode: ProbabilityMode }) {
  const t = useT();
  const f = m.forecast;
  const belief = Math.round(m.p * 100);
  const result = m.o * 100;
  const gap = Math.abs(result - belief);
  const revisions = f.revisions.length - 1;
  // show the probability the toggle is NOT using, so both ends of the forecast are visible
  const other = Math.round((mode === 'final' ? f.revisions[0]! : f.revisions[f.revisions.length - 1]!).probability * 100);
  const Arrow = result > belief ? ArrowUpRight : ArrowDownRight;
  const tone = kind === 'best' ? 'text-good' : 'text-bad';
  return (
    <div
      className="flex items-end gap-2.5"
      role="img"
      aria-label={t('in.beliefAria', { b: belief, r: result, gap: t(kind === 'best' ? 'in.gapHit' : 'in.gapMiss', { n: gap }) })}
    >
      <span className="tnum text-[30px] leading-none font-extrabold tracking-tight" aria-hidden>{belief}<span className="text-[15px] text-ink-2">%</span></span>
      <Arrow size={24} strokeWidth={2.6} className={cx('mb-0.5 shrink-0', tone)} aria-hidden />
      <span className={cx('tnum text-[30px] leading-none font-extrabold tracking-tight', tone)} aria-hidden>{result}<span className="text-[15px]">%</span></span>
      <span className="ml-auto text-right text-[12px] leading-snug text-ink-2" aria-hidden>
        {t('in.beliefToResult')}
        <br />
        {revisions === 0
          ? t('in.noRev')
          : `${t(mode === 'final' ? 'in.firstN' : 'in.lastN', { p: other })} · ${t('in.revN', { n: revisions })}`}
      </span>
    </div>
  );
}

function MomentCard({ m, kind, mode, onReview, lesson }: { m: Moment; kind: 'best' | 'miss'; mode: ProbabilityMode; onReview: () => void; lesson?: string }) {
  const t = useT();
  const f = m.forecast;
  const Icon = kind === 'best' ? Trophy : Flame;
  return (
    <article className="relative flex w-[290px] shrink-0 flex-col rounded-2xl bg-surface p-4 shadow-card md:w-auto">
      <div className="mb-2 flex items-center gap-2">
        <Icon size={18} strokeWidth={2.4} aria-hidden className={kind === 'best' ? 'text-[var(--gold)]' : 'text-bad'} />
        <span className="text-[12px] text-ink-2">{domainLabel(t, f.domain)} · <span className="tnum">{f.resolution!.resolvedAt.slice(0, 10)}</span></span>
      </div>
      <Link to={`/forecasts/${f.id}`} className="line-clamp-3 text-[15px] leading-snug font-semibold after:absolute after:inset-0">{f.statement}</Link>
      <p className="mt-2 text-[14px] text-ink-2">
        {t(kind === 'best' ? (m.o === 1 ? 'in.best.yes' : 'in.best.no') : m.o === 1 ? 'in.miss.yes' : 'in.miss.no', { p: fmtPct(m.p) })}
      </p>
      <div className="my-3.5"><BeliefDrop m={m} kind={kind} mode={mode} /></div>
      <div className="relative z-10 mt-auto">
        {m.reviewed ? (
          <div className="flex items-start gap-1.5 text-[13px] text-accent-ink">
            <CircleCheck size={16} className="mt-px shrink-0" />
            <span className="line-clamp-2">{lesson ? lesson : t('ov.reviewed')}</span>
          </div>
        ) : (
          <Button size="sm" variant={kind === 'miss' ? 'filled' : 'tinted'} onClick={onReview}>
            <NotebookPen size={14} /> {kind === 'miss' ? t('pm.missPrompt') : t('pm.bestPrompt')}
          </Button>
        )}
      </div>
    </article>
  );
}

function LongRow({ f, elapsed, total, remaining, progress, revisions }: { f: Forecast; elapsed: number; total: number; remaining: number; progress: number; revisions: number }) {
  const t = useT();
  const today = useToday();
  const p = f.revisions[f.revisions.length - 1]!.probability;
  return (
    <li className="relative flex items-center gap-4 px-4 py-3.5 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-line last:after:hidden">
      <div className="min-w-0 flex-1">
        <Link to={`/forecasts/${f.id}`} className="line-clamp-2 text-[15px] leading-snug font-medium after:absolute after:inset-0">{f.statement}</Link>
        <div className="mt-2 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-fill" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={t('in.elapsed')}>
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(2, progress * 100)}%` }} />
          </div>
          <span className="tnum shrink-0 text-[12px] text-ink-2">{t('in.dayOf', { n: elapsed, total })}</span>
        </div>
        <div className="mt-1 text-[12px] text-ink-2">{deadlineText(t, f, today)}{revisions > 0 && ` · ${t('fc.revisionsN', { n: revisions })}`}{remaining > 365 && ` · ${t('in.overAYear')}`}</div>
      </div>
      <div className="hidden w-24 sm:block"><ForecastSparkline forecast={f} today={today} height={32} area={false} /></div>
      <div className="tnum w-12 shrink-0 text-right text-[19px] font-bold">{Math.round(p * 100)}<span className="text-[12px] text-ink-2">%</span></div>
      <ChevronRight size={18} className="-mr-1 shrink-0 text-ink-3" aria-hidden />
    </li>
  );
}

/** "18% above expected" / "1 pt below" / "as expected" (a gap that rounds to zero is a match, not a miss). */
function GapLabel({ g }: { g: ExpectationGap }) {
  const t = useT();
  const n = g.kind === 'number' ? Math.round(Math.abs(g.gap) * 100) : Math.round(Math.abs(g.gap) * 10) / 10;
  if (n === 0) return <div className="text-[12px] font-semibold text-good">{t('in.gapSame')}</div>;
  const more = g.gap > 0;
  const key = g.kind === 'number' ? (more ? 'in.gapMore' : 'in.gapLess') : more ? 'in.gapPtsMore' : 'in.gapPtsLess';
  return <div className={cx('tnum text-[12px] font-semibold', more ? 'text-warn-ink' : 'text-accent-ink')}>{t(key, { n })}</div>;
}

export function Insights() {
  const t = useT();
  const db = useDB();
  const today = useToday();
  const integrity = useStore((s) => s.integrity);
  const [mode, setMode] = useState<ProbabilityMode>('final');
  const [details, setDetails] = useState(false);
  const [pm, setPm] = useState<Forecast | null>(null);
  useTitle(t('in.title'));

  const items = useMemo(() => scoredForecasts(db.forecasts, { mode }), [db.forecasts, mode]);
  const skill = skillScore(items);
  const trend = useMemo(() => rollingSkill(db.forecasts, mode), [db.forecasts, mode]);
  const oc = overconfidence(items);
  const hr = hitRate(items);
  const best = bestCalls(db.forecasts, db.reviews, mode).slice(0, 6);
  const misses = painfulMisses(db.forecasts, db.reviews, mode);
  const reviewedMisses = misses.filter((m) => m.reviewed).length;
  const longs = longGame(db.forecasts, today);
  const oldest = [...longs].sort((a, b) => b.elapsedDays - a.elapsedDays)[0];
  const longDone = longResolved(db.forecasts, db.reviews, mode);
  const longHits = longDone.filter((m) => m.correct).length;
  const calib = calibrationStatements(items).slice(0, 3);
  const domains = domainStrengths(items);
  const gaps = decisionBiases(db.decisions).slice(0, 4);
  const lessonOf = (fid: string) => {
    const rv = db.reviews.filter((r) => r.targetId === fid && r.author.kind === 'user').at(-1);
    return rv?.structured?.lessons[0] || rv?.structured?.summary || rv?.body || undefined;
  };
  const small = items.length < MIN_SAMPLE;
  const market = useMemo(() => marketSummary(db.forecasts), [db.forecasts]);
  const hasMarket = db.forecasts.some((f) => f.aiQuotes.length > 0);

  return (
    <>
      <PageHeader title={t('in.title')} subtitle={t('in.subtitle')} />
      <div className="flex flex-col gap-10">
        {integrity.size > 0 && <Notice tone="warn">{t('pf.integrity', { n: integrity.size })}</Notice>}

        {/* Hero: one number, in words */}
        <section className="rounded-2xl bg-surface p-5 shadow-card md:p-6" aria-label={t('in.judgment')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13px] font-semibold tracking-wide text-ink-2 uppercase">{t('in.judgment')}</span>
            <Segmented label={t('pf.mode')} value={mode} onChange={setMode} options={[{ value: 'final', label: t('pf.mode.final') }, { value: 'initial', label: t('pf.mode.initial') }]} />
          </div>
          {skill === null ? (
            <div className="mt-3">
              <p className="text-[24px] leading-snug font-bold tracking-tight">{t('in.waiting')}</p>
              <p className="mt-1 text-[15px] text-ink-2">{t('in.waitingBody')}</p>
            </div>
          ) : (
            <div className="mt-3 grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-end">
              <div>
                <p className={cx('text-[28px] leading-tight font-bold tracking-tight md:text-[32px]', small && 'text-ink-2')}>{skillSentence(t, skill)}</p>
                <p className="mt-2 text-[15px] text-ink-2">
                  {t('in.sub', { n: items.length, hit: fmtPct(hr.rate) })}
                  {oc !== null && ` · ${Math.abs(oc) < 0.05 ? t('in.oc.ok') : oc > 0 ? t('in.oc.over', { n: Math.round(oc * 100) }) : t('in.oc.under', { n: Math.round(-oc * 100) })}`}
                </p>
                {small && (
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-[12px] text-ink-2"><span>{t('in.early')}</span><span className="tnum">{items.length}/{MIN_SAMPLE}</span></div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-fill"><div className="h-full rounded-full bg-warn" style={{ width: `${(items.length / MIN_SAMPLE) * 100}%` }} /></div>
                  </div>
                )}
              </div>
              {trend.length > 1 && (
                <div>
                  <TrendLine values={trend.map((p) => p.skill)} min={Math.min(-0.5, ...trend.map((p) => p.skill))} max={1} baseline={0} height={64} />
                  <div className="mt-1 flex justify-between text-[11px] text-ink-2"><span>{t('in.trendStart')}</span><span>{t('in.trendHelp')}</span></div>
                </div>
              )}
            </div>
          )}
          <div className="mt-4 border-t border-line pt-3">
            <button type="button" onClick={() => setDetails(true)} className="flex w-full items-center justify-between text-[15px] text-accent-ink">
              {t('in.details')} <ChevronRight size={18} />
            </button>
          </div>
        </section>

        {/* AI market: did trading against the AI price beat it? */}
        {hasMarket && (
          <section aria-labelledby="in-market">
            <SectionTitle id="in-market">{t('mk.edge')}</SectionTitle>
            {market.markets.length === 0 ? (
              <p className="rounded-2xl bg-surface p-5 text-[15px] text-ink-2 shadow-card">{t('mk.edgeEmpty')}</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                <div className="rounded-2xl bg-surface p-5 shadow-card">
                  <p className={cx('tnum text-[32px] leading-tight font-bold tracking-tight', market.points >= 0 ? 'text-good' : 'text-bad')}>{t('mk.edgePts', { n: fmtPts(market.points) })}</p>
                  <p className="mt-1 text-[15px] text-ink-2">{t('mk.edgeSub', { n: market.markets.length, t: market.traded, w: market.wins })}</p>
                  {market.myBrier !== null && market.aiBrier !== null && (
                    <p className="tnum mt-3 text-[14px]">{t('mk.brier', { me: market.myBrier.toFixed(3), ai: market.aiBrier.toFixed(3) })}</p>
                  )}
                  <p className="mt-3 text-[12px] leading-snug text-ink-2">{t('mk.edgeHelp')}</p>
                </div>
                <ul className="overflow-hidden rounded-2xl bg-surface shadow-card">
                  {[...market.markets].sort((a, b) => Math.abs(b.points) - Math.abs(a.points)).slice(0, 6).map((m) => (
                    <li key={m.forecast.id} className="relative after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-line last:after:hidden">
                      <Link to={`/forecasts/${m.forecast.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-fill/60">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[15px]">{m.forecast.statement}</div>
                          <div className="tnum text-[12px] text-ink-2">{t('mk.ai')} {fmtPct(m.ai)} · {t('mk.me')} {fmtPct(m.me)} · {t(`fc.outcomeShort.${m.o ? 'yes' : 'no'}`)}</div>
                        </div>
                        <span className={cx('tnum shrink-0 text-[15px] font-bold', m.points > 0.5 ? 'text-good' : m.points < -0.5 ? 'text-bad' : 'text-ink-2')}>{fmtPts(m.points)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* Painful misses first: that's where the learning is */}
        <section aria-labelledby="in-miss">
          <SectionTitle id="in-miss">{t('in.misses')}</SectionTitle>
          {misses.length === 0 ? (
            <p className="rounded-2xl bg-surface p-5 text-[15px] text-ink-2 shadow-card">{t('in.noMisses')}</p>
          ) : (
            <>
              <div className="mb-3 flex items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-fill" role="progressbar" aria-valuenow={reviewedMisses} aria-valuemin={0} aria-valuemax={misses.length} aria-label={t('in.missProgress', { n: misses.length, m: reviewedMisses })}>
                  <div className="h-full rounded-full bg-good-fill transition-all" style={{ width: `${(reviewedMisses / misses.length) * 100}%` }} />
                </div>
                <span className="shrink-0 text-[13px] text-ink-2">{t('in.missProgress', { n: misses.length, m: reviewedMisses })}</span>
              </div>
              <div className="scroll-x -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
                {misses.slice(0, 6).map((m) => <MomentCard key={m.forecast.id} m={m} kind="miss" mode={mode} lesson={lessonOf(m.forecast.id)} onReview={() => setPm(m.forecast)} />)}
              </div>
            </>
          )}
        </section>

        <section aria-labelledby="in-best">
          <SectionTitle id="in-best">{t('in.best')}</SectionTitle>
          {best.length === 0 ? (
            <p className="rounded-2xl bg-surface p-5 text-[15px] text-ink-2 shadow-card">{t('in.noBest')}</p>
          ) : (
            <div className="scroll-x -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
              {best.map((m) => <MomentCard key={m.forecast.id} m={m} kind="best" mode={mode} lesson={lessonOf(m.forecast.id)} onReview={() => setPm(m.forecast)} />)}
            </div>
          )}
        </section>

        <section aria-labelledby="in-long">
          <SectionTitle id="in-long">{t('in.long')}</SectionTitle>
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <div className="flex flex-col gap-3">
              {oldest && (
                <Link to={`/forecasts/${oldest.forecast.id}`} className="press flex flex-col rounded-2xl bg-gradient-to-br from-[#5e5ce6] to-[#3634a3] p-5 text-white shadow-card">
                  <span className="flex items-center gap-1.5 text-[12px] font-semibold tracking-wide uppercase opacity-80"><Hourglass size={14} /> {t('in.oldest')}</span>
                  <span className="tnum mt-2 text-[34px] leading-none font-bold">{t('in.daysN', { n: oldest.elapsedDays })}</span>
                  <span className="mt-2 line-clamp-2 text-[15px] font-medium opacity-95">{oldest.forecast.statement}</span>
                </Link>
              )}
              <div className="rounded-2xl bg-surface p-5 shadow-card">
                <span className="flex items-center gap-1.5 text-[12px] font-semibold tracking-wide text-ink-2 uppercase"><Telescope size={14} /> {t('in.longRecord')}</span>
                {longDone.length ? (
                  <>
                    <span className="tnum mt-2 block text-[28px] font-bold">{longHits}<span className="text-[17px] text-ink-2"> / {longDone.length}</span></span>
                    <span className="text-[13px] text-ink-2">{t('in.longRecordHelp')}</span>
                  </>
                ) : <p className="mt-2 text-[14px] text-ink-2">{t('in.longRecordNone')}</p>}
              </div>
            </div>
            {longs.length === 0 ? (
              <p className="rounded-2xl bg-surface p-5 text-[15px] text-ink-2 shadow-card">{t('in.noLong')}</p>
            ) : (
              <ul className="overflow-hidden rounded-2xl bg-surface shadow-card">
                {longs.slice(0, 8).map((l) => <LongRow key={l.forecast.id} f={l.forecast} elapsed={l.elapsedDays} total={l.totalDays} remaining={l.remainingDays} progress={l.progress} revisions={l.revisions} />)}
              </ul>
            )}
          </div>
        </section>

        {(calib.length > 0 || domains.length > 0) && (
          <section aria-labelledby="in-sense">
            <SectionTitle id="in-sense">{t('in.sense')}</SectionTitle>
            <div className="grid gap-3 md:grid-cols-2">
              {calib.map((c) => {
                const over = c.said > 0.5 ? c.happened < c.said - 0.1 : c.happened > c.said + 0.1;
                return (
                  <div key={c.said} className="rounded-2xl bg-surface p-5 shadow-card">
                    <p className="text-[17px] leading-snug font-semibold">{t('in.calib', { said: fmtPct(c.said), happened: fmtPct(c.happened) })}</p>
                    <div className="mt-3 flex flex-col gap-1.5" aria-hidden>
                      <div className="flex items-center gap-2 text-[12px] text-ink-2"><span className="w-14">{t('in.said')}</span><div className="h-2 flex-1 rounded-full bg-fill"><div className="h-full rounded-full bg-ink-3" style={{ width: `${c.said * 100}%` }} /></div></div>
                      <div className="flex items-center gap-2 text-[12px] text-ink-2"><span className="w-14">{t('in.happened')}</span><div className="h-2 flex-1 rounded-full bg-fill"><div className="h-full rounded-full bg-accent" style={{ width: `${c.happened * 100}%` }} /></div></div>
                    </div>
                    <p className="mt-2 text-[13px] text-ink-2">n={c.n} · {Math.abs(c.gap) < 0.1 ? t('in.calibOk') : over ? t('in.calibOver') : t('in.calibUnder')}</p>
                  </div>
                );
              })}
              {domains.length > 0 && (
                <div className="rounded-2xl bg-surface p-5 shadow-card">
                  <p className="mb-3 text-[15px] font-semibold">{t('in.domains')}</p>
                  <div className="flex flex-col gap-2">
                    {domains.map((d) => (
                      <div key={d.domain} className="flex items-center gap-2 text-[14px]">
                        <span className="w-24 shrink-0 truncate">{domainLabel(t, d.domain)}</span>
                        <div className="relative h-2 flex-1 rounded-full bg-fill">
                          <div className="absolute top-0 left-1/2 h-full w-px bg-line-strong" />
                          <div className={cx('absolute top-0 h-full rounded-full', d.skill >= 0 ? 'left-1/2 bg-good-fill' : 'right-1/2 bg-bad-fill')} style={{ width: `${Math.min(50, Math.abs(d.skill) * 50)}%` }} />
                        </div>
                        <span className="tnum w-12 shrink-0 text-right text-[12px] text-ink-2">{d.skill > 0 ? '+' : ''}{Math.round(d.skill * 100)}%</span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-[12px] text-ink-2">{t('in.domainsHelp')}</p>
                </div>
              )}
            </div>
          </section>
        )}

        {gaps.length > 0 && (
          <section aria-labelledby="in-dc">
            <SectionTitle id="in-dc">{t('in.decisionHabits')}</SectionTitle>
            <ul className="overflow-hidden rounded-2xl bg-surface shadow-card">
              {gaps.map((g) => (
                <li key={`${g.decisionId}-${g.metric}`} className="relative flex items-center gap-3 px-4 py-3.5 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-line last:after:hidden">
                  <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center text-good-fill"><Scale size={20} strokeWidth={2.4} aria-hidden /></span>
                  <div className="min-w-0 flex-1">
                    <Link to={`/decisions/${g.decisionId}`} className="text-[15px] font-medium after:absolute after:inset-0">{g.metric}</Link>
                    <div className="truncate text-[12px] text-ink-2">{g.decisionTitle}</div>
                  </div>
                  <div className="text-right">
                    <div className="tnum text-[14px]"><span className="text-ink-2">{fmtValue(g.expected, g.unit)}</span> → <span className="font-semibold">{fmtValue(g.actual, g.unit)}</span></div>
                    <GapLabel g={g} />
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-2 flex items-start gap-1.5 px-4 text-[12px] text-ink-2"><Lightbulb size={13} className="mt-px shrink-0" /> {t('in.decisionHabitsHelp')}</p>
          </section>
        )}

        <p className="px-1 text-[12px] text-ink-2">
          <Badge>{t('in.why')}</Badge> {t('in.whyBody')}
        </p>
      </div>
      <DetailsSheet open={details} onClose={() => setDetails(false)} mode={mode} />
      {pm && <PostmortemSheet f={db.forecasts.find((x) => x.id === pm.id) ?? pm} open onClose={() => setPm(null)} />}
    </>
  );
}
