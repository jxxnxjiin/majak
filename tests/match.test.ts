import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyRoundResult, ranking, startMatch, nextRoundConfig, type MatchState } from '../src/core/match.ts';
import { startRound, type RoundResult, type RoundState, type WinInfo } from '../src/core/round.ts';
import { playMatch } from '../src/game/playMatch.ts';
import { SimpleBot } from '../src/players/simpleBot.ts';
import { RandomBot } from '../src/players/testBots.ts';
import type { Seat } from '../src/core/hand.ts';

/** 정산 결과만 지정한 가짜 종료 국 */
function ended(result: RoundResult, deltas: [number, number, number, number] = [0, 0, 0, 0], sticks = 0): RoundState {
  const { state } = startRound({ seed: 0 });
  return { ...state, phase: { kind: 'ended', result, settlement: { deltas, riichiSticks: sticks } } };
}
const winBy = (winner: Seat, from: Seat | null = null): RoundResult => ({ type: 'win', wins: [{ winner, from } as WinInfo] });
const draw = (tenpai: Seat[]): RoundResult => ({ type: 'ryuukyoku', reason: 'exhaustive', tenpai, nagashi: [] });

function at(roundIndex: number, scores = [25000, 25000, 25000, 25000], extra: Partial<MatchState> = {}): MatchState {
  return { ...startMatch({ seed: 0 }), roundIndex, scores, ...extra };
}

test('친 화료 → 연짱 + 본장, 자 화료 → 친 넘김 + 본장 0', () => {
  let m = applyRoundResult(at(0), ended(winBy(0)));
  assert.deepEqual([m.roundIndex, m.honba], [0, 1]);
  m = applyRoundResult(m, ended(winBy(2)));
  assert.deepEqual([m.roundIndex, m.honba], [1, 0]);
});

test('유국: 친 텐파이면 연짱, 노텐이면 넘김 — 둘 다 본장 +1. 도중유국은 연짱', () => {
  assert.deepEqual([applyRoundResult(at(1), ended(draw([1]))).roundIndex, applyRoundResult(at(1), ended(draw([1]))).honba], [1, 1]);
  assert.deepEqual([applyRoundResult(at(1), ended(draw([0]))).roundIndex, applyRoundResult(at(1), ended(draw([0]))).honba], [2, 1]);
  const ab = applyRoundResult(at(1), ended({ type: 'ryuukyoku', reason: 'suufon' }));
  assert.deepEqual([ab.roundIndex, ab.honba], [1, 1]);
});

test('점수/공탁 반영, 다음 국 설정', () => {
  const m = applyRoundResult(at(0), ended(winBy(1, 0), [-8000, 8000, 0, 0], 2));
  assert.deepEqual(m.scores, [17000, 33000, 25000, 25000]);
  assert.equal(m.riichiSticks, 2);
  const cfg = nextRoundConfig(m);
  assert.deepEqual([cfg.dealer, cfg.roundWind, cfg.roundNumber, cfg.riichiSticks], [1, 27, 2, 2]);
  assert.deepEqual(cfg.scores, [17000, 33000, 25000, 25000]);
});

test('토비: 0점 미만이면 즉시 종료 (0점은 계속)', () => {
  assert.ok(applyRoundResult(at(0), ended(winBy(1, 0), [-25100, 25100, 0, 0])).ended);
  assert.ok(!applyRoundResult(at(0), ended(winBy(1, 0), [-25000, 25000, 0, 0])).ended);
});

test('오라스: 자 화료 + 30000 이상 있으면 종료, 아무도 없으면 서입', () => {
  assert.ok(applyRoundResult(at(7, [31000, 25000, 24000, 20000]), ended(winBy(1, 2))).ended);
  const w = applyRoundResult(at(7, [29000, 27000, 24000, 20000]), ended(winBy(1, 2)));
  assert.ok(!w.ended);
  assert.equal(w.roundIndex, 8, '서1국');
  assert.ok(applyRoundResult(at(8, [31000, 25000, 24000, 20000]), ended(winBy(1, 2))).ended, '서입은 30000 넘으면 바로 종료');
  assert.ok(applyRoundResult(at(11, [29000, 27000, 24000, 20000]), ended(winBy(1, 2))).ended, '서4국 끝나면 종료');
});

test('오라스 친(좌석3) 연짱: 1등이면 종료(아가리야메), 아니면 계속', () => {
  assert.ok(applyRoundResult(at(7, [25000, 20000, 20000, 35000]), ended(winBy(3))).ended);
  assert.ok(!applyRoundResult(at(7, [35000, 20000, 20000, 25000]), ended(winBy(3))).ended);
});

test('종료 시 남은 공탁은 1등에게, 동점은 기가에 가까운 순', () => {
  const m = applyRoundResult(at(7, [31000, 31000, 20000, 18000]), ended(draw([]), [0, 0, 0, 0], 3));
  assert.ok(m.ended);
  assert.deepEqual(m.scores, [34000, 31000, 20000, 18000]);
  assert.deepEqual(ranking([30000, 30000, 20000, 20000]), [0, 1, 2, 3]);
});

test('반장전 퍼징: 점수 총합 보존 (점수 + 공탁 = 100000), 반드시 종료', async () => {
  for (let i = 0; i < 12; i++) {
    const players = [0, 1, 2, 3].map((s) => (s === i % 4 ? new RandomBot(`${i}:${s}`) : new SimpleBot()));
    const rec = await playMatch({ seed: `match-${i}`, length: i % 2 ? 'east' : 'south' }, players, {
      onRoundEnd: (m) => assert.equal(m.scores.reduce((a, b) => a + b, 0) + m.riichiSticks * 1000, 100000),
    });
    assert.ok(rec.final.ended);
    assert.equal(rec.final.riichiSticks, 0);
  }
});

test('서입: 친이 연짱해도 누구든 30000 이상이면 바로 종료', () => {
  assert.ok(applyRoundResult(at(8, [24500, 30500, 22000, 23000]), ended(draw([0, 1, 2, 3]))).ended);
  assert.ok(!applyRoundResult(at(8, [24500, 29500, 23000, 23000]), ended(draw([0, 1, 2, 3]))).ended);
});
