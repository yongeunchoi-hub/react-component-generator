import { describe, it, expect, vi, afterEach } from 'vitest';
import { loadFromStorage, saveToStorage } from './storage';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('loadFromStorage', () => {
  it('저장된 값이 없으면 fallback을 돌려준다', () => {
    expect(loadFromStorage('k', 'basic')).toBe('basic');
  });

  it('저장된 JSON을 파싱해 돌려준다', () => {
    localStorage.setItem('k', JSON.stringify({ a: 1 }));
    expect(loadFromStorage('k', {})).toEqual({ a: 1 });
  });

  it('JSON이 깨져 있으면 fallback을 돌려준다', () => {
    localStorage.setItem('k', '{broken');
    expect(loadFromStorage('k', 'basic')).toBe('basic');
  });

  it('revive가 null을 돌려주면 fallback을 쓴다', () => {
    localStorage.setItem('k', JSON.stringify('엉뚱한 값'));
    expect(loadFromStorage('k', 'basic', () => null)).toBe('basic');
  });

  it('revive의 결과를 값으로 쓴다', () => {
    localStorage.setItem('k', JSON.stringify(2));
    expect(loadFromStorage('k', 0, (raw) => (raw as number) * 10)).toBe(20);
  });

  it('저장소 접근이 예외를 던지면 fallback을 돌려준다', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(loadFromStorage('k', 'basic')).toBe('basic');
  });
});

describe('저장소 선택 (sessionStorage)', () => {
  it('지정한 저장소에서 읽는다', () => {
    sessionStorage.setItem('k', JSON.stringify('세션 값'));
    localStorage.setItem('k', JSON.stringify('로컬 값'));

    expect(loadFromStorage('k', 'basic', undefined, 'session')).toBe('세션 값');
  });

  it('지정한 저장소에만 쓴다', () => {
    saveToStorage('k', 'v', 'session');

    expect(sessionStorage.getItem('k')).toBe('"v"');
    expect(localStorage.getItem('k')).toBeNull();
  });
});

describe('saveToStorage', () => {
  it('값을 JSON으로 저장하고 true를 돌려준다', () => {
    expect(saveToStorage('k', { a: 1 })).toBe(true);
    expect(localStorage.getItem('k')).toBe('{"a":1}');
  });

  it('저장에 실패하면(용량 초과 등) 예외 없이 false를 돌려준다', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(saveToStorage('k', 'v')).toBe(false);
  });
});
