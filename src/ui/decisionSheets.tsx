import { useState } from 'react';
import { ChevronDown, Lock, Minus, Plus, Trash2 } from 'lucide-react';
import * as A from '../domain/actions';
import { weightedScores } from '../domain/decision';
import type { Criterion, Decision, DecisionOption, Prediction } from '../domain/schema';
import { fmtValue } from '../i18n/format';
import { useT } from '../i18n/i18n';
import { store } from '../store/store';
import { useAction, useToday } from './hooks';
import { Sheet, SheetGroup } from './Sheet';
import { toast } from './Toast';
import { Button, cx, ErrorText, Field, Input, Notice, Segmented, TextArea } from './ui';

type Base = { d: Decision; open: boolean; onClose: () => void };
const newId = () => crypto.randomUUID();

function useSave(onClose: () => void) {
  const t = useT();
  const [run, error] = useAction();
  const save = (fn: Parameters<typeof store.apply>[0], msg = t('common.saved')) => {
    if (run(() => store.apply(fn))) {
      toast(msg);
      onClose();
    }
  };
  return [save, error] as const;
}

export function BasicsSheet({ d, open, onClose }: Base) {
  const t = useT();
  const [save, error] = useSave(onClose);
  const [title, setTitle] = useState(d.title);
  const [question, setQuestion] = useState(d.question);
  const [context, setContext] = useState(d.context);
  const [interval, setInterval] = useState(d.reviewIntervalDays ? String(d.reviewIntervalDays) : '');
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('dc.editBasics')}
      submitDisabled={!title.trim()}
      onSubmit={() => save((db, ctx) => A.updateDecision(db, d.id, { title, question, context, reviewIntervalDays: interval ? Number(interval) : null }, ctx))}
    >
      <SheetGroup>
        <Field label={t('dc.name')} required>{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
        <Field label={t('dc.question')}>{(id) => <TextArea id={id} rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} />}</Field>
        <Field label={t('dc.context')}>{(id) => <TextArea id={id} rows={3} value={context} onChange={(e) => setContext(e.target.value)} />}</Field>
      </SheetGroup>
      <SheetGroup footer={t('dc.intervalHelp')}>
        <Field label={t('dc.interval')}>{(id) => <Input id={id} type="number" inputMode="numeric" min={1} value={interval} onChange={(e) => setInterval(e.target.value)} className="tnum w-32" />}</Field>
      </SheetGroup>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

const DETAIL_KEYS = ['pros', 'cons', 'cost', 'risk', 'expectedEffect'] as const;

