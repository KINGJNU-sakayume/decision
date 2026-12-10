import { useId } from 'react';
import type { Forecast } from '../../domain/schema';
import { useWidth } from './common';

const DAY = 86_400_000;

/**
 * Step sparkline of a forecast's probability history, stretched to "today" (or the
 * resolution). A light 50% guide line gives the scale; no axes — values are shown next to it.
 */
/** tone 'trend' colours the line by direction (market style); 'neutral' avoids reading as right/wrong on resolved cards. */
export function ForecastSparkline({ forecast, today, height = 44, area = true, className, tone = 'trend' }: { forecast: Forecast; today: string; height?: number; area?: boolean; className?: string; tone?: 'trend' | 'neutral' }) {
  const [ref, width] = useWidth<HTMLDivElement>(160, 40);
  const gid = useId();
  const revs = forecast.revisions;
  const t0 = Date.parse(revs[0]!.at);
  const endIso = forecast.resolution?.resolvedAt ?? forecast.cancelled?.at ?? `${today}T23:59:59`;
  const t1 = Math.max(Date.parse(endIso), t0 + DAY, Date.parse(revs[revs.length - 1]!.at));
  const pad = 3;
  const x = (t: number) => pad + ((t - t0) / (t1 - t0)) * (width - pad * 2);
  const y = (p: number) => pad + (1 - p) * (height - pad * 2);
  let d = '';
  revs.forEach((r, i) => {
    const xi = x(Date.parse(r.at));
    d += i === 0 ? `M${xi},${y(r.probability)}` : `H${xi}V${y(r.probability)}`;
  });
  d += `H${x(t1)}`;
  const last = revs[revs.length - 1]!.probability;
  const first = revs[0]!.probability;
  const color = tone === 'neutral' ? 'var(--ink-3)' : last > first ? 'var(--good-fill)' : last < first ? 'var(--bad-fill)' : 'var(--accent)';
  return (
    <div ref={ref} className={className ?? 'w-full'}>
      <svg width={width} height={height} aria-hidden>
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity={0.22} />
            <stop offset="1" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <line x1={pad} x2={width - pad} y1={y(0.5)} y2={y(0.5)} stroke="var(--line)" strokeDasharray="2 3" />
        {area && <path d={`${d}V${height}H${x(t0)}Z`} fill={`url(#${gid})`} />}
        <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(t1)} cy={y(last)} r={3} fill={color} stroke="var(--surface)" strokeWidth={1.5} />
      </svg>
    </div>
  );
}

/** Generic tiny trend line for a series of values in [min,max]. */
export function TrendLine({ values, min, max, height = 36, color = 'var(--accent)', baseline }: { values: number[]; min: number; max: number; height?: number; color?: string; baseline?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>(160, 40);
  if (values.length === 0) return <div ref={ref} />;
  const pad = 3;
  const x = (i: number) => (values.length === 1 ? width / 2 : pad + (i / (values.length - 1)) * (width - pad * 2));
  const y = (v: number) => pad + (1 - (Math.min(max, Math.max(min, v)) - min) / (max - min || 1)) * (height - pad * 2);
  return (
    <div ref={ref} className="w-full">
      <svg width={width} height={height} aria-hidden>
        {baseline !== undefined && <line x1={pad} x2={width - pad} y1={y(baseline)} y2={y(baseline)} stroke="var(--line)" strokeDasharray="2 3" />}
        <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(values.length - 1)} cy={y(values[values.length - 1]!)} r={3} fill={color} stroke="var(--surface)" strokeWidth={1.5} />
      </svg>
    </div>
  );
}
