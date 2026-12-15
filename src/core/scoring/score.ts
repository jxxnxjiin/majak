/**
 * 점수 계산: 역 → 판, 부수 → 기본점 → 지불액.
 *
 *   scoreHand(input) → ScoreResult | null    (화료형이 아니거나 역이 없으면 null)
 *
 * 모든 해석(decompose)을 평가해서 가장 높은 점수를 고른다.
 * 테스트에서 Python `mahjong` 라이브러리와 대량 교차검증한다 (scripts/oracle).
 */
import {
  doraFromIndicator, isDragon, isHonor, isRed, isTerminal, isTerminalOrHonor, isWind, kindOf, countsFromTiles,
  type Kind, type TileId,
} from '../tiles.ts';
import type { Meld } from '../hand.ts';
import type { RuleConfig } from '../rules.ts';
import type { WinFlags } from '../round.ts';
import { decompose, type Block, type Interpretation } from './decompose.ts';

export type YakuId =
  // 1판
  | 'riichi' | 'ippatsu' | 'menzenTsumo' | 'pinfu' | 'tanyao' | 'iipeikou'
  | 'haku' | 'hatsu' | 'chun' | 'seatWind' | 'roundWind'
  | 'haitei' | 'houtei' | 'rinshan' | 'chankan'
  // 2판
  | 'doubleRiichi' | 'chiitoitsu' | 'chanta' | 'ittsu' | 'sanshoku' | 'sanshokuDoukou'
  | 'sanankou' | 'sankantsu' | 'toitoi' | 'shousangen' | 'honroutou'
  // 3판+
  | 'honitsu' | 'junchan' | 'ryanpeikou' | 'chinitsu'
  // 역만
  | 'kokushi' | 'kokushi13' | 'suuankou' | 'suuankouTanki' | 'daisangen' | 'shousuushii' | 'daisuushii'
  | 'tsuuiisou' | 'ryuuiisou' | 'chinroutou' | 'chuuren' | 'junseiChuuren' | 'suukantsu' | 'tenhou' | 'chiihou'
  // 헤아림 역만은 yakuman 필드로만 표시
  ;

export const YAKU_NAMES: Record<YakuId, string> = {
  riichi: '리치', ippatsu: '일발', menzenTsumo: '멘젠쯔모', pinfu: '핑후', tanyao: '탕야오', iipeikou: '이페코',
  haku: '역패 백', hatsu: '역패 발', chun: '역패 중', seatWind: '자풍패', roundWind: '장풍패',
  haitei: '해저로월', houtei: '하저로어', rinshan: '영상개화', chankan: '창깡',
  doubleRiichi: '더블리치', chiitoitsu: '치또이쯔', chanta: '찬타', ittsu: '일기통관', sanshoku: '삼색동순',
  sanshokuDoukou: '삼색동각', sanankou: '삼암각', sankantsu: '삼깡쯔', toitoi: '또이또이', shousangen: '소삼원',
  honroutou: '혼노두', honitsu: '혼일색', junchan: '준찬타', ryanpeikou: '량페코', chinitsu: '청일색',
  kokushi: '국사무쌍', kokushi13: '국사무쌍 13면', suuankou: '사암각', suuankouTanki: '사암각 단기',
  daisangen: '대삼원', shousuushii: '소사희', daisuushii: '대사희', tsuuiisou: '자일색', ryuuiisou: '녹일색',
  chinroutou: '청노두', chuuren: '구련보등', junseiChuuren: '순정구련보등', suukantsu: '사깡쯔',
  tenhou: '천화', chiihou: '지화',
};

export interface YakuEntry {
  id: YakuId;
  /** 일반 역의 판수. 역만이면 0 */
  han: number;
  /** 역만 배수 (1 = 역만, 2 = 더블역만). 일반 역이면 0 */
  yakuman: number;
}

export interface ScoreInput {
  /** 화료패 포함 닫힌 손패 */
  concealed: readonly TileId[];
  melds: readonly Meld[];
  winTile: TileId;
  flags: WinFlags;
  seatWind: Kind;
  roundWind: Kind;
  isDealer: boolean;
  doraIndicators: readonly TileId[];
  /** 리치했을 때만 계산에 들어감 */
  uraIndicators: readonly TileId[];
  rules: RuleConfig;
}

export type LimitName = 'mangan' | 'haneman' | 'baiman' | 'sanbaiman' | 'yakuman' | 'kazoe';

