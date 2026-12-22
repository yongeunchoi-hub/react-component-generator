import { describe, expect, it } from 'vitest'
import { toUserError } from './errors'

describe('toUserError', () => {
  it('503이 포함된 메시지는 과부하 안내와 503 상태로 바꾼다', () => {
    expect(toUserError('Gemini API error: 503')).toEqual({
      message: 'API 서버가 일시적으로 과부하 상태입니다. 잠시 후 다시 시도해주세요.',
      status: 503,
    })
  })

  it('429가 포함된 메시지는 요청 과다 안내와 429 상태로 바꾼다', () => {
    expect(toUserError('Claude API error: 429')).toEqual({
      message: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.',
      status: 429,
    })
  })

  it('그 외 메시지는 그대로 두고 500 상태로 돌려준다', () => {
    expect(toUserError('생성된 코드가 너무 길어 잘렸습니다.')).toEqual({
      message: '생성된 코드가 너무 길어 잘렸습니다.',
      status: 500,
    })
  })
})
