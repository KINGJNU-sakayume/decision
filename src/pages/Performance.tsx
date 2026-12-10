import { useMemo, useState } from 'react';
import { brierScore, byDomain, byHorizon, calibrationBins, decisionAccuracy, forecastCounts, hitRate, MIN_SAMPLE, overconfidence, scoredForecasts, type GroupStat, type ProbabilityMode } from '../domain/scoring';
import { fmtNum, fmtPct } from '../i18n/format';
import { domainLabel, useT } from '../i18n/i18n';
import type { MessageKey } from '../i18n/messages';
import { useStore } from '../store/store';
import { CalibrationChart } from '../ui/charts/CalibrationChart';
import { useDB, useToday } from '../ui/hooks';
import { Card, EmptyState, Notice, PageHeader, Segmented, Stat } from '../ui/ui';

function GroupTable({ rows, label }: { rows: { key: string; label: string; s: GroupStat }[]; label: string }) {
  const t = useT();
  const maxBrier = 0.5;
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-ink-2">
        <tr>
          <th className="py-1 pr-3 font-medium">{label}</th>
          <th className="py-1 pr-3 text-right font-medium">{t('pf.n')}</th>
          <th className="py-1 pr-3 font-medium">Brier</th>
          <th className="py-1 text-right font-medium">{t('pf.hitRate')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ key, label: l, s }) => (
          <tr key={key} className="border-t border-line">
            <td className="py-2 pr-3">{l}</td>
            <td className="tnum py-2 pr-3 text-right">{s.n}</td>
            <td className="py-2 pr-3">
              {s.brier !== null ? (
                <div className="flex items-center gap-2">
                  <div className="h-2 w-24 rounded-r bg-surface-2 sm:w-32" aria-hidden>
                    <div className="h-2 rounded-r bg-accent" style={{ width: `${Math.min(100, (s.brier / maxBrier) * 100)}%` }} />
                  </div>
                  <span className="tnum">{s.brier.toFixed(3)}</span>
                </div>
              ) : <span className="text-ink-2">–</span>}
            </td>
            <td className="tnum py-2 text-right">{fmtPct(s.hitRate)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Performance() {
  const t = useT();
  const db = useDB();
  const today = useToday();
  const integrity = useStore((s) => s.integrity);
  const [mode, setMode] = useState<ProbabilityMode>('final');
  const [showTable, setShowTable] = useState(false);
  const items = useMemo(() => scoredForecasts(db.forecasts, { mode }), [db.forecasts, mode]);
  const counts = forecastCounts(db.forecasts, today);
  const brier = brierScore(items);
  const hr = hitRate(items);
  const oc = overconfidence(items);
  const bins = calibrationBins(items);
  const acc = decisionAccuracy(db.decisions);

  return (
    <>
      <PageHeader
        title={t('pf.title')}
        actions={<Segmented label={t('pf.mode')} value={mode} onChange={setMode} options={[{ value: 'final', label: t('pf.mode.final') }, { value: 'initial', label: t('pf.mode.initial') }]} />}
      />
      <div className="flex flex-col gap-4">
        {integrity.size > 0 && <Notice tone="warn">⚠ {t('pf.integrity', { n: integrity.size })}</Notice>}
        {items.length > 0 && items.length < MIN_SAMPLE && <Notice tone="warn">{t('pf.smallSample', { n: items.length, min: MIN_SAMPLE })}</Notice>}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label={t('pf.brier')} value={<span className="tnum">{fmtNum(brier)}</span>} sub={t('pf.brierHelp')} />
          <Stat label={t('pf.hitRate')} value={<span className="tnum">{fmtPct(hr.rate)}</span>} sub={`${t('pf.hitRateHelp')} (n=${hr.n})`} />
          <Stat
            label={t('pf.overconf')}
            value={<span className="tnum">{oc === null ? '–' : `${oc > 0 ? '+' : ''}${(oc * 100).toFixed(1)}%p`}</span>}
            sub={oc === null ? t('pf.overconfHelp') : `${Math.abs(oc) < 0.05 ? t('pf.calibrated') : oc > 0 ? t('pf.overconfident') : t('pf.underconfident')} · ${t('pf.overconfHelp')}`}
          />
          <Stat label={t('pf.scored')} value={<span className="tnum">{counts.scored}</span>} sub={`${t('pf.excluded')}: ${t('pf.excludedDetail', { a: counts.annulled, b: counts.ambiguous, c: counts.cancelled })}`} />
        </div>

        {items.length === 0 ? (
          <EmptyState>{t('pf.noData')}</EmptyState>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={t('pf.calibration')} actions={<button className="text-xs text-accent-ink underline" onClick={() => setShowTable(!showTable)}>{t('pf.table')}</button>}>
              <p className="mb-3 text-xs text-ink-2">{t('pf.calibrationHelp')}</p>
              <CalibrationChart bins={bins} xLabel={t('pf.predicted')} yLabel={t('pf.observed')} />
              {showTable && (
                <table className="mt-3 w-full text-sm">
                  <thead className="text-left text-xs text-ink-2"><tr><th className="py-1 font-medium">{t('pf.bin')}</th><th className="py-1 text-right font-medium">{t('pf.n')}</th><th className="py-1 text-right font-medium">{t('pf.predicted')}</th><th className="py-1 text-right font-medium">{t('pf.observed')}</th></tr></thead>
                  <tbody>
                    {bins.map((b) => (
                      <tr key={b.lo} className="tnum border-t border-line">
                        <td className="py-1">{fmtPct(b.lo)}–{fmtPct(b.hi)}</td>
                        <td className="py-1 text-right">{b.n}</td>
                        <td className="py-1 text-right">{fmtPct(b.meanP, 1)}</td>
                        <td className="py-1 text-right">{fmtPct(b.observed, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
            <div className="flex flex-col gap-4">
              <Card title={t('pf.byDomain')}>
                <GroupTable label={t('fc.domain')} rows={byDomain(items).map((s) => ({ key: s.key, label: domainLabel(t, s.key), s }))} />
              </Card>
              <Card title={t('pf.byHorizon')}>
                <GroupTable label={t('fc.resolveBy')} rows={byHorizon(items).map((s) => ({ key: s.key, label: t(`pf.horizon.${s.key}` as MessageKey), s }))} />
              </Card>
            </div>
          </div>
        )}

        <Card title={t('pf.decisionAcc')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Stat label={t('pf.mape')} value={<span className="tnum">{fmtPct(acc.meanAbsPctError, 1)}</span>} sub={`n=${acc.numberN}`} />
            <Stat label={t('pf.scaleDiff')} value={<span className="tnum">{acc.meanScaleDiff === null ? '–' : `${acc.meanScaleDiff > 0 ? '+' : ''}${acc.meanScaleDiff.toFixed(2)}`}</span>} sub={`n=${acc.scaleN}`} />
          </div>
        </Card>
        <p className="text-xs text-ink-2">{t('pf.compareLater')}</p>
      </div>
    </>
  );
}
