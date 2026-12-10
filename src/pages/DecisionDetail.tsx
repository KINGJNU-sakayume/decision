import { useNavigate, useParams } from 'react-router';
import { CalendarCheck, CircleStop, Ellipsis, FileText, Gauge as GaugeIcon, ListChecks, Lock, NotebookPen, Pencil, Ruler, Sparkles, Trash2, TriangleAlert, Users } from 'lucide-react';
import * as A from '../domain/actions';
import { isReviewDue, predictionRows } from '../domain/decision';
import type { Decision } from '../domain/schema';
import { daysBetween, localDate } from '../domain/util';
import { fmtPct, fmtValue } from '../i18n/format';
import { useT } from '../i18n/i18n';
import { store, useStore } from '../store/store';
import { MiniLine } from '../ui/charts/MiniLine';
import { BasicsSheet, CheckInSheet, CloseSheet, CriteriaSheet, DecideSheet, Matrix, OptionsSheet, PredictionsSheet, ScoreBars } from '../ui/decisionSheets';
import { useAction, useDB, useSheets, useTitle, useToday } from '../ui/hooks';
import { InsetList, ListRow, RowIcon } from '../ui/List';
import { Menu } from '../ui/Menu';
import { LlmReviewSheet, ReviewsSheet } from '../ui/Reviews';
import { Sheet } from '../ui/Sheet';
import { Badge, Button, cx, EmptyState, ErrorText, KV, LinkButton, Notice, PageHeader, SampleBadge } from '../ui/ui';
import { DecisionStatus } from './common';

type SheetKey = 'basics' | 'options' | 'criteria' | 'predictions' | 'decide' | 'checkin' | 'close' | 'matrix' | 'checkins' | 'reviews' | 'llm';

