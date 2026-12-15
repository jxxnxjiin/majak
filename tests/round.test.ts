import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  startRound, applyAction, legalActions, viewFor, allTiles, actingSeats, IllegalActionError,
  type RoundState, type Action,
} from '../src/core/round.ts';
import { wallFromScenario } from '../src/core/scenario.ts';
import { parseTiles, kindOf } from '../src/core/tiles.ts';
import { playRound, replayRound } from '../src/game/playRound.ts';
import { SimpleBot } from '../src/players/simpleBot.ts';
import { RandomBot, TsumogiriBot } from '../src/players/testBots.ts';
import { DEFAULT_RULES } from '../src/core/rules.ts';
import type { Seat } from '../src/core/hand.ts';

/** 노텐 손 3개 + 좌석1 텐파이(1z/2z 샤보) */
const NOTEN_0 = '147m258p369s1357z';
const TENPAI_1 = '123m456p789s1122z';
const NOTEN_2 = '147m258p369s2467z';
const NOTEN_3 = '258m147p147s2345z';

const kindOfStr = (s: string) => kindOf(parseTiles(s)[0]);

function checkInvariants(s: RoundState) {
  const all = allTiles(s);
  assert.equal(all.length, 136, '패 총합 136');
  assert.equal(new Set(all).size, 136, '중복 패 없음');
  const ph = s.phase;
  s.hands.forEach((h, seat) => {
    const holds14 =
      (ph.kind === 'turn' && ph.seat === seat) ||
      (ph.kind === 'ended' && ph.result.type === 'win' && ph.result.wins.some((w) => w.from === null && w.winner === seat));
    const n = h.concealed.length + h.melds.length * 3;
    if (ph.kind === 'ended' && ph.result.type === 'ryuukyoku' && ph.result.reason === 'kyuushu') {
      assert.ok(n === 13 || n === 14, '구종구패 선언자는 14장');
    } else {
      assert.equal(n, holds14 ? 14 : 13, `좌석 ${seat} 손패 장수`);
    }
  });
}

test('시작: 친 14장, 나머지 13장, 쯔모산 69장', () => {
  const { state, events } = startRound({ seed: 1, dealer: 2 });
  assert.deepEqual(state.hands.map((h) => h.concealed.length), [13, 13, 14, 13]);
  assert.equal(state.wall.live.length, 69);
  assert.deepEqual(state.phase, { kind: 'turn', seat: 2, afterCall: false, forbidden: [] });
  assert.equal(events[0].type, 'start');
  checkInvariants(state);
});

test('차례가 아닌 사람은 할 게 없음, 불가능한 행동은 에러', () => {
  const { state } = startRound({ seed: 1 });
  assert.deepEqual(legalActions(state, 1), []);
  assert.throws(() => applyAction(state, 1, { type: 'pass' }), IllegalActionError);
  assert.throws(() => applyAction(state, 0, { type: 'tsumo' }), IllegalActionError); // 화료형 아님 (seed 1)
  const notMine = state.hands[1].concealed[0];
  assert.throws(() => applyAction(state, 0, { type: 'discard', tile: notMine }), IllegalActionError);
});

test('쯔모 화료 (텐호 시나리오)', () => {
  const wall = wallFromScenario({ hands: [TENPAI_1, NOTEN_0, NOTEN_2, NOTEN_3], draws: '1z' });
  const { state } = startRound({ seed: 0, wall });
  const legal = legalActions(state, 0);
  assert.ok(legal.some((a) => a.type === 'tsumo'));
  const end = applyAction(state, 0, { type: 'tsumo' }).state;
  assert.equal(end.phase.kind, 'ended');
  const r = end.phase.kind === 'ended' ? end.phase.result : null;
  assert.ok(r?.type === 'win');
  assert.deepEqual([r.wins[0].winner, r.wins[0].from, r.wins[0].tile], [0, null, end.hands[0].concealed.at(-1)]);
  assert.ok(r.wins[0].flags.tenhou, '친의 첫 쯔모 화료 = 천화');
  assert.ok(r.wins[0].flags.tsumo);
});

test('론: 친이 1z 를 버리면 좌석1이 론 가능', () => {
  const wall = wallFromScenario({ hands: [NOTEN_0, TENPAI_1, NOTEN_2, NOTEN_3], draws: '9m' });
  let { state } = startRound({ seed: 0, wall });
  const east = state.hands[0].concealed.find((t) => kindOf(t) === kindOfStr('1z'))!;
  state = applyAction(state, 0, { type: 'discard', tile: east }).state;
  assert.equal(state.phase.kind, 'response');
  assert.deepEqual(actingSeats(state), [1]);
  assert.deepEqual(legalActions(state, 1).map((a) => a.type), ['ron', 'pon', 'pass']); // 1z 또이쯔라 퐁도 가능
  assert.deepEqual(legalActions(state, 2), []);

  // 패스하면 다음 사람(좌석1) 쯔모로 진행
  const passed = applyAction(state, 1, { type: 'pass' }).state;
  assert.deepEqual(passed.phase, { kind: 'turn', seat: 1, afterCall: false, forbidden: [] });

  const ron = applyAction(state, 1, { type: 'ron' }).state;
  assert.equal(ron.phase.kind, 'ended');
  const r = ron.phase.kind === 'ended' ? ron.phase.result : null;
  assert.ok(r?.type === 'win');
  assert.deepEqual(r.wins.map((w) => [w.winner, w.from, w.tile]), [[1, 0, east]]);
  assert.ok(!r.wins[0].flags.tsumo && !r.wins[0].flags.chiihou);
});

