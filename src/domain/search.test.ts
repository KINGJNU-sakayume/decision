import { describe, expect, it } from 'vitest';
import * as A from './actions';
import { emptyDB } from './constants';
import { searchRecords } from './search';
import type { Ctx } from './util';

let clock = Date.parse('2026-01-01T00:00:00Z');
let n = 0;
const ctx: Ctx = { now: () => new Date((clock += 1000)).toISOString(), id: () => `id-${++n}` };

function db() {
  let d = emptyDB('real', ctx.now());
  [d] = A.createForecast(d, { statement: '토익 850점 이상', domain: 'personal', resolveBy: '2099-01-01', resolutionCriteria: '성적표 기준', probability: 0.6, tags: ['영어'] }, ctx);
  [d] = A.createForecast(d, { statement: '금리 인하', domain: 'economy', resolveBy: '2099-01-01', resolutionCriteria: '한국은행 발표', probability: 0.4 }, ctx);
  [d] = A.createDecision(d, { title: '여름방학 계획', question: '방학 8주를 어떻게 보낼까', options: [{ label: '인턴십' }, { label: '계절학기' }] }, ctx);
  [d] = A.createRetrospective(d, { title: '노트북 구매', decidedOn: '2025-01-01', context: '영어 공부용 태블릿도 고민', options: [{ label: '가성비', chosen: true }] }, ctx);
  return d;
}

describe('searchRecords', () => {
  it('returns nothing for a blank query', () => {
    expect(searchRecords(db(), '   ')).toEqual([]);
  });

  it('matches titles case-insensitively and links to the detail page', () => {
    const hits = searchRecords(db(), '토익');
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ kind: 'forecast', title: '토익 850점 이상', domain: 'personal' });
    expect(hits[0]!.to).toMatch(/^\/forecasts\//);
  });

  it('searches body fields: option labels, questions, criteria, context', () => {
    expect(searchRecords(db(), '인턴십').map((h) => h.kind)).toEqual(['decision']);
    expect(searchRecords(db(), '한국은행').map((h) => h.title)).toEqual(['금리 인하']);
    expect(searchRecords(db(), '태블릿').map((h) => h.to)).toEqual([expect.stringMatching(/^\/retro\//)]);
  });

  it('requires every word and ranks title hits first', () => {
    expect(searchRecords(db(), '방학 인턴십').map((h) => h.title)).toEqual(['여름방학 계획']);
    expect(searchRecords(db(), '방학 금리')).toEqual([]);
    // "영어" is a tag of the forecast (body) and appears in the retro context (body); add a title hit
    let d = db();
    [d] = A.createForecast(d, { statement: '영어 회화 수업 등록', domain: 'personal', resolveBy: '2099-01-01', resolutionCriteria: 'c', probability: 0.5 }, ctx);
    expect(searchRecords(d, '영어')[0]!.title).toBe('영어 회화 수업 등록');
  });

  it('respects the limit', () => {
    let d = emptyDB('real', ctx.now());
    for (let i = 0; i < 12; i++) [d] = A.createForecast(d, { statement: `예측 ${i}`, domain: 'other', resolveBy: '2099-01-01', resolutionCriteria: 'c', probability: 0.5 }, ctx);
    expect(searchRecords(d, '예측')).toHaveLength(8);
    expect(searchRecords(d, '예측', 3)).toHaveLength(3);
  });
});
