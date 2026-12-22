/**
 * 속임수: 상대 손패 훔쳐보기.
 *
 * 한 상대를 HOLD_MS 동안 계속 보고 있으면 손패 한 장을 알아낸다. 그 사이에 봇 누구든
 * 나를 쳐다보면(watching) 들켜서 그 봇에게 PENALTY 점을 주고, 그 국에는 더 못 본다.
 * 봇은 고개를 돌리는 동작(turning)을 거쳐서 쳐다보므로, 보고 있던 사람은 손을 뗄 시간이 있다.
 *
 * 국 진행(core)과는 별개다. 시간은 tickPeek 의 dt 로만 흐르고 난수는 밖에서 받는다.
 */
import type { Seat } from '../core/hand.ts';
import type { Rng } from '../core/rng.ts';
import type { TileId } from '../core/tiles.ts';

export const HOLD_MS = 1500;
export const PEEKS_PER_ROUND = 3;
export const PENALTY = 1000;

export type Gaze = 'away' | 'turning' | 'watching';

/**
 * 시선 단계별 [최소, 최대] 시간. away 의 최소가 HOLD_MS 보다 길어서,
 * 봇이 고개를 돌린 직후를 노리면 그 봇에게는 안전하다.
 */
const DURATION: Record<Gaze, readonly [number, number]> = { away: [2500, 7000], turning: [700, 700], watching: [1200, 2500] };
const NEXT: Record<Gaze, Gaze> = { away: 'turning', turning: 'watching', watching: 'away' };

export interface Watcher {
  readonly seat: Seat;
  readonly gaze: Gaze;
  /** 이 시선이 끝날 때까지 남은 ms */
  readonly remaining: number;
}

export interface PeekState {
  readonly watchers: readonly Watcher[];
  /** 지금 훔쳐보는 상대 */
  readonly target: Seat | null;
  readonly held: number;
  readonly peeksLeft: number;
  readonly caughtBy: Seat | null;
  readonly seen: ReadonlyArray<{ seat: Seat; tile: TileId }>;
}

const look = (seat: Seat, gaze: Gaze, rng: Rng): Watcher => {
  const [min, max] = DURATION[gaze];
  return { seat, gaze, remaining: min + rng.next() * (max - min) };
};

/** 국이 시작될 때마다 새로 */
export function startPeek(me: Seat, rng: Rng): PeekState {
  const others = ([0, 1, 2, 3] as Seat[]).filter((s) => s !== me);
  return { watchers: others.map((s) => look(s, 'away', rng)), target: null, held: 0, peeksLeft: PEEKS_PER_ROUND, caughtBy: null, seen: [] };
}

const watcherOf = (watchers: readonly Watcher[]) => watchers.find((w) => w.gaze === 'watching')?.seat ?? null;

/** 훔쳐보기 시작. 이미 누가 쳐다보고 있으면 바로 들킨다. 지금 볼 수 없으면 그대로 */
export function beginPeek(s: PeekState, seat: Seat): PeekState {
  if (s.caughtBy !== null || s.peeksLeft === 0 || s.target !== null || !s.watchers.some((w) => w.seat === seat)) return s;
  const caughtBy = watcherOf(s.watchers);
  return caughtBy === null ? { ...s, target: seat, held: 0 } : { ...s, caughtBy };
}

export const stopPeek = (s: PeekState): PeekState => (s.target === null ? s : { ...s, target: null, held: 0 });

/** 훔쳐보기가 끝난 때: 그만 보고, 봇도 모두 딴 데를 본다 */
export const calm = (s: PeekState): PeekState =>
  s.target === null && s.watchers.every((w) => w.gaze === 'away') ? s : { ...stopPeek(s), watchers: s.watchers.map((w) => ({ ...w, gaze: 'away' })) };

/** dt 만큼 시간을 흘린다. hands 는 좌석별 손패(감춰진 부분) */
export function tickPeek(s0: PeekState, dt: number, hands: ReadonlyArray<readonly TileId[]>, rng: Rng): PeekState {
  const watchers = s0.watchers.map((w) =>
    w.remaining > dt ? { ...w, remaining: w.remaining - dt } : look(w.seat, NEXT[w.gaze], rng));
  const s = { ...s0, watchers };
  if (s.target === null) return s;

  const caughtBy = watcherOf(watchers);
  if (caughtBy !== null) return { ...stopPeek(s), caughtBy };

  const held = s.held + dt;
  if (held < HOLD_MS) return { ...s, held };
  const target = s.target;
  const hidden = hands[target].filter((t) => !s.seen.some((x) => x.tile === t));
  if (hidden.length === 0) return stopPeek(s);
  return { ...stopPeek(s), peeksLeft: s.peeksLeft - 1, seen: [...s.seen, { seat: target, tile: hidden[rng.int(hidden.length)] }] };
}

/** 훔쳐본 패 중 이미 손을 떠난 것은 지운다 */
export function forgetGone(s: PeekState, hands: ReadonlyArray<readonly TileId[]>): PeekState {
  const seen = s.seen.filter((x) => hands[x.seat].includes(x.tile));
  return seen.length === s.seen.length ? s : { ...s, seen };
}

/** 들켰을 때 국이 끝나고 주고받을 점수 (합은 0) */
export function penaltyDeltas(s: Pick<PeekState, 'caughtBy'>, me: Seat): number[] {
  return [0, 1, 2, 3].map((seat) => (s.caughtBy === null ? 0 : seat === me ? -PENALTY : seat === s.caughtBy ? PENALTY : 0));
}
