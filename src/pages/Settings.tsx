import { useEffect, useState } from 'react';
import { Calendar, Check, Copy, Database, FileCode, FileJson, FileSpreadsheet, FileText, FileUp, Sparkles } from 'lucide-react';
import { buildDatabasePackage } from '../domain/llmPackage';
import { parseDB, planImport, type MergeItem, type MergePlan } from '../domain/importMerge';
import type { AuditEvent } from '../domain/schema';
import { defaultCtx } from '../domain/util';
import { fmtDateTime } from '../i18n/format';
import { useT, type TFn } from '../i18n/i18n';
import { messages, type MessageKey } from '../i18n/messages';
import { store, useStore } from '../store/store';
import { exportBackupJSON, exportCalendar, exportCSV, exportMD, exportSchema } from '../ui/exportActions';
import { useDB, useTitle } from '../ui/hooks';
import { InsetList, ListRow, RowIcon } from '../ui/List';
import { Sheet } from '../ui/Sheet';
import { toast } from '../ui/Toast';
import { LifeHubSettings } from '../ui/LifeHub';
import { Badge, Button, buttonCls, copyText, cx, ErrorText, Field, Input, Notice, PageHeader, Segmented, TextArea } from '../ui/ui';

/** Human-readable audit event line (types are stable codes; summaries may hold raw values). */
export function eventLabel(t: TFn, e: AuditEvent) {
  const key = `ev.${e.type}` as MessageKey;
  return key in messages ? t(key) : e.type;
}

