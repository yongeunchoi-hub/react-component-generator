/** 'local'은 브라우저를 닫아도 남고, 'session'은 탭을 닫으면 사라진다. */
export type StorageType = 'local' | 'session';

// 저장소를 막아 둔 브라우저에서는 전역 객체에 접근하는 것만으로 예외가 난다.
// 그래서 접근은 항상 호출 시점에, try 안에서 한다.
const pick = (type: StorageType): Storage => (type === 'session' ? sessionStorage : localStorage);

/**
 * 저장소에서 값을 읽는다. 값이 없거나, JSON이 깨졌거나, revive가 null을 돌려주거나,
 * 저장소 접근이 막혀 있으면(시크릿 모드 등) fallback을 돌려준다.
 */
export function loadFromStorage<T>(
  key: string,
  fallback: T,
  revive: (raw: unknown) => T | null = (raw) => raw as T,
  type: StorageType = 'local',
): T {
  try {
    const stored = pick(type).getItem(key);
    if (stored === null) return fallback;
    const revived = revive(JSON.parse(stored));
    return revived === null ? fallback : revived;
  } catch {
    return fallback;
  }
}

/** 값을 JSON으로 저장한다. 용량 초과 등으로 실패하면 false를 돌려준다. */
export function saveToStorage(key: string, value: unknown, type: StorageType = 'local'): boolean {
  try {
    pick(type).setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
