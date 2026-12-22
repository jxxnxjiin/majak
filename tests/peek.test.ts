import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.ts';
import { beginPeek, forgetGone, HOLD_MS, penaltyDeltas, PEEKS_PER_ROUND, startPeek, stopPeek, tickPeek, type Gaze, type PeekState } from '../src/game/peek.ts';

const HANDS = [[0, 1], [10, 11, 12, 13], [20], [30, 31]];
const rng = createRng('peek');
const run = (s: PeekState, ms: number) => {
  for (let t = 0; t < ms; t += 100) s = tickPeek(s, 100, HANDS, rng);
  return s;
};
const withGaze = (s: PeekState, gaze: Gaze, remaining: number): PeekState => ({
  ...s, watchers: s.watchers.map((w) => (w.seat === 3 ? { ...w, gaze, remaining } : w)),
});
const calm = (s: PeekState): PeekState => ({ ...s, watchers: s.watchers.map((w) => ({ ...w, gaze: 'away', remaining: 1e6 })) });
const fresh = () => calm(startPeek(0, rng));

test('훔쳐보기: 끝까지 보면 상대 손패 한 장, 횟수 제한, 같은 패는 다시 안 나옴', () => {
  let s = fresh();
  assert.equal(run(beginPeek(s, 1), HOLD_MS - 100).seen.length, 0);
  for (let i = 0; i < PEEKS_PER_ROUND + 1; i++) s = run(beginPeek(s, 1), HOLD_MS);
  assert.equal(s.seen.length, PEEKS_PER_ROUND);
  assert.equal(new Set(s.seen.map((x) => x.tile)).size, PEEKS_PER_ROUND);
  assert.ok(s.seen.every((x) => x.seat === 1 && HANDS[1].includes(x.tile)));
  const gone = s.seen[0].tile;
  assert.ok(!forgetGone(s, HANDS.map((h) => h.filter((t) => t !== gone))).seen.some((x) => x.tile === gone));
});

test('훔쳐보기: 나를 쳐다보는 봇이 있으면 들키고, 그 국엔 더 못 봄. 벌점 합은 0', () => {
  const s = run(beginPeek(withGaze(fresh(), 'turning', 300), 1), HOLD_MS);
  assert.deepEqual([s.caughtBy, s.target, s.seen.length], [3, null, 0]);
  assert.equal(beginPeek(s, 1), s);
  assert.deepEqual(penaltyDeltas(s, 0), [-1000, 0, 0, 1000]);
  assert.deepEqual(penaltyDeltas(fresh(), 0), [0, 0, 0, 0]);
});

test('훔쳐보기: 고개를 돌리는 동안 손을 떼면 안 들킴, 자기 자신은 못 봄', () => {
  let s = beginPeek(withGaze(fresh(), 'turning', 700), 1);
  s = run(stopPeek(run(s, 500)), 2000);
  assert.equal(s.caughtBy, null);
  assert.equal(beginPeek(s, 0).target, null);
});

test('훔쳐보기: 봇이 모두 막 고개를 돌린 직후라면 항상 안전', () => {
  for (let i = 0; i < 300; i++) assert.equal(run(beginPeek(startPeek(0, rng), 2), HOLD_MS).caughtBy, null);
});

test('훔쳐보기: 이미 쳐다보는 봇이 있으면, 곧 눈을 돌릴 참이어도 시작하자마자 들킴', () => {
  assert.equal(beginPeek(withGaze(fresh(), 'watching', 50), 1).caughtBy, 3);
});
