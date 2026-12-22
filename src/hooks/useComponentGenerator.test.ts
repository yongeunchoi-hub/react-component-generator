import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useComponentGenerator } from './useComponentGenerator';
import { STORAGE_KEYS } from '../utils/persisted';

const saved = {
  id: 'saved-1',
  prompt: '저장된 카드',
  code: 'render(<A />);',
  createdAt: '2026-01-02T03:04:05.000Z',
};

const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.components) ?? 'null');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useComponentGenerator 영속화', () => {
  it('저장된 컴포넌트 목록을 불러온다', () => {
    localStorage.setItem(STORAGE_KEYS.components, JSON.stringify([saved]));

    const { result } = renderHook(() => useComponentGenerator());

    expect(result.current.components).toHaveLength(1);
    expect(result.current.components[0].prompt).toBe('저장된 카드');
    expect(result.current.components[0].createdAt).toBeInstanceOf(Date);
  });

  it('컴포넌트를 생성하면 목록을 저장한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ code: 'render(<B />);' }) })),
    );
    const { result } = renderHook(() => useComponentGenerator());

    await act(() => result.current.generate('새 컴포넌트', undefined, 'google'));

    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toMatchObject({ prompt: '새 컴포넌트', code: 'render(<B />);' });
  });

  it('컴포넌트를 삭제하면 저장된 목록에서도 빠진다', () => {
    localStorage.setItem(STORAGE_KEYS.components, JSON.stringify([saved]));
    const { result } = renderHook(() => useComponentGenerator());

    act(() => result.current.removeComponent('saved-1'));

    expect(stored()).toEqual([]);
  });

  it('전체 삭제하면 저장된 목록도 비운다', () => {
    localStorage.setItem(STORAGE_KEYS.components, JSON.stringify([saved]));
    const { result } = renderHook(() => useComponentGenerator());

    act(() => result.current.clearAll());

    expect(stored()).toEqual([]);
  });
});
