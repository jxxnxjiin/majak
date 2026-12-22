import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.ts';
import { nextTells, TELL_PROFILES } from '../src/game/tells.ts';

/** 같은 상황을 여러 번 굴려서 버릇이 나온 비율 */
function rate(profile: number, shanten: number, riichi = false): number {
  const rng = createRng(`tell:${profile}:${shanten}`);
  const n = 4000;
  let shown = 0;
  for (let i = 0; i < n; i++) shown += nextTells([], 1, { shanten, riichi }, TELL_PROFILES[profile], rng).length;
  return shown / n;
}

test('버릇: 모든 봇이 텐파이일 때 더 자주 나오지만, 확실한 증거는 아님', () => {
  for (let p = 0; p < TELL_PROFILES.length; p++) {
    assert.ok(rate(p, 0) > rate(p, 1) * 1.5, `프로필 ${p}`);
    assert.ok(rate(p, 1) > rate(p, 3));
    assert.ok(rate(p, 0) < 0.95 && rate(p, 3) > 0.01);
  }
});

test('버릇: 리치하면 사라지고, 다른 좌석은 건드리지 않음', () => {
  assert.equal(rate(0, 0, true), 0);
  assert.deepEqual(nextTells([1, 3], 1, { shanten: 0, riichi: true }, TELL_PROFILES[0], createRng(1)), [3]);
});
