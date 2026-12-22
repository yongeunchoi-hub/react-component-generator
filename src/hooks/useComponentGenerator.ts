import { useState, useCallback, useEffect, useRef } from 'react';
import type { GeneratedComponent, Provider } from '../types';
import { usePersistentState } from './usePersistentState';
import { STORAGE_KEYS, MAX_COMPONENTS, reviveComponents } from '../utils/persisted';
import { createNdjsonParser } from '../utils/ndjson';

interface UseComponentGeneratorReturn {
  components: GeneratedComponent[];
  isLoading: boolean;
  error: string | null;
  /** 생성 중인 코드(스트리밍). 생성 중이 아니면 빈 문자열. */
  streamingCode: string;
  /** 브라우저 저장 공간 문제로 목록을 저장하지 못했으면 true. */
  persistFailed: boolean;
  /** 생성에 성공하면 true. 실패 사유는 error에 담긴다. */
  generate: (prompt: string, apiKey: string | undefined, provider: Provider) => Promise<boolean>;
  removeComponent: (id: string) => void;
  clearAll: () => void;
}

type StreamEvent =
  | { type: 'progress'; code: string }
  | { type: 'done'; code: string }
  | { type: 'error'; error: string };

/**
 * 서버의 NDJSON 스트림을 끝까지 읽어 최종 코드를 돌려준다. 진행 중인 코드는 onProgress로 알린다.
 * 어떤 이유로 끝나든 응답 읽기는 취소해 연결을 정리한다.
 */
async function readStream(
  body: ReadableStream<Uint8Array>,
  onProgress: (code: string) => void,
): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parse = createNdjsonParser();
  let finalCode: string | null = null;

  const handle = (events: unknown[]) => {
    for (const event of events as StreamEvent[]) {
      if (event.type === 'progress') onProgress(event.code);
      else if (event.type === 'done') finalCode = event.code;
      else if (event.type === 'error') throw new Error(event.error);
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      handle(parse(decoder.decode(value, { stream: true })));
    }
    // 마지막 줄이 개행 없이 끝났을 수 있으므로 남은 버퍼를 비운다.
    handle(parse(decoder.decode() + '\n'));
  } finally {
    await reader.cancel().catch(() => {});
  }

  if (finalCode === null) {
    throw new Error('응답이 끝나기 전에 연결이 끊겼습니다. 다시 시도해주세요.');
  }
  return finalCode;
}

export function useComponentGenerator(): UseComponentGeneratorReturn {
  const [persistFailed, setPersistFailed] = useState(false);
  const handleSaveResult = useCallback((ok: boolean) => setPersistFailed(!ok), []);
  const [components, setComponents] = usePersistentState<GeneratedComponent[]>(
    STORAGE_KEYS.components,
    [],
    reviveComponents,
    { onSaveResult: handleSaveResult },
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [streamingCode, setStreamingCode] = useState('');
  // 진행 중인 요청. 중복 호출을 막고, 언마운트 시 요청을 취소하는 데 쓴다.
  const inFlightRef = useRef<AbortController | null>(null);

  useEffect(() => () => inFlightRef.current?.abort(), []);

  const generate = useCallback(async (prompt: string, apiKey: string | undefined, provider: Provider) => {
    // 이미 생성 중이면 무시한다. 두 요청이 겹치면 먼저 끝난 쪽이 상대의 로딩 상태를 꺼 버린다.
    if (inFlightRef.current) return false;
    const controller = new AbortController();
    inFlightRef.current = controller;

    setIsLoading(true);
    setError(null);
    setStreamingCode('');

    try {
      const res = await fetch('/api/generate-stream', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, ...(apiKey && { apiKey }), provider }),
      });

      // 스트림이 시작되기 전의 실패(키 누락, 잘못된 요청 등)는 일반 JSON 에러로 온다.
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to generate component');
      }

      const finalCode = await readStream(res.body, setStreamingCode);

      const newComponent: GeneratedComponent = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        prompt,
        code: finalCode,
        createdAt: new Date(),
      };

      setComponents((prev) => [newComponent, ...prev].slice(0, MAX_COMPONENTS));
      return true;
    } catch (err) {
      // 언마운트 등으로 취소된 요청은 오류로 표시하지 않는다.
      if (controller.signal.aborted) return false;
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
      return false;
    } finally {
      inFlightRef.current = null;
      setStreamingCode('');
      setIsLoading(false);
    }
  }, [setComponents]);

  const removeComponent = useCallback((id: string) => {
    setComponents((prev) => prev.filter((c) => c.id !== id));
  }, [setComponents]);

  const clearAll = useCallback(() => {
    setComponents([]);
  }, [setComponents]);

  return { components, isLoading, error, streamingCode, persistFailed, generate, removeComponent, clearAll };
}
