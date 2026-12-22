import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeTenpai } from '../src/core/waitAnalysis.ts';
import { DEFAULT_RULES } from '../src/core/rules.ts';
import { removeTile } from '../src/core/hand.ts';
import { startRound, viewFor, type PlayerView } from '../src/core/round.ts';
import { wallFromScenario } from '../src/core/scenario.ts';
import { kindToString } from '../src/core/tiles.ts';
import { kindOfStr, tileIn } from './helpers.ts';

/** 친이 hand 를 들고 draw 를 쯔모한 상태. 도라 표시패는 9s (도라 1s) */
function setup(hand: string, draw: string) {
  const wall = wallFromScenario({ hands: [hand, '147m147p147s2345z', '258m258p258s2345z', '369m369p36s23456z'], draws: draw, dead: '11z77z9s' });
  const { state } = startRound({ seed: 1, wall });
  return { state, view: viewFor(state, 0) };
}
const analyze = (v: PlayerView, s: ReturnType<typeof setup>['state'], tile: string) =>
  analyzeTenpai(v, removeTile(v.hand, tileIn(s, 0, tile)), DEFAULT_RULES, kindOfStr(tile));

test('양면 핑후탕야오: 대기별 역, 점수, 남은 장수', () => {
  const { state, view } = setup('234m345p456s67s88m', '9m');
  assert.equal(view.hand.concealed.length, 14);
  const t = analyze(view, state, '9m')!;
  assert.deepEqual(t.waits.map((w) => kindToString(w.kind)), ['5s', '8s']);
  const [w5] = t.waits;
  assert.deepEqual(w5.ron?.yaku.sort(), ['탕야오', '핑후']);
  assert.equal(w5.ron?.points, 2900); // 친 2판 30부
  assert.equal(w5.tsumo?.points, 1300 * 3); // 친 3판 20부 (멘젠쯔모)
  assert.equal(w5.riichiRon?.han, 3);
  assert.equal(w5.remaining, 3); // 내 손에 5s 한 장
  assert.equal(t.furiten, false);
});

test('역 없음: 론은 안 되고 리치하면 됨', () => {
  const { state, view } = setup('123m234p789p46s99m', '5z');
  const w = analyze(view, state, '5z')!.waits[0];
  assert.equal(w.ron, null);
  assert.deepEqual(w.tsumo?.yaku, ['멘젠쯔모']);
  assert.deepEqual(w.riichiRon?.yaku, ['리치']);
});

test('버리는 패가 대기패면 후리텐, 노텐이면 null', () => {
  const { state, view } = setup('234m345p456s67s88m', '8s');
  assert.equal(analyze(view, state, '8s')!.furiten, true);
  const far = setup('234m345p456s67s88m', '9m');
  assert.equal(analyze(far.view, far.state, '8m'), null);
});
