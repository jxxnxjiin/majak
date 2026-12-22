/**
 * 봇의 버릇: 텐파이에 가까울수록 몸짓이 나올 확률이 높다.
 * 숨은 손패를 보고 정하지만, 클라이언트에는 "지금 버릇이 나오는 좌석"만 보낸다.
 * 봇마다 허세와 포커페이스가 섞여 있어서 몸짓만으로 확신할 수는 없다.
 */
import type { Seat } from '../core/hand.ts';
import type { Rng } from '../core/rng.ts';

/** 샹텐별로 버릇이 나올 확률 */
export interface TellProfile {
  tenpai: number;
  iishanten: number;
  far: number;
}

export const TELL_PROFILES: readonly TellProfile[] = [
  { tenpai: 0.85, iishanten: 0.15, far: 0.04 }, // 솔직함
  { tenpai: 0.4, iishanten: 0.08, far: 0.03 }, // 포커페이스: 나오면 진짜일 때가 많음
  { tenpai: 0.75, iishanten: 0.4, far: 0.2 }, // 허세꾼: 아무 때나 나옴
];

const chance = (p: TellProfile, shanten: number): number => (shanten <= 0 ? p.tenpai : shanten === 1 ? p.iishanten : p.far);

/** seat 가 패를 버린 뒤 버릇을 새로 정한 목록. 리치했으면 숨길 게 없으니 나오지 않는다 */
export function nextTells(
  tells: readonly Seat[], seat: Seat, hand: { shanten: number; riichi: boolean }, profile: TellProfile, rng: Rng,
): Seat[] {
  const roll = rng.next(); // 리치 여부와 상관없이 뽑아야 난수 순서가 일정함
  const shows = !hand.riichi && roll < chance(profile, hand.shanten);
  return [...tells.filter((s) => s !== seat), ...(shows ? [seat] : [])];
}
