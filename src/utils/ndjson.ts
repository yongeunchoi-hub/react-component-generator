// 서버가 줄 단위 JSON(NDJSON)으로 보내는 스트림 이벤트를 해석한다.
// 청크 경계에서 잘린 줄은 버퍼에 남겨 두었다가 다음 청크와 이어 붙인다.
export function createNdjsonParser(): (chunk: string) => unknown[] {
  let buffer = ''

  return (chunk) => {
    buffer += chunk
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''

    const events: unknown[] = []
    for (const line of lines) {
      if (!line.trim()) continue
      try {
        events.push(JSON.parse(line))
      } catch {
        // 해석할 수 없는 줄은 건너뛴다.
      }
    }
    return events
  }
}
