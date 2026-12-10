import { useState } from 'react';
import { Link, useParams } from 'react-router';
import * as A from '../domain/actions';
import { currentProbability, forecastStatus, initialProbability } from '../domain/forecast';
import type { Outcome } from '../domain/schema';
import { fmtDateTime, fmtPct } from '../i18n/format';
import { domainLabel, useT } from '../i18n/i18n';
import { store, useStore } from '../store/store';
import { ProbabilityTimeline } from '../ui/charts/ProbabilityTimeline';
import { useAction, useDB, useToday } from '../ui/hooks';
import { ReviewsPanel } from '../ui/Reviews';
import { AuthorBadge, Badge, Button, Card, EmptyState, ErrorText, Field, Input, KV, Notice, PageHeader, ProbabilityInput, SampleBadge, Select, TextArea } from '../ui/ui';
import { deadlineText, StatusBadge } from './Forecasts';

export function ForecastDetail() {
  const { id = '' } = useParams();
  const t = useT();
  const db = useDB();
  const today = useToday();
  const issues = useStore((s) => s.integrity.get(id));
  const f = db.forecasts.find((x) => x.id === id);
  const [run, error] = useAction();
  const [p, setP] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [outcome, setOutcome] = useState<Outcome>('yes');
  const [evUrl, setEvUrl] = useState('');
  const [evNote, setEvNote] = useState('');
  const [clar, setClar] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [showCancel, setShowCancel] = useState(false);

  if (!f) return <EmptyState action={<Link to="/forecasts"><Button>{t('common.back')}</Button></Link>}>404</EmptyState>;
  const status = forecastStatus(f, today);
  const open = status === 'open' || status === 'overdue';
  const canRevise = status === 'open';
  const prob = p ?? currentProbability(f);

  return (
    <>
      <PageHeader
        title={<span className="break-words">{f.statement}</span>}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge f={f} today={today} />
            <SampleBadge show={f.isSample} />
            <span>{domainLabel(t, f.domain)}</span>·<span className="tnum">{t('fc.resolveBy')} {f.resolveBy}{open && ` (${deadlineText(t, f, today)})`}</span>
          </span>
        }
        actions={<Link to="/forecasts"><Button variant="ghost">{t('common.back')}</Button></Link>}
      />
      {issues && (
        <div className="mb-4"><Notice tone="warn">⚠ {t('common.integrityWarning')}: {t('common.integrityHelp')} ({issues.map((i) => i.code).join(', ')})</Notice></div>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card title={t('fc.timeline')} actions={<span className="tnum text-sm text-ink-2">{t('fc.initial')} {fmtPct(initialProbability(f))} → {t('fc.current')} <strong className="text-ink">{fmtPct(currentProbability(f))}</strong></span>}>
            <ProbabilityTimeline forecast={f} today={today} outcomeLabel={f.resolution ? t(`fc.outcome.${f.resolution.outcome}`) : undefined} />
          </Card>

          <Card title={`${t('fc.history')} · ${t('fc.revisionsN', { n: f.revisions.length - 1 })}`}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-ink-2">
                  <tr>
                    <th className="py-1 pr-3 font-medium">#</th>
                    <th className="py-1 pr-3 font-medium">{t('common.date')}</th>
                    <th className="py-1 pr-3 text-right font-medium">p</th>
                    <th className="py-1 pr-3 font-medium">{t('fc.reason')}</th>
                    <th className="py-1 font-medium">{t('fc.hash')}</th>
                  </tr>
                </thead>
                <tbody>
                  {f.revisions.map((r, i) => (
                    <tr key={r.id} className="border-t border-line align-top">
                      <td className="py-2 pr-3 text-ink-2">{i === 0 ? t('fc.initial') : i}</td>
                      <td className="tnum py-2 pr-3 whitespace-nowrap">{fmtDateTime(r.at)}</td>
                      <td className="tnum py-2 pr-3 text-right font-semibold">{fmtPct(r.probability)}</td>
                      <td className="py-2 pr-3">{r.reason}</td>
                      <td className="py-2 font-mono text-[11px] text-ink-2" title={r.hash}>{r.hash.slice(0, 8)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title={`🔒 ${t('fc.lockedFields')}`}>
            <dl>
              <KV k={t('fc.criteria')}>{f.resolutionCriteria}</KV>
              <KV k={t('fc.source')}>{f.resolutionSource}</KV>
              <KV k={t('fc.rationale')}>{f.rationale}</KV>
              <KV k={t('fc.counter')}>{f.counterArguments}</KV>
              <KV k={t('common.createdAt')}><span className="tnum">{fmtDateTime(f.createdAt)}</span></KV>
              <KV k="lockHash"><span className="font-mono text-[11px] break-all text-ink-2">{f.lockHash}</span></KV>
            </dl>
          </Card>

          {f.resolution && (
            <Card title={t('fc.resolution')}>
              <dl>
                <KV k={t('fc.outcome')}><StatusBadge f={f} today={today} /></KV>
                <KV k={t('common.date')}><span className="tnum">{fmtDateTime(f.resolution.resolvedAt)}</span></KV>
                <KV k={t('fc.evidenceUrl')}>
                  {f.resolution.evidence.map((e, i) => (
                    <div key={i}>{/^https?:\/\//.test(e.url) ? <a className="text-accent-ink underline break-all" href={e.url} target="_blank" rel="noreferrer noopener">{e.url}</a> : e.url} {e.note}</div>
                  ))}
                </KV>
                <KV k={t('fc.evidenceNote')}>{f.resolution.note}</KV>
              </dl>
            </Card>
          )}
          {f.cancelled && (
            <Card title={t('fc.status.cancelled')}>
              <p className="text-sm">{f.cancelled.reason}</p>
              <p className="tnum mt-1 text-xs text-ink-2">{fmtDateTime(f.cancelled.at)}</p>
            </Card>
          )}

          <ReviewsPanel targetType="forecast" targetId={f.id} />
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          {canRevise && (
            <Card title={t('fc.revise')}>
              <form
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (run(() => store.apply((d, ctx) => A.reviseForecast(d, f.id, { probability: prob, reason }, ctx)))) {
                    setReason('');
                    setP(null);
                  }
                }}
              >
                <Field label={t('fc.probability')}>{(id) => <ProbabilityInput id={id} value={prob} onChange={setP} />}</Field>
                <Field label={t('fc.reason')} required>{(id) => <TextArea id={id} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
                <Button type="submit" variant="primary">{t('fc.reviseBtn')}</Button>
              </form>
            </Card>
          )}
          {open && (
            <Card title={t('fc.resolve')}>
              <form
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(() => store.apply((d, ctx) => A.resolveForecast(d, f.id, { outcome, evidence: evUrl ? [{ url: evUrl }] : [], note: evNote }, ctx)));
                }}
              >
                <Field label={t('fc.outcome')}>
                  {(id) => (
                    <Select id={id} value={outcome} onChange={(e) => setOutcome(e.target.value as Outcome)}>
                      {(['yes', 'no', 'annulled', 'ambiguous'] as const).map((o) => <option key={o} value={o}>{t(`fc.outcome.${o}`)}</option>)}
                    </Select>
                  )}
                </Field>
                <Field label={t('fc.evidenceUrl')}>{(id) => <Input id={id} type="url" inputMode="url" value={evUrl} onChange={(e) => setEvUrl(e.target.value)} placeholder="https://" />}</Field>
                <Field label={t('fc.evidenceNote')}>{(id) => <TextArea id={id} rows={2} value={evNote} onChange={(e) => setEvNote(e.target.value)} />}</Field>
                <Notice>{t('fc.resolveHelp')}</Notice>
                <Button type="submit" variant="primary">{t('fc.resolveBtn')}</Button>
              </form>
            </Card>
          )}
          <ErrorText>{error}</ErrorText>

          <Card title={t('fc.clarify')}>
            <div className="flex flex-col gap-2">
              {f.clarifications.length === 0 && <p className="text-sm text-ink-2">{t('common.none')}</p>}
              {f.clarifications.map((c) => (
                <div key={c.id} className="border-l-2 border-line-strong pl-3 text-sm">
                  <div className="flex items-center gap-2 text-xs text-ink-2"><span className="tnum">{fmtDateTime(c.at)}</span><AuthorBadge author={c.author} /></div>
                  <p className="whitespace-pre-wrap">{c.text}</p>
                </div>
              ))}
              {open && (
                <div className="mt-2 flex flex-col gap-2">
                  <TextArea aria-label={t('fc.clarifyAdd')} rows={2} value={clar} onChange={(e) => setClar(e.target.value)} />
                  <Button size="sm" disabled={!clar.trim()} onClick={() => { if (run(() => store.apply((d, ctx) => A.clarifyForecast(d, f.id, clar, ctx)))) setClar(''); }}>{t('fc.clarifyAdd')}</Button>
                </div>
              )}
            </div>
          </Card>

          {open && (
            <Card title={t('fc.cancel')}>
              {!showCancel ? (
                <Button variant="danger" size="sm" onClick={() => setShowCancel(true)}>{t('fc.cancel')}</Button>
              ) : (
                <div className="flex flex-col gap-2">
                  <p className="text-xs text-ink-2">{t('fc.cancelHelp')}</p>
                  <TextArea aria-label={t('fc.cancelReason')} placeholder={t('fc.cancelReason')} rows={2} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
                  <div className="flex gap-2">
                    <Button variant="danger" size="sm" onClick={() => run(() => store.apply((d, ctx) => A.cancelForecast(d, f.id, cancelReason, ctx)))}>{t('fc.cancel')}</Button>
                    <Button variant="ghost" size="sm" onClick={() => setShowCancel(false)}>{t('common.close')}</Button>
                  </div>
                </div>
              )}
            </Card>
          )}
          <div className="flex flex-wrap gap-1">{f.tags.map((tg) => <Badge key={tg}>#{tg}</Badge>)}</div>
        </div>
      </div>
    </>
  );
}