export interface ScoreResult {
  yaku: YakuEntry[];
  /** 역만 배수 합 (헤아림 역만이면 1) */
  yakuman: number;
  /** 역 판수 + 도라 (역만이면 0) */
  han: number;
  fu: number;
  dora: number;
  aka: number;
  ura: number;
  limit: LimitName | null;
  /** 기본점 (부 × 2^(판+2), 만관 이상은 고정값) */
  base: number;
  /** 지불 (본장/공탁 제외): 론이면 ron, 쯔모면 dealer(친이 내는 액)/nonDealer */
  ron: number;
  tsumoDealer: number;
  tsumoNonDealer: number;
  interpretation: Interpretation;
}

const ceil100 = (x: number) => Math.ceil(x / 100) * 100;

// ---------- 손 전체 정보 ----------

interface HandFacts {
  kinds: Kind[]; // 손패 + 부로 전부 (깡은 4장)
  counts: number[];
  closed: boolean; // 멘젠 (안깡 OK)
  hasMelds: boolean;
}

function facts(input: ScoreInput): HandFacts {
  const tiles = [...input.concealed, ...input.melds.flatMap((m) => m.tiles)];
  const kinds = tiles.map(kindOf);
  return {
    kinds,
    counts: countsFromTiles(tiles),
    closed: input.melds.every((m) => m.type === 'ankan'),
    hasMelds: input.melds.length > 0,
  };
}

const suitOf = (k: Kind) => Math.floor(k / 9); // 3 = 자패
const GREEN = new Set([19, 20, 21, 23, 25, 32]); // 2s 3s 4s 6s 8s 發

// ---------- 역 판정 ----------

function yakuman(input: ScoreInput, f: HandFacts, it: Interpretation): YakuEntry[] {
  const out: YakuEntry[] = [];
  const dbl = input.rules.doubleYakuman ? 2 : 1;
  const add = (id: YakuId, mult = 1) => out.push({ id, han: 0, yakuman: mult });

  if (input.flags.tenhou) add('tenhou');
  if (input.flags.chiihou) add('chiihou');

  if (it.form === 'kokushi') {
    it.thirteenWait ? add('kokushi13', dbl) : add('kokushi');
    return out;
  }

  if (f.kinds.every(isHonor)) add('tsuuiisou');
  if (f.kinds.every((k) => isTerminal(k))) add('chinroutou');
  if (f.kinds.every((k) => GREEN.has(k))) add('ryuuiisou');

  // 구련보등: 멘젠(부로 없음), 한 가지 수패, 1112345678999 + 1장
  if (!f.hasMelds && it.form === 'regular') {
    const s = suitOf(f.kinds[0]);
    if (s < 3 && f.kinds.every((k) => suitOf(k) === s)) {
      const c = f.counts.slice(s * 9, s * 9 + 9);
      const base = [3, 1, 1, 1, 1, 1, 1, 1, 3];
      if (c.every((n, i) => n >= base[i])) {
        // 화료 전 손이 정확히 1112345678999 면 9면 대기 = 순정
        const before = [...c];
        before[kindOf(input.winTile) - s * 9]--;
        before.every((n, i) => n === base[i]) ? add('junseiChuuren', dbl) : add('chuuren');
      }
    }
  }

  if (it.form !== 'regular') return out;
  const triplets = it.blocks.filter((b) => b.type !== 'shuntsu');
  const dragons = triplets.filter((b) => isDragon(b.kind)).length;
  const winds = triplets.filter((b) => isWind(b.kind)).length;
  if (dragons === 3) add('daisangen');
  if (winds === 4) add('daisuushii', dbl);
  else if (winds === 3 && isWind(it.pair)) add('shousuushii');

  const concealedTriplets = triplets.filter((b) => !b.open).length;
  if (concealedTriplets === 4) it.wait === 'tanki' ? add('suuankouTanki', dbl) : add('suuankou');
  if (it.blocks.filter((b) => b.type === 'kantsu').length === 4) add('suukantsu');
  return out;
}

