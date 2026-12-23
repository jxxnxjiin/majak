/**
 * 패보(대국 기록): 대국 설정 + 국마다 "누가 어떤 행동을 했나" 목록과 벌점. 형식 설명은 docs/DB.md.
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
import type { Seat } from '../core/hand.ts';
import type { TileId } from '../core/tiles.ts';
import type { RoundState } from '../core/round.ts';
import type { RuleConfig } from '../core/rules.ts';
import { replayRound, type LoggedAction } from './playRound.ts';
import type { BotLevel } from '../players/ruleBot.ts';

/** 1 = 국이 행동 목록뿐, 2 = 심리전 설정과 벌점이 있음 */
export const KIFU_VERSION = 2;

export interface KifuPlayer {
  name: string;
  kind: 'human' | 'bot';
  /** 봇 강도 (M8 이전 패보엔 없음 = hard) */
  level?: BotLevel;
}

/** 심리전 설정. 사람이 1명인 판에서만 켤 수 있다 */
export interface MindGame {
  /** 사람 캐릭터의 필살기 */
  skill: 'peek' | 'swap';
}

export const PENALTY_REASONS = ['peek-caught', 'accuse-right', 'accuse-wrong'] as const;

/** 행동이 아닌 이유로 오가는 점수. 국이 끝날 때 한꺼번에 정산한다 */
export interface Penalty {
  reason: (typeof PENALTY_REASONS)[number];
  /** 내는 사람 */
  from: Seat;
  /** 받는 사람 */
  to: Seat;
  points: number;
}

export interface KifuRound {
  log: LoggedAction[];
  /** 일어난 순서대로 */
  penalties: Penalty[];
  /** 훔쳐보기 이어 하기용: 남은 횟수와 알아낸 패 (남의 손패라 본 사람에게만 보낸다) */
  peek: { left: number; seen: Array<{ seat: Seat; tile: TileId }> } | null;
}

export const newKifuRound = (log: LoggedAction[] = []): KifuRound => ({ log, penalties: [], peek: null });

export interface Kifu {
  version: typeof KIFU_VERSION;
  seed: number | string;
  length: MatchLength;
  rules: RuleConfig;
  /** 좌석 0..3 */
  players: KifuPlayer[];
  /** null 이면 심리전 꺼짐 */
  mind: MindGame | null;
  /** 마지막 국은 진행 중일 수 있다 */
  rounds: KifuRound[];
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
    mind: null,
    rounds: [],
  };
}

export const matchConfigOf = (k: Kifu): MatchConfig => ({ seed: k.seed, length: k.length, rules: k.rules });

/** 끝난 국을 벌점까지 정산해서 대국에 반영한다 */
export function settleRound(match: MatchState, ended: RoundState, penalties: readonly Penalty[]): MatchState {
  const scores = [...match.scores];
  for (const p of penalties) {
    scores[p.from] -= p.points;
    scores[p.to] += p.points;
  }
  return applyRoundResult({ ...match, scores }, ended);
}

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
  kifu.rounds.forEach(({ log, penalties }, i) => {
    if (match.ended) throw new KifuError(`대국이 끝났는데 ${i + 1}번째 국이 있음`);
    try {
      round = replayRound(nextRoundConfig(match), log);
    } catch (e) {
      throw new KifuError(`${i + 1}번째 국 재생 실패: ${(e as Error).message}`);
    }
    matchBefore = match;
    if (round.phase.kind === 'ended') match = settleRound(match, round, penalties);
    else if (i < kifu.rounds.length - 1) throw new KifuError(`${i + 1}번째 국이 끝나지 않았는데 다음 국이 있음`);
  });
  return { matchBefore, round, match };
}

/**
 * round 번째 국(0부터)의 처음 step 개 행동만 남긴 패보. 그 뒤 국은 버린다.
 * 벌점은 몇 번째 행동 때 생겼는지 모르므로 국을 끝까지 남길 때만 둔다.
 */
export function truncateKifu(kifu: Kifu, round: number, step: number): Kifu {
  if (!Number.isInteger(round) || round < 0 || round >= kifu.rounds.length) {
    throw new KifuError(`국 번호 범위 밖: ${round} (0..${kifu.rounds.length - 1})`);
  }
  const r = kifu.rounds[round];
  const { log } = r;
  if (!Number.isInteger(step) || step < 0 || step > log.length) {
    throw new KifuError(`행동 번호 범위 밖: ${step} (0..${log.length})`);
  }
  return { ...kifu, rounds: [...kifu.rounds.slice(0, round), step === log.length ? r : newKifuRound(log.slice(0, step))] };
}

/** v1: 국이 행동 목록뿐이고 심리전이 없었다 */
function fromV1(k: { rounds?: unknown }): object {
  if (!Array.isArray(k.rounds) || !k.rounds.every(Array.isArray)) throw new KifuError('rounds 가 배열의 배열이 아님');
  return { ...k, version: KIFU_VERSION, mind: null, rounds: k.rounds.map((log) => newKifuRound(log)) };
}

const isSeat = (x: unknown): x is Seat => x === 0 || x === 1 || x === 2 || x === 3;

function isKifuRound(x: unknown): x is KifuRound {
  const r = x as Partial<KifuRound> | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.log) || !Array.isArray(r.penalties)) return false;
  const okPenalty = (p: Partial<Penalty> | null) =>
    !!p && PENALTY_REASONS.includes(p.reason!) && isSeat(p.from) && isSeat(p.to) && p.from !== p.to && Number.isInteger(p.points) && p.points! > 0;
  const okPeek = r.peek === null || (Number.isInteger(r.peek?.left) && Array.isArray(r.peek?.seen));
  return r.penalties.every(okPenalty) && okPeek;
}

/** JSON(문자열 또는 파싱된 값)을 패보로. 옛 버전(v1)도 읽는다. 모양을 확인하고 실제로 재생까지 해 본다 */
export function parseKifu(input: unknown): Kifu {
  const raw = (typeof input === 'string' ? JSON.parse(input) : input) as (Omit<Partial<Kifu>, 'version'> & { version?: number }) | null;
  if (!raw || typeof raw !== 'object') throw new KifuError('패보가 객체가 아님');
  const k = (raw.version === 1 ? fromV1(raw) : raw) as Omit<Partial<Kifu>, 'version'> & { version?: number };
  if (k.version !== KIFU_VERSION) throw new KifuError(`패보 버전이 다름: ${k.version} (지원: ${KIFU_VERSION})`);
  if (typeof k.seed !== 'string' && typeof k.seed !== 'number') throw new KifuError('seed 없음');
  if (k.length !== 'east' && k.length !== 'south') throw new KifuError(`length 가 이상함: ${k.length}`);
  if (!k.rules || typeof k.rules !== 'object') throw new KifuError('rules 없음');
  if (!Array.isArray(k.players) || k.players.length !== 4) throw new KifuError('players 는 4명');
  if (k.mind !== null && k.mind?.skill !== 'peek' && k.mind?.skill !== 'swap') throw new KifuError('mind 가 이상함');
  if (k.mind && k.players.filter((p) => p?.kind === 'human').length !== 1) throw new KifuError('심리전은 사람이 1명인 판에서만');
  if (!Array.isArray(k.rounds) || !k.rounds.every(isKifuRound)) throw new KifuError('rounds 가 이상함');
  const kifu = k as Kifu;
  replayKifu(kifu);
  return kifu;
}
