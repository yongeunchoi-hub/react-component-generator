# React 컴포넌트 생성기

프롬프트를 입력하면 AI가 React 컴포넌트를 즉시 생성하고, 실시간 미리보기와 코드를 제공합니다. 90년대 데스크톱 소프트웨어를 닮은 레트로 UI로 만들었습니다.

## 기술 스택

- **Frontend**: React 19 + TypeScript + Vite
- **Backend**: Bun (AI API 프록시 서버)
- **AI Provider**: Anthropic Claude / Google Gemini (선택 가능)
- **미리보기**: react-live (런타임 렌더링)
- **테스트**: Vitest + Testing Library

## 실행 방법

```bash
# 의존성 설치
bun install

# API 서버 + 프론트엔드 동시 실행
bun run dev
```

브라우저에서 `http://localhost:5173` 접속 후 사용할 수 있습니다. API 서버는 `3002` 포트에서 실행됩니다.

### API 키 설정

둘 중 하나를 선택합니다.

- **`.env` 파일**: 프로젝트 루트에 `.env`를 만들고 사용할 Provider의 키를 넣습니다. 설정하면 UI에서 따로 입력하지 않아도 됩니다.

  ```bash
  ANTHROPIC_API_KEY=sk-ant-...
  GOOGLE_API_KEY=AIza...
  ```

- **UI에서 직접 입력**: 실행 설정 창에서 Provider를 고르고 키를 입력합니다.

`.env`는 `.gitignore`에 포함되어 있어 커밋되지 않습니다.

## 스크립트

| 명령어 | 설명 |
|--------|------|
| `bun run dev` | API 서버와 Vite 개발 서버 동시 실행 |
| `bun run test` | 전체 테스트 실행 |
| `bun run test:watch` | 테스트 감시 모드 |
| `bun run lint` | ESLint 검사 |
| `bun run build` | 타입 검사 후 프로덕션 빌드 |

## 주요 기능

- **멀티 프로바이더**: Anthropic Claude / Google Gemini 선택. Gemini는 앞 모델이 실패하면 다음 모델로 자동 전환합니다.
- **실시간 미리보기**: 생성된 컴포넌트를 즉시 렌더링하고, 코드 탭에서 복사할 수 있습니다.
- **새로고침**: 애니메이션 컴포넌트를 리마운트하여 다시 보기
- **재생성**: 같은 프롬프트로 AI에 다시 요청
- **프롬프트 제한**: 최대 500자. 글자 수를 보여주고, 넘으면 생성을 막습니다.
- **예시 프롬프트와 최근 프롬프트**: 예시를 눌러 바로 시작하거나, 이전에 성공한 프롬프트를 다시 불러옵니다.
- **상태 유지**: 새로고침해도 Provider, API 키, 프롬프트 히스토리, 생성된 컴포넌트 목록이 남습니다.

## 브라우저 저장 데이터

| 데이터 | 저장소 | 비고 |
|--------|--------|------|
| API 키 | `sessionStorage` | 새로고침에는 유지되고, 탭을 닫으면 사라집니다. |
| Provider | `localStorage` | |
| 프롬프트 히스토리 | `localStorage` | 성공한 프롬프트만, 최대 20개 |
| 컴포넌트 목록 | `localStorage` | 최대 30개. 저장 공간이 부족하면 화면에 경고가 표시됩니다. |

생성된 AI 코드는 미리보기를 위해 같은 페이지에서 실행되므로, 브라우저에 저장된 값(API 키 포함)을 읽을 수 있습니다. 공용 컴퓨터에서는 사용 후 탭을 닫고, 신뢰할 수 없는 프롬프트의 결과는 코드를 확인한 뒤 실행하세요.

## 개발 참고

에이전트용 작업 규칙은 [AGENTS.md](./AGENTS.md), 테스트 작성 원칙은 [.claude/rules/tdd.md](./.claude/rules/tdd.md)에 있습니다.
