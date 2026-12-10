import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from './ui';

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  /** Secondary line under the label. */
  hint?: string;
  onSelect: () => void;
  destructive?: boolean;
  hidden?: boolean;
}

/**
 * iOS pull-down menu. The trigger is a round button; items cascade in one after another.
 * Keyboard: Enter/Space/ArrowDown opens, arrows move, Esc closes and returns focus.
 */
export function Menu({ label, trigger, items, align = 'right', filled }: { label: string; trigger: ReactNode; items: MenuItem[]; align?: 'left' | 'right'; filled?: boolean }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();
  const visible = items.filter((i) => !i.hidden);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    requestAnimationFrame(() => itemRefs.current[0]?.focus());
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) btn.current?.focus();
  };

  const onKey = (e: KeyboardEvent) => {
    const idx = itemRefs.current.findIndex((el) => el === document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = visible.length;
      const next = e.key === 'ArrowDown' ? (idx + 1) % n : (idx - 1 + n) % n;
      itemRefs.current[next]?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={wrap} className="relative" onKeyDown={open ? onKey : undefined}>
      <button
        ref={btn}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (!open && e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={cx(
          'press flex h-9 w-9 items-center justify-center rounded-full transition-transform',
          filled ? 'bg-accent text-white shadow-sm hover:brightness-110' : 'bg-fill text-accent-ink hover:bg-fill-strong',
          open && filled && 'rotate-45',
        )}
      >
        {trigger}
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className={cx(
            'menu-pop absolute top-11 z-50 w-64 overflow-hidden rounded-[14px] bg-chrome p-1 shadow-pop backdrop-blur-2xl backdrop-saturate-150',
            align === 'right' ? 'right-0' : 'left-0 origin-top-left',
          )}
        >
          {visible.map((it, i) => (
            <button
              key={it.label}
              ref={(el) => { itemRefs.current[i] = el; }}
              type="button"
              role="menuitem"
              style={{ animationDelay: `${40 + i * 45}ms` }}
              onClick={() => {
                close(false);
                it.onSelect();
              }}
              className={cx(
                'menu-item flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left text-[16px] outline-none hover:bg-fill focus-visible:bg-fill',
                it.destructive ? 'text-bad' : 'text-ink',
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate">{it.label}</span>
                {it.hint && <span className="block truncate text-[12px] text-ink-2">{it.hint}</span>}
              </span>
              {it.icon && <span className={cx('shrink-0', it.destructive ? 'text-bad' : 'text-ink')} aria-hidden>{it.icon}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
