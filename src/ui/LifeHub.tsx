/**
 * Life Hub screens: the Settings section and the proposals sheet. This module loads with Settings or when the sheet is
 * first opened; the top-bar badge (Layout) reads only lifehub/bus.ts.
 */
import { useEffect, useState } from 'react';
import { ArrowRight, Link2, RefreshCw, Unlink } from 'lucide-react';
import { currentProbability } from '../domain/forecast';
import { fmtDateTime, fmtPct } from '../i18n/format';
import { domainLabel, errorMessage, useT } from '../i18n/i18n';
import type { MessageKey } from '../i18n/messages';
import { useStore } from '../store/store';
import { loadHub, setHubView, useHub, type HubItem } from '../lifehub/bus';
import { connectAvailable } from '../lifehub/remote';
import { MAX_SYNC_BYTES } from '../lifehub/sync';
import { InsetList, ListRow, RowIcon } from './List';
import { Sheet } from './Sheet';
import { toast } from './Toast';
import { Badge, Button, cx, ErrorText, Notice, Segmented } from './ui';

const kb = (n: number) => `${Math.round(n / 1024)} KB`;

export function LifeHubSettings() {
  const t = useT();
  const ws = useStore((s) => s.workspace);
  const v = useHub((x) => x);
  useEffect(() => {
    void loadHub().then((h) => h.boot());
  }, []);
  const canConnect = typeof location !== 'undefined' && connectAvailable(location);
  const hub = () => loadHub();

  if (!v.connected)
    return (
      <InsetList title="Life Hub" footer={<>{t('lh.intro')} {!canConnect && <span className="block">{t('lh.connectOnlyDeployed')}</span>}</>}>
        <ListRow
          icon={<RowIcon color="#5856d6"><Link2 size={16} /></RowIcon>}
          label={t('lh.connect')}
          chevron={false}
          disabled={!canConnect || ws !== 'real'}
          onClick={() => void hub().then((h) => h.connect())}
        />
        {v.error && <li className="px-4 py-2"><ErrorText>{v.error.message}</ErrorText></li>}
      </InsetList>
    );

  const sync = v.sync;
  const usage = sync?.bytes ? sync.bytes / MAX_SYNC_BYTES : 0;
  const status = v.busy ? t('lh.statusBusy') : v.lastRunAt ? t('lh.statusAt', { time: fmtDateTime(new Date(v.lastRunAt).toISOString()) }) : t('lh.statusNever');
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <InsetList title="Life Hub" footer={t('lh.privacy')}>
        {ws !== 'real' && <li className="px-4 py-3"><Notice tone="warn">{t('lh.demoOff')}</Notice></li>}
        <ListRow
          icon={<RowIcon color="#5856d6"><RefreshCw size={16} className={cx(v.busy && 'animate-spin')} /></RowIcon>}
          label={t('lh.syncNow')}
          detail={status}
          chevron={false}
          disabled={v.busy || ws !== 'real'}
          onClick={() => void hub().then((h) => h.syncNow())}
        />
        <ListRow
          label={t('lh.proposals')}
          value={t('lh.proposalsN', { n: v.items.length })}
          chevron
          onClick={() => setHubView({ sheetOpen: true })}
        />
        <li className="relative flex flex-wrap items-center justify-between gap-3 px-4 py-3 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-line">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px]">{t('lh.autoApply')}</span>
            <span className="block text-[12px] leading-snug text-ink-2">{t('lh.autoApplyHelp')}</span>
          </span>
          <Segmented
            label={t('lh.autoApply')}
            value={v.autoApply ? 'on' : 'off'}
            onChange={(x) => void hub().then((h) => h.setAutoApply(x === 'on'))}
            options={[{ value: 'on', label: t('lh.on') }, { value: 'off', label: t('lh.off') }]}
          />
        </li>
        {sync && sync.bytes > 0 && <ListRow label={t('lh.usage')} value={`${kb(sync.bytes)} / ${kb(MAX_SYNC_BYTES)} (${Math.round(usage * 100)}%)`} />}
        <ListRow
          icon={<RowIcon color="#ff3b30"><Unlink size={16} /></RowIcon>}
          label={t('lh.disconnect')}
          destructive
          chevron={false}
          onClick={() => { if (confirm(t('lh.disconnectConfirm'))) void hub().then((h) => h.disconnectHub()); }}
        />
      </InsetList>
      {usage >= 0.8 && !sync?.halt && <Notice tone="warn">{t('lh.usageWarn')}</Notice>}
      {sync?.halt && (
        <Notice tone="warn">
          <span className="block">{t(sync.halt === 'too_large' ? 'lh.haltTooLarge' : 'lh.haltInvalid')}</span>
          <Button size="sm" className="mt-2" onClick={() => void hub().then((h) => h.resumeSync())}>{t('lh.retry')}</Button>
        </Notice>
      )}
      {v.needsReconnect && (
        <Notice tone="accent">
          <span className="block">{t('lh.reconnectHelp')}</span>
          {canConnect && <Button size="sm" className="mt-2" onClick={() => void hub().then((h) => h.connect())}>{t('lh.reconnect')}</Button>}
        </Notice>
      )}
      {!!sync?.rejected.length && (
        <Notice>
          <span className="block font-medium">{t('lh.conflicts', { n: sync.rejected.length })}</span>
          <ul className="mt-1 text-[13px]">
            {sync.rejected.slice(0, 20).map((i) => <li key={`${i.entityType}-${i.id}`} className="truncate">{i.label}</li>)}
          </ul>
        </Notice>
      )}
      {v.unreadable > 0 && <p className="px-4 text-[12px] text-ink-2">{t('lh.unreadable', { n: v.unreadable })}</p>}
      {v.error && <ErrorText>{v.error.message}</ErrorText>}
    </section>
  );
}

