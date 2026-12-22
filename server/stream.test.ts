import { describe, expect, it } from 'vitest'
import { createSseParser, extractAnthropicText, extractGoogleText, readTextDeltas, toStreamEvents, withIdleTimeout } from './stream'

const bodyOf = (...chunks: string[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder()
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })

const collect = async (iterable: AsyncIterable<string>) => {
  const out: string[] = []
  for await (const text of iterable) out.push(text)
  return out
}

describe('readTextDeltas', () => {
  it('SSE 본문에서 텍스트 조각을 순서대로 꺼낸다', async () => {
    const body = bodyOf('data: {"t":"a"}\n\ndata: {"t":"b"}\n\n')
    const extract = (payload: string) => JSON.parse(payload).t as string

    expect(await collect(readTextDeltas(body, extract))).toEqual(['a', 'b'])
  })

  it('청크 경계에서 잘린 이벤트도 이어 붙여 해석한다', async () => {
    const body = bodyOf('data: {"t":"he', 'llo"}\n\n')
    const extract = (payload: string) => JSON.parse(payload).t as string

    expect(await collect(readTextDeltas(body, extract))).toEqual(['hello'])
  })

  it('빈 문자열 조각은 건너뛴다', async () => {
    const body = bodyOf('data: {"t":""}\n\ndata: {"t":"x"}\n\n')
    const extract = (payload: string) => JSON.parse(payload).t as string

    expect(await collect(readTextDeltas(body, extract))).toEqual(['x'])
  })

  it('마지막 이벤트가 개행 없이 끝나도 텍스트를 내보낸다', async () => {
    const body = bodyOf('data: {"t":"a"}\n\ndata: {"t":"last"}')
    const extract = (payload: string) => JSON.parse(payload).t as string

    expect(await collect(readTextDeltas(body, extract))).toEqual(['a', 'last'])
  })

  it('소비자가 중간에 멈추면 업스트림 본문 읽기를 취소한다', async () => {
    let cancelled = false
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: {"t":"a"}\n\n'))
      },
      cancel() {
        cancelled = true
      },
    })
    const extract = (payload: string) => JSON.parse(payload).t as string

    const deltas = readTextDeltas(body, extract)
    await deltas.next()
    await deltas.return(undefined)

    expect(cancelled).toBe(true)
  })

  it('추출 함수가 던진 에러는 호출자에게 전달한다', async () => {
    const body = bodyOf('data: {"t":"x"}\n\n')
    const extract = () => {
      throw new Error('boom')
    }

    await expect(collect(readTextDeltas(body, extract))).rejects.toThrow('boom')
  })
})

describe('createSseParser', () => {
  it('완결된 data 줄의 페이로드를 돌려준다', () => {
    const parse = createSseParser()
    expect(parse('data: {"a":1}\n\n')).toEqual(['{"a":1}'])
  })

  it('여러 이벤트가 한 청크에 오면 순서대로 돌려준다', () => {
    const parse = createSseParser()
    expect(parse('data: one\n\ndata: two\n\n')).toEqual(['one', 'two'])
  })

  it('청크 경계에서 잘린 줄은 다음 청크와 이어 붙인다', () => {
    const parse = createSseParser()
    expect(parse('data: {"te')).toEqual([])
    expect(parse('xt":"hi"}\n\n')).toEqual(['{"text":"hi"}'])
  })

  it('CRLF 줄바꿈도 처리한다', () => {
    const parse = createSseParser()
    expect(parse('data: x\r\n\r\n')).toEqual(['x'])
  })

  it('data가 아닌 줄(event:, 주석)은 무시한다', () => {
    const parse = createSseParser()
    expect(parse('event: content_block_delta\ndata: y\n\n: ping\n\n')).toEqual(['y'])
  })

  it('[DONE] 표식은 페이로드로 돌려주지 않는다', () => {
    const parse = createSseParser()
    expect(parse('data: [DONE]\n\n')).toEqual([])
  })
})

describe('extractAnthropicText', () => {
  it('content_block_delta의 text_delta 텍스트를 꺼낸다', () => {
    const payload = JSON.stringify({
      type: 'content_block_delta',
      delta: { type: 'text_delta', text: 'const A' },
    })
    expect(extractAnthropicText(payload)).toBe('const A')
  })

  it('텍스트가 없는 이벤트는 빈 문자열을 돌려준다', () => {
    expect(extractAnthropicText(JSON.stringify({ type: 'message_start' }))).toBe('')
  })

  it('JSON이 아닌 페이로드는 빈 문자열을 돌려준다', () => {
    expect(extractAnthropicText('not json')).toBe('')
  })

  it('overloaded_error 이벤트는 503 상태 코드가 담긴 에러로 던진다', () => {
    const payload = JSON.stringify({ type: 'error', error: { type: 'overloaded_error' } })
    expect(() => extractAnthropicText(payload)).toThrow('Claude API stream error: 503')
  })

  it('rate_limit_error 이벤트는 429 상태 코드가 담긴 에러로 던진다', () => {
    const payload = JSON.stringify({ type: 'error', error: { type: 'rate_limit_error' } })
    expect(() => extractAnthropicText(payload)).toThrow('Claude API stream error: 429')
  })

  it('그 외 error 이벤트는 상태 코드 없이 에러를 던진다', () => {
    const payload = JSON.stringify({ type: 'error', error: { type: 'api_error' } })
    expect(() => extractAnthropicText(payload)).toThrow(/^Claude API stream error$/)
  })

  it('stop_reason이 max_tokens면 잘림 에러를 던진다', () => {
    const payload = JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'max_tokens' } })
    expect(() => extractAnthropicText(payload)).toThrow('너무 길어')
  })
})

