/**
 * AI market (prototype): trade against an AI price instead of typing a probability,
 * and refresh AI prices for every open forecast with one LLM round trip.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { Check, Copy, Download, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import * as A from '../domain/actions';
import { currentProbability } from '../domain/forecast';
import { latestQuote, type TradeSide, type TradeSize } from '../domain/market';
import { buildQuotePackage, parseQuoteResponse, quotableForecasts } from '../domain/marketPackage';
import type { Forecast } from '../domain/schema';
import { fmtPct } from '../i18n/format';
import { useT } from '../i18n/i18n';
import { store, useStore } from '../store/store';
import { useAction, useDB, useToday } from './hooks';
import { fmtPts, planTrade, PricePair, useTrade } from './market';
import { Sheet, SheetGroup } from './Sheet';
import { toast } from './Toast';
import { Button, copyText, cx, download, ErrorText, Field, Input, Notice, Segmented, TextArea } from './ui';

function SideButton({ side, on, onClick, children }: { side: TradeSide; on: boolean; onClick: () => void; children: ReactNode }) {
  const yes = side === 'yes';
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cx(
        'press flex h-[54px] items-center justify-center gap-1.5 rounded-xl text-[17px] font-bold transition-colors',
        on ? (yes ? 'bg-good-fill text-white' : 'bg-bad-fill text-white') : yes ? 'bg-good/12 text-good' : 'bg-bad/12 text-bad',
      )}
    >
      {yes ? <TrendingUp size={18} /> : <TrendingDown size={18} />} {children}
    </button>
  );
}

type TradeProps = { f: Forecast; open: boolean; onClose: () => void; initialSide?: TradeSide | null };

/** Mounted only while open, so every opening starts from a blank trade. */
export function TradeSheet(props: TradeProps) {
  return props.open ? <TradeSheetBody {...props} /> : null;
}

function TradeSheetBody({ f, open, onClose, initialSide = null }: TradeProps) {
  const t = useT();
  const [trade, error] = useTrade();
  const [side, setSide] = useState<TradeSide | null>(initialSide);
  const [size, setSize] = useState<TradeSize>('small');
  const [memo, setMemo] = useState('');
  const q = latestQuote(f);
  const plan = side ? planTrade(f, side, size) : null;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('mk.tradeTitle')}
      submitLabel={t('mk.record')}
      submitDisabled={!side}
      onSubmit={() => {
        if (side && trade(f, side, size, memo)) onClose();
      }}
    >
      <p className="px-1 text-[15px] leading-snug font-medium">{f.statement}</p>
      <PricePair f={f} />
      {q?.note && <p className="-mt-2 px-1 text-[13px] leading-snug text-ink-2"><Sparkles size={12} className="mr-1 inline align-[-1px]" />{q.note}</p>}
      <SheetGroup>
        <div role="radiogroup" aria-label={t('mk.side')} className="grid grid-cols-2 gap-2">
          <SideButton side="yes" on={side === 'yes'} onClick={() => setSide('yes')}>{t('mk.buyYes')}</SideButton>
          <SideButton side="no" on={side === 'no'} onClick={() => setSide('no')}>{t('mk.buyNo')}</SideButton>
        </div>
        <Segmented full label={t('mk.size')} value={size} onChange={setSize} options={[{ value: 'small', label: t('mk.small') }, { value: 'big', label: t('mk.big') }]} />
        <div className={cx('rounded-xl bg-fill p-3 transition-opacity', !plan && 'opacity-40')} aria-live="polite">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[13px] text-ink-2">{t('mk.after')}</span>
            <span className="tnum text-[22px] font-bold">{plan ? `${fmtPct(plan.from)} → ${fmtPct(plan.to)}` : '–'}</span>
          </div>
          <div className="tnum mt-2 grid grid-cols-2 gap-2 text-[13px]">
            <span>{t('mk.ifYes')} <strong className={cx(plan && (plan.pay.ifYes >= 0 ? 'text-good' : 'text-bad'))}>{plan ? t('mk.pts', { n: fmtPts(plan.pay.ifYes) }) : '–'}</strong></span>
            <span className="text-right">{t('mk.ifNo')} <strong className={cx(plan && (plan.pay.ifNo >= 0 ? 'text-good' : 'text-bad'))}>{plan ? t('mk.pts', { n: fmtPts(plan.pay.ifNo) }) : '–'}</strong></span>
          </div>
        </div>
        <Field label={t('mk.memo')}>{(id) => <TextArea id={id} rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t('mk.memoPh')} />}</Field>
      </SheetGroup>
      {q && Math.round(currentProbability(f) * 100) !== Math.round(q.probability * 100) && (
        <button type="button" onClick={() => { if (trade(f, 'agree', size, memo)) onClose(); }} className="rounded-xl bg-surface px-4 py-3 text-left text-[16px] text-accent-ink">
          {t('mk.agreeAt', { p: fmtPct(q.probability) })}
        </button>
      )}
      <p className="px-4 text-[12px] leading-snug text-ink-2">{t('mk.help')}</p>
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}

