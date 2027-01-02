import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, startRound, viewFor, legalActions, visibleCounts, type Action, type PlayerView } from '../src/core/round.ts';
import { wallFromScenario } from '../src/core/scenario.ts';
import { handDiscardOptions, type Seat } from '../src/core/hand.ts';
import { kindOf, kindToString, parseTiles } from '../src/core/tiles.ts';
import { handHelp } from '../tools/3d/hints.ts';
import { practice } from '../tools/3d/practice.ts';

function deal(draw: string, hand = '234m345p456s67s88m') {
  const wall = wallFromScenario({
    hands: [hand, '147m147p147s2345z', '258m258p258s2345z', '369m369p36s23456z'],
    draws: draw, dead: '11z77z9s',
  });
  const { state } = startRound({ seed: 1, wall });
  const v = viewFor(state, 0);
  v.discards[0].push({ tile: 124, tsumogiri: true });
  const ask = { legal: legalActions(state, 0), hints: handDiscardOptions(v.hand, visibleCounts(v)) };
  return { v, ask, draw: v.drawnTile! };
}

test('3D 도움말: 현재 텐파이와 타패 후 텐파이를 구별하고 합법 타패만 안내한다', () => {
  const { v, ask, draw } = deal('9m');
  const info = handHelp(v, ask, draw, false)!;
  assert.equal(info.tenpai, true);
  assert.deepEqual(info.waiting.map((w) => [kindToString(w.kind), w.remaining, w.ron, w.tsumo]),
    [['5s', 3, 2900, 3900], ['8s', 4, 2900, 3900]]);
  assert.equal(handHelp(v, ask, draw, true)!.waiting[0].ron, 5800);
  const changed = { ...v, drawnTile: v.hand.concealed.find((t) => kindToString(t >> 2) === '8m')! };
  const next = handHelp(changed, ask, null, false)!;
  assert.equal(next.tenpai, false);
  assert.ok(next.ready.includes(draw >> 2));
  assert.deepEqual(handHelp(v, { ...ask, legal: [] }, null, false)!.ready, []);
});

test('3D 도움말: 내 강과 방금 버린 패, 울린 패를 중복 없이 세고 후리텐이면 론을 표시하지 않는다', () => {
  const { v, ask, draw } = deal('8s');
  const info = handHelp(v, ask, draw, false)!;
  assert.equal(info.furiten, true);
  assert.deepEqual(info.waiting.map((w) => w.remaining), [3, 3]);
  assert.ok(info.waiting.every((w) => w.ron === null && w.tsumo !== null));
  const other = deal('9m');
  other.v.discards[1].push({ tile: 101, tsumogiri: false, calledBy: 2 });
  other.v.melds[2].push({ type: 'chi', from: 1, called: 101, tiles: [97, 101, 105] });
  const fixed = handHelp({ ...other.v, furiten: true }, null, null, false)!;
  assert.equal(fixed.waiting[1].remaining, 3);
  assert.equal(fixed.waiting[0].ron, null);
  const called = { ...other.v, drawnTile: null };
  assert.equal(handHelp(called, null, null, false)!.tenpai, false);
  const used = new Set<number>();
  called.hand = { concealed: parseTiles('234p456p789s1m', used), melds: [{ type: 'pon', tiles: parseTiles('111m', used) }] };
  assert.equal(handHelp(called, null, null, false)!.tenpai, false, '부로까지 합쳐 1만을 네 장 다 썼다');
});

