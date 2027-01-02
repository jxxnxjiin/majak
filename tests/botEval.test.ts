import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_RULES } from '../src/core/rules.ts';
import { kindOf, parseTiles } from '../src/core/tiles.ts';
import type { Action, Discard, PlayerView } from '../src/core/round.ts';
import type { Meld, Seat } from '../src/core/hand.ts';
import { danger, tenpaiInfo, threats, yakuPath } from '../src/players/botEval.ts';
import { BOT_PROFILES, RuleBot, SIMPLE_PROFILE } from '../src/players/ruleBot.ts';
import { kindOfStr } from './helpers.ts';

const tiles = (s: string) => parseTiles(s);
const river = (s: string): Discard[] => tiles(s).map((tile) => ({ tile, tsumogiri: false }));

interface ViewOpts {
  seat?: Seat;
  hand: string;
  melds?: Meld[];
  discards?: Partial<Record<Seat, string>>;
  otherMelds?: Partial<Record<Seat, Meld[]>>;
  riichi?: Seat[];
  dora?: string;
  tilesLeft?: number;
  phase?: PlayerView['phase'];
}

/** 테스트용 시점: 동장 동1국, 친 = 0 */
function view(o: ViewOpts): PlayerView {
  const seat = o.seat ?? 0;
  const melds: Meld[][] = [0, 1, 2, 3].map((s) => (s === seat ? (o.melds ?? []) : (o.otherMelds?.[s as Seat] ?? [])));
  return {
    seat,
    dealer: 0,
    roundWind: 27,
    seatWind: 27 + seat,
    roundNumber: 1,
    honba: 0,
    riichiSticks: 0,
    scores: [25000, 25000, 25000, 25000],
    hand: { concealed: tiles(o.hand), melds: o.melds ?? [] },
    drawnTile: null,
    furiten: false,
    discards: [0, 1, 2, 3].map((s) => river(o.discards?.[s as Seat] ?? '')),
    melds,
    handSizes: [13, 13, 13, 13],
    riichi: [0, 1, 2, 3].map((s) => (o.riichi ?? []).includes(s as Seat)),
    doubleRiichi: false,
    doraIndicators: tiles(o.dora ?? '1s'),
    tilesLeft: o.tilesLeft ?? 60,
    rules: DEFAULT_RULES,
    phase: o.phase ?? { kind: 'turn', seat, afterCall: false },
  };
}

const pon = (s: string, from: Seat = 1): Meld => {
  const t = tiles(s);
  return { type: 'pon', tiles: t, called: t[0], from };
};
const chi = (s: string): Meld => {
  const t = tiles(s);
  return { type: 'chi', tiles: t, called: t[0], from: 3 };
};

test('위험도: 현물 0, 스지는 낮고, 무스지 가운데 패가 가장 높다', () => {
  const v = view({ hand: '1234567m123p11z', riichi: [2], discards: { 2: '1m7m9p' } });
  const d = (s: string) => danger(v, 2, kindOfStr(s));
  assert.equal(d('1m'), 0, '현물');
  assert.equal(d('4m'), 2, '1·7 스지 양쪽');
  assert.equal(d('5p'), 9, '무스지 5');
  assert.equal(d('6p'), 6, '9p 스지로 한쪽만 막힘');
  assert.equal(d('3m'), 7, '양면이 한쪽뿐인 3, 무스지');
  assert.ok(d('2p') < d('5p'));
});

test('위험도: 카베 (가운데 패 4장이 보이면 그쪽 양면은 없다), 자패는 남은 장수', () => {
  // 8s 4장: 손에 2장 + 강에 2장
  const v2 = view({ hand: '88s123m456p789p11z', riichi: [2], discards: { 1: '88s' } });
  assert.equal(danger(v2, 2, kindOfStr('9s')), 1, '8s 카베 → 9s 는 단기/샹퐁만');
  const h = view({ hand: '123m456p789s111z', riichi: [2], discards: { 3: '2z' } });
  assert.equal(danger(h, 2, kindOfStr('1z')), 1, '1z 를 3장 쥐었으면 남은 1장 (단기만)');
  assert.equal(danger(h, 2, kindOfStr('2z')), 4, '1장 보인 남풍 (역패 아님: 2번 자리의 자풍은 서)');
  assert.equal(danger(h, 2, kindOfStr('5z')), 5, '안 보인 삼원패');
});

test('위협: 리치는 1, 역패+도라 2부로 손은 만관 위협, 그냥 2부로는 낮게', () => {
  const v = view({
    hand: '123m456p789s1122z',
    riichi: [1],
    dora: '4s', // 도라 5s
    otherMelds: { 2: [pon('777z', 1), pon('555s', 1)], 3: [chi('234m'), chi('567p')] },
  });
  const ts = threats(v);
  assert.deepEqual(ts.find((t) => t.seat === 1), { seat: 1, weight: 1, riichi: true });
  assert.ok(ts.find((t) => t.seat === 2)!.weight >= 0.8);
  assert.ok(!ts.some((t) => t.seat === 3), '역도 도라도 안 보이는 2부로는 위협 아님');
});

