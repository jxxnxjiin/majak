# mahjong

일본 리치마작(4인) 게임. 지금은 백엔드 엔진만. 나중에 3D 클라이언트와 Claude API 봇을 붙일 예정.

Node 26 + TypeScript (빌드 없이 Node가 `.ts`를 바로 실행. 그래서 `enum` 같은 문법은 쓰지 않음).

```bash
npm install
npm test          # node:test
npm run typecheck # tsc
npm run sim -- --seed 7          # 봇 4명의 한 국을 텍스트로 관전
npm run sim -- --rounds 1000     # 통계 (--bots simple,random,... 로 좌석별 봇 지정)
```

## 구조

```
src/core/       순수 로직 (네트워크, 화면, AI를 모름)
  tiles.ts      패 표현: Kind 0..33, TileId 0..136 (kind*4+copy, 적5 = copy 0), "123m406p1z" 표기
  rng.ts        시드 고정 난수 (같은 시드 → 같은 판)
  wall.ts       패산/왕패/도라/영상패 (순수 함수)
  hand.ts       손패 + 부로 자료형
  shanten.ts    샹텐(일반/치또이/국사), 유효패, 타패 후보 분석
  round.ts      한 국 상태 머신: startRound / legalActions / applyAction / viewFor
  rules.ts      룰 옵션 (적도라, 쿠이탄, 더블론 ...)
  scenario.ts   테스트용: 배패/쯔모 순서를 지정한 패산
src/players/    Player 인터페이스, SimpleBot(유효패 최대), 테스트용 Random/Tsumogiri 봇
src/game/       playRound 드라이버 (+ 리플레이), 텍스트 로그
scripts/sim.ts  봇 시뮬레이션 CLI
```

## 설계 원칙

1. **상태는 액션을 쌓아서 만든다.** `state = reduce(state, action)` 형태 + 시드 고정. 로그만 있으면 판을 그대로 재현할 수 있다.
2. **플레이어마다 보이는 정보를 분리한다.** 남의 손패는 클라이언트나 봇에게 절대 보내지 않는다.
3. **할 수 있는 행동은 서버가 계산한다.** 사람이든 봇이든 그 목록에서 고르기만 한다.
4. 울기 우선순위는 론 > 퐁·깡 > 치. 동시 응답을 모두 받은 뒤 판정한다.

## 로드맵

- [x] **M1** 패, 패산, 손패, 샹텐, 유효패 + 테스트 (브루트포스 교차검증 포함)
- [x] **M2** 울기 없는 한 국 (쯔모, 타패, 화료, 유국, 더블론/두파). 봇 4명이 텍스트로 대국
- [ ] **M3** 치·퐁·깡, 리치, 후리텐, 울기 우선순위
- [ ] **M4** 점수 계산 (mahjong_ts 검토, 안 되면 Python `mahjong`), 반장전 진행
- [ ] **M5** WebSocket 서버 + 디버그 화면으로 사람이 플레이
- [ ] **M6** ClaudeBot: 평소엔 SimpleBot이 타패하고, 중요한 순간과 대사만 Claude가 담당
- [ ] 3D 클라이언트
