import type { GeneratedComponent, Provider } from '../types';
import { MAX_HISTORY } from './promptHistory';

export const STORAGE_KEYS = {
  apiKey: 'rcg:apiKey',
  provider: 'rcg:provider',
  promptHistory: 'rcg:promptHistory',
  components: 'rcg:components',
};

/** 목록에 보관하는 컴포넌트 최대 개수. 넘으면 가장 오래된 것부터 버린다. */
export const MAX_COMPONENTS = 30;

const PROVIDERS: readonly Provider[] = ['anthropic', 'google'];

// 저장소의 값은 사용자가 직접 고칠 수 있으므로, 읽은 값은 형식을 검증한 뒤에만 쓴다.

export function reviveString(raw: unknown): string | null {
  return typeof raw === 'string' ? raw : null;
}

export function reviveProvider(raw: unknown): Provider | null {
  return PROVIDERS.find((provider) => provider === raw) ?? null;
}

export function reviveHistory(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const strings = raw.filter((item): item is string => typeof item === 'string');
  return [...new Set(strings)].slice(0, MAX_HISTORY);
}

export function reviveComponents(raw: unknown): GeneratedComponent[] | null {
  if (!Array.isArray(raw)) return null;

  const components: GeneratedComponent[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const { id, prompt, code, createdAt } = item as Record<string, unknown>;
    if (typeof id !== 'string' || typeof prompt !== 'string' || typeof code !== 'string') continue;
    if (typeof createdAt !== 'string') continue;
    if (seenIds.has(id)) continue;

    const date = new Date(createdAt);
    if (Number.isNaN(date.getTime())) continue;
    seenIds.add(id);
    components.push({ id, prompt, code, createdAt: date });
  }
  return components.slice(0, MAX_COMPONENTS);
}
