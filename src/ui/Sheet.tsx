import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react';
import { useT } from '../i18n/i18n';
import { cx } from './ui';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  /** Right-hand header action; submits the sheet's form. Omit for read-only sheets ("Done"). */
  submitLabel?: string;
  onSubmit?: () => void;
  submitDisabled?: boolean;
  destructive?: boolean;
  /** Wider sheet for tables. */
  wide?: boolean;
}

/**
 * Modal layer for every input/edit action (iOS sheet on mobile, centred panel on desktop).
 * Built on <dialog>.showModal(): focus is trapped, the page behind is inert, Esc closes.
 * Children mount only while open, so form state starts fresh each time.
 */
export function Sheet(props: SheetProps) {
  if (!props.open) return null;
  return <SheetInner {...props} />;
}

function SheetInner({ onClose, title, children, submitLabel, onSubmit, submitDisabled, destructive, wide }: SheetProps) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const formId = useId();
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const opener = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal?.();
    const onCancel = (e: Event) => {
      e.preventDefault();
      close.current();
    };
    d.addEventListener('cancel', onCancel);
    return () => {
      d.removeEventListener('cancel', onCancel);
      if (d.open) d.close?.();
      opener?.focus?.();
    };
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!submitDisabled) onSubmit?.();
  };

  return (
    <dialog
      ref={ref}
      className={cx('sheet', wide && 'md:!w-[min(760px,calc(100vw-48px))]')}
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <form id={formId} onSubmit={submit} className="flex max-h-[inherit] flex-col">
        <div className="mx-auto mt-1.5 h-[5px] w-9 shrink-0 rounded-full bg-fill-strong md:hidden" aria-hidden />
        <header className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 pt-2.5 pb-3 md:pt-4">
          <div>
            {onSubmit && (
              <button type="button" onClick={onClose} className="text-[17px] text-accent-ink hover:opacity-70">{t('common.cancel')}</button>
            )}
          </div>
          <h2 id={titleId} className="max-w-[60vw] truncate text-center text-[17px] font-semibold md:max-w-[340px]">{title}</h2>
          <div className="flex justify-end">
            {onSubmit ? (
              <button type="submit" disabled={submitDisabled} className={cx('text-[17px] font-semibold hover:opacity-70 disabled:opacity-30', destructive ? 'text-bad' : 'text-accent-ink')}>
                {submitLabel ?? t('common.save')}
              </button>
            ) : (
              <button type="button" onClick={onClose} className="text-[17px] font-semibold text-accent-ink hover:opacity-70">{t('common.done')}</button>
            )}
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <div className="flex flex-col gap-5 pb-2">{children}</div>
        </div>
      </form>
    </dialog>
  );
}

/** Grouped block inside a sheet (white rounded card on the grey sheet background). */
export function SheetGroup({ children, footer, title, className }: { children: ReactNode; footer?: ReactNode; title?: ReactNode; className?: string }) {
  return (
    <div className={className}>
      {title && <div className="mb-1.5 px-4 text-[13px] text-ink-2 uppercase">{title}</div>}
      <div className="flex flex-col gap-4 rounded-xl bg-surface p-4">{children}</div>
      {footer && <div className="mt-1.5 px-4 text-[12px] leading-snug text-ink-2">{footer}</div>}
    </div>
  );
}
