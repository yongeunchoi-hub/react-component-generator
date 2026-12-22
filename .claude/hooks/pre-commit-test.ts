// PreToolUse 훅: git commit 직전에 전체 테스트를 실행하고, 하나라도 실패하면 exit 2로 차단한다.
import { isGitCommit } from './commit-guard'

const input = JSON.parse(await Bun.stdin.text())
const command: string = input?.tool_input?.command ?? ''

if (!isGitCommit(command)) process.exit(0)

const proc = Bun.spawnSync(['bun', 'run', 'test'], {
  cwd: input.cwd ?? process.cwd(),
  stdout: 'pipe',
  stderr: 'pipe',
})

if (proc.exitCode === 0) process.exit(0)

const tail = (proc.stdout.toString() + proc.stderr.toString()).split('\n').slice(-40).join('\n')
console.error(`테스트가 실패하여 커밋을 차단했습니다. 테스트를 고친 뒤 다시 커밋하세요.\n\n${tail}`)
process.exit(2)
