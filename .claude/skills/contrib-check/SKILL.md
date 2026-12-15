---
name: contrib-check
description: 커밋하기 전에 staged 변경(없으면 working tree 변경)이 CONTRIBUTING.md 규칙을 지키는지 검증한다. 테스트/타입 검사를 돌리고, core 순수성, 시드 난수, viewFor 정보 분리, legalActions, README 룰 동기화, 버그 재현 테스트, 커밋 메시지 형식을 확인한다. "커밋 전에 검사", "contrib-check", "기여 규칙 확인" 요청이나 이 저장소에서 커밋하기 직전에 사용.
---

# contrib-check

커밋하기 전에 변경 사항이 이 저장소의 기여 규칙을 지키는지 검사하고 보고한다. **규칙의 기준은 항상 `CONTRIBUTING.md`와 `README.md`다.** 이 파일과 내용이 다르면 그 두 문서를 따른다.

이 skill은 검사와 보고만 한다. 사용자가 고쳐 달라고 하기 전에는 코드를 수정하거나 커밋하지 않는다.

## 1. 대상 파악

1. `CONTRIBUTING.md`를 읽는다 (규칙이 바뀌었을 수 있으니 매번).
2. 검사할 diff를 정한다.
   - `git diff --cached`가 비어 있지 않으면 staged 변경만 검사한다.
   - 비어 있으면 `git diff` (working tree)를 검사하고, 그렇게 했다고 보고에 적는다.
   - 사용자가 브랜치나 범위를 지정하면 그걸 쓴다 (예: feature 브랜치 전체를 보려면 `git diff origin/develop...HEAD`).
3. 변경된 파일 목록을 `--name-status`로 확인하고, 판단에 필요하면 변경된 함수 주변을 직접 읽는다. diff만 보고 추측하지 않는다.

## 2. 기계 검사 (반드시 실제로 실행)

```bash
npm test
npm run typecheck
```

- 실패하면 실패한 테스트 이름과 에러 핵심 줄을 보고한다. 결과를 지어내지 않는다.
- `src/core/scoring/`이나 점수/정산 관련 코드가 바뀌었고 `.venv`가 있으면 `npm run oracle`도 돌린다. `.venv`가 없으면 "교차검증 미실행 (.venv 없음)"이라고 적는다.

## 3. 규칙 검사

diff에서 **추가되거나 바뀐 줄**을 기준으로 본다. 기존 코드의 문제는 이번 변경과 관련 있을 때만 언급한다.

| 항목 | 확인 방법 |
|---|---|
| 지워지지 않는 TS 문법 | 추가된 코드에 `enum`, `namespace`, 생성자 파라미터 프로퍼티(`constructor(private ...)` 등)가 없는지. 상대 경로 import에 `.ts` 확장자가 붙었는지 |
| core 순수성 | `src/core/` 파일이 `src/server`, `src/players`, `src/game`, `public`, `node:fs`·`node:net`·`node:http`·`ws` 같은 입출력/네트워크 모듈, AI SDK를 import하지 않는지. `console.log`도 core에선 지적 |
| 시드 난수 | `src/`, `scripts/`에 새 `Math.random`, `Date.now()`/`new Date()`를 게임 로직에 쓰는 코드가 없는지. 난수는 `src/core/rng.ts`를 거쳐야 한다 |
| 액션 기반 상태 | 국 상태(`RoundState`)를 `applyAction` 밖에서 직접 바꾸는 코드가 없는지 |
| 정보 분리 | 서버(`src/server/`)나 봇(`src/players/`)에 `RoundState`/패산/남의 손패가 그대로 넘어가지 않고 `viewFor` 결과만 가는지. 프로토콜 메시지(`protocol.ts`)에 새 필드가 생겼다면 숨겨야 할 정보가 섞이지 않았는지 |
| 합법 행동 | 플레이어/세션이 행동을 직접 만들지 않고 `legalActions` 목록에서 고르는지 |
| 버그 재현 테스트 | 버그 수정으로 보이는 변경(커밋 메시지나 diff로 판단)인데 `tests/`에 대응하는 테스트 추가가 없으면 지적. 특정 패 순서가 필요한 경우 `src/core/scenario.ts` 사용을 권한다 |
| 룰 문서 동기화 | `round.ts`, `calls.ts`, `match.ts`, `rules.ts`, `scoring/`의 룰 동작이 바뀌었는데 README의 "룰 결정 사항"이 그대로면 지적. 선택 가능한 룰을 하드코딩했다면 `rules.ts` 옵션화를 권한다 |
| 브랜치 | 현재 브랜치가 `main`이나 `develop`이면 **위반**: 두 브랜치는 직접 커밋 금지. 최신 `develop`에서 `feature/<마일스톤>-<주제>` 브랜치를 만들라고 권한다. 그 밖에 `feature/`로 시작하지 않는 브랜치는 "확인 필요" |
| 브랜치 기준점 | feature 브랜치면 `git fetch origin develop` 후 `git merge-base --is-ancestor origin/develop HEAD`로 최신 `develop`을 포함하는지 본다. 포함하지 않으면 "확인 필요": PR 전에 `develop`을 merge하라고 안내 (위반 아님). `origin/develop`이 없으면 이 항목은 건너뛰고 그렇게 적는다 |
| 커밋 메시지 | 사용자가 메시지 초안을 줬거나 검사 범위에 커밋이 있으면: 한국어, `M<번호>: ...` 또는 `M<번호>(k/n): ...` 형식인지. 마일스톤과 무관한 작업(문서, 설정 등)은 번호 없이 한국어 요약이면 통과 |

애매한 경우는 "확인 필요"로 분류하고 이유를 적는다. 확실하지 않은 걸 위반으로 단정하지 않는다.

## 4. 보고 형식

한국어로, 짧게. 통과한 항목은 한 줄로 묶고 문제만 자세히 쓴다.

```
## contrib-check 결과: ❌ 커밋 전 수정 필요  (또는 ✅ 커밋해도 됨 / ⚠️ 확인 필요 있음)

검사 범위: staged 변경 3개 파일

- 테스트: ✅ 통과 (128개)
- 타입 검사: ✅ 통과

### 위반
- src/core/round.ts:412 — `Math.random()` 사용. `rng.ts`의 시드 난수로 바꿔야 재현 가능.

### 확인 필요
- src/core/calls.ts — 쿠이카에 판정이 바뀐 것 같은데 README "룰 결정 사항"은 그대로. 의도한 룰 변경인지?

### 통과
TS 문법, core 순수성, 정보 분리, 합법 행동, 브랜치, 브랜치 기준점
```

위반이 있으면 마지막에 "고쳐 드릴까요?"라고 한 줄 묻는다.

커밋해도 되는 상태면 마지막에 다음 단계를 한 줄 안내한다: 작업이 끝났으면 브랜치를 push하고 **`develop` 대상으로 PR**을 연다 (`main` 대상 PR은 `develop` → `main`만).
