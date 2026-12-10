import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import * as A from '../domain/actions';
import { predictionRows, weightedScores } from '../domain/decision';
import type { Criterion, Decision, DecisionOption, Prediction } from '../domain/schema';
import { fmtDate, fmtPct, fmtValue } from '../i18n/format';
import { useT } from '../i18n/i18n';
import { store, useStore } from '../store/store';
import { MiniLine } from '../ui/charts/MiniLine';
import { useAction, useDB, useToday } from '../ui/hooks';
import { ReviewsPanel } from '../ui/Reviews';
import { Badge, Button, Card, cx, EmptyState, ErrorText, Field, Input, KV, More, Notice, PageHeader, SampleBadge, Select, TextArea } from '../ui/ui';
import { DecisionStatus } from './Decisions';

const newId = () => crypto.randomUUID();

/** Options × criteria table with weighted means. Editable while draft. */
function Matrix({ options, criteria, chosenId, onScore }: { options: DecisionOption[]; criteria: Criterion[]; chosenId?: string | null; onScore?: (optionId: string, criterionId: string, score: number | null) => void }) {
  const t = useT();
  const ws = weightedScores({ options, criteria });
  const best = Math.max(...ws.map((w) => w.weighted ?? -1));
  if (!options.length) return <p className="text-sm text-ink-2">{t('common.none')}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="text-left text-xs text-ink-2">
            <th className="sticky left-0 bg-surface py-2 pr-3 font-medium">{t('dc.option')}</th>
            {criteria.map((c) => (
              <th key={c.id} className="px-2 py-2 text-center font-medium">
                {c.name}
                <div className="tnum font-normal">×{c.weight}</div>
              </th>
            ))}
            <th className="py-2 pl-3 text-right font-medium">{t('dc.weighted')}</th>
          </tr>
        </thead>
        <tbody>
          {options.map((o) => {
            const w = ws.find((x) => x.optionId === o.id)!;
            const isBest = w.weighted !== null && w.weighted === best;
            return (
              <tr key={o.id} className={cx(chosenId === o.id && 'bg-accent-wash')}>
                <td className={cx('sticky left-0 border-t border-line py-2 pr-3 font-medium', chosenId === o.id ? 'bg-accent-wash' : 'bg-surface')}>
                  {chosenId === o.id && <span className="mr-1 text-accent-ink">✓</span>}
                  {o.label}
                </td>
                {criteria.map((c) => (
                  <td key={c.id} className="border-t border-line px-2 py-1.5 text-center">
                    {onScore ? (
                      <select
                        aria-label={`${o.label} / ${c.name}`}
                        value={o.scores[c.id] ?? ''}
                        onChange={(e) => onScore(o.id, c.id, e.target.value ? Number(e.target.value) : null)}
                        className="tnum h-9 w-14 rounded border border-line-strong bg-surface text-center"
                      >
                        <option value="">–</option>
                        {[1, 2, 3, 4, 5].map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    ) : (
                      <span className="tnum">{o.scores[c.id] ?? '–'}</span>
                    )}
                  </td>
                ))}
                <td className="tnum border-t border-line py-2 pl-3 text-right">
                  <span className={cx(isBest && 'font-bold')}>{w.weighted !== null ? w.weighted.toFixed(2) : '–'}</span>
                  {w.missing > 0 && <div className="text-[11px] text-ink-2">{t('dc.missing', { n: w.missing })}</div>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function DraftEditor({ d }: { d: Decision }) {
  const t = useT();
  const nav = useNavigate();
  const [run, error] = useAction();
  const [title, setTitle] = useState(d.title);
  const [question, setQuestion] = useState(d.question);
  const [context, setContext] = useState(d.context);
  const [options, setOptions] = useState<DecisionOption[]>(d.options);
  const [criteria, setCriteria] = useState<Criterion[]>(d.criteria);
  const [preds, setPreds] = useState<(Omit<Prediction, 'expected'> & { expected: string })[]>(d.predictions.map((p) => ({ ...p, expected: String(p.expected) })));
  const [interval, setInterval] = useState(d.reviewIntervalDays ? String(d.reviewIntervalDays) : '14');
  const [chosen, setChosen] = useState('');
  const [reason, setReason] = useState('');
  const [saved, setSaved] = useState(false);

  const patch = () => ({
    title,
    question,
    context,
    options,
    criteria,
    reviewIntervalDays: interval ? Number(interval) : null,
    predictions: preds.map((p) => ({ ...p, expected: p.kind === 'text' ? p.expected : p.expected.trim() === '' ? NaN : Number(p.expected) })),
  });
  const updOpt = (id: string, k: keyof DecisionOption, v: string) => setOptions(options.map((o) => (o.id === id ? { ...o, [k]: v } : o)));

  return (
    <div className="flex flex-col gap-4">
      <Card title={t('dc.name')}>
        <div className="grid gap-4">
          <Field label={t('dc.name')} required>{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
          <Field label={t('dc.question')}>{(id) => <TextArea id={id} rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} />}</Field>
          <Field label={t('dc.context')}>{(id) => <TextArea id={id} rows={2} value={context} onChange={(e) => setContext(e.target.value)} />}</Field>
        </div>
      </Card>

      <Card title={t('dc.options')} actions={<Button size="sm" variant="ghost" onClick={() => setOptions([...options, { id: newId(), label: '', description: '', pros: '', cons: '', cost: '', risk: '', expectedEffect: '', scores: {} }])}>+ {t('dc.addOption')}</Button>}>
        <div className="flex flex-col gap-3">
          {options.map((o, i) => (
            <div key={o.id} className="rounded-md border border-line p-3">
              <div className="flex gap-2">
                <Input aria-label={`${t('dc.option')} ${i + 1}`} value={o.label} onChange={(e) => updOpt(o.id, 'label', e.target.value)} placeholder={`${t('dc.option')} ${i + 1}`} className="font-medium" />
                <Button variant="ghost" aria-label={t('common.remove')} onClick={() => setOptions(options.filter((x) => x.id !== o.id))}>×</Button>
              </div>
              <div className="mt-3">
                <More label={`${t('dc.pros')} · ${t('dc.cons')} · ${t('dc.cost')} · ${t('dc.risk')} · ${t('dc.effect')}`}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(['pros', 'cons', 'cost', 'risk', 'expectedEffect'] as const).map((k) => (
                      <Field key={k} label={t(k === 'expectedEffect' ? 'dc.effect' : (`dc.${k}` as const))}>
                        {(id) => <TextArea id={id} rows={2} value={o[k]} onChange={(e) => updOpt(o.id, k, e.target.value)} />}
                      </Field>
                    ))}
                  </div>
                </More>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title={t('dc.criteria')} actions={<Button size="sm" variant="ghost" onClick={() => setCriteria([...criteria, { id: newId(), name: '', weight: 3 }])}>+ {t('dc.addCriterion')}</Button>}>
        <div className="flex flex-col gap-2">
          {criteria.map((c, i) => (
            <div key={c.id} className="flex items-center gap-2">
              <Input aria-label={`${t('dc.criterion')} ${i + 1}`} value={c.name} onChange={(e) => setCriteria(criteria.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)))} placeholder={`${t('dc.criterion')} ${i + 1}`} />
              <Input aria-label={t('dc.weight')} type="number" min={0} max={10} step={1} value={c.weight} onChange={(e) => setCriteria(criteria.map((x) => (x.id === c.id ? { ...x, weight: Number(e.target.value) } : x)))} className="tnum w-20 text-right" />
              <Button variant="ghost" aria-label={t('common.remove')} onClick={() => setCriteria(criteria.filter((x) => x.id !== c.id))}>×</Button>
            </div>
          ))}
          {criteria.length > 0 && <p className="text-xs text-ink-2">{t('dc.weight')}</p>}
        </div>
      </Card>

      {criteria.length > 0 && options.length > 0 && (
        <Card title={t('dc.matrix')}>
          <p className="mb-3 text-xs text-ink-2">{t('dc.matrixHelp')}</p>
          <Matrix
            options={options.filter((o) => o.label.trim())}
            criteria={criteria.filter((c) => c.name.trim())}
            onScore={(oid, cid, s) =>
              setOptions(options.map((o) => {
                if (o.id !== oid) return o;
                const scores = { ...o.scores };
                if (s === null) delete scores[cid];
                else scores[cid] = s;
                return { ...o, scores };
              }))
            }
          />
        </Card>
      )}

      <Card title={t('dc.predictions')} actions={<Button size="sm" variant="ghost" onClick={() => setPreds([...preds, { id: newId(), metric: '', kind: 'number', expected: '', unit: '' }])}>+ {t('dc.addPrediction')}</Button>}>
        <p className="mb-3 text-xs text-ink-2">{t('dc.predictionsHelp')}</p>
        <div className="flex flex-col gap-2">
          {preds.map((p, i) => (
            <div key={p.id} className="grid grid-cols-[1fr_auto] gap-2 rounded-md border border-line p-2 sm:grid-cols-[2fr_1fr_1fr_0.7fr_auto] sm:border-0 sm:p-0">
              <Input aria-label={`${t('dc.metric')} ${i + 1}`} value={p.metric} onChange={(e) => setPreds(preds.map((x) => (x.id === p.id ? { ...x, metric: e.target.value } : x)))} placeholder={t('dc.metric')} className="col-span-1" />
              <Button variant="ghost" aria-label={t('common.remove')} className="sm:order-last" onClick={() => setPreds(preds.filter((x) => x.id !== p.id))}>×</Button>
              <Select aria-label={t('dc.kind')} value={p.kind} onChange={(e) => setPreds(preds.map((x) => (x.id === p.id ? { ...x, kind: e.target.value as Prediction['kind'] } : x)))}>
                <option value="number">{t('dc.kind.number')}</option>
                <option value="scale">{t('dc.kind.scale')}</option>
                <option value="text">{t('dc.kind.text')}</option>
              </Select>
              <Input aria-label={`${t('dc.expected')} ${i + 1}`} inputMode={p.kind === 'text' ? 'text' : 'decimal'} value={p.expected} onChange={(e) => setPreds(preds.map((x) => (x.id === p.id ? { ...x, expected: e.target.value } : x)))} placeholder={t('dc.expected')} />
              <Input aria-label={t('dc.unit')} value={p.unit} onChange={(e) => setPreds(preds.map((x) => (x.id === p.id ? { ...x, unit: e.target.value } : x)))} placeholder={t('dc.unit')} />
            </div>
          ))}
        </div>
        <div className="mt-4 max-w-48">
          <Field label={t('dc.interval')}>{(id) => <Input id={id} type="number" min={1} value={interval} onChange={(e) => setInterval(e.target.value)} className="tnum" />}</Field>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {saved && <span className="text-sm text-good">✓ {t('common.save')}</span>}
        <Button variant="danger" onClick={() => { if (confirm(t('dc.confirmDelete')) && run(() => store.apply((db, ctx) => A.deleteEntity(db, 'decisions', d.id, ctx)))) nav('/decisions'); }}>{t('dc.deleteDraft')}</Button>
        <Button onClick={() => { if (run(() => store.apply((db, ctx) => A.updateDecision(db, d.id, patch(), ctx)))) { setSaved(true); setTimeout(() => setSaved(false), 2000); } }}>{t('dc.saveDraft')}</Button>
      </div>

      <Card title={`🔒 ${t('dc.decide')}`}>
        <div className="flex flex-col gap-3">
          <Notice tone="warn">{t('dc.decideHelp')}</Notice>
          <Field label={t('dc.choose')} required>
            {(id) => (
              <Select id={id} value={chosen} onChange={(e) => setChosen(e.target.value)}>
                <option value="">–</option>
                {options.filter((o) => o.label.trim()).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </Select>
            )}
          </Field>
          <Field label={t('dc.reason')}>{(id) => <TextArea id={id} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          <div className="flex justify-end">
            <Button variant="primary" onClick={() => run(() => store.apply((db, ctx) => A.decide(A.updateDecision(db, d.id, patch(), ctx), d.id, { chosenOptionId: chosen, reason }, ctx)))}>{t('dc.decide')}</Button>
          </div>
        </div>
      </Card>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

function CheckInForm({ d }: { d: Decision }) {
  const t = useT();
  const today = useToday();
  const [run, error] = useAction();
  const [date, setDate] = useState(today);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [sat, setSat] = useState('');
  const [note, setNote] = useState('');
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const actuals: Record<string, number | string> = {};
    for (const p of d.predictions) {
      const v = (vals[p.id] ?? '').trim();
      if (!v) continue;
      actuals[p.id] = p.kind === 'text' ? v : Number(v);
    }
    if (run(() => store.apply((db, ctx) => A.addCheckIn(db, d.id, { date, actuals, satisfaction: sat ? Number(sat) : null, note }, ctx)))) {
      setVals({});
      setSat('');
      setNote('');
    }
  };
  return (
    <Card title={t('dc.checkin')}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label={t('common.date')}>{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        {d.predictions.map((p) => (
          <Field key={p.id} label={<>{p.metric} <span className="font-normal text-ink-2">({t('dc.expected')} {fmtValue(p.expected, p.unit)})</span></>}>
            {(id) => (
              <div className="flex items-center gap-2">
                <Input id={id} inputMode={p.kind === 'text' ? 'text' : 'decimal'} type={p.kind === 'text' ? 'text' : 'number'} step="any" min={p.kind === 'scale' ? 1 : undefined} max={p.kind === 'scale' ? 10 : undefined} value={vals[p.id] ?? ''} onChange={(e) => setVals({ ...vals, [p.id]: e.target.value })} />
                {p.unit && <span className="text-sm text-ink-2">{p.unit}</span>}
              </div>
            )}
          </Field>
        ))}
        <Field label={t('dc.satisfaction')}>{(id) => <Input id={id} type="number" min={1} max={10} step={1} value={sat} onChange={(e) => setSat(e.target.value)} className="tnum w-24" />}</Field>
        <Field label={t('common.note')}>{(id) => <TextArea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" variant="primary">{t('dc.checkinBtn')}</Button>
      </form>
    </Card>
  );
}

function Tracking({ d }: { d: Decision }) {
  const t = useT();
  const [run, error] = useAction();
  const [closeNote, setCloseNote] = useState('');
  const rows = predictionRows(d);
  const sats = d.checkIns.filter((c) => c.satisfaction !== null).map((c) => ({ at: `${c.date}T12:00:00Z`, v: c.satisfaction! }));
  const chosen = d.options.find((o) => o.id === d.chosenOptionId);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
      <div className="flex min-w-0 flex-col gap-4">
        <Card title={t('dc.compare')}>
          {rows.length === 0 ? <p className="text-sm text-ink-2">{t('common.none')}</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-ink-2">
                  <tr>
                    <th className="py-1 pr-3 font-medium">{t('dc.metric')}</th>
                    <th className="py-1 pr-3 text-right font-medium">🔒 {t('dc.expected')}</th>
                    <th className="py-1 pr-3 text-right font-medium">{t('dc.actual')}</th>
                    <th className="py-1 pr-3 text-right font-medium">{t('dc.diff')}</th>
                    <th className="py-1 text-right font-medium">{t('dc.error')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.prediction.id} className="border-t border-line">
                      <td className="py-2 pr-3">{r.prediction.metric}{r.actualDate && <div className="tnum text-[11px] text-ink-2">{r.actualDate}</div>}</td>
                      <td className="tnum py-2 pr-3 text-right">{fmtValue(r.prediction.expected, r.prediction.unit)}</td>
                      <td className="tnum py-2 pr-3 text-right font-semibold">{fmtValue(r.actual, r.prediction.kind === 'text' ? '' : r.prediction.unit)}</td>
                      <td className="tnum py-2 pr-3 text-right">{r.diff === null ? '–' : `${r.diff > 0 ? '+' : ''}${r.diff.toLocaleString()}`}</td>
                      <td className="tnum py-2 text-right">{fmtPct(r.absPctError)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title={t('dc.matrix')} actions={<span className="text-xs text-ink-2">🔒 {t('common.locked')}</span>}>
          <Matrix options={d.options} criteria={d.criteria} chosenId={d.chosenOptionId} />
          <dl className="mt-4">
            <KV k={t('dc.chosen')}><strong>{chosen?.label}</strong></KV>
            <KV k={t('dc.reason')}>{d.decisionReason}</KV>
            <KV k={t('dc.decidedAt')}><span className="tnum">{fmtDate(d.decidedAt)}</span></KV>
            {d.options.map((o) => (o.pros || o.cons || o.cost || o.risk || o.expectedEffect) ? (
              <KV key={o.id} k={o.label}>
                {[['dc.pros', o.pros], ['dc.cons', o.cons], ['dc.cost', o.cost], ['dc.risk', o.risk], ['dc.effect', o.expectedEffect]].filter(([, v]) => v).map(([k, v]) => (
                  <div key={k}><span className="text-ink-2">{t(k as 'dc.pros')}:</span> {v}</div>
                ))}
              </KV>
            ) : null)}
          </dl>
        </Card>

        <Card title={`${t('dc.checkins')} · ${d.checkIns.length}`}>
          {sats.length > 0 && <div className="mb-3"><div className="mb-1 text-xs text-ink-2">{t('dc.satisfaction')}</div><MiniLine points={sats} /></div>}
          <div className="flex flex-col gap-2">
            {[...d.checkIns].reverse().map((c) => (
              <div key={c.id} className="rounded-md border border-line p-3 text-sm">
                <div className="tnum mb-1 flex items-center gap-2 text-xs text-ink-2">{c.date}{c.satisfaction !== null && <Badge>{t('dc.satisfaction')} {c.satisfaction}</Badge>}</div>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {Object.entries(c.actuals).map(([pid, v]) => {
                    const p = d.predictions.find((x) => x.id === pid);
                    return <span key={pid}><span className="text-ink-2">{p?.metric}:</span> <span className="tnum">{fmtValue(v, p?.kind === 'text' ? '' : p?.unit)}</span></span>;
                  })}
                </div>
                {c.note && <p className="mt-1 whitespace-pre-wrap">{c.note}</p>}
              </div>
            ))}
            {d.checkIns.length === 0 && <p className="text-sm text-ink-2">{t('common.none')}</p>}
          </div>
        </Card>
        <ReviewsPanel targetType="decision" targetId={d.id} />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        {d.status === 'decided' && <CheckInForm d={d} />}
        {d.status === 'decided' && (
          <Card title={t('dc.close')}>
            <div className="flex flex-col gap-2">
              <TextArea aria-label={t('dc.closeNote')} placeholder={t('dc.closeNote')} rows={2} value={closeNote} onChange={(e) => setCloseNote(e.target.value)} />
              <Button size="sm" onClick={() => run(() => store.apply((db, ctx) => A.closeDecision(db, d.id, closeNote, ctx)))}>{t('dc.close')}</Button>
              <ErrorText>{error}</ErrorText>
            </div>
          </Card>
        )}
        {d.status === 'closed' && d.closingNote && <Card title={t('dc.closeNote')}><p className="text-sm whitespace-pre-wrap">{d.closingNote}</p></Card>}
      </div>
    </div>
  );
}

export function DecisionDetail() {
  const { id = '' } = useParams();
  const t = useT();
  const db = useDB();
  const issues = useStore((s) => s.integrity.get(id));
  const d = db.decisions.find((x) => x.id === id);
  if (!d) return <EmptyState action={<Link to="/decisions"><Button>{t('common.back')}</Button></Link>}>404</EmptyState>;
  return (
    <>
      <PageHeader
        title={d.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <DecisionStatus d={d} />
            <SampleBadge show={d.isSample} />
            {d.question && <span>{d.question}</span>}
            {d.nextReviewAt && <span className="tnum">· {t('dc.nextReview')} {d.nextReviewAt}</span>}
          </span>
        }
        actions={<Link to="/decisions"><Button variant="ghost">{t('common.back')}</Button></Link>}
      />
      {issues && <div className="mb-4"><Notice tone="warn">⚠ {t('common.integrityWarning')}: {t('common.integrityHelp')}</Notice></div>}
      {d.status === 'draft' ? <DraftEditor key={d.id} d={d} /> : <Tracking d={d} />}
    </>
  );
}
