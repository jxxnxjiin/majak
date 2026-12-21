/**
 * 룰베이스 봇의 판단 재료. 전부 PlayerView(자기 시점)만 보고 계산하는 순수 함수.
 *
 * - 위협: 누가 위험한가 (리치, 울어서 점수가 커 보이는 손)
 * - 위험도: 이 패를 그 사람에게 버리면 얼마나 위험한가 (현물 → 스지 → 카베 → 보인 장수)
 * - 역 경로: 운 손이 어떤 역으로 화료할 수 있나 (역패 / 탕야오 / 혼일색)
 * - 점수 추정: 텐파이면 대기별 scoreHand, 아니면 도라·역패로 대략
 */
import { shanten } from '../core/shanten.ts';
import {
  countsFromTiles, doraFromIndicator, isDragon, isHonor, isRed, isTerminalOrHonor, kindOf, NUM_KINDS,
  type Kind, type TileId,
} from '../core/tiles.ts';
import { visibleCounts, type PlayerView, type WinFlags } from '../core/round.ts';
import { scoreHand } from '../core/scoring/score.ts';
import type { Meld, Seat } from '../core/hand.ts';

// ---------- 보이는 패 ----------

/** 내 손패까지 포함해서 내가 아는 장수 (남은 장수 = 4 - seen) */
export function seenCounts(v: PlayerView): number[] {
  const c = visibleCounts(v);
  for (const t of v.hand.concealed) c[kindOf(t)]++;
  return c;
}

export const doraKinds = (v: PlayerView): Kind[] => v.doraIndicators.map((t) => doraFromIndicator(kindOf(t)));

/** 이 좌석에게 역패인 자패 (삼원패 + 장풍 + 그 사람 자풍) */
export function isYakuhaiFor(v: PlayerView, seat: Seat, k: Kind): boolean {
  if (isDragon(k)) return true;
  const wind = 27 + ((seat - v.dealer + 4) % 4);
  return k === v.roundWind || k === wind;
}

// ---------- 위협 ----------

export interface Threat {
  seat: Seat;
  /** 0~1. 리치 = 1, 운 손은 점수가 커 보일수록 큼 */
  weight: number;
  riichi: boolean;
}

/** 운 손의 겉보기 판수: 부로 속 도라 + 역패 퐁 + 혼일색 모양 */
export function openHandLooks(v: PlayerView, seat: Seat): number {
  const ms = v.melds[seat].filter((m) => m.type !== 'ankan');
  if (ms.length === 0) return 0;
  const dora = doraKinds(v);
  let han = 0;
  const suits = new Set<number>();
  for (const m of v.melds[seat]) {
    for (const t of m.tiles) {
      if (dora.includes(kindOf(t))) han++;
      if (isRed(t)) han++;
    }
    const k = kindOf(m.tiles[0]);
    if (isHonor(k)) {
      if (m.type !== 'chi' && isYakuhaiFor(v, seat, k)) han++;
    } else suits.add(Math.floor(k / 9));
  }
  if (suits.size === 1 && ms.length >= 2) han += 2;
  return han;
}

export function threats(v: PlayerView): Threat[] {
  const out: Threat[] = [];
  for (let s = 0; s < 4; s++) {
    const seat = s as Seat;
    if (seat === v.seat) continue;
    if (v.riichi[seat]) {
      out.push({ seat, weight: 1, riichi: true });
      continue;
    }
    const open = v.melds[seat].filter((m) => m.type !== 'ankan').length;
    if (open < 2) continue;
    const looks = openHandLooks(v, seat);
    // 운 손은 텐파이인지 모르니 리치보다 낮게. 만관이 보이면(겉보기 3판 이상) 크게
    const weight = looks >= 3 ? 0.8 : open >= 3 ? 0.5 : looks >= 2 ? 0.4 : 0;
    if (weight > 0) out.push({ seat, weight, riichi: false });
  }
  return out;
}

// ---------- 위험도 ----------

/** 이 좌석의 현물 (본인이 버린 패: 후리텐이라 그 사람에게는 론 당하지 않음) */
export function genbutsu(v: PlayerView, seat: Seat): Set<Kind> {
  return new Set(v.discards[seat].map((d) => kindOf(d.tile)));
}

/**
 * k 를 seat 에게 버렸을 때의 위험도 (0 = 현물, 대략 0~11).
 * 숫자패는 양면 대기 두 방향(n-3·n / n·n+3)이 스지(현물)나 카베(가운데 패 4장 보임)로
 * 막혔는지 본다. 자패는 남은 장수 (단기/샹퐁만 가능).
 */
