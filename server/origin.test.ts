import { describe, expect, it } from 'vitest'
import { isAllowedOrigin } from './origin'

describe('isAllowedOrigin', () => {
  it('Origin 헤더가 없으면 허용한다 (같은 출처 요청, curl 등)', () => {
    expect(isAllowedOrigin(null)).toBe(true)
    expect(isAllowedOrigin(undefined)).toBe(true)
  })

  it('localhost 출처를 허용한다', () => {
    expect(isAllowedOrigin('http://localhost:5173')).toBe(true)
  })

  it('포트가 달라도 localhost면 허용한다', () => {
    expect(isAllowedOrigin('http://localhost:5174')).toBe(true)
    expect(isAllowedOrigin('http://localhost')).toBe(true)
  })

  it('127.0.0.1 출처를 허용한다', () => {
    expect(isAllowedOrigin('http://127.0.0.1:5173')).toBe(true)
  })

  it('IPv6 루프백 출처를 허용한다', () => {
    expect(isAllowedOrigin('http://[::1]:5173')).toBe(true)
  })

  it('외부 사이트 출처는 거부한다', () => {
    expect(isAllowedOrigin('https://evil.com')).toBe(false)
    expect(isAllowedOrigin('http://evil.com:5173')).toBe(false)
  })

  it('localhost를 하위 도메인이나 접두어로 흉내 낸 출처는 거부한다', () => {
    expect(isAllowedOrigin('http://localhost.evil.com')).toBe(false)
    expect(isAllowedOrigin('http://127.0.0.1.evil.com')).toBe(false)
    expect(isAllowedOrigin('http://evil.com/localhost')).toBe(false)
  })

  it('"null" 출처(샌드박스 iframe, file://)는 거부한다', () => {
    expect(isAllowedOrigin('null')).toBe(false)
  })

  it('URL이 아닌 값은 거부한다', () => {
    expect(isAllowedOrigin('not a url')).toBe(false)
    expect(isAllowedOrigin('')).toBe(false)
  })

  it('http/https가 아닌 스킴은 거부한다', () => {
    expect(isAllowedOrigin('ftp://localhost:5173')).toBe(false)
    expect(isAllowedOrigin('chrome-extension://localhost')).toBe(false)
  })

  it('userinfo로 localhost를 위장한 출처는 거부한다', () => {
    expect(isAllowedOrigin('http://localhost@evil.com')).toBe(false)
    expect(isAllowedOrigin('http://localhost:5173@evil.com')).toBe(false)
  })

  it('루프백이 아닌 주소 표기는 거부한다', () => {
    expect(isAllowedOrigin('http://127.1')).toBe(false)
    expect(isAllowedOrigin('http://0.0.0.0')).toBe(false)
  })

  it('경로나 후행 슬래시가 붙은 값은 거부한다', () => {
    expect(isAllowedOrigin('http://localhost/')).toBe(false)
    expect(isAllowedOrigin('http://localhost:5173/path')).toBe(false)
  })

  it('https localhost 출처도 허용한다', () => {
    expect(isAllowedOrigin('https://localhost:5173')).toBe(true)
  })
})
