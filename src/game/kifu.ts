/**
 * 패보(대국 기록): 대국 설정 + 국마다 "누가 어떤 행동을 했나" 목록.
 *
 * 엔진이 시드 기반으로 결정적이라 이것만 있으면 어느 시점이든 그대로 재현된다.
 * 국 설정(친, 본장, 점수 ...)은 저장하지 않고 앞 국 결과로부터 다시 계산한다 (nextRoundConfig).
 *
 *   newKifu(config, players)          → 빈 패보
 *   replayKifu(kifu)                  → 마지막 행동까지 재생한 상태
 *   truncateKifu(kifu, round, step)   → round 번째 국의 step 번째 행동 직전까지 자른 패보
 *   parseKifu(json)                   → 형식/버전 검사 + 재생 검증
 */
import { applyRoundResult, nextRoundConfig, startMatch, type MatchConfig, type MatchLength, type MatchState } from '../core/match.ts';
import type { RoundState } from '../core/round.ts';
import type { RuleConfig } from '../core/rules.ts';
import { replayRound, type LoggedAction } from './playRound.ts';
import type { BotLevel } from '../players/ruleBot.ts';

export const KIFU_VERSION = 1;

export interface KifuPlayer {
  name: string;
  kind: 'human' | 'bot';
  /** 봇 강도 (M8 이전 패보엔 없음 = hard) */
  level?: BotLevel;
}

export interface Kifu {
  version: typeof KIFU_VERSION;
  seed: number | string;
  length: MatchLength;
  rules: RuleConfig;
  /** 좌석 0..3 */
  players: KifuPlayer[];
  /** 국마다 행동 목록. 마지막 국은 진행 중일 수 있다 */
  rounds: LoggedAction[][];
}

export class KifuError extends Error {}

export function newKifu(config: MatchConfig, players: readonly KifuPlayer[]): Kifu {
  if (players.length !== 4) throw new KifuError('플레이어는 4명');
  return {
    version: KIFU_VERSION,
    seed: config.seed,
    length: config.length,
    rules: config.rules,
    players: players.map((p) => ({ ...p })),
    rounds: [],
  };
}

export const matchConfigOf = (k: Kifu): MatchConfig => ({ seed: k.seed, length: k.length, rules: k.rules });

export interface KifuReplay {
  /** 마지막 국을 시작하기 직전의 대국 상태 (국이 없으면 시작 상태) */
  matchBefore: MatchState;
  /** 마지막 국의 현재 상태 (국이 없으면 null) */
  round: RoundState | null;
  /** 마지막 국이 끝났으면 그 결과까지 반영한 대국 상태, 아니면 matchBefore 와 같음 */
  match: MatchState;
}

/** 패보를 끝까지 재생. 중간 국이 안 끝났거나 불가능한 행동이 있으면 KifuError */
export function replayKifu(kifu: Kifu): KifuReplay {
  let match = startMatch(matchConfigOf(kifu));
  let matchBefore = match;
  let round: RoundState | null = null;
  kifu.rounds.forEach((log, i) => {
    if (match.ended) throw new KifuError(`대국이 끝났는데 ${i + 1}번째 국이 있음`);
    try {
      round = replayRound(nextRoundConfig(match), log);
    } catch (e) {
      throw new KifuError(`${i + 1}번째 국 재생 실패: ${(e as Error).message}`);
    }
    matchBefore = match;
    if (round.phase.kind === 'ended') match = applyRoundResult(match, round);
    else if (i < kifu.rounds.length - 1) throw new KifuError(`${i + 1}번째 국이 끝나지 않았는데 다음 국이 있음`);
  });
  return { matchBefore, round, match };
}

/** round 번째 국(0부터)의 처음 step 개 행동만 남긴 패보. 그 뒤 국은 버린다 */
export function truncateKifu(kifu: Kifu, round: number, step: number): Kifu {
  if (!Number.isInteger(round) || round < 0 || round >= kifu.rounds.length) {
    throw new KifuError(`국 번호 범위 밖: ${round} (0..${kifu.rounds.length - 1})`);
  }
  const log = kifu.rounds[round];
  if (!Number.isInteger(step) || step < 0 || step > log.length) {
    throw new KifuError(`행동 번호 범위 밖: ${step} (0..${log.length})`);
  }
  return { ...kifu, rounds: [...kifu.rounds.slice(0, round), log.slice(0, step)] };
}

/** JSON(문자열 또는 파싱된 값)을 패보로. 모양을 확인하고 실제로 재생까지 해 본다 */
export function parseKifu(input: unknown): Kifu {
  const k = (typeof input === 'string' ? JSON.parse(input) : input) as Partial<Kifu> | null;
  if (!k || typeof k !== 'object') throw new KifuError('패보가 객체가 아님');
  if (k.version !== KIFU_VERSION) throw new KifuError(`패보 버전이 다름: ${k.version} (지원: ${KIFU_VERSION})`);
  if (typeof k.seed !== 'string' && typeof k.seed !== 'number') throw new KifuError('seed 없음');
  if (k.length !== 'east' && k.length !== 'south') throw new KifuError(`length 가 이상함: ${k.length}`);
  if (!k.rules || typeof k.rules !== 'object') throw new KifuError('rules 없음');
  if (!Array.isArray(k.players) || k.players.length !== 4) throw new KifuError('players 는 4명');
  if (!Array.isArray(k.rounds) || !k.rounds.every(Array.isArray)) throw new KifuError('rounds 가 배열의 배열이 아님');
  const kifu = k as Kifu;
  replayKifu(kifu);
  return kifu;
}
