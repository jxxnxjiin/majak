import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWall, deal, draw, drawRinshan, revealDora, doraIndicators, tilesLeft, doraKinds } from '../src/core/wall.ts';

test('패산은 136장 전부, 중복 없음', () => {
  const w = createWall('abc');
  const all = [...w.live, ...w.dead];
  assert.equal(all.length, 136);
  assert.equal(new Set(all).size, 136);
  assert.equal(w.dead.length, 14);
});

test('같은 시드 → 같은 패산, 다른 시드 → 다른 패산', () => {
  assert.deepEqual(createWall(42), createWall(42));
  assert.notDeepEqual(createWall(42).live, createWall(43).live);
});

test('배패 후 쯔모 가능 70장', () => {
  const [hands, w] = deal(createWall(1));
  assert.equal(hands.length, 4);
  for (const h of hands) assert.equal(h.length, 13);
  assert.equal(tilesLeft(w), 70);
  const [t, w2] = draw(w);
  assert.equal(t, w.live[0]);
  assert.equal(tilesLeft(w2), 69);
});

test('깡: 영상패를 가져가고 쯔모산이 1장 줄어듦, 도라 추가', () => {
  const [, w] = deal(createWall(7));
  const [r, w2] = drawRinshan(w);
  assert.equal(r, w.dead[0]);
  assert.equal(tilesLeft(w2), 69);
  const w3 = revealDora(w2);
  assert.equal(doraIndicators(w3).length, 2);
  assert.equal(doraKinds(w3).length, 2);
  const [r2] = drawRinshan(w3);
  assert.equal(r2, w.dead[1]);
});

test('원본 Wall 은 변하지 않음 (순수 함수)', () => {
  const w = createWall(5);
  const before = JSON.stringify(w);
  draw(w); deal(w); drawRinshan(w); revealDora(w);
  assert.equal(JSON.stringify(w), before);
});
