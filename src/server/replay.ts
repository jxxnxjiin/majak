/** 다시 보기: 저장해 둔 끝난 대국에서 한 국을 골라 장면들로 만든다 */
import { applyAction, startRound, viewFor, type RoundState } from '../core/round.ts';
import { namesFor, replayRounds } from './session.ts';
import type { SavedMatch } from './store.ts';
import type { Replay } from './protocol.ts';

/** round 가 없는 국이면 null, 룰이 바뀌어 재생할 수 없으면 예외 */
export function buildReplay(matchId: string, { options, rounds }: SavedMatch, round: number): Replay | null {
  if (!Number.isInteger(round) || round < 0 || round >= rounds.length) return null;
  const seat = options.humanSeat;
  const { config, info } = replayRounds(options, rounds.slice(0, round + 1)).played[round];
  const frame = (s: RoundState) => ({ view: viewFor(s, seat), hands: s.hands.map((h) => ({ concealed: [...h.concealed], melds: [...h.melds] })) });
  let { state } = startRound(config);
  const frames = [frame(state)];
  for (const { seat: who, action } of rounds[round].log) {
    state = applyAction(state, who, action).state;
    // 여럿이 차례로 넘기는 동안은 화면이 그대로다
    if (action.type !== 'pass' || state.phase.kind !== 'response') frames.push(frame(state));
  }
  return { matchId, round, rounds: rounds.length, seat, skill: options.skill, names: namesFor(seat), frames, info };
}
