/**
 * AI market (prototype, SPEC §3.7): an AI posts a price (its probability) on a forecast,
 * and the user trades against it instead of producing a number from scratch.
 *
 * The market maker is Hanson's logarithmic market scoring rule (LMSR). Moving the price
 * from p to q pays  b·ln(q/p)  if the outcome is Yes and  b·ln((1−q)/(1−p))  if No,
 * i.e. exactly the log-score improvement of q over p. Trading is therefore a proper
 * scoring rule: the best move is always to push the price to what you really believe.
 *
 * A trade is stored as an ordinary probability revision (same hash chain, reason
 * required), so every existing rule — append-only, no edits after the deadline or the
 * resolution, Brier and calibration — keeps working. AI prices live next to the
 * revisions in `aiQuotes`, authored by the model, never mixed into the user's own numbers.
 */
import type { AiQuote, Author, Forecast } from './schema';
import { assertOpen } from './forecast';
import { DomainError, localDate, type Ctx } from './util';

/** Points paid per unit of log score (LMSR liquidity b). */
export const MARKET_B = 100;
/** Prices are kept inside [MIN_PRICE, 1 − MIN_PRICE] so that log scores stay finite. */
export const MIN_PRICE = 0.01;
export const TRADE_STEPS = { small: 0.05, big: 0.15 } as const;
export type TradeSize = keyof typeof TRADE_STEPS;
export type TradeSide = 'yes' | 'no';

export const clampPrice = (p: number) => Math.min(1 - MIN_PRICE, Math.max(MIN_PRICE, p));

export interface AiQuoteInput {
  probability: number;
  model: string;
  note?: string;
}

export function addAiQuote(f: Forecast, input: AiQuoteInput, ctx: Ctx): Forecast {
  assertOpen(f);
  const model = input.model.trim();
  if (!model) throw new DomainError('model_required');
  if (!Number.isFinite(input.probability) || input.probability < 0 || input.probability > 1) throw new DomainError('invalid_probability');
  const at = ctx.now();
  if (localDate(at) > f.resolveBy) throw new DomainError('past_deadline');
  const last = f.aiQuotes[f.aiQuotes.length - 1];
  if (last && at < last.at) throw new DomainError('clock_before_last_revision');
  const quote: AiQuote = { id: ctx.id(), at, probability: input.probability, model, note: (input.note ?? '').trim() };
  return { ...f, updatedAt: at, aiQuotes: [...f.aiQuotes, quote] };
}

export const aiAuthor = (model: string): Author => ({ kind: 'llm', model });

export const latestQuote = (f: Forecast): AiQuote | null => f.aiQuotes[f.aiQuotes.length - 1] ?? null;

export interface TapePoint {
  at: string;
  p: number;
  by: 'me' | 'ai';
}

/** Every price in time order: the user's revisions and the AI's quotes. AI goes first on a tie. */
export function tape(f: Forecast): TapePoint[] {
  const pts: TapePoint[] = [
    ...f.revisions.map((r) => ({ at: r.at, p: r.probability, by: 'me' as const })),
    ...f.aiQuotes.map((q) => ({ at: q.at, p: q.probability, by: 'ai' as const })),
  ];
  return pts.sort((a, b) => a.at.localeCompare(b.at) || (a.by === b.by ? 0 : a.by === 'ai' ? -1 : 1));
}

/** The price a trade starts from now: the last point on the tape. */
export const marketPrice = (f: Forecast): number => {
  const t = tape(f);
  return t[t.length - 1]!.p;
};

/** The AI posted a price the user has not answered yet. */
export function awaitingTrade(f: Forecast): boolean {
  const q = latestQuote(f);
  if (!q) return false;
  return f.revisions[f.revisions.length - 1]!.at < q.at;
}

/** Target price of a trade: buying Yes raises the price, buying No lowers it. */
export function tradeTarget(price: number, side: TradeSide, size: TradeSize): number {
  const step = TRADE_STEPS[size];
  const q = side === 'yes' ? price + step : price - step;
  return Math.round(clampPrice(q) * 100) / 100;
}

/** LMSR payoff in points for moving the price from p to q, by outcome. */
export function payoff(p: number, q: number, b = MARKET_B): { ifYes: number; ifNo: number } {
  const a = clampPrice(p);
  const c = clampPrice(q);
  return { ifYes: b * Math.log(c / a), ifNo: b * Math.log((1 - c) / (1 - a)) };
}

export interface MarketResult {
  forecast: Forecast;
  /** points earned by the user's trades (Σ LMSR payoffs after the first AI quote) */
  points: number;
  trades: number;
  /** last AI price before the resolution */
  ai: number;
  /** the user's last price before the resolution */
  me: number;
  o: 0 | 1;
}

/**
 * Score one resolved Yes/No market. Only the user's revisions made after the first AI
 * quote count as trades; each is paid against the price right before it on the tape,
 * so the sum is the user's log-score edge over the AI price they were trading against.
 */
export function marketResult(f: Forecast, b = MARKET_B): MarketResult | null {
  const o = f.resolution?.outcome;
  if (f.cancelled || (o !== 'yes' && o !== 'no') || !f.aiQuotes.length) return null;
  const cutoff = f.resolution!.resolvedAt;
  const pts = tape(f).filter((x) => x.at <= cutoff && localDate(x.at) <= f.resolveBy);
  const first = pts.findIndex((x) => x.by === 'ai');
  if (first < 0) return null;
  let points = 0;
  let trades = 0;
  let ai = pts[first]!.p;
  let me = pts.filter((x) => x.by === 'me').at(-1)?.p ?? ai;
  for (let i = first + 1; i < pts.length; i++) {
    const cur = pts[i]!;
    if (cur.by === 'ai') {
      ai = cur.p;
      continue;
    }
    const pay = payoff(pts[i - 1]!.p, cur.p, b);
    points += o === 'yes' ? pay.ifYes : pay.ifNo;
    trades++;
    me = cur.p;
  }
  return { forecast: f, points, trades, ai, me, o: o === 'yes' ? 1 : 0 };
}

export interface MarketSummary {
  markets: MarketResult[];
  points: number;
  /** markets where the user traded at least once */
  traded: number;
  wins: number;
  /** Brier of the user's last price vs the AI's last price, on the same markets */
  myBrier: number | null;
  aiBrier: number | null;
}

export function marketSummary(forecasts: Forecast[]): MarketSummary {
  const markets = forecasts.filter((f) => f.forecasterId === 'me').map((f) => marketResult(f)).filter((m): m is MarketResult => m !== null);
  const brier = (k: 'me' | 'ai') => (markets.length ? markets.reduce((s, m) => s + (m[k] - m.o) ** 2, 0) / markets.length : null);
  return {
    markets,
    points: markets.reduce((s, m) => s + m.points, 0),
    traded: markets.filter((m) => m.trades > 0).length,
    wins: markets.filter((m) => m.points > 0.5).length,
    myBrier: brier('me'),
    aiBrier: brier('ai'),
  };
}
