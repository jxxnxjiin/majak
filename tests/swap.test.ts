import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, isSkillTime, legalActions, startRound, viewFor, type Action, type RoundState } from '../src/core/round.ts';
import { tilesLeft } from '../src/core/wall.ts';
import { wallFromScenario } from '../src/core/scenario.ts';
import { playRound, replayRound } from '../src/game/playRound.ts';
import { RandomBot } from '../src/players/testBots.ts';
import { act, checkInvariants, tsumogiri, turnSeat } from './helpers.ts';

type Swap = Extract<Action, { type: 'swap' }>;
const swaps = (s: RoundState) => legalActions(s, 0).filter((a): a is Swap => a.type === 'swap');
const start = (seed: string, swapSeats: Array<0 | 1 | 2 | 3> = [0]) => startRound({ seed, swapSeats }).state;

test('바꿔치기: 한 장씩 맞바뀌고, 한 국에 한 번, 같은 시드면 같은 결과', () => {
  const s = start('swap');
  const a = swaps(s).find((x) => x.target === 2)!;
  const next = act(s, 0, a);
  checkInvariants(next);
  assert.ok(next.hands[2].concealed.includes(a.tile));
  const got = next.hands[0].concealed.filter((t) => !s.hands[0].concealed.includes(t));
  assert.equal(got.length, 1);
  assert.ok(s.hands[2].concealed.includes(got[0]));
  assert.equal(turnSeat(next), 0, '바꾼 뒤에도 내 차례');
  assert.equal(swaps(next).length, 0);
  assert.ok(!legalActions(next, 0).some((x) => x.type === 'tsumo'));
  assert.deepEqual(act(s, 0, a), next);
  assert.equal(viewFor(next, 0).drawnTile, null);
});

test('바꿔치기: 필살기가 있는 좌석만, 후반에는 못 쓰고, 리치한 상대는 대상이 아님', () => {
  assert.equal(swaps(start('swap', [])).length, 0);
  const s = start('swap');
  const riichi = { established: true, double: false, ippatsu: false, discardIndex: 0 };
  const withRiichi = { ...s, seats: s.seats.map((x, i) => (i === 1 ? { ...x, riichi } : x)) };
  assert.deepEqual([...new Set(swaps(withRiichi).map((a) => a.target))], [2, 3]);
  let t = s, checked = 0;
  while (t.phase.kind === 'turn') {
    if (turnSeat(t) === 0) {
      assert.equal(swaps(t).length > 0, isSkillTime(tilesLeft(t.wall)));
      checked++;
    }
    t = tsumogiri(t);
  }
  assert.ok(checked > 14);
  assert.throws(() => applyAction(withRiichi, 0, { type: 'swap', target: 1, tile: s.hands[0].concealed[0] }));
});

test('바꿔치기를 쓴 판도 로그만으로 그대로 재현된다', async () => {
  let used = 0;
  for (let i = 0; i < 40; i++) {
    const bots = [0, 1, 2, 3].map((n) => new RandomBot(`swap:${i}:${n}`));
    const rec = await playRound({ seed: `r${i}`, swapSeats: [0, 1, 2, 3] }, bots, { onState: checkInvariants });
    used += rec.log.filter((l) => l.action.type === 'swap').length;
    assert.deepEqual(replayRound(rec.config, rec.log).hands, rec.final.hands);
  }
  assert.ok(used > 0);
});

test('바꿔치기한 차례에는 깡(영상 쯔모)과 구종구패도 못 한다', () => {
  const kan = startRound({ seed: 18, swapSeats: [0], wall: wallFromScenario({
    hands: ['111m234p456s678m1z', '147m147p147s2345z', '258m258p258s2345z', '369m369p36s23456z'], draws: '9m', dead: '1z',
  }) }).state;
  const nine = startRound({ seed: 18, swapSeats: [0], wall: wallFromScenario({
    hands: ['19m19p19s1234m12z3p', '147m147p147s2345z', '258m258p258s2345z', '369m369p36s23456z'], draws: '4p',
  }) }).state;
  for (const s of [kan, nine]) {
    let sawFourth = false;
    for (const a of swaps(s)) {
      const after = legalActions(act(s, 0, a), 0);
      sawFourth = true;
      assert.ok(!after.some((x) => x.type === 'ankan' || x.type === 'kyuushu' || x.type === 'tsumo'), JSON.stringify(a));
    }
    assert.ok(sawFourth);
  }
});
