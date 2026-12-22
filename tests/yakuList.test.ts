/** 화면의 역 목록이 실제 점수 계산과 어긋나지 않는지 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error 타입 없는 브라우저 모듈
import { YAKU_GROUPS, parseTiles } from '../public/3d/yaku.js';
import { scoreHand, YAKU_NAMES } from '../src/core/scoring/score.ts';
import { DEFAULT_RULES } from '../src/core/rules.ts';

interface Row { name: string; han: number | string; open: number | string; text: string; tiles?: string }
const rows: Row[] = YAKU_GROUPS.flatMap(([, list]: [string, Row[]]) => list);

test('역 목록: 서버가 아는 역이 빠짐없이 한 번씩 있다', () => {
  assert.deepEqual(rows.map((r) => r.name).sort(), Object.values(YAKU_NAMES).sort());
});

test('역 목록: 예시 패가 정말 그 역이고 판수도 맞다', () => {
  const flags = { tsumo: false, riichi: false, doubleRiichi: false, ippatsu: false, rinshan: false, chankan: false, haitei: false, houtei: false, tenhou: false, chiihou: false };
  for (const row of rows) {
    if (!row.tiles) continue;
    const seen = new Map<number, number>();
    const tiles = (parseTiles(row.tiles) as number[]).map((k) => {
      const n = (seen.get(k) ?? 0) + 1;
      seen.set(k, n);
      return k * 4 + (4 - n); // 적5(0번)는 마지막에
    });
    assert.equal(tiles.length, 14, row.name);
    assert.ok([...seen.values()].every((n) => n <= 4), row.name);
    const r = scoreHand({
      concealed: tiles, melds: [], winTile: tiles.at(-1)!, flags: { ...flags, tsumo: row.name === '사암각' }, seatWind: 28, roundWind: 27,
      isDealer: false, doraIndicators: [], uraIndicators: [], rules: DEFAULT_RULES,
    });
    const found = r?.yaku.find((y) => YAKU_NAMES[y.id] === row.name);
    assert.ok(found, `${row.name}: 실제로는 ${r?.yaku.map((y) => YAKU_NAMES[y.id]).join(', ')}`);
    assert.equal(found.yakuman ? ['역만', '더블역만'][found.yakuman - 1] : found.han, row.han, row.name);
  }
});
