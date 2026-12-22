/**
 * localStorage에서 값을 읽는다. 값이 없거나, JSON이 깨졌거나, revive가 null을 돌려주거나,
 * 저장소 접근이 막혀 있으면(시크릿 모드 등) fallback을 돌려준다.
 */
export function loadFromStorage<T>(
  key: string,
  fallback: T,
  revive: (raw: unknown) => T | null = (raw) => raw as T,
): T {
  try {
    const stored = localStorage.getItem(key);
    if (stored === null) return fallback;
    const revived = revive(JSON.parse(stored));
    return revived === null ? fallback : revived;
  } catch {
    return fallback;
  }
}

/** 값을 JSON으로 localStorage에 저장한다. 용량 초과 등으로 실패하면 false를 돌려준다. */
export function saveToStorage(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
