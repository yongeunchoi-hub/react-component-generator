import { describe, expect, it } from 'vitest'
import { isGitCommit } from './commit-guard'

describe('isGitCommit', () => {
  it('git commit 명령을 감지한다', () => {
    expect(isGitCommit('git commit -m "feat: x"')).toBe(true)
  })

  it('&& 로 이어진 명령 안의 git commit을 감지한다', () => {
    expect(isGitCommit('git add . && git commit -m "x"')).toBe(true)
  })

  it('세미콜론이나 줄바꿈 뒤의 git commit을 감지한다', () => {
    expect(isGitCommit('git add .; git commit -m x')).toBe(true)
    expect(isGitCommit('git add .\ngit commit -m x')).toBe(true)
  })

  it('git 전역 옵션이 끼어 있어도 감지한다', () => {
    expect(isGitCommit('git -C . commit -m x')).toBe(true)
  })

  it('commit이 아닌 git 명령은 무시한다', () => {
    expect(isGitCommit('git status')).toBe(false)
    expect(isGitCommit('git log --oneline')).toBe(false)
  })

  it('commit이 문자열 인자로만 등장하면 무시한다', () => {
    expect(isGitCommit('echo "git commit"')).toBe(false)
    expect(isGitCommit('git log --grep=commit')).toBe(false)
  })
})
