/**
 * "배경 지식": read-only view of what was written before the outcome was known
 * (Kalshi's rules / market-context spot, at the bottom of a detail page).
 * Empty fields are hidden. Labels are plain grey; nothing is colour-coded.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Lock, Pencil } from 'lucide-react';
import { currentProbability, forecastStatus } from '../domain/forecast';
import type { Decision, Forecast, Retrospective } from '../domain/schema';
import { fmtDate, fmtPct, objectParticle } from '../i18n/format';
import { useT } from '../i18n/i18n';
import { DomainIcon } from './icons';
import { cx } from './ui';

function BgSection({ title, note, action, children }: { title: string; note?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-bold tracking-tight">{title}</h2>
          {note && <p className="mt-0.5 text-[13px] text-ink-2">{note}</p>}
        </div>
        {action}
      </div>
      <div className="flex flex-col gap-3.5">{children}</div>
    </section>
  );
}

const Card = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cx('rounded-2xl bg-surface p-5 shadow-card', className)}>{children}</div>;

/** Label above text (stacked) — used for longer prose. */
function Field({ label, children, locked }: { label: string; children: ReactNode; locked?: boolean }) {
  return (
    <div className="[&+&]:mt-4">
      <div className="mb-1 flex items-center gap-1 text-[12px] font-semibold text-ink-2">{label}{locked && <Lock size={11} aria-label="locked" />}</div>
      <div className="text-[15px] leading-relaxed break-words whitespace-pre-wrap">{children}</div>
    </div>
  );
}

const EditButton = ({ onClick }: { onClick: () => void }) => {
  const t = useT();
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 text-[15px] text-accent-ink hover:opacity-70">
      <Pencil size={15} /> {t('bg.edit')}
    </button>
  );
};