export function OptionsSheet({ d, open, onClose }: Base) {
  const t = useT();
  const [save, error] = useSave(onClose);
  const [options, setOptions] = useState<DecisionOption[]>(d.options.length ? d.options : []);
  const [expanded, setExpanded] = useState<string | null>(null);
  const upd = (id: string, k: keyof DecisionOption, v: string) => setOptions(options.map((o) => (o.id === id ? { ...o, [k]: v } : o)));
  return (
    <Sheet open={open} onClose={onClose} title={t('dc.editOptions')} onSubmit={() => save((db, ctx) => A.updateDecision(db, d.id, { options }, ctx))}>
      {options.map((o, i) => (
        <div key={o.id} className="rounded-xl bg-surface p-4">
          <div className="flex items-center gap-2">
            <Input aria-label={`${t('dc.option')} ${i + 1}`} value={o.label} onChange={(e) => upd(o.id, 'label', e.target.value)} placeholder={`${t('dc.option')} ${i + 1}`} className="font-semibold" />
            <button type="button" aria-label={t('common.remove')} onClick={() => setOptions(options.filter((x) => x.id !== o.id))} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-bad hover:bg-bad/10">
              <Trash2 size={18} />
            </button>
          </div>
          <button type="button" aria-expanded={expanded === o.id} onClick={() => setExpanded(expanded === o.id ? null : o.id)} className="mt-2 flex items-center gap-1 px-1 text-[14px] text-accent-ink">
            <ChevronDown size={16} className={cx('transition-transform', expanded !== o.id && '-rotate-90')} />
            {t('dc.optionDetails')}
          </button>
          {expanded === o.id && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {DETAIL_KEYS.map((k) => (
                <Field key={k} label={t(k === 'expectedEffect' ? 'dc.effect' : (`dc.${k}` as const))}>
                  {(id) => <TextArea id={id} rows={2} value={o[k]} onChange={(e) => upd(o.id, k, e.target.value)} />}
                </Field>
              ))}
            </div>
          )}
        </div>
      ))}
      <button
        type="button"
        onClick={() => setOptions([...options, { id: newId(), label: '', description: '', pros: '', cons: '', cost: '', risk: '', expectedEffect: '', scores: {} }])}
        className="flex items-center gap-2 rounded-xl bg-surface px-4 py-3 text-[16px] text-accent-ink"
      >
        <Plus size={18} /> {t('dc.addOption')}
      </button>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

function Stepper({ value, onChange, min, max, label }: { value: number; onChange: (v: number) => void; min: number; max: number; label: string }) {
  return (
    <div className="flex shrink-0 items-center rounded-[9px] bg-fill" role="group" aria-label={label}>
      <button type="button" aria-label={`${label} −`} disabled={value <= min} onClick={() => onChange(value - 1)} className="flex h-8 w-9 items-center justify-center disabled:opacity-30"><Minus size={16} /></button>
      <span className="tnum w-6 text-center text-[15px] font-semibold" aria-live="polite">{value}</span>
      <button type="button" aria-label={`${label} +`} disabled={value >= max} onClick={() => onChange(value + 1)} className="flex h-8 w-9 items-center justify-center disabled:opacity-30"><Plus size={16} /></button>
    </div>
  );
}

/** Criteria with weights, and each option's 1–5 score per criterion. */
export function CriteriaSheet({ d, open, onClose }: Base) {
  const t = useT();
  const [save, error] = useSave(onClose);
  const [criteria, setCriteria] = useState<Criterion[]>(d.criteria);
  const [options, setOptions] = useState<DecisionOption[]>(d.options);
  const named = criteria.filter((c) => c.name.trim());
  const setScore = (oid: string, cid: string, s: number | null) =>
    setOptions(options.map((o) => {
      if (o.id !== oid) return o;
      const scores = { ...o.scores };
      if (s === null) delete scores[cid];
      else scores[cid] = s;
      return { ...o, scores };
    }));
  return (
    <Sheet open={open} onClose={onClose} title={t('dc.editCriteria')} onSubmit={() => save((db, ctx) => A.updateDecision(db, d.id, { criteria, options }, ctx))}>
      <SheetGroup title={t('dc.criteria')} footer={t('dc.weightHelp')}>
        {criteria.map((c, i) => (
          <div key={c.id} className="flex items-center gap-2">
            <Input aria-label={`${t('dc.criterion')} ${i + 1}`} value={c.name} onChange={(e) => setCriteria(criteria.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)))} placeholder={`${t('dc.criterion')} ${i + 1}`} />
            <Stepper label={t('dc.weight')} value={c.weight} min={0} max={10} onChange={(w) => setCriteria(criteria.map((x) => (x.id === c.id ? { ...x, weight: w } : x)))} />
            <button type="button" aria-label={t('common.remove')} onClick={() => setCriteria(criteria.filter((x) => x.id !== c.id))} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-bad hover:bg-bad/10"><Trash2 size={18} /></button>
          </div>
        ))}
        <button type="button" onClick={() => setCriteria([...criteria, { id: newId(), name: '', weight: 3 }])} className="flex items-center gap-2 text-left text-[16px] text-accent-ink"><Plus size={18} /> {t('dc.addCriterion')}</button>
      </SheetGroup>
      {named.length > 0 && options.filter((o) => o.label.trim()).map((o) => (
        <SheetGroup key={o.id} title={o.label} footer={undefined}>
          {named.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[15px]">{c.name}</span>
              <Segmented
                label={`${o.label} / ${c.name}`}
                value={String(o.scores[c.id] ?? '')}
                onChange={(v) => setScore(o.id, c.id, v ? Number(v) : null)}
                options={[{ value: '', label: '–' }, ...[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))]}
              />
            </div>
          ))}
        </SheetGroup>
      ))}
      {named.length > 0 && <p className="px-4 text-[12px] text-ink-2">{t('dc.matrixHelp')}</p>}
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

type PredRow = Omit<Prediction, 'expected'> & { expected: string };

