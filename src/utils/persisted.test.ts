import { describe, it, expect } from 'vitest';
import { MAX_HISTORY } from './promptHistory';
import {
  STORAGE_KEYS,
  MAX_COMPONENTS,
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

  it('중복된 항목은 먼저 나온 것만 남긴다', () => {
    expect(reviveHistory(['a', 'b', 'a', 'c', 'b'])).toEqual(['a', 'b', 'c']);
  });

  it(`최대 ${MAX_HISTORY}개까지만 남기고 앞쪽(최신)을 우선한다`, () => {
    const many = Array.from({ length: MAX_HISTORY + 5 }, (_, i) => `p${i}`);
    const result = reviveHistory(many) ?? [];

    expect(result).toHaveLength(MAX_HISTORY);
    expect(result[0]).toBe('p0');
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

  it('id가 중복된 항목은 먼저 나온 것만 남긴다', () => {
    const result = reviveComponents([
      valid,
      { ...valid, prompt: '같은 id의 다른 항목' },
      { ...valid, id: '2' },
    ]);

    expect(result?.map((c) => c.id)).toEqual(['1', '2']);
    expect(result?.[0].prompt).toBe('카드');
  });

  it(`최대 ${MAX_COMPONENTS}개까지만 남기고 앞쪽(최신)을 우선한다`, () => {
    const many = Array.from({ length: MAX_COMPONENTS + 5 }, (_, i) => ({ ...valid, id: `c${i}` }));
    const result = reviveComponents(many) ?? [];

    expect(result).toHaveLength(MAX_COMPONENTS);
    expect(result[0].id).toBe('c0');
  });
});
