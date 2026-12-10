/**
 * Life Board tiles (life-hub docs/P7_BOARD.md, board docs/TILES.md). Pure: the journal and a clock in, a manifest out.
 * Only what the board shows leaves the device: statements, current probabilities, dates and summary scores. Rationale,
 * counter-arguments, criteria and decisions never go into a tile.
 *
 *   due     type·list  open forecasts by deadline (current probability, ▲▼ against the previous revision)
 *   todo    type·num   forecasts waiting to be judged, decisions due for a review (foot)
 *   skill   type·num   skill against a coin flip, with Brier, hit rate and n in the foot
 *   recent  type·list  latest judged forecasts (belief → outcome, hit ▲ / miss ▼), hidden by default
 */
import type { DecisionDB, Forecast } from '../domain/schema';
import { forecastStatus } from '../domain/forecast';
import { isReviewDue } from '../domain/decision';
import { brierScore, hitRate, probabilityAt, scoredForecasts } from '../domain/scoring';
import { skillScore } from '../domain/insights';
import { localDate } from '../domain/util';

export const APP_URL = 'https://kingjnu-sakayume.github.io/decision/';
const ROWS = 6;

export interface BoardRow { title: string; value?: string; sub?: string; time?: string; trend?: 'up' | 'down' | 'same'; muted?: boolean }
export interface BoardTile {
  id: string;
  name: string;
  tone: 'type';
  form: 'num' | 'list';
  sizes: string[];
  size?: string;
  default?: boolean;
  href?: string;
  data: Record<string, unknown>;
}
export interface BoardManifest { version: 1; app: 'decision'; generated_at: string; tiles: BoardTile[] }

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const pct = (p: number) => `${Math.round(p * 100)}%`;
/** 2026-12-31 → 12/31 */
const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const href = (path = '') => APP_URL + '#/' + path;
const forecastHref = (f: Forecast) => href('forecasts/' + encodeURIComponent(f.id));

function trendOf(f: Forecast): BoardRow['trend'] {
  const n = f.revisions.length;
  if (n < 2) return undefined;
  const d = f.revisions[n - 1]!.probability - f.revisions[n - 2]!.probability;
  return d > 0 ? 'up' : d < 0 ? 'down' : 'same';
}

/** Whether there is anything to show: no records, no upload. */
export const hasRecords = (db: DecisionDB) => db.forecasts.some((f) => !f.isSample) || db.decisions.some((d) => !d.isSample);

export function buildBoardTiles(db: DecisionDB, nowIso: string): BoardManifest {
  const today = localDate(nowIso);
  const mine = db.forecasts.filter((f) => f.forecasterId === 'me' && !f.isSample);
  const tiles: BoardTile[] = [];

  const open = mine.filter((f) => forecastStatus(f, today) === 'open').sort((a, b) => a.resolveBy.localeCompare(b.resolveBy) || a.createdAt.localeCompare(b.createdAt));
  if (open.length)
    tiles.push({
      id: 'due', name: 'Decision · 판정 기한', tone: 'type', form: 'list', sizes: ['2x1', '2x2', '4x2'], size: '2x2', href: href('forecasts'),
      data: {
        label: 'Decision · 다가오는 판정',
        rows: open.slice(0, ROWS).map((f) => {
          const trend = trendOf(f);
          return { title: cut(f.statement.trim(), 80), value: pct(f.revisions[f.revisions.length - 1]!.probability), time: md(f.resolveBy), ...(trend ? { trend } : {}) };
        }),
        foot: `진행 중 ${open.length}건`,
      },
    });

  const overdue = mine.filter((f) => forecastStatus(f, today) === 'overdue').length;
  const reviews = db.decisions.filter((d) => !d.isSample && isReviewDue(d, today)).length;
  if (mine.length || db.decisions.some((d) => !d.isSample))
    tiles.push({
      id: 'todo', name: 'Decision · 판정할 차례', tone: 'type', form: 'num', sizes: ['1x1', '2x1'], href: href(overdue ? 'forecasts' : reviews ? 'decisions' : ''),
      data: {
        label: 'Decision · 판정할 차례', value: String(overdue), unit: '건',
        caption: overdue ? '기한이 지난 예측' : '기한 지난 예측 없음',
        foot: [{ k: '회고', v: `${reviews}건` }],
      },
    });

  const scored = scoredForecasts(mine);
  const skill = skillScore(scored);
  if (skill !== null) {
    const brier = brierScore(scored)!;
    const hits = hitRate(scored);
    const value = Math.round(skill * 100);
    tiles.push({
      id: 'skill', name: 'Decision · 판단력', tone: 'type', form: 'num', sizes: ['1x1', '2x1', '2x2'], href: href('insights'),
      data: {
        label: 'Decision · 동전 대비 판단력', value: `${value > 0 ? '+' : ''}${value}`, unit: '%',
        caption: value > 0 ? '동전 던지기보다 나아요' : value < 0 ? '동전 던지기보다 못해요' : '동전 던지기와 같아요',
        foot: [
          { k: 'Brier', v: brier.toFixed(3) },
          ...(hits.rate === null ? [] : [{ k: '적중', v: pct(hits.rate) }]),
          { k: '판정', v: `${scored.length}건` },
        ],
      },
    });
  }

  const judged = mine
    .filter((f) => !f.cancelled && (f.resolution?.outcome === 'yes' || f.resolution?.outcome === 'no'))
    .sort((a, b) => b.resolution!.resolvedAt.localeCompare(a.resolution!.resolvedAt) || a.id.localeCompare(b.id));
  if (judged.length)
    tiles.push({
      id: 'recent', name: 'Decision · 최근 판정', tone: 'type', form: 'list', sizes: ['2x2', '4x2'], default: false, href: href('forecasts'),
      data: {
        label: 'Decision · 최근 판정',
        rows: judged.slice(0, ROWS).map((f) => {
          const p = probabilityAt(f, 'final');
          const yes = f.resolution!.outcome === 'yes';
          const trend: BoardRow['trend'] = p === 0.5 ? 'same' : (p > 0.5) === yes ? 'up' : 'down';
          return { title: cut(f.statement.trim(), 80), value: `${pct(p)} → ${yes ? '예' : '아니오'}`, time: md(localDate(f.resolution!.resolvedAt)), trend };
        }),
      },
    });

  // Each tile links to its forecast page when it is about one forecast; lists link to the list.
  if (open.length === 1) tiles[0]!.href = forecastHref(open[0]!);
  return { version: 1, app: 'decision', generated_at: nowIso, tiles };
}
