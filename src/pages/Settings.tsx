import { useEffect, useState } from 'react';
import { buildDatabasePackage } from '../domain/llmPackage';
import { parseDB, planImport, type MergeItem, type MergePlan } from '../domain/importMerge';
import { defaultCtx } from '../domain/util';
import { fmtDateTime } from '../i18n/format';
import { useT } from '../i18n/i18n';
import { messages, type MessageKey } from '../i18n/messages';
import { store, useStore } from '../store/store';
import { exportBackupJSON, exportCalendar, exportCSV, exportMD, exportSchema } from '../ui/exportActions';
import { useDB } from '../ui/hooks';
import { Badge, Button, Card, copyText, ErrorText, Field, Input, Notice, PageHeader, Segmented, TextArea } from '../ui/ui';

function ItemList({ title, items, tone }: { title: string; items: MergeItem[]; tone: 'good' | 'accent' | 'bad' }) {
  const t = useT();
  if (!items.length) return null;
  return (
    <div>
      <div className="mb-1 flex items-center gap-2 text-sm font-semibold"><Badge tone={tone}>{items.length}</Badge>{title}</div>
      <ul className="flex max-h-56 flex-col gap-1 overflow-auto text-sm">
        {items.map((i) => (
          <li key={`${i.entityType}-${i.id}`} className="flex flex-wrap gap-x-2">
            <code className="text-xs text-ink-2">{i.entityType}</code>
            <span className="min-w-0 flex-1 truncate">{i.label}</span>
            {i.reason && <span className="text-xs text-bad">{t(`reason.${i.reason}` as MessageKey)}{i.detail ? ` (${i.detail})` : ''}</span>}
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
  const [source, setSource] = useState<'file' | 'llm'>('file');
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [model, setModel] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [plan, setPlan] = useState<MergePlan | null>(null);
  const [done, setDone] = useState(false);

  const analyze = () => {
    setDone(false);
    setPlan(null);
    const parsed = parseDB(text);
    if (!parsed.ok) return setErrors(parsed.errors);
    const p = planImport(db, parsed.db, { mode: source === 'llm' ? 'merge' : mode, source: source === 'llm' ? { kind: 'llm', model } : { kind: 'file' }, ctx: defaultCtx });
    if (!p.ok) return setErrors(p.errors.map((e) => (`imp.${e}` in messages ? t(`imp.${e}` as MessageKey) : e)));
    setErrors([]);
    setPlan(p);
  };

  return (
    <Card title={t('st.import')}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-ink-2">{t('st.importHelp')}</p>
        <Field label={t('st.importFile')}>
          {(id) => <input id={id} type="file" accept="application/json,.json" className="text-sm" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setText(await f.text()); setPlan(null); } }} />}
        </Field>
        <Field label={t('st.importPaste')}>{(id) => <TextArea id={id} rows={4} value={text} onChange={(e) => { setText(e.target.value); setPlan(null); }} className="font-mono text-xs" />}</Field>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[13px] font-medium">{t('st.importSource')}</span>
          <Segmented label={t('st.importSource')} value={source} onChange={(v) => { setSource(v); setPlan(null); }} options={[{ value: 'file', label: t('st.src.file') }, { value: 'llm', label: t('st.src.llm') }]} />
        </div>
        {source === 'file' ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[13px] font-medium">{t('st.importMode')}</span>
            <Segmented label={t('st.importMode')} value={mode} onChange={(v) => { setMode(v); setPlan(null); }} options={[{ value: 'merge', label: t('st.mode.merge') }, { value: 'replace', label: t('st.mode.replace') }]} />
          </div>
        ) : (
          <Field label={t('llm.model')} required>{(id) => <Input id={id} value={model} onChange={(e) => setModel(e.target.value)} placeholder="GPT-5, Claude, Gemini…" />}</Field>
        )}
        {mode === 'replace' && source === 'file' && <Notice tone="warn">{t('st.replaceWarn')}</Notice>}
        <div><Button onClick={analyze} disabled={!text.trim()}>{t('st.analyze')}</Button></div>
        {errors.length > 0 && <ErrorText><span className="block whitespace-pre-wrap">{errors.join('\n')}</span></ErrorText>}
        {plan && (
          <div className="flex flex-col gap-3 rounded-md border border-line p-3" data-testid="import-plan">
            {plan.mode === 'replace' && <p className="text-sm">{plan.result.forecasts.length} forecasts · {plan.result.decisions.length} decisions · {plan.result.retrospectives.length} retrospectives</p>}
            <ItemList title={t('st.added')} items={plan.added} tone="good" />
            <ItemList title={t('st.updated')} items={plan.updated} tone="accent" />
            <ItemList title={t('st.rejected')} items={plan.rejected} tone="bad" />
            <ItemList title={t('common.integrityWarning')} items={plan.integrityWarnings} tone="bad" />
            {plan.mode === 'merge' && <p className="text-xs text-ink-2">{t('st.unchanged', { n: plan.unchanged })}</p>}
            <div>
              <Button variant="primary" onClick={() => { store.replace(plan.result); setPlan(null); setText(''); setDone(true); }}>{t('st.apply')}</Button>
            </div>
          </div>
        )}
        {done && <Notice tone="accent">✓ {t('st.imported')}</Notice>}
      </div>
    </Card>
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
  const [showLog, setShowLog] = useState(false);

  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);
  useEffect(() => {
    document.documentElement.lang = settings.lang;
  }, [settings.lang]);

  return (
    <>
      <PageHeader title={t('st.title')} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Card title={t('st.display')}>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium">{t('st.menuMode')}</span>
                <Segmented label={t('st.menuMode')} value={settings.menuMode} onChange={(v) => store.updateSettings({ menuMode: v })} options={[{ value: 'ko', label: t('st.menu.ko') }, { value: 'en', label: t('st.menu.en') }, { value: 'both', label: t('st.menu.both') }]} />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium">{t('st.lang')}</span>
                <Segmented label={t('st.lang')} value={settings.lang} onChange={(v) => store.updateSettings({ lang: v })} options={[{ value: 'ko', label: '한국어' }, { value: 'en', label: 'English' }]} />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium">{t('st.theme')}</span>
                <Segmented label={t('st.theme')} value={settings.theme} onChange={(v) => store.updateSettings({ theme: v })} options={[{ value: 'system', label: t('st.theme.system') }, { value: 'light', label: t('st.theme.light') }, { value: 'dark', label: t('st.theme.dark') }]} />
              </div>
            </div>
          </Card>

          <Card title={t('st.workspace')}>
            <div className="flex flex-col gap-3">
              <Segmented label={t('st.workspace')} value={ws} onChange={(v) => void store.switchWorkspace(v)} options={[{ value: 'real', label: t('st.ws.real') }, { value: 'demo', label: t('st.ws.demo') }]} />
              <p className="text-xs text-ink-2">{t('st.wsHelp')}</p>
              {ws === 'demo' && <div><Button size="sm" onClick={() => void store.resetWorkspace()}>{t('st.resetDemo')}</Button></div>}
            </div>
          </Card>

          <Card title={t('st.export')}>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-2">
                <Button onClick={exportBackupJSON}>{t('st.exportJSON')}</Button>
                <Button onClick={exportCSV}>{t('st.exportCSV')}</Button>
                <Button onClick={exportMD}>{t('st.exportMD')}</Button>
                <Button onClick={exportCalendar}>{t('st.exportICS')}</Button>
                <Button variant="ghost" onClick={exportSchema}>{t('st.schema')}</Button>
              </div>
              <p className="text-xs text-ink-2">{t('st.icsHelp')}</p>
              {settings.lastExportAt && <p className="tnum text-xs text-ink-2">JSON: {fmtDateTime(settings.lastExportAt)}</p>}
            </div>
          </Card>

          <Card title={t('st.llmPackage')}>
            <p className="mb-3 text-sm text-ink-2">{t('st.llmPackageHelp')}</p>
            <Button onClick={async () => { setCopied(await copyText(buildDatabasePackage(db, settings.lang))); setTimeout(() => setCopied(false), 2000); }}>
              {copied ? `✓ ${t('common.copied')}` : t('common.copy')}
            </Button>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <ImportPanel />

          <Card title={t('st.storage')}>
            <div className="flex flex-col gap-2 text-sm">
              <p className="text-ink-2">{t('st.storageInfo')}</p>
              <p>{persisted ? `✓ ${t('st.persisted')}` : `⚠ ${t('st.notPersisted')}`}</p>
              {!persisted && navigator.storage?.persist && (
                <div><Button size="sm" onClick={async () => setPersisted(await navigator.storage.persist())}>{t('st.requestPersist')}</Button></div>
              )}
              <div className="mt-2 border-t border-line pt-3">
                <button className="text-[13px] font-medium text-accent-ink hover:underline" onClick={() => setShowLog(!showLog)}>{showLog ? '▾' : '▸'} {t('st.audit')} · {t('st.events', { n: db.events.length })}</button>
                {showLog && (
                  <ol className="mt-2 max-h-80 overflow-auto font-mono text-[11px]">
                    {[...db.events].reverse().map((e) => (
                      <li key={e.id} className="border-b border-line py-1"><span className="text-ink-2">{fmtDateTime(e.at)}</span> {e.type} {e.author.kind === 'llm' && `[llm:${e.author.model}]`} — {e.summary}</li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          </Card>

          <Card title={t('st.reset')}>
            <div className="flex flex-col gap-2">
              <Field label={t('st.resetConfirm')}>{(id) => <Input id={id} value={resetText} onChange={(e) => setResetText(e.target.value)} />}</Field>
              <div>
                <Button variant="danger" disabled={resetText !== t('st.resetWord')} onClick={() => { void store.resetWorkspace(); setResetText(''); }}>{t('st.reset')}</Button>
              </div>
            </div>
          </Card>
          <p className="text-xs text-ink-2">{t('fc.financeNote')}</p>
        </div>
      </div>
    </>
  );
}
