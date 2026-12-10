import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Link } from 'react-router';
import { ChevronDown, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import type { Author } from '../domain/schema';
import { useT } from '../i18n/i18n';

const cx = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ');
export { cx };

/** iOS button styles: filled (primary), tinted, gray, plain (text), destructive. */
type BtnVariant = 'filled' | 'tinted' | 'gray' | 'plain' | 'destructive' | 'primary' | 'secondary' | 'ghost' | 'danger';
const alias: Record<BtnVariant, 'filled' | 'tinted' | 'gray' | 'plain' | 'destructive'> = {
  filled: 'filled', tinted: 'tinted', gray: 'gray', plain: 'plain', destructive: 'destructive',
  primary: 'filled', secondary: 'gray', ghost: 'plain', danger: 'destructive',
};
export function buttonCls(variant: BtnVariant = 'gray', size: 'sm' | 'md' | 'lg' = 'md', className?: string) {
  const v = alias[variant];
  return cx(
    'press inline-flex shrink-0 items-center justify-center gap-1.5 font-semibold whitespace-nowrap disabled:opacity-40',
    size === 'sm' && 'h-8 rounded-full px-3 text-[13px]',
    size === 'md' && 'h-10 rounded-[10px] px-4 text-[15px]',
    size === 'lg' && 'h-[50px] rounded-xl px-5 text-[17px]',
    v === 'filled' && 'bg-accent text-white hover:brightness-110',
    v === 'tinted' && 'bg-accent-wash text-accent-ink hover:brightness-105',
    v === 'gray' && 'bg-fill text-accent-ink hover:bg-fill-strong',
    v === 'plain' && 'px-2 text-accent-ink hover:opacity-70',
    v === 'destructive' && 'bg-bad/12 text-bad hover:bg-bad/18',
    className,
  );
}
export function Button({ variant = 'gray', size = 'md', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'lg' }) {
  return <button type="button" {...rest} className={buttonCls(variant, size, className)} />;
}
export function LinkButton({ to, variant = 'gray', size = 'md', className, children, ...rest }: { to: string; variant?: BtnVariant; size?: 'sm' | 'md' | 'lg'; className?: string; children: ReactNode; 'aria-label'?: string }) {
  return <Link to={to} {...rest} className={buttonCls(variant, size, className)}>{children}</Link>;
}

/** Round icon button (toolbar style). */
export function IconButton({ label, children, className, filled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; filled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={cx('press flex h-9 w-9 shrink-0 items-center justify-center rounded-full', filled ? 'bg-accent text-white shadow-sm hover:brightness-110' : 'bg-fill text-accent-ink hover:bg-fill-strong', className)}
    >
      {children}
    </button>
  );
}

/** Rounded surface card (no border; Apple grouped style). */
export function Card({ title, actions, children, className, id, padded = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; id?: string; padded?: boolean }) {
  return (
    <section id={id} className={cx('min-w-0', className)}>
      {(title || actions) && (
        <header className="mb-1.5 flex items-end justify-between gap-2 px-4">
          {title && <h2 className="text-[13px] font-normal tracking-wide text-ink-2 uppercase">{title}</h2>}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx('rounded-xl bg-surface shadow-card', padded && 'p-4')}>{children}</div>
    </section>
  );
}

/** Section heading inside a page (Apple "title 2/3" style), optional trailing action. */
export function SectionTitle({ children, action, id }: { children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 id={id} className="text-[22px] font-bold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}

/**
 * Large title header. When the title scrolls away, a compact translucent bar
 * with the same title (and back link) sticks to the top, like iOS navigation bars.
 */
export function PageHeader({ title, subtitle, actions, back, compactTitle, size = 'large' }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: { to: string; label: string }; compactTitle?: string; size?: 'large' | 'detail' }) {
  const sentinel = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setStuck(!e!.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const small = compactTitle ?? (typeof title === 'string' ? title : '');
  return (
    <>
      <div
        aria-hidden={!stuck}
        className={cx(
          'fixed inset-x-0 top-0 z-30 flex h-12 items-center gap-2 border-b border-chrome-line bg-chrome px-3 backdrop-blur-xl backdrop-saturate-150 transition-opacity duration-200 md:left-[248px]',
          stuck ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        <div className="flex w-1/4 min-w-0 items-center">
          {back && (
            <Link to={back.to} tabIndex={stuck ? 0 : -1} className="flex min-w-0 items-center text-[17px] text-accent-ink">
              <ChevronLeft size={24} strokeWidth={2.4} className="-ml-1 shrink-0" />
              <span className="truncate">{back.label}</span>
            </Link>
          )}
        </div>
        <div className="min-w-0 flex-1 truncate text-center text-[17px] font-semibold">{small}</div>
        <div className="w-1/4" />
      </div>
      {back && (
        <Link to={back.to} className="-ml-1.5 mb-1 inline-flex items-center text-[17px] text-accent-ink hover:opacity-70">
          <ChevronLeft size={24} strokeWidth={2.4} />
          {back.label}
        </Link>
      )}
      <div className="mb-6 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className={cx('font-bold break-words', size === 'large' ? 'text-[34px] leading-[1.15] tracking-tight' : 'text-[26px] leading-tight tracking-tight md:text-[30px]')}>{title}</h1>
          {subtitle && <div className="mt-1 text-[15px] text-ink-2">{subtitle}</div>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2 pt-1.5">{actions}</div>}
      </div>
      <div ref={sentinel} className="-mt-6 mb-6 h-px" aria-hidden />
    </>
  );
}

const fieldCls = 'rounded-[10px] bg-fill px-3 py-2.5 text-[16px] text-ink placeholder:text-ink-3 outline-none focus:ring-2 focus:ring-accent/60 disabled:opacity-60 md:text-[15px]';

export function Field({ label, hint, children, required, className }: { label: ReactNode; hint?: ReactNode; children: (id: string) => ReactNode; required?: boolean; className?: string }) {
  const id = useId();
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="px-1 text-[13px] font-medium text-ink-2">
        {label}
        {required && <span className="ml-0.5 text-bad" aria-hidden>*</span>}
      </label>
      {children(id)}
      {hint && <p className="px-1 text-[12px] leading-snug text-ink-2">{hint}</p>}
    </div>
  );
}

/** Full width unless the caller sets an explicit width class. */
const width = (c?: string) => (c && /(^|\s)w-/.test(c) ? '' : 'w-full');
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(fieldCls, width(className), 'h-11', className)} />;
export const TextArea = ({ className, rows = 3, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={rows} {...p} className={cx(fieldCls, width(className), 'leading-relaxed', className)} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <div className={cx('relative', width(className), className?.match(/(^|\s)w-\S+/)?.[0])}>
    <select {...p} className={cx(fieldCls, 'h-11 w-full appearance-none pr-9', className?.replace(/(^|\s)w-\S+/g, ''))} />
    <ChevronDown size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-2" aria-hidden />
  </div>
);

type Tone = 'neutral' | 'accent' | 'good' | 'bad' | 'warn' | 'llm' | 'sample';
export function Badge({ tone = 'neutral', children, title, className }: { tone?: Tone; children: ReactNode; title?: string; className?: string }) {
  return (
    <span
      title={title}
      className={cx(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap',
        tone === 'neutral' && 'bg-fill text-ink-2',
        tone === 'accent' && 'bg-accent-wash text-accent-ink',
        tone === 'good' && 'bg-good/14 text-good',
        tone === 'bad' && 'bg-bad/12 text-bad',
        tone === 'warn' && 'bg-warn-wash text-warn-ink',
        tone === 'llm' && 'bg-llm-wash text-llm',
        tone === 'sample' && 'bg-sample-wash text-sample-ink',
        className,
      )}
    >
      {children}
    </span>
  );
}

export function AuthorBadge({ author }: { author: Author }) {
  const t = useT();
  if (author.kind === 'llm') return <Badge tone="llm" title={author.importedAt}><Sparkles size={11} aria-hidden /> {t('common.llm')} · {author.model}</Badge>;
  return <Badge>{t('common.user')}</Badge>;
}

export function SampleBadge({ show }: { show?: boolean }) {
  const t = useT();
  return show ? <Badge tone="sample">{t('common.sample')}</Badge> : null;
}

export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return <p role="alert" className="rounded-[10px] bg-bad/10 px-3 py-2 text-[14px] text-bad">{children}</p>;
}

export function Notice({ tone = 'neutral', children, icon }: { tone?: 'neutral' | 'warn' | 'accent'; children: ReactNode; icon?: ReactNode }) {
  return (
    <div className={cx('flex items-start gap-2 rounded-[10px] px-3 py-2.5 text-[13px] leading-relaxed',
      tone === 'neutral' && 'bg-fill text-ink-2',
      tone === 'warn' && 'bg-warn-wash text-warn-ink',
      tone === 'accent' && 'bg-accent-wash text-accent-ink')}>
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function EmptyState({ children, action, icon }: { children: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl bg-surface px-6 py-12 text-center text-[15px] text-ink-2 shadow-card">
      {icon && <div className="text-ink-3">{icon}</div>}
      <div>{children}</div>
      {action}
    </div>
  );
}

/** Collapsible block for optional fields (keeps mobile entry short). */
export function More({ label, children, defaultOpen = false }: { label: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-center gap-1 px-1 text-[15px] text-accent-ink hover:opacity-70">
        <ChevronRight size={16} className={cx('transition-transform', open && 'rotate-90')} aria-hidden />
        {label}
      </button>
      {open && <div className="mt-3 flex flex-col gap-4">{children}</div>}
    </div>
  );
}

/** Probability entry: large readout, iOS slider, and a number box for exact entry. */
export function ProbabilityInput({ value, onChange, id, from }: { value: number; onChange: (p: number) => void; id?: string; from?: number }) {
  const t = useT();
  const pct = Math.round(value * 100);
  const delta = from === undefined ? null : pct - Math.round(from * 100);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-end justify-between gap-3">
        <div className="tnum text-[44px] leading-none font-bold tracking-tight" aria-hidden>
          {pct}<span className="text-[24px] font-semibold text-ink-2">%</span>
        </div>
        {delta !== null && delta !== 0 && (
          <span className={cx('tnum mb-1 text-[15px] font-semibold', delta > 0 ? 'text-good' : 'text-bad')}>
            {delta > 0 ? '▲' : '▼'} {Math.abs(delta)}%p
          </span>
        )}
        <div className="mb-0.5 flex items-center gap-1">
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            value={pct}
            onChange={(e) => onChange(Math.min(100, Math.max(0, Number(e.target.value))) / 100)}
            className={cx(fieldCls, 'tnum h-10 w-20 text-right')}
          />
          <span className="text-ink-2">%</span>
        </div>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={pct}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="ios-slider w-full"
        style={{ ['--fill-pct' as string]: `${pct}%` }}
        aria-label={t('fc.probability')}
      />
    </div>
  );
}

export function KV({ k, children }: { k: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-line py-3 text-[15px] last:border-0 sm:grid sm:grid-cols-[minmax(7rem,32%)_1fr] sm:gap-3">
      <dt className="text-[13px] text-ink-2 sm:text-[15px]">{k}</dt>
      <dd className="min-w-0 break-words whitespace-pre-wrap">{children || <span className="text-ink-3">–</span>}</dd>
    </div>
  );
}

/** iOS segmented control: gray track, raised white thumb, arrow-key navigation (roving tabindex). */
export function Segmented<T extends string>({ value, options, onChange, label, full }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string; full?: boolean }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = (i + d + options.length) % options.length;
    onChange(options[next]!.value);
    refs.current[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className={cx('flex rounded-[9px] bg-fill p-0.5', full ? 'w-full' : 'w-fit max-w-full')}>
      {options.map((o, i) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            ref={(el) => { refs.current[i] = el; }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onKeyDown={(e) => onKey(e, i)}
            onClick={() => onChange(o.value)}
            className={cx(
              'rounded-[7px] px-3 py-1 text-[13px] font-medium whitespace-nowrap transition-all',
              full ? 'min-w-0 flex-1 truncate' : 'shrink-0',
              on ? 'bg-[var(--seg-thumb)] text-ink shadow-[0_3px_8px_rgba(0,0,0,0.12),0_3px_1px_rgba(0,0,0,0.04)]' : 'text-ink hover:opacity-70',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function download(filename: string, data: string | Uint8Array, mime: string) {
  const blob = new Blob([data as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}
