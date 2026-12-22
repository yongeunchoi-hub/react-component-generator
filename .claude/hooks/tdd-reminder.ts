const TS_FILE = /\.tsx?$/
const TEST_FILE = /\.test\.tsx?$/

const TEST_REMINDER =
  '[TDD 리마인더] .claude/rules/tdd.md 는 Rigid 규칙이다. 테스트 파일을 작성/수정 중이다. ' +
  '하나의 동작 = 하나의 테스트로 쓰고, 작성 후 반드시 실행해 RED(실패 이유가 "기능 미구현")를 확인하라. ' +
  'import 오류나 오타로 인한 실패는 RED가 아니다. 처음부터 통과하는 테스트는 아무것도 증명하지 못한다.'

const PROD_REMINDER =
  '[TDD 리마인더] .claude/rules/tdd.md 는 Rigid 규칙이다. .ts/.tsx 코드를 생성/수정하려 한다. ' +
  '이 변경을 요구하는 실패하는 테스트를 먼저 작성하고 실행해 RED를 확인했는가? ' +
  '확인하지 않았다면 이 수정을 멈추고 테스트부터 작성하라. ' +
  '테스트보다 프로덕션 코드를 먼저 썼다면 그 코드를 삭제하고 RED부터 다시 시작하라(참고용 보관 금지). ' +
  'GREEN은 최소 코드만, 새 동작은 REFACTOR가 아니라 RED부터 시작한다. ' +
  '(타입 정의, 설정 파일, 로직 없는 순수 UI/CSS는 TDD 면제)'

export function buildTddReminder(filePath: string | undefined): string | null {
  if (!filePath || !TS_FILE.test(filePath)) return null
  return TEST_FILE.test(filePath) ? TEST_REMINDER : PROD_REMINDER
}
