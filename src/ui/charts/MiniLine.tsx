import { INK2, SERIES, useWidth } from './common';

/** Small line for a 1–10 series over time (satisfaction). Values are also listed next to it. */
export function MiniLine({ points, min = 1, max = 10, height = 64 }: { points: { at: string; v: number }[]; min?: number; max?: number; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>(300);
  if (points.length === 0) return null;
  const m = { l: 22, r: 10, t: 8, b: 8 };
  const ts = points.map((p) => Date.parse(p.at));
  const t0 = Math.min(...ts);
  const t1 = Math.max(...ts, t0 + 1);
  const x = (t: number) => (points.length === 1 ? width / 2 : m.l + ((t - t0) / (t1 - t0)) * (width - m.l - m.r));
  const y = (v: number) => m.t + (1 - (v - min) / (max - min)) * (height - m.t - m.b);
  return (
    <div ref={ref} className="w-full">
      <svg width={width} height={height} role="img" aria-label="trend">
        <text x={2} y={y(max) + 4} fontSize={10} fill={INK2}>{max}</text>
        <text x={2} y={y(min) + 4} fontSize={10} fill={INK2}>{min}</text>
        <line x1={m.l} x2={width - m.r} y1={y(min)} y2={y(min)} stroke="var(--line-strong)" />
        <polyline points={points.map((p, i) => `${x(ts[i]!)},${y(p.v)}`).join(' ')} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" />
        {points.map((p, i) => (
          <circle key={i} cx={x(ts[i]!)} cy={y(p.v)} r={4} fill={SERIES} stroke="var(--surface)" strokeWidth={2}>
            <title>{`${p.at.slice(0, 10)}: ${p.v}`}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
}