test('더블론 / 두파 설정', () => {
  // 좌석1: 1z2z 샤보, 좌석2: 1z 단기. 친이 1z 를 버림
  const hands: [string, string, string, string] = ['147m258p369s3567z', TENPAI_1, '234m567p678s3331z', '369m258p369s4567z'];
  const wall = wallFromScenario({ hands, draws: '1z' });
  const discardEast = (rules = DEFAULT_RULES) => {
    const { state } = startRound({ seed: 0, wall, rules });
    const east = state.hands[0].concealed.find((t) => kindOf(t) === kindOfStr('1z'))!;
    return applyAction(state, 0, { type: 'discard', tile: east }).state;
  };
  let s = discardEast();
  assert.deepEqual(actingSeats(s), [1, 2]);
  s = applyAction(s, 2, { type: 'ron' }).state; // 늦게 앉은 사람이 먼저 응답해도
  assert.equal(s.phase.kind, 'response', '전원 응답 전엔 판정하지 않음');
  s = applyAction(s, 1, { type: 'ron' }).state;
  assert.ok(s.phase.kind === 'ended' && s.phase.result.type === 'win');
  assert.deepEqual(s.phase.result.wins.map((w) => w.winner), [1, 2]);

  let h = discardEast({ ...DEFAULT_RULES, doubleRon: false });
  h = applyAction(h, 2, { type: 'ron' }).state;
  h = applyAction(h, 1, { type: 'ron' }).state;
  assert.ok(h.phase.kind === 'ended' && h.phase.result.type === 'win');
  assert.deepEqual(h.phase.result.wins.map((w) => w.winner), [1], '두파: 방총자 다음 순서 우선');
});

test('황패유국: 텐파이 좌석 기록', async () => {
  const wall = wallFromScenario({ hands: [NOTEN_0, TENPAI_1, NOTEN_2, NOTEN_3] });
  const bots = [0, 1, 2, 3].map(() => new TsumogiriBot());
  const rec = await playRound({ seed: 0, wall }, bots, { onState: checkInvariants });
  assert.ok(rec.result.type === 'ryuukyoku' && rec.result.reason === 'exhaustive');
  assert.deepEqual(rec.result.tenpai, [1]);
  assert.equal(rec.final.discards.reduce((a, d) => a + d.length, 0), 70, '쯔모 가능 패 70장 전부 소진');
});

test('시점: 남의 손패/패산은 안 보임', () => {
  const { state } = startRound({ seed: 5 });
  const v = viewFor(state, 1);
  const json = JSON.stringify(v);
  assert.ok(!('hands' in v) && !('wall' in v));
  assert.deepEqual(v.handSizes, [14, 13, 13, 13]);
  assert.equal(v.drawnTile, null, '내 차례가 아니면 쯔모패 없음');
  for (const t of state.hands[0].concealed) {
    assert.ok(!v.hand.concealed.includes(t));
  }
  assert.ok(json.length < 5000);
  assert.equal(viewFor(state, 0).drawnTile, state.drawnTile);
});

test('퍼징: 랜덤/심플 봇 150국, 매 단계 불변 조건 + 리플레이 일치', async () => {
  for (let i = 0; i < 150; i++) {
    const players = [0, 1, 2, 3].map((s) => (s % 2 === i % 2 ? new RandomBot(`${i}:${s}`) : new SimpleBot()));
    const config = { seed: `fuzz-${i}`, dealer: (i % 4) as Seat };
    const rec = await playRound(config, players, { onState: checkInvariants });
    assert.equal(rec.final.phase.kind, 'ended');
    assert.deepEqual(replayRound(config, rec.log), rec.final);
  }
});

test('SimpleBot 은 화료 가능하면 화료', async () => {
  const wall = wallFromScenario({ hands: [TENPAI_1, NOTEN_0, NOTEN_2, NOTEN_3], draws: '1z' });
  const rec = await playRound({ seed: 0, wall }, [new SimpleBot(), new SimpleBot(), new SimpleBot(), new SimpleBot()]);
  assert.ok(rec.result.type === 'win' && rec.result.wins[0].from === null);
});

test('SimpleBot 은 고립 자패부터 버림', () => {
  const wall = wallFromScenario({ hands: ['123m456p789s2378m', NOTEN_0, NOTEN_2, NOTEN_3], draws: '7z' });
  const { state } = startRound({ seed: 0, wall });
  const a = new SimpleBot().decide(viewFor(state, 0), legalActions(state, 0)) as Extract<Action, { type: 'discard' }>;
  assert.equal(kindOf(a.tile), kindOfStr('7z'));
});
