import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { BookOpen, Ellipsis, Lightbulb, NotebookPen, Pencil, Smile, Sparkles, Trash2, Waypoints, X } from 'lucide-react';
import * as A from '../domain/actions';
import { chosenOption } from '../domain/retrospective';
import type { Counterfactual, Retrospective } from '../domain/schema';
import { useT } from '../i18n/i18n';
import { store } from '../store/store';
import { MiniLine } from '../ui/charts/MiniLine';
import { useAction, useDB, useSheets, useTitle } from '../ui/hooks';
import { InsetList, ListRow, RowIcon } from '../ui/List';
import { Menu } from '../ui/Menu';
import { LlmReviewSheet, ReviewsSheet } from '../ui/Reviews';
import { Sheet, SheetGroup } from '../ui/Sheet';
import { toast } from '../ui/Toast';
import { AuthorBadge, Badge, Button, cx, EmptyState, ErrorText, Field, Input, KV, LinkButton, Notice, PageHeader, SampleBadge, Segmented, Select, TextArea } from '../ui/ui';
import { OptionsEditor } from './Retrospectives';

type SheetKey = 'edit' | 'cf' | 'sat' | 'lesson' | 'then' | 'reviews' | 'llm';
type Base = { r: Retrospective; open: boolean; onClose: () => void };

function useSave(onClose: () => void) {
  const t = useT();
  const [run, error] = useAction();
  return [(fn: Parameters<typeof store.apply>[0]) => { if (run(() => store.apply(fn))) { toast(t('common.saved')); onClose(); } }, error] as const;
}

