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
/** 이미 한 번 버린 뒤 (첫 순 리치는 더블리치라서) */
const later = (v: PlayerView): PlayerView => ({ ...v, discards: [[{ tile: 124, tsumogiri: true }], [], [], []] });
const analyze = (v: PlayerView, s: ReturnType<typeof setup>['state'], tile: string) =>
  analyzeTenpai(v, removeTile(v.hand, tileIn(s, 0, tile)), DEFAULT_RULES, kindOfStr(tile));

test('양면 핑후탕야오: 대기별 역, 점수, 남은 장수', () => {
  const { state, view } = setup('234m345p456s67s88m', '9m');
  assert.equal(view.hand.concealed.length, 14);
  const t = analyze(later(view), state, '9m')!;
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
  const w = analyze(later(view), state, '5z')!.waits[0];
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

test('리치 후 론을 넘기면 다음 타패를 골라도 후리텐 그대로', () => {
  const { state, view } = setup('234m345p456s67s88m', '9m');
  const v = { ...view, furiten: true, riichi: [true, false, false, false] };
  assert.equal(analyze(v, state, '9m')!.furiten, true);
  assert.equal(analyze({ ...v, riichi: view.riichi }, state, '9m')!.furiten, false, '리치 전이면 타패로 풀림');
});

test('첫 순 리치는 더블리치로 계산', () => {
  const { state, view } = setup('234m345p456s67s88m', '9m');
  const w8 = (v: PlayerView) => analyze(v, state, '9m')!.waits[1];
  assert.equal(w8(view).riichiRon?.points, 11600);
  const later = { ...view, discards: [[{ tile: tileIn(state, 0, '9m'), tsumogiri: true }], [], [], []] };
  assert.equal(analyzeTenpai(later, removeTile(view.hand, tileIn(state, 0, '9m')), DEFAULT_RULES)!.waits[1].riichiRon?.points, 5800);
  assert.equal(w8({ ...view, riichi: [true, false, false, false], doubleRiichi: true }).ron?.points, 11600);
});

test('남은 장수: 방금 쯔모한 대기패도 보이는 패. 일반 5가 다 보이면 적5로 계산', () => {
  const { state, view } = setup('234m345p456s67s88m', '8s');
  const t = analyzeTenpai(view, removeTile(view.hand, tileIn(state, 0, '8s')), DEFAULT_RULES)!;
  assert.deepEqual(t.waits.map((w) => w.remaining), [3, 3]);
  const mine = view.hand.concealed.find((x) => x >> 2 === kindOfStr('5s'))!;
  const others = [89, 90, 91].filter((x) => x !== mine).map((tile) => ({ tile, tsumogiri: true }));
  const red = analyzeTenpai({ ...view, discards: [[], others, [], []] }, removeTile(view.hand, tileIn(state, 0, '8s')), DEFAULT_RULES)!;
  assert.deepEqual([red.waits[0].remaining, red.waits[0].ron?.dora], [1, 1]);
});

test('론을 고르는 순간에는 실제로 나온 패로 점수를 낸다 (적5 로 가정하지 않음)', () => {
  const { state, view } = setup('234m345p456s67s88m', '9m');
  const five = [88, 89, 90, 91].filter((t) => !view.hand.concealed.includes(t)); // 5s. 88 이 적5
  assert.ok(five.includes(88));
  const [offered, indicator] = five.filter((t) => t !== 88);
  const v = {
    ...later(view), doraIndicators: [indicator],
    discards: [[{ tile: 124, tsumogiri: true }], [], [], [{ tile: offered, tsumogiri: true }]],
    phase: { ...view.phase, kind: 'response', from: 3, tile: offered },
  } as unknown as PlayerView;
  const w = analyze(v, state, '9m')!.waits[0];
  assert.equal(w.remaining, 1);
  assert.equal(w.ron?.dora, 2); // 6s 두 장. 적5 로 가정하면 3
});

test('후리텐 리치 미리보기: 쯔모 점수에 리치가 들어간다', () => {
  const { state, view } = setup('234m345p456s67s88m', '8s');
  const t = analyze(view, state, '8s')!;
  assert.ok(t.furiten);
  assert.ok(t.waits[0].riichiTsumo!.yaku.includes('더블리치'));
});
