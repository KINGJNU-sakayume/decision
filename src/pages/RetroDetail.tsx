import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import * as A from '../domain/actions';
import { chosenOption } from '../domain/retrospective';
import type { Counterfactual, Retrospective } from '../domain/schema';
import { fmtDateTime } from '../i18n/format';
import { useT } from '../i18n/i18n';
import { store } from '../store/store';
import { MiniLine } from '../ui/charts/MiniLine';
import { useAction, useDB } from '../ui/hooks';
import { ReviewsPanel } from '../ui/Reviews';
import { AuthorBadge, Button, Card, EmptyState, ErrorText, Field, Input, KV, Notice, PageHeader, SampleBadge, Select, TextArea } from '../ui/ui';
import { OptionsEditor } from './Retrospectives';

function EditForm({ r, onDone }: { r: Retrospective; onDone: () => void }) {
  const t = useT();
  const [run, error] = useAction();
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
  return (
    <Card title={t('common.edit')}>
      <div className="flex flex-col gap-4">
        <Field label={t('rt.name')} required>{(id) => <Input id={id} value={f.title} onChange={(e) => set('title', e.target.value)} />}</Field>
        <Field label={t('rt.decidedOn')}>{(id) => <Input id={id} type="date" value={f.decidedOn} onChange={(e) => set('decidedOn', e.target.value)} />}</Field>
        <OptionsEditor options={f.options} onChange={(o) => set('options', o as typeof f.options)} />
        {(['context', 'reasoning', 'values', 'expectedOutcome', 'actualOutcome'] as const).map((k) => (
          <Field key={k} label={t(k === 'context' ? 'rt.context' : k === 'reasoning' ? 'rt.reasoning' : k === 'values' ? 'rt.values' : k === 'expectedOutcome' ? 'rt.expected' : 'rt.actual')} hint={k === 'actualOutcome' ? t('rt.actualHelp') : undefined}>
            {(id) => <TextArea id={id} value={f[k]} onChange={(e) => set(k, e.target.value)} />}
          </Field>
        ))}
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onDone}>{t('common.cancel')}</Button>
          <Button variant="primary" onClick={() => { if (run(() => store.apply((db, ctx) => A.updateRetrospective(db, r.id, { ...f, options: f.options.filter((o) => o.label.trim()) }, ctx)))) onDone(); }}>{t('common.save')}</Button>
        </div>
      </div>
    </Card>
  );
}