function normalYaku(input: ScoreInput, f: HandFacts, it: Interpretation): YakuEntry[] {
  const out: YakuEntry[] = [];
  const add = (id: YakuId, closedHan: number, openHan = closedHan) => {
    const han = f.closed ? closedHan : openHan;
    if (han > 0) out.push({ id, han, yakuman: 0 });
  };
  const fl = input.flags;

  // 상황역
  if (fl.doubleRiichi) add('doubleRiichi', 2, 0);
  else if (fl.riichi) add('riichi', 1, 0);
  if (fl.ippatsu) add('ippatsu', 1, 0);
  if (fl.tsumo && f.closed) add('menzenTsumo', 1, 0);
  if (fl.haitei) add('haitei', 1);
  if (fl.houtei) add('houtei', 1);
  if (fl.rinshan) add('rinshan', 1);
  if (fl.chankan) add('chankan', 1);

  // 손 모양 무관
  if (f.kinds.every((k) => !isTerminalOrHonor(k)) && (f.closed || input.rules.kuitan)) add('tanyao', 1);
  const suits = new Set(f.kinds.map(suitOf));
  const numberSuits = [...suits].filter((s) => s < 3);
  if (numberSuits.length === 1 && suits.has(3)) add('honitsu', 3, 2);
  if (numberSuits.length === 1 && !suits.has(3)) add('chinitsu', 6, 5);
  if (f.kinds.every(isTerminalOrHonor)) add('honroutou', 2);

  if (it.form === 'chiitoitsu') {
    add('chiitoitsu', 2, 0);
    return out;
  }
  if (it.form !== 'regular') return out;

  const { blocks, pair, wait } = it;
  const shuntsu = blocks.filter((b) => b.type === 'shuntsu');
  const triplets = blocks.filter((b) => b.type !== 'shuntsu');

  // 역패
  for (const b of triplets) {
    if (b.kind === 31) add('haku', 1);
    if (b.kind === 32) add('hatsu', 1);
    if (b.kind === 33) add('chun', 1);
    if (b.kind === input.seatWind) add('seatWind', 1);
    if (b.kind === input.roundWind) add('roundWind', 1);
  }

  // 핑후: 멘젠, 슌쯔 4개, 역패 아닌 머리, 양면 대기
  const yakuhaiPair = isDragon(pair) || pair === input.seatWind || pair === input.roundWind;
  if (f.closed && shuntsu.length === 4 && !yakuhaiPair && wait === 'ryanmen') add('pinfu', 1, 0);

  // 이페코 / 량페코 (멘젠)
  if (f.closed) {
    const keys = shuntsu.map((b) => b.kind).sort((a, b) => a - b);
    let pairs = 0;
    for (let i = 0; i + 1 < keys.length; i++) {
      if (keys[i] === keys[i + 1]) {
        pairs++;
        i++;
      }
    }
    if (pairs === 2) add('ryanpeikou', 3, 0);
    else if (pairs === 1) add('iipeikou', 1, 0);
  }

  // 찬타 / 준찬타: 모든 몸통과 머리에 노두패/자패, 슌쯔 1개 이상
  const hasTermOrHonor = (b: Block) =>
    b.type === 'shuntsu' ? b.kind % 9 === 0 || b.kind % 9 === 6 : isTerminalOrHonor(b.kind);
  if (shuntsu.length > 0 && blocks.every(hasTermOrHonor) && isTerminalOrHonor(pair)) {
    const anyHonor = isHonor(pair) || blocks.some((b) => isHonor(b.kind));
    anyHonor ? add('chanta', 2, 1) : add('junchan', 3, 2);
  }

  // 일기통관
  for (let s = 0; s < 3; s++) {
    if ([0, 3, 6].every((n) => shuntsu.some((b) => b.kind === s * 9 + n))) add('ittsu', 2, 1);
  }
  // 삼색동순 / 삼색동각
  for (let n = 0; n < 9; n++) {
    if ([0, 1, 2].every((s) => shuntsu.some((b) => b.kind === s * 9 + n))) {
      add('sanshoku', 2, 1);
      break;
    }
  }
  for (let n = 0; n < 9; n++) {
    if ([0, 1, 2].every((s) => triplets.some((b) => b.kind === s * 9 + n))) add('sanshokuDoukou', 2);
  }

  if (triplets.length === 4) add('toitoi', 2);
  if (triplets.filter((b) => !b.open).length === 3) add('sanankou', 2);
  if (triplets.filter((b) => b.type === 'kantsu').length === 3) add('sankantsu', 2);
  if (triplets.filter((b) => isDragon(b.kind)).length === 2 && isDragon(pair)) add('shousangen', 2);

  // 하위 역 정리
  const has = (id: YakuId) => out.some((y) => y.id === id);
  return out.filter(
    (y) =>
      !(y.id === 'honitsu' && has('chinitsu')) &&
      !(y.id === 'chanta' && has('honroutou')), // 혼노두면 찬타는 안 붙음 (또이또이/치또이 형태라 원래 슌쯔가 없음)
  );
}

// ---------- 부수 ----------

function computeFu(input: ScoreInput, f: HandFacts, it: Interpretation, yaku: YakuEntry[]): number {
  if (it.form === 'chiitoitsu') return 25;
  if (it.form !== 'regular') return 30; // 국사 (역만이라 무관)
  const pinfu = yaku.some((y) => y.id === 'pinfu');
  const tsumo = input.flags.tsumo;
  if (pinfu) return tsumo ? 20 : 30;

  let fu = 20;
  if (f.closed && !tsumo) fu += 10; // 멘젠 론
  if (tsumo) fu += 2;
  for (const b of it.blocks) {
    if (b.type === 'shuntsu') continue;
    let v = 2;
    if (!b.open) v *= 2;
    if (isTerminalOrHonor(b.kind)) v *= 2;
    if (b.type === 'kantsu') v *= 4;
    fu += v;
  }
  if (isDragon(it.pair)) fu += 2;
  if (it.pair === input.seatWind) fu += 2;
  if (it.pair === input.roundWind) fu += 2;
  if (it.wait === 'kanchan' || it.wait === 'penchan' || it.wait === 'tanki') fu += 2;
  if (!f.closed && fu === 20) fu = 30; // 울은 핑후형 론
  return Math.ceil(fu / 10) * 10;
}

