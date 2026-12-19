import { lazy, Suspense, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Lock, Plus, Sparkles, Target } from 'lucide-react';
import * as A from '../domain/actions';
import { forecastStatus, type ForecastStatus } from '../domain/forecast';
import { FORECAST_DOMAINS } from '../domain/constants';
import { addDays } from '../domain/util';
import { splitTags } from '../i18n/format';
import { domainLabel, useT } from '../i18n/i18n';
import { store, useStore } from '../store/store';
import { useAction, useDB, useTitle, useToday } from '../ui/hooks';
import { SheetGroup } from '../ui/Sheet';
import { Badge, Button, EmptyState, ErrorText, Field, Input, LinkButton, More, Notice, PageHeader, ProbabilityInput, Segmented, Select, TextArea } from '../ui/ui';
import { ForecastCard } from './cards';

const QuoteSheet = lazy(() => import('../ui/marketSheets').then((m) => ({ default: m.QuoteSheet })));

export { StatusBadge, deadlineText } from './common';

const ORDER: Record<ForecastStatus, number> = { overdue: 0, open: 1, resolved: 2, cancelled: 3 };

export function ForecastList() {
  const t = useT();
  const db = useDB();
  const today = useToday();
  const integrity = useStore((s) => s.integrity);
  const [params] = useSearchParams();
  const domain = params.get('d') ?? '';
  const [view, setView] = useState<'active' | 'resolved' | 'all'>('active');
  const [quote, setQuote] = useState(false);
  useTitle(t('fc.title'));
  const rows = db.forecasts
    .filter((f) => {
      const s = forecastStatus(f, today);
      const inView = view === 'all' || (view === 'active' ? s === 'open' || s === 'overdue' : s === 'resolved' || s === 'cancelled');
      return inView && (!domain || f.domain === domain);
    })
    .sort((a, b) => {
      const sa = ORDER[forecastStatus(a, today)];
      const sb = ORDER[forecastStatus(b, today)];
      if (sa !== sb) return sa - sb;
      return sa >= 2 ? (b.resolution?.resolvedAt ?? b.updatedAt).localeCompare(a.resolution?.resolvedAt ?? a.updatedAt) : a.resolveBy.localeCompare(b.resolveBy);
    });

  return (
    <>
      <PageHeader
        title={t('fc.title')}
        actions={
          <span className="flex items-center gap-2">
            {db.forecasts.some((f) => forecastStatus(f, today) === 'open') && <Button variant="gray" size="sm" onClick={() => setQuote(true)}><Sparkles size={15} /> {t('mk.refresh')}</Button>}
            <LinkButton to="/forecasts/new" variant="tinted" size="sm"><Plus size={16} strokeWidth={2.4} /> {t('fc.new')}</LinkButton>
          </span>
        }
      />
      <Suspense fallback={null}>{quote && <QuoteSheet open onClose={() => setQuote(false)} />}</Suspense>
      {db.forecasts.length === 0 ? (
        <EmptyState icon={<Target size={40} />} action={<LinkButton to="/forecasts/new" variant="filled">{t('fc.new')}</LinkButton>}>{t('fc.empty')}</EmptyState>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Segmented label={t('common.status')} value={view} onChange={setView} options={[{ value: 'active', label: t('fc.view.active') }, { value: 'resolved', label: t('fc.view.done') }, { value: 'all', label: t('common.all') }]} />
            {domain && <span className="text-[14px] text-ink-2">{t('ov.filtered', { d: domainLabel(t, domain) })}</span>}
          </div>
          {rows.length === 0 ? (
            <EmptyState>{t('common.noMatch')}</EmptyState>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {rows.map((f) => <ForecastCard key={f.id} f={f} today={today} accessory={integrity.has(f.id) && <Badge tone="bad">⚠</Badge>} />)}
            </div>
          )}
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
  useTitle(t('fc.new'));
  const [form, setForm] = useState({
    statement: '',
    domain: 'personal',
    probability: 0.5,
    resolveBy: addDays(today, 90),
    resolutionCriteria: '',
    resolutionSource: '',
    rationale: '',
    counterArguments: '',
    tags: '',
    imageUrl: '',
  });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    let id = '';
    const ok = run(() => {
      id = store.create((db, ctx) => A.createForecast(db, { ...form, tags: splitTags(form.tags) }, ctx)).id;
    });
    if (ok) nav(`/forecasts/${id}`, { replace: true });
  };
  const financial = form.domain === 'stocks' || form.domain === 'economy';
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title={t('fc.new')} back={{ to: '/forecasts', label: t('fc.title') }} />
      <form onSubmit={submit} className="flex flex-col gap-6">
        <SheetGroup footer={t('fc.statementHelp')}>
          <Field label={t('fc.statement')} required>
            {(id) => <TextArea id={id} rows={2} value={form.statement} onChange={(e) => set('statement', e.target.value)} placeholder={t('fc.statementPh')} />}
          </Field>
        </SheetGroup>
        <SheetGroup>
          <Field label={t('fc.probability')} required>{(id) => <ProbabilityInput id={id} value={form.probability} onChange={(p) => set('probability', p)} />}</Field>
        </SheetGroup>
        <SheetGroup>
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
          <Field label={t('fc.criteria')} required hint={t('fc.criteriaHelp')}>
            {(id) => <TextArea id={id} rows={2} value={form.resolutionCriteria} onChange={(e) => set('resolutionCriteria', e.target.value)} placeholder={t('fc.criteriaPh')} />}
          </Field>
        </SheetGroup>
        <div className="rounded-xl bg-surface p-4">
          <More label={t('common.more')}>
            <Field label={t('fc.rationale')}>{(id) => <TextArea id={id} value={form.rationale} onChange={(e) => set('rationale', e.target.value)} />}</Field>
            <Field label={t('fc.counter')}>{(id) => <TextArea id={id} value={form.counterArguments} onChange={(e) => set('counterArguments', e.target.value)} />}</Field>
            <Field label={t('fc.source')}>{(id) => <Input id={id} value={form.resolutionSource} onChange={(e) => set('resolutionSource', e.target.value)} />}</Field>
            <Field label={t('fc.imageUrl')} hint={t('fc.imageHelp')}>{(id) => <Input id={id} type="url" inputMode="url" value={form.imageUrl} onChange={(e) => set('imageUrl', e.target.value)} placeholder="https://…/image.jpg" />}</Field>
            <Field label={t('common.tags')}>{(id) => <Input id={id} value={form.tags} onChange={(e) => set('tags', e.target.value)} />}</Field>
          </More>
        </div>
        {financial && <Notice>{t('fc.financeNote')}</Notice>}
        <Notice tone="warn" icon={<Lock size={14} />}>{t('fc.lockNotice')}</Notice>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" variant="filled" size="lg">{t('fc.create')}</Button>
      </form>
    </div>
  );
}