export function DecisionBackground({ d, onEditOptions, onEditBasics }: { d: Decision; onEditOptions?: () => void; onEditBasics?: () => void }) {
  const t = useT();
  const fields = [
    ['dc.pros', 'pros'],
    ['dc.cons', 'cons'],
    ['dc.cost', 'cost'],
    ['dc.risk', 'risk'],
    ['dc.effect', 'expectedEffect'],
  ] as const;
  const options = d.options.filter((o) => o.label.trim() && (o.description || fields.some(([, k]) => o[k].trim())));
  const hasBasics = !!(d.question || d.context);
  if (!hasBasics && options.length === 0) {
    return (
      <BgSection title={t('bg.title')} action={onEditOptions && <EditButton onClick={onEditOptions} />}>
        <p className="text-[15px] text-ink-2">{t('bg.empty')}</p>
      </BgSection>
    );
  }
  return (
    <BgSection title={t('bg.title')} note={t('bg.decisionNote')} action={onEditBasics && <EditButton onClick={onEditBasics} />}>
      {hasBasics && (
        <Card>
          {d.question && <Field label={t('dc.question')}>{d.question}</Field>}
          {d.context && <Field label={t('dc.context')}>{d.context}</Field>}
        </Card>
      )}
      {options.length > 0 && (
        <div className="grid gap-3.5 md:grid-cols-2">
          {options.map((o) => {
            const chosen = o.id === d.chosenOptionId;
            return (
              <Card key={o.id} className={cx(chosen && 'ring-2 ring-accent')}>
                <div className="mb-3 flex items-center gap-2">
                  <h3 className="text-[17px] font-bold">{t('bg.ifOption', { o: o.label, j: objectParticle(o.label) })}</h3>
                  {chosen && <span className="rounded-full bg-accent-wash px-2 py-0.5 text-[12px] font-semibold text-accent-ink">{t('bg.chosen')}</span>}
                  {onEditOptions && d.status === 'draft' && <button type="button" onClick={onEditOptions} aria-label={`${t('bg.edit')}: ${o.label}`} className="ml-auto text-ink-3 hover:text-accent-ink"><Pencil size={15} /></button>}
                </div>
                {o.description && <p className="mb-2 text-[15px] leading-relaxed text-ink-2">{o.description}</p>}
                <dl className="grid grid-cols-[4.5em_minmax(0,1fr)] gap-x-4 gap-y-2 text-[15px] leading-relaxed">
                  {fields.filter(([, k]) => o[k].trim()).map(([label, k]) => (
                    <div key={k} className="contents">
                      <dt className="font-semibold text-ink-2">{t(label)}</dt>
                      <dd className="break-words whitespace-pre-wrap">{o[k]}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
            );
          })}
        </div>
      )}
    </BgSection>
  );
}

export function RetroBackground({ r, onEdit }: { r: Retrospective; onEdit?: () => void }) {
  const t = useT();
  const rows = [
    ['rt.context', r.context],
    ['rt.reasoning', r.reasoning],
    ['rt.values', r.values],
    ['rt.expected', r.expectedOutcome],
  ] as const;
  const filled = rows.filter(([, v]) => v.trim());
  return (
    <BgSection title={t('bg.title')} note={filled.length ? t('bg.retroNote') : undefined} action={onEdit && <EditButton onClick={onEdit} />}>
      {filled.length ? <Card>{filled.map(([k, v]) => <Field key={k} label={t(k)}>{v}</Field>)}</Card> : <p className="text-[15px] text-ink-2">{t('bg.empty')}</p>}
    </BgSection>
  );
}

interface TimelineItem {
  at: string;
  label: string;
  detail?: string;
  future?: boolean;
}

function Timeline({ items }: { items: TimelineItem[] }) {
  return (
    <ol className="relative ml-1.5 border-l-2 border-line">
      {items.map((it, i) => (
        <li key={i} className="relative pb-4 pl-5 last:pb-0">
          <span className={cx('absolute top-1.5 -left-[7px] h-3 w-3 rounded-full border-2 border-surface', it.future ? 'bg-ink-3' : 'bg-accent')} aria-hidden />
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className={cx('text-[15px] font-semibold', it.future && 'text-ink-2')}>{it.label}</span>
            <span className="tnum text-[12px] text-ink-2">{fmtDate(it.at)}</span>
          </div>
          {it.detail && <p className="mt-0.5 text-[14px] leading-snug break-words text-ink-2">{it.detail}</p>}
        </li>
      ))}
    </ol>
  );
}

export function ForecastBackground({ f, all, today }: { f: Forecast; all: Forecast[]; today: string }) {
  const t = useT();
  const items: TimelineItem[] = f.revisions.map((r, i) =>
    i === 0 ? { at: r.at, label: `${t('bg.created')} · ${fmtPct(r.probability)}`, detail: r.reason || undefined } : { at: r.at, label: t('bg.revised', { p: fmtPct(r.probability) }), detail: r.reason },
  );
  for (const c of f.clarifications) items.push({ at: c.at, label: t('fc.clarify'), detail: c.text });
  if (f.resolution) items.push({ at: f.resolution.resolvedAt, label: t('bg.resolved', { o: t(`fc.outcomeShort.${f.resolution.outcome}`) }), detail: f.resolution.note || undefined });
  else if (f.cancelled) items.push({ at: f.cancelled.at, label: t('bg.cancelled'), detail: f.cancelled.reason });
  items.sort((a, b) => a.at.localeCompare(b.at));
  if (!f.resolution && !f.cancelled) items.push({ at: `${f.resolveBy}T23:59:59`, label: t('bg.deadline'), future: f.resolveBy >= today });

  const related = all
    .filter((x) => x.id !== f.id && x.domain === f.domain)
    .sort((a, b) => Number(forecastStatus(b, today) === 'open') - Number(forecastStatus(a, today) === 'open') || b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 3);

  return (
    <BgSection title={t('bg.title')} note={t('bg.forecastNote')}>
      <div className="grid gap-3.5 md:grid-cols-2">
        <Card>
          <h3 className="mb-3 text-[17px] font-bold">{t('bg.rules')}</h3>
          <Field label={t('fc.criteria')} locked>{f.resolutionCriteria}</Field>
          {f.resolutionSource && <Field label={t('fc.source')} locked>{f.resolutionSource}</Field>}
          <Field label={t('bg.deadline')} locked><span className="tnum">{f.resolveBy}</span></Field>
        </Card>
        <Card>
          <h3 className="mb-3 text-[17px] font-bold">{t('bg.timeline')}</h3>
          <Timeline items={items} />
        </Card>
      </div>
      {(f.rationale || f.counterArguments) && (
        <Card>
          {f.rationale && <Field label={t('fc.rationale')} locked>{f.rationale}</Field>}
          {f.counterArguments && <Field label={t('fc.counter')} locked>{f.counterArguments}</Field>}
        </Card>
      )}
      {related.length > 0 && (
        <div>
          <h3 className="mb-2 px-1 text-[13px] font-semibold text-ink-2">{t('bg.related')}</h3>
          <ul className="overflow-hidden rounded-2xl bg-surface shadow-card">
            {related.map((x) => (
              <li key={x.id} className="border-t border-line first:border-t-0">
                <Link to={`/forecasts/${x.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-fill">
                  <DomainIcon domain={x.domain} size={20} />
                  <span className="min-w-0 flex-1 truncate text-[15px]">{x.statement}</span>
                  <span className="tnum text-[15px] font-semibold">{x.resolution ? t(`fc.outcomeShort.${x.resolution.outcome}`) : fmtPct(currentProbability(x))}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </BgSection>
  );
}
