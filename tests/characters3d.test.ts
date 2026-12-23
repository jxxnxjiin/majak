import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
// @ts-expect-error 브라우저용 JS 라 타입 선언이 없음
import { CAST, SEATED } from '../public/3d/characters/index.js';
// @ts-expect-error 브라우저용 JS 라 타입 선언이 없음
import { defineCharacter } from '../public/3d/characters/define.js';
// @ts-expect-error 브라우저용 JS 라 타입 선언이 없음
import { moveWeights, SPLIT, TELLS } from '../public/3d/characters/motion.js';

test('캐릭터 파일은 모두 목록에 있고, 앉는 자리는 서로 다른 세 캐릭터다', () => {
  const files = readdirSync(new URL('../public/3d/characters/cast/', import.meta.url)).map((f) => f.replace(/\.js$/, ''));
  assert.deepEqual(Object.keys(CAST).sort(), files.sort());
  assert.equal(new Set(SEATED).size, 3);
  for (const id of SEATED) assert.ok(CAST[id], id);
});

test('필수 설정이 빠지거나 틀리면 이유를 알려 준다', () => {
  const ok = { id: 'x', name: '엑스', colors: { fur: 1, light: 2, coat: 3, tie: 4 }, tell: 'tap', hint: '톡톡', face() {} };
  assert.equal(defineCharacter(ok).eyes.size, 1);
  assert.equal(defineCharacter({ ...ok, hat: null }).hat, null);
  for (const [bad, why] of [
    [{ id: 'X' }, /id/], [{ name: '' }, /name/], [{ colors: { fur: 1 } }, /colors\.light/], [{ tell: 'dance' }, /tell/],
    [{ hint: '' }, /hint/], [{ face: undefined }, /face/], [{ hat: 'top' }, /hat/], [{ touch: [1, 2] }, /touch/], [{ colour: 1 }, /colour/],
  ] as const) assert.throws(() => defineCharacter({ ...ok, ...bad }), why);
});

test('속임수와 딴짓은 갈라지기 전까지 구별할 수 없고, 끝나면 손이 제자리로 온다', () => {
  assert.ok(SPLIT >= 0.25);
  for (let f = 0; f <= SPLIT; f += 0.01) assert.equal(moveWeights(f).goal, 0);
  assert.equal(moveWeights(1).back, 1);
});

test('버릇은 몸, 왼손, 고개만 움직인다', () => {
  for (const [name, tell] of Object.entries<(t: number, p: number) => object>(TELLS))
    for (let t = 0; t < 5; t += 0.05) for (const k of Object.keys(tell(t, t + 1.7))) assert.ok(['bodyX', 'handY', 'look'].includes(k), `${name}: ${k}`);
});
