import { describe, expect, it } from 'vitest';
import { objectParticle } from './format';

describe('objectParticle', () => {
  it('uses 을 after a final consonant and 를 after a vowel', () => {
    expect(objectParticle('인턴십')).toBe('을');
    expect(objectParticle('버스 통학')).toBe('을');
    expect(objectParticle('계절학기')).toBe('를');
    expect(objectParticle('자가용')).toBe('을');
    expect(objectParticle('여행')).toBe('을');
    expect(objectParticle('학교 앞 자취')).toBe('를');
  });

  it('treats ㄹ like any other final consonant', () => {
    expect(objectParticle('서울')).toBe('을');
  });

  it('skips trailing brackets, quotes and spaces', () => {
    expect(objectParticle('인턴십 (A사) ')).toBe('를');
    expect(objectParticle('“계절학기”')).toBe('를');
  });

  it('keeps the neutral form for words that do not end in Hangul', () => {
    expect(objectParticle('MacBook')).toBe('을(를)');
    expect(objectParticle('플랜 B')).toBe('을(를)');
    expect(objectParticle('')).toBe('을(를)');
  });
});
