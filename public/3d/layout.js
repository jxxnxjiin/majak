/**
 * 서버가 준 내 시점(PlayerView) → 모든 패가 놓일 자리. 순수 계산이라 Three.js 를 모른다.
 *
 * rel: 나 기준 자리. 0 = 나, 1 = 오른쪽(하가), 2 = 맞은편, 3 = 왼쪽(상가)
 * 좌표는 그 자리 기준: +x 오른쪽, +z 몸 쪽, y 높이
 */
export const W = 0.34, H = 0.46, D = 0.27;

const HAND_Z = 3.45;
const MELD_RIGHT = 3.45;
const LIVE_WALL = 70;
const WALL_COLS = 12;

export const relOf = (seat, me) => (seat - me + 4) % 4;

/** 쯔모한 직후인가 (치/퐁 직후는 아님) */
const justDrew = (v, seat) => v.phase.kind === 'turn' && v.phase.seat === seat && !v.phase.afterCall;

function handPlacements(v, seat, rel, opts) {
  const shown = seat === v.seat ? v.hand.concealed : opts.revealed?.[seat]?.concealed;
  const drawn = seat === v.seat ? v.drawnTile : null;
  const ids = shown
    ? [...shown].sort((a, b) => (a === drawn) - (b === drawn) || a - b)
    : new Array(v.handSizes[seat]).fill(null);
  const gapAt = drawn !== null || (!shown && justDrew(v, seat)) ? ids.length - 1 : -1;
  const open = !!opts.revealed?.[seat];
  return ids.map((id, i) => ({
    key: id === null ? `h${rel}:${i}` : `t${id}`,
    zone: 'hand', id, rel, selected: rel === 0 && id !== null && id === opts.selected,
    x: (i - 6) * W - v.melds[seat].length * 0.25 + (i === gapAt ? 0.16 : 0),
    y: open ? D / 2 + 0.01 : H / 2 + (rel === 0 ? 0.05 : 0) + (opts.lift?.(id) ?? 0),
    z: HAND_Z,
    pose: open ? 'up' : rel === 0 ? 'lean' : 'stand',
    side: false,
  }));
}

function riverPlacements(v, seat, rel) {
  const out = [];
  let turnNext = false; // 리치 선언패가 울려 갔으면 다음 패를 눕힌다
  let x = 0;
  for (const d of v.discards[seat]) {
    if (d.riichi) turnNext = true;
    if (d.calledBy !== undefined) continue;
    const i = out.length, row = Math.min(2, Math.floor(i / 6));
    if (i % 6 === 0 && i <= 12) x = -3 * W;
    const side = turnNext, w = side ? H : W;
    turnNext = false;
    out.push({
      key: `t${d.tile}`, zone: 'river', id: d.tile, rel, tsumogiri: d.tsumogiri, riichi: !!d.riichi,
      x: x + w / 2, y: D / 2 + 0.01, z: 1.25 + row * H, pose: 'up', side,
    });
    x += w;
  }
  return out;
}

/** 부로는 오른쪽 끝에서 왼쪽으로 쌓는다. 울어온 패는 누구에게서 왔는지에 따라 위치가 다름 */
function meldPlacements(v, seat, rel) {
  const out = [];
  let right = MELD_RIGHT;
  for (const m of v.melds[seat]) {
    const added = m.type === 'kakan' ? m.tiles.at(-1) : undefined;
    const row = m.tiles.filter((t) => t !== m.called && t !== added);
    if (m.called !== undefined) row.splice({ 3: 0, 2: 1, 1: row.length }[relOf(m.from, seat)], 0, m.called);
    for (let i = row.length - 1; i >= 0; i--) {
      const id = row[i], side = id === m.called, w = side ? H : W;
      const base = { zone: 'meld', rel, x: right - w / 2, y: D / 2 + 0.01, side };
      const z = HAND_Z + (side ? (H - W) / 2 : 0);
      out.push({ ...base, key: `t${id}`, id, z, pose: m.type === 'ankan' && (i === 0 || i === 3) ? 'down' : 'up' });
      if (side && added !== undefined) out.push({ ...base, key: `t${added}`, id: added, z: z - W, pose: 'up' });
      right -= w;
    }
    right -= 0.03;
  }
  return out;
}

/** 내 앞은 시야를 가려서 비우고 나머지 세 면에만 쌓는다. 앞에서부터 줄어듦 */
function wallPlacements(tilesLeft) {
  return Array.from({ length: tilesLeft }, (_, k) => {
    const i = LIVE_WALL - tilesLeft + k, stack = Math.floor(i / 2);
    return {
      key: `w${i}`, zone: 'wall', id: null, rel: 3 - Math.floor(stack / WALL_COLS),
      x: ((stack % WALL_COLS) - 5.5) * W, y: D / 2 + (i % 2 === 0 ? D : 0), z: 2.86, pose: 'down', side: false,
    };
  });
}

/** 도라 표시패 → 도라 (src/core/tiles.ts 의 doraFromIndicator 와 같음) */
export function doraKind(indicator) {
  const k = indicator >> 2;
  if (k < 27) return k - (k % 9) + ((k % 9) + 1) % 9;
  return k <= 30 ? 27 + ((k - 26) % 4) : 31 + ((k - 30) % 3);
}
export const isRed = (id) => id === 16 || id === 52 || id === 88;

/** 패 테두리 색: 울거나 론할 수 있는 패 > 마우스로 고른 패와 같은 종류 > 방금 버린 패 > 도라 */
function markOf(p, v, opts, dora) {
  if (p.id === null || p.pose === 'down') return null;
  if (p.zone === 'river' && p.id === opts.callable) return 'call';
  if (opts.same !== undefined && p.zone !== 'hand' && p.id >> 2 === opts.same) return 'same';
  if (p.zone === 'river' && p.id === opts.last) return 'last';
  return isRed(p.id) || dora.has(p.id >> 2) ? 'dora' : null;
}

/**
 * opts.callable: 지금 울거나 론할 수 있는 버림패, opts.last: 마지막 버림패, opts.same: 강조할 패 종류
 * opts.revealed: 국이 끝나고 공개된 손 { 좌석: Hand }
 * opts.selected: 고른 손패 id
 * opts.lift(id): 내 손패를 얼마나 들어 올릴지
 */
export function layoutTable(v, opts = {}) {
  const dora = new Set(v.doraIndicators.map(doraKind));
  const all = [
    ...wallPlacements(v.tilesLeft),
    ...[0, 1, 2, 3].flatMap((seat) => {
      const rel = relOf(seat, v.seat);
      return [...handPlacements(v, seat, rel, opts), ...riverPlacements(v, seat, rel), ...meldPlacements(v, seat, rel)];
    }),
  ];
  return all.map((p) => ({ ...p, mark: markOf(p, v, opts, dora) }));
}

/** CPU 화면에서 명패와 확대 미리보기 사이에 손패 14장과 쯔모 간격을 확보한다. */
export function handStrip(width, height, zoom) {
  const available = width > height ? width - (width > 900 ? 350 : 246) : width - 10;
  const tile = Math.min(Math.max(width * .52, available) / 14.7, height * .085) * Math.min(zoom, 1.02);
  return {
    tile,
    x: (p, melds) => width / 2 + (p.x + melds * .25 - .24) * tile / W,
    y: height * (width > height ? .9 : .89),
  };
}
