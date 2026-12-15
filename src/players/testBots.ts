/** 테스트/퍼징용 봇들 */
import { createRng } from '../core/rng.ts';
import type { Action, PlayerView } from '../core/round.ts';
import type { Player } from './types.ts';

/** 아무 합법 행동이나 고름 (화료를 패스하기도 함) — 엔진 퍼징용 */
export class RandomBot implements Player {
  readonly name: string;
  private rng;
  constructor(seed: number | string = 0, name = 'RandomBot') {
    this.name = name;
    this.rng = createRng(`random-bot:${seed}`);
  }
  decide(_view: PlayerView, legal: Action[]): Action {
    return legal[this.rng.int(legal.length)];
  }
}

/** 쯔모한 패를 그대로 버리고 절대 화료하지 않음 — 유국 시나리오용 */
export class TsumogiriBot implements Player {
  readonly name = 'TsumogiriBot';
  decide(view: PlayerView, legal: Action[]): Action {
    const own = legal.find((a) => a.type === 'discard' && a.tile === view.drawnTile);
    return own ?? legal.find((a) => a.type === 'pass') ?? legal.find((a) => a.type === 'discard')!;
  }
}
