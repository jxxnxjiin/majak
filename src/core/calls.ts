/**
 * 울기(치/퐁) 후보 생성 + 쿠이카에(喰い替え) 금지패.
 *
 * 같은 울기라도 적도라를 쓰느냐 마느냐로 결과가 달라서, 적/일반 조합을 각각 별도 후보로 낸다.
 */
import { isHonor, isRed, kindOf, type Kind, type TileId } from './tiles.ts';

/** 손패에서 kind 인 패 중 대표 패: 적도라 1장, 일반 1장 (있는 것만) */
function representatives(hand: readonly TileId[], k: Kind, exclude: readonly TileId[] = []): TileId[] {
  const same = hand.filter((t) => kindOf(t) === k && !exclude.includes(t));
  const red = same.find(isRed);
  const normal = same.find((t) => !isRed(t));
  return [red, normal].filter((t): t is TileId => t !== undefined);
}

/**
 * 울고 나서 바로 버릴 수 없는 패 종류.
 * - 퐁: 같은 종류
 * - 치: 울어온 종류 + 양쪽 끝 스지 (예: 23m 으로 4m 을 치면 1m 도 금지)
 */
export function kuikaeForbidden(called: Kind, handKinds: readonly Kind[], type: 'chi' | 'pon'): Kind[] {
  if (type === 'pon') return [called];
  const [a, b] = [...handKinds].sort((x, y) => x - y);
  const out = [called];
  const n = called % 9;
  if (a === called + 1 && b === called + 2 && n + 3 <= 8) out.push(called + 3); // 4m ← 56m 로 치면 7m 금지
  if (a === called - 2 && b === called - 1 && n - 3 >= 0) out.push(called - 3); // 4m ← 23m 로 치면 1m 금지
  return out;
}

/** 울고 나서 버릴 패가 하나라도 남는지 (전부 금지패면 그 울기는 불가) */
function hasLegalDiscardAfter(hand: readonly TileId[], used: readonly TileId[], forbidden: readonly Kind[]): boolean {
  return hand.some((t) => !used.includes(t) && !forbidden.includes(kindOf(t)));
}

export function ponOptions(hand: readonly TileId[], tile: TileId): Array<[TileId, TileId]> {
  const k = kindOf(tile);
  const same = hand.filter((t) => kindOf(t) === k);
  const reds = same.filter(isRed);
  const normals = same.filter((t) => !isRed(t));
  const out: Array<[TileId, TileId]> = [];
  if (normals.length >= 2) out.push([normals[0], normals[1]]);
  if (reds.length >= 1 && normals.length >= 1) out.push([reds[0], normals[0]]);
  return out.filter((pair) => hasLegalDiscardAfter(hand, pair, kuikaeForbidden(k, [k, k], 'pon')));
}

export function chiOptions(hand: readonly TileId[], tile: TileId): Array<[TileId, TileId]> {
  const k = kindOf(tile);
  if (isHonor(k)) return [];
  const n = k % 9;
  const patterns: Array<[Kind, Kind]> = [];
  if (n >= 2) patterns.push([k - 2, k - 1]);
  if (n >= 1 && n <= 7) patterns.push([k - 1, k + 1]);
  if (n <= 6) patterns.push([k + 1, k + 2]);

  const out: Array<[TileId, TileId]> = [];
  for (const [a, b] of patterns) {
    for (const ta of representatives(hand, a)) {
      for (const tb of representatives(hand, b)) {
        const forbidden = kuikaeForbidden(k, [a, b], 'chi');
        if (hasLegalDiscardAfter(hand, [ta, tb], forbidden)) out.push([ta, tb]);
      }
    }
  }
  return out;
}

export const countKind = (hand: readonly TileId[], k: Kind): number => hand.filter((t) => kindOf(t) === k).length;