export function danger(v: PlayerView, seat: Seat, k: Kind, seen = seenCounts(v), safe = genbutsu(v, seat)): number {
  if (safe.has(k)) return 0;
  let d: number;
  if (isHonor(k)) {
    const left = 4 - seen[k];
    d = left <= 0 ? 0 : left === 1 ? 1 : left === 2 ? 3 : 4;
    if (left >= 2 && isYakuhaiFor(v, seat, k)) d += 1;
  } else {
    const n = k % 9;
    const base = k - n;
    const wall = (m: number) => seen[base + m] >= 4;
    // 왼쪽 양면 (n-2, n-1) → n-3 · n
    const leftExists = n >= 3;
    const leftSafe = !leftExists || safe.has(k - 3) || wall(n - 1) || wall(n - 2);
    // 오른쪽 양면 (n+1, n+2) → n · n+3
    const rightExists = n <= 5;
    const rightSafe = !rightExists || safe.has(k + 3) || wall(n + 1) || wall(n + 2);
    const sides = Number(leftExists) + Number(rightExists);
    const open = Number(!leftSafe) + Number(!rightSafe);
    if (open === 0) d = n === 0 || n === 8 ? 1 : 2; // 스지/카베: 단기·샹퐁·간짱만
    else if (sides === 2) d = open === 2 ? 9 : 6; // 4·5·6
    else d = n === 0 || n === 8 ? 5 : n === 1 || n === 7 ? 6 : 7; // 한쪽 양면만 있는 패 (1·2·3, 7·8·9)
    if (seen[k] >= 3) d -= 1; // 샹퐁 불가
  }
  if (doraKinds(v).includes(k)) d += 2;
  return Math.max(0, d);
}

/** 위협 전체에 대한 가중 위험도 */
export function totalDanger(v: PlayerView, ts: readonly Threat[], k: Kind, seen = seenCounts(v)): number {
  let sum = 0;
  for (const t of ts) sum += t.weight * danger(v, t.seat, k, seen);
  return sum;
}

// ---------- 역 경로 (운 손) ----------

export type YakuPath = 'yakuhai' | 'tanyao' | 'honitsu';

/**
 * 손패 + 부로로 노릴 수 있는 역. 운 손은 역이 없으면 화료를 못 하니 울기 전에 확인한다.
 * - yakuhai: 역패 몸통(부로 또는 손 안 3장)이 이미 있다
 * - tanyao: 쿠이탄 룰 + 부로가 전부 중장패 + 손의 요구패가 2장 이하
 * - honitsu: 부로가 한 색(+자패) + 다른 색이 3장 이하
 */
export function yakuPath(v: PlayerView, concealed: readonly TileId[], melds: readonly Meld[]): YakuPath | null {
  const counts = countsFromTiles(concealed);
  for (const m of melds) {
    const k = kindOf(m.tiles[0]);
    if (m.type !== 'chi' && isHonor(k) && isYakuhaiFor(v, v.seat, k)) return 'yakuhai';
  }
  for (let k = 27; k < NUM_KINDS; k++) if (counts[k] >= 3 && isYakuhaiFor(v, v.seat, k)) return 'yakuhai';

  const meldKinds = melds.flatMap((m) => m.tiles.map(kindOf));
  if (v.rules.kuitan && meldKinds.every((k) => !isTerminalOrHonor(k))) {
    const bad = concealed.filter((t) => isTerminalOrHonor(kindOf(t))).length;
    if (bad <= 2) return 'tanyao';
  }

  const suit = honitsuSuit(concealed, meldKinds);
  if (suit !== null) return 'honitsu';
  return null;
}

/** 혼일색으로 갈 수 있는 색 (부로가 그 색/자패뿐, 손의 다른 색 3장 이하) */
export function honitsuSuit(concealed: readonly TileId[], meldKinds: readonly Kind[]): number | null {
  const meldSuits = new Set(meldKinds.filter((k) => !isHonor(k)).map((k) => Math.floor(k / 9)));
  if (meldSuits.size > 1) return null;
  const bySuit = [0, 0, 0];
  for (const t of concealed) if (!isHonor(kindOf(t))) bySuit[Math.floor(kindOf(t) / 9)]++;
  const suit = meldSuits.size === 1 ? [...meldSuits][0] : bySuit.indexOf(Math.max(...bySuit));
  const off = bySuit.reduce((a, n, s) => (s === suit ? a : a + n), 0);
  return off <= 3 ? suit : null;
}

