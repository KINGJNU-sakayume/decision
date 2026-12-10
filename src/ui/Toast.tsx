import { useEffect, useSyncExternalStore } from 'react';
import { CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { cx } from './ui';

export interface ToastItem {
  id: number;
  message: string;
  tone: 'success' | 'info' | 'warn';
  action?: { label: string; run: () => void };
  /** ms; 0 keeps it until dismissed */
  duration: number;
}

let items: ToastItem[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(message: string, opts: Partial<Omit<ToastItem, 'id' | 'message'>> = {}) {
  const item: ToastItem = { id: ++seq, message, tone: opts.tone ?? 'success', action: opts.action, duration: opts.duration ?? 2600 };
  items = [...items.filter((i) => i.message !== message), item].slice(-3);
  emit();
  return item.id;
}
export function dismissToast(id: number) {
  items = items.filter((i) => i.id !== id);
  emit();
}

function useToasts() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => items,
  );
}

function One({ item }: { item: ToastItem }) {
  useEffect(() => {
    if (!item.duration) return;
    const t = setTimeout(() => dismissToast(item.id), item.duration);
    return () => clearTimeout(t);
  }, [item]);
  const Icon = item.tone === 'success' ? CircleCheck : item.tone === 'warn' ? TriangleAlert : Info;
  return (
    <div role="status" className="toast-in pointer-events-auto flex items-center gap-2.5 rounded-full bg-chrome py-2.5 pr-2.5 pl-4 text-[15px] font-medium shadow-pop backdrop-blur-2xl backdrop-saturate-150">
      <Icon size={18} className={cx('shrink-0', item.tone === 'success' ? 'text-good' : item.tone === 'warn' ? 'text-warn-ink' : 'text-accent-ink')} aria-hidden />
      <span className="min-w-0 flex-1">{item.message}</span>
      {item.action ? (
        <button
          type="button"
          onClick={() => {
            dismissToast(item.id);
            item.action!.run();
          }}
          className="rounded-full bg-accent px-3 py-1 text-[14px] font-semibold text-white"
        >
          {item.action.label}
        </button>
      ) : (
        <span className="w-1.5" />
      )}
    </div>
  );
}

export function Toaster() {
  const list = useToasts();
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6">
      {list.map((i) => <One key={i.id} item={i} />)}
    </div>
  );
}
