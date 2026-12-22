import { stripCodeFences, ensureRenderCall } from './generator';
import { withModelFallback } from './fallback';
import { toUserError } from './errors';
import { extractAnthropicText, extractGoogleText, readTextDeltas, toStreamEvents, withIdleTimeout } from './stream';
import { parseGenerateRequest, type ParsedRequest } from './request';
import { isAllowedOrigin } from './origin';

// 우선순위 순서. 앞 모델이 실패하면 다음 모델로 폴백한다.
const GOOGLE_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash'];

const SYSTEM_PROMPT = `You are a React component generator. Generate a single React component based on the user's description.

Rules:
- Use inline styles only (no CSS imports, no CSS modules)
- Do NOT use import statements — React is already available in scope as a global
- Define the component as a function, then call render(<ComponentName />) at the end
- Make the component visually appealing with proper styling
- Use React hooks if needed (e.g., React.useState, React.useEffect)
- The component must be completely self-contained
- Respond with ONLY the code block — no explanations, no markdown fences
- Use descriptive variable names and clean formatting
- For colors, prefer modern palettes (gradients, shadows, etc.)
- Ensure the component is interactive where appropriate (hover states, click handlers, etc.)
- Do NOT use TypeScript syntax — no type annotations, no interfaces, no generics, no "as" casts. Write plain JavaScript only.

Example output format:
const GradientButton = () => {
  const [hovered, setHovered] = React.useState(false);

  return (
    <button
      style={{
        background: hovered
          ? 'linear-gradient(135deg, #667eea, #764ba2)'
          : 'linear-gradient(135deg, #764ba2, #667eea)',
        color: 'white',
        border: 'none',
        padding: '12px 24px',
        borderRadius: '8px',
        fontSize: '16px',
        cursor: 'pointer',
        transition: 'all 0.3s ease',
        transform: hovered ? 'scale(1.05)' : 'scale(1)',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      Click me
    </button>
  );
};

render(<GradientButton />);`;

type Provider = 'anthropic' | 'google';

const ENV_KEYS: Record<Provider, string | undefined> = {
  anthropic: process.env.ANTHROPIC_API_KEY,
  google: process.env.GOOGLE_API_KEY,
};

async function callAnthropic(prompt: string, apiKey: string): Promise<string> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    throw new Error(`Claude API error: ${response.status}`);
  }

  const data = (await response.json()) as {
    content: Array<{ type: string; text?: string }>;
  };

  return data.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('');
}

async function callGoogleModel(prompt: string, apiKey: string, model: string): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 8192 },
    }),
  });

  if (!response.ok) {
    throw new Error(`Gemini API error: ${response.status}`);
  }

  const data = (await response.json()) as {
    candidates: Array<{
      content: { parts: Array<{ text?: string }> };
      finishReason?: string;
    }>;
  };

  const candidate = data.candidates?.[0];
  if (candidate?.finishReason === 'MAX_TOKENS') {
    throw new Error('생성된 코드가 너무 길어 잘렸습니다. 더 간단한 컴포넌트를 요청해주세요.');
  }

  return (
    candidate?.content?.parts
      ?.map((part) => part.text)
      ?.join('') ?? ''
  );
}

async function callGoogle(prompt: string, apiKey: string): Promise<string> {
  return withModelFallback(GOOGLE_MODELS, (model) => callGoogleModel(prompt, apiKey, model));
}

// 스트리밍 호출은 응답 헤더를 받은 시점에 성공/실패가 갈린다. 실패 메시지는 기존과 같이 상태 코드만 담는다.
async function streamAnthropic(
  prompt: string,
  apiKey: string,
  signal: AbortSignal,
): Promise<AsyncGenerator<string>> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 4096,
      stream: true,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok || !response.body) {
    throw new Error(`Claude API error: ${response.status}`);
  }
  return readTextDeltas(response.body, extractAnthropicText);
}

