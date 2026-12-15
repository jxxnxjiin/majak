/**
 * 패 표현.
 *
 * - Kind (0..33): 패의 "종류". 0-8 만수(1m-9m), 9-17 통수(1p-9p), 18-26 삭수(1s-9s),
 *   27-30 풍패(동남서북), 31-33 삼원패(백발중).
 * - TileId (0..135): 실제 물리 패 한 장. kind * 4 + copy(0..3).
 *   적도라는 5m/5p/5s 의 copy 0 (= 16, 52, 88).
 *   Python `mahjong` 라이브러리의 136 포맷과 같아서 점수 계산 연동이 쉽다.
 *
 * 문자열 표기: "123m406p55s1z" 처럼 숫자 뒤에 수트. 0 = 적5. z 는 1-7 = 동남서북백발중.
 */

export type Kind = number;
export type TileId = number;

export const NUM_KINDS = 34;
export const NUM_TILES = 136;

export const SUITS = ['m', 'p', 's', 'z'] as const;
export type Suit = (typeof SUITS)[number];

export const RED_FIVES: readonly TileId[] = [16, 52, 88];

export const kindOf = (t: TileId): Kind => t >> 2;
export const isRed = (t: TileId): boolean => t === 16 || t === 52 || t === 88;

export const suitOf = (k: Kind): Suit => SUITS[Math.floor(k / 9)];
/** 수패는 1..9, 자패는 1..7 */
export const numberOf = (k: Kind): number => (k % 9) + 1;
export const isHonor = (k: Kind): boolean => k >= 27;
export const isWind = (k: Kind): boolean => k >= 27 && k <= 30;
export const isDragon = (k: Kind): boolean => k >= 31;
export const isTerminal = (k: Kind): boolean => k < 27 && (k % 9 === 0 || k % 9 === 8);
export const isTerminalOrHonor = (k: Kind): boolean => isHonor(k) || isTerminal(k);

/** 요구패 13종 (국사무쌍용) */
export const TERMINALS_AND_HONORS: readonly Kind[] = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

/** 도라 표시패 → 도라 */
export function doraFromIndicator(k: Kind): Kind {
  if (k < 27) return k - (k % 9) + ((k % 9) + 1) % 9;
  if (k <= 30) return 27 + ((k - 27 + 1) % 4);
  return 31 + ((k - 31 + 1) % 3);
}

const HONOR_NAMES = ['東', '南', '西', '北', '白', '發', '中'];

export function kindToString(k: Kind): string {
  return `${numberOf(k)}${suitOf(k)}`;
}

export function kindName(k: Kind): string {
  return isHonor(k) ? HONOR_NAMES[k - 27] : kindToString(k);
}

export function tileToString(t: TileId): string {
  const k = kindOf(t);
  return isRed(t) ? `0${suitOf(k)}` : kindToString(k);
}

/** "123m406p" → 각 패를 [kind, red] 로 */
function parseRaw(s: string): Array<{ kind: Kind; red: boolean }> {
  const out: Array<{ kind: Kind; red: boolean }> = [];
  let digits: string[] = [];
  for (const ch of s.replace(/\s+/g, '')) {
    if (/[0-9]/.test(ch)) {
      digits.push(ch);
      continue;
    }
    const suitIdx = SUITS.indexOf(ch as Suit);
    if (suitIdx < 0) throw new Error(`알 수 없는 문자 '${ch}' in "${s}"`);
    for (const d of digits) {
      const n = Number(d);
      const red = n === 0;
      if (red && suitIdx === 3) throw new Error(`자패에 적도라 없음: "${s}"`);
      const num = red ? 5 : n;
      if (num < 1 || num > (suitIdx === 3 ? 7 : 9)) throw new Error(`잘못된 숫자 ${d}${ch} in "${s}"`);
      out.push({ kind: suitIdx * 9 + num - 1, red });
    }
    digits = [];
  }
  if (digits.length) throw new Error(`수트 없이 끝남: "${s}"`);
  return out;
}

/** 문자열 → Kind 배열 (적도라 구분 없음) */
export function parseKinds(s: string): Kind[] {
  return parseRaw(s).map((x) => x.kind);
}

/**
 * 문자열 → TileId 배열. 같은 패가 겹치지 않게 copy 를 배정한다.
 * 일반 5 는 copy 1,2,3 을 먼저 쓰고 (적도라 아님) 모자라면 copy 0.
 * used 를 넘기면 여러 문자열에 걸쳐 같은 물리 패를 두 번 쓰지 않는다 (시나리오 패산 만들 때).
 */
export function parseTiles(s: string, used: Set<TileId> = new Set()): TileId[] {
  const raw = parseRaw(s);
  const result: TileId[] = new Array(raw.length);
  // 적도라 먼저 배정해야 일반 5 가 copy 0 을 뺏지 않는다
  const order = raw.map((_, i) => i).sort((a, b) => Number(raw[b].red) - Number(raw[a].red));
  for (const i of order) {
    const { kind, red } = raw[i];
    const candidates = red ? [0] : [1, 2, 3, 0];
    const copy = candidates.find((c) => !used.has(kind * 4 + c));
    if (copy === undefined) throw new Error(`${kindToString(kind)} 가 5장 이상: "${s}"`);
    const id = kind * 4 + copy;
    used.add(id);
    result[i] = id;
  }
  return result;
}

/** TileId 배열 → "123m406p" (정렬해서 출력) */
export function tilesToString(tiles: readonly TileId[]): string {
  const sorted = [...tiles].sort((a, b) => a - b);
  let out = '';
  for (const suit of SUITS) {
    const nums = sorted.filter((t) => suitOf(kindOf(t)) === suit).map((t) => tileToString(t)[0]);
    if (nums.length) out += nums.join('') + suit;
  }
  return out;
}

/** Kind 배열 또는 TileId 배열 → 34칸 개수 배열 */
export function countsFromKinds(kinds: readonly Kind[]): number[] {
  const c = new Array<number>(NUM_KINDS).fill(0);
  for (const k of kinds) c[k]++;
  return c;
}

export function countsFromTiles(tiles: readonly TileId[]): number[] {
  return countsFromKinds(tiles.map(kindOf));
}

export function countsToString(counts: readonly number[]): string {
  const kinds: Kind[] = [];
  counts.forEach((n, k) => {
    for (let i = 0; i < n; i++) kinds.push(k);
  });
  // kind*4+1 은 적도라가 아닌 copy 라 그대로 표기용으로 쓸 수 있다 (같은 종류 여러 장이어도 출력엔 문제 없음)
  return tilesToString(kinds.map((k) => k * 4 + 1));
}