export function RetroDetail() {
  const { id = '' } = useParams();
  const t = useT();
  const nav = useNavigate();
  const db = useDB();
  const r = db.retrospectives.find((x) => x.id === id);
  const [run, error] = useAction();
  const [editing, setEditing] = useState(false);
  const [cfOption, setCfOption] = useState('');
  const [cfText, setCfText] = useState('');
  const [cfConf, setCfConf] = useState<Counterfactual['confidence']>('low');
  const [score, setScore] = useState('');
  const [scoreNote, setScoreNote] = useState('');
  const [lesson, setLesson] = useState('');

  if (!r) return <EmptyState action={<Link to="/retro"><Button>{t('common.back')}</Button></Link>}>404</EmptyState>;
  const chosen = chosenOption(r);
  const notChosen = r.options.filter((o) => !o.chosen);

  return (
    <>
      <PageHeader
        title={r.title}
        subtitle={<span className="flex flex-wrap items-center gap-2"><SampleBadge show={r.isSample} /><span className="tnum">{t('rt.decidedOn')} {r.decidedOn ?? '–'}</span><span>· {t('common.createdAt')} {fmtDateTime(r.createdAt)}</span></span>}
        actions={
          <>
            {!editing && <Button onClick={() => setEditing(true)}>{t('common.edit')}</Button>}
            <Button variant="ghost" onClick={() => { if (confirm(t('rt.confirmDelete')) && run(() => store.apply((d, ctx) => A.deleteEntity(d, 'retrospectives', r.id, ctx)))) nav('/retro'); }}>{t('common.delete')}</Button>
            <Link to="/retro"><Button variant="ghost">{t('common.back')}</Button></Link>
          </>
        }
      />
      <ErrorText>{error}</ErrorText>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
        <div className="flex min-w-0 flex-col gap-4">
          {editing ? (
            <EditForm r={r} onDone={() => setEditing(false)} />
          ) : (
            <Card title={t('rt.context')}>
              <dl>
                <KV k={t('rt.context')}>{r.context}</KV>
                <KV k={t('rt.reasoning')}>{r.reasoning}</KV>
                <KV k={t('rt.values')}>{r.values}</KV>
                <KV k={t('rt.expected')}>{r.expectedOutcome}</KV>
              </dl>
            </Card>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <section className="rounded-lg border-2 border-accent/50 bg-surface p-4" aria-label={t('rt.actual')}>
              <div className="mb-1 text-xs font-semibold tracking-wide text-accent-ink uppercase">● {t('rt.actual')}</div>
              <div className="mb-2 text-sm font-semibold">✓ {chosen?.label ?? '–'}</div>
              <p className="text-sm whitespace-pre-wrap">{r.actualOutcome || <span className="text-ink-2">–</span>}</p>
            </section>
            <section className="rounded-lg border-2 border-dashed border-line-strong bg-surface p-4" aria-label={t('rt.hypothetical')}>
              <div className="mb-1 text-xs font-semibold tracking-wide text-ink-2 uppercase">◌ {t('rt.hypothetical')}</div>
              <p className="mb-2 text-xs text-ink-2">{t('rt.hypotheticalHelp')}</p>
              <div className="flex flex-col gap-2">
                {r.counterfactuals.map((c) => (
                  <div key={c.id} className="rounded-md bg-surface-2 p-2 text-sm italic">
                    <div className="mb-1 flex flex-wrap items-center gap-2 text-xs not-italic text-ink-2">
                      <strong className="text-ink">{r.options.find((o) => o.id === c.optionId)?.label}</strong>
                      <span>{t('rt.confidence')}: {t(`rt.conf.${c.confidence}`)}</span>
                      <AuthorBadge author={c.author} />
                    </div>
                    {c.speculation}
                  </div>
                ))}
              </div>
              {notChosen.length > 0 && (
                <div className="mt-3 flex flex-col gap-2">
                  <Select aria-label={t('dc.option')} value={cfOption} onChange={(e) => setCfOption(e.target.value)}>
                    <option value="">{t('rt.notChosen')}…</option>
                    {notChosen.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </Select>
                  <TextArea aria-label={t('rt.speculation')} placeholder={t('rt.speculation')} rows={2} value={cfText} onChange={(e) => setCfText(e.target.value)} />
                  <div className="flex gap-2">
                    <Select aria-label={t('rt.confidence')} value={cfConf} onChange={(e) => setCfConf(e.target.value as Counterfactual['confidence'])}>
                      {(['low', 'medium', 'high'] as const).map((c) => <option key={c} value={c}>{t('rt.confidence')}: {t(`rt.conf.${c}`)}</option>)}
                    </Select>
                    <Button size="sm" className="h-10" onClick={() => { if (run(() => store.apply((d, ctx) => A.addCounterfactual(d, r.id, { optionId: cfOption, speculation: cfText, confidence: cfConf }, ctx)))) setCfText(''); }}>{t('rt.addCf')}</Button>
                  </div>
                </div>
              )}
            </section>
          </div>

          <ReviewsPanel targetType="retrospective" targetId={r.id} onAdoptLesson={(text) => {
            const rv = db.reviews.find((x) => x.targetId === r.id && x.structured?.lessons.includes(text));
            run(() => store.apply((d, ctx) => A.addLesson(d, r.id, text, ctx, rv?.author ?? { kind: 'user' })));
          }} />
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Card title={t('rt.satisfaction')}>
            {r.satisfaction.length > 0 && <MiniLine points={r.satisfaction.map((s) => ({ at: s.at, v: s.score }))} />}
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {r.satisfaction.map((s) => <li key={s.id} className="tnum flex gap-2"><span className="text-ink-2">{s.at.slice(0, 10)}</span><strong>{s.score}/10</strong><span className="text-ink-2">{s.note}</span></li>)}
            </ul>
            <div className="mt-3 flex flex-col gap-2">
              <div className="flex gap-2">
                <Input aria-label={t('dc.satisfaction')} type="number" min={1} max={10} placeholder="1–10" value={score} onChange={(e) => setScore(e.target.value)} className="tnum w-20" />
                <Input aria-label={t('common.note')} placeholder={t('common.note')} value={scoreNote} onChange={(e) => setScoreNote(e.target.value)} />
              </div>
              <Button size="sm" disabled={!score} onClick={() => { if (run(() => store.apply((d, ctx) => A.addSatisfaction(d, r.id, { score: Number(score), note: scoreNote }, ctx)))) { setScore(''); setScoreNote(''); } }}>{t('rt.addSatisfaction')}</Button>
            </div>
          </Card>

          <Card title={t('rt.lessons')}>
            <ul className="flex flex-col gap-2">
              {r.lessons.map((l) => (
                <li key={l.id} className="flex items-start gap-2 text-sm">
                  <span className="text-ink-2">•</span>
                  <div className="flex-1">
                    <p>{l.text}</p>
                    <AuthorBadge author={l.author} />
                  </div>
                  <Button size="sm" variant="ghost" aria-label={t('common.remove')} onClick={() => run(() => store.apply((d, ctx) => A.removeLesson(d, r.id, l.id, ctx)))}>×</Button>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-col gap-2">
              <TextArea aria-label={t('rt.addLesson')} rows={2} value={lesson} onChange={(e) => setLesson(e.target.value)} />
              <Button size="sm" disabled={!lesson.trim()} onClick={() => { if (run(() => store.apply((d, ctx) => A.addLesson(d, r.id, lesson, ctx)))) setLesson(''); }}>{t('rt.addLesson')}</Button>
            </div>
          </Card>
          <Notice>{t('rt.hindsightNote')}</Notice>
        </div>
      </div>
    </>
  );
}
