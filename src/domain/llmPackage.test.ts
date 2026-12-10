import { describe, expect, it } from 'vitest';
import * as A from './actions';
import { buildDatabasePackage, buildReviewPackage, extractJson, parseLlmResponse } from './llmPackage';
import { emptyDB } from './schema';
import { testCtx } from './testCtx';

describe('LLM review package', () => {
  it('contains instructions, response schema and the record without hashes', () => {
    const ctx = testCtx();
    const [db, f] = A.createForecast(emptyDB('real', ctx.now()), { statement: '명제', domain: 'economy', resolveBy: '2026-12-31', resolutionCriteria: '기준', probability: 0.3 }, ctx);
    const pkg = buildReviewPackage(db, 'forecast', f.id);
    expect(pkg).toContain('결과론적 편향');
    expect(pkg).toContain('"hindsightBias"');
    expect(pkg).toContain('명제');
    expect(pkg).not.toContain(f.lockHash);
    expect(buildReviewPackage(db, 'forecast', f.id, 'en')).toContain('hindsightBias');
    expect(buildDatabasePackage(db)).toContain('"llm-');
  });
});

describe('parseLlmResponse', () => {
  it('parses the last fenced JSON block as a structured review', () => {
    const text = '분석입니다.\n```json\n{"x":1}\n```\n최종:\n```json\n{"summary":"요약","missingVariables":["통학비"]}\n```';
    const r = parseLlmResponse(text);
    expect(r.kind).toBe('structured');
    if (r.kind === 'structured') {
      expect(r.structured.missingVariables).toEqual(['통학비']);
      expect(r.structured.hindsightBias).toEqual([]);
      expect(r.prose).toContain('분석입니다');
    }
  });
  it('accepts a bare JSON object', () => {
    expect(parseLlmResponse('{"summary":"s"}').kind).toBe('structured');
  });
  it('treats plain prose as a free-form review', () => {
    expect(parseLlmResponse('그냥 텍스트 답변')).toEqual({ kind: 'free', body: '그냥 텍스트 답변' });
  });
  it('reports schema and syntax errors', () => {
    const bad = parseLlmResponse('```json\n{"summary": 3}\n```');
    expect(bad.kind).toBe('invalid');
    expect(parseLlmResponse('```json\n{"summary": \n```').kind).toBe('invalid');
    expect(parseLlmResponse('   ').kind).toBe('invalid');
  });
  it('extractJson ignores non-JSON code blocks', () => {
    expect(extractJson('```python\nprint(1)\n```')).toBeNull();
  });
});
