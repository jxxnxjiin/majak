/**
 * 텐파이 분석: 어떤 패가 오면 무슨 역으로 몇 점인가. 화면 도움말용.
 * 자기 시점(PlayerView)만 쓰므로 숨은 정보가 섞이지 않는다.
 *
 * 일발, 뒷도라, 해저/하저 같은 우연 역은 넣지 않은 "최소" 점수다.
 */
import { isClosed, waits, type Hand } from './hand.ts';
import { kindOf, isRed, type Kind, type TileId } from './tiles.ts';
import type { PlayerView, WinFlags } from './round.ts';
import { scoreHand, YAKU_NAMES, type LimitName, type ScoreResult } from './scoring/score.ts';
import type { RuleConfig } from './rules.ts';

export interface WinValue {
  yaku: string[];
  /** 도라 + 적도라 */
  dora: number;
  han: number;
  fu: number;
  limit: LimitName | null;
  /** 받는 점수 합계 (본장/공탁 제외) */
  points: number;
}

export interface WaitInfo {
  kind: Kind;
  /** 내 눈에 안 보이는 장수 */
  remaining: number;
  /** 지금 상태 그대로 화료했을 때. 역이 없으면 null */
  ron: WinValue | null;
  tsumo: WinValue | null;
  /** 이제 리치를 건다면 론 점수. 이미 리치했거나 울었으면 null */
  riichiRon: WinValue | null;
  /** 이제 리치를 건다면 쯔모 점수 */
  riichiTsumo: WinValue | null;
}

export interface TenpaiInfo {
  waits: WaitInfo[];
  /** 론 불가 (대기패가 내 강에 있거나, 화료패를 보냈음) */
  furiten: boolean;
}

const NO_FLAGS: WinFlags = {
  tsumo: false, riichi: false, doubleRiichi: false, ippatsu: false, rinshan: false,
  chankan: false, haitei: false, houtei: false, tenhou: false, chiihou: false,
};

export const totalPoints = (s: ScoreResult, tsumo: boolean, isDealer: boolean): number =>
  !tsumo ? s.ron : isDealer ? s.tsumoNonDealer * 3 : s.tsumoDealer + s.tsumoNonDealer * 2;

/** hand: 13장(-3*부로) 손. 텐파이가 아니면 null. discarding: 이 패를 버려서 만든 손일 때 */
export function analyzeTenpai(v: PlayerView, hand: Hand, rules: RuleConfig, discarding?: Kind): TenpaiInfo | null {
  const kinds = waits(hand);
  if (kinds.length === 0) return null;
  // 방금 쯔모했거나 버리려는 패까지 포함해 내 눈에 보이는 모든 패
  const seen = new Set([
    ...v.hand.concealed, ...v.doraIndicators,
    ...v.discards.flat().map((d) => d.tile), ...v.melds.flat().flatMap((m) => m.tiles),
  ]);
  const own = new Set([...hand.concealed, ...hand.melds.flatMap((m) => m.tiles)]);
  const isDealer = v.seat === v.dealer;
  const riichi = v.riichi[v.seat];
  // 첫 순이고 아무도 안 울었으면 지금 거는 리치는 더블리치
  const firstTurn = v.discards[v.seat].length === 0 && v.melds.every((m) => m.length === 0);
  const riichiFlags = (double: boolean): Partial<WinFlags> => ({ riichi: !double, doubleRiichi: double });
  const now = riichi ? riichiFlags(v.doubleRiichi) : {};

  const value = (tile: TileId, flags: Partial<WinFlags>): WinValue | null => {
    const s = scoreHand({
      concealed: [...hand.concealed, tile], melds: hand.melds, winTile: tile, flags: { ...NO_FLAGS, ...flags },
      seatWind: v.seatWind, roundWind: v.roundWind, isDealer, doraIndicators: v.doraIndicators, uraIndicators: [], rules,
    });
    return s && {
      yaku: s.yaku.map((y) => YAKU_NAMES[y.id]), dora: s.dora + s.aka, han: s.han, fu: s.fu, limit: s.limit,
      points: totalPoints(s, flags.tsumo === true, isDealer),
    };
  };

  // 지금 론할지 고르는 중이면 그 패
  const offered = v.phase.kind === 'response' ? v.phase.tile : null;
  const canRiichi = !riichi && isClosed(hand);

  const infos = kinds.map((kind): WaitInfo => {
    const copies = [0, 1, 2, 3].map((c) => kind * 4 + c);
    const unseen = copies.filter((t) => !seen.has(t));
    // 화료패는 아직 안 보인 것 중 적도라가 아닌 걸로 가정. 다 보였으면 내 것만 아니면 됨
    const tile = unseen.find((t) => !isRed(t)) ?? unseen[0] ?? copies.find((t) => !own.has(t))!;
    return {
      kind,
      remaining: unseen.length,
      ron: value(offered !== null && kindOf(offered) === kind ? offered : tile, now),
      tsumo: value(tile, { ...now, tsumo: true }),
      riichiRon: canRiichi ? value(tile, riichiFlags(firstTurn)) : null,
      riichiTsumo: canRiichi ? value(tile, { ...riichiFlags(firstTurn), tsumo: true }) : null,
    };
  });
  const passed = new Set(v.discards[v.seat].map((d) => kindOf(d.tile)));
  // 버리는 순간 동순 후리텐은 풀리므로 타패 후보를 볼 때는 내 강만 확인. 리치 후리텐은 안 풀림
  const furiten = ((discarding === undefined || riichi) && v.furiten) || kinds.some((k) => k === discarding || passed.has(k));
  return { waits: infos, furiten };
}
