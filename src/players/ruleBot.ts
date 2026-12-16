/**
 * 강도/성격을 프로필로 조절하는 규칙 기반 봇.
 *
 * 판단 뼈대는 SimpleBot 과 같다 (우효 타패, 현물 베타오리, 텐파이 리치). 프로필이 거기에
 * 실수와 성향을 얹는다:
 * - temperature: 타패 후보를 점수화해서 softmax 로 고른다. 0 이면 항상 최선 (= SimpleBot)
 * - defense / foldShanten: 리치가 들어왔을 때 접을지, 몇 샹텐부터 접을지
 * - riichiRate: 텐파이 때 리치할 확률 (나머지는 다마)
 *
 * 난수는 매 결정마다 (봇 시드 + 판 상황)으로 새로 만든다. 봇이 상태를 들고 있지 않아서
 * 패보에서 대국을 이어 쳐도 끊기지 않았을 때와 같은 수를 둔다.
 */
import { discardOptions, type DiscardOption } from '../core/shanten.ts';
import { countsFromTiles, isHonor, isTerminal, isRed, kindOf, type Kind } from '../core/tiles.ts';
import { createRng, type Rng } from '../core/rng.ts';
import { visibleCounts, type Action, type PlayerView } from '../core/round.ts';
import type { Player } from './types.ts';

type DiscardAction = Extract<Action, { type: 'discard' }>;

