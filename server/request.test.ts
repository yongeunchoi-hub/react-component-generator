import { describe, expect, it } from 'vitest'
import { parseGenerateRequest, MAX_PROMPT_LENGTH } from './request'

const noEnvKeys = { anthropic: undefined, google: undefined }

describe('parseGenerateRequest', () => {
  it('유효한 요청이면 prompt, provider, 클라이언트 키를 돌려준다', () => {
    const result = parseGenerateRequest(
      { prompt: '버튼', provider: 'google', apiKey: 'AIza-client' },
      noEnvKeys,
    )

    expect(result).toEqual({ ok: true, prompt: '버튼', provider: 'google', apiKey: 'AIza-client' })
  })

  it('provider를 생략하면 anthropic을 기본값으로 쓴다', () => {
    const result = parseGenerateRequest({ prompt: '버튼', apiKey: 'sk-ant' }, noEnvKeys)

    expect(result).toMatchObject({ ok: true, provider: 'anthropic' })
  })

  it('클라이언트 키가 없으면 서버 환경변수 키로 대체한다', () => {
    const result = parseGenerateRequest(
      { prompt: '버튼', provider: 'google' },
      { anthropic: undefined, google: 'AIza-env' },
    )

    expect(result).toMatchObject({ ok: true, apiKey: 'AIza-env' })
  })

  it('키가 어디에도 없으면 anthropic 안내와 함께 400을 돌려준다', () => {
    const result = parseGenerateRequest({ prompt: '버튼', provider: 'anthropic' }, noEnvKeys)

    expect(result).toEqual({
      ok: false,
      status: 400,
      error: 'API key is required. Set ANTHROPIC_API_KEY in .env or enter it manually.',
    })
  })

  it('google 키가 없으면 GOOGLE_API_KEY 안내와 함께 400을 돌려준다', () => {
    const result = parseGenerateRequest({ prompt: '버튼', provider: 'google' }, noEnvKeys)

    expect(result).toMatchObject({
      ok: false,
      status: 400,
      error: 'API key is required. Set GOOGLE_API_KEY in .env or enter it manually.',
    })
  })

  it('prompt가 비어 있으면 400을 돌려준다', () => {
    const result = parseGenerateRequest({ prompt: '', apiKey: 'k' }, noEnvKeys)

    expect(result).toEqual({ ok: false, status: 400, error: 'Prompt is required' })
  })

  it('prompt가 문자열이 아니면 400을 돌려준다', () => {
    const result = parseGenerateRequest({ prompt: { a: 1 }, apiKey: 'k' }, noEnvKeys)

    expect(result).toMatchObject({ ok: false, status: 400 })
  })

  it(`prompt가 ${MAX_PROMPT_LENGTH}자를 넘으면 400을 돌려준다`, () => {
    const result = parseGenerateRequest(
      { prompt: 'a'.repeat(MAX_PROMPT_LENGTH + 1), apiKey: 'k' },
      noEnvKeys,
    )

    expect(result).toMatchObject({ ok: false, status: 400 })
  })

  it(`prompt가 정확히 ${MAX_PROMPT_LENGTH}자면 허용한다`, () => {
    const result = parseGenerateRequest(
      { prompt: 'a'.repeat(MAX_PROMPT_LENGTH), apiKey: 'k' },
      noEnvKeys,
    )

    expect(result).toMatchObject({ ok: true })
  })

  it('prompt 길이는 코드 포인트 기준으로 센다', () => {
    const result = parseGenerateRequest(
      { prompt: '😀'.repeat(MAX_PROMPT_LENGTH), apiKey: 'k' },
      noEnvKeys,
    )

    expect(result).toMatchObject({ ok: true })
  })

  it('알 수 없는 provider는 400을 돌려준다', () => {
    const result = parseGenerateRequest({ prompt: '버튼', provider: 'evil', apiKey: 'k' }, noEnvKeys)

    expect(result).toMatchObject({ ok: false, status: 400 })
  })

  it('apiKey가 문자열이 아니면 400을 돌려준다', () => {
    const result = parseGenerateRequest({ prompt: '버튼', apiKey: 123 }, noEnvKeys)

    expect(result).toMatchObject({ ok: false, status: 400 })
  })

  it('본문이 객체가 아니면 400을 돌려준다', () => {
    expect(parseGenerateRequest(undefined, noEnvKeys)).toMatchObject({ ok: false, status: 400 })
    expect(parseGenerateRequest(null, noEnvKeys)).toMatchObject({ ok: false, status: 400 })
    expect(parseGenerateRequest('prompt', noEnvKeys)).toMatchObject({ ok: false, status: 400 })
    expect(parseGenerateRequest([], noEnvKeys)).toMatchObject({ ok: false, status: 400 })
  })

  it('provider가 null이면 400을 돌려준다', () => {
    const result = parseGenerateRequest({ prompt: '버튼', provider: null, apiKey: 'k' }, noEnvKeys)

    expect(result).toMatchObject({ ok: false, status: 400 })
  })

  it('apiKey가 빈 문자열이면 서버 환경변수 키로 대체한다', () => {
    const result = parseGenerateRequest(
      { prompt: '버튼', provider: 'google', apiKey: '' },
      { anthropic: undefined, google: 'AIza-env' },
    )

    expect(result).toMatchObject({ ok: true, apiKey: 'AIza-env' })
  })

  it('키와 prompt가 모두 없으면 키 오류를 먼저 돌려준다', () => {
    const result = parseGenerateRequest({ provider: 'google' }, noEnvKeys)

    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('API key is required') })
  })
})
