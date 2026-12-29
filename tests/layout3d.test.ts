import test from 'node:test';
import assert from 'node:assert/strict';
import { SEATS, viewFor, type PlayerView } from '../src/core/round.ts';
import { playRound } from '../src/game/playRound.ts';
import { doraFromIndicator } from '../src/core/tiles.ts';
import { RandomBot } from '../src/players/testBots.ts';
// @ts-expect-error 브라우저용 JS 라 타입 선언이 없음
import { doraKind, layoutTable, W, H, D } from '../public/3d/layout.js';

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
