import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Plus, Scale, Trash2 } from 'lucide-react';
import * as A from '../domain/actions';
import { isReviewDue, weightedScores } from '../domain/decision';
import type { Decision } from '../domain/schema';
import { useT } from '../i18n/i18n';
import { store, useStore } from '../store/store';
import { useAction, useDB, useTitle, useToday } from '../ui/hooks';
import { InsetList, ListRow, RowIcon } from '../ui/List';
import { SheetGroup } from '../ui/Sheet';
import { Badge, Button, EmptyState, ErrorText, Field, Input, LinkButton, PageHeader, SampleBadge, Segmented, TextArea } from '../ui/ui';
import { DecisionStatus } from './common';

export { DecisionStatus } from './common';

function leading(d: Decision) {
  const ws = weightedScores(d);
  let best: { label: string; w: number } | null = null;
  for (const o of d.options) {
    const w = ws.find((x) => x.optionId === o.id)?.weighted;
    if (w != null && (!best || w > best.w)) best = { label: o.label, w };
  }
  return best;
}

export function DecisionList() {
  const t = useT();
  const db = useDB();
  const today = useToday();
  const integrity = useStore((s) => s.integrity);
  const [filter, setFilter] = useState<'active' | Decision['status'] | 'all'>('active');
  useTitle(t('dc.title'));
  const rows = db.decisions
    .filter((d) => filter === 'all' || (filter === 'active' ? d.status !== 'closed' : d.status === filter))
    .sort((a, b) => Number(isReviewDue(b, today)) - Number(isReviewDue(a, today)) || b.updatedAt.localeCompare(a.updatedAt));
  return (
    <>
      <PageHeader title={t('dc.title')} actions={<LinkButton to="/decisions/new" variant="filled" size="sm" className="h-9 w-9 rounded-full !px-0" aria-label={t('dc.new')}><Plus size={22} strokeWidth={2.4} /></LinkButton>} />
      {db.decisions.length === 0 ? (
        <EmptyState icon={<Scale size={40} />} action={<LinkButton to="/decisions/new" variant="filled">{t('dc.new')}</LinkButton>}>{t('dc.empty')}</EmptyState>
      ) : (
        <>
          <div className="mb-4">
            <Segmented
              label={t('common.status')}
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'active', label: t('fc.view.active') },
                { value: 'draft', label: t('dc.status.draft') },
                { value: 'decided', label: t('dc.status.decidedShort') },
                { value: 'closed', label: t('dc.status.closed') },
              ]}
            />
          </div>
          {rows.length === 0 ? <EmptyState>{t('common.noMatch')}</EmptyState> : (
            <InsetList>
              {rows.map((d) => {
                const chosen = d.options.find((o) => o.id === d.chosenOptionId);
                const lead = leading(d);
                return (
                  <ListRow
                    key={d.id}
                    to={`/decisions/${d.id}`}
                    icon={<RowIcon color={d.status === 'draft' ? '#8e8e93' : d.status === 'decided' ? '#34c759' : '#007aff'}><Scale size={16} /></RowIcon>}
                    label={d.title}
                    accessory={<><SampleBadge show={d.isSample} />{integrity.has(d.id) && <Badge tone="bad">⚠</Badge>}</>}
                    detail={
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <DecisionStatus d={d} />
                        {isReviewDue(d, today) && <Badge tone="warn">{t('ov.reviewDue')}</Badge>}
                        {chosen ? <span>✓ {chosen.label}</span> : lead ? <span>{t('dc.leading')}: {lead.label}</span> : <span>{t('dc.optionsN', { n: d.options.length })}</span>}
                      </span>
                    }
                  />
                );
              })}
            </InsetList>
          )}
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
  useTitle(t('dc.new'));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    let id = '';
    const ok = run(() => {
      id = store.create((db, ctx) => A.createDecision(db, { title, question, options: options.map((label) => ({ label })), reviewIntervalDays: 14 }, ctx)).id;
    });
    if (ok) nav(`/decisions/${id}`, { replace: true });
  };
  return (
    <>
      <PageHeader title={t('dc.new')} back={{ to: '/decisions', label: t('dc.title') }} />
      <form onSubmit={submit} className="flex max-w-2xl flex-col gap-6">
        <SheetGroup>
          <Field label={t('dc.name')} required>{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('dc.namePh')} />}</Field>
          <Field label={t('dc.question')}>{(id) => <TextArea id={id} rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} />}</Field>
        </SheetGroup>
        <SheetGroup title={t('dc.options')} footer={t('dc.newHelp')}>
          {options.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input aria-label={`${t('dc.option')} ${i + 1}`} value={o} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`${t('dc.option')} ${i + 1}`} />
              {options.length > 1 && (
                <button type="button" aria-label={t('common.remove')} onClick={() => setOptions(options.filter((_, j) => j !== i))} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-bad hover:bg-bad/10"><Trash2 size={18} /></button>
              )}
            </div>
          ))}
          <button type="button" onClick={() => setOptions([...options, ''])} className="flex items-center gap-2 text-left text-[16px] text-accent-ink"><Plus size={18} /> {t('dc.addOption')}</button>
        </SheetGroup>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" variant="filled" size="lg">{t('dc.saveDraft')}</Button>
      </form>
    </>
  );
}
