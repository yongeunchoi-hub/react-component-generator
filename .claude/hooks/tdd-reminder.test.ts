import { describe, expect, it } from 'vitest'
import { buildTddReminder } from './tdd-reminder'

describe('buildTddReminder', () => {
  it('.ts 파일이면 TDD 규칙 리마인더를 반환한다', () => {
    expect(buildTddReminder('server/generator.ts')).toContain('tdd.md')
  })

  it('.tsx 파일이면 TDD 규칙 리마인더를 반환한다', () => {
    expect(buildTddReminder('src/components/PromptInput.tsx')).toContain('tdd.md')
  })

  it('Windows 경로도 처리한다', () => {
    expect(buildTddReminder('C:\\proj\\src\\App.tsx')).not.toBeNull()
  })

  it('.ts/.tsx가 아닌 파일은 null을 반환한다', () => {
    expect(buildTddReminder('src/App.css')).toBeNull()
    expect(buildTddReminder('README.md')).toBeNull()
    expect(buildTddReminder('package.json')).toBeNull()
  })

  it('.d.ts 같은 이름 끝 우연 일치는 .ts로 취급하되 .tsx.bak 은 무시한다', () => {
    expect(buildTddReminder('src/a.tsx.bak')).toBeNull()
  })

  it('테스트 파일이면 RED 단계(실패 확인) 리마인더를 반환한다', () => {
    expect(buildTddReminder('server/fallback.test.ts')).toContain('RED')
  })

  it('프로덕션 파일이면 실패하는 테스트가 먼저 있었는지 확인하라고 알린다', () => {
    expect(buildTddReminder('server/fallback.ts')).toContain('실패하는 테스트')
  })

  it('프로덕션 파일 리마인더에 삭제 강제 규칙을 포함한다', () => {
    expect(buildTddReminder('server/fallback.ts')).toContain('삭제')
  })

  it('파일 경로가 없으면 null을 반환한다', () => {
    expect(buildTddReminder(undefined)).toBeNull()
  })
})
