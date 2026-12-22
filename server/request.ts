// /api/generate, /api/generate-stream 요청 본문을 검증하는 순수 함수.
// JSON 파싱은 index.ts에서 하고, 여기서는 파싱된 값(unknown)만 다룬다.

/** 프론트(src/utils/validatePrompt.ts)와 같은 값. 코드 포인트 기준. 서버/프론트가 따로 정의되어 있으니 함께 바꾼다. */
export const MAX_PROMPT_LENGTH = 500

type Provider = 'anthropic' | 'google'

const PROVIDERS: readonly Provider[] = ['anthropic', 'google']

export type ParsedRequest =
  | { ok: true; prompt: string; provider: Provider; apiKey: string }
  | { ok: false; status: number; error: string }

const bad = (error: string): ParsedRequest => ({ ok: false, status: 400, error })

export function parseGenerateRequest(
  body: unknown,
  envKeys: Record<Provider, string | undefined>,
): ParsedRequest {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return bad('Invalid request body')
  }

  const { prompt, apiKey, provider = 'anthropic' } = body as Record<string, unknown>

  if (typeof provider !== 'string' || !PROVIDERS.includes(provider as Provider)) {
    return bad('Invalid provider')
  }
  if (apiKey !== undefined && typeof apiKey !== 'string') {
    return bad('Invalid API key')
  }

  const resolvedKey = apiKey || envKeys[provider as Provider]
  if (!resolvedKey) {
    return bad(
      `API key is required. Set ${provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'GOOGLE_API_KEY'} in .env or enter it manually.`,
    )
  }

  if (prompt === undefined || prompt === '') return bad('Prompt is required')
  if (typeof prompt !== 'string') return bad('Invalid prompt')
  if ([...prompt].length > MAX_PROMPT_LENGTH) {
    return bad(`Prompt must be ${MAX_PROMPT_LENGTH} characters or fewer`)
  }

  return { ok: true, prompt, provider: provider as Provider, apiKey: resolvedKey }
}