export function PredictionsSheet({ d, open, onClose }: Base) {
  const t = useT();
  const [save, error] = useSave(onClose);
  const [preds, setPreds] = useState<PredRow[]>(d.predictions.map((p) => ({ ...p, expected: String(p.expected) })));
  const upd = (id: string, patch: Partial<PredRow>) => setPreds(preds.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('dc.predictions')}
      onSubmit={() =>
        save((db, ctx) =>
          A.updateDecision(db, d.id, { predictions: preds.map((p) => ({ ...p, expected: p.kind === 'text' ? p.expected : p.expected.trim() === '' ? NaN : Number(p.expected) })) }, ctx),
        )
      }
    >
      <p className="px-1 text-[13px] text-ink-2">{t('dc.predictionsHelp')}</p>
      {preds.map((p, i) => (
        <div key={p.id} className="flex flex-col gap-3 rounded-xl bg-surface p-4">
          <div className="flex items-center gap-2">
            <Input aria-label={`${t('dc.metric')} ${i + 1}`} value={p.metric} onChange={(e) => upd(p.id, { metric: e.target.value })} placeholder={t('dc.metricPh')} />
            <button type="button" aria-label={t('common.remove')} onClick={() => setPreds(preds.filter((x) => x.id !== p.id))} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-bad hover:bg-bad/10"><Trash2 size={18} /></button>
          </div>
          <Segmented full label={t('dc.kind')} value={p.kind} onChange={(k) => upd(p.id, { kind: k })} options={[{ value: 'number', label: t('dc.kind.number') }, { value: 'scale', label: t('dc.kind.scale') }, { value: 'text', label: t('dc.kind.text') }]} />
          <div className="flex gap-2">
            <Input aria-label={`${t('dc.expected')} ${i + 1}`} inputMode={p.kind === 'text' ? 'text' : 'decimal'} value={p.expected} onChange={(e) => upd(p.id, { expected: e.target.value })} placeholder={t('dc.expected')} />
            {p.kind === 'number' && <Input aria-label={`${t('dc.unit')} ${i + 1}`} value={p.unit} onChange={(e) => upd(p.id, { unit: e.target.value })} placeholder={t('dc.unit')} className="w-24" />}
          </div>
        </div>
      ))}
      <button type="button" onClick={() => setPreds([...preds, { id: newId(), metric: '', kind: 'number', expected: '', unit: '' }])} className="flex items-center gap-2 rounded-xl bg-surface px-4 py-3 text-[16px] text-accent-ink">
        <Plus size={18} /> {t('dc.addPrediction')}
      </button>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

export function DecideSheet({ d, open, onClose }: Base) {
  const t = useT();
  const [save, error] = useSave(onClose);
  const ws = weightedScores(d);
  const [chosen, setChosen] = useState('');
  const [reason, setReason] = useState('');
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('dc.decide')}
      submitLabel={t('dc.decideBtn')}
      submitDisabled={!chosen}
      onSubmit={() => save((db, ctx) => A.decide(db, d.id, { chosenOptionId: chosen, reason }, ctx), t('toast.decided'))}
    >
      <div role="radiogroup" aria-label={t('dc.choose')} className="overflow-hidden rounded-xl bg-surface">
        {d.options.map((o) => {
          const w = ws.find((x) => x.optionId === o.id)?.weighted;
          return (
            <label key={o.id} className="relative flex cursor-pointer items-center gap-3 px-4 py-3 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-line last:after:hidden">
              <input type="radio" name="chosen" value={o.id} checked={chosen === o.id} onChange={() => setChosen(o.id)} className="h-5 w-5 accent-[var(--accent)]" />
              <span className="flex-1 text-[16px]">{o.label}</span>
              {w != null && <span className="tnum text-[14px] text-ink-2">{w.toFixed(2)}</span>}
            </label>
          );
        })}
      </div>
      <SheetGroup>
        <Field label={t('dc.reason')}>{(id) => <TextArea id={id} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
      </SheetGroup>
      <Notice tone="warn" icon={<Lock size={14} />}>{t('dc.decideHelp')}</Notice>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

export function CheckInSheet({ d, open, onClose }: Base) {
  const t = useT();
  const today = useToday();
  const [save, error] = useSave(onClose);
  const [date, setDate] = useState(today);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [sat, setSat] = useState<number | null>(null);
  const [note, setNote] = useState('');
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('dc.checkin')}
      onSubmit={() => {
        const actuals: Record<string, number | string> = {};
        for (const p of d.predictions) {
          const v = (vals[p.id] ?? '').trim();
          if (v) actuals[p.id] = p.kind === 'text' ? v : Number(v);
        }
        save((db, ctx) => A.addCheckIn(db, d.id, { date, actuals, satisfaction: sat, note }, ctx), t('toast.checkedIn'));
      }}
    >
      <SheetGroup>
        <Field label={t('common.date')}>{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
      </SheetGroup>
      {d.predictions.length > 0 && (
        <SheetGroup title={t('dc.actualTitle')} footer={t('dc.actualHelp')}>
          {d.predictions.map((p) => (
            <Field key={p.id} label={<>{p.metric} <span className="font-normal text-ink-3">· {t('dc.expected')} {fmtValue(p.expected, p.unit)}</span></>}>
              {(id) => (
                <div className="flex items-center gap-2">
                  <Input id={id} inputMode={p.kind === 'text' ? 'text' : 'decimal'} type={p.kind === 'text' ? 'text' : 'number'} step="any" min={p.kind === 'scale' ? 1 : undefined} max={p.kind === 'scale' ? 10 : undefined} value={vals[p.id] ?? ''} onChange={(e) => setVals({ ...vals, [p.id]: e.target.value })} />
                  {p.unit && <span className="text-[15px] text-ink-2">{p.unit}</span>}
                </div>
              )}
            </Field>
          ))}
        </SheetGroup>
      )}
      <SheetGroup>
        <Field label={t('dc.satisfaction')}>
          {() => (
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('dc.satisfaction')}>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" role="radio" aria-checked={sat === n} onClick={() => setSat(sat === n ? null : n)} className={cx('tnum h-9 w-9 rounded-full text-[15px] font-semibold', sat === n ? 'bg-accent text-white' : 'bg-fill text-ink')}>
                  {n}
                </button>
              ))}
            </div>
          )}
        </Field>
        <Field label={t('common.note')}>{(id) => <TextArea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </SheetGroup>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

export function CloseSheet({ d, open, onClose }: Base) {
  const t = useT();
  const [save, error] = useSave(onClose);
  const [note, setNote] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title={t('dc.close')} submitLabel={t('dc.closeBtn')} onSubmit={() => save((db, ctx) => A.closeDecision(db, d.id, note, ctx))}>
      <SheetGroup footer={t('dc.closeHelp')}>
        <Field label={t('dc.closeNote')}>{(id) => <TextArea id={id} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </SheetGroup>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

/** Read-only options × criteria table with weighted means. */
export function Matrix({ options, criteria, chosenId }: { options: DecisionOption[]; criteria: Criterion[]; chosenId?: string | null }) {
  const t = useT();
  const ws = weightedScores({ options, criteria });
  const best = Math.max(...ws.map((w) => w.weighted ?? -1));
  if (!options.length || !criteria.length) return <p className="text-[15px] text-ink-2">{t('common.none')}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] border-separate border-spacing-0 text-[14px]">
        <thead>
          <tr className="text-left text-[12px] text-ink-2">
            <th className="sticky left-0 bg-surface py-2 pr-3 font-medium">{t('dc.option')}</th>
            {criteria.map((c) => (
              <th key={c.id} className="px-2 py-2 text-center font-medium">{c.name}<div className="tnum font-normal text-ink-3">×{c.weight}</div></th>
            ))}
            <th className="py-2 pl-3 text-right font-medium">{t('dc.weighted')}</th>
          </tr>
        </thead>
        <tbody>
          {options.map((o) => {
            const w = ws.find((x) => x.optionId === o.id)!;
            return (
              <tr key={o.id}>
                <td className={cx('sticky left-0 border-t border-line bg-surface py-2.5 pr-3 font-medium', chosenId === o.id && 'text-accent-ink')}>{chosenId === o.id && '✓ '}{o.label}</td>
                {criteria.map((c) => <td key={c.id} className="tnum border-t border-line px-2 py-2.5 text-center">{o.scores[c.id] ?? '–'}</td>)}
                <td className={cx('tnum border-t border-line py-2.5 pl-3 text-right', w.weighted === best && 'font-bold')}>{w.weighted !== null ? w.weighted.toFixed(2) : '–'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Horizontal bars of weighted scores (1–5), leader highlighted. */
export function ScoreBars({ d, limit }: { d: Decision; limit?: number }) {
  const t = useT();
  const ws = weightedScores(d);
  const rows = d.options
    .map((o) => ({ o, w: ws.find((x) => x.optionId === o.id)! }))
    .sort((a, b) => (b.w.weighted ?? -1) - (a.w.weighted ?? -1))
    .slice(0, limit);
  const best = rows[0]?.w.weighted ?? null;
  if (!rows.length) return <p className="text-[15px] text-ink-2">{t('dc.noOptions')}</p>;
  return (
    <ul className="flex flex-col gap-2.5">
      {rows.map(({ o, w }) => {
        const lead = w.weighted !== null && w.weighted === best;
        return (
          <li key={o.id}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-[15px]">
              <span className={cx('min-w-0 truncate', lead && 'font-semibold')}>{o.label}</span>
              <span className="tnum shrink-0 text-[13px] text-ink-2">{w.weighted !== null ? w.weighted.toFixed(2) : t('dc.unscored')}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-fill" aria-hidden>
              <div className={cx('h-full rounded-full', lead ? 'bg-accent' : 'bg-ink-3')} style={{ width: `${w.weighted ? (w.weighted / 5) * 100 : 0}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function DeleteDraftButton({ onDelete }: { onDelete: () => void }) {
  const t = useT();
  return <Button variant="destructive" onClick={onDelete}><Trash2 size={16} /> {t('dc.deleteDraft')}</Button>;
}
