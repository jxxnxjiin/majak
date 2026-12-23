/**
 * 울기와 수비를 아는 규칙 기반 봇. SimpleBot 은 비교 기준으로 남겨 둔다 (npm run sim -- --bots rule,simple,...).
 *
 * - 울기: "울고 나서도 역이 남는 길"(plan)이 있고 샹텐이 줄어들 때만. 길은 역패 / 탕야오 / 혼일색
 * - 수비: 리치했거나 세 번 운 상대에게 패마다 위험도를 매긴다 (현물 < 보인 자패 < 스지 < 무스지).
 *   텐파이면 밀고, 멀면 가장 안전한 패를 버린다
 * - 깡: 손이 나빠지지 않는 안깡만
 * - 성격(STYLES): 언제 울고, 얼마나 밀고, 무엇을 노리는지만 다르다
 * - 실력(SKILLS): 성격은 그대로 두고 실수와 수비만 다르다. 어느 실력도 숨은 패를 보지 않는다
 */
import { discardOptions, shanten, ukeire } from '../core/shanten.ts';
import { countsFromTiles, doraFromIndicator, isDragon, isHonor, isRed, isTerminal, isTerminalOrHonor, kindOf, type Kind, type TileId } from '../core/tiles.ts';
import { visibleCounts, type Action, type PlayerView } from '../core/round.ts';
import { kuikaeForbidden } from '../core/calls.ts';
import { isClosed, type Hand, type Meld } from '../core/hand.ts';
import { createRng } from '../core/rng.ts';
import type { Player } from './types.ts';

type DiscardAction = Extract<Action, { type: 'discard' }>;
type CallAction = Extract<Action, { type: 'chi' | 'pon' }>;

/** 도라가 이만큼 있으면 1샹텐에서 밀고, 싼 손이어도 운다 */
const GOOD_DORA = 2;
/** 색이 이만큼 모이면 혼일색을 노린다 (flush 성격만) */
const FLUSH_TILES = 9;

export interface BotStyle {
  /** 위협이 있을 때 [텐파이, 1샹텐, 2샹텐]에서 이 위험도까지는 민다. 0 이면 안전할 때만 */
  push: readonly [number, number, number];
  /** 멘젠을 깨는 기준. any: 역만 남으면, normal: 역패·도라·텐파이일 때, big: 도라나 혼일색일 때만 */
  call: 'any' | 'normal' | 'big';
  /** 이만큼 울었으면 리치하지 않았어도 위협으로 본다 */
  threatMelds: number;
  /** 혼일색을 노리는가 */
  flush: boolean;
}

export const STYLES = {
  balanced: { push: [Infinity, 6, 0], call: 'normal', threatMelds: 3, flush: false },
  /** 자주 울고 잘 안 접는다: 빠르고 싸지만 잘 쏘인다 */
  aggressive: { push: [Infinity, 14, 6], call: 'any', threatMelds: 4, flush: false },
  /** 위협이 보이면 좋은 손도 버린다: 잘 안 쏘이지만 잘 못 이긴다 */
  timid: { push: [6, 0, 0], call: 'normal', threatMelds: 2, flush: false },
  /** 싼 손으로는 울지 않고 도라와 혼일색을 기다린다: 드물지만 크게 이긴다 */
  greedy: { push: [Infinity, 6, 0], call: 'big', threatMelds: 3, flush: true },
} as const satisfies Record<string, BotStyle>;

export interface BotSkill {
  /** 패를 버릴 때 가장 좋은 수 대신 그다음 몇 가지에서 아무거나 고를 확률 */
  mistake: number;
  /** 남의 리치와 울기를 보고 수비하는가 */
  defend: boolean;
}

/** 1샹텐에서 한 수 더 읽거나 밀고 접는 기준을 바꾸는 것은 재 봤지만 순위 차이가 오차 안이었다. hard 를 더 올리려면 M9 의 기대값 판단이 필요하다 */
export const SKILLS = {
  easy: { mistake: 0.65, defend: false },
  normal: { mistake: 0.25, defend: true },
  hard: { mistake: 0, defend: true },
} as const satisfies Record<string, BotSkill>;

