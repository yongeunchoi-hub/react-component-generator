import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePersistentState } from './usePersistentState';

describe('usePersistentState', () => {
  it('저장된 값이 없으면 초기값을 쓴다', () => {
    const { result } = renderHook(() => usePersistentState('k', 'init'));
    expect(result.current[0]).toBe('init');
  });

  it('저장된 값이 있으면 첫 렌더부터 그 값을 쓴다', () => {
    localStorage.setItem('k', JSON.stringify('saved'));
    const { result } = renderHook(() => usePersistentState('k', 'init'));
    expect(result.current[0]).toBe('saved');
  });

  it('값을 바꾸면 localStorage에도 저장한다', () => {
    const { result } = renderHook(() => usePersistentState('k', 'init'));

    act(() => result.current[1]('changed'));

    expect(result.current[0]).toBe('changed');
    expect(localStorage.getItem('k')).toBe(JSON.stringify('changed'));
  });

  it('함수형 업데이트를 지원한다', () => {
    const { result } = renderHook(() => usePersistentState('k', 1));

    act(() => result.current[1]((prev) => prev + 1));

    expect(result.current[0]).toBe(2);
  });

  it('revive가 거부한 저장값은 무시하고 초기값을 쓴다', () => {
    localStorage.setItem('k', JSON.stringify(123));
    const { result } = renderHook(() =>
      usePersistentState('k', 'init', (raw) => (typeof raw === 'string' ? raw : null)),
    );
    expect(result.current[0]).toBe('init');
  });

  it('revive가 거부한 저장값을 마운트만으로 덮어쓰지 않는다', () => {
    localStorage.setItem('k', JSON.stringify(123));

    renderHook(() =>
      usePersistentState('k', 'init', (raw) => (typeof raw === 'string' ? raw : null)),
    );

    expect(localStorage.getItem('k')).toBe('123');
  });

  it('값이 바뀐 뒤에는 거부됐던 저장값도 새 값으로 교체한다', () => {
    localStorage.setItem('k', JSON.stringify(123));
    const { result } = renderHook(() =>
      usePersistentState('k', 'init', (raw) => (typeof raw === 'string' ? raw : null)),
    );

    act(() => result.current[1]('new'));

    expect(localStorage.getItem('k')).toBe('"new"');
  });

  it('storage 옵션을 주면 그 저장소를 쓴다', () => {
    sessionStorage.setItem('k', JSON.stringify('세션 값'));
    const { result } = renderHook(() =>
      usePersistentState('k', 'init', undefined, { storage: 'session' }),
    );
    expect(result.current[0]).toBe('세션 값');

    act(() => result.current[1]('바뀐 값'));

    expect(sessionStorage.getItem('k')).toBe('"바뀐 값"');
    expect(localStorage.getItem('k')).toBeNull();
  });

  describe('저장 결과 알림', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('저장에 성공하면 onSaveResult(true)를 호출한다', () => {
      const onSaveResult = vi.fn();
      const { result } = renderHook(() =>
        usePersistentState('k', 'init', undefined, { onSaveResult }),
      );

      act(() => result.current[1]('changed'));

      expect(onSaveResult).toHaveBeenLastCalledWith(true);
    });

    it('저장에 실패하면 onSaveResult(false)를 호출한다', () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota');
      });
      const onSaveResult = vi.fn();
      const { result } = renderHook(() =>
        usePersistentState('k', 'init', undefined, { onSaveResult }),
      );

      act(() => result.current[1]('changed'));

      expect(onSaveResult).toHaveBeenLastCalledWith(false);
    });
  });
});
