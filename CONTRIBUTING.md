# 기여 가이드

구조와 룰 결정 사항은 [README](README.md)에 있습니다.

## 개발 환경

- Node 26 이상. 빌드 단계 없이 Node가 `.ts`를 바로 실행합니다.
- 그래서 타입 지우기(type stripping)로 처리할 수 없는 문법은 쓰지 않습니다: `enum`, `namespace`, 생성자 파라미터 프로퍼티(`constructor(private x)`) 등. 대신 `as const` 객체나 유니온 타입을 쓰세요.
- import 경로에는 `.ts` 확장자를 붙입니다.

```bash
npm install
npm test          # 전체 테스트 (node:test)
npm run typecheck # tsc
```

점수 계산을 건드렸다면 Python 교차검증을 돌려 주세요 (README의 "점수 계산 교차검증" 참고).

```bash
python3 -m venv .venv && .venv/bin/pip install mahjong
npm run oracle
```

## 작업 흐름

1. `main`에서 기능 브랜치를 만듭니다: `feature/<마일스톤>-<주제>` (예: `feature/m6-claudebot`).
2. 작업 후 `npm test`와 `npm run typecheck`가 모두 통과하는지 확인합니다. Claude Code를 쓴다면 커밋 전에 `/contrib-check`로 테스트와 규칙 검사를 한 번에 할 수 있습니다.
3. `main`으로 머지할 때는 머지 커밋을 남깁니다 (`git merge --no-ff`).

## 커밋 메시지

한국어로, 마일스톤 번호를 앞에 붙입니다. 한 마일스톤을 여러 커밋으로 나누면 `(1/2)`처럼 표시합니다.

```
M4(1/2): 점수 계산 (역/부수/도라/지불) + 정산, Python mahjong 교차검증
Merge feature/m4-scoring: M4 점수 계산 + 반장전
```

## 코드 원칙

- **`src/core/`는 순수 로직만.** 네트워크, 화면, AI, 입출력을 import하지 않습니다.
- **상태는 액션을 쌓아서 만든다.** 새 기능도 `applyAction`을 거치게 하고, 난수는 반드시 `rng.ts`의 시드 고정 난수를 씁니다 (`Math.random` 금지). 같은 시드와 로그로 판이 그대로 재현돼야 합니다.
- **정보 분리.** 클라이언트나 봇에게 보내는 데이터는 `viewFor`를 거칩니다. 남의 손패나 패산이 새어 나가면 안 됩니다.
- **합법 행동은 서버가 계산.** 플레이어(사람/봇)는 `legalActions` 목록에서 고르기만 합니다.

## 테스트

- 테스트는 `tests/*.test.ts`에 `node:test`로 작성합니다.
- 특정 배패/쯔모 순서가 필요하면 `src/core/scenario.ts`로 패산을 지정하세요.
- 버그를 고칠 때는 그 버그를 재현하는 테스트를 먼저 추가합니다.

## 룰 변경

룰 해석이 갈리는 부분(울기 우선순위, 후리텐, 도중유국, 점수 등)은 텐호/작혼 계열을 따릅니다. 룰을 바꾸거나 새로 정했다면 README의 "룰 결정 사항"도 함께 고쳐 주세요. 선택 가능한 룰이면 `src/core/rules.ts`에 옵션으로 추가합니다.
