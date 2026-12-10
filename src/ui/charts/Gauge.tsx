import { cx } from '../ui';

/** Polymarket-style half-ring gauge for a probability in [0,1]. */
export function Gauge({ p, size = 64, className, label }: { p: number; size?: number; className?: string; label?: string }) {
  const stroke = Math.max(5, size * 0.11);
  const r = (size - stroke) / 2;
  const cx0 = size / 2;
  const cy0 = size / 2;
  const len = Math.PI * r;
  const color = p >= 0.5 ? 'var(--good-fill)' : 'var(--bad-fill)';
  const arc = `M ${cx0 - r} ${cy0} A ${r} ${r} 0 0 1 ${cx0 + r} ${cy0}`;
  return (
    <div className={cx('relative shrink-0', className)} style={{ width: size, height: size / 2 + stroke / 2 + 2 }} role="img" aria-label={label ?? `${Math.round(p * 100)}%`}>
      <svg width={size} height={size / 2 + stroke / 2 + 2} aria-hidden>
        <path d={arc} fill="none" stroke="var(--fill-strong)" strokeWidth={stroke} strokeLinecap="round" />
        <path d={arc} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${len * p} ${len}`} />
      </svg>
      <div className="tnum absolute inset-x-0 bottom-0 text-center leading-none font-bold" style={{ fontSize: size * 0.27 }}>
        {Math.round(p * 100)}
        <span style={{ fontSize: size * 0.16 }} className="font-semibold text-ink-2">%</span>
      </div>
    </div>
  );
}
