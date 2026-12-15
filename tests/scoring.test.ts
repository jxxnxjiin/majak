import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { parseTiles } from '../src/core/tiles.ts';
import { scoreHand, type ScoreInput, type ScoreResult } from '../src/core/scoring/score.ts';
import { DEFAULT_RULES } from '../src/core/rules.ts';
import { settle, startRound, type RoundState, type WinFlags, type WinInfo } from '../src/core/round.ts';
import type { Meld, Seat } from '../src/core/hand.ts';

const NO_FLAGS: WinFlags = {
  tsumo: false, riichi: false, doubleRiichi: false, ippatsu: false, rinshan: false, chankan: false,
  haitei: false, houtei: false, tenhou: false, chiihou: false,
};

/** hand: 화료패 제외 손, win: 화료패 */
function score(hand: string, win: string, opts: Omit<Partial<ScoreInput>, 'flags'> & { flags?: Partial<WinFlags> } = {}) {
  const used = new Set<number>();
  const concealed = parseTiles(hand, used);
  const [winTile] = parseTiles(win, used);
  return scoreHand({
    concealed: [...concealed, winTile],
    melds: [],
    winTile,
    seatWind: 28,
    roundWind: 27,
    isDealer: false,
    doraIndicators: [],
    uraIndicators: [],
    rules: DEFAULT_RULES,
    ...opts,
    flags: { ...NO_FLAGS, ...opts.flags },
  });
}

const ids = (r: ScoreResult | null) => r?.yaku.map((y) => y.id).sort();

test('역 없음 → null (도라만으로는 화료 불가)', () => {
  assert.equal(score('123m456p789s1199m', '1m'), null); // 1m 샤보 론: 역 없음
});

test('리치 핑후 쯔모 = 3판 20부 (700/1300)', () => {
  const r = score('234789m1234566p', '6p', { flags: { tsumo: true, riichi: true } })!;
  assert.deepEqual(ids(r), ['menzenTsumo', 'pinfu', 'riichi']);
  assert.deepEqual([r.han, r.fu, r.tsumoDealer, r.tsumoNonDealer], [3, 20, 1300, 700]);
});

test('같은 손이라도 해석이 여럿이면 가장 높은 쪽 (삼암각 vs 이페코)', () => {
  // 111222333m: 커쯔 3개(삼암각 2판) 또는 123m×3(이페코 1판) → 쯔모라면 삼암각 쪽이 높음
  const r = score('111222333m55p78s', '9s', { flags: { tsumo: true } })!;
  assert.ok(ids(r)!.includes('sanankou'));
  assert.ok(!ids(r)!.includes('iipeikou'));
});

test('치또이쯔 2판 25부 론 = 1600, 친 2400', () => {
  assert.equal(score('1133m5577p99s114z', '4z')!.ron, 1600);
  assert.equal(score('1133m5577p99s114z', '4z', { isDealer: true, seatWind: 27 })!.ron, 2400);
});

test('만관/하네만 경계', () => {
  // 혼일색(3) + 역패 백(1) = 4판, 40부 → 만관 (8000)
  const r = score('123456m555z11m22z', '2z')!;
  assert.equal(r.limit, 'mangan');
  assert.equal(r.ron, 8000);
  // 청일색(6) = 하네만
  assert.equal(score('1112345678999m', '5m')!.limit, 'yakuman', '구련보등');
  // 청일색(6) + 일기통관(2) + 이페코(1) = 9판 배만
  assert.equal(score('1123456778899m', '1m')!.limit, 'baiman');
});

test('역만: 국사 13면은 더블, 사암각 단기도 더블', () => {
  const k = score('19m19p19s1234567z', '1m')!;
  assert.deepEqual([ids(k), k.yakuman, k.ron], [['kokushi13'], 2, 64000]);
  const sa = score('111m222p333s444z5z', '5z', { flags: { tsumo: true } })!;
  assert.deepEqual(ids(sa), ['suuankouTanki']);
  // 샤보 론으로 완성된 커쯔는 명각 → 사암각 아님 (삼암각+또이또이)
  const sh = score('111m222p333s33z44z', '4z')!;
  assert.deepEqual(ids(sh), ['sanankou', 'toitoi']);
});

test('부로: 쿠이탄, 울은 핑후형 론은 30부', () => {
  const used = new Set<number>();
  const chi: Meld = { type: 'chi', tiles: parseTiles('234m', used), called: 0, from: 3 };
  const concealed = parseTiles('567p234s66s78m', used);
  const [win] = parseTiles('6m', used);
  const base = {
    melds: [chi], winTile: win, seatWind: 28, roundWind: 27, isDealer: false,
    doraIndicators: [], uraIndicators: [], rules: DEFAULT_RULES, flags: NO_FLAGS,
  };
  const r = scoreHand({ ...base, concealed: [...concealed, win] })!;
  assert.deepEqual(ids(r), ['tanyao']);
  assert.equal(r.fu, 30);
  assert.equal(scoreHand({ ...base, concealed: [...concealed, win], rules: { ...DEFAULT_RULES, kuitan: false } }), null);
});

// ---------- 정산 ----------

