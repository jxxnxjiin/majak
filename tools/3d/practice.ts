/** 서버 대국을 건드리지 않고 정해진 배패로 리치와 쯔모를 연습한다. */
import { actingSeats, applyAction, legalActions, startRound, viewFor, visibleCounts, type Action, type PlayerView } from '../../src/core/round.ts';
import { wallFromScenario } from '../../src/core/scenario.ts';
import { handDiscardOptions } from '../../src/core/hand.ts';
import { kindOf } from '../../src/core/tiles.ts';

export function* practice() {
  const wall = wallFromScenario({
    hands: ['2367m6789p345s46z', '1358m2469p17s127z', '1469m158p2258s36z', '2579m37p13689s57z'],
    draws: '9p132z4m132z8m', dead: '2233p4s',
  });
  let { state } = startRound({ seed: 'lesson', wall });
  let between: PlayerView[] = [];
  while (state.phase.kind !== 'ended') {
    const [seat] = actingSeats(state);
    const legal = legalActions(state, seat);
    let action: Action | undefined;
    if (state.phase.kind === 'response') action = legal.find((a) => a.type === 'pass');
    else if (seat !== 0) {
      between.push(viewFor(state, 0));
      action = legal.find((a) => a.type === 'discard' && a.tile === state.drawnTile);
    } else {
      const turn = state.discards[0].length;
      action = legal.find((a) => turn === 2 ? a.type === 'tsumo'
        : a.type === 'discard' && !!a.riichi === (turn === 1) && kindOf(a.tile) === (turn === 0 ? 30 : 32));
      if (!action) throw new Error('연습 배패와 가능한 행동이 맞지 않습니다.');
      const view = viewFor(state, 0);
      const hints = handDiscardOptions(view.hand, visibleCounts(view));
      yield { view, action, hints, turn, between };
      between = [];
    }
    if (!action) throw new Error('연습을 진행할 수 없습니다.');
    state = applyAction(state, seat, action).state;
  }
  return viewFor(state, 0);
}
