import { useParams } from 'react-router';
import { ArrowLeftRight, Ban, CircleCheck, Ellipsis, Flag, History, Image, MessageSquareText, NotebookPen, Pencil, Sparkles, Tag, TriangleAlert } from 'lucide-react';
import { currentProbability, forecastStatus, initialProbability } from '../domain/forecast';
import { hasPostmortem } from '../domain/insights';
import { latestQuote, marketResult } from '../domain/market';
import { probabilityAt } from '../domain/scoring';
import { fmtDate, fmtDateTime, fmtPct } from '../i18n/format';
import { domainLabel, useT } from '../i18n/i18n';
import { useStore } from '../store/store';
import { ProbabilityTimeline } from '../ui/charts/ProbabilityTimeline';
import { CancelSheet, ClassifySheet, ClarificationsSheet, ClarifySheet, CoverSheet, HistorySheet, PostmortemSheet, ResolveSheet, ReviseSheet } from '../ui/forecastSheets';
import { ForecastBackground } from '../ui/Background';
import { useDB, useSheets, useTitle, useToday } from '../ui/hooks';
import { InsetList, ListRow, RowIcon } from '../ui/List';
import { Menu } from '../ui/Menu';
import { LlmReviewSheet, ReviewsSheet } from '../ui/Reviews';
import { fmtPts, VsAi } from '../ui/market';
import { QuoteSheet, TradeSheet } from '../ui/marketSheets';
import { Badge, Button, cx, EmptyState, LinkButton, Notice, PageHeader } from '../ui/ui';
import { deadlineText, StatusBadge } from './common';

type SheetKey = 'revise' | 'resolve' | 'clarify' | 'clarifications' | 'cancel' | 'cover' | 'classify' | 'history' | 'reviews' | 'llm' | 'postmortem' | 'trade' | 'quote';