test('3D 도움말: 적5를 남길 때와 버릴 때를 구분하고, 역이 없으면 론 점수도 없다', () => {
  const { v, ask, draw } = deal('0s');
  const ordinary = v.hand.concealed.find((t) => t !== draw && t >> 2 === draw >> 2)!;
  const actual = handHelp(v, ask, null, false)!.waiting[0];
  assert.equal(actual.tsumo, 7800, '지금 뽑은 적5로 쯔모할 때는 적도라를 센다');
  const keepRed = handHelp(v, ask, ordinary, false)!.waiting;
  const discardRed = handHelp(v, ask, draw, false)!.waiting;
  assert.ok(keepRed.length && discardRed.length);
  assert.ok(keepRed[0].tsumo! > discardRed[0].tsumo!);
  const noYaku = deal('5z', '123m234p789p46s99m');
  const wait = handHelp(noYaku.v, noYaku.ask, noYaku.draw, false)!.waiting[0];
  assert.equal(wait.ron, null);
  assert.ok(wait.tsumo);
});

test('3D 도움말: 현재 론할 수 있는 일반 5는 이후 남은 적5와 구분한다', () => {
  const { v } = deal('9m');
  const [tile, indicator] = [89, 90, 91].filter((x) => !v.hand.concealed.includes(x));
  const response: PlayerView = {
    ...v, drawnTile: null, hand: { ...v.hand, concealed: v.hand.concealed.slice(0, 13) },
    phase: { kind: 'response', reason: 'discard', tile, from: 3 }, doraIndicators: [indicator],
  };
  const w = handHelp(response, null, null, false)!.waiting[0];
  assert.equal(w.remaining, 1);
  assert.equal(w.ron, 11600);
});

test('3D 첫판 연습: 실제 합법 행동으로 北 타패, 發 리치, 8만 쯔모가 이어진다', () => {
  const game = practice();
  const turns = [];
  for (;;) {
    const step = game.next();
    if (step.done) {
      assert.equal(step.value.phase.kind, 'ended');
      assert.equal(handHelp(step.value, null, null, false), null);
      break;
    }
    const { view, hints, action, turn, between } = step.value;
    assert.deepEqual(between.map((v) => v.phase.kind === 'turn' && v.phase.seat), turn ? [1, 2, 3] : []);
    const help = handHelp(view, { legal: [action], hints }, action.type === 'discard' ? action.tile : null, action.type === 'discard' && !!action.riichi)!;
    if (action.type === 'discard' && action.riichi) assert.deepEqual(help.waiting.map((w) => kindToString(w.kind)), ['5m', '8m']);
    turns.push(action.type === 'discard' ? [kindToString(action.tile >> 2), !!action.riichi] : action.type);
  }
  assert.deepEqual(turns, [['4z', false], ['6z', true], 'tsumo']);
});

test('3D 도움말: 더블리치를 선언한 뒤 누가 울어도 예상 점수가 줄지 않는다', () => {
  const wall = wallFromScenario({
    hands: ['234m345p456s67s88m', '147m147p147s2345z', '99m258p258s23456z', '369m369p36s23456z'],
    draws: '9m', dead: '11z77z9s',
  });
  let state = startRound({ seed: 1, wall }).state;
  const act = (seat: Seat, type: Action['type']) => {
    const action = legalActions(state, seat).find((a) => a.type === type && (a.type !== 'discard' || (!!a.riichi && kindToString(kindOf(a.tile)) === '9m')));
    assert.ok(action, type);
    state = applyAction(state, seat, action).state;
  };
  act(0, 'discard');
  act(2, 'pon');
  const v = viewFor(state, 0);
  assert.equal(v.doubleRiichi, true);
  assert.equal(viewFor(state, 1).doubleRiichi, false);
  assert.ok(v.melds.some((m) => m.length));
  const { waiting } = handHelp(v, null, null, false)!;
  // 선언하기 직전에 본 점수와 같아야 한다
  const start = startRound({ seed: 1, wall }).state, before = viewFor(start, 0);
  const ask = { legal: legalActions(start, 0), hints: handDiscardOptions(before.hand, visibleCounts(before)) };
  const declared = handHelp(before, ask, before.drawnTile, true)!;
  assert.deepEqual(waiting.map((w) => w.ron), declared.waiting.map((w) => w.ron));
});
