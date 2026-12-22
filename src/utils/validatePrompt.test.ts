import { describe, it, expect } from 'vitest';
import { validatePrompt, MAX_PROMPT_LENGTH } from './validatePrompt';

describe('validatePrompt', () => {
  it('최대 길이는 500자다', () => {
    expect(MAX_PROMPT_LENGTH).toBe(500);
  });

  it('500자 이하면 유효하다', () => {
    expect(validatePrompt('가'.repeat(500))).toEqual({ valid: true, length: 500 });
  });

  it('501자부터는 유효하지 않고 오류 메시지를 돌려준다', () => {
    const result = validatePrompt('가'.repeat(501));
    expect(result.valid).toBe(false);
    expect(result.length).toBe(501);
    expect(result.error).toContain('500');
  });

  it('빈 문자열은 길이 0으로 유효하다', () => {
    expect(validatePrompt('')).toEqual({ valid: true, length: 0 });
  });

  it('이모지 같은 서로게이트 쌍은 한 글자로 센다', () => {
    expect(validatePrompt('😀'.repeat(500)).valid).toBe(true);
    expect(validatePrompt('😀'.repeat(501)).valid).toBe(false);
  });
});