// ---------- 도라 ----------

function countDora(input: ScoreInput, f: HandFacts) {
  const tiles = [...input.concealed, ...input.melds.flatMap((m) => m.tiles)];
  const count = (indicators: readonly TileId[]) =>
    indicators.reduce((acc, ind) => acc + f.counts[doraFromIndicator(kindOf(ind))], 0);
  const riichi = input.flags.riichi || input.flags.doubleRiichi;
  return {
    dora: count(input.doraIndicators),
    aka: input.rules.akaDora ? tiles.filter(isRed).length : 0,
    ura: riichi ? count(input.uraIndicators) : 0,
  };
}

// ---------- 점수 ----------

function basePoints(han: number, fu: number, yakumanMult: number, rules: RuleConfig): { base: number; limit: LimitName | null } {
  if (yakumanMult > 0) return { base: 8000 * yakumanMult, limit: 'yakuman' };
  if (han >= 13 && rules.kazoeYakuman) return { base: 8000, limit: 'kazoe' };
  if (han >= 11) return { base: 6000, limit: 'sanbaiman' };
  if (han >= 8) return { base: 4000, limit: 'baiman' };
  if (han >= 6) return { base: 3000, limit: 'haneman' };
  if (han >= 5) return { base: 2000, limit: 'mangan' };
  const raw = fu * 2 ** (han + 2);
  if (raw >= 2000 || (rules.kiriage && raw >= 1920)) return { base: 2000, limit: 'mangan' };
  return { base: raw, limit: null };
}

export function scoreHand(input: ScoreInput): ScoreResult | null {
  const interps = decompose(input.concealed, input.melds, input.winTile, input.flags.tsumo);
  if (interps.length === 0) return null;
  const f = facts(input);
  const d = countDora(input, f);

  let best: ScoreResult | null = null;
  for (const it of interps) {
    const ym = yakuman(input, f, it);
    let yaku: YakuEntry[];
    let han = 0;
    let fu = 0;
    let mult = 0;
    if (ym.length > 0) {
      yaku = ym;
      mult = ym.reduce((a, y) => a + y.yakuman, 0);
    } else {
      yaku = normalYaku(input, f, it);
      if (yaku.length === 0) continue; // 역 없음 (도라만으로는 화료 불가)
      han = yaku.reduce((a, y) => a + y.han, 0) + d.dora + d.aka + d.ura;
      fu = computeFu(input, f, it, yaku);
    }
    const { base, limit } = basePoints(han, fu, mult, input.rules);
    const result: ScoreResult = {
      yaku,
      yakuman: mult,
      han: mult > 0 ? 0 : han,
      fu,
      dora: mult > 0 ? 0 : d.dora,
      aka: mult > 0 ? 0 : d.aka,
      ura: mult > 0 ? 0 : d.ura,
      limit,
      base,
      ron: ceil100(base * (input.isDealer ? 6 : 4)),
      tsumoDealer: input.isDealer ? 0 : ceil100(base * 2),
      tsumoNonDealer: ceil100(base * (input.isDealer ? 2 : 1)),
      interpretation: it,
    };
    // 점수 → 진짜 역만 우선 (헤아림보다) → 판 → 부
    const better =
      !best ||
      result.base - best.base ||
      result.yakuman - best.yakuman ||
      result.han - best.han ||
      result.fu - best.fu;
    if (better === true || (typeof better === 'number' && better > 0)) best = result;
  }
  return best;
}

/** 대삼원/대사희 책임지불 대상 (마지막 몸통을 울게 해 준 사람). 없으면 null */
export function paoSeat(melds: readonly Meld[], result: ScoreResult): number | null {
  const ids = new Set(result.yaku.map((y) => y.id));
  const check = (pred: (k: Kind) => boolean, need: number) => {
    const sets = melds.filter((m) => m.type !== 'chi' && pred(kindOf(m.tiles[0])));
    if (sets.length < need) return null; // 마지막 몸통이 손 안에서 완성됨
    const last = sets[need - 1];
    return last.from ?? null;
  };
  if (ids.has('daisangen')) {
    const p = check(isDragon, 3);
    if (p !== null) return p;
  }
  if (ids.has('daisuushii')) return check(isWind, 4);
  return null;
}

