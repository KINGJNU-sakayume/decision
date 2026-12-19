import { useState } from 'react';
import { Lock } from 'lucide-react';
import * as A from '../domain/actions';
import { currentProbability } from '../domain/forecast';
import { hasPostmortem } from '../domain/insights';
import { probabilityAt } from '../domain/scoring';
import type { Forecast, Outcome } from '../domain/schema';
import { FORECAST_DOMAINS } from '../domain/constants';
import { fmtDateTime, fmtPct, splitTags } from '../i18n/format';
import { domainLabel, useT } from '../i18n/i18n';
import { store } from '../store/store';
import { Cover } from './Cover';
import { useAction, useDB } from './hooks';
import { Sheet, SheetGroup } from './Sheet';
import { toast } from './Toast';
import { AuthorBadge, Badge, cx, ErrorText, Field, Input, Notice, ProbabilityInput, Segmented, Select, TextArea } from './ui';

type Base = { f: Forecast; open: boolean; onClose: () => void };

export function ReviseSheet({ f, open, onClose }: Base) {
  const t = useT();
  const [run, error] = useAction();
  const cur = currentProbability(f);
  const [p, setP] = useState(cur);
  const [reason, setReason] = useState('');
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('fc.revise')}
      submitLabel={t('fc.reviseBtn')}
      submitDisabled={!reason.trim()}
      onSubmit={() => {
        if (run(() => store.apply((d, ctx) => A.reviseForecast(d, f.id, { probability: p, reason }, ctx)))) {
          toast(t('toast.revised', { p: fmtPct(p) }));
          onClose();
        }
      }}
    >
      <p className="px-1 text-[15px] leading-snug font-medium">{f.statement}</p>
      <SheetGroup footer={t('fc.reviseHelp')}>
        <Field label={t('fc.probability')}>{(id) => <ProbabilityInput id={id} value={p} onChange={setP} from={cur} />}</Field>
        <Field label={t('fc.reason')} required>{(id) => <TextArea id={id} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('fc.reasonPh')} />}</Field>
      </SheetGroup>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

