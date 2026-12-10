import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import * as A from '../domain/actions';
import { currentProbability, forecastStatus, initialProbability, type ForecastStatus } from '../domain/forecast';
import { FORECAST_DOMAINS, type Forecast } from '../domain/schema';
import { addDays, daysBetween } from '../domain/util';
import { fmtPct, splitTags } from '../i18n/format';
import { domainLabel, useT, type TFn } from '../i18n/i18n';
import { store, useStore } from '../store/store';
import { useAction, useDB, useToday } from '../ui/hooks';
import { Badge, Button, Card, EmptyState, ErrorText, Field, Input, More, Notice, PageHeader, ProbabilityInput, SampleBadge, Select, TextArea } from '../ui/ui';

export function StatusBadge({ f, today }: { f: Forecast; today: string }) {
  const t = useT();
  const s = forecastStatus(f, today);
  if (s === 'resolved') {
    const o = f.resolution!.outcome;
    return <Badge tone={o === 'yes' ? 'good' : o === 'no' ? 'bad' : 'neutral'}>{t(`fc.outcome.${o}`)}</Badge>;
  }
  return <Badge tone={s === 'overdue' ? 'warn' : s === 'cancelled' ? 'neutral' : 'accent'}>{t(`fc.status.${s}`)}</Badge>;
}

export function deadlineText(t: TFn, f: Forecast, today: string) {
  const d = daysBetween(today, f.resolveBy);
  return d >= 0 ? t('fc.deadlineIn', { n: d }) : t('fc.deadlinePast', { n: -d });
}