/** 실수할 때 고르는 폭 */
const MISTAKE_WIDTH = 4;

/** 이 길로 갈 때 손에 남겨도 되는 패 */
type Plan = (k: Kind) => boolean;
const ANY: Plan = () => true;
const TANYAO: Plan = (k) => !isTerminalOrHonor(k);
const FLUSHES: readonly Plan[] = [0, 1, 2].map((suit) => (k: Kind) => isHonor(k) || Math.floor(k / 9) === suit);

const isYakuhai = (v: PlayerView, k: Kind) => isDragon(k) || k === v.seatWind || k === v.roundWind;

/** 운 손으로 역을 만들 수 있는 길들 */
function plansFor(v: PlayerView, hand: Hand): Plan[] {
  const counts = countsFromTiles(hand.concealed);
  const melded = hand.melds.flatMap((m) => m.tiles.map(kindOf));
  for (const k of melded) counts[k]++;
  if (counts.some((n, k) => n >= 3 && isYakuhai(v, k))) return [ANY];
  return [TANYAO, ...FLUSHES].filter((plan) => melded.every(plan));
}

const only = (counts: readonly number[], plan: Plan) => counts.map((n, k) => (plan(k) ? n : 0));

/** 노릴 만한 혼일색. 이미 텐파이거나 너무 돌아가면 없음 */
function flushPlan(v: PlayerView): Plan | undefined {
  const { concealed, melds } = v.hand;
  const tiles = [...concealed, ...melds.flatMap((m) => m.tiles)].map(kindOf);
  const plan = FLUSHES.find((p) => tiles.filter(p).length >= FLUSH_TILES && melds.every((m) => m.tiles.map(kindOf).every(p)));
  const now = yakuShanten(v, v.hand);
  return plan && now > 0 && yakuShanten(v, v.hand, plan) <= now + 1 ? plan : undefined;
}

/** 역까지 생각한 샹텐. 멘젠이면 보통 샹텐. plan 을 주면 그 길로만 */
function yakuShanten(v: PlayerView, hand: Hand, plan?: Plan): number {
  const counts = countsFromTiles(hand.concealed);
  if (plan) return shanten(only(counts, plan), hand.melds.length);
  if (isClosed(hand)) return shanten(counts, hand.melds.length);
  return Math.min(...plansFor(v, hand).map((p) => shanten(only(counts, p), hand.melds.length)), 8);
}

const without = (tiles: readonly TileId[], gone: readonly TileId[]) => tiles.filter((t) => !gone.includes(t));

interface Choice {
  kind: Kind;
  shanten: number;
  ukeireCount: number;
}

/** 버릴 후보를 좋은 순으로 */
function rankDiscards(v: PlayerView, legal: ReadonlySet<Kind>, plan?: Plan): Choice[] {
  const counts = countsFromTiles(v.hand.concealed), n = v.hand.melds.length, visible = visibleCounts(v);
  const options: Choice[] = [];
  if (isClosed(v.hand) && !plan) options.push(...discardOptions(counts, n, visible).filter((o) => legal.has(o.kind)));
  else {
    const plans = plan ? [plan] : plansFor(v, v.hand);
    for (const kind of legal) {
      const rest = counts.map((c, k) => (k === kind ? c - 1 : c)), seen = visible.map((c, k) => (k === kind ? c + 1 : c));
      const byPlan = plans.map((plan) => {
        const c = only(rest, plan);
        const s = shanten(c, n);
        return { kind, shanten: s, ukeireCount: ukeire(c, n, seen).filter((u) => plan(u.kind)).reduce((a, u) => a + u.remaining, 0) };
      });
      options.push(byPlan.reduce((a, b) => (better(b, a) < 0 ? b : a), { kind, shanten: 8, ukeireCount: 0 }));
    }
  }
  const dora = v.doraIndicators.map((t) => doraFromIndicator(kindOf(t)));
  // 같으면 쓸모없는 패부터: 역패 아닌 자패 → 역패 → 노두패 → 중장패, 도라는 나중에
  const keep = (k: Kind) => (dora.includes(k) ? 10 : 0) + (isHonor(k) ? Number(isYakuhai(v, k)) : isTerminal(k) ? 2 : k % 9 === 1 || k % 9 === 7 ? 3 : 4);
  return options.sort((a, b) => better(a, b) || keep(a.kind) - keep(b.kind));
}
const better = (a: Choice, b: Choice) => a.shanten - b.shanten || b.ukeireCount - a.ukeireCount;

