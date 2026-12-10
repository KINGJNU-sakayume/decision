import { useMemo, useState } from 'react';
import * as A from '../domain/actions';
import { buildReviewPackage, parseLlmResponse } from '../domain/llmPackage';
import type { Review, StructuredReview, TargetType } from '../domain/schema';
import { fmtDateTime } from '../i18n/format';
import { useT } from '../i18n/i18n';
import type { MessageKey } from '../i18n/messages';
import { store, useStore } from '../store/store';
import { useAction, useDB } from './hooks';
import { AuthorBadge, Button, Card, copyText, download, ErrorText, Field, Input, Notice, TextArea } from './ui';

const SECTIONS: (keyof StructuredReview)[] = ['hindsightBias', 'missingVariables', 'wrongAssumptions', 'lessons', 'counterfactualNotes', 'questionsForUser'];

function StructuredView({ s, onAdoptLesson }: { s: StructuredReview; onAdoptLesson?: (text: string) => void }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-3 text-sm">
      {s.summary && <p className="font-medium">{s.summary}</p>}
      {SECTIONS.map((k) => {
        const items = s[k] as string[];
        if (!items.length) return null;
        return (
          <div key={k}>
            <div className="mb-1 text-xs font-semibold text-ink-2">{t(`rv.${k}` as MessageKey)}</div>
            <ul className="flex flex-col gap-1">
              {items.map((it, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-ink-2">•</span>
                  <span className="flex-1">{it}</span>
                  {k === 'lessons' && onAdoptLesson && (
                    <Button size="sm" variant="ghost" onClick={() => onAdoptLesson(it)}>{t('rt.adopt')}</Button>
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
    <article className={`rounded-md border p-3 ${r.author.kind === 'llm' ? 'border-llm/30 bg-llm-wash/40' : 'border-line'}`}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-ink-2">
        <AuthorBadge author={r.author} />
        <span className="tnum">{fmtDateTime(r.createdAt)}</span>
      </div>
      {r.structured && <StructuredView s={r.structured} onAdoptLesson={onAdoptLesson} />}
      {r.body && <p className="mt-2 text-sm whitespace-pre-wrap">{r.body}</p>}
    </article>
  );
}

/** Reviews list + own review form + manual LLM round-trip (copy package → paste answer). */
export function ReviewsPanel({ targetType, targetId, onAdoptLesson }: { targetType: TargetType; targetId: string; onAdoptLesson?: (text: string) => void }) {
  const t = useT();
  const db = useDB();
  const lang = useStore((s) => s.settings.lang);
  const reviews = db.reviews.filter((r) => r.targetId === targetId);
  const [run, error] = useAction();
  const [own, setOwn] = useState('');
  const [model, setModel] = useState('');
  const [answer, setAnswer] = useState('');
  const [copied, setCopied] = useState(false);
  const parsed = useMemo(() => (answer.trim() ? parseLlmResponse(answer) : null), [answer]);

  const pkg = () => buildReviewPackage(db, targetType, targetId, lang);
  const saveLlm = (asFree: boolean) => {
    if (!parsed) return;
    const ok = run(() =>
      store.create((d, ctx) =>
        A.addReview(
          d,
          parsed.kind === 'structured' && !asFree
            ? { targetType, targetId, structured: parsed.structured, body: parsed.prose }
            : { targetType, targetId, body: answer },
          ctx,
          { kind: 'llm', model },
        ),
      ),
    );
    if (ok) setAnswer('');
  };

  return (
    <Card title={`${t('rv.title')} · ${t('llm.title')}`} id="reviews">
      <div className="flex flex-col gap-5">
        {reviews.length > 0 && (
          <div className="flex flex-col gap-3">
            {reviews.map((r) => <ReviewItem key={r.id} r={r} onAdoptLesson={onAdoptLesson} />)}
          </div>
        )}

        <div className="rounded-md border border-dashed border-llm/40 p-3">
          <div className="mb-2 text-sm font-semibold">◆ {t('llm.title')}</div>
          <Notice>{t('llm.help')}</Notice>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={async () => { setCopied(await copyText(pkg())); setTimeout(() => setCopied(false), 2000); }}>
              {copied ? `✓ ${t('common.copied')}` : `① ${t('llm.copy')}`}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => download(`decision-review-${targetType}-${targetId.slice(0, 8)}.md`, pkg(), 'text/markdown')}>{t('llm.download')}</Button>
          </div>
          <div className="mt-3 grid gap-3">
            <Field label={t('llm.model')} required>{(id) => <Input id={id} value={model} onChange={(e) => setModel(e.target.value)} placeholder="GPT-5, Claude, Gemini…" />}</Field>
            <Field label={`② ${t('llm.paste')}`}>{(id) => <TextArea id={id} rows={5} value={answer} onChange={(e) => setAnswer(e.target.value)} className="font-mono text-[13px]" />}</Field>
            {parsed && (
              <div className="flex flex-col gap-2">
                <Notice tone={parsed.kind === 'invalid' ? 'warn' : 'accent'}>{t(`llm.detected.${parsed.kind}`)}</Notice>
                {parsed.kind === 'invalid' && <pre className="overflow-auto rounded bg-surface-2 p-2 text-xs">{parsed.errors.join('\n')}</pre>}
                {parsed.kind === 'structured' && (
                  <div className="rounded-md border border-line p-3">
                    <div className="mb-2 text-xs font-semibold text-ink-2">{t('llm.preview')}</div>
                    <StructuredView s={parsed.structured} />
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {parsed.kind !== 'invalid' && <Button variant="primary" size="sm" onClick={() => saveLlm(false)}>{t('llm.save')}</Button>}
                  {parsed.kind === 'invalid' && <Button size="sm" onClick={() => saveLlm(true)}>{t('llm.saveAsFree')}</Button>}
                </div>
              </div>
            )}
          </div>
        </div>

        <div>
          <Field label={t('rv.addOwn')}>{(id) => <TextArea id={id} rows={3} value={own} onChange={(e) => setOwn(e.target.value)} />}</Field>
          <div className="mt-2 flex justify-end">
            <Button size="sm" disabled={!own.trim()} onClick={() => { if (run(() => store.create((d, ctx) => A.addReview(d, { targetType, targetId, body: own }, ctx)))) setOwn(''); }}>
              {t('common.save')}
            </Button>
          </div>
        </div>
        <ErrorText>{error}</ErrorText>
      </div>
    </Card>
  );
}
