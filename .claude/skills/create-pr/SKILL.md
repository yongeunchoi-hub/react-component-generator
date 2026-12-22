---
name: create-pr
description: |
  현재 브랜치의 변경사항을 분석해 GitHub Pull Request를 생성한다. 프로젝트에 맞는 언어의 본문 템플릿(reference/)을 채워 `gh pr create`로 올린다.
  "PR 만들어줘", "PR 올려줘", "풀리퀘 생성", "create a PR", "open a pull request", "/create-pr" 같은 요청에 활성화한다.
  병합(merge)은 하지 않는다.
context: fork
---

# create-pr: GitHub PR 생성

이 스킬은 `context: fork`로 서브 에이전트에서 실행된다. 서브 에이전트는 원래 대화 내용을 알지 못하므로 **git 상태와 커밋 이력만으로** PR을 설명할 수 있어야 한다. 요청에 PR 제목이나 base 브랜치 같은 지시가 있으면 그대로 따른다.

## 템플릿 언어 선택

템플릿은 `reference/` 폴더에 있다. 저장소 이름으로 하나만 고른다.

| 조건 | 템플릿 |
|------|--------|
| 저장소 이름이 `react-component-generator` | `reference/template-kr.md` (한국어) |
| 그 외 모든 프로젝트 | `reference/template-en.md` (영어) |

저장소 이름은 `gh repo view --json name -q .name`으로 확인한다. 실패하면 `git remote get-url origin`의 마지막 경로 조각(`.git` 제외)을 쓴다. 선택하지 않은 쪽 템플릿은 읽지 않는다. 제목과 본문 모두 선택한 템플릿의 언어로 쓴다.

## 절차

### 1. 사전 확인

- `gh auth status`로 로그인 상태를 확인한다. 로그인되어 있지 않으면 `gh auth login`이 필요하다고 알리고 멈춘다.
- `git status`로 커밋되지 않은 변경이 있는지 본다. 있으면 PR에 들어가지 않는다는 점을 결과에 알린다. 임의로 커밋하지 않는다(커밋은 `/commit` 스킬의 일이다).
- base 브랜치는 `gh repo view --json defaultBranchRef -q .defaultBranchRef.name`으로 얻는다. 요청에서 지정했다면 그 값을 쓴다.

### 2. 브랜치 확인

- 현재 브랜치가 base와 같으면 PR을 만들 수 없다. 변경 내용에 맞는 이름으로 새 브랜치(`feat/...`, `fix/...`)를 만들고 이동한다.
- `gh pr view --json url,state`로 이 브랜치의 PR이 이미 있는지 확인한다. 열린 PR이 있으면 새로 만들지 않고 그 URL을 알린 뒤 끝낸다.
- base 대비 앞선 커밋이 없으면(`git rev-list --count <base>..HEAD`가 0) 그 사실을 알리고 끝낸다.

### 3. 변경사항 분석

- `git log <base>..HEAD --format='%h %s%n%b'`로 커밋 이력을 읽는다.
- `git diff <base>...HEAD --stat`으로 범위를, 필요하면 `git diff <base>...HEAD`로 내용을 확인한다.
- 커밋 메시지를 나열하는 데 그치지 말고, 리뷰어가 알아야 할 **무엇이 왜 바뀌었는지**를 추려낸다.

### 4. 제목과 본문 작성

- 제목은 한 줄, 70자 이내, `type: 요약` 형식(type은 feat, fix, refactor, chore)으로 쓴다. 커밋이 하나면 그 메시지를 기반으로 하고, 여러 개면 전체를 대표하게 쓴다.
- 선택한 템플릿을 읽고 각 섹션을 채운다. 해당 사항이 없는 섹션은 지우지 말고 "해당 없음"(영어는 "N/A")으로 둔다.
- 테스트 섹션에는 **실제로 실행한 결과만** 쓴다. 이 저장소라면 `bun run test`와 `bun run lint`를 실행해 결과를 적는다. 실행하지 않은 것을 통과했다고 쓰지 않는다.
- 본문 끝의 attribution 줄은 현재 세션의 시스템 안내를 따른다.

### 5. 푸시와 PR 생성

- 브랜치가 원격에 없거나 뒤처져 있으면 `git push -u origin <branch>`로 올린다. force push는 하지 않는다.
- 본문은 임시 파일에 쓰고 `--body-file`로 전달한다. 줄바꿈과 특수문자가 깨지지 않는다.

```bash
gh pr create --base <base> --head <branch> --title "<제목>" --body-file <본문 파일>
```

### 6. 결과 보고

생성된 PR URL, 사용한 템플릿 언어, base와 head 브랜치, 커밋되지 않은 채 남은 변경이 있으면 그 내용을 알린다.

## 하지 않는 것

- PR을 병합하거나 승인하지 않는다.
- 사용자가 요청하지 않았다면 reviewer, label, assignee를 지정하지 않는다.
- 비밀 정보(`.env`, 키)가 diff에 보이면 PR을 만들지 말고 알린다.
