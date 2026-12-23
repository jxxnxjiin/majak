/**
 * 난이도: 상대의 마작 실력, 버릇이 얼마나 솔직한지, 속임수가 얼마나 잦고 빠른지를 함께 정한다.
 * 성격(누가 공격적이고 누가 겁쟁이인지)은 난이도와 상관없이 그대로다.
 */
import { SKILLS, type BotSkill } from '../players/ruleBot.ts';
import type { Move } from './cheat.ts';
import type { TellProfile } from './tells.ts';

export interface LevelProfile {
  skill: BotSkill;
  /** 텐파이일 때 버릇이 나올 확률에 곱한다 */
  honest: number;
  /** 텐파이가 아닌데 버릇이 나올 확률에 곱한다 (허세) */
  bluff: number;
  /** 속임수를 쓸 확률에 곱한다 */
  cheat: number;
  /** 손동작의 길이에 곱한다. 짧을수록 잡기 어렵다 */
  moveTime: number;
}

export const LEVELS = {
  easy: { skill: SKILLS.easy, honest: 1.15, bluff: 0.3, cheat: 0.5, moveTime: 1.4 },
  normal: { skill: SKILLS.normal, honest: 1, bluff: 1, cheat: 1, moveTime: 1 },
  hard: { skill: SKILLS.hard, honest: 0.6, bluff: 1.3, cheat: 1.5, moveTime: 0.7 },
} as const satisfies Record<string, LevelProfile>;
export type Level = keyof typeof LEVELS;

export const isLevel = (x: unknown): x is Level => typeof x === 'string' && Object.hasOwn(LEVELS, x);

export const tellsAt = (l: LevelProfile, p: TellProfile): TellProfile =>
  ({ tenpai: p.tenpai * l.honest, iishanten: p.iishanten * l.bluff, far: p.far * l.bluff });

export const movesAt = (l: LevelProfile, p: Readonly<Record<Move, number>>): Record<Move, number> =>
  ({ ...p, cheat: p.cheat * l.cheat });
