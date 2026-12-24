/**
 * 봇의 속임수와 현장 잡기.
 *
 * 봇은 자기 차례에 가끔 손을 움직인다. 소매에 넣으면(cheat) 다른 봇의 손패와 진짜로 바꿔치기하고,
 * 모자를 만지면(fidget) 아무 일도 없다. 처음엔 똑같이 보인다. 소매에 넣는 동안 지목하면 속임수는
 * 무산되고 점수를 받는다. 엉뚱한 때 지목하면 벌점을 내고 그 국에는 더 지목하지 못한다.
 *
 * 바꿔치기 자체는 core 의 swap 행동이라 기록에 남고 그대로 재생된다.
 */
import type { Seat } from '../core/hand.ts';
import type { Rng } from '../core/rng.ts';

/** 맞히면 그 봇에게서 받고, 틀리면 그 봇에게 주는 점수 */
export const ACCUSE_POINTS = 1000;
/** 동작 하나의 길이 */
export const MOVE_MS = 2200;
/** 동작이 끝나고도 지목을 받아 주는 시간 (통신 지연 몫) */
export const GRACE_MS = 300;

export type Move = 'cheat' | 'fidget';
export interface Accusation {
  readonly seat: Seat;
  readonly right: boolean;
}

/** 한 차례에 그 동작을 할 확률. 하가부터: 냥봇, 연화, 삐봇 */
export const MOVE_PROFILES: ReadonlyArray<Readonly<Record<Move, number>>> = [
  { cheat: 0.03, fidget: 0.04 },
  { cheat: 0.012, fidget: 0.05 }, // 겁이 많아 거의 안 한다
  { cheat: 0.024, fidget: 0.08 }, // 허세꾼
];

export function rollMove(p: Readonly<Record<Move, number>>, canCheat: boolean, rng: Rng): Move | null {
  const roll = rng.next();
  if (roll < p.cheat) return canCheat ? 'cheat' : null;
  return roll < p.cheat + p.fidget ? 'fidget' : null;
}

/** 지금 seat 를 지목할 수 있나: 한 번 틀리면 끝이고, 이미 잡은 봇은 다시 못 잡는다 */
export const canAccuse = (past: readonly Accusation[], seat: Seat): boolean => past.every((a) => a.right && a.seat !== seat);

/** 국이 끝나고 주고받을 점수 (합은 0) */
export function accuseDeltas(past: readonly Accusation[], me: Seat): number[] {
  return past.reduce((d, a) => {
    const gain = a.right ? ACCUSE_POINTS : -ACCUSE_POINTS;
    return d.map((x, s) => x + (s === me ? gain : s === a.seat ? -gain : 0));
  }, [0, 0, 0, 0]);
}
