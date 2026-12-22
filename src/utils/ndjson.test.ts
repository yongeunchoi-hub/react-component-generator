import { describe, expect, it } from 'vitest'
import { createNdjsonParser } from './ndjson'

describe('createNdjsonParser', () => {
  it('완결된 줄을 JSON 객체로 돌려준다', () => {
    const parse = createNdjsonParser()
    expect(parse('{"type":"progress","code":"a"}\n')).toEqual([{ type: 'progress', code: 'a' }])
  })

  it('한 청크에 여러 줄이 오면 순서대로 돌려준다', () => {
    const parse = createNdjsonParser()
    expect(parse('{"n":1}\n{"n":2}\n')).toEqual([{ n: 1 }, { n: 2 }])
  })

  it('청크 경계에서 잘린 줄은 다음 청크와 이어 붙인다', () => {
    const parse = createNdjsonParser()
    expect(parse('{"code":"he')).toEqual([])
    expect(parse('llo"}\n')).toEqual([{ code: 'hello' }])
  })

  it('빈 줄은 무시한다', () => {
    const parse = createNdjsonParser()
    expect(parse('\n{"n":1}\n\n')).toEqual([{ n: 1 }])
  })

  it('JSON이 아닌 줄은 건너뛴다', () => {
    const parse = createNdjsonParser()
    expect(parse('garbage\n{"n":1}\n')).toEqual([{ n: 1 }])
  })
})
