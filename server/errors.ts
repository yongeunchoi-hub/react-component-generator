// 프로바이더 에러 메시지를 사용자 안내 문구와 HTTP 상태로 바꾼다.
// 상태 코드 숫자가 메시지에 들어 있어야 매핑되므로, 프로바이더 에러 메시지에서 숫자를 빼지 마라.
export function toUserError(message: string): { message: string; status: number } {
  if (message.includes('503')) {
    return { message: 'API 서버가 일시적으로 과부하 상태입니다. 잠시 후 다시 시도해주세요.', status: 503 }
  }
  if (message.includes('429')) {
    return { message: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.', status: 429 }
  }
  return { message, status: 500 }
}
