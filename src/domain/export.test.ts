import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import * as A from './actions';
import { csvCell, exportCSVFiles, exportCSVZip, exportICS, exportMarkdown, toCSV } from './export';
import { emptyDB } from './schema';
import { testCtx } from './testCtx';

function db() {
  const ctx = testCtx();
  let d = emptyDB('real', ctx.now());
  let f;
  [d, f] = A.createForecast(d, { statement: '쉼표, "따옴표"\n줄바꿈', domain: 'economy', resolveBy: '2026-12-31', resolutionCriteria: 'C', probability: 0.25 }, ctx);
  let dec;
  [d, dec] = A.createDecision(d, { title: '통학', options: [{ id: 'a', label: '버스' }], reviewIntervalDays: 7, predictions: [{ id: 'p', metric: '시간', kind: 'number', expected: 40, unit: '분' }] }, ctx);
  d = A.decide(d, dec.id, { chosenOptionId: 'a' }, ctx);
  return { d, f, ctx };
}

describe('CSV', () => {
  it('escapes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('x\ny')).toBe('"x\ny"');
    expect(csvCell(null)).toBe('');
    expect(toCSV(['a', 'b'], [[1, 'x']])).toBe('a,b\r\n1,x\r\n');
  });
  it('exports every entity table and a zip with BOM', () => {
    const { d, f } = db();
    const files = exportCSVFiles(d);
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['forecasts.csv', 'forecast_revisions.csv', 'decisions.csv', 'decision_predictions.csv', 'retrospectives.csv', 'reviews.csv']));
    expect(files['forecasts.csv']).toContain(f.id);
    const unz = unzipSync(exportCSVZip(d));
    expect([...unz['forecasts.csv']!.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(strFromU8(unz['forecasts.csv']!)).toContain('statement');
  });
});

describe('Markdown & ICS', () => {
  it('produces a readable report', () => {
    const { d } = db();
    const md = exportMarkdown(d);
    expect(md).toContain('# Decision 기록 보고서');
    expect(md).toContain('| 시간 | 40분 |');
  });
  it('produces calendar events for review dates and deadlines', () => {
    const { d, ctx } = db();
    const ics = exportICS(d, ctx.now());
    expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n/);
    expect(ics).toContain('DTSTART;VALUE=DATE:20260108');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231');
    expect(ics).toContain('\\, \\"'.slice(0, 2));
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});