export function ForecastDetail() {
  const { id = '' } = useParams();
  const t = useT();
  const db = useDB();
  const today = useToday();
  const issues = useStore((s) => s.integrity.get(id));
  const f = db.forecasts.find((x) => x.id === id);
  const sheets = useSheets<SheetKey>();
  useTitle(f?.statement ?? '');

  if (!f) return <EmptyState action={<LinkButton to="/forecasts">{t('common.back')}</LinkButton>}>{t('common.notFound')}</EmptyState>;
  const status = forecastStatus(f, today);
  const isOpen = status === 'open' || status === 'overdue';
  const p = currentProbability(f);
  const delta = Math.round(p * 100) - Math.round(initialProbability(f) * 100);
  const reviews = db.reviews.filter((r) => r.targetId === f.id);
  const reviewed = hasPostmortem(f.id, db.reviews);
  const outcome = f.resolution?.outcome;
  const finalP = probabilityAt(f, 'final');
  const quote = latestQuote(f);
  const market = marketResult(f);

  return (
    <>
      <PageHeader
        size="detail"
        back={{ to: '/forecasts', label: t('fc.title') }}
        title={f.statement}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge f={f} today={today} />
            <span className="whitespace-nowrap">
              {domainLabel(t, f.domain)} · <span className="tnum">{f.resolveBy}{isOpen && ` (${deadlineText(t, f, today)})`}</span>
            </span>
          </span>
        }
        actions={
          <Menu
            label={t('common.actions')}
            trigger={<Ellipsis size={20} />}
            items={[
              { label: t('fc.clarifyAdd'), icon: <MessageSquareText size={18} />, onSelect: () => sheets.show('clarify'), hidden: !isOpen },
              { label: t('fc.classify'), icon: <Tag size={18} />, onSelect: () => sheets.show('classify') },
              { label: t('fc.cover'), icon: <Image size={18} />, onSelect: () => sheets.show('cover') },
              { label: t('mk.refresh'), icon: <Sparkles size={18} />, onSelect: () => sheets.show('quote'), hidden: status !== 'open' },
              { label: t('llm.title'), icon: <Sparkles size={18} />, onSelect: () => sheets.show('llm') },
              { label: t('fc.cancel'), icon: <Ban size={18} />, onSelect: () => sheets.show('cancel'), destructive: true, hidden: !isOpen },
            ]}
          />
        }
      />
      {issues && <div className="mb-4"><Notice tone="warn" icon={<TriangleAlert size={14} />}>{t('common.integrityWarning')}: {t('common.integrityHelp')} ({issues.map((i) => i.code).join(', ')})</Notice></div>}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <section className="rounded-2xl bg-surface p-5 shadow-card" aria-label={t('fc.timeline')}>
            <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
              <span className="tnum text-[52px] leading-none font-bold tracking-tight">{Math.round(p * 100)}<span className="text-[28px] text-ink-2">%</span></span>
              <span className="mb-1.5 text-[15px] text-ink-2">{isOpen ? t('ov.chance') : t('fc.final')}</span>
              {delta !== 0 && <span className={cx('tnum mb-1.5 text-[15px] font-semibold', delta > 0 ? 'text-good' : 'text-bad')}>{delta > 0 ? '▲' : '▼'} {Math.abs(delta)}%p {t('fc.sinceStart')}</span>}
            </div>
            {quote && (
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-ink-2">
                <span className="inline-flex items-center gap-1 font-semibold text-ink"><Sparkles size={14} /> {t('mk.aiPrice')} <span className="tnum">{fmtPct(quote.probability)}</span></span>
                <span>{quote.model} · {fmtDate(quote.at)}</span>
                {isOpen && <span>· <VsAi f={f} /></span>}
                {market && <span className={cx('tnum font-semibold', market.points >= 0 ? 'text-good' : 'text-bad')}>· {t('mk.edgePts', { n: fmtPts(market.points) })}</span>}
              </p>
            )}
            {quote?.note && isOpen && <p className="mt-1 text-[13px] leading-snug text-ink-2">{quote.note}</p>}
            <div className="mt-4 -mx-1"><ProbabilityTimeline forecast={f} today={today} outcomeLabel={outcome ? t(`fc.outcomeShort.${outcome}`) : undefined} /></div>
            {isOpen && (
              <div className={cx('mt-4 grid gap-2', quote ? 'grid-cols-3' : 'grid-cols-2')}>
                {quote && <Button variant="filled" size="lg" disabled={status !== 'open'} onClick={() => sheets.show('trade')}><ArrowLeftRight size={18} /> {t('mk.trade')}</Button>}
                <Button variant={quote ? 'tinted' : 'filled'} size="lg" disabled={status !== 'open'} onClick={() => sheets.show('revise')}><Pencil size={18} /> {t('fc.revise')}</Button>
                <Button variant={status === 'overdue' ? 'filled' : 'tinted'} size="lg" onClick={() => sheets.show('resolve')}><Flag size={18} /> {t('fc.resolve')}</Button>
              </div>
            )}
            {status === 'overdue' && <p className="mt-2 text-center text-[13px] text-warn-ink">{t('fc.overdueHelp')}</p>}
          </section>

          {f.resolution && (
            <section className={cx('rounded-2xl p-5', outcome === 'yes' ? 'bg-good/10' : outcome === 'no' ? 'bg-bad/10' : 'bg-fill')}>
              <div className="flex items-center gap-3">
                <span className={cx('rounded-full px-3 py-1 text-[15px] font-bold text-white', outcome === 'yes' ? 'bg-good-fill' : outcome === 'no' ? 'bg-bad-fill' : 'bg-ink-3')}>{t(`fc.outcomeShort.${outcome!}`)}</span>
                <span className="tnum text-[13px] text-ink-2">{fmtDateTime(f.resolution.resolvedAt)}</span>
              </div>
              {(outcome === 'yes' || outcome === 'no') && <p className="mt-3 text-[15px]">{t('fc.resolvedSummary', { p: fmtPct(finalP) })}</p>}
              {f.resolution.note && <p className="mt-2 text-[15px] whitespace-pre-wrap text-ink-2">{f.resolution.note}</p>}
              {f.resolution.evidence.map((e, i) => (
                <div key={i} className="mt-1 text-[14px]">{/^https?:\/\//.test(e.url) ? <a className="break-all text-accent-ink underline" href={e.url} target="_blank" rel="noreferrer noopener">{e.url}</a> : e.url} {e.note}</div>
              ))}
              {(outcome === 'yes' || outcome === 'no') && (
                <div className="mt-4">
                  {reviewed ? (
                    <span className="inline-flex items-center gap-1.5 text-[15px] font-medium text-accent-ink"><CircleCheck size={18} /> {t('ov.reviewed')}</span>
                  ) : (
                    <Button variant="filled" onClick={() => sheets.show('postmortem')}><NotebookPen size={18} /> {t('pm.write')}</Button>
                  )}
                </div>
              )}
            </section>
          )}
          {f.cancelled && (
            <section className="rounded-2xl bg-fill p-5">
              <div className="mb-1 font-semibold">{t('fc.status.cancelled')}</div>
              <p className="text-[15px]">{f.cancelled.reason}</p>
              <p className="tnum mt-1 text-[12px] text-ink-2">{fmtDateTime(f.cancelled.at)}</p>
            </section>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <InsetList>
            <ListRow onClick={() => sheets.show('history')} chevron icon={<RowIcon color="#007aff"><History size={17} /></RowIcon>} label={t('fc.history')} value={t('fc.revisionsN', { n: f.revisions.length - 1 })} />
            <ListRow onClick={() => sheets.show('clarifications')} chevron icon={<RowIcon color="#ff9500"><MessageSquareText size={16} /></RowIcon>} label={t('fc.clarify')} value={String(f.clarifications.length)} />
            <ListRow
              onClick={() => sheets.show('reviews')}
              chevron
              icon={<RowIcon color="#af52de"><NotebookPen size={16} /></RowIcon>}
              label={t('rv.title')}
              accessory={reviews.some((r) => r.author.kind === 'llm') ? <Badge tone="llm"><Sparkles size={10} /> LLM</Badge> : undefined}
              value={String(reviews.length)}
            />
          </InsetList>
          {f.tags.length > 0 && <div className="flex flex-wrap gap-1.5 px-1">{f.tags.map((tg) => <Badge key={tg}>#{tg}</Badge>)}</div>}
        </div>
      </div>

      <div className="mt-12">
        <ForecastBackground f={f} all={db.forecasts} today={today} />
      </div>

      <ReviseSheet f={f} open={sheets.is('revise')} onClose={sheets.close} />
      <ResolveSheet f={f} open={sheets.is('resolve')} onClose={sheets.close} />
      <ClarifySheet f={f} open={sheets.is('clarify')} onClose={sheets.close} />
      <ClarificationsSheet f={f} open={sheets.is('clarifications')} onClose={sheets.close} onAdd={isOpen ? () => sheets.show('clarify') : undefined} />
      <CancelSheet f={f} open={sheets.is('cancel')} onClose={sheets.close} />
      <CoverSheet f={f} open={sheets.is('cover')} onClose={sheets.close} />
      <ClassifySheet f={f} open={sheets.is('classify')} onClose={sheets.close} />
      <HistorySheet f={f} open={sheets.is('history')} onClose={sheets.close} />
      <PostmortemSheet f={f} open={sheets.is('postmortem')} onClose={sheets.close} />
      <ReviewsSheet open={sheets.is('reviews')} onClose={sheets.close} targetType="forecast" targetId={f.id} />
      <TradeSheet f={f} open={sheets.is('trade')} onClose={sheets.close} />
      <QuoteSheet open={sheets.is('quote')} onClose={sheets.close} />
      <LlmReviewSheet open={sheets.is('llm')} onClose={sheets.close} targetType="forecast" targetId={f.id} />
    </>
  );
}