async function streamGoogleModel(
  prompt: string,
  apiKey: string,
  model: string,
  signal: AbortSignal,
): Promise<AsyncGenerator<string>> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`;

  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 8192 },
    }),
  });

  if (!response.ok || !response.body) {
    throw new Error(`Gemini API error: ${response.status}`);
  }
  return readTextDeltas(response.body, extractGoogleText);
}

// 모델 폴백은 스트림이 시작되기 전(연결 실패)에만 적용한다. 일부를 이미 내보낸 뒤에는 되돌릴 수 없다.
function streamGoogle(
  prompt: string,
  apiKey: string,
  signal: AbortSignal,
): Promise<AsyncGenerator<string>> {
  return withModelFallback(GOOGLE_MODELS, (model) => streamGoogleModel(prompt, apiKey, model, signal));
}

// 업스트림이 응답하지 않을 때 연결이 무기한 열려 있지 않도록 하는 상한.
// IDLE은 스트림 전체 시간이 아니라 조각 사이 무응답 시간이다.
const CONNECT_TIMEOUT_MS = 60_000;
const IDLE_TIMEOUT_MS = 60_000;

const NDJSON_HEADERS = {
  'Content-Type': 'application/x-ndjson; charset=utf-8',
  'Cache-Control': 'no-cache',
};

// 이벤트를 한 줄씩 당겨(pull) 내보낸다. 클라이언트가 연결을 끊으면 cancel이 호출되어
// 업스트림 요청을 즉시 abort하고 제너레이터 체인을 닫는다.
function toNdjsonResponse(deltas: AsyncGenerator<string>, abortUpstream: () => void): Response {
  const encoder = new TextEncoder();
  const events = toStreamEvents(deltas);

  let cancelled = false;

  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await events.next();
      // 기다리는 동안 클라이언트가 끊었다면 이미 취소된 스트림에 쓰지 않는다.
      if (cancelled) return;
      if (done) controller.close();
      else controller.enqueue(encoder.encode(JSON.stringify(value) + "\n"));
    },
    async cancel() {
      cancelled = true;
      abortUpstream();
      await events.return(undefined);
    },
  });

  return new Response(body, { headers: NDJSON_HEADERS });
}

function errorResponse(err: unknown): Response {
  const { message, status } = toUserError(err instanceof Error ? err.message : 'Unknown error');
  return Response.json({ error: message }, { status });
}

// /api/generate 와 /api/generate-stream 이 공유하는 요청 검증. 실패하면 응답을 돌려준다.
// 검증 규칙은 순수 함수(request.ts)에 있고, 여기서는 본문 파싱과 응답 변환만 한다.
async function readGenerateRequest(
  req: Request,
): Promise<Extract<ParsedRequest, { ok: true }> | Response> {
  // 본문이 JSON이 아니면 undefined가 되어 검증에서 400으로 거절된다.
  const body = await req.json().catch(() => undefined);
  const parsed = parseGenerateRequest(body, ENV_KEYS);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: parsed.status });
  }
  return parsed;
}

const server = Bun.serve({
  // 같은 네트워크의 다른 기기가 서버 키를 쓰지 못하도록 루프백에만 바인딩한다.
  // vite proxy target(vite.config.ts)도 127.0.0.1이어야 한다. localhost는 ::1로 풀릴 수 있다.
  hostname: '127.0.0.1',
  port: 3002,
  async fetch(req) {
    // 프론트는 vite proxy(same-origin)로만 호출하므로 CORS를 열지 않는다. 대신 다른 사이트의 페이지가
    // 서버 키로 생성을 일으키지 못하도록 로컬 출처가 아닌 Origin은 거부한다.
    if (!isAllowedOrigin(req.headers.get('origin'))) {
      return Response.json({ error: 'Forbidden origin' }, { status: 403 });
    }

    const url = new URL(req.url);

    if (req.method === 'GET' && url.pathname === '/api/config') {
      return Response.json(
        {
          envKeys: {
            anthropic: !!ENV_KEYS.anthropic,
            google: !!ENV_KEYS.google,
          },
        },
      );
    }

    if (req.method === 'POST' && url.pathname === '/api/generate') {
      try {
        const parsed = await readGenerateRequest(req);
        if (parsed instanceof Response) return parsed;
        const { prompt, provider, apiKey } = parsed;

        const text =
          provider === 'google'
            ? await callGoogle(prompt, apiKey)
            : await callAnthropic(prompt, apiKey);

        const code = ensureRenderCall(stripCodeFences(text));

        return Response.json({ code });
      } catch (err) {
        return errorResponse(err);
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/generate-stream') {
      try {
        const parsed = await readGenerateRequest(req);
        if (parsed instanceof Response) return parsed;
        const { prompt, provider, apiKey } = parsed;

        // 클라이언트 연결 종료, 연결 지연, 조각 사이 무응답 중 하나라도 생기면 업스트림 요청을 abort한다.
        const upstream = new AbortController();
        // 본문을 읽는 동안 이미 끊겼다면 이벤트가 다시 오지 않으므로 먼저 확인한다.
        if (req.signal.aborted) upstream.abort();
        else req.signal.addEventListener('abort', () => upstream.abort(), { once: true });
        let connectTimedOut = false;
        const connectTimer = setTimeout(() => {
          connectTimedOut = true;
          upstream.abort();
        }, CONNECT_TIMEOUT_MS);

        let deltas: AsyncGenerator<string>;
        try {
          deltas =
            provider === 'google'
              ? await streamGoogle(prompt, apiKey, upstream.signal)
              : await streamAnthropic(prompt, apiKey, upstream.signal);
        } catch (err) {
          if (connectTimedOut) {
            throw new Error('API 서버 연결이 지연되어 중단했습니다. 잠시 후 다시 시도해주세요.');
          }
          throw err;
        } finally {
          clearTimeout(connectTimer);
        }

        return toNdjsonResponse(
          withIdleTimeout(deltas, IDLE_TIMEOUT_MS, () => upstream.abort()),
          () => upstream.abort(),
        );
      } catch (err) {
        // 스트림이 시작되기 전의 실패는 기존과 같은 JSON 에러로 돌려준다.
        return errorResponse(err);
      }
    }

    return Response.json(
      { error: 'Not found' },
      { status: 404 }
    );
  },
});

console.log(`API server running at http://127.0.0.1:${server.port}`);
