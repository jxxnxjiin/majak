/**
 * 대국(반장전/동풍전) 진행. 국 결과를 받아 점수, 친, 본장, 공탁을 갱신하고 종료를 판정한다.
 *
 *   startMatch(config)               → MatchState
 *   nextRoundConfig(match)           → startRound 에 넘길 설정
 *   applyRoundResult(match, ended)   → MatchState
 *   ranking(match)                   → 순위
 *
 * 종료 조건 (기본 룰):
 * - 누군가 0점 미만 (토비)
 * - 오라스(남4국, 동풍전이면 동4국) 이후: 누군가 기준점(30000) 이상이고
 *     친이 바뀌면 종료 / 친 연짱이어도 친이 1등이면 종료 (아가리야메)
 * - 아무도 기준점 미만이면 서입(연장), 서4국이 끝나면 무조건 종료
 */
import type { Seat } from './hand.ts';
import { DEFAULT_RULES, type RuleConfig } from './rules.ts';
import type { RoundConfig, RoundResult, RoundState } from './round.ts';

export type MatchLength = 'east' | 'south';

export interface MatchConfig {
  seed: number | string;
  /** 동풍전 / 반장전 */
  length: MatchLength;
  rules: RuleConfig;
}

export interface RoundSummary {
  roundIndex: number;
  honba: number;
  dealer: Seat;
  result: RoundResult;
  deltas: number[];
  scoresAfter: number[];
}

export interface MatchState {
  readonly config: MatchConfig;
  readonly scores: readonly number[];
  /** 0 = 동1국, 4 = 남1국, 8 = 서1국 ... */
  readonly roundIndex: number;
  readonly honba: number;
  readonly riichiSticks: number;
  readonly ended: boolean;
  readonly history: readonly RoundSummary[];
}

export function startMatch(partial: Partial<MatchConfig> & Pick<MatchConfig, 'seed'>): MatchState {
  const config: MatchConfig = { length: 'south', rules: DEFAULT_RULES, ...partial };
  const s = config.rules.startScore;
  return { config, scores: [s, s, s, s], roundIndex: 0, honba: 0, riichiSticks: 0, ended: false, history: [] };
}

export const dealerOf = (roundIndex: number): Seat => (roundIndex % 4) as Seat;
export const roundWindOf = (roundIndex: number) => 27 + Math.floor(roundIndex / 4);
const lastRoundIndex = (m: MatchState) => (m.config.length === 'east' ? 3 : 7);

export function nextRoundConfig(m: MatchState): Partial<RoundConfig> & Pick<RoundConfig, 'seed'> {
  return {
    // 몇 번째 국인지까지 넣어서 같은 국/본장이 반복돼도 패산이 달라지게
    seed: `${m.config.seed}:${m.history.length}:${m.roundIndex}:${m.honba}`,
    dealer: dealerOf(m.roundIndex),
    roundWind: roundWindOf(m.roundIndex),
    roundNumber: (m.roundIndex % 4) + 1,
    honba: m.honba,
    riichiSticks: m.riichiSticks,
    scores: [...m.scores] as [number, number, number, number],
    rules: m.config.rules,
  };
}

/** 점수 내림차순, 동점이면 기가(좌석 0)에 가까운 순 */
export function ranking(scores: readonly number[]): Seat[] {
  return ([0, 1, 2, 3] as Seat[]).sort((a, b) => scores[b] - scores[a] || a - b);
}

export function applyRoundResult(m: MatchState, ended: RoundState): MatchState {
  if (m.ended) throw new Error('이미 끝난 대국');
  if (ended.phase.kind !== 'ended') throw new Error('끝나지 않은 국');
  const { result, settlement } = ended.phase;
  const rules = m.config.rules;
  const dealer = dealerOf(m.roundIndex);

  const scores = m.scores.map((s, i) => s + settlement.deltas[i]);
  let riichiSticks = settlement.riichiSticks;

  const dealerWon = result.type === 'win' && result.wins.some((w) => w.winner === dealer);
  const renchan =
    result.type === 'win' ? dealerWon : result.reason === 'exhaustive' ? result.tenpai.includes(dealer) : true; // 도중유국은 연짱
  const honba = result.type === 'win' && !dealerWon ? 0 : m.honba + 1;
  const roundIndex = renchan ? m.roundIndex : m.roundIndex + 1;

  const summary: RoundSummary = {
    roundIndex: m.roundIndex, honba: m.honba, dealer, result, deltas: [...settlement.deltas], scoresAfter: scores,
  };

  let ended_ = false;
  if (rules.tobi && scores.some((s) => s < 0)) ended_ = true;
  const last = lastRoundIndex(m);
  const maxIndex = rules.westExtension ? last + 4 : last;
  if (!ended_ && m.roundIndex >= last) {
    const reached = Math.max(...scores) >= rules.targetScore;
    if (reached && m.roundIndex > last) ended_ = true; // 서입 뒤에는 연짱이어도 바로 종료
    else if (renchan) {
      if (reached && rules.agariYame && ranking(scores)[0] === dealer) ended_ = true;
    } else if (reached || roundIndex > maxIndex) {
      ended_ = true;
    }
  }

  if (ended_ && riichiSticks > 0) {
    // 남은 공탁은 1등에게
    scores[ranking(scores)[0]] += riichiSticks * 1000;
    riichiSticks = 0;
  }

  return { ...m, scores, roundIndex, honba, riichiSticks, ended: ended_, history: [...m.history, summary] };
}
