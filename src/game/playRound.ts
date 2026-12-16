/**
 * 한 국을 끝까지 진행하는 드라이버.
 * 엔진(core/round.ts)은 순수 함수, 여기서 플레이어에게 묻고 결과를 적용한다.
 *
 * 반환하는 log(누가 어떤 행동을 했나)와 config 만 있으면 replayRound 로 똑같이 재현된다.
 */
import {
  actingSeats, applyAction, legalActions, sameAction, startRound, viewFor,
  IllegalActionError, type Action, type GameEvent, type RoundConfig, type RoundResult, type RoundState,
} from '../core/round.ts';
import type { Seat } from '../core/hand.ts';
import type { Player } from '../players/types.ts';

export interface LoggedAction {
  seat: Seat;
  action: Action;
}

export interface PlayRoundOptions {
  onEvent?: (e: GameEvent, state: RoundState) => void;
  /** 매 행동 적용 후 호출 (불변 조건 검사 등) */
  onState?: (state: RoundState) => void;
  /** 플레이어가 새로 고른 행동이 적용될 때마다 (패보 기록용). resume 으로 다시 적용한 행동은 안 부름 */
  onAction?: (entry: LoggedAction, state: RoundState) => void;
  /** 이미 둔 행동들 (복원용). 플레이어에게 묻지 않고 먼저 적용한 뒤 이어서 진행 */
  resume?: readonly LoggedAction[];
}

export interface RoundRecord {
  config: Partial<RoundConfig> & Pick<RoundConfig, 'seed'>;
  log: LoggedAction[];
  result: RoundResult;
  final: RoundState;
}

export async function playRound(
  config: Partial<RoundConfig> & Pick<RoundConfig, 'seed'>,
  players: readonly Player[],
  opts: PlayRoundOptions = {},
): Promise<RoundRecord> {
  if (players.length !== 4) throw new Error('플레이어는 4명');
  let { state, events } = startRound(config);
  const emit = (evs: GameEvent[]) => evs.forEach((e) => opts.onEvent?.(e, state));
  emit(events);
  opts.onState?.(state);
  const log: LoggedAction[] = [];

  for (const entry of opts.resume ?? []) {
    const step = applyAction(state, entry.seat, entry.action);
    state = step.state;
    log.push(entry);
    emit(step.events);
    opts.onState?.(state);
  }

  while (state.phase.kind !== 'ended') {
    const seats = actingSeats(state);
    // 동시에 결정할 수 있는 사람들(론 여부)은 병렬로 물어봄 — Claude 봇 지연 대비
    const snapshot = state;
    const decisions = await Promise.all(
      seats.map(async (seat) => {
        const legal = legalActions(snapshot, seat);
        const action = await players[seat].decide(viewFor(snapshot, seat), legal);
        if (!legal.some((a) => sameAction(a, action))) {
          throw new IllegalActionError(`${players[seat].name}(좌석 ${seat})가 불가능한 행동을 반환: ${JSON.stringify(action)}`);
        }
        return { seat, action };
      }),
    );
    for (const d of decisions) {
      const step = applyAction(state, d.seat, d.action);
      state = step.state;
      log.push(d);
      opts.onAction?.(d, state);
      emit(step.events);
      opts.onState?.(state);
    }
  }
  return { config, log, result: state.phase.result, final: state };
}

/** 기록으로 판을 재현 */
export function replayRound(config: RoundRecord['config'], log: readonly LoggedAction[]): RoundState {
  let { state } = startRound(config);
  for (const { seat, action } of log) state = applyAction(state, seat, action).state;
  return state;
}
