// 명령 시작(줄 처음, &&, ||, ;, |) 위치의 `git [전역옵션...] commit` 만 감지한다.
const GIT_COMMIT = /(?:^|&&|\|\||[;|\n])\s*git(?:\s+-\S+(?:\s+[^-\s]\S*)?)*\s+commit\b/

export function isGitCommit(command: string): boolean {
  return GIT_COMMIT.test(command)
}
