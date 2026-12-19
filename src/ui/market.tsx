/** AI market (prototype): the light pieces Overview and detail use without loading the sheets. */
import { Sparkles } from 'lucide-react';
import * as A from '../domain/actions';
import { currentProbability } from '../domain/forecast';
import { latestQuote, marketPrice, payoff, tape, tradeTarget, type TradeSide, type TradeSize } from '../domain/market';
import type { Forecast } from '../domain/schema';
import { fmtDate, fmtPct } from '../i18n/format';
import { useT, type TFn } from '../i18n/i18n';
import { store } from '../store/store';
import { useAction } from './hooks';
import { toast } from './Toast';
import { cx } from './ui';

/** Signed whole points: +12, −7, 0. */
export const fmtPts = (n: number) => {
  const r = Math.round(n);
  return r > 0 ? `+${r}` : r < 0 ? `−${-r}` : '0';
};

export type TradeChoice = TradeSide | 'agree';

/** Where a trade starts and where it ends. Agreeing moves to the latest AI price. */
export function planTrade(f: Forecast, choice: TradeChoice, size: TradeSize) {
  const from = marketPrice(f);
  const aiNow = tape(f).at(-1)?.by === 'ai';
  const q = latestQuote(f);
  const to = choice === 'agree' ? (q?.probability ?? from) : tradeTarget(from, choice, size);
  return { from, to, aiNow, pay: payoff(from, to) };
}

function tradeReason(t: TFn, f: Forecast, choice: TradeChoice, size: TradeSize, memo: string) {
  const { from, to, aiNow } = planTrade(f, choice, size);
  const head =
    choice === 'agree'
      ? t('mk.reason.agree', { p: fmtPct(to) })
      : t(`mk.reason.${choice}${aiNow ? '' : 'Me'}` as 'mk.reason.yes', { from: fmtPct(from), to: fmtPct(to) });
  return memo.trim() ? `${head} — ${memo.trim()}` : head;
}

/** Record a trade as a probability revision. Returns false (with the error shown) on failure. */
export function useTrade() {
  const t = useT();
  const [run, error] = useAction();
  const trade = (f: Forecast, choice: TradeChoice, size: TradeSize = 'small', memo = '') => {
    const { from, to } = planTrade(f, choice, size);
    const reason = tradeReason(t, f, choice, size, memo);
    const ok = run(() => store.apply((d, ctx) => A.reviseForecast(d, f.id, { probability: to, reason }, ctx)));
    if (ok) toast(choice === 'agree' ? t('mk.toastAgree', { p: fmtPct(to) }) : t('mk.toast', { from: fmtPct(from), to: fmtPct(to) }));
    return ok;
  };
  return [trade, error] as const;
}

/** AI price vs my forecast, side by side. */
export function PricePair({ f, className }: { f: Forecast; className?: string }) {
  const t = useT();
  const q = latestQuote(f);
  const me = currentProbability(f);
  return (
    <div className={cx('grid grid-cols-2 gap-2', className)}>
      <div className="rounded-xl bg-fill p-3">
        <div className="flex items-center gap-1 text-[12px] font-semibold text-ink-2"><Sparkles size={12} /> {t('mk.aiPrice')}</div>
        <div className="tnum mt-1 text-[28px] leading-none font-bold tracking-tight">{q ? Math.round(q.probability * 100) : '–'}<span className="text-[15px] text-ink-2">%</span></div>
        {q && <div className="mt-1 truncate text-[12px] text-ink-2">{q.model} · {fmtDate(q.at)}</div>}
      </div>
      <div className="rounded-xl bg-fill p-3">
        <div className="text-[12px] font-semibold text-ink-2">{t('mk.myPrice')}</div>
        <div className="tnum mt-1 text-[28px] leading-none font-bold tracking-tight">{Math.round(me * 100)}<span className="text-[15px] text-ink-2">%</span></div>
        {q && <div className="mt-1 text-[12px] text-ink-2"><VsAi f={f} /></div>}
      </div>
    </div>
  );
}

export function VsAi({ f }: { f: Forecast }) {
  const t = useT();
  const q = latestQuote(f);
  if (!q) return null;
  const d = Math.round(currentProbability(f) * 100) - Math.round(q.probability * 100);
  return <span className="tnum">{d === 0 ? t('mk.same') : t('mk.vs', { n: Math.abs(d), dir: t(d > 0 ? 'mk.higher' : 'mk.lower') })}</span>;
}

