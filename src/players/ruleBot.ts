/**
 * 강도/성격을 프로필로 조절하는 규칙 기반 봇.
 *
 * 판단 흐름 (한 결정):
 *   화료 가능 → 화료
 *   남의 타패에 응답 → 울기 판단 (역이 남고 샹텐이 줄 때만, callAggression 확률)
 *   내 차례 → 밀기/접기 판단 → 깡 → 타패 (접으면 위험도 최소, 밀면 효율 - 위험도) → 리치/다마
 *
 * 프로필:
 * - temperature: 타패 후보를 점수화해서 softmax 로 고른다. 0 이면 항상 최선
 * - defense: 접을 때 무엇을 버리나 (none = 안 접음, genbutsu = 현물만, danger = 스지·카베까지 본 위험도)
 * - pushFold: 언제 접나 (fixed = foldShanten 샹텐 이상이면, judge = 샹텐·손 점수·위협 수·남은 패로)
 * - riichiRate: 리치하기로 했을 때 실제로 리치할 확률 (나머지는 다마)
 * - damaJudge: 다마로도 만관이거나 대기가 다 보였으면 리치 안 함
 * - callAggression: 좋은 울기 자리에서 실제로 울 확률 (0 = 안 움)
 * - kan: 안깡/가깡 (샹텐이 안 나빠질 때)
 *
 * 난수는 매 결정마다 (봇 시드 + 판 상황)으로 새로 만든다. 봇이 상태를 들고 있지 않아서
 * 패보에서 대국을 이어 쳐도 끊기지 않았을 때와 같은 수를 둔다.
 */
import { discardOptions, shanten, type DiscardOption } from '../core/shanten.ts';
import { countsFromTiles, isHonor, isTerminal, isRed, kindOf, type Kind, type TileId } from '../core/tiles.ts';
import { createRng, type Rng } from '../core/rng.ts';
import { visibleCounts, type Action, type PlayerView } from '../core/round.ts';
import type { Meld } from '../core/hand.ts';
import {
  breaksPath, genbutsu, honitsuSuit, roughValue, seenCounts, tenpaiInfo, threats, totalDanger, yakuPath,
  type Threat, type YakuPath,
} from './botEval.ts';
import type { Player } from './types.ts';

type DiscardAction = Extract<Action, { type: 'discard' }>;
type CallAction = Extract<Action, { type: 'chi' | 'pon' }>;