function EditSheet({ r, open, onClose }: Base) {
  const t = useT();
  const [save, error] = useSave(onClose);
  const [f, setF] = useState({
    title: r.title,
    decidedOn: r.decidedOn ?? '',
    context: r.context,
    options: r.options.map((o) => ({ ...o })),
    reasoning: r.reasoning,
    values: r.values,
    expectedOutcome: r.expectedOutcome,
    actualOutcome: r.actualOutcome,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const keys = [['context', 'rt.context'], ['reasoning', 'rt.reasoning'], ['values', 'rt.values'], ['expectedOutcome', 'rt.expected']] as const;
  return (
    <Sheet open={open} onClose={onClose} title={t('common.edit')} submitDisabled={!f.title.trim()} onSubmit={() => save((db, ctx) => A.updateRetrospective(db, r.id, { ...f, options: f.options.filter((o) => o.label.trim()) }, ctx))}>
      <SheetGroup>
        <Field label={t('rt.name')} required>{(id) => <Input id={id} value={f.title} onChange={(e) => set('title', e.target.value)} />}</Field>
        <Field label={t('rt.decidedOn')}>{(id) => <Input id={id} type="date" value={f.decidedOn} onChange={(e) => set('decidedOn', e.target.value)} />}</Field>
      </SheetGroup>
      <OptionsEditor options={f.options} onChange={(o) => set('options', o as typeof f.options)} />
      <SheetGroup title={t('rt.then')}>
        {keys.map(([k, label]) => <Field key={k} label={t(label)}>{(id) => <TextArea id={id} value={f[k]} onChange={(e) => set(k, e.target.value)} />}</Field>)}
      </SheetGroup>
      <SheetGroup title={t('rt.now')} footer={t('rt.actualHelp')}>
        <Field label={t('rt.actual')}>{(id) => <TextArea id={id} value={f.actualOutcome} onChange={(e) => set('actualOutcome', e.target.value)} />}</Field>
      </SheetGroup>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

function CounterfactualSheet({ r, open, onClose }: Base) {
  const t = useT();
  const [save, error] = useSave(onClose);
  const notChosen = r.options.filter((o) => !o.chosen);
  const [optionId, setOptionId] = useState(notChosen[0]?.id ?? '');
  const [text, setText] = useState('');
  const [conf, setConf] = useState<Counterfactual['confidence']>('low');
  return (
    <Sheet open={open} onClose={onClose} title={t('rt.addCf')} submitLabel={t('common.add')} submitDisabled={!optionId || !text.trim()} onSubmit={() => save((db, ctx) => A.addCounterfactual(db, r.id, { optionId, speculation: text, confidence: conf }, ctx))}>
      <Notice>{t('rt.hypotheticalHelp')}</Notice>
      <SheetGroup>
        <Field label={t('rt.notChosenOption')}>
          {(id) => (
            <Select id={id} value={optionId} onChange={(e) => setOptionId(e.target.value)}>
              {notChosen.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </Select>
          )}
        </Field>
        <Field label={t('rt.speculation')}>{(id) => <TextArea id={id} rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('rt.speculationPh')} />}</Field>
        <Field label={t('rt.confidence')}>
          {() => <Segmented full label={t('rt.confidence')} value={conf} onChange={setConf} options={(['low', 'medium', 'high'] as const).map((c) => ({ value: c, label: t(`rt.conf.${c}`) }))} />}
        </Field>
      </SheetGroup>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

function SatisfactionSheet({ r, open, onClose }: Base) {
  const t = useT();
  const [save, error] = useSave(onClose);
  const [score, setScore] = useState<number | null>(null);
  const [note, setNote] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title={t('rt.addSatisfaction')} submitDisabled={score === null} onSubmit={() => save((db, ctx) => A.addSatisfaction(db, r.id, { score: score!, note }, ctx))}>
      <SheetGroup footer={t('rt.satisfactionHelp')}>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('dc.satisfaction')}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" role="radio" aria-checked={score === n} onClick={() => setScore(n)} className={cx('tnum h-10 w-10 rounded-full text-[16px] font-semibold', score === n ? 'bg-accent text-white' : 'bg-fill')}>{n}</button>
          ))}
        </div>
        <Field label={t('common.note')}>{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </SheetGroup>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

function LessonSheet({ r, open, onClose }: Base) {
  const t = useT();
  const [save, error] = useSave(onClose);
  const [text, setText] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title={t('rt.addLesson')} submitLabel={t('common.add')} submitDisabled={!text.trim()} onSubmit={() => save((db, ctx) => A.addLesson(db, r.id, text, ctx))}>
      <SheetGroup footer={t('rt.lessonHelp')}>
        <Field label={t('rt.lesson')}>{(id) => <TextArea id={id} rows={3} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
      </SheetGroup>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

function ThenSheet({ r, open, onClose }: Base) {
  const t = useT();
  return (
    <Sheet open={open} onClose={onClose} title={t('rt.then')}>
      <div className="rounded-xl bg-surface px-4">
        <dl>
          <KV k={t('rt.context')}>{r.context}</KV>
          <KV k={t('rt.reasoning')}>{r.reasoning}</KV>
          <KV k={t('rt.values')}>{r.values}</KV>
          <KV k={t('rt.expected')}>{r.expectedOutcome}</KV>
        </dl>
      </div>
      <Notice>{t('rt.hindsightNote')}</Notice>
    </Sheet>
  );
}

export function RetroDetail() {
  const { id = '' } = useParams();
  const t = useT();
  const nav = useNavigate();
  const db = useDB();
  const r = db.retrospectives.find((x) => x.id === id);
  const sheets = useSheets<SheetKey>();
  const [run, error] = useAction();
  useTitle(r?.title ?? '');

  if (!r) return <EmptyState action={<LinkButton to="/retro">{t('common.back')}</LinkButton>}>{t('common.notFound')}</EmptyState>;
  const chosen = chosenOption(r);
  const notChosen = r.options.filter((o) => !o.chosen);
  const reviews = db.reviews.filter((x) => x.targetId === r.id);
  const lastSat = r.satisfaction[r.satisfaction.length - 1];

  return (
    <>
      <PageHeader
        size="detail"
        back={{ to: '/retro', label: t('rt.title') }}
        title={r.title}
        subtitle={<span className="flex flex-wrap items-center gap-2"><SampleBadge show={r.isSample} /><span className="tnum">{t('rt.decidedOn')} {r.decidedOn ?? '–'}</span></span>}
        actions={
          <Menu
            label={t('common.actions')}
            trigger={<Ellipsis size={20} />}
            items={[
              { label: t('common.edit'), icon: <Pencil size={18} />, onSelect: () => sheets.show('edit') },
              { label: t('rt.addCf'), icon: <Waypoints size={18} />, onSelect: () => sheets.show('cf'), hidden: notChosen.length === 0 },
              { label: t('rt.addSatisfaction'), icon: <Smile size={18} />, onSelect: () => sheets.show('sat') },
              { label: t('rt.addLesson'), icon: <Lightbulb size={18} />, onSelect: () => sheets.show('lesson') },
              { label: t('llm.title'), icon: <Sparkles size={18} />, onSelect: () => sheets.show('llm') },
              {
                label: t('common.delete'),
                icon: <Trash2 size={18} />,
                destructive: true,
                onSelect: () => {
                  if (confirm(t('rt.confirmDelete')) && run(() => store.apply((d, ctx) => A.deleteEntity(d, 'retrospectives', r.id, ctx)))) nav('/retro');
                },
              },
            ]}
          />
        }
      />
      <ErrorText>{error}</ErrorText>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <div className="grid gap-3 md:grid-cols-2">
            <section className="rounded-2xl bg-surface p-5 shadow-card ring-2 ring-accent/60" aria-label={t('rt.actual')}>
              <div className="mb-1 text-[12px] font-semibold tracking-wide text-accent-ink uppercase">{t('rt.actualShort')}</div>
              <div className="mb-2 text-[17px] font-semibold">✓ {chosen?.label ?? '–'}</div>
              <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{r.actualOutcome || <span className="text-ink-3">{t('rt.noActual')}</span>}</p>
            </section>
            <section className="rounded-2xl border-2 border-dashed border-line-strong p-5" aria-label={t('rt.hypothetical')}>
              <div className="mb-1 text-[12px] font-semibold tracking-wide text-ink-2 uppercase">{t('rt.hypotheticalShort')}</div>
              {r.counterfactuals.length === 0 ? (
                <p className="text-[15px] text-ink-3">{notChosen.length ? t('rt.noCf') : t('rt.noAlternatives')}</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {r.counterfactuals.map((c) => (
                    <div key={c.id}>
                      <div className="mb-0.5 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
                        <strong className="text-ink">{r.options.find((o) => o.id === c.optionId)?.label}</strong>
                        <span>{t('rt.confidence')} {t(`rt.conf.${c.confidence}`)}</span>
                        {c.author.kind === 'llm' && <AuthorBadge author={c.author} />}
                      </div>
                      <p className="text-[15px] italic">{c.speculation}</p>
                    </div>
                  ))}
                </div>
              )}
              {notChosen.length > 0 && <button type="button" onClick={() => sheets.show('cf')} className="mt-3 text-[15px] text-accent-ink">{t('rt.addCf')}</button>}
            </section>
          </div>

          <section className="rounded-2xl bg-surface p-5 shadow-card" aria-label={t('rt.lessons')}>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[17px] font-semibold">{t('rt.lessons')}</h2>
              <Button size="sm" variant="tinted" onClick={() => sheets.show('lesson')}>{t('common.add')}</Button>
            </div>
            {r.lessons.length === 0 ? <p className="text-[15px] text-ink-3">{t('rt.noLessons')}</p> : (
              <ul className="flex flex-col">
                {r.lessons.map((l) => (
                  <li key={l.id} className="flex items-start gap-3 border-b border-line py-2.5 last:border-0">
                    <Lightbulb size={18} className="mt-0.5 shrink-0 text-warn" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px]">{l.text}</p>
                      {l.author.kind === 'llm' && <div className="mt-1"><AuthorBadge author={l.author} /></div>}
                    </div>
                    <button type="button" aria-label={t('common.remove')} onClick={() => run(() => store.apply((d, ctx) => A.removeLesson(d, r.id, l.id, ctx)))} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-fill hover:text-ink"><X size={16} /></button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <section className="rounded-2xl bg-surface p-5 shadow-card" aria-label={t('rt.satisfaction')}>
            <div className="flex items-baseline justify-between">
              <h2 className="text-[15px] font-semibold">{t('rt.satisfaction')}</h2>
              <button type="button" onClick={() => sheets.show('sat')} className="text-[15px] text-accent-ink">{t('rt.record')}</button>
            </div>
            {lastSat ? (
              <>
                <div className="tnum mt-1 text-[34px] font-bold">{lastSat.score}<span className="text-[18px] text-ink-2">/10</span></div>
                {r.satisfaction.length > 1 && <MiniLine points={r.satisfaction.map((s) => ({ at: s.at, v: s.score }))} height={56} />}
                {lastSat.note && <p className="text-[13px] text-ink-2">{lastSat.note}</p>}
              </>
            ) : <p className="mt-1 text-[15px] text-ink-3">{t('common.none')}</p>}
          </section>
          <InsetList>
            <ListRow onClick={() => sheets.show('then')} chevron icon={<RowIcon color="#5856d6"><BookOpen size={16} /></RowIcon>} label={t('rt.then')} />
            <ListRow
              onClick={() => sheets.show('reviews')}
              chevron
              icon={<RowIcon color="#af52de"><NotebookPen size={16} /></RowIcon>}
              label={t('rv.title')}
              accessory={reviews.some((x) => x.author.kind === 'llm') ? <Badge tone="llm"><Sparkles size={10} /> LLM</Badge> : undefined}
              value={String(reviews.length)}
            />
          </InsetList>
        </div>
      </div>

      <EditSheet r={r} open={sheets.is('edit')} onClose={sheets.close} />
      <CounterfactualSheet r={r} open={sheets.is('cf')} onClose={sheets.close} />
      <SatisfactionSheet r={r} open={sheets.is('sat')} onClose={sheets.close} />
      <LessonSheet r={r} open={sheets.is('lesson')} onClose={sheets.close} />
      <ThenSheet r={r} open={sheets.is('then')} onClose={sheets.close} />
      <ReviewsSheet
        open={sheets.is('reviews')}
        onClose={sheets.close}
        targetType="retrospective"
        targetId={r.id}
        onAdoptLesson={(text) => {
          const rv = db.reviews.find((x) => x.targetId === r.id && x.structured?.lessons.includes(text));
          if (run(() => store.apply((d, ctx) => A.addLesson(d, r.id, text, ctx, rv?.author ?? { kind: 'user' })))) toast(t('common.saved'));
        }}
      />
      <LlmReviewSheet open={sheets.is('llm')} onClose={sheets.close} targetType="retrospective" targetId={r.id} />
    </>
  );
}
