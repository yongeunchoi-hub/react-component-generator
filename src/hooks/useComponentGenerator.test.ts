import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useComponentGenerator } from './useComponentGenerator';
import { STORAGE_KEYS, MAX_COMPONENTS } from '../utils/persisted';

const saved = {
  id: 'saved-1',
  prompt: '저장된 카드',
  code: 'render(<A />);',
  createdAt: '2026-01-02T03:04:05.000Z',
};

const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEYS.components) ?? 'null');

const stubFetchOk = () =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => ({ code: 'render(<B />);' }) })),
  );

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('useComponentGenerator 생성 결과', () => {
  it('생성에 성공하면 true를 돌려준다', async () => {
    stubFetchOk();
    const { result } = renderHook(() => useComponentGenerator());

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.generate('카드', undefined, 'google');
    });

    expect(ok).toBe(true);
  });

  it('생성에 실패하면 false를 돌려주고 오류를 기록한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, json: async () => ({ error: '키가 잘못되었습니다.' }) })),
    );
    const { result } = renderHook(() => useComponentGenerator());

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.generate('카드', 'bad', 'google');
    });

    expect(ok).toBe(false);
    expect(result.current.error).toBe('키가 잘못되었습니다.');
  });
});

describe('useComponentGenerator 보관 한도와 저장 실패', () => {
  it(`목록은 최대 ${MAX_COMPONENTS}개까지만 보관하고 오래된 것부터 버린다`, async () => {
    const existing = Array.from({ length: MAX_COMPONENTS }, (_, i) => ({
      ...saved,
      id: `old-${i}`,
      prompt: `old-${i}`,
    }));
    localStorage.setItem(STORAGE_KEYS.components, JSON.stringify(existing));
    stubFetchOk();
    const { result } = renderHook(() => useComponentGenerator());

    await act(() => result.current.generate('새 컴포넌트', undefined, 'google'));

    expect(result.current.components).toHaveLength(MAX_COMPONENTS);
    expect(result.current.components[0].prompt).toBe('새 컴포넌트');
    expect(result.current.components.map((c) => c.id)).not.toContain(`old-${MAX_COMPONENTS - 1}`);
  });

  it('저장에 성공하는 동안 persistFailed는 false다', async () => {
    stubFetchOk();
    const { result } = renderHook(() => useComponentGenerator());

    await act(() => result.current.generate('카드', undefined, 'google'));

    expect(result.current.persistFailed).toBe(false);
  });

  it('저장 공간이 부족해 저장에 실패하면 persistFailed가 true가 된다', async () => {
    stubFetchOk();
    const { result } = renderHook(() => useComponentGenerator());
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });

    await act(() => result.current.generate('카드', undefined, 'google'));

    expect(result.current.persistFailed).toBe(true);
  });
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