/** 론당할 위험 0(안전)~12. known: 내 손까지 합쳐 보이는 장수 */
export function dangerOf(v: PlayerView, k: Kind, known: readonly number[], threatMelds: number = STYLES.balanced.threatMelds): number {
  let total = 0;
  for (let s = 0; s < 4; s++) {
    if (s === v.seat || !(v.riichi[s] || v.melds[s].length >= threatMelds)) continue;
    const safe = new Set(v.discards[s].map((d) => kindOf(d.tile)));
    if (safe.has(k)) continue;
    if (isHonor(k)) { total += [6, 6, 3, 1, 0][known[k]] ?? 0; continue; }
    const n = k % 9; // 0..8
    // 양면으로 맞을 수 있는 쪽: 반대편 끝이 현물(스지)이거나 사이 패가 다 보이면(노찬스) 막힌 것
    const open = [-1, 1].filter((d) => {
      const far = n + 3 * d;
      return far >= 0 && far <= 8 && !safe.has(k + 3 * d) && known[k + d] < 4 && known[k + 2 * d] < 4;
    }).length;
    const edge = n === 0 || n === 8 ? 1 : n === 1 || n === 7 ? 2 : 3;
    total += open * 4 + edge;
  }
  return total;
}

export class RuleBot implements Player {
  readonly name: string;
  private readonly style: BotStyle;
  private readonly skill: BotSkill;
  private readonly seed: string | number;
  /** seed: 실수를 정하는 난수. 같은 시드면 같은 수를 둔다 */
  constructor(name = 'RuleBot', style: BotStyle = STYLES.balanced, skill: BotSkill = SKILLS.hard, seed: string | number = 0) {
    this.name = name;
    this.style = style;
    this.skill = skill;
    this.seed = seed;
  }

  decide(v: PlayerView, legal: Action[]): Action {
    const win = legal.find((a) => a.type === 'tsumo' || a.type === 'ron');
    if (win) return win;
    const threatened = this.skill.defend && v.riichi.some((r, s) => s !== v.seat && (r || v.melds[s].length >= this.style.threatMelds));
    const discards = legal.filter((a): a is DiscardAction => a.type === 'discard');
    if (discards.length === 0) return this.call(v, legal, threatened) ?? legal.find((a) => a.type === 'pass') ?? legal[0];
    return this.kan(v, legal, threatened) ?? this.discard(v, discards, threatened);
  }

  private discard(v: PlayerView, discards: DiscardAction[], threatened: boolean): DiscardAction {
    const ranked = rankDiscards(v, new Set(discards.map((d) => kindOf(d.tile))), this.style.flush ? flushPlan(v) : undefined);
    const kind = threatened && !v.riichi[v.seat] ? this.defend(v, ranked) : this.slip(v, ranked).kind;
    // 같은 종류면 리치 → 적도라 아닌 것 → 쯔모기리 순
    return discards.filter((d) => kindOf(d.tile) === kind).sort((a, b) =>
      Number(b.riichi === true) - Number(a.riichi === true) ||
      Number(isRed(a.tile)) - Number(isRed(b.tile)) ||
      Number(b.tile === v.drawnTile) - Number(a.tile === v.drawnTile))[0];
  }

  /** 가끔 실수한다. 텐파이는 초보도 알아본다 */
  private slip(v: PlayerView, ranked: Choice[]): Choice {
    if (this.skill.mistake === 0 || ranked[0].shanten <= 0) return ranked[0];
    // 난수를 국과 순에서 새로 뽑아야 껐다 켜서 이어 해도 같은 수를 둔다
    const rng = createRng(['rule-bot', this.seed, v.roundWind, v.roundNumber, v.honba, v.tilesLeft, v.discards[v.seat].length].join(':'));
    if (rng.next() >= this.skill.mistake) return ranked[0];
    return ranked[rng.int(Math.min(MISTAKE_WIDTH, ranked.length))];
  }

