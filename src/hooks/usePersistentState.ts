import { useState, useEffect } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { loadFromStorage, saveToStorage } from '../utils/storage';

/**
 * useState처럼 쓰되 값을 localStorage에 보존한다.
 * 저장값은 첫 렌더에서 읽으므로 새로고침 직후에도 초기값이 한 번 깜빡이지 않는다.
 */
export function usePersistentState<T>(
  key: string,
  initial: T,
  revive?: (raw: unknown) => T | null,
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => loadFromStorage(key, initial, revive));

  useEffect(() => {
    saveToStorage(key, value);
  }, [key, value]);

  return [value, setValue];
}
