/** 대국 하나를 끝까지 진행 (국마다 playRound) */
import { applyRoundResult, nextRoundConfig, startMatch, type MatchConfig, type MatchState } from '../core/match.ts';
import { playRound, type PlayRoundOptions, type RoundRecord } from './playRound.ts';
import type { Player } from '../players/types.ts';

export interface MatchRecord {
  final: MatchState;
  rounds: RoundRecord[];
}

export interface PlayMatchOptions extends PlayRoundOptions {
  onRoundEnd?: (match: MatchState, round: RoundRecord) => void;
}

export async function playMatch(
  config: Partial<MatchConfig> & Pick<MatchConfig, 'seed'>,
  players: readonly Player[],
  opts: PlayMatchOptions = {},
): Promise<MatchRecord> {
  let match = startMatch(config);
  const rounds: RoundRecord[] = [];
  while (!match.ended) {
    const rec = await playRound(nextRoundConfig(match), players, opts);
    rounds.push(rec);
    match = applyRoundResult(match, rec.final);
    opts.onRoundEnd?.(match, rec);
    if (rounds.length > 200) throw new Error('국이 너무 많음 (무한 연짱?)');
  }
  return { final: match, rounds };
}