function ItemList({ title, items, tone }: { title: string; items: MergeItem[]; tone: 'good' | 'accent' | 'bad' }) {
  const t = useT();
  if (!items.length) return null;
  return (
    <div>
      <div className="mb-1 flex items-center gap-2 text-[14px] font-semibold"><Badge tone={tone}>{items.length}</Badge>{title}</div>
      <ul className="flex max-h-56 flex-col gap-1 overflow-auto text-[14px]">
        {items.map((i) => (
          <li key={`${i.entityType}-${i.id}`} className="flex flex-wrap gap-x-2">
            <code className="text-[12px] text-ink-2">{i.entityType}</code>
            <span className="min-w-0 flex-1 truncate">{i.label}</span>
            {i.reason && <span className="text-[12px] text-bad">{t(`reason.${i.reason}` as MessageKey)}{i.detail ? ` (${i.detail})` : ''}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ImportPanel() {
  const t = useT();
  const db = useDB();
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [source, setSource] = useState<'file' | 'llm'>('file');
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [model, setModel] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [plan, setPlan] = useState<MergePlan | null>(null);

  const analyze = () => {
    setPlan(null);
    const parsed = parseDB(text);
    if (!parsed.ok) return setErrors(parsed.errors);
    const p = planImport(db, parsed.db, { mode: source === 'llm' ? 'merge' : mode, source: source === 'llm' ? { kind: 'llm', model } : { kind: 'file' }, ctx: defaultCtx });
    if (!p.ok) return setErrors(p.errors.map((e) => (`imp.${e}` in messages ? t(`imp.${e}` as MessageKey) : e)));
    setErrors([]);
    setPlan(p);
  };

  return (
    <section>
      <h2 className="mb-1.5 px-4 text-[13px] tracking-wide text-ink-2 uppercase">{t('st.import')}</h2>
      <div className="flex flex-col gap-4 rounded-xl bg-surface p-4 shadow-card">
        <p className="text-[14px] text-ink-2">{t('st.importHelp')}</p>
        {/* the native file input reads "Choose File / No file chosen" in the browser's language: hide it behind a button */}
        <div className="flex min-w-0 items-center gap-3">
          <label className={cx(buttonCls('tinted', 'sm'), 'cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent')}>
            <FileUp size={15} aria-hidden /> {t('st.importFile')}
            <input
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) { setFileName(f.name); setText(await f.text()); setPlan(null); }
              }}
            />
          </label>
          <span className="min-w-0 truncate text-[14px] text-ink-2">{fileName || t('st.noFile')}</span>
        </div>
        <Field label={t('st.importPaste')}>{(id) => <TextArea id={id} rows={4} value={text} onChange={(e) => { setText(e.target.value); setFileName(''); setPlan(null); }} className="font-mono text-[12px]" />}</Field>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[15px]">{t('st.importSource')}</span>
          <Segmented label={t('st.importSource')} value={source} onChange={(v) => { setSource(v); setPlan(null); }} options={[{ value: 'file', label: t('st.src.file') }, { value: 'llm', label: t('st.src.llm') }]} />
        </div>
        {source === 'file' ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[15px]">{t('st.importMode')}</span>
            <Segmented label={t('st.importMode')} value={mode} onChange={(v) => { setMode(v); setPlan(null); }} options={[{ value: 'merge', label: t('st.mode.merge') }, { value: 'replace', label: t('st.mode.replace') }]} />
          </div>
        ) : (
          <Field label={t('llm.model')} required>{(id) => <Input id={id} value={model} onChange={(e) => setModel(e.target.value)} placeholder="GPT-5, Claude, Gemini…" />}</Field>
        )}
        {mode === 'replace' && source === 'file' && <Notice tone="warn">{t('st.replaceWarn')}</Notice>}
        <Button onClick={analyze} disabled={!text.trim()}>{t('st.analyze')}</Button>
        {errors.length > 0 && <ErrorText><span className="block whitespace-pre-wrap">{errors.join('\n')}</span></ErrorText>}
        {plan && (
          <div className="flex flex-col gap-3 rounded-[10px] bg-fill p-3" data-testid="import-plan">
            {plan.mode === 'replace' && <p className="text-[14px]">{t('st.replaceSummary', { f: plan.result.forecasts.length, d: plan.result.decisions.length, r: plan.result.retrospectives.length })}</p>}
            <ItemList title={t('st.added')} items={plan.added} tone="good" />
            <ItemList title={t('st.updated')} items={plan.updated} tone="accent" />
            <ItemList title={t('st.rejected')} items={plan.rejected} tone="bad" />
            <ItemList title={t('common.integrityWarning')} items={plan.integrityWarnings} tone="bad" />
            {plan.mode === 'merge' && <p className="text-[12px] text-ink-2">{t('st.unchanged', { n: plan.unchanged })}</p>}
            <Button variant="filled" onClick={() => { store.replace(plan.result); setPlan(null); setText(''); toast(t('st.imported')); }}>{t('st.apply')}</Button>
          </div>
        )}
      </div>
    </section>
  );
}

function AuditSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const db = useDB();
  return (
    <Sheet open={open} onClose={onClose} title={t('st.audit')}>
      <ol className="overflow-hidden rounded-xl bg-surface">
        {[...db.events].reverse().slice(0, 500).map((e) => (
          <li key={e.id} className="relative px-4 py-2.5 text-[14px] after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-line last:after:hidden">
            <div className="flex items-center gap-2">
              <span className="font-medium">{eventLabel(t, e)}</span>
              {e.author.kind === 'llm' && <Badge tone="llm"><Sparkles size={10} /> {e.author.model}</Badge>}
              <span className="tnum ml-auto shrink-0 text-[12px] text-ink-2">{fmtDateTime(e.at)}</span>
            </div>
            <div className="truncate text-[13px] text-ink-2">{e.summary}</div>
          </li>
        ))}
      </ol>
    </Sheet>
  );
}

export function Settings() {
  const t = useT();
  const db = useDB();
  const settings = useStore((s) => s.settings);
  const ws = useStore((s) => s.workspace);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [resetText, setResetText] = useState('');
  const [copied, setCopied] = useState(false);
  const [audit, setAudit] = useState(false);
  useTitle(t('st.title'));

  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);
  useEffect(() => {
    document.documentElement.lang = settings.lang;
  }, [settings.lang]);

  const row = 'flex flex-wrap items-center justify-between gap-3 px-4 py-3 relative after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-line last:after:hidden';

  return (
    <>
      <PageHeader title={t('st.title')} />
      <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-8">
          <section>
            <h2 className="mb-1.5 px-4 text-[13px] tracking-wide text-ink-2 uppercase">{t('st.display')}</h2>
            <ul className="overflow-hidden rounded-xl bg-surface shadow-card">
              <li className={row}><span className="text-[15px]">{t('st.menuMode')}</span><Segmented label={t('st.menuMode')} value={settings.menuMode} onChange={(v) => store.updateSettings({ menuMode: v })} options={[{ value: 'ko', label: t('st.menu.ko') }, { value: 'en', label: t('st.menu.en') }, { value: 'both', label: t('st.menu.both') }]} /></li>
              <li className={row}><span className="text-[15px]">{t('st.lang')}</span><Segmented label={t('st.lang')} value={settings.lang} onChange={(v) => store.updateSettings({ lang: v })} options={[{ value: 'ko', label: '한국어' }, { value: 'en', label: 'English' }]} /></li>
              <li className={row}><span className="text-[15px]">{t('st.theme')}</span><Segmented label={t('st.theme')} value={settings.theme} onChange={(v) => store.updateSettings({ theme: v })} options={[{ value: 'system', label: t('st.theme.system') }, { value: 'light', label: t('st.theme.light') }, { value: 'dark', label: t('st.theme.dark') }]} /></li>
            </ul>
          </section>

          <section>
            <h2 className="mb-1.5 px-4 text-[13px] tracking-wide text-ink-2 uppercase">{t('st.workspace')}</h2>
            <ul className="overflow-hidden rounded-xl bg-surface shadow-card">
              <li className={row}>
                <Segmented full label={t('st.workspace')} value={ws} onChange={(v) => void store.switchWorkspace(v)} options={[{ value: 'real', label: t('st.ws.real') }, { value: 'demo', label: t('st.ws.demo') }]} />
              </li>
              {ws === 'demo' && <ListRow onClick={() => void store.resetWorkspace()} label={t('st.resetDemo')} />}
            </ul>
            <p className="mt-1.5 px-4 text-[12px] text-ink-2">{t('st.wsHelp')}</p>
          </section>

          <InsetList title={t('st.export')} footer={<>{t('st.icsHelp')}{settings.lastExportAt && <span className="tnum block">JSON · {fmtDateTime(settings.lastExportAt)}</span>}</>}>
            <ListRow onClick={exportBackupJSON} icon={<RowIcon color="#007aff"><FileJson size={16} /></RowIcon>} label={t('st.exportJSON')} chevron={false} />
            <ListRow onClick={exportCSV} icon={<RowIcon color="#34c759"><FileSpreadsheet size={16} /></RowIcon>} label={t('st.exportCSV')} chevron={false} />
            <ListRow onClick={exportMD} icon={<RowIcon color="#8e8e93"><FileText size={16} /></RowIcon>} label={t('st.exportMD')} chevron={false} />
            <ListRow onClick={exportCalendar} icon={<RowIcon color="#ff3b30"><Calendar size={16} /></RowIcon>} label={t('st.exportICS')} chevron={false} />
            <ListRow onClick={exportSchema} icon={<RowIcon color="#5856d6"><FileCode size={16} /></RowIcon>} label={t('st.schema')} chevron={false} />
          </InsetList>

          <InsetList title={t('st.llmPackage')} footer={t('st.llmPackageHelp')}>
            <ListRow
              onClick={async () => { setCopied(await copyText(buildDatabasePackage(db, settings.lang))); setTimeout(() => setCopied(false), 2000); }}
              icon={<RowIcon color="#af52de">{copied ? <Check size={16} /> : <Copy size={16} />}</RowIcon>}
              label={copied ? t('common.copied') : t('st.copyPackage')}
              chevron={false}
            />
          </InsetList>
        </div>

        <div className="flex flex-col gap-8">
          <LifeHubSettings />
          <ImportPanel />

          <InsetList title={t('st.storage')} footer={t('st.storageInfo')}>
            <ListRow icon={<RowIcon color="#30b0c7"><Database size={16} /></RowIcon>} label={persisted ? t('st.persisted') : t('st.notPersisted')} />
            {!persisted && typeof navigator !== 'undefined' && !!navigator.storage?.persist && (
              <ListRow onClick={async () => setPersisted(await navigator.storage.persist())} label={t('st.requestPersist')} />
            )}
            <ListRow onClick={() => setAudit(true)} label={t('st.audit')} value={t('st.events', { n: db.events.length })} chevron />
          </InsetList>

          <section>
            <h2 className="mb-1.5 px-4 text-[13px] tracking-wide text-ink-2 uppercase">{t('st.reset')}</h2>
            <div className="flex flex-col gap-3 rounded-xl bg-surface p-4 shadow-card">
              <Field label={t('st.resetConfirm')}>{(id) => <Input id={id} value={resetText} onChange={(e) => setResetText(e.target.value)} />}</Field>
              <Button variant="destructive" disabled={resetText !== t('st.resetWord')} onClick={() => { void store.resetWorkspace(); setResetText(''); }}>{t('st.reset')}</Button>
            </div>
          </section>
          <p className="px-4 text-[12px] text-ink-2">{t('fc.financeNote')}</p>
        </div>
      </div>
      <AuditSheet open={audit} onClose={() => setAudit(false)} />
    </>
  );
}
