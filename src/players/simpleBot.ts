/**
 * 규칙 기반 봇 (우효 = 유효패 최대).
 * - 화료 가능하면 무조건 화료
 * - 샹텐이 가장 낮아지고, 그중 유효패가 가장 많은 패를 버림
 * - 동점이면 자패 → 노두패 → 중장패 순으로 버림, 적도라는 아낌
 *
 * 수비(베타오리)는 M3 리치 이후에 추가.
 */
import { discardOptions } from '../core/shanten.ts';
import { countsFromTiles, isHonor, isTerminal, isRed, kindOf, type Kind } from '../core/tiles.ts';
import { visibleCounts, type Action, type PlayerView } from '../core/round.ts';
import type { Player } from './types.ts';

/** 낮을수록 먼저 버림 */
function keepValue(k: Kind): number {
  if (isHonor(k)) return 0;
  if (isTerminal(k)) return 1;
  const n = k % 9; // 0..8
  return n === 1 || n === 7 ? 2 : 3;
}

export class SimpleBot implements Player {
  readonly name: string;
  constructor(name = 'SimpleBot') {
    this.name = name;
  }

  decide(view: PlayerView, legal: Action[]): Action {
    const win = legal.find((a) => a.type === 'tsumo' || a.type === 'ron');
    if (win) return win;

    const discards = legal.filter((a): a is Extract<Action, { type: 'discard' }> => a.type === 'discard');
    if (discards.length === 0) return legal.find((a) => a.type === 'pass') ?? legal[0];

    const counts = countsFromTiles(view.hand.concealed);
    const opts = discardOptions(counts, view.hand.melds.length, visibleCounts(view));
    const best = opts[0];
    const ties = opts.filter((o) => o.shanten === best.shanten && o.ukeireCount === best.ukeireCount);
    ties.sort((a, b) => keepValue(a.kind) - keepValue(b.kind));
    const kind = ties[0].kind;

    // 같은 종류면 적도라가 아닌 것을 버림, 그중엔 쯔모기리 우선
    const candidates = discards.filter((d) => kindOf(d.tile) === kind);
    candidates.sort(
      (a, b) =>
        Number(isRed(a.tile)) - Number(isRed(b.tile)) ||
        Number(b.tile === view.drawnTile) - Number(a.tile === view.drawnTile),
    );
    return candidates[0];
  }
}