export function ForecastList() {
  const t = useT();
  const db = useDB();
  const today = useToday();
  const integrity = useStore((s) => s.integrity);
  const [domain, setDomain] = useState('');
  const [status, setStatus] = useState<'' | ForecastStatus>('');
  const domains = useMemo(() => [...new Set(db.forecasts.map((f) => f.domain))], [db.forecasts]);
  const rows = db.forecasts
    .filter((f) => (!domain || f.domain === domain) && (!status || forecastStatus(f, today) === status))
    .sort((a, b) => {
      const order = { overdue: 0, open: 1, resolved: 2, cancelled: 3 };
      const sa = order[forecastStatus(a, today)];
      const sb = order[forecastStatus(b, today)];
      return sa !== sb ? sa - sb : a.resolveBy.localeCompare(b.resolveBy);
    });

  return (
    <>
      <PageHeader title={t('fc.title')} subtitle={`${db.forecasts.length}`} actions={<Link to="/forecasts/new"><Button variant="primary">+ {t('fc.new')}</Button></Link>} />
      {db.forecasts.length === 0 ? (
        <EmptyState action={<Link to="/forecasts/new"><Button variant="primary">{t('fc.new')}</Button></Link>}>{t('common.empty')}</EmptyState>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            <Select aria-label={t('fc.filterDomain')} value={domain} onChange={(e) => setDomain(e.target.value)} className="w-auto">
              <option value="">{t('fc.filterDomain')}: {t('common.all')}</option>
              {domains.map((d) => <option key={d} value={d}>{domainLabel(t, d)}</option>)}
            </Select>
            <Select aria-label={t('fc.filterStatus')} value={status} onChange={(e) => setStatus(e.target.value as ForecastStatus | '')} className="w-auto">
              <option value="">{t('fc.filterStatus')}: {t('common.all')}</option>
              {(['open', 'overdue', 'resolved', 'cancelled'] as const).map((s) => <option key={s} value={s}>{t(`fc.status.${s}`)}</option>)}
            </Select>
          </div>
          <div className="overflow-hidden rounded-lg border border-line bg-surface">
            <table className="w-full text-sm">
              <thead className="hidden bg-surface-2 text-left text-xs text-ink-2 md:table-header-group">
                <tr>
                  <th className="px-4 py-2 font-medium">{t('fc.statement')}</th>
                  <th className="px-3 py-2 font-medium">{t('fc.domain')}</th>
                  <th className="px-3 py-2 text-right font-medium">{t('fc.initial')} → {t('fc.current')}</th>
                  <th className="px-3 py-2 font-medium">{t('fc.resolveBy')}</th>
                  <th className="px-3 py-2 font-medium">{t('common.status')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((f) => (
                  <tr key={f.id} className="flex flex-col gap-1 border-t border-line px-4 py-3 first:border-0 md:table-row md:p-0">
                    <td className="md:px-4 md:py-2.5">
                      <Link to={`/forecasts/${f.id}`} className="font-medium hover:text-accent-ink hover:underline">{f.statement}</Link>
                      <span className="ml-2 inline-flex gap-1 align-middle">
                        <SampleBadge show={f.isSample} />
                        {integrity.has(f.id) && <Badge tone="bad">⚠ {t('common.integrityWarning')}</Badge>}
                      </span>
                    </td>
                    <td className="text-xs text-ink-2 md:px-3 md:py-2.5 md:text-sm">{domainLabel(t, f.domain)}</td>
                    <td className="tnum md:px-3 md:py-2.5 md:text-right">
                      <span className="text-ink-2">{fmtPct(initialProbability(f))}</span> → <strong>{fmtPct(currentProbability(f))}</strong>
                    </td>
                    <td className="tnum text-xs text-ink-2 md:px-3 md:py-2.5 md:text-sm">{f.resolveBy} {!f.resolution && !f.cancelled && <span className="ml-1">({deadlineText(t, f, today)})</span>}</td>
                    <td className="md:px-3 md:py-2.5"><StatusBadge f={f} today={today} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

export function ForecastNew() {
  const t = useT();
  const nav = useNavigate();
  const today = useToday();
  const [run, error] = useAction();
  const [form, setForm] = useState({
    statement: '',
    domain: 'economy',
    probability: 0.5,
    resolveBy: addDays(today, 90),
    resolutionCriteria: '',
    resolutionSource: '',
    rationale: '',
    counterArguments: '',
    tags: '',
  });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    let id = '';
    const ok = run(() => {
      id = store.create((db, ctx) => A.createForecast(db, { ...form, tags: splitTags(form.tags) }, ctx)).id;
    });
    if (ok) nav(`/forecasts/${id}`);
  };
  const financial = form.domain === 'stocks' || form.domain === 'real_estate' || form.domain === 'economy';
  return (
    <>
      <PageHeader title={t('fc.new')} actions={<Link to="/forecasts"><Button variant="ghost">{t('common.back')}</Button></Link>} />
      <form onSubmit={submit} className="max-w-2xl">
        <Card>
          <div className="flex flex-col gap-4">
            <Field label={t('fc.statement')} hint={t('fc.statementHelp')} required>
              {(id) => <TextArea id={id} rows={2} value={form.statement} onChange={(e) => set('statement', e.target.value)} placeholder="예: 2027년 6월 말까지 서울 아파트 매매가격지수가 2026년 12월 대비 상승한다" />}
            </Field>
            <Field label={t('fc.probability')} required>
              {(id) => <ProbabilityInput id={id} value={form.probability} onChange={(p) => set('probability', p)} />}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('fc.domain')} required>
                {(id) => (
                  <Select id={id} value={form.domain} onChange={(e) => set('domain', e.target.value)}>
                    {FORECAST_DOMAINS.map((d) => <option key={d} value={d}>{domainLabel(t, d)}</option>)}
                  </Select>
                )}
              </Field>
              <Field label={t('fc.resolveBy')} required>
                {(id) => <Input id={id} type="date" min={today} value={form.resolveBy} onChange={(e) => set('resolveBy', e.target.value)} />}
              </Field>
            </div>
            <Field label={t('fc.criteria')} required>
              {(id) => <TextArea id={id} rows={2} value={form.resolutionCriteria} onChange={(e) => set('resolutionCriteria', e.target.value)} placeholder="예: 한국부동산원 주간 아파트 매매가격지수(서울) 2027-06 마지막 주 값 > 2026-12 마지막 주 값" />}
            </Field>
            <More label={t('common.more')}>
              <Field label={t('fc.source')}>{(id) => <Input id={id} value={form.resolutionSource} onChange={(e) => set('resolutionSource', e.target.value)} />}</Field>
              <Field label={t('fc.rationale')}>{(id) => <TextArea id={id} value={form.rationale} onChange={(e) => set('rationale', e.target.value)} />}</Field>
              <Field label={t('fc.counter')}>{(id) => <TextArea id={id} value={form.counterArguments} onChange={(e) => set('counterArguments', e.target.value)} />}</Field>
              <Field label={t('common.tags')}>{(id) => <Input id={id} value={form.tags} onChange={(e) => set('tags', e.target.value)} />}</Field>
            </More>
            {financial && <Notice>{t('fc.financeNote')}</Notice>}
            <Notice tone="warn">🔒 {t('fc.lockNotice')}</Notice>
            <ErrorText>{error}</ErrorText>
            <div className="flex justify-end">
              <Button type="submit" variant="primary">{t('fc.create')}</Button>
            </div>
          </div>
        </Card>
      </form>
    </>
  );
}