export function ResolveSheet({ f, open, onClose }: Base) {
  const t = useT();
  const [run, error] = useAction();
  // no outcome is preselected: a resolution is final, so it must be an explicit choice
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('fc.resolve')}
      submitLabel={t('fc.resolveBtn')}
      submitDisabled={outcome === null || (!url.trim() && !note.trim())}
      onSubmit={() => {
        if (outcome === null) return;
        if (run(() => store.apply((d, ctx) => A.resolveForecast(d, f.id, { outcome, evidence: url ? [{ url }] : [], note }, ctx)))) {
          toast(t('toast.resolved'));
          onClose();
        }
      }}
    >
      <div className="px-1">
        <p className="text-[15px] leading-snug font-medium">{f.statement}</p>
        <p className="mt-1 text-[13px] text-ink-2">{t('fc.criteria')}: {f.resolutionCriteria}</p>
      </div>
      <SheetGroup>
        <Field label={t('fc.outcome')}>
          {() => (
            <Segmented
              full
              label={t('fc.outcome')}
              value={outcome}
              onChange={setOutcome}
              options={(['yes', 'no', 'annulled', 'ambiguous'] as const).map((o) => ({ value: o, label: t(`fc.outcomeShort.${o}`) }))}
            />
          )}
        </Field>
        <Field label={t('fc.evidenceUrl')}>{(id) => <Input id={id} type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />}</Field>
        <Field label={t('fc.evidenceNote')}>{(id) => <TextArea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </SheetGroup>
      <Notice icon={<Lock size={14} />}>{t('fc.resolveHelp')}</Notice>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

export function ClarifySheet({ f, open, onClose }: Base) {
  const t = useT();
  const [run, error] = useAction();
  const [text, setText] = useState('');
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('fc.clarifyAdd')}
      submitLabel={t('common.add')}
      submitDisabled={!text.trim()}
      onSubmit={() => {
        if (run(() => store.apply((d, ctx) => A.clarifyForecast(d, f.id, text, ctx)))) {
          toast(t('common.saved'));
          onClose();
        }
      }}
    >
      <SheetGroup footer={t('fc.clarifyHelp')}>
        <Field label={t('fc.clarify')}>{(id) => <TextArea id={id} rows={4} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
      </SheetGroup>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

export function CancelSheet({ f, open, onClose }: Base) {
  const t = useT();
  const [run, error] = useAction();
  const [reason, setReason] = useState('');
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('fc.cancel')}
      submitLabel={t('fc.cancelBtn')}
      destructive
      submitDisabled={!reason.trim()}
      onSubmit={() => {
        if (run(() => store.apply((d, ctx) => A.cancelForecast(d, f.id, reason, ctx)))) onClose();
      }}
    >
      <SheetGroup footer={t('fc.cancelHelp')}>
        <Field label={t('fc.cancelReason')} required>{(id) => <TextArea id={id} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
      </SheetGroup>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

export function CoverSheet({ f, open, onClose }: Base) {
  const t = useT();
  const [run, error] = useAction();
  const [url, setUrl] = useState(f.imageUrl);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('fc.cover')}
      onSubmit={() => {
        if (run(() => store.apply((d, ctx) => A.updateForecastMeta(d, f.id, { imageUrl: url }, ctx)))) {
          toast(t('common.saved'));
          onClose();
        }
      }}
    >
      <SheetGroup footer={t('fc.imageHelp')}>
        <Field label={t('fc.imageUrl')}>{(id) => <Input id={id} type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/image.jpg" />}</Field>
      </SheetGroup>
      <div>
        <div className="mb-1.5 px-4 text-[13px] text-ink-2 uppercase">{t('fc.coverPreview')}</div>
        <div className="overflow-hidden rounded-xl bg-surface">
          <Cover forecast={{ imageUrl: /^https?:\/\//.test(url.trim()) ? url.trim() : '', domain: f.domain }} className="h-36 w-full" iconSize={40} />
          <div className="p-3 text-[15px] font-semibold">{f.statement}</div>
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

/** Domain and tags are not part of the locked core, so they stay editable (also after resolution). */
export function ClassifySheet({ f, open, onClose }: Base) {
  const t = useT();
  const [run, error] = useAction();
  const [domain, setDomain] = useState(f.domain);
  const [tags, setTags] = useState(f.tags.join(', '));
  const domains = (FORECAST_DOMAINS as readonly string[]).includes(f.domain) ? [...FORECAST_DOMAINS] : [f.domain, ...FORECAST_DOMAINS];
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('fc.classify')}
      onSubmit={() => {
        if (run(() => store.apply((d, ctx) => A.updateForecastMeta(d, f.id, { domain, tags: splitTags(tags) }, ctx)))) {
          toast(t('common.saved'));
          onClose();
        }
      }}
    >
      <SheetGroup footer={t('fc.classifyHelp')}>
        <Field label={t('fc.domain')}>
          {(id) => (
            <Select id={id} value={domain} onChange={(e) => setDomain(e.target.value)}>
              {domains.map((d) => <option key={d} value={d}>{domainLabel(t, d)}</option>)}
            </Select>
          )}
        </Field>
        <Field label={t('common.tags')}>{(id) => <Input id={id} value={tags} onChange={(e) => setTags(e.target.value)} />}</Field>
      </SheetGroup>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

/** Read-only: every probability with its reason and hash chain. */
export function HistorySheet({ f, open, onClose }: Base) {
  const t = useT();
  return (
    <Sheet open={open} onClose={onClose} title={t('fc.history')}>
      <ol className="overflow-hidden rounded-xl bg-surface">
        {[...f.revisions].reverse().map((r, idx) => {
          const i = f.revisions.length - 1 - idx;
          const prev = f.revisions[i - 1];
          const delta = prev ? Math.round(r.probability * 100) - Math.round(prev.probability * 100) : null;
          return (
            <li key={r.id} className="relative flex gap-3 px-4 py-3 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-line last:after:hidden">
              <div className="w-16 shrink-0">
                <div className="tnum text-[20px] font-bold">{fmtPct(r.probability)}</div>
                {delta !== null && delta !== 0 && <div className={cx('tnum text-[12px] font-semibold', delta > 0 ? 'text-good' : 'text-bad')}>{delta > 0 ? '▲' : '▼'} {Math.abs(delta)}%p</div>}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[15px]">{r.reason}</div>
                <div className="tnum mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-ink-2">
                  {i === 0 ? <Badge>{t('fc.initial')}</Badge> : null}
                  {/* saved from a Life Hub proposal (ids typed in the app never start with lh_) */}
                  {r.id.startsWith('lh_') && <Badge tone="accent" className="lh-badge">{t('lh.from')}</Badge>}
                  {fmtDateTime(r.at)}
                  <span className="font-mono" title={r.hash}>#{r.hash.slice(0, 8)}</span>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="px-4 text-[12px] text-ink-2">{t('fc.historyHelp')}</p>
    </Sheet>
  );
}

export function ClarificationsSheet({ f, open, onClose, onAdd }: Base & { onAdd?: () => void }) {
  const t = useT();
  return (
    <Sheet open={open} onClose={onClose} title={t('fc.clarify')}>
      {f.clarifications.length === 0 ? (
        <p className="px-4 text-[15px] text-ink-2">{t('common.none')}</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {f.clarifications.map((c) => (
            <li key={c.id} className="rounded-xl bg-surface p-4">
              <p className="text-[15px] whitespace-pre-wrap">{c.text}</p>
              <div className="tnum mt-1.5 flex items-center gap-2 text-[12px] text-ink-2">{fmtDateTime(c.at)} <AuthorBadge author={c.author} /></div>
            </li>
          ))}
        </ol>
      )}
      {onAdd && <button type="button" onClick={onAdd} className="rounded-xl bg-surface px-4 py-3 text-left text-[16px] text-accent-ink">{t('fc.clarifyAdd')}</button>}
    </Sheet>
  );
}

/**
 * User-written post-mortem on a resolved forecast, stored as a structured user Review.
 * The prompts separate what could be known then from what is only known now.
 */
export function PostmortemSheet({ f, open, onClose }: Base) {
  const t = useT();
  const db = useDB();
  const [run, error] = useAction();
  const p = probabilityAt(f, 'final');
  const o = f.resolution?.outcome;
  const correct = (o === 'yes' && p > 0.5) || (o === 'no' && p < 0.5);
  const [lead, setLead] = useState('');
  const [assumption, setAssumption] = useState('');
  const [hindsight, setHindsight] = useState('');
  const [lesson, setLesson] = useState('');
  const already = hasPostmortem(f.id, db.reviews);
  const list = (s: string) => (s.trim() ? [s.trim()] : []);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('pm.title')}
      submitDisabled={!lead.trim() && !assumption.trim() && !lesson.trim()}
      onSubmit={() => {
        const structured = {
          summary: lead.trim(),
          missingVariables: correct ? [] : list(lead),
          wrongAssumptions: list(assumption),
          hindsightBias: list(hindsight),
          lessons: list(lesson),
          counterfactualNotes: [],
          questionsForUser: [],
        };
        if (run(() => store.create((d, ctx) => A.addReview(d, { targetType: 'forecast', targetId: f.id, structured, body: '' }, ctx)))) {
          toast(t('pm.saved'));
          onClose();
        }
      }}
    >
      <div className="rounded-xl bg-surface p-4">
        <p className="text-[15px] leading-snug font-medium">{f.statement}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
          <span>{t('pm.youSaid')} <strong className="tnum text-ink">{fmtPct(p)}</strong></span>
          {o && <Badge tone={o === 'yes' ? 'good' : o === 'no' ? 'bad' : 'neutral'}>{t(`fc.outcomeShort.${o}`)}</Badge>}
          {already && <Badge tone="accent">{t('pm.hasOne')}</Badge>}
        </div>
      </div>
      <SheetGroup>
        <Field label={correct ? t('pm.worked') : t('pm.missed')}>{(id) => <TextArea id={id} rows={3} value={lead} onChange={(e) => setLead(e.target.value)} />}</Field>
        <Field label={t('pm.assumption')}>{(id) => <TextArea id={id} rows={2} value={assumption} onChange={(e) => setAssumption(e.target.value)} />}</Field>
        <Field label={t('pm.hindsight')} hint={t('pm.hindsightHelp')}>{(id) => <TextArea id={id} rows={2} value={hindsight} onChange={(e) => setHindsight(e.target.value)} />}</Field>
        <Field label={t('pm.lesson')}>{(id) => <TextArea id={id} rows={2} value={lesson} onChange={(e) => setLesson(e.target.value)} />}</Field>
      </SheetGroup>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}
