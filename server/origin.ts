// 브라우저가 보낸 Origin이 로컬 개발 출처인지 판별하는 순수 함수.
// 이 서버는 vite proxy(same-origin)로만 호출되므로 CORS를 열지 않는다. 대신 다른 사이트의 페이지가
// text/plain 같은 "단순 요청"으로 서버 키 과금을 일으키지 못하도록 Origin을 검사한다.

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/** Origin 헤더가 없으면(같은 출처 요청, curl 등) 허용하고, 있으면 루프백 http(s) 출처만 허용한다. */
export function isAllowedOrigin(origin: string | null | undefined): boolean {
  if (origin === null || origin === undefined) return true

  let url: URL
  try {
    url = new URL(origin)
  } catch {
    return false
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
  // Origin은 경로 없이 `스킴://호스트[:포트]`만 와야 한다.
  if (url.origin !== origin) return false
  return LOOPBACK_HOSTS.has(url.hostname)
}
