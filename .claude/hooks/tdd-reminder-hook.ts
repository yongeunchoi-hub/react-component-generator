// PreToolUse 훅: .ts/.tsx 를 Write/Edit 하기 직전에 TDD 규칙 리마인더를 에이전트 컨텍스트로 주입한다.
// 차단하지 않고(exit 0) additionalContext 로만 전달한다.
import { buildTddReminder } from './tdd-reminder'

const input = JSON.parse(await Bun.stdin.text())
const reminder = buildTddReminder(input?.tool_input?.file_path)

if (reminder) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        additionalContext: reminder,
      },
    }),
  )
}
