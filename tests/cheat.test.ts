import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.ts';
import { accuseDeltas, canAccuse, MOVE_PROFILES, rollMove } from '../src/game/cheat.ts';
import { GameSession, replayMatch } from '../src/server/session.ts';
import type { ServerMsg } from '../src/server/protocol.ts';
import type { RoundSave, SavedOptions } from '../src/server/store.ts';
import { SimpleBot } from '../src/players/simpleBot.ts';

const human = new SimpleBot();
type RoundEnd = Extract<ServerMsg, { type: 'roundEnd' }>;
type MoveMsg = Extract<ServerMsg, { type: 'move' }>;

/** onMove 가 참을 준 동작이 나온 국까지 치고, 그 국의 결과와 저장된 기록을 돌려준다 */
async function playUntil(seed: string, onMove: (m: MoveMsg, s: GameSession) => boolean) {
  const saves = new Map<number, RoundSave>();
  let options!: SavedOptions;
  const s = new GameSession(seed, { seed, length: 'south', botDelayMs: 0, moveMs: 1, onSave: (o, r) => { options = o; saves.set(r.index, r); } });
  const end = await new Promise<RoundEnd>((resolve) => {
    let view: Extract<ServerMsg, { type: 'view' }>, found = false;
    s.attach((m) => {
      if (m.type === 'view') view = m;
      if (m.type === 'move' && onMove(m, s)) found = true;
      if (m.type === 'ask') queueMicrotask(() => s.handle({ type: 'action', action: human.decide(view.view, m.legal) }));
      if (m.type === 'roundEnd') { if (found) resolve(m); else queueMicrotask(() => s.handle({ type: 'next' })); }
      if (m.type === 'matchEnd') assert.fail(`${seed}: 끝까지 그런 동작이 없음`);
    });
  });
  s.close();
  const rounds = [...saves.values()];
  return { end: end.info, round: rounds.at(-1)!, replayed: replayMatch(options, rounds) };
}
const swapsOf = (r: RoundSave, seat: number) => r.log.flatMap((l) => (l.seat === seat && l.action.type === 'swap' ? [l.action] : []));

test('현장 잡기: 놓친 속임수는 진짜 바꿔치기가 되고, 내 패는 건드리지 않으며, 그대로 재생된다', async () => {
  let cheater = -1;
  const r = await playUntil('cheat-miss', (m) => { if (m.move === 'cheat') cheater = m.seat; return m.move === 'cheat'; });
  assert.ok(r.end.missed.includes(cheater as 1));
  const [swap] = swapsOf(r.round, cheater);
  assert.ok(swap.target !== 0 && swap.target !== cheater);
  assert.deepEqual([...r.replayed.scores], r.end.scoresAfter);
});

test('현장 잡기: 맞히면 속임수가 무산되고 점수를 받으며, 두 번 받지는 못한다', async () => {
  let cheater = -1;
  const r = await playUntil('cheat-catch', (m, s) => {
    if (m.move !== 'cheat') return false;
    cheater = m.seat;
    s.handle({ type: 'accuse', seat: m.seat });
    s.handle({ type: 'accuse', seat: m.seat });
    return true;
  });
  assert.deepEqual(r.end.accused, [{ seat: cheater, right: true }]);
  assert.equal(swapsOf(r.round, cheater).length, 0);
  assert.deepEqual([...r.replayed.scores], r.end.scoresAfter, '벌점까지 재생된다');
});

test('현장 잡기: 모자만 만진 봇을 지목하면 벌점이고, 그 국에는 더 못 한다', async () => {
  const r = await playUntil('fidget', (m, s) => {
    if (m.move !== 'fidget') return false;
    s.handle({ type: 'accuse', seat: 0 }); // 나 자신
    s.handle({ type: 'accuse', seat: 9 as 1 });
    s.handle({ type: 'accuse', seat: m.seat });
    s.handle({ type: 'accuse', seat: ((m.seat % 3) + 1) as 1 });
    return true;
  });
  assert.equal(r.end.accused.length, 1);
  assert.equal(r.end.accused[0].right, false);
});

test('현장 잡기: 점수의 합은 0, 확률은 성격대로', () => {
  assert.deepEqual(accuseDeltas([{ seat: 1, right: true }, { seat: 3, right: false }], 0), [0, -1000, 0, 1000]);
  assert.equal(canAccuse([{ seat: 1, right: true }], 2), true);
  assert.equal(canAccuse([{ seat: 1, right: true }], 1), false);
  assert.equal(canAccuse([{ seat: 1, right: false }], 2), false);
  const rng = createRng('moves');
  const rate = (i: number) => Array.from({ length: 20000 }, () => rollMove(MOVE_PROFILES[i], true, rng)).filter((m) => m === 'cheat').length / 20000;
  assert.ok(rate(0) > rate(1));
  assert.ok(Array.from({ length: 2000 }, () => rollMove(MOVE_PROFILES[0], false, rng)).every((m) => m !== 'cheat'));
});
