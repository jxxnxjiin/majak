/** 내 화면에서 보이는 패만 사용한다. 실제로 할 수 있는 행동은 서버가 보낸 목록을 따른다. */
import { removeTile, waits, type Hand } from '../../src/core/hand.ts';
import type { Action, PlayerView } from '../../src/core/round.ts';
import { scoreHand } from '../../src/core/scoring/score.ts';
import { isRed, kindOf, type TileId } from '../../src/core/tiles.ts';
import type { DiscardOption } from '../../src/core/shanten.ts';

type Ask = { legal: Action[]; hints: DiscardOption[] };

function validWaits(hand: Hand) {
  const own = [...hand.concealed, ...hand.melds.flatMap((m) => m.tiles)].map(kindOf);
  return waits(hand).filter((k) => own.filter((x) => x === k).length < 4);
}

/** 일발, 뒷도라, 본장, 공탁 등은 제외한 기본 수입. 적5 외에 남은 패가 있으면 일반 5로 본다. */
function points(v: PlayerView, hand: Hand, tile: TileId, tsumo: boolean, declaring: boolean) {
  const mine = v.discards[v.seat];
  const riichi = declaring || v.riichi[v.seat];
  const doubleRiichi = riichi && (declaring ? !mine.length : !!mine[0]?.riichi) && v.melds.every((m) => !m.length);
  const isDealer = v.seat === v.dealer;
  const score = scoreHand({
    concealed: [...hand.concealed, tile], melds: hand.melds, winTile: tile, isDealer,
    seatWind: v.seatWind, roundWind: v.roundWind, rules: v.rules, doraIndicators: v.doraIndicators, uraIndicators: [],
    flags: { tsumo, riichi: riichi && !doubleRiichi, doubleRiichi, ippatsu: false, rinshan: false, chankan: false,
      haitei: false, houtei: false, tenhou: false, chiihou: false },
  });
  if (!score) return null;
  if (!tsumo) return score.ron;
  return isDealer ? score.tsumoNonDealer * 3 : score.tsumoNonDealer * 2 + score.tsumoDealer;
}

export function handHelp(v: PlayerView, ask: Ask | null, selected: TileId | null, riichiMode: boolean) {
  if (v.phase.kind === 'ended') return null;
  // 쯔모 직전의 손을 명패에 표시한다. 치·퐁 직후에는 타패 전까지 대기가 없다.
  const current = v.drawnTile === null ? v.hand : removeTile(v.hand, v.drawnTile);
  const now = current.concealed.length % 3 === 1 ? validWaits(current) : [];
  const legal = ask?.legal.flatMap((a) => a.type === 'discard' && !!a.riichi === riichiMode ? [a.tile] : []) ?? [];
  const ready = ask?.hints.filter((h) => h.shanten === 0 && legal.some((tile) =>
    kindOf(tile) === h.kind && validWaits(removeTile(v.hand, tile)).length > 0)).map((h) => h.kind) ?? [];
  const discard = selected !== null && legal.includes(selected) ? selected : null;
  const hand = discard === null ? current : removeTile(v.hand, discard);
  const kinds = discard === null ? now : validWaits(hand);
  const offered = v.phase.kind === 'response' ? v.phase.tile : null;
  // 울린 패는 강과 부로 양쪽에 있으므로 실물 번호로 한 번만 센다. 버릴 패도 이미 보았다.
  const seen = new Set([...v.hand.concealed, ...v.doraIndicators, ...v.discards.flat().map((d) => d.tile),
    ...v.melds.flat().flatMap((m) => m.tiles)]);
  if (offered !== null) seen.add(offered);
  const unseen = (k: number) => [1, 2, 3, 0].map((c) => k * 4 + c).filter((id) => !seen.has(id));
  const furiten = ((discard === null || v.riichi[v.seat]) && v.furiten)
    || kinds.some((k) => (discard !== null && k === kindOf(discard)) || v.discards[v.seat].some((d) => k === kindOf(d.tile)));
  const declaring = riichiMode && discard !== null;
  const waiting = kinds.map((kind) => {
    const left = unseen(kind);
    const ronTile = offered !== null && kindOf(offered) === kind ? offered : left[0];
    const drawn = discard === null ? v.drawnTile : null;
    const tsumoTile = drawn !== null && kindOf(drawn) === kind ? drawn : left[0];
    return {
      kind, remaining: left.length,
      ron: furiten || ronTile === undefined ? null : points(v, hand, ronTile, false, declaring),
      tsumo: tsumoTile === undefined ? null : points(v, hand, tsumoTile, true, declaring),
    };
  });
  const hint = discard === null ? null : ask?.hints.find((h) => h.kind === kindOf(discard));
  const useful = hint?.ukeire.map(({ kind }) => ({ kind, remaining: unseen(kind).length })) ?? [];
  return { tenpai: now.length > 0, ready, discard, red: discard !== null && isRed(discard),
    declaring, furiten, waiting, shanten: hint?.shanten, useful };
}
