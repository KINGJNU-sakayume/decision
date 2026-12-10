import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { History, Scale, Search as SearchIcon, X } from 'lucide-react';
import { searchRecords, type SearchHit } from '../domain/search';
import { useT } from '../i18n/i18n';
import { useDB } from './hooks';
import { DomainIcon } from './icons';
import { cx } from './ui';

function HitIcon({ hit }: { hit: SearchHit }) {
  if (hit.kind === 'forecast') return <DomainIcon domain={hit.domain} size={18} />;
  const Icon = hit.kind === 'decision' ? Scale : History;
  return <Icon size={18} strokeWidth={2.4} className={hit.kind === 'decision' ? 'text-good' : 'text-llm'} aria-hidden />;
}

/**
 * Record search (the spot Kalshi uses for "Trade on anything"): a combobox over forecasts,
 * decisions and retrospectives. "/" focuses it from anywhere; ↑↓ Enter pick; Esc clears.
 */
export function Search({ className, autoFocus, onDone }: { className?: string; autoFocus?: boolean; onDone?: () => void }) {
  const t = useT();
  const db = useDB();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const hits = useMemo(() => searchRecords(db, q), [db, q]);
  const show = open && q.trim() !== '';

  useEffect(() => {
    if (autoFocus) input.current?.focus();
    if (!autoFocus) {
      const onKey = (e: KeyboardEvent) => {
        const el = e.target as HTMLElement | null;
        if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
        if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
        if (!input.current?.offsetParent) return; // hidden (mobile)
        e.preventDefault();
        input.current.focus();
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }
  }, [autoFocus]);

  const go = (hit: SearchHit) => {
    nav(hit.to);
    setQ('');
    setOpen(false);
    input.current?.blur();
    onDone?.();
  };
  const kind = (h: SearchHit) => t(h.kind === 'forecast' ? 'nav.forecasts' : h.kind === 'decision' ? 'nav.decisions' : 'nav.retrospective');

  return (
    <div className={cx('relative', className)}>
      <div className="flex h-10 items-center gap-2 rounded-full bg-fill px-3.5 text-ink-2 focus-within:ring-2 focus-within:ring-accent/60">
        <SearchIcon size={17} aria-hidden />
        <input
          ref={input}
          role="combobox"
          aria-expanded={show}
          aria-controls={listId}
          aria-activedescendant={show && hits[active] ? `${listId}-${active}` : undefined}
          aria-label={t('search.label')}
          placeholder={t('search.ph')}
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            // Korean (IME) input: keys pressed while a syllable is still being composed belong to the IME
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            else if (e.key === 'Enter' && hits[active]) { e.preventDefault(); go(hits[active]); }
            else if (e.key === 'Escape') { setQ(''); setOpen(false); onDone?.(); }
          }}
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-2"
        />
        {q ? (
          <button type="button" aria-label={t('common.clear')} onMouseDown={(e) => e.preventDefault()} onClick={() => setQ('')} className="text-ink-3 hover:text-ink-2"><X size={16} /></button>
        ) : (
          <kbd className="hidden rounded-[5px] border border-line-strong px-1.5 text-[12px] leading-[18px] md:block">/</kbd>
        )}
      </div>
      {show && (
        <ul id={listId} role="listbox" aria-label={t('search.label')} className="menu-pop absolute inset-x-0 top-12 z-50 max-h-[60vh] overflow-y-auto rounded-2xl bg-surface p-1.5 shadow-pop">
          {hits.length === 0 && <li className="px-3 py-3 text-[14px] text-ink-2">{t('search.none')}</li>}
          {hits.map((h, i) => (
            <li
              key={`${h.kind}-${h.id}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => go(h)}
              className={cx('flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5', i === active && 'bg-fill')}
            >
              <span className="flex w-5 justify-center"><HitIcon hit={h} /></span>
              <span className="min-w-0 flex-1 truncate text-[15px] text-ink">{h.title}</span>
              <span className="shrink-0 text-[12px] text-ink-2">{kind(h)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