describe('toStreamEvents', () => {
  async function* deltas(...texts: string[]) {
    for (const text of texts) yield text
  }

  const collectEvents = async (iterable: AsyncIterable<unknown>) => {
    const out: unknown[] = []
    for await (const event of iterable) out.push(event)
    return out
  }

  it('조각마다 누적 코드를 progress로 내보낸다', async () => {
    const events = await collectEvents(toStreamEvents(deltas('const A', ' = 1;')))

    expect(events.slice(0, 2)).toEqual([
      { type: 'progress', code: 'const A' },
      { type: 'progress', code: 'const A = 1;' },
    ])
  })

  it('progress 코드에서는 코드펜스를 제거한다', async () => {
    const events = await collectEvents(toStreamEvents(deltas('```jsx\nconst A = 1;')))

    expect(events[0]).toEqual({ type: 'progress', code: 'const A = 1;' })
  })

  it('끝나면 render 호출을 보장한 최종 코드를 done으로 내보낸다', async () => {
    const events = await collectEvents(toStreamEvents(deltas('const App = () => null;')))

    expect(events.at(-1)).toEqual({
      type: 'done',
      code: 'const App = () => null;\n\nrender(<App />);',
    })
  })

  it('결과가 비어 있으면 done 대신 error를 내보낸다', async () => {
    const events = await collectEvents(toStreamEvents(deltas('  \n')))

    expect(events.at(-1)).toMatchObject({ type: 'error' })
    expect(events.some((event) => (event as { type: string }).type === 'done')).toBe(false)
  })

  it('조각을 읽다 에러가 나면 사용자 안내 문구로 바꿔 error를 내보낸다', async () => {
    async function* failing() {
      yield 'const A'
      throw new Error('Gemini API error: 503')
    }

    const events = await collectEvents(toStreamEvents(failing()))

    expect(events.at(-1)).toEqual({
      type: 'error',
      error: 'API 서버가 일시적으로 과부하 상태입니다. 잠시 후 다시 시도해주세요.',
    })
  })
})

describe('extractGoogleText', () => {
  it('candidates의 parts 텍스트를 이어 붙여 꺼낸다', () => {
    const payload = JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'foo' }, { text: 'bar' }] } }],
    })
    expect(extractGoogleText(payload)).toBe('foobar')
  })

  it('candidates가 없으면 빈 문자열을 돌려준다', () => {
    expect(extractGoogleText(JSON.stringify({}))).toBe('')
  })

  it('finishReason이 MAX_TOKENS면 잘림 에러를 던진다', () => {
    const payload = JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'x' }] }, finishReason: 'MAX_TOKENS' }],
    })
    expect(() => extractGoogleText(payload)).toThrow('너무 길어')
  })

  it('JSON이 아닌 페이로드는 빈 문자열을 돌려준다', () => {
    expect(extractGoogleText('oops')).toBe('')
  })
})

describe('withIdleTimeout', () => {
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  async function* spaced(gapMs: number, ...texts: string[]) {
    for (const text of texts) {
      await sleep(gapMs)
      yield text
    }
  }

  async function* stalled() {
    yield 'first'
    await new Promise(() => {}) // 영원히 응답 없음
  }

  const drain = async (iterable: AsyncIterable<string>) => {
    const out: string[] = []
    for await (const text of iterable) out.push(text)
    return out
  }

  it('조각이 제때 오면 그대로 전달한다', async () => {
    const result = await drain(withIdleTimeout(spaced(5, 'a', 'b'), 200, () => {}))

    expect(result).toEqual(['a', 'b'])
  })

  it('전체 시간이 길어도 조각 사이 간격이 짧으면 끊지 않는다', async () => {
    const result = await drain(
      withIdleTimeout(spaced(25, 'a', 'b', 'c', 'd'), 60, () => {}),
    )

    expect(result).toEqual(['a', 'b', 'c', 'd'])
  })

  it('조각이 멈추면 지연 안내 에러를 던진다', async () => {
    await expect(drain(withIdleTimeout(stalled(), 30, () => {}))).rejects.toThrow('지연')
  })

  it('타임아웃이 나면 onTimeout을 호출해 업스트림을 끊게 한다', async () => {
    let called = 0
    await drain(withIdleTimeout(stalled(), 30, () => called++)).catch(() => {})

    expect(called).toBe(1)
  })

  it('정상 종료 뒤에는 onTimeout을 호출하지 않는다', async () => {
    let called = 0
    await drain(withIdleTimeout(spaced(1, 'a'), 30, () => called++))
    await sleep(60)

    expect(called).toBe(0)
  })
})
