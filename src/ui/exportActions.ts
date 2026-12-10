import { exportCSVZip, exportICS, exportJSON, exportMarkdown } from '../domain/export';
import { databaseJsonSchema } from '../domain/llmPackage';
import { localDate } from '../domain/util';
import { store } from '../store/store';
import { download } from './ui';

const stamp = () => localDate(new Date().toISOString());
const prefix = () => (store.getState().workspace === 'demo' ? 'decision-DEMO' : 'decision');

export function exportBackupJSON() {
  const { db, workspace } = store.getState();
  download(`${prefix()}-${stamp()}.json`, exportJSON(db), 'application/json');
  if (workspace === 'real') store.updateSettings({ lastExportAt: new Date().toISOString() });
}
export const exportCSV = () => download(`${prefix()}-csv-${stamp()}.zip`, exportCSVZip(store.getState().db), 'application/zip');
export const exportMD = () => download(`${prefix()}-${stamp()}.md`, exportMarkdown(store.getState().db), 'text/markdown');
export const exportCalendar = () => download(`${prefix()}-${stamp()}.ics`, exportICS(store.getState().db, new Date().toISOString()), 'text/calendar');
export const exportSchema = () => download('decision.schema.json', JSON.stringify(databaseJsonSchema(), null, 2), 'application/schema+json');