export const BOT_LEVELS = ['easy', 'normal', 'hard'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

export interface BotProfile {
  level: BotLevel;
  /** 타패 실수 정도. 0 = 항상 최선. 클수록 유효패가 적은 패도 자주 고름 */
  temperature: number;
  /** 리치가 들어오면 현물로 접는가 */
  defense: boolean;
  /** 내 샹텐이 이 값 이상이면 접음 (defense 일 때만) */
  foldShanten: number;
  /** 텐파이에서 리치할 수 있을 때 리치할 확률 (0~1), 나머지는 다마 */
  riichiRate: number;
}

export const BOT_PROFILES: Record<BotLevel, BotProfile> = {
  // 초보: 수비를 모르고, 패 효율 실수가 잦고, 리치를 가끔 잊는다
  easy: { level: 'easy', temperature: 6, defense: false, foldShanten: 99, riichiRate: 0.6 },
  // 중수: 가끔 효율 실수, 2샹텐 이상이면 접음
  normal: { level: 'normal', temperature: 1.5, defense: true, foldShanten: 2, riichiRate: 0.9 },
  // 고수: 지금 봇이 할 수 있는 최선 (= SimpleBot)
  hard: { level: 'hard', temperature: 0, defense: true, foldShanten: 2, riichiRate: 1 },
};

export const BOT_LEVEL_NAMES: Record<BotLevel, string> = { easy: '쉬움', normal: '보통', hard: '어려움' };

export const isBotLevel = (x: unknown): x is BotLevel => (BOT_LEVELS as readonly unknown[]).includes(x);

/** 낮을수록 먼저 버림 (자패 → 노두패 → 2·8 → 중장패) */
function keepValue(k: Kind): number {
  if (isHonor(k)) return 0;
  if (isTerminal(k)) return 1;
  const n = k % 9;
  return n === 1 || n === 7 ? 2 : 3;
}

/**
 * 후보 효용. 샹텐이 먼저: 샹텐 하나 차이가 유효패 최대치(136장)보다 커서 샹텐을 늘리는 패는
 * 사실상 고르지 않는다 (먼 손일수록 유효패 수가 커지므로 가중치가 작으면 거꾸로 됨).
 * 같은 샹텐 안에서 유효패 수로 실수가 나고, 동점은 keepValue 로 아주 살짝 가른다.
 */
const SHANTEN_WEIGHT = 200;
const utility = (o: DiscardOption) => -o.shanten * SHANTEN_WEIGHT + o.ukeireCount - keepValue(o.kind) * 0.01;

export class RuleBot implements Player {
  readonly name: string;
  readonly profile: BotProfile;
  private readonly seed: string;
  /** 마지막 결정의 이유 (평범한 수면 null). 디버그 로그용 */
  lastReason: string | null = null;

  constructor(name: string, profile: BotProfile | BotLevel = 'hard', seed: string | number = name) {
    this.name = name;
    this.profile = typeof profile === 'string' ? BOT_PROFILES[profile] : profile;
    this.seed = String(seed);
  }

  decide(view: PlayerView, legal: Action[]): Action {
    this.lastReason = null;
    const win = legal.find((a) => a.type === 'tsumo' || a.type === 'ron');
    if (win) return win;

    const discards = legal.filter((a): a is DiscardAction => a.type === 'discard');
    if (discards.length === 0) return legal.find((a) => a.type === 'pass') ?? legal[0];

    const rng = this.rngFor(view);
    const legalKinds = new Set(discards.map((d) => kindOf(d.tile)));
    const counts = countsFromTiles(view.hand.concealed);
    const opts = discardOptions(counts, view.hand.melds.length, visibleCounts(view)).filter((o) => legalKinds.has(o.kind));

    const kind = this.defend(view, opts) ?? this.attack(opts, rng);

    // 같은 종류면 적도라가 아닌 것, 그중엔 쯔모기리 우선
    const candidates = discards.filter((d) => kindOf(d.tile) === kind);
    const riichiOk = candidates.some((d) => d.riichi === true);
    const wantRiichi = riichiOk && rng.next() < this.profile.riichiRate;
    if (riichiOk && !wantRiichi) this.lastReason = '텐파이지만 다마';
    // 리치할 거면 리치 선언 타패를, 다마면 그냥 타패를 앞으로
    const fits = (d: DiscardAction) => Number((d.riichi === true) === wantRiichi);
    candidates.sort(
      (a, b) =>
        fits(b) - fits(a) ||
        Number(isRed(a.tile)) - Number(isRed(b.tile)) ||
        Number(b.tile === view.drawnTile) - Number(a.tile === view.drawnTile),
    );
    return candidates[0];
  }

  /** 판 상황마다 다른, 그러나 같은 상황이면 항상 같은 난수 */
  private rngFor(v: PlayerView): Rng {
    const discards = v.discards.reduce((n, p) => n + p.length, 0);
    const melds = v.melds.reduce((n, m) => n + m.length, 0);
    return createRng(`${this.seed}|${v.roundWind}.${v.roundNumber}.${v.honba}|${v.tilesLeft}.${discards}.${melds}|${v.phase.kind}`);
  }

  private attack(opts: DiscardOption[], rng: Rng): Kind {
    const T = this.profile.temperature;
    if (T <= 0) {
      // SimpleBot 과 같은 결정: 샹텐·유효패 최선 중 keepValue 가 가장 낮은 것
      const best = opts[0];
      const ties = opts.filter((o) => o.shanten === best.shanten && o.ukeireCount === best.ukeireCount);
      ties.sort((a, b) => keepValue(a.kind) - keepValue(b.kind));
      return ties[0].kind;
    }
    const us = opts.map(utility);
    const max = Math.max(...us);
    const ws = us.map((u) => Math.exp((u - max) / T));
    let r = rng.next() * ws.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < ws.length - 1 && (r -= ws[i]) > 0) i++;
    const pick = opts[i];
    if (us[i] < max - 0.5) {
      this.lastReason = pick.shanten > opts[0].shanten ? '실수: 샹텐이 늘어나는 패를 버림' : `실수: 유효패 ${opts[0].ukeireCount}장 → ${pick.ukeireCount}장`;
    }
    return pick.kind;
  }

  /** 베타오리: 현물이 있으면 그 종류, 아니면 undefined (공격) */
  private defend(view: PlayerView, opts: DiscardOption[]): Kind | undefined {
    if (!this.profile.defense) return undefined;
    const threats = view.riichi.map((r, seat) => (r && seat !== view.seat ? seat : -1)).filter((s) => s >= 0);
    if (threats.length === 0 || view.riichi[view.seat]) return undefined;
    if (opts[0].shanten < this.profile.foldShanten) return undefined;
    const safe = opts.filter((o) => threats.every((seat) => view.discards[seat].some((d) => kindOf(d.tile) === o.kind)));
    if (safe.length === 0) {
      this.lastReason = '접고 싶지만 현물이 없어서 공격';
      return undefined;
    }
    this.lastReason = '베타오리 (현물)';
    return safe[0].kind;
  }
}
