import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
// @ts-expect-error 브라우저용 JS 라 타입 선언이 없음
import { CAST, SEATED } from '../public/3d/characters/index.js';
// @ts-expect-error 브라우저용 JS 라 타입 선언이 없음
import { defineCharacter } from '../public/3d/characters/define.js';
// @ts-expect-error 브라우저용 JS 라 타입 선언이 없음
import { gripWeight, moveWeights, SPLIT, spring, TELLS } from '../public/3d/characters/motion.js';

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

for (const [name, path] of [['요요', 'yoyo/yoyo.glb'], ['연화', 'yeonhwa/yeonhwa.glb'], ['묘묘', 'myomyo/myomyo.glb']]) {
  test(`${name}의 GLB에는 표정과 스킨이 있고 별도 해독기가 필요 없다`, () => {
    const file = readFileSync(new URL(`../public/3d/characters/figures/${path}`, import.meta.url));
    assert.ok(file.length <= 3_000_000);
    assert.equal(file.toString('ascii', 0, 4), 'glTF');
    assert.equal(file.readUInt32LE(4), 2);
    assert.equal(file.readUInt32LE(8), file.length);
    const scene = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
    assert.deepEqual(scene.extensionsRequired ?? [], []);
    const parts = Object.fromEntries(scene.meshes.map((m: { name: string }) => [m.name, m]));
    for (const name of ['Lids', 'Eyes']) {
      assert.deepEqual(parts[name].extras.targetNames, ['blink', 'happy', 'sad']);
      assert.equal(parts[name].primitives[0].targets.length, 3);
    }
    assert.deepEqual(parts.Face.extras.targetNames, ['happy', 'sad']);
    const sleeve = parts.Sleeve.primitives[0].attributes;
    assert.ok('JOINTS_0' in sleeve && 'WEIGHTS_0' in sleeve);
    assert.ok(scene.skins[0].joints.length >= 4);
    const bones = scene.skins[0].joints.map((i: number) => scene.nodes[i].name);
    for (const bone of ['Shoulder', 'Upper', 'Elbow', 'Fore', 'Palm']) assert.ok(bones.includes(bone), bone);
    // 한쪽 팔만 저장하고 게임에서 반대편 팔을 복제한다.
    let triangles = 0;
    for (const mesh of scene.meshes) {
      for (const primitive of mesh.primitives) {
        triangles += scene.accessors[primitive.indices].count / 3 * (mesh.name === 'Sleeve' ? 2 : 1);
      }
    }
    assert.ok(triangles <= 100_000, `${triangles}개`);
    if (name === '묘묘') {
      for (const part of ['Ribbons', 'Lap', 'Braid', 'Sash', 'Silk', 'Petticoat', 'Lace', 'Stockings', 'Shoes']) {
        assert.ok(parts[part], part);
      }
      assert.ok('TEXCOORD_0' in parts.Silk.primitives[0].attributes);
      // 어깨를 기준으로 저장된 두 관절에서 위팔과 아래팔 길이를 각각 잰다.
      const distance = (joint: string) => Math.hypot(...scene.nodes.find((n: { name: string }) => n.name === joint).translation);
      const upper = distance('Elbow'), fore = distance('Palm') - upper;
      assert.ok(upper >= .96 && upper <= 1);
      assert.ok(fore >= .99 && fore <= 1.03);
      // 귀를 뺀 정수리와 밑창, 팔을 편 상태의 중지 끝을 기준으로 한다.
      const bounds = (name: string) => scene.accessors[parts[name].primitives[0].attributes.POSITION];
      const height = 2.035 + .86 * bounds('Hair').max[1] - bounds('Shoes').min[1];
      const arm = -bounds('Sleeve').min[1];
      const face = .86 * (bounds('Face').max[1] - bounds('Face').min[1]);
      assert.ok(arm / height >= .41 && arm / height <= .43);
      const hand = arm - distance('Palm');
      assert.ok(hand / face >= .67 && hand / face <= .73);
    }
  });
}

test('버리기 전에는 패를 쥐고, 놓은 뒤에는 손을 편다', () => {
  assert.equal(gripWeight(0), 0);
  assert.equal(gripWeight(.3), 1);
  assert.equal(gripWeight(.6), 0);
  assert.equal(gripWeight(1), 0);
});

test('머리카락과 옷의 흔들림은 프레임률에 관계없이 가라앉는다', () => {
  const short = spring(), long = spring();
  for (let i = 0; i < 11; i++) short(1, 1 / 60);
  assert.ok(Math.abs(short(1, 1 / 60) - long(1, .2)) < 1e-10);
  assert.ok(Math.abs(long(0, 2)) < .00001);
});
