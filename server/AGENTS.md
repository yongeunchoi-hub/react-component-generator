# server/AGENTS.md

## Module Context

Bun 런타임에서 도는 AI API 프록시. `index.ts`가 HTTP 배선을 맡고, 나머지는 부수효과 없는 순수 모듈이다.

- `generator.ts`: 응답 정규화(`stripCodeFences`, `ensureRenderCall`)
- `fallback.ts`: 모델 폴백
- `request.ts`: 요청 본문 검증(`parseGenerateRequest`, `MAX_PROMPT_LENGTH`)
- `stream.ts`: SSE 파싱, 프로바이더별 텍스트 추출, 스트림 이벤트 변환(`toStreamEvents`), 무응답 타임아웃(`withIdleTimeout`)
- `errors.ts`: 프로바이더 에러 메시지를 사용자 안내와 HTTP 상태로 변환(`toUserError`)
- `origin.ts`: 요청 Origin이 로컬 출처인지 판별(`isAllowedOrigin`)

엔드포인트는 둘이다. `POST /api/generate`는 완성된 코드를 JSON 한 번으로, `POST /api/generate-stream`은 NDJSON 이벤트 스트림(`progress`, `done`, `error`)으로 돌려준다. 프론트는 스트림 쪽만 쓴다 (src/hooks/useComponentGenerator.ts:93).

## Tech Stack and Constraints

- Bun 전용 API(`Bun.serve`, `process.env`)는 `index.ts`에만 둔다. 순수 모듈에는 Bun/Node 전용 API를 넣지 마라. vitest(jsdom)에서 import 가능해야 한다.
- 외부 HTTP 클라이언트 라이브러리를 추가하지 마라. 기존처럼 전역 `fetch`를 쓴다 (index.ts:63, 95, 138, 169).
- 공식 SDK 없이 REST를 직접 호출하는 구조다. 새 프로바이더도 같은 방식(`callX`/`streamX` 함수 + `Provider` 유니온 확장)으로 추가한다.

## Implementation Patterns

- CORS를 열지 않는다. 프론트는 vite proxy(same-origin)로만 호출한다. 모든 요청은 `isAllowedOrigin`(origin.ts)을 먼저 통과해야 하고(index.ts:258), 로컬 출처가 아닌 `Origin`은 403이다. 새 라우트도 이 검사 뒤에 둔다. `Access-Control-*` 헤더를 추가하지 마라. 헤더만 막으면 `text/plain` 단순 요청은 그대로 서버에 도달하므로 Origin 검사가 실제 방어선이다.
- 프로바이더 추가 순서: `Provider` 타입(index.ts:55, request.ts에도 따로 있음) 수정, `ENV_KEYS`(57-60), `callX`와 `streamX` 함수, 두 엔드포인트의 분기(`/api/generate` 275, `/api/generate-stream` 294), 스트림 텍스트 추출 함수(stream.ts의 `extractXText`), 프론트 `src/types/index.ts`와 `PROVIDER_CONFIG`(src/App.tsx:12) 순으로 맞춘다.
- 두 엔드포인트는 요청 검증(`readGenerateRequest`, index.ts:238)과 에러 응답(`errorResponse`, index.ts:231)을 공유한다. 한쪽만 고치지 마라. 검증 규칙 자체는 `parseGenerateRequest`(request.ts)에 있고 `readGenerateRequest`는 본문 파싱과 응답 변환만 한다. JSON이 아닌 본문은 400이다.
- 요청 검증의 `MAX_PROMPT_LENGTH`(request.ts)는 프론트 `src/utils/validatePrompt.ts`와 같은 값(500, 코드 포인트 기준)이다. 서버/프론트에 각각 정의되어 있어 자동 동기화되지 않으니 함께 바꾼다.
- Google 모델 우선순위는 `GOOGLE_MODELS` 배열 순서다 (index.ts:9). 앞 모델 실패 시 다음 모델로 넘어간다.
- 스트리밍의 모델 폴백은 응답 헤더를 받기 전(연결 실패, 4xx/5xx)에만 동작한다 (`streamGoogle`, index.ts:187). 이벤트를 하나라도 내보낸 뒤에는 되돌릴 수 없으므로 중간 실패는 `error` 이벤트로 알린다.
- 스트림 이벤트는 반드시 `toStreamEvents`(stream.ts:118)를 거쳐 만든다. 거기서 progress는 코드펜스를 제거한 누적 코드, done은 `ensureRenderCall`까지 적용한 최종 코드, 빈 결과는 `error`로 처리한다. `index.ts`는 이벤트를 줄 단위 JSON으로 인코딩만 한다 (`toNdjsonResponse`, index.ts:207).
- 스트림 중단 경로는 세 곳이 한 `AbortController`(`upstream`, index.ts:301 부근)로 모인다. 클라이언트 연결 종료(`req.signal`), 연결 타임아웃(`CONNECT_TIMEOUT_MS`, 197), 조각 사이 무응답(`IDLE_TIMEOUT_MS`, 198. `withIdleTimeout`, stream.ts:141)이다. 어느 쪽이든 업스트림 `fetch`의 signal이 abort되어 `readTextDeltas`의 `finally`(stream.ts:103)가 읽기를 취소한다. 새 업스트림 호출은 반드시 이 signal을 받아야 한다.
- 타임아웃은 스트림 전체 시간이 아니라 조각 사이 시간이다. 정상적으로 오래 걸리는 생성을 끊지 마라. 값을 바꾸면 Gemini 첫 조각 지연을 고려한다.
- `toNdjsonResponse`는 pull 방식이다. 클라이언트가 끊으면 `cancel`이 즉시 `abortUpstream`을 호출한 뒤 제너레이터 체인을 닫고, 대기 중이던 `pull`은 `cancelled`를 보고 취소된 스트림에 쓰지 않는다. 이 정리 경로를 push 방식으로 바꾸면 끊긴 뒤에도 토큰이 계속 소모된다.
- 이벤트 형식을 바꾸면 프론트 `StreamEvent`와 `readStream`(src/hooks/useComponentGenerator.ts)도 함께 바꾼다. 서버(stream.ts:109)와 프론트에 각각 따로 정의되어 있어 자동 동기화되지 않는다.

