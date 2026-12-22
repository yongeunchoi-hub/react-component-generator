# server/AGENTS.md

## Module Context

Bun 런타임에서 도는 AI API 프록시. `index.ts`가 HTTP 배선을 맡고, `generator.ts`(응답 정규화)와 `fallback.ts`(모델 폴백)는 부수효과 없는 순수 모듈이다.

## Tech Stack and Constraints

- Bun 전용 API(`Bun.serve`, `process.env`)는 `index.ts`에만 둔다. 순수 모듈에는 Bun/Node 전용 API를 넣지 마라. vitest(jsdom)에서 import 가능해야 한다.
- 외부 HTTP 클라이언트 라이브러리를 추가하지 마라. 기존처럼 전역 `fetch`를 쓴다 (index.ts:69, 101).
- 공식 SDK 없이 REST를 직접 호출하는 구조다. 새 프로바이더도 같은 방식(`callX` 함수 + `Provider` 유니온 확장)으로 추가한다.

## Implementation Patterns

- 모든 `Response`는 `CORS_HEADERS`를 포함한다 (index.ts:51-55). 새 응답 경로에서도 빠뜨리지 마라.
- 프로바이더 추가 순서: `Provider` 타입(index.ts:57) 수정, `ENV_KEYS`(59-62), `callX` 함수, `/api/generate` 분기(183-186), 프론트 `src/types/index.ts`와 `PROVIDER_CONFIG`(src/App.tsx:8-11) 순으로 맞춘다.
- Google 모델 우선순위는 `GOOGLE_MODELS` 배열 순서다 (index.ts:5). 앞 모델 실패 시 다음 모델로 넘어간다.

## Testing Strategy

- 실행: `bunx vitest run server/`
- 테스트 파일은 대상 옆에 `*.test.ts`로 둔다 (fallback.test.ts, generator.test.ts).
- 테스트 대상은 순수 함수다. `index.ts`는 import 시 서버가 뜨므로 테스트에서 import하지 마라 (index.ts:138 `Bun.serve`가 모듈 최상위에서 실행된다).

## Local Golden Rules

### Hard Constraint

- 생성 코드는 react-live `noInline`에서 실행된다. 시스템 프롬프트의 규칙(import 금지, 마지막에 `render(<X />)`, TypeScript 문법 금지)은 미리보기가 깨지지 않기 위한 제약이다 (index.ts:11-12, 20). 이 줄을 완화하거나 삭제하지 마라.

### Double Defense

- `render()` 호출은 프롬프트(index.ts:11)와 `ensureRenderCall`(generator.ts:16-24) 두 곳에서 보장한다. 코드펜스 제거도 프롬프트(index.ts:16)와 `stripCodeFences`(generator.ts:5-10) 양쪽이다. 한쪽이 있다고 다른 쪽을 제거하지 마라. 모델은 프롬프트를 어기곤 한다.

### Asymmetry

- 폴백과 잘림 감지는 Google 경로에만 있다: `withModelFallback`(index.ts:134-136), `MAX_TOKENS` 검사(index.ts:123-125). Anthropic 경로(index.ts:68-96)에는 없다. Anthropic 쪽을 수정할 때 의도된 차이인지 먼저 확인하고, 동일한 보호가 필요하면 추가를 제안하라.
- 서버 기본 provider는 `'anthropic'`(index.ts:161)이고 프론트 초기값은 `'google'`(src/App.tsx:16)이다. 프론트는 항상 provider를 명시해 보내므로 지금은 문제가 없다. 둘을 통일하려는 변경은 이 전제를 확인하고 한다.

### Security Boundary

- Google 호출 URL에 API 키가 쿼리스트링으로 들어간다 (index.ts:99). 에러 메시지에 `url`이나 `response` 전문을 넣지 마라. 현재 에러는 상태 코드만 담고 (index.ts:85, 112) 그 메시지가 클라이언트로 전달된다 (index.ts:192, 208-211).

### Hard Constraint (에러 매핑)

- 503/429 사용자 안내는 `message.includes('503')`, `includes('429')` 문자열 매칭으로 동작한다 (index.ts:194, 201). 프로바이더 에러 메시지에서 상태 코드 숫자를 빼면 매핑이 조용히 깨진다.
- `withModelFallback`은 마지막 에러만 던진다 (fallback.ts). 그 결과 위 매핑은 마지막 모델의 상태 코드 기준이다.
