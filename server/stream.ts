// 프로바이더의 SSE 스트림을 해석하는 순수 함수들. 부수효과가 없어 단위 테스트가 가능하다.
import { stripCodeFences, ensureRenderCall } from './generator';
import { toUserError } from './errors';

/**
 * SSE 청크를 받아 완결된 `data:` 줄의 페이로드 목록을 돌려주는 파서를 만든다.
 * 청크 경계에서 잘린 줄은 내부 버퍼에 남겨 두었다가 다음 청크와 이어 붙인다.
 */
export function createSseParser(): (chunk: string) => string[] {
  let buffer = '';

  return (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    const payloads: string[] = [];
    for (const rawLine of lines) {
      const line = rawLine.replace(/\r$/, '');
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trimStart();
      if (payload === '[DONE]') continue;
      payloads.push(payload);
    }
    return payloads;
  };
}

function parseJson(payload: string): unknown {
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

/** Anthropic 스트림 이벤트에서 텍스트 조각을 꺼낸다. 텍스트가 없는 이벤트는 빈 문자열. */
export function extractAnthropicText(payload: string): string {
  const event = parseJson(payload) as {
    type?: string;
    error?: { type?: string };
    delta?: { type?: string; text?: string; stop_reason?: string };
  } | null;

  if (event?.type === 'error') {
    // errors.ts의 503/429 매핑이 동작하도록 상태 코드를 메시지에 담는다.
    const status =
      event.error?.type === 'overloaded_error' ? ': 503'
      : event.error?.type === 'rate_limit_error' ? ': 429'
      : '';
    throw new Error(`Claude API stream error${status}`);
  }
  if (event?.type === 'message_delta' && event.delta?.stop_reason === 'max_tokens') {
    throw new Error('생성된 코드가 너무 길어 잘렸습니다. 더 간단한 컴포넌트를 요청해주세요.');
  }
  if (event?.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
    return event.delta.text ?? '';
  }
  return '';
}

/** Gemini 스트림 청크에서 텍스트 조각을 꺼낸다. 출력 한도로 잘렸으면 에러를 던진다. */
export function extractGoogleText(payload: string): string {
  const data = parseJson(payload) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      finishReason?: string;
    }>;
  } | null;

  const candidate = data?.candidates?.[0];
  if (candidate?.finishReason === 'MAX_TOKENS') {
    throw new Error('생성된 코드가 너무 길어 잘렸습니다. 더 간단한 컴포넌트를 요청해주세요.');
  }
  return candidate?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
}

/** SSE 응답 본문을 읽어 프로바이더별 추출 함수가 꺼낸 텍스트 조각을 순서대로 내보낸다. */
export async function* readTextDeltas(
  body: ReadableStream<Uint8Array>,
  extract: (payload: string) => string,
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parse = createSseParser();

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      for (const payload of parse(decoder.decode(value, { stream: true }))) {
        const text = extract(payload);
        if (text) yield text;
      }
    }

    // 마지막 줄이 개행 없이 끝났을 수 있으므로 남은 버퍼를 비운다.
    for (const payload of parse(decoder.decode() + '\n')) {
      const text = extract(payload);
      if (text) yield text;
    }
  } finally {
    // 소비자가 중간에 멈추거나 에러가 나면 업스트림 연결을 닫아 불필요한 토큰 소모를 막는다.
    await reader.cancel().catch(() => {});
  }
}

export type StreamEvent =
  | { type: 'progress'; code: string }
  | { type: 'done'; code: string }
  | { type: 'error'; error: string };

/**
 * 텍스트 조각을 누적하며 클라이언트로 보낼 이벤트로 바꾼다.
 * progress는 정규화한 누적 코드, done은 render 호출까지 보장한 최종 코드다.
 */
export async function* toStreamEvents(deltas: AsyncIterable<string>): AsyncGenerator<StreamEvent> {
  let text = '';
  try {
    for await (const delta of deltas) {
      text += delta;
      yield { type: 'progress', code: stripCodeFences(text) };
    }

    const code = ensureRenderCall(stripCodeFences(text));
    if (!code) {
      yield { type: 'error', error: '생성된 코드가 비어 있습니다. 다시 시도해주세요.' };
      return;
    }
    yield { type: 'done', code };
  } catch (err) {
    yield { type: 'error', error: toUserError(err instanceof Error ? err.message : 'Unknown error').message };
  }
}

/**
 * 조각 사이 무응답이 ms를 넘으면 에러를 던진다. 스트림 전체 시간이 아니라 "마지막 조각 이후" 시간만 잰다.
 * 타임아웃 시 onTimeout을 호출해 호출자가 업스트림 요청을 중단(abort)하게 한다.
 */
export async function* withIdleTimeout(
  source: AsyncIterable<string>,
  ms: number,
  onTimeout: () => void,
): AsyncGenerator<string> {
  const iterator = source[Symbol.asyncIterator]();
  try {
    for (;;) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          onTimeout();
          reject(new Error('응답이 지연되어 생성을 중단했습니다. 다시 시도해주세요.'));
        }, ms);
      });

      let result: IteratorResult<string>;
      try {
        result = await Promise.race([iterator.next(), timeout]);
      } finally {
        clearTimeout(timer);
      }

      if (result.done) return;
      yield result.value;
    }
  } finally {
    // 멈춘 next()가 있으면 return()이 그 뒤에 큐잉되므로 기다리지 않는다. 정리는 onTimeout의 abort가 맡는다.
    void iterator.return?.(undefined)?.catch?.(() => {});
  }
}