## Testing Strategy

- 실행: `bunx vitest run server/`
- 테스트 파일은 대상 옆에 `*.test.ts`로 둔다 (fallback.test.ts, generator.test.ts, stream.test.ts, errors.test.ts, request.test.ts, origin.test.ts).
- 테스트 대상은 순수 함수다. `index.ts`는 import 시 서버가 뜨므로 테스트에서 import하지 마라 (index.ts:250 `Bun.serve`가 모듈 최상위에서 실행된다). 새 로직은 `stream.ts`, `request.ts`, `origin.ts`처럼 순수 모듈에 두고 `index.ts`에는 배선만 둔다.
- `index.ts`의 `req.signal`, 타임아웃 타이머, `cancel` 경로는 자동 테스트가 없다. 고칠 때는 개발 서버에서 `curl --max-time`으로 중간에 연결을 끊어 서버 로그에 에러가 없는지 수동으로 확인한다.

## Local Golden Rules

### Hard Constraint

- 생성 코드는 react-live `noInline`에서 실행된다. 시스템 프롬프트의 규칙(import 금지, 마지막에 `render(<X />)`, TypeScript 문법 금지)은 미리보기가 깨지지 않기 위한 제약이다 (index.ts:15-16, 24). 이 줄을 완화하거나 삭제하지 마라.

### Double Defense

- `render()` 호출은 프롬프트(index.ts:16)와 `ensureRenderCall`(generator.ts:16-24) 두 곳에서 보장한다. 코드펜스 제거도 프롬프트(index.ts:20)와 `stripCodeFences`(generator.ts:5-10) 양쪽이다. 한쪽이 있다고 다른 쪽을 제거하지 마라. 모델은 프롬프트를 어기곤 한다.
- 스트림 경로에서도 같은 정규화가 적용된다 (`toStreamEvents`, stream.ts:118-135). 스트림용으로 우회 경로를 만들어 이 정규화를 건너뛰지 마라.

### Asymmetry

