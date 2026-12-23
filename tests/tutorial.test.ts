/** 첫판 연습: 설명이 말하는 대로 판이 흘러가는지 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessons } from '../src/server/tutorial.ts';
import { sameAction, type Action } from '../src/core/round.ts';

test('연습: 세 판이 설명대로 끝난다 (쯔모 → 론 → 남이 대신 쏘임)', () => {
  // 할 수 없는 행동, 설명이 없는 차례, 남은 설명이 있으면 만들다가 예외가 난다
  const ends = lessons().map(({ info }) => info.wins.map((w) => [w.winner, w.from]));
  assert.deepEqual(ends, [[[0, null]], [[0, 1]], [[2, 1]]]);
  assert.equal(lessons()[2].info.deltas[0], 1000); // 잡기로 번 점수를 지켰다
});

test('연습: 시키는 행동은 고를 수 있는 것이고, 설명 없이 멈추지 않는다', () => {
  for (const { frames } of lessons()) {
    for (const f of frames) {
      assert.equal(f.want === null, f.say === null);
      if (f.legal.length) assert.ok(f.legal.some((a) => sameAction(a, f.want as Action)));
    }
    assert.equal(frames.at(-1)!.view.phase.kind, 'ended');
  }
});

test('연습: 3판에서 뽑은 4삭은 설명대로 정말 위험하고, 멍봇은 6삭을 들고 있다', () => {
  const { frames, info } = lessons()[2];
  const peek = frames.find((f) => f.want?.type === 'peek')!.want as { tile: number };
  assert.equal(peek.tile >> 2, 23);
  const last = frames.findLast((f) => f.want?.type === 'discard')!;
  assert.equal(last.view.drawnTile! >> 2, 21);
  assert.equal(info.wins[0].tile >> 2, 24); // 5·6삭으로 4·7삭을 기다렸다
});
