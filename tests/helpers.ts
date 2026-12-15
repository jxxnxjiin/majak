import assert from 'node:assert/strict';
import { actingSeats, allTiles, applyAction, legalActions, type Action, type RoundState } from '../src/core/round.ts';
import { kindOf, parseKinds, type TileId } from '../src/core/tiles.ts';
import type { Seat } from '../src/core/hand.ts';

export const kindOfStr = (s: string) => parseKinds(s)[0];

export const act = (s: RoundState, seat: Seat, a: Action): RoundState => applyAction(s, seat, a).state;

export function tileIn(s: RoundState, seat: Seat, str: string): TileId {
  const t = s.hands[seat].concealed.find((x) => kindOf(x) === kindOfStr(str));
  if (t === undefined) throw new Error(`좌석 ${seat} 손에 ${str} 없음`);
  return t;
}

export const turnSeat = (s: RoundState): Seat => {
  if (s.phase.kind !== 'turn') throw new Error(`turn 이 아님: ${s.phase.kind}`);
  return s.phase.seat;
};

/** 응답 대기 중이면 전원 패스 */
export function passAll(s: RoundState): RoundState {
  while (s.phase.kind === 'response') {
    const seat = actingSeats(s)[0];
    s = act(s, seat, { type: 'pass' });
  }
  return s;
}

/** 현재 차례인 사람이 kind 를 버리고, 응답은 전원 패스 */
export function discardKind(s: RoundState, str: string, riichi = false): RoundState {
  const seat = turnSeat(s);
  return passAll(act(s, seat, { type: 'discard', tile: tileIn(s, seat, str), ...(riichi ? { riichi } : {}) }));
}

/** 현재 차례인 사람이 쯔모기리, 응답은 전원 패스 */
export function tsumogiri(s: RoundState): RoundState {
  const seat = turnSeat(s);
  return passAll(act(s, seat, { type: 'discard', tile: s.drawnTile! }));
}

export const types = (s: RoundState, seat: Seat) => legalActions(s, seat).map((a) => a.type);

export function checkInvariants(s: RoundState) {
  const all = allTiles(s);
  assert.equal(all.length, 136, '패 총합 136');
  assert.equal(new Set(all).size, 136, '중복 패 없음');
  const ph = s.phase;
  s.hands.forEach((h, seat) => {
    const holds14 =
      (ph.kind === 'turn' && ph.seat === seat) ||
      (ph.kind === 'ended' && ph.result.type === 'win' && ph.result.wins.some((w) => w.from === null && w.winner === seat));
    const n = h.concealed.length + h.melds.length * 3;
    if (ph.kind === 'ended' && ph.result.type === 'ryuukyoku' && ph.result.reason === 'kyuushu') {
      assert.ok(n === 13 || n === 14, '구종구패 선언자는 14장');
    } else {
      assert.equal(n, holds14 ? 14 : 13, `좌석 ${seat} 손패 장수`);
    }
  });
}