/** 이 역 경로를 깨는 패인가 (운 손에서 먼저 버릴 패) */
export function breaksPath(path: YakuPath | null, k: Kind, suit: number | null): boolean {
  if (path === 'tanyao') return isTerminalOrHonor(k);
  if (path === 'honitsu') return !isHonor(k) && Math.floor(k / 9) !== suit;
  return false;
}

// ---------- 점수 추정 ----------

const NO_FLAGS: WinFlags = {
  tsumo: false, riichi: false, doubleRiichi: false, ippatsu: false, rinshan: false,
  chankan: false, haitei: false, houtei: false, tenhou: false, chiihou: false,
};

/** 이 종류의 대표 패 (적도라가 아닌 것) */
const plainTile = (k: Kind): TileId => k * 4 + 1;

export interface TenpaiInfo {
  waits: Array<{ kind: Kind; remaining: number; ron: number }>;
  /** 남은 대기 장수 합 */
  remaining: number;
  /** 대기 장수로 가중한 평균 론 점수 (역 없는 대기는 0) */
  value: number;
  /** 리치 없이도 역이 있는 대기가 있나 */
  hasYaku: boolean;
}

/** 13장(-3*부로) 텐파이 손의 대기와 론 점수 (우라는 모름) */
export function tenpaiInfo(v: PlayerView, concealed: readonly TileId[], melds: readonly Meld[], riichi: boolean, seen = seenCounts(v)): TenpaiInfo | null {
  const counts = countsFromTiles(concealed);
  if (shanten(counts, melds.length) !== 0) return null;
  const waits: TenpaiInfo['waits'] = [];
  let hasYaku = false;
  for (let k = 0; k < NUM_KINDS; k++) {
    if (counts[k] >= 4) continue;
    counts[k]++;
    const ok = shanten(counts, melds.length) === -1;
    counts[k]--;
    if (!ok) continue;
    const input = {
      concealed: [...concealed, plainTile(k)],
      melds,
      winTile: plainTile(k),
      seatWind: v.seatWind,
      roundWind: v.roundWind,
      isDealer: v.seat === v.dealer,
      doraIndicators: v.doraIndicators,
      uraIndicators: [],
      rules: v.rules,
    };
    const dama = scoreHand({ ...input, flags: NO_FLAGS });
    if (dama) hasYaku = true;
    const r = riichi ? scoreHand({ ...input, flags: { ...NO_FLAGS, riichi: true } }) : dama;
    // seen 에는 내 손패도 들어 있으므로 그대로 4 - seen
    waits.push({ kind: k, remaining: Math.max(0, 4 - seen[k]), ron: r?.ron ?? 0 });
  }
  const remaining = waits.reduce((a, w) => a + w.remaining, 0);
  const value = remaining > 0
    ? waits.reduce((a, w) => a + w.ron * w.remaining, 0) / remaining
    : waits.reduce((a, w) => a + w.ron, 0) / Math.max(1, waits.length);
  return { waits, remaining, value, hasYaku };
}

/** 텐파이 전 손의 대략적인 가치 (판수 → 점수). 도라·적도라·역패 몸통/머리·멘젠 리치 */
export function roughValue(v: PlayerView): number {
  const dora = doraKinds(v);
  const tiles = [...v.hand.concealed, ...v.hand.melds.flatMap((m) => m.tiles)];
  let han = 0;
  for (const t of tiles) {
    if (dora.includes(kindOf(t))) han++;
    if (isRed(t)) han++;
  }
  const counts = countsFromTiles(v.hand.concealed);
  for (let k = 27; k < NUM_KINDS; k++) {
    if (!isYakuhaiFor(v, v.seat, k)) continue;
    if (counts[k] >= 3 || v.hand.melds.some((m) => m.type !== 'chi' && kindOf(m.tiles[0]) === k)) han++;
  }
  const closed = v.hand.melds.every((m) => m.type === 'ankan');
  if (closed) han++; // 리치
  else if (yakuPath(v, v.hand.concealed, v.hand.melds) === 'honitsu') han += 2;
  const base = han <= 1 ? 1000 : han === 2 ? 2000 : han === 3 ? 3900 : han === 4 ? 7700 : han <= 5 ? 8000 : 12000;
  return v.seat === v.dealer ? Math.round(base * 1.5) : base;
}