export const BOT_LEVELS = ['easy', 'normal', 'hard'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

export interface BotProfile {
  level: BotLevel;
  /** 타패 실수 정도. 0 = 항상 최선. 클수록 유효패가 적은 패도 자주 고름 */
  temperature: number;
  /** 접을 때 버릴 패 고르기 */
  defense: 'none' | 'genbutsu' | 'danger';
  /** 접을지 정하는 방식 */
  pushFold: 'fixed' | 'judge';
  /** pushFold = fixed 일 때: 리치가 있고 내 샹텐이 이 값 이상이면 접음 */
  foldShanten: number;
  /** 리치하기로 했을 때 실제로 리치할 확률 (0~1), 나머지는 다마 */
  riichiRate: number;
  /** 다마가 나은 텐파이(다마 만관, 대기 0장)를 알아보나 */
  damaJudge: boolean;
  /** 울 만한 자리에서 울 확률 (0 = 안 움) */
  callAggression: number;
  /** 안깡/가깡을 하나 */
  kan: boolean;
}

export const BOT_PROFILES: Record<BotLevel, BotProfile> = {
  // 초보: 수비를 모르고, 패 효율 실수가 잦고, 리치를 가끔 잊고, 역이 보이면 가끔 운다
  easy: {
    level: 'easy', temperature: 6, defense: 'none', pushFold: 'fixed', foldShanten: 99,
    riichiRate: 0.6, damaJudge: false, callAggression: 0.4, kan: false,
  },
  // 중수: 가끔 효율 실수, 리치에 2샹텐 이상이면 현물로만 접음, 울기도 가끔
  normal: {
    level: 'normal', temperature: 1.5, defense: 'genbutsu', pushFold: 'fixed', foldShanten: 2,
    riichiRate: 0.9, damaJudge: false, callAggression: 0.6, kan: true,
  },
  // 고수: 지금 봇이 할 수 있는 최선
  hard: {
    level: 'hard', temperature: 0, defense: 'danger', pushFold: 'judge', foldShanten: 2,
    riichiRate: 1, damaJudge: true, callAggression: 1, kan: true,
  },
};

/** M8 까지의 봇 (= SimpleBot): 울기·깡·다마 판단 없음, 현물 베타오리 */
export const SIMPLE_PROFILE: BotProfile = {
  ...BOT_PROFILES.hard, defense: 'genbutsu', pushFold: 'fixed', damaJudge: false, callAggression: 0, kan: false,
};

export const BOT_LEVEL_NAMES: Record<BotLevel, string> = { easy: '쉬움', normal: '보통', hard: '어려움' };

export const isBotLevel = (x: unknown): x is BotLevel => (BOT_LEVELS as readonly unknown[]).includes(x);

/** 기능 하나를 끈 프로필 (sim 비교용): hard-calls, hard-dama, hard-danger, hard-judge, hard-kan */
const FEATURE_OFF: Record<string, Partial<BotProfile>> = {
  calls: { callAggression: 0 },
  dama: { damaJudge: false },
  danger: { defense: 'genbutsu' },
  judge: { pushFold: 'fixed' },
  kan: { kan: false },
};

/** "hard", "normal-calls", "hard-calls-kan" 같은 봇 지정 → 프로필. 모르면 null */
export function parseBotSpec(spec: string): BotProfile | null {
  const [level, ...offs] = spec.split('-');
  if (!isBotLevel(level)) return null;
  let p: BotProfile = BOT_PROFILES[level];
  for (const f of offs) {
    if (!FEATURE_OFF[f]) return null;
    p = { ...p, ...FEATURE_OFF[f] };
  }
  return p;
}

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
/** 운 손에서 역 경로를 깨는 패(탕야오의 요구패 등)는 샹텐보다 먼저 버린다 */
const PATH_WEIGHT = 300;
/** 밀 때 위험도 1 = 유효패 몇 장 */
const PUSH_DANGER_WEIGHT = 2;
const utility = (o: DiscardOption) => -o.shanten * SHANTEN_WEIGHT + o.ukeireCount - keepValue(o.kind) * 0.01;

type Stance = 'attack' | 'push' | 'fold';

/** 한 결정 동안 쓰는 계산 결과 */
interface Ctx {
  view: PlayerView;
  opts: DiscardOption[];
  seen: number[];
  /** 접기/밀기 판단 대상 위협 */
  threats: Threat[];
  /** 운 손의 역 경로와 혼일색 색 */
  path: YakuPath | null;
  suit: number | null;
}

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

    const rng = this.rngFor(view);
    const pass = legal.find((a) => a.type === 'pass');
    if (view.phase.kind === 'response') return this.decideCall(view, legal, rng) ?? pass ?? legal[0];

    const discards = legal.filter((a): a is DiscardAction => a.type === 'discard');
    if (discards.length === 0) return pass ?? legal[0];

    const ctx = this.context(view, discards);
    const stance = this.stance(ctx);
    const kan = this.decideKan(ctx, legal, stance);
    if (kan) return kan;

    const kind = stance === 'fold' ? this.foldKind(ctx) : this.attack(ctx, stance, rng);

    // 같은 종류면 적도라가 아닌 것, 그중엔 쯔모기리 우선
    const candidates = discards.filter((d) => kindOf(d.tile) === kind);
    const riichiOk = candidates.some((d) => d.riichi === true);
    const wantRiichi = riichiOk && this.wantRiichi(ctx, kind, rng);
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

  private context(view: PlayerView, discards: DiscardAction[]): Ctx {
    const legalKinds = new Set(discards.map((d) => kindOf(d.tile)));
    const counts = countsFromTiles(view.hand.concealed);
    const opts = discardOptions(counts, view.hand.melds.length, visibleCounts(view)).filter((o) => legalKinds.has(o.kind));
    const closed = view.hand.melds.every((m) => m.type === 'ankan');
    const path = closed ? null : yakuPath(view, view.hand.concealed, view.hand.melds);
    const suit = path === 'honitsu' ? honitsuSuit(view.hand.concealed, view.hand.melds.flatMap((m) => m.tiles.map(kindOf))) : null;
    // fixed 는 예전 봇처럼 리치만 위협으로 본다
    const ts = this.profile.pushFold === 'fixed' ? threats(view).filter((t) => t.riichi) : threats(view);
    return { view, opts, seen: seenCounts(view), threats: ts, path, suit };
  }

  private reason<T>(x: T, why: string): T {
    this.lastReason = why;
    return x;
  }

  // ---------- 밀기 / 접기 ----------

  private stance(ctx: Ctx): Stance {
    const { view, opts, threats: ts } = ctx;
    if (this.profile.defense === 'none' || ts.length === 0 || view.riichi[view.seat]) return 'attack';
    const sh = opts[0].shanten;
    if (this.profile.pushFold === 'fixed') return sh >= this.profile.foldShanten ? 'fold' : 'attack';

    const riichis = ts.filter((t) => t.riichi).length;
    const heavy = ts.some((t) => t.weight >= 0.8);
    const canWin = view.hand.melds.every((m) => m.type === 'ankan') || ctx.path !== null;
    if (!canWin) return this.reason('fold', '역이 없는 운 손이라 접기');

    if (sh === 0) {
      const after = removeKind(view.hand.concealed, opts[0].kind);
      const closed = view.hand.melds.every((m) => m.type === 'ankan');
      const info = tenpaiInfo(view, after, view.hand.melds, closed, ctx.seen);
      if (!info || info.remaining === 0) return this.reason('fold', '대기가 다 보여서 접기');
      if (info.value === 0) return this.reason('fold', '역 없는 텐파이라 접기');
      if (riichis >= 2 && info.value < 3900) return this.reason('fold', '리치 둘에 싼 텐파이라 접기');
      return this.reason('push', '텐파이라 밀기');
    }
    const value = roughValue(view);
    if (sh === 1) {
      if (riichis === 0) return 'push';
      if (riichis === 1 && (value >= 2000 || view.tilesLeft >= 30)) return this.reason('push', `1샹텐 · 손 ${value}점이라 밀기`);
      return this.reason('fold', `1샹텐 · 손 ${value}점이라 접기`);
    }
    if (riichis === 0 && !heavy) return 'push';
    return this.reason('fold', `${sh}샹텐이라 접기`);
  }

  /** 접을 때 버릴 패 */
  private foldKind(ctx: Ctx): Kind {
    const { view, opts, threats: ts } = ctx;
    if (this.profile.defense === 'genbutsu') {
      const safe = opts.filter((o) => ts.every((t) => genbutsu(view, t.seat).has(o.kind)));
      if (safe.length === 0) {
        this.lastReason = '접고 싶지만 현물이 없어서 공격';
        return this.attackBest(ctx, 'attack');
      }
      this.lastReason = '베타오리 (현물)';
      return safe[0].kind;
    }
    // 위험도 최소, 같으면 공격 순서(opts 정렬)대로
    let best = opts[0];
    let bestD = Infinity;
    for (const o of opts) {
      const d = totalDanger(view, ts, o.kind, ctx.seen);
      if (d < bestD - 1e-9) {
        best = o;
        bestD = d;
      }
    }
    const why = this.lastReason ? `${this.lastReason}: ` : '베타오리: ';
    this.lastReason = bestD === 0 ? `${why}현물` : `${why}위험도 ${bestD.toFixed(1)}`;
    return best.kind;
  }

  // ---------- 공격 ----------

  /** 후보 점수: 효율 + (운 손) 역 경로 + (밀 때) 위험도 */
  private score(ctx: Ctx, stance: Stance, o: DiscardOption): number {
    let u = utility(o);
    if (breaksPath(ctx.path, o.kind, ctx.suit)) u += PATH_WEIGHT;
    if (stance === 'push' && this.profile.defense === 'danger') u -= PUSH_DANGER_WEIGHT * totalDanger(ctx.view, ctx.threats, o.kind, ctx.seen);
    return u;
  }

  /** 효율만 보는 경우 (SimpleBot 과 같은 동점 처리를 쓴다) */
  private plain(ctx: Ctx, stance: Stance): boolean {
    return ctx.path === null && (stance !== 'push' || this.profile.defense !== 'danger');
  }

  /** 온도 0 의 최선 */
  private attackBest(ctx: Ctx, stance: Stance): Kind {
    const { opts } = ctx;
    if (this.plain(ctx, stance)) {
      // SimpleBot 과 같은 결정: 샹텐·유효패 최선 중 keepValue 가 가장 낮은 것
      const best = opts[0];
      const ties = opts.filter((o) => o.shanten === best.shanten && o.ukeireCount === best.ukeireCount);
      ties.sort((a, b) => keepValue(a.kind) - keepValue(b.kind));
      return ties[0].kind;
    }
    let best = opts[0];
    let bestU = -Infinity;
    for (const o of opts) {
      const u = this.score(ctx, stance, o);
      if (u > bestU) {
        best = o;
        bestU = u;
      }
    }
    return best.kind;
  }

  private attack(ctx: Ctx, stance: Stance, rng: Rng): Kind {
    const T = this.profile.temperature;
    if (T <= 0) return this.attackBest(ctx, stance);
    const { opts } = ctx;
    const us = opts.map((o) => this.score(ctx, stance, o));
    const max = Math.max(...us);
    const ws = us.map((u) => Math.exp((u - max) / T));
    let r = rng.next() * ws.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < ws.length - 1 && (r -= ws[i]) > 0) i++;
    const pick = opts[i];
    if (us[i] < max - 0.5) {
      const top = opts[us.indexOf(max)];
      this.lastReason = pick.shanten > top.shanten ? '실수: 샹텐이 늘어나는 패를 버림' : `실수: 유효패 ${top.ukeireCount}장 → ${pick.ukeireCount}장`;
    }
    return pick.kind;
  }

  // ---------- 리치 / 다마 ----------

  private wantRiichi(ctx: Ctx, kind: Kind, rng: Rng): boolean {
    const { view } = ctx;
    if (this.profile.damaJudge) {
      const info = tenpaiInfo(view, removeKind(view.hand.concealed, kind), view.hand.melds, false, ctx.seen);
      if (info && info.remaining === 0) return this.reason(false, '대기가 다 보여서 리치 안 함');
      // 다마로도 하네만 (늦으면 만관) 이면 리치 이득이 작다
      const dealer = view.seat === view.dealer;
      const enough = view.tilesLeft < 20 ? (dealer ? 11600 : 7700) : dealer ? 18000 : 12000;
      if (info && info.hasYaku && info.value >= enough) return this.reason(false, `다마로도 ${Math.round(info.value)}점이라 다마`);
    }
    if (rng.next() < this.profile.riichiRate) return true;
    return this.reason(false, '텐파이지만 다마');
  }

  // ---------- 깡 ----------

  private decideKan(ctx: Ctx, legal: Action[], stance: Stance): Action | null {
    // 깡은 남에게도 도라를 늘려 준다: 아무도 위협이 아닐 때, 또는 내가 리치/밀기 중일 때만
    if (!this.profile.kan || stance === 'fold') return null;
    if (stance === 'attack' && ctx.threats.length > 0 && !ctx.view.riichi[ctx.view.seat]) return null;
    const { view, opts } = ctx;
    const counts = countsFromTiles(view.hand.concealed);
    const melds = view.hand.melds.length;
    for (const a of legal) {
      if (a.type === 'ankan') {
        // 리치 중 안깡은 대기가 안 바뀔 때만 합법 → 그대로 함
        if (view.riichi[view.seat]) return this.reason(a, '리치 후 안깡');
        const c = [...counts];
        c[a.kind] -= 4;
        if (shanten(c, melds + 1) <= opts[0].shanten) return this.reason(a, '안깡');
      }
      if (a.type === 'kakan' && ctx.threats.every((t) => !t.riichi)) {
        const c = [...counts];
        c[kindOf(a.tile)]--;
        if (shanten(c, melds) <= opts[0].shanten) return this.reason(a, '가깡');
      }
    }
    return null;
  }

  // ---------- 울기 ----------

  /** 치/퐁: 운 뒤에도 역이 남고 샹텐이 줄 때만. 남이 리치했으면 1샹텐 이하일 때만 */
  private decideCall(view: PlayerView, legal: Action[], rng: Rng): Action | null {
    if (this.profile.callAggression <= 0 || view.phase.kind !== 'response') return null;
    const calls = legal.filter((a): a is CallAction => a.type === 'chi' || a.type === 'pon');
    if (calls.length === 0) return null;
    const { tile, from } = view.phase;
    const { concealed, melds } = view.hand;
    const cur = shanten(countsFromTiles(concealed), melds.length);
    if (this.profile.defense !== 'none' && view.riichi.some((r, s) => r && s !== view.seat) && cur >= 2) return null;

    const visible = visibleCounts(view);
    let best: { a: CallAction; s: number; u: number; path: YakuPath } | null = null;
    for (const a of calls) {
      const rest = concealed.filter((t) => !a.tiles.includes(t));
      const after: Meld[] = [...melds, { type: a.type, tiles: [...a.tiles, tile], called: tile, from }];
      const path = yakuPath(view, rest, after);
      if (!path) continue;
      const o = discardOptions(countsFromTiles(rest), after.length, visible)[0];
      if (!o || o.shanten >= cur) continue;
      // 역패·혼일색은 2샹텐, 탕야오는 1샹텐 이내가 될 때만 (멀리서 울면 싸고 느린 손이 된다)
      if (path === 'tanyao' && o.shanten > 1) continue;
      if (path === 'yakuhai' && o.shanten > 2) continue;
      if (path === 'honitsu' && o.shanten > 2) continue;
      const u = -o.shanten * SHANTEN_WEIGHT + o.ukeireCount;
      if (!best || u > best.u) best = { a, s: o.shanten, u, path };
    }
    if (!best) return null;
    if (rng.next() >= this.profile.callAggression) return this.reason(null, '울 수 있지만 참음');
    const PATH_NAMES: Record<YakuPath, string> = { yakuhai: '역패', tanyao: '탕야오', honitsu: '혼일색' };
    return this.reason(best.a, `${PATH_NAMES[best.path]} 노리고 ${best.a.type === 'chi' ? '치' : '퐁'} (${cur}→${best.s}샹텐)`);
  }
}

/** 손에서 이 종류 한 장 뺀 것 */
function removeKind(tiles: readonly TileId[], k: Kind): TileId[] {
  const i = tiles.findIndex((t) => kindOf(t) === k);
  return i < 0 ? [...tiles] : [...tiles.slice(0, i), ...tiles.slice(i + 1)];
}
