/**
 * 텐파이 분석: 어떤 패가 오면 무슨 역으로 몇 점인가. 화면 도움말용.
 * 자기 시점(PlayerView)만 쓰므로 숨은 정보가 섞이지 않는다.
 *
 * 일발, 뒷도라, 해저/하저 같은 우연 역은 넣지 않은 "최소" 점수다.
 */
import { isClosed, waits, type Hand } from './hand.ts';
import { kindOf, isRed, type Kind, type TileId } from './tiles.ts';
import { visibleCounts, type PlayerView, type WinFlags } from './round.ts';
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
  const visible = visibleCounts(v);
  const isDealer = v.seat === v.dealer;
  const riichi = v.riichi[v.seat];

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

  const infos = kinds.map((kind): WaitInfo => {
    const held = hand.concealed.filter((t) => kindOf(t) === kind);
    // 화료패는 내 손에 없는 것 중 적도라가 아닌 걸로 가정
    const free = [0, 1, 2, 3].map((c) => kind * 4 + c).filter((t) => !held.includes(t));
    const tile = free.find((t) => !isRed(t)) ?? free[0];
    // 방금 버리려는 패도 내 눈에 보이는 패
    const seen = visible[kind] + held.length + (kind === discarding ? 1 : 0);
    return {
      kind,
      remaining: Math.max(0, 4 - seen),
      ron: value(tile, { riichi }),
      tsumo: value(tile, { riichi, tsumo: true }),
      riichiRon: !riichi && isClosed(hand) ? value(tile, { riichi: true }) : null,
    };
  });
  const passed = new Set(v.discards[v.seat].map((d) => kindOf(d.tile)));
  // 버리는 순간 동순 후리텐은 풀리므로, 타패 후보를 볼 때는 내 강만 확인
  const furiten = (discarding === undefined && v.furiten) || kinds.some((k) => k === discarding || passed.has(k));
  return { waits: infos, furiten };
}
