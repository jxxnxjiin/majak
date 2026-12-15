/**
 * 규칙 기반 봇.
 * - 화료 가능하면 무조건 화료
 * - 울지 않음 (역 판정이 들어오는 M4 이후 역패 퐁 정도 추가 예정)
 * - 샹텐이 가장 낮아지고, 그중 유효패가 가장 많은 패를 버림 (우효)
 *   동점이면 자패 → 노두패 → 중장패 순으로 버림, 적도라는 아낌
 * - 텐파이 되면 리치 가능하면 무조건 리치
 * - 누가 리치했는데 내가 2샹텐 이상이면 현물(리치한 사람의 강에 있는 패)부터 버림 (베타오리)
 */
import { discardOptions, type DiscardOption } from '../core/shanten.ts';
import { countsFromTiles, isHonor, isTerminal, isRed, kindOf, type Kind } from '../core/tiles.ts';
import { visibleCounts, type Action, type PlayerView } from '../core/round.ts';
import type { Player } from './types.ts';

type DiscardAction = Extract<Action, { type: 'discard' }>;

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

    const discards = legal.filter((a): a is DiscardAction => a.type === 'discard');
    if (discards.length === 0) return legal.find((a) => a.type === 'pass') ?? legal[0];

    const legalKinds = new Set(discards.map((d) => kindOf(d.tile)));
    const counts = countsFromTiles(view.hand.concealed);
    const opts = discardOptions(counts, view.hand.melds.length, visibleCounts(view)).filter((o) => legalKinds.has(o.kind));

    const kind = this.defend(view, opts) ?? this.attack(opts);

    // 같은 종류면 적도라가 아닌 것, 그중엔 쯔모기리 우선. 리치 가능하면 리치.
    const candidates = discards.filter((d) => kindOf(d.tile) === kind);
    candidates.sort(
      (a, b) =>
        Number(b.riichi === true) - Number(a.riichi === true) ||
        Number(isRed(a.tile)) - Number(isRed(b.tile)) ||
        Number(b.tile === view.drawnTile) - Number(a.tile === view.drawnTile),
    );
    return candidates[0];
  }

  private attack(opts: DiscardOption[]): Kind {
    const best = opts[0];
    const ties = opts.filter((o) => o.shanten === best.shanten && o.ukeireCount === best.ukeireCount);
    ties.sort((a, b) => keepValue(a.kind) - keepValue(b.kind));
    return ties[0].kind;
  }

  /** 베타오리: 현물이 있으면 그 종류, 아니면 undefined (공격) */
  private defend(view: PlayerView, opts: DiscardOption[]): Kind | undefined {
    const threats = view.riichi.map((r, seat) => (r && seat !== view.seat ? seat : -1)).filter((s) => s >= 0);
    if (threats.length === 0 || view.riichi[view.seat]) return undefined;
    if (opts[0].shanten <= 1) return undefined; // 이샹텐 이하면 밀어붙임
    const safe = opts.filter((o) => threats.every((seat) => view.discards[seat].some((d) => kindOf(d.tile) === o.kind)));
    if (safe.length === 0) return undefined;
    // 현물 중에서는 공격 기준으로 제일 나은 것
    return safe[0].kind;
  }
}
