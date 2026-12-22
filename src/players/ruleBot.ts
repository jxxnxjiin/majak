/**
 * 울기와 수비를 아는 규칙 기반 봇. SimpleBot 은 비교 기준으로 남겨 둔다 (npm run sim -- --bots rule,simple,...).
 *
 * - 울기: "울고 나서도 역이 남는 길"(plan)이 있고 샹텐이 줄어들 때만. 길은 역패 / 탕야오 / 혼일색
 * - 수비: 리치했거나 세 번 운 상대에게 패마다 위험도를 매긴다 (현물 < 보인 자패 < 스지 < 무스지).
 *   텐파이면 밀고, 멀면 가장 안전한 패를 버린다
 * - 깡: 손이 나빠지지 않는 안깡만
 */
import { discardOptions, shanten, ukeire } from '../core/shanten.ts';
import { countsFromTiles, doraFromIndicator, isDragon, isHonor, isRed, isTerminal, isTerminalOrHonor, kindOf, type Kind, type TileId } from '../core/tiles.ts';
import { visibleCounts, type Action, type PlayerView } from '../core/round.ts';
import { kuikaeForbidden } from '../core/calls.ts';
import { isClosed, type Hand, type Meld } from '../core/hand.ts';
import type { Player } from './types.ts';

type DiscardAction = Extract<Action, { type: 'discard' }>;
type CallAction = Extract<Action, { type: 'chi' | 'pon' }>;

/** 이보다 위험하면 1샹텐이어도 접는다 */
const PUSH_LIMIT = 6;
/** 도라가 이만큼 있으면 1샹텐에서 밀고, 싼 손이어도 운다 */
const GOOD_DORA = 2;
/** 이만큼 울었으면 리치하지 않았어도 위협으로 본다 */
const THREAT_MELDS = 3;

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

/** 역까지 생각한 샹텐. 멘젠이면 보통 샹텐 */
function yakuShanten(v: PlayerView, hand: Hand): number {
  const counts = countsFromTiles(hand.concealed);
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
function rankDiscards(v: PlayerView, legal: ReadonlySet<Kind>): Choice[] {
  const counts = countsFromTiles(v.hand.concealed), n = v.hand.melds.length, visible = visibleCounts(v);
  const options: Choice[] = [];
  if (isClosed(v.hand)) options.push(...discardOptions(counts, n, visible).filter((o) => legal.has(o.kind)));
  else {
    const plans = plansFor(v, v.hand);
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
export function dangerOf(v: PlayerView, k: Kind, known: readonly number[]): number {
  let total = 0;
  for (let s = 0; s < 4; s++) {
    if (s === v.seat || !(v.riichi[s] || v.melds[s].length >= THREAT_MELDS)) continue;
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
  constructor(name = 'RuleBot') {
    this.name = name;
  }

  decide(v: PlayerView, legal: Action[]): Action {
    const win = legal.find((a) => a.type === 'tsumo' || a.type === 'ron');
    if (win) return win;
    const threatened = v.riichi.some((r, s) => s !== v.seat && (r || v.melds[s].length >= THREAT_MELDS));
    const discards = legal.filter((a): a is DiscardAction => a.type === 'discard');
    if (discards.length === 0) return this.call(v, legal, threatened) ?? legal.find((a) => a.type === 'pass') ?? legal[0];
    return this.kan(v, legal, threatened) ?? this.discard(v, discards, threatened);
  }

  private discard(v: PlayerView, discards: DiscardAction[], threatened: boolean): DiscardAction {
    const ranked = rankDiscards(v, new Set(discards.map((d) => kindOf(d.tile))));
    const kind = threatened && !v.riichi[v.seat] ? this.defend(v, ranked) : ranked[0].kind;
    // 같은 종류면 리치 → 적도라 아닌 것 → 쯔모기리 순
    return discards.filter((d) => kindOf(d.tile) === kind).sort((a, b) =>
      Number(b.riichi === true) - Number(a.riichi === true) ||
      Number(isRed(a.tile)) - Number(isRed(b.tile)) ||
      Number(b.tile === v.drawnTile) - Number(a.tile === v.drawnTile))[0];
  }

  private defend(v: PlayerView, ranked: Choice[]): Kind {
    const mine = countsFromTiles(v.hand.concealed);
    const known = visibleCounts(v).map((n, k) => n + mine[k]);
    const danger = new Map(ranked.map((o) => [o.kind, dangerOf(v, o.kind, known)]));
    const best = ranked[0];
    if (best.shanten <= 0) return best.kind;
    if (best.shanten === 1 && (danger.get(best.kind)! <= PUSH_LIMIT || doraCount(v, v.hand) >= GOOD_DORA)) return best.kind;
    // 접기: 가장 안전한 것. sort 는 순서를 지키므로 똑같이 안전하면 손에 덜 필요한 것
    return [...ranked].sort((a, b) => danger.get(a.kind)! - danger.get(b.kind)!)[0].kind;
  }

  private call(v: PlayerView, legal: Action[], threatened: boolean): Action | undefined {
    if (v.phase.kind !== 'response') return undefined;
    const { tile, from } = v.phase;
    const before = yakuShanten(v, v.hand);
    if (threatened && before > 1) return undefined;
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
        yakuShanten(v, { ...hand, concealed: without(hand.concealed, [hand.concealed.find((t) => kindOf(t) === k)!]) })));
      if (after >= before) continue;
      // 멘젠을 깨는 값: 역패거나, 도라가 있거나, 이미 텐파이가 되거나
      const yakuhai = a.type === 'pon' && isYakuhai(v, called);
      if (closed && !yakuhai && after > 0 && doraCount(v, hand) < GOOD_DORA) continue;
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
