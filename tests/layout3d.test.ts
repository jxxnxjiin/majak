import test from 'node:test';
import assert from 'node:assert/strict';
import { SEATS, startRound, viewFor, type PlayerView } from '../src/core/round.ts';
import { playRound } from '../src/game/playRound.ts';
import { doraFromIndicator } from '../src/core/tiles.ts';
import { RandomBot } from '../src/players/testBots.ts';
// @ts-expect-error 브라우저용 JS 라 타입 선언이 없음
import { doraKind, handStrip, layoutTable, W, H, D } from '../public/3d/layout.js';

interface Placement { key: string; zone: string; id: number | null; rel: number; x: number; y: number; z: number; pose: string; side: boolean }

/** 월드 좌표에서 패가 차지하는 상자 [중심, 반폭] x 3축 */
function box(p: Placement): Array<[number, number]> {
  const lying = p.pose === 'up' || p.pose === 'down';
  let hx = W / 2, hz = lying ? H / 2 : D / 2;
  const hy = lying ? D / 2 : H / 2;
  if (p.side) [hx, hz] = [hz, hx];
  let [x, z] = [p.x, p.z];
  for (let i = 0; i < p.rel; i++) {
    [x, z] = [z, -x];
    [hx, hz] = [hz, hx];
  }
  return [[x, hx], [p.y, hy], [z, hz]];
}

test('3D 배치: 모든 패가 한 번씩만 놓이고, 남의 패는 숨겨지고, 서로 겹치지 않음', async () => {
  let kans = 0;
  for (let seed = 0; seed < 25; seed++) {
    let step = 0;
    await playRound({ seed: `layout:${seed}` }, SEATS.map((s) => new RandomBot(`${seed}:${s}`)), {
      onState: (state) => {
        if (step++ % 7 !== 0 && state.phase.kind !== 'ended') return;
        const me = SEATS[step % 4];
        const v: PlayerView = viewFor(state, me);
        const ps: Placement[] = layoutTable(v);
        const called = v.discards.flat().filter((d) => d.calledBy === undefined).length;
        const melds = v.melds.flat().reduce((n, m) => n + m.tiles.length, 0);
        const hands = v.handSizes.reduce((a, b) => a + b, 0);
        assert.equal(ps.length, v.tilesLeft + called + melds + hands);
        assert.equal(new Set(ps.map((p) => p.key)).size, ps.length, '키 중복');
        for (const p of ps) if (p.zone === 'hand') assert.equal(p.id === null, p.rel !== 0);
        kans += v.melds.flat().filter((m) => m.type.endsWith('kan')).length;

        const boxes = ps.map(box);
        for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
          const hit = boxes[i].every(([c, h], axis) => Math.abs(c - boxes[j][axis][0]) < h + boxes[j][axis][1] - 0.005);
          assert.ok(!hit, `겹침 seed=${seed}: ${JSON.stringify(ps[i])} / ${JSON.stringify(ps[j])}`);
        }
      },
    });
  }
  // 도라 순환이 엔진과 같은지
  for (let k = 0; k < 34; k++) assert.equal(doraKind(k * 4), doraFromIndicator(k));
  assert.ok(kans > 0, '깡이 나온 판도 검사해야 함');
});

test('3D 배치: 리치 선언패가 울려가도 다음에 눕힌 패에는 선언 효과를 반복하지 않는다', () => {
  const v = viewFor(startRound({ seed: 1 }).state, 0);
  v.discards[1] = [{ tile: 1, riichi: true, tsumogiri: false }, { tile: 2, tsumogiri: true }];
  const river = () => layoutTable(v).filter((p: Placement) => p.zone === 'river');
  assert.equal(river()[0].riichi, true);
  v.discards[1][0].calledBy = 2;
  const [next] = river();
  assert.equal(next.side, true);
  assert.equal(next.riichi, false);
});

test('3D 배치: 내 손패 하나만 선택하고 숨긴 패는 선택하지 않는다', () => {
  const v = viewFor(startRound({ seed: 7 }).state, 0);
  const selected = v.hand.concealed[0];
  const picked = (id: number | null) => layoutTable(v, { selected: id })
    .filter((p: { selected?: boolean }) => p.selected).map((p: Placement) => p.id);
  assert.deepEqual(picked(selected), [selected]);
  assert.deepEqual(picked(null), []);
});

test('CPU 화면: 시야를 확대해도 첫 패와 쯔모한 패까지 화면 안에 들어온다', () => {
  const v = viewFor(startRound({ seed: 'mobile' }).state, 0);
  const hand = layoutTable(v).filter((p: Placement) => p.zone === 'hand' && !p.rel);
  assert.equal(hand.length, 14);
  for (const [w, h] of [[320, 640], [390, 844], [844, 390], [1024, 768], [1920, 1080]]) {
    const { tile, x, y } = handStrip(w, h, 1.08);
    for (const p of hand) assert.ok(x(p, 0) >= tile / 2 && x(p, 0) + tile / 2 <= w);
    assert.ok(y + tile * 0.9 < h);
  }
});
