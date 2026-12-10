import { useEffect, useRef, useState, type ReactNode } from 'react';

export function useWidth<T extends HTMLElement>(fallback = 600) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.floor(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export interface TipState {
  x: number;
  y: number;
  content: ReactNode;
}

/** HTML tooltip anchored inside a relative container; enhances, never gates (tables carry values too). */
export function Tooltip({ tip, width }: { tip: TipState | null; width: number }) {
  if (!tip) return null;
  const left = Math.min(Math.max(tip.x + 12, 4), width - 200);
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 w-48 rounded-md border border-line bg-surface px-2.5 py-2 text-xs shadow-lg"
      style={{ left, top: Math.max(tip.y - 10, 0) }}
    >
      {tip.content}
    </div>
  );
}

export const AXIS = 'var(--line-strong)';
export const GRID = 'var(--line)';
export const INK2 = 'var(--ink-2)';
export const SERIES = 'var(--accent)';
