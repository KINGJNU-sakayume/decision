import { Link } from 'react-router';
import { isReviewDue } from '../domain/decision';
import { currentProbability, forecastStatus } from '../domain/forecast';
import { brierScore, forecastCounts, scoredForecasts } from '../domain/scoring';
import { daysBetween, localDate } from '../domain/util';
import { fmtDateTime, fmtNum, fmtPct } from '../i18n/format';
import { useT } from '../i18n/i18n';
import { store, useStore } from '../store/store';
import { exportBackupJSON } from '../ui/exportActions';
import { useDB, useToday } from '../ui/hooks';
import { AuthorBadge, Badge, Button, Card, Notice, PageHeader, Stat } from '../ui/ui';

export function Overview() {
  const t = useT();
  const db = useDB();
  const today = useToday();
  const ws = useStore((s) => s.workspace);
  const lastExport = useStore((s) => s.settings.lastExportAt);
  const counts = forecastCounts(db.forecasts, today);
  const scored = scoredForecasts(db.forecasts);
  const brier = brierScore(scored);
  const dueForecasts = db.forecasts.filter((f) => forecastStatus(f, today) === 'overdue');
  const dueDecisions = db.decisions.filter((d) => isReviewDue(d, today));
  const empty = db.forecasts.length + db.decisions.length + db.retrospectives.length === 0;
  const recordCount = db.forecasts.length + db.decisions.length + db.retrospectives.length;
  const backupAge = lastExport ? daysBetween(localDate(lastExport), today) : null;
  const events = [...db.events].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12);
  const upcoming = db.forecasts.filter((f) => forecastStatus(f, today) === 'open').sort((a, b) => a.resolveBy.localeCompare(b.resolveBy)).slice(0, 5);

  if (empty) {
    return (
      <>
        <PageHeader title={t('ov.welcome')} />
        <Card>
          <p className="max-w-2xl text-sm leading-relaxed text-ink-2">{t('ov.welcomeBody')}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/forecasts/new"><Button variant="primary">{t('ov.firstForecast')}</Button></Link>
            <Link to="/decisions/new"><Button>{t('ov.firstDecision')}</Button></Link>
            <Link to="/retro/new"><Button>{t('ov.firstRetro')}</Button></Link>
            {ws === 'real' && <Button variant="ghost" onClick={() => void store.switchWorkspace('demo')}>{t('demo.try')} →</Button>}
          </div>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t('ov.title')} subtitle={<span className="tnum">{today}</span>} />
      <div className="flex flex-col gap-4">
        {ws === 'real' && recordCount > 0 && (backupAge === null || backupAge > 14) && (
          <Notice tone="warn">
            <span className="mr-2">{backupAge === null ? t('ov.backupNever') : t('ov.backupOld', { n: backupAge })}</span>
            <button className="font-semibold underline" onClick={exportBackupJSON}>{t('ov.backupNow')}</button>
          </Notice>
        )}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Link className="block" to="/forecasts"><Stat label={t('ov.openForecasts')} value={<span className="tnum">{counts.open}</span>} /></Link>
          <Link className="block" to="/forecasts"><Stat label={t('ov.awaiting')} value={<span className="tnum">{counts.overdue}</span>} /></Link>
          <Link className="block" to="/decisions"><Stat label={t('ov.reviewsDue')} value={<span className="tnum">{dueDecisions.length}</span>} /></Link>
          <Link className="block" to="/performance"><Stat label={t('ov.brier')} value={<span className="tnum">{fmtNum(brier)}</span>} sub={t('ov.scoredN', { n: scored.length })} /></Link>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={t('ov.todo')}>
            {dueForecasts.length + dueDecisions.length === 0 ? (
              <p className="text-sm text-ink-2">{t('ov.todoEmpty')}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {dueForecasts.map((f) => (
                  <li key={f.id}>
                    <Link to={`/forecasts/${f.id}`} className="flex items-start gap-2 rounded-md p-2 hover:bg-surface-2">
                      <Badge tone="warn">{t('fc.status.overdue')}</Badge>
                      <span className="flex-1 text-sm"><span className="font-medium">{f.statement}</span><span className="block text-xs text-ink-2">{t('ov.resolveNow')} · {f.resolveBy}</span></span>
                    </Link>
                  </li>
                ))}
                {dueDecisions.map((d) => (
                  <li key={d.id}>
                    <Link to={`/decisions/${d.id}`} className="flex items-start gap-2 rounded-md p-2 hover:bg-surface-2">
                      <Badge tone="warn">⏰ {d.nextReviewAt}</Badge>
                      <span className="flex-1 text-sm"><span className="font-medium">{d.title}</span><span className="block text-xs text-ink-2">{t('ov.reviewNow')}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {upcoming.length > 0 && (
              <div className="mt-4 border-t border-line pt-3">
                <div className="mb-2 text-xs font-semibold text-ink-2">{t('ov.openForecasts')}</div>
                <ul className="flex flex-col gap-1.5 text-sm">
                  {upcoming.map((f) => (
                    <li key={f.id} className="flex items-center gap-3">
                      <span className="tnum w-12 text-right font-semibold">{fmtPct(currentProbability(f))}</span>
                      <Link to={`/forecasts/${f.id}`} className="min-w-0 flex-1 truncate hover:underline">{f.statement}</Link>
                      <span className="tnum text-xs text-ink-2">{f.resolveBy}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
          <Card title={t('ov.activity')}>
            <ol className="relative flex flex-col gap-3 border-l border-line pl-4">
              {events.map((e) => (
                <li key={e.id} className="relative text-sm">
                  <span aria-hidden className={`absolute top-1.5 -left-[21px] h-2 w-2 rounded-full ${e.author.kind === 'llm' ? 'bg-llm' : 'bg-line-strong'}`} />
                  <div className="tnum flex flex-wrap items-center gap-2 text-xs text-ink-2">
                    {fmtDateTime(e.at)} · <code>{e.type}</code>
                    {e.author.kind === 'llm' && <AuthorBadge author={e.author} />}
                  </div>
                  <div className="truncate">{e.summary}</div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