test('역 경로: 역패 몸통 / 쿠이탄 / 혼일색, 아무것도 없으면 null', () => {
  const v = view({ hand: '123m' });
  assert.equal(yakuPath(v, tiles('23456m4567p88s'), [pon('777z')]), 'yakuhai');
  assert.equal(yakuPath(v, tiles('23456m4567p88s'), [chi('234p')]), 'tanyao');
  assert.equal(yakuPath(v, tiles('1235678m19p55z'), [chi('123m')]), 'honitsu');
  assert.equal(yakuPath(v, tiles('1235m45p1399s24z'), [chi('789m')]), null);
  const noKuitan = { ...v, rules: { ...DEFAULT_RULES, kuitan: false } };
  assert.equal(yakuPath(noKuitan, tiles('23456m4567p88s'), [chi('234p')]), null);
});

test('텐파이 정보: 대기별 남은 장수와 다마 점수', () => {
  // 234m234p234s66s78s: 6s·9s 대기, 도라 6s (표시패 5s)
  const v = view({ seat: 1, hand: '234m234p234s66s78s1z', dora: '5s' });
  const info = tenpaiInfo(v, tiles('234m234p234s66s78s'), [], false)!;
  assert.deepEqual(info.waits.map((w) => [w.kind, w.remaining]), [[kindOfStr('6s'), 2], [kindOfStr('9s'), 4]]);
  assert.ok(info.hasYaku);
  assert.equal(info.waits[0].ron, 12000, '6s: 탕야오 핑후 삼색 도라3 = 하네만');
  assert.equal(info.waits[1].ron, 8000, '9s: 탕야오가 깨져서 만관');
});

const allDiscards = (v: PlayerView, riichiKinds: string[] = []): Action[] => [
  ...v.hand.concealed.map((tile): Action => ({ type: 'discard', tile })),
  ...v.hand.concealed.filter((t) => riichiKinds.map(kindOfStr).includes(kindOf(t))).map((tile): Action => ({ type: 'discard', tile, riichi: true })),
];

test('리치/다마: 다마로도 만관 + 늦은 순목이면 다마, 판단을 끄면 리치', () => {
  const v = view({ seat: 1, hand: '234m234p234s66s78s1z', dora: '5s', tilesLeft: 10 });
  const legal = allDiscards(v, ['1z']);
  const hard = new RuleBot('h', 'hard');
  const a = hard.decide(v, legal) as Extract<Action, { type: 'discard' }>;
  assert.equal(kindOf(a.tile), kindOfStr('1z'));
  assert.notEqual(a.riichi, true);
  assert.match(hard.lastReason ?? '', /다마로도/);

  const simple = new RuleBot('s', SIMPLE_PROFILE);
  const b = simple.decide(v, legal) as Extract<Action, { type: 'discard' }>;
  assert.equal(b.riichi, true);
});

test('울기: 역패 대자는 퐁, 역이 안 남는 치는 패스', () => {
  const [t7a, t7b, t7c] = tiles('777z');
  const ponView = view({ hand: '123m456p1399s4z', phase: { kind: 'response', reason: 'discard', from: 2, tile: t7c } });
  ponView.hand.concealed.push(t7a, t7b);
  const ponAct: Action = { type: 'pon', tiles: [t7a, t7b] };
  const bot = new RuleBot('h', 'hard');
  assert.deepEqual(bot.decide(ponView, [ponAct, { type: 'pass' }]), ponAct);
  assert.match(bot.lastReason ?? '', /역패 노리고 퐁/);

  const [m7, m8, m9] = tiles('789m');
  const chiView = view({ hand: '12m456p1399s24z', phase: { kind: 'response', reason: 'discard', from: 3, tile: m8 } });
  chiView.hand.concealed.push(m7, m9);
  assert.deepEqual(bot.decide(chiView, [{ type: 'chi', tiles: [m7, m9] }, { type: 'pass' }]), { type: 'pass' });

  // 울기를 끈 프로필은 역패도 안 운다
  const off = new RuleBot('o', { ...BOT_PROFILES.hard, callAggression: 0 });
  assert.deepEqual(off.decide(ponView, [ponAct, { type: 'pass' }]), { type: 'pass' });
});

test('접기: 리치에 먼 손이면 현물, 현물이 없으면 스지', () => {
  const bot = new RuleBot('h', 'hard');
  const v = view({ hand: '1479m258p369s1357z', riichi: [2], discards: { 2: '5p' } });
  const a = bot.decide(v, allDiscards(v)) as Extract<Action, { type: 'discard' }>;
  assert.equal(kindOf(a.tile), kindOfStr('5p'));

  // 현물 없음: 리치한 사람이 1m 7m 을 버렸으면 4m 은 양쪽 스지
  const w = view({ hand: '2469m258p369s1357z', riichi: [2], discards: { 2: '1m7m' } });
  const b = bot.decide(w, allDiscards(w)) as Extract<Action, { type: 'discard' }>;
  assert.equal(kindOf(b.tile), kindOfStr('4m'), '1m·7m 양쪽 스지');
  assert.match(bot.lastReason ?? '', /위험도/);
});
