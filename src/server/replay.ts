/**
 * 패보 리플레이: 디버그 화면에서 저장된 대국을 한 수씩 앞뒤로 넘겨 본다.
 *
 * 열 때 국마다 "시작 직전 대국 상태"를 한 번 계산해 두고, 이동할 때는 그 국만
 * step 개 행동까지 다시 재생한다. 화면에 보내는 건 고른 좌석의 시점(viewFor)뿐.
 */
import { nextRoundConfig, startMatch, type MatchState } from '../core/match.ts';
import { applyAction, startRound, viewFor, type GameEvent, type RoundState } from '../core/round.ts';
import type { Seat } from '../core/hand.ts';
import { replayRound } from '../game/playRound.ts';
import { KifuError, matchConfigOf, settleRound, type Kifu } from '../game/kifu.ts';
import { describeEvent } from './session.ts';
import type { ReplayFrame, ReplayRoundInfo } from './protocol.ts';

const WIND = ['東', '南', '西', '北'];

export class Replay {
  readonly kifu: Kifu;
  readonly names: string[];
  readonly rounds: ReplayRoundInfo[];
  /** 국마다 시작 직전 대국 상태 */
  private before: MatchState[] = [];

  constructor(kifu: Kifu) {
    this.kifu = kifu;
    this.names = kifu.players.map((p) => p.name);
    let match = startMatch(matchConfigOf(kifu));
    this.rounds = kifu.rounds.map(({ log, penalties }, i) => {
      this.before.push(match);
      const end = replayRound(nextRoundConfig(match), log);
      const title = `${WIND[Math.floor(match.roundIndex / 4)]}${(match.roundIndex % 4) + 1}국 ${match.honba}본장`;
      if (end.phase.kind === 'ended') match = settleRound(match, end, penalties);
      else if (i < kifu.rounds.length - 1) throw new KifuError(`${i + 1}번째 국이 끝나지 않았는데 다음 국이 있음`);
      return { title, steps: log.length, ended: end.phase.kind === 'ended' };
    });
  }

  /** round 번째 국의 처음 step 개 행동까지 둔 화면 (범위 밖이면 가장 가까운 곳으로) */
  frame(round: number, step: number, seat: Seat): ReplayFrame {
    if (this.rounds.length === 0) throw new KifuError('국이 하나도 없는 패보');
    const r = clampInt(round, 0, this.rounds.length - 1);
    const st = clampInt(step, 0, this.rounds[r].steps);
    const cfg = nextRoundConfig(this.before[r]);
    const actions = this.kifu.rounds[r].log;

    // 처음부터 한 수씩 두면서 로그 문장을 모은다. caption = 마지막 수의 문장 (step 0 이면 배패)
    const lines = (events: GameEvent[]) => events.map((e) => describeEvent(e, this.names)).filter((x): x is string => x !== null);
    let { state, events } = startRound(cfg);
    let caption = lines(events);
    const log = [...caption];
    for (const { seat: who, action } of actions.slice(0, st)) {
      ({ state, events } = applyAction(state, who, action));
      caption = lines(events);
      if (caption.length === 0) caption = [`${this.names[who]}: ${ACTION_KO[action.type]}`];
      else log.push(...caption);
    }
    return { round: r, step: st, seat, view: viewFor(state, seat), caption, log };
  }
}

const ACTION_KO: Record<string, string> = {
  discard: '타패', tsumo: '쯔모', ron: '론', pass: '넘기기', chi: '치', pon: '퐁',
  minkan: '명깡', ankan: '안깡', kakan: '가깡', kyuushu: '구종구패',
};

function clampInt(n: number, lo: number, hi: number): number {
  const x = Number.isFinite(n) ? Math.trunc(n) : lo;
  return Math.min(hi, Math.max(lo, x));
}
