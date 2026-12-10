import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import * as A from '../domain/actions';
import { chosenOption, latestSatisfaction, type RetroInput } from '../domain/retrospective';
import { useT } from '../i18n/i18n';
import { store } from '../store/store';
import { useAction, useDB } from '../ui/hooks';
import { Badge, Button, Card, EmptyState, ErrorText, Field, Input, More, Notice, PageHeader, SampleBadge, TextArea } from '../ui/ui';

export function RetroList() {
  const t = useT();
  const db = useDB();
  const rows = [...db.retrospectives].sort((a, b) => (b.decidedOn ?? '').localeCompare(a.decidedOn ?? ''));
  return (
    <>
      <PageHeader title={t('rt.title')} subtitle={`${db.retrospectives.length}`} actions={<Link to="/retro/new"><Button variant="primary">+ {t('rt.new')}</Button></Link>} />
      {rows.length === 0 ? (
        <EmptyState action={<Link to="/retro/new"><Button variant="primary">{t('rt.new')}</Button></Link>}>{t('common.empty')}</EmptyState>
      ) : (
        <ol className="relative flex flex-col gap-3 border-l border-line-strong pl-5">
          {rows.map((r) => {
            const sat = latestSatisfaction(r);
            const llmCount = db.reviews.filter((x) => x.targetId === r.id && x.author.kind === 'llm').length;
            return (
              <li key={r.id} className="relative">
                <span aria-hidden className="absolute top-5 -left-[25px] h-2.5 w-2.5 rounded-full border-2 border-surface bg-accent" />
                <Link to={`/retro/${r.id}`} className="block rounded-lg border border-line bg-surface p-4 hover:border-line-strong">
                  <div className="tnum mb-1 flex flex-wrap items-center gap-2 text-xs text-ink-2">
                    {r.decidedOn ?? '–'}
                    <SampleBadge show={r.isSample} />
                    {llmCount > 0 && <Badge tone="llm">◆ LLM {llmCount}</Badge>}
                  </div>
                  <div className="font-semibold">{r.title}</div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
                    <span>✓ <strong className="text-ink">{chosenOption(r)?.label ?? '–'}</strong> / {r.options.filter((o) => !o.chosen).map((o) => o.label).join(', ') || '–'}</span>
                    {sat !== null && <span className="tnum">{t('dc.satisfaction')} {sat}</span>}
                    <span>{t('rt.lessons')} {r.lessons.length}</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}

type OptRow = { id?: string; label: string; description?: string; chosen: boolean };

export function OptionsEditor({ options, onChange }: { options: OptRow[]; onChange: (o: OptRow[]) => void }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-2">
      <div className="text-[13px] font-medium">{t('rt.options')}</div>
      <p className="text-xs text-ink-2">{t('rt.optionsHelp')}</p>
      {options.map((o, i) => (
        <div key={o.id ?? i} className="flex items-center gap-2">
          <label className="flex shrink-0 items-center gap-1.5 text-xs text-ink-2">
            <input type="radio" name="chosen" checked={o.chosen} onChange={() => onChange(options.map((x, j) => ({ ...x, chosen: j === i })))} className="h-4 w-4 accent-[var(--accent)]" />
            {t('rt.chosen')}
          </label>
          <Input aria-label={`${t('dc.option')} ${i + 1}`} value={o.label} onChange={(e) => onChange(options.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder={`${t('dc.option')} ${i + 1}`} />
          {options.length > 1 && <Button variant="ghost" aria-label={t('common.remove')} onClick={() => onChange(options.filter((_, j) => j !== i))}>×</Button>}
        </div>
      ))}
      <div><Button size="sm" variant="ghost" onClick={() => onChange([...options, { label: '', chosen: false }])}>+ {t('dc.addOption')}</Button></div>
    </div>
  );
}

export function RetroNew() {
  const t = useT();
  const nav = useNavigate();
  const [run, error] = useAction();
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
    if (ok) nav(`/retro/${id}`);
  };
  return (
    <>
      <PageHeader title={t('rt.new')} actions={<Link to="/retro"><Button variant="ghost">{t('common.back')}</Button></Link>} />
      <form onSubmit={submit} className="max-w-2xl">
        <Card>
          <div className="flex flex-col gap-4">
            <Field label={t('rt.name')} required>{(id) => <Input id={id} value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="예: 충북대학교와 전남대학교 중 어느 대학을 선택할 것인가?" />}</Field>
            <Field label={t('rt.decidedOn')}>{(id) => <Input id={id} type="date" value={f.decidedOn ?? ''} onChange={(e) => set('decidedOn', e.target.value)} />}</Field>
            <OptionsEditor options={f.options} onChange={(o) => set('options', o)} />
            <Notice>{t('rt.hindsightNote')}</Notice>
            <More label={t('common.more')} defaultOpen>
              <Field label={t('rt.context')}>{(id) => <TextArea id={id} value={f.context} onChange={(e) => set('context', e.target.value)} />}</Field>
              <Field label={t('rt.reasoning')}>{(id) => <TextArea id={id} value={f.reasoning} onChange={(e) => set('reasoning', e.target.value)} />}</Field>
              <Field label={t('rt.values')}>{(id) => <TextArea id={id} value={f.values} onChange={(e) => set('values', e.target.value)} />}</Field>
              <Field label={t('rt.expected')}>{(id) => <TextArea id={id} value={f.expectedOutcome} onChange={(e) => set('expectedOutcome', e.target.value)} />}</Field>
              <Field label={t('rt.actual')} hint={t('rt.actualHelp')}>{(id) => <TextArea id={id} value={f.actualOutcome} onChange={(e) => set('actualOutcome', e.target.value)} />}</Field>
            </More>
            <ErrorText>{error}</ErrorText>
            <div className="flex justify-end"><Button type="submit" variant="primary">{t('common.save')}</Button></div>
          </div>
        </Card>
      </form>
    </>
  );
}
