# AGENTS.md

## Operational Commands

패키지 매니저는 bun 고정이다 (bun.lock, 서버가 Bun.serve 사용). npm/yarn/pnpm 사용 금지.

- 개발 서버(API + Vite 동시): `bun run dev`
- 전체 테스트: `bun run test` (vitest run, jsdom 환경)
- 단일 파일 테스트: `bunx vitest run server/fallback.test.ts`
- 린트: `bun run lint`
- 타입 검사 + 빌드: `bun run build` (`tsc -b && vite build`)

`bun test`를 직접 실행하지 마라. 테스트 러너는 vitest이며 설정은 vite.config.ts:16-21 에 있다. `src/**`와 `server/**` 테스트가 모두 같은 jsdom 환경에서 돌아간다.

## Golden Rules

### Immutable

- API 키 값을 클라이언트 응답에 절대 포함하지 마라. `/api/config`는 키 존재 여부(`!!ENV_KEYS.x`)만 boolean으로 반환한다 (server/index.ts:264). 키 값, 키가 들어간 URL을 응답/에러 메시지에 넣지 마라.
- 브라우저에서 API 키는 `sessionStorage`에만 저장한다 (src/App.tsx 의 `usePersistentState` 호출, `storage: 'session'`). 생성된 AI 코드가 react-live로 같은 페이지에서 실행되므로 `localStorage`에 키를 두지 마라.
- 서버 포트 3002는 두 곳에 있다: server/index.ts:254 와 vite.config.ts:11 의 proxy target. 하나만 바꾸면 프론트가 API에 닿지 않는다. 항상 함께 수정한다. 서버는 `hostname: '127.0.0.1'`(server/index.ts:253)에만 바인딩하므로 proxy target도 `http://127.0.0.1:3002`여야 한다(`localhost`는 `::1`로 풀려 실패할 수 있다).
- 서버를 `0.0.0.0`에 바인딩하거나 CORS(`Access-Control-Allow-Origin`)를 열지 마라. 서버 `.env` 키가 같은 네트워크의 기기나 다른 사이트의 페이지에서 소모될 수 있다. 로컬이 아닌 `Origin`은 `isAllowedOrigin`(server/origin.ts)이 403으로 거부한다. 상세는 server/AGENTS.md의 Security Boundary 참고.
- `.env`는 커밋하지 마라 (.gitignore에서 제외 중). 키를 코드에 하드코딩하지 마라.
- 민감 파일(`.env*`, `*credential*`, `*secret*`, `*.pem`, `*.key`, `.ssh/`, `.aws/`, `.npmrc` 등)은 읽거나 수정하거나 접근하지 마라. `.claude/settings.json`의 `permissions.deny`가 이를 차단한다. Read뿐 아니라 `cat`, `Get-Content`, `grep`, `printenv` 등 셸 우회도 금지다. 이 deny 규칙을 완화·삭제하지 마라. 키 설정 여부가 필요하면 `/api/config`의 boolean만 확인하고, 사용자가 붙여넣은 키 값도 코드·로그·커밋에 옮기지 마라.

### Do's and Don'ts

- Do: 미리보기는 react-live `noInline` 모드를 유지한다 (src/components/LivePreview.tsx:14). 이 모드는 코드 끝의 `render(<X />)` 호출이 있어야 렌더한다. 이 전제는 서버 정규화(server/AGENTS.md 참고)가 보장한다.
- Do: 서버와 프론트가 공유하는 타입(`Provider` 등)은 변경 시 양쪽을 함께 확인한다. 현재 서버(server/index.ts:55, server/request.ts)와 프론트(src/types/index.ts:1)에 각각 따로 정의되어 있어 자동 동기화되지 않는다.
- Do: 코드 생성/수정 작업을 마치면 사용자에게 보고하기 전에 `evaluator` 서브 에이전트(.claude/agents/evaluator.md)를 호출한다. 이 에이전트는 코드가 틀렸다고 가정하는 읽기 전용 적대적 리뷰어다. 변경 파일 목록과 요구사항을 프롬프트로 넘기고, 치명/중요 지적은 수정 후 재검증하거나 근거와 함께 반박한 뒤 보고한다. 결과를 숨기거나 건너뛰지 마라.
- Don't: 생성된 컴포넌트 코드를 `dangerouslySetInnerHTML`이나 iframe 우회로 렌더하지 마라. 렌더 경로는 react-live 하나뿐이다.
- Don't: 프론트에서 외부 AI API를 직접 호출하지 마라. 모든 호출은 `/api/generate-stream` 프록시를 거친다 (src/hooks/useComponentGenerator.ts:93).

### Test Boundary

- 테스트가 있는 영역: `server/generator.ts`, `server/fallback.ts`, `server/stream.ts`, `server/request.ts`, `server/errors.ts`, `server/origin.ts`, `src/components/PromptInput.tsx`, `src/hooks/useComponentGenerator.ts`, `src/utils/ndjson.ts`, `src/App.tsx`(App.test.tsx).
- 테스트가 없는 영역: `server/index.ts`(Bun.serve 부수효과 포함), `ComponentCard`, `LivePreview`, `StreamingCard`(App 테스트로만 간접 검증).
- 새 로직은 가능하면 테스트 가능한 순수 모듈로 분리하고 index.ts에는 배선만 둔다 (server/generator.ts:1-2 에 같은 의도가 명시되어 있다).

## Project Context

프롬프트로 React 컴포넌트를 생성하고 실시간 미리보기와 코드를 보여주는 도구.

Tech Stack: React 19, TypeScript, Vite, Bun, react-live, vitest, Anthropic/Gemini API.

## Standards and References

- 설치/실행/기능 설명은 README.md 참고.
- 커밋 메시지: `type: 한국어 요약` (type은 feat, fix, refactor, chore). 상세는 `.claude/skills/commit/SKILL.md`.
- 기존 스타일(스타일시트는 src/App.css 한 파일, 클래스명 기반)을 따른다. CSS 모듈이나 별도 UI 라이브러리를 새로 도입하지 마라.

## Maintenance Policy

이 문서의 규칙과 코드가 어긋나면(예: 포트, 파일 경로, 라인 근거가 바뀐 경우) 작업을 마치기 전에 AGENTS.md 업데이트를 제안하라.
