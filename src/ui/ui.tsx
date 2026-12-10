import { useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import type { Author } from '../domain/schema';
import { useT } from '../i18n/i18n';

const cx = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ');
export { cx };

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export function Button({ variant = 'secondary', size = 'md', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-8 px-2.5 text-[13px]' : 'h-10 px-3.5 text-sm',
        variant === 'primary' && 'bg-accent text-white hover:brightness-110',
        variant === 'secondary' && 'border border-line-strong bg-surface text-ink hover:bg-surface-2',
        variant === 'ghost' && 'text-ink-2 hover:bg-surface-2 hover:text-ink',
        variant === 'danger' && 'border border-bad/40 bg-surface text-bad hover:bg-bad/10',
        className,
      )}
    />
  );
}

export function Card({ title, actions, children, className, id }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cx('rounded-lg border border-line bg-surface', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          {title && <h2 className="text-[13px] font-semibold tracking-wide text-ink-2 uppercase">{title}</h2>}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-ink-2">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

const inputCls = 'rounded-md border border-line-strong bg-surface px-3 py-2 text-[15px] text-ink placeholder:text-ink-2/70 disabled:bg-surface-2 disabled:text-ink-2';

export function Field({ label, hint, children, required, className }: { label: ReactNode; hint?: ReactNode; children: (id: string) => ReactNode; required?: boolean; className?: string }) {
  const id = useId();
  return (
    <div className={cx('flex flex-col gap-1', className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-ink">
        {label}
        {required && <span className="ml-0.5 text-bad" aria-hidden>*</span>}
      </label>
      {children(id)}
      {hint && <p className="text-xs text-ink-2">{hint}</p>}
    </div>
  );
}

/** Full width unless the caller sets an explicit width class. */
const width = (c?: string) => (c && /(^|\s)w-/.test(c) ? '' : 'w-full');
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, width(className), 'h-10', className)} />;
export const TextArea = ({ className, rows = 3, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={rows} {...p} className={cx(inputCls, width(className), 'leading-relaxed', className)} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(inputCls, width(className), 'h-10 pr-8', className)} />;

type Tone = 'neutral' | 'accent' | 'good' | 'bad' | 'warn' | 'llm' | 'sample';
export function Badge({ tone = 'neutral', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className={cx(
        'inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap',
        tone === 'neutral' && 'bg-surface-2 text-ink-2',
        tone === 'accent' && 'bg-accent-wash text-accent-ink',
        tone === 'good' && 'bg-good/12 text-good',
        tone === 'bad' && 'bg-bad/12 text-bad',
        tone === 'warn' && 'bg-warn-wash text-warn-ink',
        tone === 'llm' && 'bg-llm-wash text-llm',
        tone === 'sample' && 'bg-sample-wash text-sample-ink',
      )}
    >
      {children}
    </span>
  );
}

export function AuthorBadge({ author }: { author: Author }) {
  const t = useT();
  if (author.kind === 'llm') return <Badge tone="llm" title={author.importedAt}>◆ {t('common.llm')} · {author.model}</Badge>;
  return <Badge>{t('common.user')}</Badge>;
}

export function SampleBadge({ show }: { show?: boolean }) {
  const t = useT();
  return show ? <Badge tone="sample">{t('common.sample')}</Badge> : null;
}

export function Stat({ label, value, sub, help }: { label: ReactNode; value: ReactNode; sub?: ReactNode; help?: string }) {
  return (
    <div className="h-full rounded-lg border border-line bg-surface px-4 py-3" title={help}>
      <div className="text-xs font-medium text-ink-2">{label}</div>
      <div className="mt-1 text-2xl font-semibold tracking-tight">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-ink-2">{sub}</div>}
    </div>
  );
}

export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return <p role="alert" className="rounded-md bg-bad/10 px-3 py-2 text-sm text-bad">{children}</p>;
}

export function Notice({ tone = 'neutral', children }: { tone?: 'neutral' | 'warn' | 'accent'; children: ReactNode }) {
  return (
    <div className={cx('rounded-md px-3 py-2 text-[13px] leading-relaxed',
      tone === 'neutral' && 'bg-surface-2 text-ink-2',
      tone === 'warn' && 'bg-warn-wash text-warn-ink',
      tone === 'accent' && 'bg-accent-wash text-accent-ink')}>
      {children}
    </div>
  );
}

export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-line-strong px-6 py-10 text-center text-sm text-ink-2">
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
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="text-[13px] font-medium text-accent-ink hover:underline">
        {open ? '▾' : '▸'} {label}
      </button>
      {open && <div className="mt-3 flex flex-col gap-4">{children}</div>}
    </div>
  );
}

/** Probability entry: slider + number box, value in [0,1]. */
export function ProbabilityInput({ value, onChange, id }: { value: number; onChange: (p: number) => void; id?: string }) {
  const pct = Math.round(value * 100);
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={pct}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="h-2 flex-1 accent-[var(--accent)]"
        aria-label="probability slider"
      />
      <div className="flex items-center gap-1">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          value={pct}
          onChange={(e) => onChange(Math.min(100, Math.max(0, Number(e.target.value))) / 100)}
          className={cx(inputCls, 'tnum h-10 w-20 text-right')}
        />
        <span className="text-sm text-ink-2">%</span>
      </div>
    </div>
  );
}

export function KV({ k, children }: { k: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(7rem,30%)_1fr] gap-3 border-b border-line py-2 text-sm last:border-0">
      <dt className="text-ink-2">{k}</dt>
      <dd className="min-w-0 break-words whitespace-pre-wrap">{children || <span className="text-ink-2">–</span>}</dd>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex w-fit flex-wrap rounded-md border border-line-strong bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx('rounded px-3 py-1.5 text-[13px] font-medium', value === o.value ? 'bg-accent text-white' : 'text-ink-2 hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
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
