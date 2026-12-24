import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
// @ts-expect-error 브라우저용 JS 라 타입 선언이 없음
import { CAST, SEATED } from '../public/3d/characters/index.js';
// @ts-expect-error 브라우저용 JS 라 타입 선언이 없음
import { defineCharacter } from '../public/3d/characters/define.js';
// @ts-expect-error 브라우저용 JS 라 타입 선언이 없음
import { moveWeights, SPLIT, TELLS } from '../public/3d/characters/motion.js';

// @ts-expect-error 브라우저용 JS 라 타입 선언이 없음
import { DEFAULT, FIELDS, fromRecipe, normalize, PRESETS, randomRecipe } from '../public/3d/characters/recipe.js';

test('캐릭터 파일은 모두 목록에 있고, 앉는 자리는 서로 다른 세 캐릭터다', () => {
  const files = readdirSync(new URL('../public/3d/characters/cast/', import.meta.url)).map((f) => f.replace(/\.js$/, ''));
  assert.deepEqual(Object.keys(CAST).sort(), [...files, ...Object.keys(PRESETS)].sort());
  assert.equal(new Set(SEATED).size, 3);
  for (const id of SEATED) assert.ok(CAST[id], id);
  for (const id of Object.keys(CAST)) assert.ok(existsSync(new URL(`../public/3d/characters/portraits/${id}.png`, import.meta.url)), `초상화가 없음: ${id} (/characters.html?portraits)`);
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

test('레시피: 모르는 값은 기본값이 되고, 시작 모습과 아무렇게나 고른 모습은 그대로 남는다', () => {
  for (const junk of [null, 'x', 7, [], { skin: 'red', hair: '__proto__', jaw: 99, eyeGap: NaN, outfit: 'constructor', extra: 1 }]) assert.deepEqual(normalize(junk), DEFAULT);
  for (const { recipe } of Object.values<{ recipe: object }>(PRESETS)) assert.deepEqual(normalize(recipe), recipe);
  for (let i = 0; i < 300; i++) {
    const r = randomRecipe(() => ((i * 7919 + 13) % 997) / 997);
    assert.deepEqual(normalize(r), r);
    fromRecipe('x', '엑스', r); // 필수 설정 검사를 통과한다
  }
});

test('눈동자 색은 들킴 신호(주황, 빨강)와 헷갈리지 않는다', () => {
  for (const c of FIELDS.iris.colors) assert.ok((c >> 16) < 0x90, c.toString(16));
});
