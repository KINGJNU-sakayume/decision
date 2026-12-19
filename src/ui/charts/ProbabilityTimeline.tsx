import { useState } from 'react';
import type { Forecast } from '../../domain/schema';
import { fmtDate, fmtPct } from '../../i18n/format';
import { useT } from '../../i18n/i18n';
import { AXIS, GRID, INK2, SERIES, Tooltip, useWidth, type TipState } from './common';

const DAY = 86_400_000;
const AI_SERIES = 'var(--ink-2)';
const outcomeY = (lineY: number, top: number) => (lineY - 8 < top + 24 ? lineY + 18 : lineY - 8);

/** Step line: a probability holds until the next revision. One series → no legend. */
export function ProbabilityTimeline({ forecast, today, outcomeLabel, height = 200 }: { forecast: Forecast; today: string; outcomeLabel?: string; height?: number }) {
  const t = useT();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<TipState | null>(null);
  const H = height;
  const m = { l: 6, r: 46, t: 12, b: 26 };
  const revs = forecast.revisions;
  const t0 = Date.parse(revs[0]!.at);
  const deadline = Date.parse(`${forecast.resolveBy}T23:59:59`);
  const end = forecast.resolution ? Date.parse(forecast.resolution.resolvedAt) : forecast.cancelled ? Date.parse(forecast.cancelled.at) : Math.min(Date.parse(`${today}T23:59:59`), deadline);
  const t1 = Math.max(deadline, end, t0 + DAY);
  const x = (t: number) => m.l + ((t - t0) / (t1 - t0)) * (width - m.l - m.r);
  const y = (p: number) => m.t + (1 - p) * (H - m.t - m.b);

  let d = '';
  revs.forEach((r, i) => {
    const xi = x(Date.parse(r.at));
    d += i === 0 ? `M${xi},${y(r.probability)}` : `H${xi}V${y(r.probability)}`;
  });
  d += `H${x(Math.max(end, Date.parse(revs[revs.length - 1]!.at)))}`;

  // AI market prices: a gray dashed step line from the first quote on
  const quotes = forecast.aiQuotes;
  let ai = '';
  quotes.forEach((q, i) => {
    const xi = x(Date.parse(q.at));
    ai += i === 0 ? `M${xi},${y(q.probability)}` : `H${xi}V${y(q.probability)}`;
  });
  if (quotes.length) ai += `H${x(Math.max(end, Date.parse(quotes[quotes.length - 1]!.at)))}`;

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const xTicks = [t0, (t0 + t1) / 2, t1];

  return (
    <div ref={ref} className="relative w-full" onMouseLeave={() => setTip(null)}>
      <svg width={width} height={H} role="img" aria-label={t('fc.timeline')}>
        {ticks.map((p) => (
          <g key={p}>
            <line x1={m.l} x2={width - m.r} y1={y(p)} y2={y(p)} stroke={p === 0 ? AXIS : GRID} strokeWidth={1} strokeDasharray={p === 0 ? undefined : '1 4'} />
            <text x={width - m.r + 8} y={y(p) + 4} textAnchor="start" fontSize={11} fill={INK2} className="tnum">{p * 100}%</text>
          </g>
        ))}
        {xTicks.map((t, i) => (
          <text key={i} x={x(t)} y={H - 8} fontSize={11} fill={INK2} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'} className="tnum">
            {fmtDate(new Date(t).toISOString())}
          </text>
        ))}
        <line x1={x(deadline)} x2={x(deadline)} y1={m.t} y2={H - m.b} stroke={AXIS} strokeWidth={1} strokeDasharray="3 3" />
        <text x={x(deadline) - 4} y={m.t + 10} textAnchor="end" fontSize={10} fill={INK2}>{t('chart.deadline')}</text>
        <path d={`${d}V${y(0)}H${x(t0)}Z`} fill={SERIES} opacity={0.1} />
        {ai && <path d={ai} fill="none" stroke={AI_SERIES} strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" />}
        {quotes.map((q) => {
          const cx = x(Date.parse(q.at));
          const cy = y(q.probability);
          const label = `${t('mk.ai')} ${fmtPct(q.probability)} · ${q.model}`;
          return (
            <g key={q.id}>
              <circle
                cx={cx}
                cy={cy}
                r={10}
                fill="transparent"
                tabIndex={0}
                onFocus={() => setTip({ x: cx, y: cy, content: label })}
                onMouseMove={(e) => {
                  const box = (e.currentTarget.closest('div') as HTMLDivElement).getBoundingClientRect();
                  setTip({
                    x: e.clientX - box.left,
                    y: e.clientY - box.top,
                    content: (
                      <>
                        <div className="text-sm font-semibold tnum">{label}</div>
                        <div className="text-ink-2">{fmtDate(q.at)}</div>
                        {q.note && <div className="mt-1 break-words">{q.note}</div>}
                      </>
                    ),
                  });
                }}
              />
              <rect x={cx - 3.5} y={cy - 3.5} width={7} height={7} transform={`rotate(45 ${cx} ${cy})`} fill={AI_SERIES} stroke="var(--surface)" strokeWidth={1.5} pointerEvents="none" />
            </g>
          );
        })}
        <path d={d} fill="none" stroke={SERIES} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        {revs.map((r, i) => {
          const cx = x(Date.parse(r.at));
          const cy = y(r.probability);
          const show = (e: { clientX: number; clientY: number; currentTarget: Element }) => {
            const box = (e.currentTarget.closest('div') as HTMLDivElement).getBoundingClientRect();
            setTip({
              x: e.clientX - box.left,
              y: e.clientY - box.top,
              content: (
                <>
                  <div className="text-sm font-semibold tnum">{fmtPct(r.probability)}</div>
                  <div className="text-ink-2">{fmtDate(r.at)} · #{i}</div>
                  <div className="mt-1 break-words">{r.reason}</div>
                </>
              ),
            });
          };
          return (
            <g key={r.id}>
              <circle cx={cx} cy={cy} r={12} fill="transparent" onMouseMove={show} onFocus={() => setTip({ x: cx, y: cy, content: `${fmtPct(r.probability)} · ${r.reason}` })} tabIndex={0} />
              <circle cx={cx} cy={cy} r={i === revs.length - 1 ? 6 : 4} fill={SERIES} stroke="var(--surface)" strokeWidth={2} pointerEvents="none" />
            </g>
          );
        })}
        {outcomeLabel && (
          // Keep clear of the deadline label in the top band: near the top, sit below the line instead.
          <text x={Math.min(x(end) + 6, width - m.r)} y={outcomeY(y(revs[revs.length - 1]!.probability), m.t)} fontSize={11} fontWeight={600} fill="var(--ink)" textAnchor={x(end) + 80 > width ? 'end' : 'start'}>
            {outcomeLabel}
          </text>
        )}
      </svg>
      {quotes.length > 0 && (
        <div className="flex items-center gap-4 px-1 text-[12px] text-ink-2">
          <span className="inline-flex items-center gap-1.5"><span className="h-[3px] w-4 rounded-full" style={{ background: SERIES }} /> {t('mk.me')}</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed" style={{ borderColor: AI_SERIES }} /> {t('mk.ai')}</span>
        </div>
      )}
      <Tooltip tip={tip} width={width} />
    </div>
  );
}
