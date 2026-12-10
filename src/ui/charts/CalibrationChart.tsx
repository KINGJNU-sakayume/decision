import { useState } from 'react';
import type { CalibrationBin } from '../../domain/scoring';
import { fmtPct } from '../../i18n/format';
import { useT } from '../../i18n/i18n';
import { AXIS, GRID, INK2, SERIES, Tooltip, useWidth, type TipState } from './common';

/** Reliability diagram: mean forecast vs observed frequency per bin; diagonal = perfect calibration. */
export function CalibrationChart({ bins, xLabel, yLabel }: { bins: CalibrationBin[]; xLabel: string; yLabel: string }) {
  const t = useT();
  const [ref, width] = useWidth<HTMLDivElement>(360);
  const [tip, setTip] = useState<TipState | null>(null);
  const size = Math.min(width, 420);
  const m = { l: 56, r: 22, t: 12, b: 40 };
  const inner = size - m.l - m.r;
  const H = inner + m.t + m.b;
  const x = (p: number) => m.l + p * inner;
  const y = (p: number) => m.t + (1 - p) * inner;
  const pts = bins.filter((b) => b.n > 0 && b.meanP !== null && b.observed !== null);
  const maxN = Math.max(1, ...pts.map((b) => b.n));
  const ticks = [0, 0.2, 0.4, 0.6, 0.8, 1];
  return (
    <div ref={ref} className="relative w-full" onMouseLeave={() => setTip(null)}>
      <svg width={size} height={H} role="img" aria-label={t('pf.calibration')}>
        {ticks.map((p) => (
          <g key={p}>
            <line x1={m.l} x2={m.l + inner} y1={y(p)} y2={y(p)} stroke={p === 0 ? AXIS : GRID} />
            <line x1={x(p)} x2={x(p)} y1={m.t} y2={m.t + inner} stroke={p === 0 ? AXIS : GRID} />
            <text x={m.l - 6} y={y(p) + 4} textAnchor="end" fontSize={11} fill={INK2} className="tnum">{p * 100}%</text>
            <text x={x(p)} y={m.t + inner + 16} textAnchor="middle" fontSize={11} fill={INK2} className="tnum">{p * 100}%</text>
          </g>
        ))}
        <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke={AXIS} strokeWidth={1} />
        <text x={x(0.98)} y={y(0.98) + 14} textAnchor="end" fontSize={10} fill={INK2}>{t('chart.ideal')}</text>
        <text x={m.l + inner / 2} y={H - 4} textAnchor="middle" fontSize={11} fill={INK2}>{xLabel}</text>
        <text transform={`translate(11 ${m.t + inner / 2}) rotate(-90)`} textAnchor="middle" fontSize={11} fill={INK2}>{yLabel}</text>
        {pts.length > 1 && (
          <polyline points={pts.map((b) => `${x(b.meanP!)},${y(b.observed!)}`).join(' ')} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" />
        )}
        {pts.map((b) => {
          const r = 4 + 5 * Math.sqrt(b.n / maxN);
          const cx = x(b.meanP!);
          const cy = y(b.observed!);
          return (
            <g key={b.lo}>
              <circle cx={cx} cy={cy} r={r} fill={SERIES} stroke="var(--surface)" strokeWidth={2} />
              <circle
                cx={cx}
                cy={cy}
                r={Math.max(r + 6, 12)}
                fill="transparent"
                tabIndex={0}
                onMouseMove={(e) => {
                  const box = (e.currentTarget.closest('div') as HTMLDivElement).getBoundingClientRect();
                  setTip({
                    x: e.clientX - box.left,
                    y: e.clientY - box.top,
                    content: (
                      <>
                        <div className="text-sm font-semibold tnum">{fmtPct(b.observed)} <span className="font-normal text-ink-2">{t('chart.observed')}</span></div>
                        <div className="tnum">{fmtPct(b.meanP)} {t('chart.forecast')} · n={b.n}</div>
                        <div className="text-ink-2 tnum">{fmtPct(b.lo)}–{fmtPct(b.hi)}</div>
                      </>
                    ),
                  });
                }}
                onFocus={() => setTip({ x: cx, y: cy, content: `${fmtPct(b.meanP)} → ${fmtPct(b.observed)} (n=${b.n})` })}
              />
            </g>
          );
        })}
      </svg>
      <Tooltip tip={tip} width={width} />
    </div>
  );
}
