import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import * as A from '../domain/actions';
import { isReviewDue, predictionRows, weightedScores } from '../domain/decision';
import type { Decision } from '../domain/schema';
import { fmtDate } from '../i18n/format';
import { useT } from '../i18n/i18n';
import { store, useStore } from '../store/store';
import { useAction, useDB, useToday } from '../ui/hooks';
import { Badge, Button, Card, EmptyState, ErrorText, Field, Input, PageHeader, SampleBadge, Segmented, TextArea } from '../ui/ui';

export function DecisionStatus({ d }: { d: Decision }) {
  const t = useT();
  return <Badge tone={d.status === 'draft' ? 'neutral' : d.status === 'decided' ? 'accent' : 'good'}>{t(`dc.status.${d.status}`)}</Badge>;
}

export function DecisionList() {
  const t = useT();
  const db = useDB();
  const today = useToday();
  const integrity = useStore((s) => s.integrity);
  const [filter, setFilter] = useState<'all' | Decision['status']>('all');
  const rows = db.decisions.filter((d) => filter === 'all' || d.status === filter).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (
    <>
      <PageHeader title={t('dc.title')} subtitle={`${db.decisions.length}`} actions={<Link to="/decisions/new"><Button variant="primary">+ {t('dc.new')}</Button></Link>} />
      {db.decisions.length === 0 ? (
        <EmptyState action={<Link to="/decisions/new"><Button variant="primary">{t('dc.new')}</Button></Link>}>{t('common.empty')}</EmptyState>
      ) : (
        <>
          <div className="mb-3">
            <Segmented
              label={t('common.status')}
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: t('common.all') },
                { value: 'draft', label: t('dc.status.draft') },
                { value: 'decided', label: t('dc.status.decided') },
                { value: 'closed', label: t('dc.status.closed') },
              ]}
            />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {rows.map((d) => {
              const chosen = d.options.find((o) => o.id === d.chosenOptionId);
              const ws = weightedScores(d);
              const best = ws.reduce<{ optionId: string; weighted: number | null } | null>((a, b) => (b.weighted !== null && (a === null || a.weighted === null || b.weighted > a.weighted) ? b : a), null);
              const rowsP = predictionRows(d).filter((r) => r.actual !== null).length;
              return (
                <Link key={d.id} to={`/decisions/${d.id}`} className="block rounded-lg border border-line bg-surface p-4 hover:border-line-strong">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <DecisionStatus d={d} />
                    <SampleBadge show={d.isSample} />
                    {isReviewDue(d, today) && <Badge tone="warn">⏰ {t('dc.nextReview')} {d.nextReviewAt}</Badge>}
                    {integrity.has(d.id) && <Badge tone="bad">⚠ {t('common.integrityWarning')}</Badge>}
                  </div>
                  <div className="font-semibold">{d.title}</div>
                  {d.question && <div className="mt-0.5 text-sm text-ink-2">{d.question}</div>}
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
                    <span>{t('dc.options')} {d.options.length}</span>
                    {chosen ? <span>✓ <strong className="text-ink">{chosen.label}</strong></span> : best?.weighted != null && <span>{t('dc.weighted')}: {d.options.find((o) => o.id === best.optionId)?.label} ({best.weighted.toFixed(2)})</span>}
                    {d.status !== 'draft' && <span>{t('dc.compare')} {rowsP}/{d.predictions.length}</span>}
                    {d.decidedAt && <span className="tnum">{t('dc.decidedAt')} {fmtDate(d.decidedAt)}</span>}
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

export function DecisionNew() {
  const t = useT();
  const nav = useNavigate();
  const [run, error] = useAction();
  const [title, setTitle] = useState('');
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    let id = '';
    const ok = run(() => {
      id = store.create((db, ctx) => A.createDecision(db, { title, question, options: options.map((label) => ({ label })) }, ctx)).id;
    });
    if (ok) nav(`/decisions/${id}`);
  };
  return (
    <>
      <PageHeader title={t('dc.new')} actions={<Link to="/decisions"><Button variant="ghost">{t('common.back')}</Button></Link>} />
      <form onSubmit={submit} className="max-w-2xl">
        <Card>
          <div className="flex flex-col gap-4">
            <Field label={t('dc.name')} required>{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 교대 인근에서 버스로 통학" />}</Field>
            <Field label={t('dc.question')}>{(id) => <TextArea id={id} rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} />}</Field>
            <div className="flex flex-col gap-2">
              <div className="text-[13px] font-medium">{t('dc.options')}</div>
              {options.map((o, i) => (
                <div key={i} className="flex gap-2">
                  <Input aria-label={`${t('dc.option')} ${i + 1}`} value={o} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`${t('dc.option')} ${i + 1}`} />
                  {options.length > 1 && <Button variant="ghost" aria-label={t('common.remove')} onClick={() => setOptions(options.filter((_, j) => j !== i))}>×</Button>}
                </div>
              ))}
              <div><Button size="sm" variant="ghost" onClick={() => setOptions([...options, ''])}>+ {t('dc.addOption')}</Button></div>
            </div>
            <p className="text-xs text-ink-2">{t('dc.matrixHelp')} · {t('dc.predictionsHelp')}</p>
            <ErrorText>{error}</ErrorText>
            <div className="flex justify-end"><Button type="submit" variant="primary">{t('dc.saveDraft')}</Button></div>
          </div>
        </Card>
      </form>
    </>
  );
}
