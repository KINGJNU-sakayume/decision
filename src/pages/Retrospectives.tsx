import { useState } from 'react';
import { useNavigate } from 'react-router';
import { History, Plus, Sparkles, Trash2 } from 'lucide-react';
import * as A from '../domain/actions';
import { chosenOption, latestSatisfaction, type RetroInput } from '../domain/retrospective';
import { useT } from '../i18n/i18n';
import { store } from '../store/store';
import { useAction, useDB, useTitle } from '../ui/hooks';
import { InsetList, ListRow, RowIcon } from '../ui/List';
import { SheetGroup } from '../ui/Sheet';
import { Badge, Button, cx, EmptyState, ErrorText, Field, Input, LinkButton, More, Notice, PageHeader, SampleBadge, TextArea } from '../ui/ui';

export function RetroList() {
  const t = useT();
  const db = useDB();
  useTitle(t('rt.title'));
  const rows = [...db.retrospectives].sort((a, b) => (b.decidedOn ?? '').localeCompare(a.decidedOn ?? ''));
  // group by year of the decision
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const y = r.decidedOn?.slice(0, 4) ?? '–';
    groups.set(y, [...(groups.get(y) ?? []), r]);
  }
  return (
    <>
      <PageHeader title={t('rt.title')} actions={<LinkButton to="/retro/new" variant="filled" size="sm" className="h-9 w-9 rounded-full !px-0" aria-label={t('rt.new')}><Plus size={22} strokeWidth={2.4} /></LinkButton>} />
      {rows.length === 0 ? (
        <EmptyState icon={<History size={40} />} action={<LinkButton to="/retro/new" variant="filled">{t('rt.new')}</LinkButton>}>{t('rt.empty')}</EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          {[...groups.entries()].map(([year, list]) => (
            <InsetList key={year} title={year}>
              {list.map((r) => {
                const sat = latestSatisfaction(r);
                const llm = db.reviews.some((x) => x.targetId === r.id && x.author.kind === 'llm');
                return (
                  <ListRow
                    key={r.id}
                    to={`/retro/${r.id}`}
                    icon={<RowIcon color="#af52de"><History size={16} /></RowIcon>}
                    label={r.title}
                    accessory={<><SampleBadge show={r.isSample} />{llm && <Badge tone="llm"><Sparkles size={10} /> LLM</Badge>}</>}
                    detail={<>✓ {chosenOption(r)?.label ?? '–'}{r.lessons.length > 0 && ` · ${t('rt.lessonsN', { n: r.lessons.length })}`}</>}
                    value={sat !== null ? `${sat}/10` : undefined}
                  />
                );
              })}
            </InsetList>
          ))}
        </div>
      )}
    </>
  );
}

type OptRow = { id?: string; label: string; description?: string; chosen: boolean };

export function OptionsEditor({ options, onChange }: { options: OptRow[]; onChange: (o: OptRow[]) => void }) {
  const t = useT();
  return (
    <SheetGroup title={t('rt.options')} footer={t('rt.optionsHelp')}>
      {options.map((o, i) => (
        <div key={o.id ?? i} className="flex items-center gap-2">
          <button
            type="button"
            role="radio"
            aria-checked={o.chosen}
            aria-label={`${t('rt.chosen')}: ${o.label || `${t('dc.option')} ${i + 1}`}`}
            onClick={() => onChange(options.map((x, j) => ({ ...x, chosen: j === i })))}
            className={cx('flex h-7 shrink-0 items-center rounded-full px-2.5 text-[12px] font-semibold', o.chosen ? 'bg-accent text-white' : 'bg-fill text-ink-2')}
          >
            {o.chosen ? `✓ ${t('rt.chosen')}` : t('rt.notChosen')}
          </button>
          <Input aria-label={`${t('dc.option')} ${i + 1}`} value={o.label} onChange={(e) => onChange(options.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder={`${t('dc.option')} ${i + 1}`} />
          {options.length > 1 && (
            <button type="button" aria-label={t('common.remove')} onClick={() => onChange(options.filter((_, j) => j !== i))} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-bad hover:bg-bad/10"><Trash2 size={18} /></button>
          )}
        </div>
      ))}
      <button type="button" onClick={() => onChange([...options, { label: '', chosen: false }])} className="flex items-center gap-2 text-left text-[16px] text-accent-ink"><Plus size={18} /> {t('dc.addOption')}</button>
    </SheetGroup>
  );
}

export function RetroNew() {
  const t = useT();
  const nav = useNavigate();
  const [run, error] = useAction();
  useTitle(t('rt.new'));
  const [f, setF] = useState<Required<Omit<RetroInput, 'tags' | 'isSample' | 'options'>> & { options: OptRow[] }>({
    title: '',
    decidedOn: '',
    context: '',
    options: [{ label: '', chosen: true }, { label: '', chosen: false }],
    reasoning: '',
    values: '',
    expectedOutcome: '',
    actualOutcome: '',
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    let id = '';
    const ok = run(() => {
      id = store.create((db, ctx) => A.createRetrospective(db, { ...f, options: f.options.filter((o) => o.label.trim()) }, ctx)).id;
    });
    if (ok) nav(`/retro/${id}`, { replace: true });
  };
  return (
    <>
      <PageHeader title={t('rt.new')} back={{ to: '/retro', label: t('rt.title') }} />
      <form onSubmit={submit} className="flex max-w-2xl flex-col gap-6">
        <SheetGroup>
          <Field label={t('rt.name')} required>{(id) => <Input id={id} value={f.title} onChange={(e) => set('title', e.target.value)} placeholder={t('rt.namePh')} />}</Field>
          <Field label={t('rt.decidedOn')}>{(id) => <Input id={id} type="date" value={f.decidedOn ?? ''} onChange={(e) => set('decidedOn', e.target.value)} />}</Field>
        </SheetGroup>
        <OptionsEditor options={f.options} onChange={(o) => set('options', o)} />
        <SheetGroup title={t('rt.then')}>
          <Field label={t('rt.context')}>{(id) => <TextArea id={id} value={f.context} onChange={(e) => set('context', e.target.value)} />}</Field>
          <Field label={t('rt.reasoning')}>{(id) => <TextArea id={id} value={f.reasoning} onChange={(e) => set('reasoning', e.target.value)} />}</Field>
          <More label={t('common.more')}>
            <Field label={t('rt.values')}>{(id) => <TextArea id={id} value={f.values} onChange={(e) => set('values', e.target.value)} />}</Field>
            <Field label={t('rt.expected')}>{(id) => <TextArea id={id} value={f.expectedOutcome} onChange={(e) => set('expectedOutcome', e.target.value)} />}</Field>
          </More>
        </SheetGroup>
        <SheetGroup title={t('rt.now')} footer={t('rt.actualHelp')}>
          <Field label={t('rt.actual')}>{(id) => <TextArea id={id} value={f.actualOutcome} onChange={(e) => set('actualOutcome', e.target.value)} />}</Field>
        </SheetGroup>
        <Notice>{t('rt.hindsightNote')}</Notice>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" variant="filled" size="lg">{t('common.save')}</Button>
      </form>
    </>
  );
}