  private defend(v: PlayerView, ranked: Choice[]): Kind {
    const mine = countsFromTiles(v.hand.concealed);
    const known = visibleCounts(v).map((n, k) => n + mine[k]);
    const danger = new Map(ranked.map((o) => [o.kind, dangerOf(v, o.kind, known, this.style.threatMelds)]));
    const best = ranked[0];
    const limit = this.style.push[Math.max(best.shanten, 0)] ?? 0;
    if (danger.get(best.kind)! <= limit || (limit > 0 && best.shanten <= 1 && doraCount(v, v.hand) >= GOOD_DORA)) return best.kind;
    // 접기: 가장 안전한 것. sort 는 순서를 지키므로 똑같이 안전하면 손에 덜 필요한 것
    return [...ranked].sort((a, b) => danger.get(a.kind)! - danger.get(b.kind)!)[0].kind;
  }

  private call(v: PlayerView, legal: Action[], threatened: boolean): Action | undefined {
    if (v.phase.kind !== 'response') return undefined;
    const { tile, from } = v.phase;
    const plan = this.style.flush ? flushPlan(v) : undefined;
    const before = yakuShanten(v, v.hand, plan);
    if (threatened && !(this.style.push[Math.max(before, 0)] > 0)) return undefined;
    const closed = isClosed(v.hand);
    if (closed && before <= 0) return undefined; // 멘젠 텐파이면 리치가 낫다
    let best: { action: CallAction; score: number } | undefined;
    for (const a of legal) {
      if (a.type !== 'chi' && a.type !== 'pon') continue;
      const kinds = a.tiles.map(kindOf), called = kindOf(tile);
      const meld: Meld = { type: a.type, tiles: [...a.tiles, tile], called: tile, from };
      const hand: Hand = { concealed: without(v.hand.concealed, a.tiles), melds: [...v.hand.melds, meld] };
      const forbidden = kuikaeForbidden(called, kinds, a.type);
      const after = Math.min(...[...new Set(hand.concealed.map(kindOf))].filter((k) => !forbidden.includes(k)).map((k) =>
        yakuShanten(v, { ...hand, concealed: without(hand.concealed, [hand.concealed.find((t) => kindOf(t) === k)!]) }, plan)));
      if (after >= before) continue;
      // 멘젠을 깨는 값이 있는가
      const yakuhai = a.type === 'pon' && isYakuhai(v, called);
      const { call } = this.style;
      const worth = call === 'any' || doraCount(v, hand) >= GOOD_DORA || (call === 'big' ? plan !== undefined : yakuhai || after <= 0);
      if (closed && !worth) continue;
      const score = after * 10 - doraCount(v, { concealed: [], melds: [meld] }) - Number(yakuhai);
      if (!best || score < best.score) best = { action: a, score };
    }
    return best?.action;
  }

  private kan(v: PlayerView, legal: Action[], threatened: boolean): Action | undefined {
    if (threatened && !v.riichi[v.seat]) return undefined; // 깡도라는 리치한 사람에게 더 이롭다
    const before = yakuShanten(v, v.hand);
    return legal.find((a) => {
      if (a.type !== 'ankan') return false;
      const four = v.hand.concealed.filter((t) => kindOf(t) === a.kind);
      return yakuShanten(v, { concealed: without(v.hand.concealed, four), melds: [...v.hand.melds, { type: 'ankan', tiles: four }] }) <= before;
    });
  }
}

function doraCount(v: PlayerView, hand: Hand): number {
  const dora = v.doraIndicators.map((t) => doraFromIndicator(kindOf(t)));
  return [...hand.concealed, ...hand.melds.flatMap((m) => m.tiles)]
    .reduce((n, t) => n + Number(isRed(t)) + dora.filter((k) => k === kindOf(t)).length, 0);
}