function ProposalCard({ item }: { item: HubItem }) {
  const t = useT();
  const { proposal: p, plan } = item;
  const [chosen, setChosen] = useState('');
  const [error, setError] = useState('');
  const hub = () => loadHub();
  const blocked = plan.kind === 'blocked' || (plan.kind === 'choose' && plan.candidates.length === 0);
  const canRecord = plan.kind === 'create' || plan.kind === 'revise' || (plan.kind === 'choose' && !!chosen);
  const record = () =>
    void hub().then((h) => {
      try {
        h.record(p.key, plan.kind === 'choose' ? chosen : undefined);
        toast(t('lh.recorded'));
      } catch (e) {
        setError(errorMessage(t, e));
      }
    });
  const reject = () => void hub().then((h) => { h.reject(p.key); toast(t('lh.rejectedToast'), { tone: 'info' }); });
  const target = plan.kind === 'revise' || (plan.kind === 'blocked' && plan.forecast) ? (plan.kind === 'revise' ? plan.forecast : plan.forecast!) : null;

  return (
    <li className="flex flex-col gap-3 rounded-xl bg-surface p-4 shadow-card" data-testid="lh-proposal">
      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <Badge tone="accent">{t(p.type === 'forecast' ? 'lh.newForecast' : 'lh.revision')}</Badge>
        <Badge tone={p.status === 'approved' ? 'good' : 'neutral'}>{t(p.status === 'approved' ? 'lh.approvedInCard' : 'lh.pending')}</Badge>
        <span className="tnum ml-auto text-ink-2">{fmtDateTime(p.createdAt)}</span>
      </div>
      {p.type === 'forecast' ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-start gap-3">
            <p className="min-w-0 flex-1 text-[16px] font-semibold">{p.statement}</p>
            <span className="tnum text-[24px] font-bold">{fmtPct(p.probability)}</span>
          </div>
          <p className="text-[13px] text-ink-2">{t('lh.resolveBy')} {p.resolveBy} · {domainLabel(t, p.domain)}</p>
          <p className="text-[14px]"><span className="text-ink-2">{t('lh.criteria')} </span>{p.resolutionCriteria}</p>
          {p.rationale && <p className="text-[14px] text-ink-2">{p.rationale}</p>}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <p className="text-[15px] font-semibold">{target ? target.statement : p.forecast}</p>
          <div className="tnum flex items-center gap-2 text-[22px] font-bold">
            {target && <><span className="text-ink-2">{fmtPct(currentProbability(target))}</span><ArrowRight size={18} aria-hidden /></>}
            <span>{fmtPct(p.probability)}</span>
          </div>
          <p className="text-[14px]"><span className="text-ink-2">{t('lh.reason')} </span>{p.reason}</p>
        </div>
      )}
      {p.note && <p className="text-[13px] text-ink-2">{p.note}</p>}
      {plan.kind === 'choose' && (
        plan.candidates.length ? (
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-[13px] font-medium">{t('lh.choose')}</legend>
            {plan.candidates.slice(0, 30).map((f) => (
              <label key={f.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[14px] hover:bg-fill">
                <input type="radio" name={`lh-${p.key}`} value={f.id} checked={chosen === f.id} onChange={() => setChosen(f.id)} />
                <span className="min-w-0 flex-1 truncate">{f.statement}</span>
                <span className="tnum text-ink-2">{fmtPct(currentProbability(f))}</span>
              </label>
            ))}
          </fieldset>
        ) : <Notice tone="warn">{t('lh.noOpen')}</Notice>
      )}
      {plan.kind === 'blocked' && <Notice tone="warn">{t(`lh.blocked.${plan.reason}` as MessageKey)}</Notice>}
      {(plan.kind === 'create' || plan.kind === 'revise') && <p className="text-[12px] text-ink-2">{t('lh.statedAt', { time: fmtDateTime(plan.at) })}</p>}
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        {!blocked && <Button variant="filled" disabled={!canRecord} onClick={record}>{t('lh.record')}</Button>}
        <Button onClick={reject}>{t('lh.reject')}</Button>
      </div>
    </li>
  );
}

export function LifeHubSheet() {
  const t = useT();
  const open = useHub((v) => v.sheetOpen);
  const items = useHub((v) => v.items);
  return (
    <Sheet open={open} onClose={() => setHubView({ sheetOpen: false })} title={t('lh.sheetTitle')} wide>
      {items.length === 0 ? (
        <p className="px-4 text-[15px] text-ink-2">{t('lh.none')}</p>
      ) : (
        <ul className="flex flex-col gap-3">{items.map((item) => <ProposalCard key={item.proposal.key} item={item} />)}</ul>
      )}
    </Sheet>
  );
}
