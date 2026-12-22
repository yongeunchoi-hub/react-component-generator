import { describe, it, expect } from 'vitest';
import {
  STORAGE_KEYS,
  reviveString,
  reviveProvider,
  reviveHistory,
  reviveComponents,
} from './persisted';

describe('STORAGE_KEYS', () => {
  it('저장 키는 서로 겹치지 않는다', () => {
    const values = Object.values(STORAGE_KEYS);
    expect(new Set(values).size).toBe(values.length);
    expect(values.length).toBe(4);
  });
});

describe('reviveString', () => {
  it('문자열만 통과시키고 나머지는 null이다', () => {
    expect(reviveString('abc')).toBe('abc');
    expect(reviveString(1)).toBeNull();
    expect(reviveString({})).toBeNull();
  });
});

describe('reviveProvider', () => {
  it('알려진 provider만 통과시킨다', () => {
    expect(reviveProvider('anthropic')).toBe('anthropic');
    expect(reviveProvider('google')).toBe('google');
  });

  it('알 수 없는 값은 null이다', () => {
    expect(reviveProvider('openai')).toBeNull();
    expect(reviveProvider(null)).toBeNull();
  });
});

describe('reviveHistory', () => {
  it('문자열 배열만 남긴다', () => {
    expect(reviveHistory(['a', 1, 'b', null])).toEqual(['a', 'b']);
  });

  it('배열이 아니면 null이다', () => {
    expect(reviveHistory('a')).toBeNull();
  });
});

describe('reviveComponents', () => {
  const valid = {
    id: '1',
    prompt: '카드',
    code: 'render(<A />);',
    createdAt: '2026-01-02T03:04:05.000Z',
  };

  it('createdAt 문자열을 Date로 복원한다', () => {
    const [item] = reviveComponents([valid]) ?? [];
    expect(item.createdAt).toBeInstanceOf(Date);
    expect(item.createdAt.toISOString()).toBe(valid.createdAt);
  });

  it('형식이 맞지 않는 항목은 버린다', () => {
    const result = reviveComponents([
      valid,
      { ...valid, id: 2 },
      { ...valid, createdAt: 'not-a-date' },
      null,
    ]);
    expect(result).toHaveLength(1);
  });

  it('배열이 아니면 null이다', () => {
    expect(reviveComponents({})).toBeNull();
  });
});