- 폴백은 Google 경로에만 있다: `withModelFallback`(index.ts:129, 192). Anthropic 경로에는 없다. Anthropic 쪽을 수정할 때 의도된 차이인지 먼저 확인하고, 동일한 보호가 필요하면 추가를 제안하라.
- 잘림 감지는 비스트림 경로에서 Google에만 있다 (`MAX_TOKENS` 검사, index.ts:117). 스트림 경로는 양쪽 모두 있다 (Google `finishReason`, stream.ts:72, Anthropic `stop_reason: max_tokens`, stream.ts:53). 비스트림 Anthropic 경로(index.ts:62-90)만 잘린 코드를 그대로 돌려준다.
- 서버 기본 provider는 `'anthropic'`(request.ts, `provider = 'anthropic'`)이고 프론트 초기값은 `'google'`(src/App.tsx:26)이다. 프론트는 항상 provider를 명시해 보내므로 지금은 문제가 없다. 둘을 통일하려는 변경은 이 전제를 확인하고 한다.

### Security Boundary

- Google 호출 URL에 API 키가 쿼리스트링으로 들어간다 (index.ts:93, 167). 에러 메시지에 `url`이나 `response` 전문을 넣지 마라. 현재 에러는 상태 코드만 담고 (index.ts:79, 106, 156, 181) 그 메시지가 클라이언트로 전달된다. 비스트림과 스트림 시작 전 실패는 `errorResponse`(index.ts:231), 스트림 도중 실패는 `error` 이벤트(`toStreamEvents`)로 나간다.
- `toStreamEvents`와 `toUserError`는 알 수 없는 `Error`의 메시지를 그대로 클라이언트에 내보낸다 (503/429 외에는 원문 유지). 업스트림 `fetch` 자체가 실패할 때 런타임 에러 문구에 URL(`?key=`)이 들어가는지는 확인하지 못했다. 에러에 키나 URL이 들어가지 않게 하고, 가능하면 허용 목록 방식으로 바꾸는 것을 고려하라.
- 서버는 `127.0.0.1`에만 바인딩하고(index.ts:253) CORS를 열지 않으며 로컬 `Origin`만 받는다. `.env`의 서버 키가 같은 네트워크의 기기나 다른 사이트의 페이지에서 소모되지 않게 하는 방어선이다. `hostname`을 지우거나 `0.0.0.0`으로 바꾸지 마라. 인증은 여전히 없으므로 같은 PC의 다른 프로세스는 서버 키를 쓸 수 있다.
- 로컬 출처만 허용하므로 vite를 `--host`로 열거나 LAN IP, 다른 호스트명으로 접속하면 POST가 403을 받는다. 기본(`http://localhost:5173`)과 `http://127.0.0.1:5173`은 통과한다. 다른 기기에서 접속해야 한다면 서버 키를 노출하는 변경이므로 사용자 확인을 받는다.
- Host 헤더는 검사하지 않는다. `Origin`이 없는 GET(현재는 `/api/config`의 키 존재 여부 boolean뿐)은 DNS rebinding으로 읽힐 수 있다. `Origin` 없이 읽을 수 있는 민감한 GET 라우트를 추가한다면 Host 검사를 함께 넣어라.
- `hostname`을 바꾸면 vite proxy target(vite.config.ts:11)의 호스트도 맞춰야 한다. 서버가 `127.0.0.1`에만 떠 있을 때 target이 `localhost`면 Windows에서 `::1`로 풀려 프록시가 연결에 실패할 수 있다.

### Hard Constraint (에러 매핑)

- 503/429 사용자 안내는 `toUserError`의 `message.includes('503')`, `includes('429')` 문자열 매칭으로 동작한다 (errors.ts:3-10). 프로바이더 에러 메시지에서 상태 코드 숫자를 빼면 매핑이 조용히 깨진다.
- Anthropic 스트림의 `error` 이벤트는 HTTP 상태가 없으므로 `overloaded_error`는 `: 503`, `rate_limit_error`는 `: 429`를 메시지에 붙여 같은 매핑을 타게 한다 (stream.ts:47-51). 이 접미사를 제거하지 마라.
- `withModelFallback`은 마지막 에러만 던진다 (fallback.ts). 그 결과 위 매핑은 마지막 모델의 상태 코드 기준이다.
