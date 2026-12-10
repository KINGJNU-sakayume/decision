import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { cx } from './ui';

/** iOS inset-grouped list: rounded white group, inset separators, optional header/footer. */
export function InsetList({ title, footer, children, className }: { title?: ReactNode; footer?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('min-w-0', className)}>
      {title && <h2 className="mb-1.5 px-4 text-[13px] tracking-wide text-ink-2 uppercase">{title}</h2>}
      <ul className="overflow-hidden rounded-xl bg-surface shadow-card">{children}</ul>
      {footer && <div className="mt-1.5 px-4 text-[12px] leading-snug text-ink-2">{footer}</div>}
    </section>
  );
}

/** Row icon: a coloured line icon without a background (thick stroke). */
export function RowIcon({ children, color }: { children: ReactNode; color: string }) {
  return (
    <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center [&>svg]:[stroke-width:2.4]" style={{ color }} aria-hidden>
      {children}
    </span>
  );
}

export interface ListRowProps {
  label: ReactNode;
  /** Second line under the label. */
  detail?: ReactNode;
  /** Right-aligned value (grey). */
  value?: ReactNode;
  icon?: ReactNode;
  to?: string;
  onClick?: () => void;
  chevron?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  /** Content shown right after the label, e.g. badges. */
  accessory?: ReactNode;
}

export function ListRow({ label, detail, value, icon, to, onClick, chevron, destructive, disabled, accessory }: ListRowProps) {
  const interactive = !!(to || onClick) && !disabled;
  const body = (
    <>
      {icon}
      <span className="flex min-w-0 flex-1 items-center gap-3 self-stretch py-2.5">
        <span className="min-w-0 flex-1">
          <span className={cx('flex min-w-0 items-center gap-2 text-[16px] md:text-[15px]', destructive ? 'text-bad' : interactive && !value && !detail && !chevron ? 'text-accent-ink' : 'text-ink')}>
            <span className="min-w-0 break-words">{label}</span>
            {accessory}
          </span>
          {detail && <span className="mt-0.5 block text-[13px] leading-snug text-ink-2">{detail}</span>}
        </span>
        {value !== undefined && <span className="tnum max-w-[45%] shrink-0 truncate text-right text-[15px] text-ink-2">{value}</span>}
        {(chevron ?? !!to) && <ChevronRight size={18} className="-mr-1 shrink-0 text-ink-3" aria-hidden />}
      </span>
    </>
  );
  const cls = cx(
    'flex w-full items-center gap-3 px-4 text-left',
    interactive && 'hover:bg-fill/60 active:bg-fill',
    disabled && 'opacity-50',
  );
  return (
    <li className="relative after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-line last:after:hidden">
      {to && !disabled ? (
        <Link to={to} className={cls}>{body}</Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} disabled={disabled} className={cls}>{body}</button>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </li>
  );
}