function stateWith(opts: { honba?: number; sticks?: number; riichi?: Seat[]; dealer?: Seat } = {}): RoundState {
  const { state } = startRound({ seed: 1, honba: opts.honba ?? 0, riichiSticks: opts.sticks ?? 0, dealer: opts.dealer ?? 0 });
  return {
    ...state,
    seats: state.seats.map((st, i) =>
      opts.riichi?.includes(i as Seat) ? { ...st, riichi: { established: true, double: false, ippatsu: false, discardIndex: 0 } } : st,
    ),
  };
}

const fakeScore = (ron: number, tsumoDealer: number, tsumoNonDealer: number) => ({ ron, tsumoDealer, tsumoNonDealer }) as ScoreResult;
const win = (winner: Seat, from: Seat | null, sc: ScoreResult, pao: Seat | null = null): WinInfo =>
  ({ winner, from, tile: 0, flags: NO_FLAGS, score: sc, pao });

test('정산: 론 + 본장 + 공탁 + 리치봉', () => {
  const s = stateWith({ honba: 2, sticks: 1, riichi: [1] });
  const { deltas, riichiSticks } = settle(s, { type: 'win', wins: [win(1, 3, fakeScore(3900, 0, 0))] });
  // 좌석1: -1000(리치) + 3900 + 600(2본장) + 2000(공탁 2개)
  assert.deepEqual(deltas, [0, 5500, 0, -4500]);
  assert.equal(riichiSticks, 0);
  assert.equal(deltas.reduce((a, b) => a + b, 0), 1000, '이전 국 공탁 1000 이 들어옴');
});

test('정산: 자 쯔모 + 본장 (친 2배)', () => {
  const s = stateWith({ honba: 1 });
  const { deltas } = settle(s, { type: 'win', wins: [win(2, null, fakeScore(0, 2000, 1000))] });
  assert.deepEqual(deltas, [-2100, -1100, 4300, -1100]);
});

test('정산: 더블론은 본장/공탁을 방총자 다음 순서의 첫 화료자만', () => {
  const s = stateWith({ honba: 1, sticks: 1 });
  const { deltas } = settle(s, { type: 'win', wins: [win(2, 1, fakeScore(1000, 0, 0)), win(3, 1, fakeScore(2000, 0, 0))] });
  assert.deepEqual(deltas, [0, -3300, 2300, 2000]);
});

test('정산: 책임지불 (쯔모는 책임자 전액, 론은 반반)', () => {
  const s = stateWith();
  const y = fakeScore(32000, 16000, 8000);
  assert.deepEqual(settle(s, { type: 'win', wins: [win(1, null, y, 3)] }).deltas, [0, 32000, 0, -32000]);
  assert.deepEqual(settle(s, { type: 'win', wins: [win(1, 2, y, 3)] }).deltas, [0, 32000, -16000, -16000]);
});

test('정산: 텐파이료 3000, 유국만관, 공탁은 이월', () => {
  const s = stateWith({ sticks: 2, riichi: [0] });
  const ex = (tenpai: Seat[], nagashi: Seat[] = []) =>
    settle(s, { type: 'ryuukyoku', reason: 'exhaustive', tenpai, nagashi });
  assert.deepEqual(ex([0]).deltas, [-1000 + 3000, -1000, -1000, -1000]);
  assert.deepEqual(ex([0, 2]).deltas, [-1000 + 1500, -1500, 1500, -1500]);
  assert.deepEqual(ex([0, 1, 2, 3]).deltas, [-1000, 0, 0, 0]);
  assert.equal(ex([0]).riichiSticks, 3);
  assert.deepEqual(ex([0], [2]).deltas, [-1000 - 4000, -2000, 8000, -2000], '유국만관이면 텐파이료 없음');
});

// ---------- Python mahjong 라이브러리와 교차검증 ----------

const py = '.venv/bin/python';
test('교차검증: Python mahjong 과 랜덤 화료 3000개 판/부/점수 일치', { skip: !existsSync(py) && '.venv 없음 (README 참고)' }, () => {
  const out = execSync(`node scripts/oracle/gen.ts 3000 test-oracle | ${py} scripts/oracle/check.py`, { encoding: 'utf8' });
  assert.match(out, / 0 mismatches/);
});

test('책임지불 대상: 대삼원의 세 번째 삼원패를 울게 해 준 사람', async () => {
  const { paoSeat } = await import('../src/core/scoring/score.ts');
  const used = new Set<number>();
  const pon = (s: string, from: Seat): Meld => ({ type: 'pon', tiles: parseTiles(s, used), from });
  const melds = [pon('555z', 1), pon('666z', 2), pon('777z', 3)];
  const concealed = parseTiles('234m5p', used);
  const [winTile] = parseTiles('5p', used);
  const r = scoreHand({
    concealed: [...concealed, winTile], melds, winTile, seatWind: 28, roundWind: 27, isDealer: false,
    doraIndicators: [], uraIndicators: [], rules: DEFAULT_RULES, flags: { ...NO_FLAGS, tsumo: true },
  })!;
  assert.deepEqual(ids(r), ['daisangen']);
  assert.equal(paoSeat(melds, r), 3);
  // 세 번째 삼원패 몸통이 손 안에서 완성되면 책임 없음
  assert.equal(paoSeat(melds.slice(0, 2), r), null);
});
