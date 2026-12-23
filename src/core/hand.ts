/**
 * 손패 + 부로.
 *
 * 상태 머신(round.ts, M2~)이 쓰는 기본 자료형. 여기서는 순수 함수만.
 */
import { countsFromTiles, kindOf, type Kind, type TileId } from './tiles.ts';
import { shanten, ukeire, discardOptions } from './shanten.ts';

export type Seat = 0 | 1 | 2 | 3;

export type MeldType = 'chi' | 'pon' | 'minkan' | 'ankan' | 'kakan';

export interface Meld {
  type: MeldType;
  /** 부로를 구성하는 패 전부 (울어온 패 포함) */
  tiles: TileId[];
  /** 울어온 패 (안깡은 없음) */
  called?: TileId;
  /** 누구에게서 울었나 (안깡은 없음) */
  from?: Seat;
}

export interface Hand {
  /** 닫힌 손패 */
  concealed: TileId[];
  melds: Meld[];
}

export const emptyHand = (): Hand => ({ concealed: [], melds: [] });

/** 멘젠 여부 (안깡은 멘젠 유지) */
export const isClosed = (h: Hand): boolean => h.melds.every((m) => m.type === 'ankan');

export const concealedCounts = (h: Hand): number[] => countsFromTiles(h.concealed);

export function handShanten(h: Hand): number {
  return shanten(concealedCounts(h), h.melds.length);
}

export function handUkeire(h: Hand, visible?: readonly number[]) {
  return ukeire(concealedCounts(h), h.melds.length, visible);
}

export function handDiscardOptions(h: Hand, visible?: readonly number[]) {
  return discardOptions(concealedCounts(h), h.melds.length, visible);
}

/** 텐파이일 때 대기패 (13장 기준). 부로까지 합쳐 내가 4장 다 쓴 패는 대기로 치지 않음. */
export function waits(h: Hand): Kind[] {
  const c = concealedCounts(h);
  if (shanten(c, h.melds.length) !== 0) return [];
  const all = countsFromTiles([...h.concealed, ...h.melds.flatMap((m) => m.tiles)]);
  return ukeire(c, h.melds.length).map((u) => u.kind).filter((k) => all[k] < 4);
}

/** 기다릴 패가 남아 있는 텐파이. 리치와 유국 판정용 */
export const isTenpai = (h: Hand): boolean => waits(h).length > 0;

export function addTile(h: Hand, t: TileId): Hand {
  return { ...h, concealed: [...h.concealed, t] };
}

export function removeTile(h: Hand, t: TileId): Hand {
  const i = h.concealed.indexOf(t);
  if (i < 0) throw new Error(`손패에 없는 패: ${t}`);
  return { ...h, concealed: h.concealed.filter((_, j) => j !== i) };
}

/** 같은 종류 중 아무거나 한 장 (적도라 아닌 것 우선) */
export function findTileOfKind(h: Hand, k: Kind): TileId | undefined {
  const same = h.concealed.filter((t) => kindOf(t) === k);
  return same.find((t) => t !== 16 && t !== 52 && t !== 88) ?? same[0];
}
