import { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import * as A from '../domain/actions';
import { buildReviewPackage, parseLlmResponse } from '../domain/llmPackage';
import type { Review, StructuredReview, TargetType } from '../domain/schema';
import { fmtDateTime } from '../i18n/format';
import { useT } from '../i18n/i18n';
import type { MessageKey } from '../i18n/messages';
import { store, useStore } from '../store/store';
import { useAction, useDB } from './hooks';
import { Sheet, SheetGroup } from './Sheet';
import { toast } from './Toast';
import { AuthorBadge, Button, copyText, cx, download, ErrorText, Field, Input, Notice, TextArea } from './ui';

const SECTIONS: (keyof StructuredReview)[] = ['missingVariables', 'wrongAssumptions', 'hindsightBias', 'lessons', 'counterfactualNotes', 'questionsForUser'];

function StructuredView({ s, onAdoptLesson }: { s: StructuredReview; onAdoptLesson?: (text: string) => void }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-3 text-[15px]">
      {s.summary && <p className="font-medium">{s.summary}</p>}
      {SECTIONS.map((k) => {
        const items = s[k] as string[];
        if (!items.length) return null;
        return (
          <div key={k}>
            <div className="mb-1 text-[12px] font-semibold text-ink-2 uppercase">{t(`rv.${k}` as MessageKey)}</div>
            <ul className="flex flex-col gap-1">
              {items.map((it, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-ink-3">•</span>
                  <span className="flex-1">{it}</span>
                  {k === 'lessons' && onAdoptLesson && (
                    <Button size="sm" variant="tinted" onClick={() => onAdoptLesson(it)}>{t('rt.adopt')}</Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

export function ReviewItem({ r, onAdoptLesson }: { r: Review; onAdoptLesson?: (text: string) => void }) {
  return (
    <article className={cx('rounded-xl bg-surface p-4', r.author.kind === 'llm' && 'ring-1 ring-llm/30')}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[12px] text-ink-2">
        <AuthorBadge author={r.author} />
        <span className="tnum">{fmtDateTime(r.createdAt)}</span>
      </div>
      {r.structured && <StructuredView s={r.structured} onAdoptLesson={onAdoptLesson} />}
      {r.body && <p className="mt-2 text-[15px] whitespace-pre-wrap">{r.body}</p>}
    </article>
  );
}

/** All reviews of a record (user + LLM) and a box for a short free-form note of one's own. */
export function ReviewsSheet({ open, onClose, targetType, targetId, onAdoptLesson }: { open: boolean; onClose: () => void; targetType: TargetType; targetId: string; onAdoptLesson?: (text: string) => void }) {
  const t = useT();
  const db = useDB();
  const reviews = db.reviews.filter((r) => r.targetId === targetId);
  const [run, error] = useAction();
  const [own, setOwn] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title={t('rv.title')}>
      {reviews.length === 0 && <p className="px-4 text-[15px] text-ink-2">{t('rv.none')}</p>}
      {reviews.map((r) => <ReviewItem key={r.id} r={r} onAdoptLesson={onAdoptLesson} />)}
      <SheetGroup title={t('rv.addOwn')}>
        <TextArea aria-label={t('rv.addOwn')} rows={3} value={own} onChange={(e) => setOwn(e.target.value)} />
        <div className="flex justify-end">
          <Button size="sm" variant="filled" disabled={!own.trim()} onClick={() => { if (run(() => store.create((d, ctx) => A.addReview(d, { targetType, targetId, body: own }, ctx)))) { setOwn(''); toast(t('common.saved')); } }}>
            {t('common.save')}
          </Button>
        </div>
      </SheetGroup>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

/** Manual LLM round-trip without an API: copy package → ask any LLM → paste the answer back. */
export function LlmReviewSheet({ open, onClose, targetType, targetId }: { open: boolean; onClose: () => void; targetType: TargetType; targetId: string }) {
  const t = useT();
  const db = useDB();
  const lang = useStore((s) => s.settings.lang);
  const [run, error] = useAction();
  const [model, setModel] = useState('');
  const [answer, setAnswer] = useState('');
  const [copied, setCopied] = useState(false);
  const parsed = useMemo(() => (answer.trim() ? parseLlmResponse(answer) : null), [answer]);
  const pkg = () => buildReviewPackage(db, targetType, targetId, lang);
  const save = (asFree: boolean) => {
    if (!parsed) return;
    const ok = run(() =>
      store.create((d, ctx) =>
        A.addReview(
          d,
          parsed.kind === 'structured' && !asFree ? { targetType, targetId, structured: parsed.structured, body: parsed.prose } : { targetType, targetId, body: answer },
          ctx,
          { kind: 'llm', model },
        ),
      ),
    );
    if (ok) {
      toast(t('llm.saved'));
      onClose();
    }
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('llm.title')}
      submitLabel={t('common.save')}
      submitDisabled={!parsed || !model.trim()}
      onSubmit={() => save(parsed?.kind === 'invalid')}
    >
      <Notice>{t('llm.help')}</Notice>
      <SheetGroup title={`1 · ${t('llm.step1')}`}>
        <div className="flex flex-wrap gap-2">
          <Button variant="filled" onClick={async () => { setCopied(await copyText(pkg())); setTimeout(() => setCopied(false), 2000); }}>
            {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? t('common.copied') : t('llm.copy')}
          </Button>
          <Button variant="gray" onClick={() => download(`decision-review-${targetType}-${targetId.slice(0, 8)}.md`, pkg(), 'text/markdown')}>
            <Download size={16} /> {t('llm.download')}
          </Button>
        </div>
      </SheetGroup>
      <SheetGroup title={`2 · ${t('llm.step2')}`}>
        <Field label={t('llm.model')} required>{(id) => <Input id={id} value={model} onChange={(e) => setModel(e.target.value)} placeholder="GPT-5, Claude, Gemini…" />}</Field>
        <Field label={t('llm.paste')}>{(id) => <TextArea id={id} rows={6} value={answer} onChange={(e) => setAnswer(e.target.value)} className="font-mono text-[13px]" />}</Field>
        {parsed && <Notice tone={parsed.kind === 'invalid' ? 'warn' : 'accent'}>{t(`llm.detected.${parsed.kind}`)}</Notice>}
        {parsed?.kind === 'invalid' && <pre className="overflow-auto rounded-[10px] bg-fill p-2 text-xs">{parsed.errors.join('\n')}</pre>}
      </SheetGroup>
      {parsed?.kind === 'structured' && (
        <div>
          <div className="mb-1.5 px-4 text-[13px] text-ink-2 uppercase">{t('llm.preview')}</div>
          <div className="rounded-xl bg-surface p-4"><StructuredView s={parsed.structured} /></div>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}