function ExpectationRows({ d }: { d: Decision }) {
  const t = useT();
  const rows = predictionRows(d);
  if (!rows.length) return <p className="text-[15px] text-ink-2">{t('dc.noPredictions')}</p>;
  return (
    <ul className="flex flex-col">
      {rows.map((r) => {
        const has = r.actual !== null;
        const up = (r.diff ?? 0) > 0;
        return (
          <li key={r.prediction.id} className="flex items-center gap-3 border-b border-line py-3 last:border-0">
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-medium">{r.prediction.metric}</div>
              <div className="tnum text-[13px] text-ink-2">{t('dc.expected')} {fmtValue(r.prediction.expected, r.prediction.unit)}{r.actualDate && ` · ${r.actualDate}`}</div>
            </div>
            <div className="text-right">
              <div className={cx('tnum text-[17px] font-semibold', !has && 'text-ink-3')}>{has ? fmtValue(r.actual, r.prediction.kind === 'text' ? '' : r.prediction.unit) : t('dc.noActual')}</div>
              {r.diff !== null && r.diff !== 0 && (
                <div className={cx('tnum text-[12px] font-semibold', up ? 'text-warn-ink' : 'text-accent-ink')}>
                  {up ? '▲' : '▼'} {Math.abs(r.diff).toLocaleString()}{r.absPctError !== null && ` (${fmtPct(r.absPctError)})`}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function CheckInsSheet({ d, open, onClose }: { d: Decision; open: boolean; onClose: () => void }) {
  const t = useT();
  const sats = d.checkIns.filter((c) => c.satisfaction !== null).map((c) => ({ at: `${c.date}T12:00:00Z`, v: c.satisfaction! }));
  return (
    <Sheet open={open} onClose={onClose} title={t('dc.checkins')}>
      {sats.length > 1 && <div className="rounded-xl bg-surface p-4"><div className="mb-1 text-[13px] text-ink-2">{t('dc.satisfaction')}</div><MiniLine points={sats} /></div>}
      {d.checkIns.length === 0 && <p className="px-4 text-[15px] text-ink-2">{t('common.none')}</p>}
      {[...d.checkIns].reverse().map((c) => (
        <div key={c.id} className="rounded-xl bg-surface p-4 text-[15px]">
          <div className="tnum mb-1 flex items-center gap-2 text-[13px] text-ink-2">{c.date}{c.satisfaction !== null && <Badge>{t('dc.satisfactionShort')} {c.satisfaction}</Badge>}</div>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {Object.entries(c.actuals).map(([pid, v]) => {
              const p = d.predictions.find((x) => x.id === pid);
              return <span key={pid}><span className="text-ink-2">{p?.metric}:</span> <span className="tnum font-medium">{fmtValue(v, p?.kind === 'text' ? '' : p?.unit)}</span></span>;
            })}
          </div>
          {c.note && <p className="mt-1 whitespace-pre-wrap text-ink-2">{c.note}</p>}
        </div>
      ))}
    </Sheet>
  );
}

function MatrixSheet({ d, open, onClose }: { d: Decision; open: boolean; onClose: () => void }) {
  const t = useT();
  const chosen = d.options.find((o) => o.id === d.chosenOptionId);
  return (
    <Sheet open={open} onClose={onClose} title={t('dc.matrix')} wide>
      <div className="rounded-xl bg-surface p-4"><Matrix options={d.options} criteria={d.criteria} chosenId={d.chosenOptionId} /></div>
      <div className="rounded-xl bg-surface px-4">
        <dl>
          <KV k={t('dc.chosen')}><strong>{chosen?.label}</strong></KV>
          <KV k={t('dc.reason')}>{d.decisionReason}</KV>
          {d.options.map((o) => (o.pros || o.cons || o.cost || o.risk || o.expectedEffect) ? (
            <KV key={o.id} k={o.label}>
              {([['dc.pros', o.pros], ['dc.cons', o.cons], ['dc.cost', o.cost], ['dc.risk', o.risk], ['dc.effect', o.expectedEffect]] as const).filter(([, v]) => v).map(([k, v]) => (
                <div key={k}><span className="text-ink-2">{t(k)}:</span> {v}</div>
              ))}
            </KV>
          ) : null)}
        </dl>
      </div>
      {d.status !== 'draft' && <p className="flex items-center gap-1 px-4 text-[12px] text-ink-2"><Lock size={12} /> {t('dc.lockedHelp')}</p>}
    </Sheet>
  );
}

export function DecisionDetail() {
  const { id = '' } = useParams();
  const t = useT();
  const nav = useNavigate();
  const db = useDB();
  const today = useToday();
  const issues = useStore((s) => s.integrity.get(id));
  const d = db.decisions.find((x) => x.id === id);
  const sheets = useSheets<SheetKey>();
  const [run, error] = useAction();
  useTitle(d?.title ?? '');
  if (!d) return <EmptyState action={<LinkButton to="/decisions">{t('common.back')}</LinkButton>}>{t('common.notFound')}</EmptyState>;

  const draft = d.status === 'draft';
  const due = isReviewDue(d, today);
  const chosen = d.options.find((o) => o.id === d.chosenOptionId);
  const reviews = db.reviews.filter((r) => r.targetId === d.id);
  const named = d.options.filter((o) => o.label.trim());

  return (
    <>
      <PageHeader
        size="detail"
        back={{ to: '/decisions', label: t('dc.title') }}
        title={d.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <DecisionStatus d={d} />
            <SampleBadge show={d.isSample} />
            {d.question && <span>{d.question}</span>}
          </span>
        }
        actions={
          <Menu
            label={t('common.actions')}
            trigger={<Ellipsis size={20} />}
            items={[
              { label: t('dc.editBasics'), icon: <Pencil size={18} />, onSelect: () => sheets.show('basics') },
              { label: t('llm.title'), icon: <Sparkles size={18} />, onSelect: () => sheets.show('llm') },
              { label: t('dc.close'), icon: <CircleStop size={18} />, onSelect: () => sheets.show('close'), hidden: d.status !== 'decided' },
              {
                label: t('dc.deleteDraft'),
                icon: <Trash2 size={18} />,
                destructive: true,
                hidden: !draft,
                onSelect: () => {
                  if (confirm(t('dc.confirmDelete')) && run(() => store.apply((x, ctx) => A.deleteEntity(x, 'decisions', d.id, ctx)))) nav('/decisions');
                },
              },
            ]}
          />
        }
      />
      {issues && <div className="mb-4"><Notice tone="warn" icon={<TriangleAlert size={14} />}>{t('common.integrityWarning')}: {t('common.integrityHelp')}</Notice></div>}
      <ErrorText>{error}</ErrorText>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          {draft ? (
            <section className="rounded-2xl bg-surface p-5 shadow-card">
              <div className="mb-4 flex items-baseline justify-between gap-2">
                <h2 className="text-[17px] font-semibold">{t('dc.scoreboard')}</h2>
                <span className="text-[13px] text-ink-2">{t('dc.weightedHint')}</span>
              </div>
              <ScoreBars d={d} />
              <Button variant="filled" size="lg" className="mt-5 w-full" disabled={named.length === 0} onClick={() => sheets.show('decide')}>
                <Lock size={18} /> {t('dc.decide')}
              </Button>
              <p className="mt-2 text-center text-[12px] text-ink-2">{t('dc.decideHint')}</p>
            </section>
          ) : (
            <section className="rounded-2xl bg-surface p-5 shadow-card">
              <div className="text-[13px] text-ink-2">{t('dc.chosen')}</div>
              <div className="mt-0.5 text-[24px] font-bold tracking-tight">✓ {chosen?.label}</div>
              <div className="tnum mt-1 flex flex-wrap gap-x-3 text-[13px] text-ink-2">
                <span>{t('dc.dayN', { n: Math.max(0, daysBetween(localDate(d.decidedAt!), today)) })}</span>
                {d.nextReviewAt && <span className={cx(due && 'font-semibold text-warn-ink')}>{t('dc.nextReview')} {d.nextReviewAt}</span>}
                {d.status === 'closed' && <span>{t('dc.status.closed')}</span>}
              </div>
              <div className="mt-4 border-t border-line pt-2">
                <div className="pt-2 text-[13px] font-semibold text-ink-2 uppercase">{t('dc.compare')}</div>
                <ExpectationRows d={d} />
              </div>
              {d.status === 'decided' && (
                <Button variant={due ? 'filled' : 'tinted'} size="lg" className="mt-4 w-full" onClick={() => sheets.show('checkin')}>
                  <CalendarCheck size={18} /> {t('dc.checkin')}
                </Button>
              )}
              {d.status === 'closed' && d.closingNote && <p className="mt-4 rounded-[10px] bg-fill p-3 text-[15px] whitespace-pre-wrap">{d.closingNote}</p>}
            </section>
          )}
          {d.context && <p className="px-1 text-[15px] leading-relaxed whitespace-pre-wrap text-ink-2">{d.context}</p>}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          {draft ? (
            <InsetList footer={t('dc.draftFooter')}>
              <ListRow onClick={() => sheets.show('options')} chevron icon={<RowIcon color="#34c759"><Users size={16} /></RowIcon>} label={t('dc.editOptions')} value={String(named.length)} />
              <ListRow onClick={() => sheets.show('criteria')} chevron icon={<RowIcon color="#ff9500"><Ruler size={16} /></RowIcon>} label={t('dc.editCriteria')} value={String(d.criteria.length)} />
              <ListRow onClick={() => sheets.show('predictions')} chevron icon={<RowIcon color="#007aff"><GaugeIcon size={16} /></RowIcon>} label={t('dc.predictions')} value={String(d.predictions.length)} />
            </InsetList>
          ) : (
            <InsetList>
              <ListRow onClick={() => sheets.show('matrix')} chevron icon={<RowIcon color="#8e8e93"><Lock size={16} /></RowIcon>} label={t('dc.matrix')} />
              <ListRow onClick={() => sheets.show('checkins')} chevron icon={<RowIcon color="#34c759"><ListChecks size={16} /></RowIcon>} label={t('dc.checkins')} value={String(d.checkIns.length)} />
            </InsetList>
          )}
          <InsetList>
            <ListRow onClick={() => sheets.show('basics')} chevron icon={<RowIcon color="#5856d6"><FileText size={16} /></RowIcon>} label={t('dc.editBasics')} />
            <ListRow
              onClick={() => sheets.show('reviews')}
              chevron
              icon={<RowIcon color="#af52de"><NotebookPen size={16} /></RowIcon>}
              label={t('rv.title')}
              accessory={reviews.some((r) => r.author.kind === 'llm') ? <Badge tone="llm"><Sparkles size={10} /> LLM</Badge> : undefined}
              value={String(reviews.length)}
            />
          </InsetList>
        </div>
      </div>

      <BasicsSheet d={d} open={sheets.is('basics')} onClose={sheets.close} />
      <OptionsSheet d={d} open={sheets.is('options')} onClose={sheets.close} />
      <CriteriaSheet d={d} open={sheets.is('criteria')} onClose={sheets.close} />
      <PredictionsSheet d={d} open={sheets.is('predictions')} onClose={sheets.close} />
      <DecideSheet d={d} open={sheets.is('decide')} onClose={sheets.close} />
      <CheckInSheet d={d} open={sheets.is('checkin')} onClose={sheets.close} />
      <CloseSheet d={d} open={sheets.is('close')} onClose={sheets.close} />
      <MatrixSheet d={d} open={sheets.is('matrix')} onClose={sheets.close} />
      <CheckInsSheet d={d} open={sheets.is('checkins')} onClose={sheets.close} />
      <ReviewsSheet open={sheets.is('reviews')} onClose={sheets.close} targetType="decision" targetId={d.id} />
      <LlmReviewSheet open={sheets.is('llm')} onClose={sheets.close} targetType="decision" targetId={d.id} />
    </>
  );
}
