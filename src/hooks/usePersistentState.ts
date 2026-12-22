import { useState, useEffect, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { loadFromStorage, saveToStorage } from '../utils/storage';
import type { StorageType } from '../utils/storage';

interface PersistOptions {
  /** 기본값은 'local'. 민감한 값은 탭을 닫으면 지워지는 'session'을 쓴다. */
  storage?: StorageType;
  /** 저장을 시도할 때마다 성공 여부를 알린다. 참조가 바뀌지 않도록 useCallback으로 넘긴다. */
  onSaveResult?: (ok: boolean) => void;
}

/**
 * useState처럼 쓰되 값을 브라우저 저장소에 보존한다.
 * 저장값은 첫 렌더에서 읽으므로 새로고침 직후에도 초기값이 한 번 깜빡이지 않는다.
 * 값이 실제로 바뀔 때만 쓴다. 마운트 시 쓰면, 형식이 맞지 않아 버려진 저장값을 초기값이 덮어쓴다.
 */
export function usePersistentState<T>(
  key: string,
  initial: T,
  revive?: (raw: unknown) => T | null,
  options: PersistOptions = {},
): [T, Dispatch<SetStateAction<T>>] {
  const { storage = 'local', onSaveResult } = options;
  const [value, setValue] = useState<T>(() => loadFromStorage(key, initial, revive, storage));
  const lastSaved = useRef(value);

  useEffect(() => {
    if (Object.is(value, lastSaved.current)) return;
    lastSaved.current = value;
    const ok = saveToStorage(key, value, storage);
    onSaveResult?.(ok);
  }, [key, value, storage, onSaveResult]);

  return [value, setValue];
}