/** One copy-paste round trip prices every open forecast. */
export function QuoteSheet(props: { open: boolean; onClose: () => void }) {
  return props.open ? <QuoteSheetBody {...props} /> : null;
}

function QuoteSheetBody({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const db = useDB();
  const today = useToday();
  const lang = useStore((s) => s.settings.lang);
  const [run, error] = useAction();
  const [answer, setAnswer] = useState('');
  const [model, setModel] = useState('');
  const [copied, setCopied] = useState(false);
  const openN = quotableForecasts(db, today).length;
  const parsed = useMemo(() => (answer.trim() ? parseQuoteResponse(answer, db, today) : null), [answer, db, today]);
  const name = model.trim() || parsed?.model || '';
  const pkg = () => buildQuotePackage(db, today, lang === 'en' ? 'en' : 'ko');
  const n = parsed?.quotes.length ?? 0;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      wide
      title={t('mk.refreshTitle')}
      submitLabel={n ? t('mk.saveN', { n }) : t('common.save')}
      submitDisabled={!n || !name}
      onSubmit={() => {
        if (!parsed) return;
        const ok = run(() =>
          store.apply((d, ctx) => parsed.quotes.reduce((acc, q) => A.quoteForecast(acc, q.forecast.id, { probability: q.probability, model: name, note: q.note }, ctx), d)),
        );
        if (ok) {
          toast(t('mk.saved', { n }));
          onClose();
        }
      }}
    >
      <Notice>{t('mk.refreshHelp')}</Notice>
      <SheetGroup title={`1 · ${t('mk.step1')}`} footer={t('mk.openN', { n: openN })}>
        <div className="flex flex-wrap gap-2">
          <Button variant="filled" disabled={!openN} onClick={async () => { setCopied(await copyText(pkg())); setTimeout(() => setCopied(false), 2000); }}>
            {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? t('common.copied') : t('mk.copy')}
          </Button>
          <Button variant="gray" disabled={!openN} onClick={() => download(`decision-ai-prices-${today}.md`, pkg(), 'text/markdown')}>
            <Download size={16} /> {t('llm.download')}
          </Button>
        </div>
      </SheetGroup>
      <SheetGroup title={`2 · ${t('mk.step2')}`}>
        <Field label={t('llm.paste')}>{(id) => <TextArea id={id} rows={6} value={answer} onChange={(e) => setAnswer(e.target.value)} className="font-mono text-[13px]" />}</Field>
        <Field label={t('llm.model')} required>{(id) => <Input id={id} value={model} onChange={(e) => setModel(e.target.value)} placeholder={parsed?.model || 'GPT-5, Claude, Gemini…'} />}</Field>
        {parsed && (
          <Notice tone={n ? 'accent' : 'warn'}>
            {n ? t('mk.parsed', { n }) : parsed.errors[0]?.startsWith('no_') ? t(`mk.err.${parsed.errors[0]}` as 'mk.err.no_json') : t('mk.parsed', { n: 0 })}
            {parsed.skipped > 0 && ` · ${t('mk.skipped', { n: parsed.skipped })}`}
          </Notice>
        )}
        {parsed && parsed.errors.length > 0 && !parsed.errors[0]!.startsWith('no_') && <pre className="overflow-auto rounded-[10px] bg-fill p-2 text-xs">{parsed.errors.join('\n')}</pre>}
      </SheetGroup>
      {n > 0 && (
        <div>
          <div className="mb-1.5 px-4 text-[13px] text-ink-2 uppercase">{t('mk.preview')}</div>
          <ul className="overflow-hidden rounded-xl bg-surface">
            {parsed!.quotes.map((q) => {
              const prev = latestQuote(q.forecast);
              return (
                <li key={q.forecast.id} className="relative flex items-center gap-3 px-4 py-2.5 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-line last:after:hidden">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px]">{q.forecast.statement}</div>
                    {q.note && <div className="truncate text-[12px] text-ink-2">{q.note}</div>}
                  </div>
                  <span className="tnum shrink-0 text-[15px] font-semibold">{prev && <span className="font-normal text-ink-2">{fmtPct(prev.probability)} → </span>}{fmtPct(q.probability)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}
