/**
 * 한 국(局)의 상태 머신.
 *
 *   startRound(config)              → { state, events }   배패 + 친 첫 쯔모
 *   legalActions(state, seat)       → Action[]            지금 이 좌석이 할 수 있는 것
 *   applyAction(state, seat, act)   → { state, events }   순수 함수 (state 를 바꾸지 않음)
 *
 * 흐름:
 *   turn(seat) ── 쯔모화료 / 구종구패 ─────────────────────────→ ended
 *     │ 안깡/가깡 → (창깡 론 가능자 있으면 response) → 영상패 쯔모 → turn
 *     │ 타패(+리치)
 *     ▼
 *   response (론/퐁/깡/치 가능자 전원 응답 대기)
 *     │ 론 → ended          우선순위: 론 > 퐁·명깡 > 치
 *     │ 퐁/치 → turn(울은 사람, 쯔모 없이 타패만)
 *     │ 명깡 → 영상패 쯔모 → turn
 *     │ 전원 패스 (또는 가능자 없음)
 *     ▼
 *   리치 성립, 도중유국 검사(사풍연타/사가리치/사깡유국) → 다음 사람 쯔모 / 황패유국
 *
 * 아직 없는 것: 역 유무 판정 (M4). 지금은 화료 "형태"면 쯔모/론 가능.
 */
import { kindOf, NUM_KINDS, isTerminalOrHonor, isWind, type Kind, type TileId } from './tiles.ts';
import {
  createWall, deal, draw, drawRinshan, doraIndicators, revealDora, tilesLeft, type Wall,
} from './wall.ts';
import { addTile, removeTile, handShanten, isClosed, isTenpai, waits, type Hand, type Meld, type Seat } from './hand.ts';
import { kokushiShanten } from './shanten.ts';
import { chiOptions, ponOptions, countKind, kuikaeForbidden } from './calls.ts';
import { createRng } from './rng.ts';
import { DEFAULT_RULES, type RuleConfig } from './rules.ts';
import { countsFromTiles } from './tiles.ts';
import { uraDoraIndicators } from './wall.ts';
import { scoreHand, paoSeat, type ScoreResult } from './scoring/score.ts';

// ---------- 타입 ----------

export type Action =
  | { type: 'discard'; tile: TileId; riichi?: boolean }
  | { type: 'tsumo' }
  | { type: 'ron' }
  | { type: 'pass' }
  | { type: 'chi'; tiles: [TileId, TileId] }
  | { type: 'pon'; tiles: [TileId, TileId] }
  | { type: 'minkan' }
  | { type: 'ankan'; kind: Kind }
  | { type: 'kakan'; tile: TileId }
  | { type: 'kyuushu' }
  /** 필살기 바꿔치기: 내 tile 을 target 의 무작위 손패 한 장과 바꾼다. 타패 전에, 한 국에 한 번 */
  | { type: 'swap'; target: Seat; tile: TileId };

export interface Discard {
  tile: TileId;
  /** 쯔모한 패를 그대로 버렸나 */
  tsumogiri: boolean;
  /** 누가 울어갔나 — 울린 패는 강에서 빠지고 부로에 들어간다 */
  calledBy?: Seat;
  /** 리치 선언패 */
  riichi?: boolean;
}

export interface RiichiState {
  /** 선언패가 통과돼서 성립했나 (선언패로 론 당하면 불성립) */
  established: boolean;
  double: boolean;
  ippatsu: boolean;
  /** 선언패의 강 인덱스 */
  discardIndex: number;
}

export interface SeatState {
  riichi: RiichiState | null;
  /** 동순 후리텐: 화료패를 보내고 아직 내 타패를 안 함 */
  tempFuriten: boolean;
  /** 리치 후 화료패를 보냄 → 이번 국 끝까지 후리텐 */
  riichiFuriten: boolean;
}

/** 점수 계산(M4)에 넘길 상황역/상황 정보 */
export interface WinFlags {
  tsumo: boolean;
  riichi: boolean;
  doubleRiichi: boolean;
  ippatsu: boolean;
  rinshan: boolean;
  chankan: boolean;
  haitei: boolean;
  houtei: boolean;
  tenhou: boolean;
  chiihou: boolean;
}

export interface WinInfo {
  winner: Seat;
  /** 방총자. 쯔모면 null */
  from: Seat | null;
  tile: TileId;
  flags: WinFlags;
  score: ScoreResult;
  /** 책임지불 대상 (대삼원/대사희) */
  pao: Seat | null;
}

export type AbortReason = 'sanchahou' | 'kyuushu' | 'suufon' | 'suucha_riichi' | 'suukaikan';

export type RoundResult =
  | { type: 'win'; wins: WinInfo[] }
  | { type: 'ryuukyoku'; reason: 'exhaustive'; tenpai: Seat[]; /** 유국만관 */ nagashi: Seat[] }
  | { type: 'ryuukyoku'; reason: AbortReason };

/** response 가 무엇에 대한 응답인가 */
export type ResponseReason = 'discard' | 'kakan' | 'ankan';

export type Phase =
  | {
      kind: 'turn';
      seat: Seat;
      /** 치/퐁 직후: 쯔모 없이 타패만 (화료/깡/리치 불가) */
      afterCall: boolean;
      /** 쿠이카에 금지패 */
      forbidden: Kind[];
    }
  | {
      kind: 'response';
      reason: ResponseReason;
      from: Seat;
      tile: TileId;
      /** 좌석별 선택지 (pass 포함). 선택지 없는 좌석은 키 없음 */
      options: Partial<Record<Seat, Action[]>>;
      /** 응답해야 하는 좌석, from 다음 순서로 정렬 */
      waiting: Seat[];
      responses: Array<{ seat: Seat; action: Action }>;
    }
  | { kind: 'ended'; result: RoundResult; settlement: Settlement };

/** 국 종료 정산 */
export interface Settlement {
  /** 좌석별 점수 변화 (리치봉, 본장, 공탁 포함) */
  deltas: [number, number, number, number];
  /** 다음 국으로 넘어가는 공탁 리치봉 수 */
  riichiSticks: number;
}

export interface RoundConfig {
  seed: number | string;
  dealer: Seat;
  /** 장풍: 27 = 동, 28 = 남 */
  roundWind: Kind;
  /** 국 번호 (동1국 = 1) — 표시용 */
  roundNumber: number;
  honba: number;
  /** 이전 국에서 넘어온 공탁 리치봉 */
  riichiSticks: number;
  /** 국 시작 시 점수 (리치 가능 여부 판단: 1000점 이상) */
  scores: [number, number, number, number];
  rules: RuleConfig;
  /** 필살기 바꿔치기를 쓸 수 있는 좌석 (기본: 없음) */
  swapSeats: readonly Seat[];
  /** 지정하면 seed 대신 이 패산을 씀 (시나리오 테스트) */
  wall?: Wall;
}

export interface RoundState {
  readonly config: RoundConfig;
  readonly wall: Wall;
  readonly hands: readonly Hand[];
  readonly discards: readonly (readonly Discard[])[];
  readonly seats: readonly SeatState[];
  /** 현재 차례인 사람이 방금 쯔모한 패 (타패/울기 후 null) */
  readonly drawnTile: TileId | null;
  /** drawnTile 이 영상패인가 (영상개화 판정) */
  readonly afterKan: boolean;
  /** 누군가 울었거나 안깡했나 (천화/지화/더블리치/구종구패/사풍연타 조건) */
  readonly callsMade: boolean;
  /** 명깡/가깡 후 아직 안 뒤집은 깡도라 수 (타패 후 공개) */
  readonly pendingKanDora: number;
  /** 깡한 사람 순서대로 (사깡유국 판정) */
  readonly kanBy: readonly Seat[];
  /** 이번 국에 바꿔치기를 이미 쓴 좌석 */
  readonly swapped: readonly Seat[];
  readonly phase: Phase;
}

export type GameEvent =
  | { type: 'start'; dealer: Seat; roundWind: Kind; roundNumber: number; honba: number; doraIndicator: TileId }
  | { type: 'draw'; seat: Seat; tile: TileId; rinshan: boolean }
  | { type: 'discard'; seat: Seat; tile: TileId; tsumogiri: boolean; riichi: boolean }
  | { type: 'call'; seat: Seat; meld: Meld }
  | { type: 'riichi'; seat: Seat }
  | { type: 'dora'; indicator: TileId }
  | { type: 'end'; result: RoundResult; settlement: Settlement };

export interface Step {
  state: RoundState;
  events: GameEvent[];
}

export class IllegalActionError extends Error {}

// ---------- 유틸 ----------

export const nextSeat = (s: Seat): Seat => ((s + 1) % 4) as Seat;
export const SEATS: readonly Seat[] = [0, 1, 2, 3];
/** from 다음 사람부터 3명 */
const othersAfter = (from: Seat): Seat[] => [1, 2, 3].map((i) => ((from + i) % 4) as Seat);

/** 자풍: 친 = 동(27) */
export const seatWind = (seat: Seat, dealer: Seat): Kind => 27 + ((seat - dealer + 4) % 4);

export const isWinningHand = (h: Hand): boolean => handShanten(h) === -1;

export function actionKey(a: Action): string {
  switch (a.type) {
    case 'discard': return `discard:${a.tile}${a.riichi ? ':riichi' : ''}`;
    case 'chi':
    case 'pon': return `${a.type}:${[...a.tiles].sort((x, y) => x - y).join(',')}`;
    case 'ankan': return `ankan:${a.kind}`;
    case 'kakan': return `kakan:${a.tile}`;
    case 'swap': return `swap:${a.target}:${a.tile}`;
    default: return a.type;
  }
}

export const sameAction = (a: Action, b: Action): boolean => a.type === b.type && actionKey(a) === actionKey(b);

function replaceAt<T>(arr: readonly T[], i: number, v: T): T[] {
  const out = [...arr];
  out[i] = v;
  return out;
}

function updateSeat(s: RoundState, seat: Seat, patch: Partial<SeatState>): RoundState {
  return { ...s, seats: replaceAt(s.seats, seat, { ...s.seats[seat], ...patch }) };
}

const MAX_KANS = 4;
const canKanNow = (s: RoundState): boolean => s.kanBy.length < MAX_KANS && tilesLeft(s.wall) > 0;

/** 후리텐: 동순/리치 후리텐, 또는 내 대기패가 내 강에 있음 (울려간 패 포함) */
export function isFuriten(s: RoundState, seat: Seat): boolean {
  const st = s.seats[seat];
  if (st.tempFuriten || st.riichiFuriten) return true;
  const h = s.hands[seat];
  if ((h.concealed.length + h.melds.length * 3) !== 13) return false; // 내 차례(14장) 중엔 대기 개념 없음
  const w = waits(h);
  return s.discards[seat].some((d) => w.includes(kindOf(d.tile)));
}

// ---------- 시작 ----------

type StartConfig = Partial<RoundConfig> & Pick<RoundConfig, 'seed'>;

export function startRound(partial: StartConfig): Step {
  const config: RoundConfig = {
    dealer: 0,
    roundWind: 27,
    roundNumber: 1,
    honba: 0,
    riichiSticks: 0,
    scores: [25000, 25000, 25000, 25000],
    rules: DEFAULT_RULES,
    swapSeats: [],
    ...partial,
  };
  const [dealt, w1] = deal(config.wall ?? createWall(config.seed));
  const [tile, w2] = draw(w1);
  const hands: Hand[] = dealt.map((concealed) => ({ concealed, melds: [] as Meld[] }));
  hands[config.dealer] = addTile(hands[config.dealer], tile);
  const state: RoundState = {
    config,
    wall: w2,
    hands,
    discards: [[], [], [], []],
    seats: SEATS.map(() => ({ riichi: null, tempFuriten: false, riichiFuriten: false })),
    drawnTile: tile,
    afterKan: false,
    callsMade: false,
    pendingKanDora: 0,
    kanBy: [],
    swapped: [],
    phase: { kind: 'turn', seat: config.dealer, afterCall: false, forbidden: [] },
  };
  return {
    state,
    events: [
      {
        type: 'start',
        dealer: config.dealer,
        roundWind: config.roundWind,
        roundNumber: config.roundNumber,
        honba: config.honba,
        doraIndicator: doraIndicators(w2)[0],
      },
      { type: 'draw', seat: config.dealer, tile, rinshan: false },
    ],
  };
}

// ---------- 필살기 ----------

/** 남은 패가 이보다 많을 때만 필살기를 쓸 수 있다: 대략 12순까지 (70장에서 4명이 12번씩 뽑으면 22장) */
const SKILL_MIN_TILES_LEFT = 22;
export const isSkillTime = (tilesLeft: number): boolean => tilesLeft > SKILL_MIN_TILES_LEFT;

/** 리치한 사람은 손을 바꿀 수 없으니 쓰지도, 당하지도 않는다 */
function swapActions(s: RoundState, seat: Seat): Action[] {
  if (!s.config.swapSeats.includes(seat) || s.swapped.includes(seat) || s.seats[seat].riichi || !isSkillTime(tilesLeft(s.wall))) return [];
  return othersAfter(seat)
    .filter((target) => !s.seats[target].riichi)
    .flatMap((target) => s.hands[seat].concealed.map((tile): Action => ({ type: 'swap', target, tile })));
}

function doSwap(s: RoundState, seat: Seat, target: Seat, give: TileId): Step {
  const theirs = s.hands[target].concealed;
  // 패산과 같은 시드에서 뽑아야 로그만으로 재현된다
  const take = theirs[createRng(`${s.config.seed}:swap:${seat}`).int(theirs.length)];
  const mine = replaceAt(s.hands, seat, addTile(removeTile(s.hands[seat], give), take));
  return {
    state: {
      ...s,
      hands: replaceAt(mine, target, addTile(removeTile(s.hands[target], take), give)),
      drawnTile: null, // 이 차례에는 쯔모 화료, 깡, 구종구패를 못 한다 (turnActions)
      swapped: [...s.swapped, seat],
    },
    events: [],
  };
}

// ---------- 합법 행동 ----------

export function legalActions(s: RoundState, seat: Seat): Action[] {
  const ph = s.phase;
  if (ph.kind === 'turn') return ph.seat === seat ? turnActions(s, seat, ph) : [];
  if (ph.kind === 'response') {
    if (ph.responses.some((r) => r.seat === seat)) return [];
    return ph.options[seat] ?? [];
  }
  return [];
}

function turnActions(s: RoundState, seat: Seat, ph: Extract<Phase, { kind: 'turn' }>): Action[] {
  const hand = s.hands[seat];
  const st = s.seats[seat];
  const out: Action[] = [];

  if (ph.afterCall) {
    for (const tile of hand.concealed) if (!ph.forbidden.includes(kindOf(tile))) out.push({ type: 'discard', tile });
    return out;
  }

  if (s.drawnTile !== null && isWinningHand(hand) && evaluateWin(s, seat, null, s.drawnTile, 'tsumo')) out.push({ type: 'tsumo' });
  // 울기 직후가 아닌데 쯔모패가 없으면 방금 바꿔치기한 것: 타패(리치 포함)만 할 수 있다
  if (s.drawnTile !== null && canKyuushu(s, seat)) out.push({ type: 'kyuushu' });

  if (s.drawnTile !== null && canKanNow(s)) {
    const kinds = new Set(hand.concealed.map(kindOf));
    for (const k of kinds) {
      if (countKind(hand.concealed, k) === 4 && (!st.riichi || riichiAnkanOk(s, seat, k))) {
        out.push({ type: 'ankan', kind: k });
      }
    }
    if (!st.riichi) {
      for (const m of hand.melds) {
        if (m.type !== 'pon') continue;
        const tile = hand.concealed.find((t) => kindOf(t) === kindOf(m.tiles[0]));
        if (tile !== undefined) out.push({ type: 'kakan', tile });
      }
    }
  }

  if (st.riichi) {
    // 리치 후엔 쯔모기리만
    if (s.drawnTile !== null) out.push({ type: 'discard', tile: s.drawnTile });
    return out;
  }
  out.push(...swapActions(s, seat));
  for (const tile of hand.concealed) out.push({ type: 'discard', tile });
  if (canDeclareRiichi(s, seat)) {
    for (const tile of hand.concealed) {
      if (isTenpai(removeTile(hand, tile))) out.push({ type: 'discard', tile, riichi: true });
    }
  }
  return out;
}

function canDeclareRiichi(s: RoundState, seat: Seat): boolean {
  return (
    isClosed(s.hands[seat]) &&
    s.seats[seat].riichi === null &&
    tilesLeft(s.wall) >= 4 &&
    s.config.scores[seat] >= 1000
  );
}

/** 리치 중 안깡: 방금 쯔모한 패로 하는 안깡이고, 대기가 바뀌지 않을 때만 */
function riichiAnkanOk(s: RoundState, seat: Seat, k: Kind): boolean {
  if (s.drawnTile === null || kindOf(s.drawnTile) !== k) return false;
  const hand = s.hands[seat];
  const before = waits(removeTile(hand, s.drawnTile));
  const afterHand: Hand = {
    concealed: hand.concealed.filter((t) => kindOf(t) !== k),
    melds: [...hand.melds, { type: 'ankan', tiles: hand.concealed.filter((t) => kindOf(t) === k) }],
  };
  const after = waits(afterHand);
  return before.length > 0 && before.length === after.length && before.every((w, i) => w === after[i]);
}

/** 첫 쯔모 + 아무도 안 울었음 + 요구패 9종 이상 */
function canKyuushu(s: RoundState, seat: Seat): boolean {
  if (s.callsMade || s.discards[seat].length > 0) return false;
  const kinds = new Set(s.hands[seat].concealed.map(kindOf).filter(isTerminalOrHonor));
  return kinds.size >= 9;
}

/** 지금 결정을 기다리는 좌석들 */
export function actingSeats(s: RoundState): Seat[] {
  const ph = s.phase;
  if (ph.kind === 'turn') return [ph.seat];
  if (ph.kind === 'response') return ph.waiting.filter((seat) => !ph.responses.some((r) => r.seat === seat));
  return [];
}

// ---------- 진행 ----------

export function applyAction(s: RoundState, seat: Seat, action: Action): Step {
  const legal = legalActions(s, seat);
  if (!legal.some((a) => sameAction(a, action))) {
    throw new IllegalActionError(`좌석 ${seat}: 불가능한 행동 ${JSON.stringify(action)} (phase=${s.phase.kind})`);
  }
  // 합법 목록에 있는 쪽을 씀 (riichi: undefined vs false 같은 표기 차이 정규화)
  const act = legal.find((a) => sameAction(a, action))!;
  const ph = s.phase;
  if (ph.kind === 'turn') return applyTurn(s, seat, act);
  if (ph.kind === 'response') return applyResponse(s, ph, seat, act);
  throw new IllegalActionError('이미 끝난 국');
}

function applyTurn(s: RoundState, seat: Seat, action: Action): Step {
  switch (action.type) {
    case 'tsumo':
      return end(s, [], { type: 'win', wins: [evaluateWin(s, seat, null, s.drawnTile!, 'tsumo')!] });
    case 'kyuushu':
      return end(s, [], { type: 'ryuukyoku', reason: 'kyuushu' });
    case 'discard':
      return doDiscard(s, seat, action.tile, action.riichi === true);
    case 'ankan':
      return doAnkan(s, seat, action.kind);
    case 'kakan':
      return doKakan(s, seat, action.tile);
    case 'swap':
      return doSwap(s, seat, action.target, action.tile);
    default:
      throw new IllegalActionError(`turn 에서 ${action.type} 불가`);
  }
}

/** 깡 대기 중인 깡도라 공개 */
function flushKanDora(s: RoundState, events: GameEvent[]): RoundState {
  let wall = s.wall;
  for (let i = 0; i < s.pendingKanDora; i++) {
    wall = revealDora(wall);
    events.push({ type: 'dora', indicator: doraIndicators(wall).at(-1)! });
  }
  return { ...s, wall, pendingKanDora: 0 };
}

function doDiscard(s0: RoundState, seat: Seat, tile: TileId, declareRiichi: boolean): Step {
  const st = s0.seats[seat];
  const discard: Discard = { tile, tsumogiri: tile === s0.drawnTile, ...(declareRiichi ? { riichi: true } : {}) };
  let s: RoundState = {
    ...s0,
    hands: replaceAt(s0.hands, seat, removeTile(s0.hands[seat], tile)),
    discards: replaceAt(s0.discards, seat, [...s0.discards[seat], discard]),
    drawnTile: null,
    afterKan: false,
  };
  // 내 타패로 동순 후리텐 해제, 리치 후 첫 타패가 지나면 일발 소멸
  let riichi = st.riichi;
  if (riichi && riichi.ippatsu) riichi = { ...riichi, ippatsu: false };
  if (declareRiichi) {
    riichi = {
      established: false,
      double: s0.discards[seat].length === 0 && !s0.callsMade,
      ippatsu: true,
      discardIndex: s0.discards[seat].length,
    };
  }
  s = updateSeat(s, seat, { tempFuriten: false, riichi });

  const events: GameEvent[] = [{ type: 'discard', seat, tile, tsumogiri: discard.tsumogiri, riichi: declareRiichi }];
  s = flushKanDora(s, events);

  // 다른 사람들의 선택지
  const lastTile = tilesLeft(s.wall) === 0;
  const options: Partial<Record<Seat, Action[]>> = {};
  for (const other of othersAfter(seat)) {
    const hand = s.hands[other];
    const opts: Action[] = [];
    if (canRon(s, other, seat, tile, 'ron')) opts.push({ type: 'ron' });
    if (!lastTile && !s.seats[other].riichi && !isSuukaikan(s)) {
      for (const tiles of ponOptions(hand.concealed, tile)) opts.push({ type: 'pon', tiles });
      if (countKind(hand.concealed, kindOf(tile)) === 3 && canKanNow(s)) opts.push({ type: 'minkan' });
      if (other === nextSeat(seat)) for (const tiles of chiOptions(hand.concealed, tile)) opts.push({ type: 'chi', tiles });
    }
    if (opts.length) options[other] = [...opts, { type: 'pass' }];
  }
  const waiting = othersAfter(seat).filter((o) => options[o]);
  if (waiting.length > 0) {
    return { state: { ...s, phase: { kind: 'response', reason: 'discard', from: seat, tile, options, waiting, responses: [] } }, events };
  }
  return afterDiscardPassed(s, seat, tile, events);
}

/** 두 명 이상이 합쳐 네 번 깡했다: 다음 타패가 론 당하지 않으면 유국이라, 그 타패는 울 수 없다 */
const isSuukaikan = (s: RoundState): boolean => s.kanBy.length === MAX_KANS && new Set(s.kanBy).size > 1;

/** 화료패를 보낸 사람에게 후리텐 표시 (론 안 했거나 못 한 경우 전부). 안깡은 국사무쌍만 론할 수 있으니 국사만 */
function markMissed(s: RoundState, from: Seat, tile: TileId, reason: ResponseReason = 'discard'): RoundState {
  let out = s;
  for (const other of othersAfter(from)) {
    const hand = addTile(s.hands[other], tile);
    if (!isWinningHand(hand) || (reason === 'ankan' && !isKokushi(hand))) continue;
    out = updateSeat(out, other, s.seats[other].riichi ? { riichiFuriten: true } : { tempFuriten: true });
  }
  return out;
}

/** 리치 선언패가 론 당하지 않고 지나감 → 리치 성립 */
function establishRiichi(s: RoundState, seat: Seat, events: GameEvent[]): RoundState {
  const r = s.seats[seat].riichi;
  if (!r || r.established) return s;
  events.push({ type: 'riichi', seat });
  return updateSeat(s, seat, { riichi: { ...r, established: true } });
}

function clearIppatsu(s: RoundState): RoundState {
  return {
    ...s,
    seats: s.seats.map((st) => (st.riichi?.ippatsu ? { ...st, riichi: { ...st.riichi, ippatsu: false } } : st)),
  };
}

/** 타패가 론/울기 없이 통과됨 */
function afterDiscardPassed(s0: RoundState, discarder: Seat, tile: TileId, events: GameEvent[]): Step {
  let s = markMissed(s0, discarder, tile);
  s = establishRiichi(s, discarder, events);

  // 도중유국
  const allDiscards = s.discards.flat();
  if (
    !s.callsMade &&
    allDiscards.length === 4 &&
    s.discards.every((d) => d.length === 1) &&
    isWind(kindOf(allDiscards[0].tile)) &&
    allDiscards.every((d) => kindOf(d.tile) === kindOf(allDiscards[0].tile))
  ) {
    return end(s, events, { type: 'ryuukyoku', reason: 'suufon' });
  }
  if (s.seats.every((st) => st.riichi?.established)) return end(s, events, { type: 'ryuukyoku', reason: 'suucha_riichi' });
  if (isSuukaikan(s)) return end(s, events, { type: 'ryuukyoku', reason: 'suukaikan' });

  if (tilesLeft(s.wall) === 0) {
    const tenpai = SEATS.filter((seat) => isTenpai(s.hands[seat]));
    const nagashi = s.config.rules.nagashiMangan
      ? SEATS.filter((seat) => s.discards[seat].length > 0 && s.discards[seat].every((d) => d.calledBy === undefined && isTerminalOrHonor(kindOf(d.tile))))
      : [];
    return end(s, events, { type: 'ryuukyoku', reason: 'exhaustive', tenpai, nagashi });
  }
  const next = nextSeat(discarder);
  const [drawn, wall] = draw(s.wall);
  return {
    state: {
      ...s,
      wall,
      hands: replaceAt(s.hands, next, addTile(s.hands[next], drawn)),
      drawnTile: drawn,
      afterKan: false,
      phase: { kind: 'turn', seat: next, afterCall: false, forbidden: [] },
    },
    events: [...events, { type: 'draw', seat: next, tile: drawn, rinshan: false }],
  };
}

function applyResponse(s: RoundState, ph: Extract<Phase, { kind: 'response' }>, seat: Seat, action: Action): Step {
  const responses = [...ph.responses, { seat, action }];
  const state: RoundState = { ...s, phase: { ...ph, responses } };
  if (responses.length < ph.waiting.length) return { state, events: [] };

  // 전원 응답 완료 → 우선순위 판정
  const chosen = (seat: Seat) => responses.find((r) => r.seat === seat)!.action;
  let rons = ph.waiting.filter((w) => chosen(w).type === 'ron');
  const rules = s.config.rules;
  if (rons.length === 3 && rules.tripleRonAbort) return end(state, [], { type: 'ryuukyoku', reason: 'sanchahou' });
  if (rons.length > 1 && !rules.doubleRon) rons = rons.slice(0, 1);
  if (rons.length > 0) {
    const how = ph.reason === 'discard' ? 'ron' : 'chankan';
    return end(state, [], { type: 'win', wins: rons.map((w) => evaluateWin(state, w, ph.from, ph.tile, how)!) });
  }

  const events: GameEvent[] = [];
  if (ph.reason !== 'discard') {
    // 창깡 없음 → 깡 계속: 영상패 쯔모
    const s2 = markMissed(state, ph.from, ph.tile, ph.reason);
    return rinshanDraw(s2, ph.from, events);
  }

  const kan = ph.waiting.find((w) => chosen(w).type === 'minkan');
  const pon = ph.waiting.find((w) => chosen(w).type === 'pon');
  const chi = ph.waiting.find((w) => chosen(w).type === 'chi');
  const caller = kan ?? pon ?? chi;
  if (caller === undefined) return afterDiscardPassed(state, ph.from, ph.tile, events);

  // 울기 실행
  let s2 = markMissed(state, ph.from, ph.tile);
  s2 = establishRiichi(s2, ph.from, events);
  s2 = clearIppatsu({ ...s2, callsMade: true });
  const pile = s2.discards[ph.from];
  s2 = { ...s2, discards: replaceAt(s2.discards, ph.from, [...pile.slice(0, -1), { ...pile.at(-1)!, calledBy: caller }]) };

  const act = chosen(caller);
  const hand = s2.hands[caller];
  const k = kindOf(ph.tile);
  if (act.type === 'minkan') {
    const own = hand.concealed.filter((t) => kindOf(t) === k);
    const meld: Meld = { type: 'minkan', tiles: [...own, ph.tile], called: ph.tile, from: ph.from };
    s2 = flushKanDora(s2, events); // 연속 깡이면 이전 깡도라 먼저
    s2 = {
      ...s2,
      hands: replaceAt(s2.hands, caller, { concealed: hand.concealed.filter((t) => kindOf(t) !== k), melds: [...hand.melds, meld] }),
      pendingKanDora: s2.pendingKanDora + 1,
      kanBy: [...s2.kanBy, caller],
    };
    events.push({ type: 'call', seat: caller, meld });
    return rinshanDraw(s2, caller, events);
  }
  if (act.type !== 'pon' && act.type !== 'chi') throw new Error('unreachable');
  const meld: Meld = { type: act.type, tiles: [...act.tiles, ph.tile], called: ph.tile, from: ph.from };
  const forbidden = kuikaeForbidden(k, act.tiles.map(kindOf), act.type);
  s2 = {
    ...s2,
    hands: replaceAt(s2.hands, caller, {
      concealed: hand.concealed.filter((t) => !act.tiles.includes(t)),
      melds: [...hand.melds, meld],
    }),
    drawnTile: null,
    afterKan: false,
    phase: { kind: 'turn', seat: caller, afterCall: true, forbidden },
  };
  events.push({ type: 'call', seat: caller, meld });
  return { state: s2, events };
}

const isKokushi = (h: Hand): boolean => h.melds.length === 0 && kokushiShanten(countsFromTiles(h.concealed)) === -1;

function doAnkan(s0: RoundState, seat: Seat, k: Kind): Step {
  const events: GameEvent[] = [];
  let s = flushKanDora(s0, events);
  const hand = s.hands[seat];
  const meld: Meld = { type: 'ankan', tiles: hand.concealed.filter((t) => kindOf(t) === k) };
  s = clearIppatsu({
    ...s,
    hands: replaceAt(s.hands, seat, { concealed: hand.concealed.filter((t) => kindOf(t) !== k), melds: [...hand.melds, meld] }),
    callsMade: true,
    kanBy: [...s.kanBy, seat],
    drawnTile: null,
  });
  events.push({ type: 'call', seat, meld });
  // 안깡 도라는 즉시
  s = { ...s, wall: revealDora(s.wall) };
  events.push({ type: 'dora', indicator: doraIndicators(s.wall).at(-1)! });

  // 국사무쌍만 안깡 창깡 가능
  const tile = meld.tiles[0];
  const options: Partial<Record<Seat, Action[]>> = {};
  for (const other of othersAfter(seat)) {
    if (isKokushi(addTile(s.hands[other], tile)) && canRon(s, other, seat, tile, 'chankan')) {
      options[other] = [{ type: 'ron' }, { type: 'pass' }];
    }
  }
  return chankanOrRinshan(s, seat, tile, 'ankan', options, events);
}

function doKakan(s0: RoundState, seat: Seat, tile: TileId): Step {
  const events: GameEvent[] = [];
  let s = flushKanDora(s0, events);
  const hand = s.hands[seat];
  const k = kindOf(tile);
  const idx = hand.melds.findIndex((m) => m.type === 'pon' && kindOf(m.tiles[0]) === k);
  const meld: Meld = { ...hand.melds[idx], type: 'kakan', tiles: [...hand.melds[idx].tiles, tile] };
  // 일발은 여기서 지우지 않는다: 창깡이면 붙고, 깡이 성립하면 rinshanDraw 에서 사라진다
  s = {
    ...s,
    hands: replaceAt(s.hands, seat, { concealed: hand.concealed.filter((t) => t !== tile), melds: replaceAt(hand.melds, idx, meld) }),
    pendingKanDora: s.pendingKanDora + 1,
    kanBy: [...s.kanBy, seat],
    drawnTile: null,
  };
  events.push({ type: 'call', seat, meld });

  const options: Partial<Record<Seat, Action[]>> = {};
  for (const other of othersAfter(seat)) {
    if (canRon(s, other, seat, tile, 'chankan')) options[other] = [{ type: 'ron' }, { type: 'pass' }];
  }
  return chankanOrRinshan(s, seat, tile, 'kakan', options, events);
}

function chankanOrRinshan(
  s: RoundState, seat: Seat, tile: TileId, reason: 'ankan' | 'kakan',
  options: Partial<Record<Seat, Action[]>>, events: GameEvent[],
): Step {
  const waiting = othersAfter(seat).filter((o) => options[o]);
  if (waiting.length > 0) {
    return { state: { ...s, phase: { kind: 'response', reason, from: seat, tile, options, waiting, responses: [] } }, events };
  }
  return rinshanDraw(markMissed(s, seat, tile, reason), seat, events);
}

function rinshanDraw(s0: RoundState, seat: Seat, events: GameEvent[]): Step {
  const s = clearIppatsu(s0);
  const [tile, wall] = drawRinshan(s.wall);
  events.push({ type: 'draw', seat, tile, rinshan: true });
  return {
    state: {
      ...s,
      wall,
      hands: replaceAt(s.hands, seat, addTile(s.hands[seat], tile)),
      drawnTile: tile,
      afterKan: true,
      phase: { kind: 'turn', seat, afterCall: false, forbidden: [] },
    },
    events,
  };
}

function winFlags(s: RoundState, winner: Seat, how: 'tsumo' | 'ron' | 'chankan'): WinFlags {
  const r = s.seats[winner].riichi;
  const tsumo = how === 'tsumo';
  const firstDraw = tsumo && !s.callsMade && s.discards[winner].length === 0;
  return {
    tsumo,
    riichi: !!r?.established && !r.double,
    doubleRiichi: !!r?.established && r.double,
    ippatsu: !!r?.established && r.ippatsu,
    rinshan: tsumo && s.afterKan,
    chankan: how === 'chankan',
    haitei: tsumo && !s.afterKan && tilesLeft(s.wall) === 0,
    houtei: how === 'ron' && tilesLeft(s.wall) === 0,
    tenhou: firstDraw && winner === s.config.dealer,
    chiihou: firstDraw && winner !== s.config.dealer,
  };
}

/** 화료 평가. 화료형이 아니거나 역이 없으면 null */
export function evaluateWin(s: RoundState, winner: Seat, from: Seat | null, tile: TileId, how: 'tsumo' | 'ron' | 'chankan'): WinInfo | null {
  const flags = winFlags(s, winner, how);
  const hand = s.hands[winner];
  const score = scoreHand({
    concealed: how === 'tsumo' ? hand.concealed : [...hand.concealed, tile],
    melds: hand.melds,
    winTile: tile,
    flags,
    seatWind: seatWind(winner, s.config.dealer),
    roundWind: s.config.roundWind,
    isDealer: winner === s.config.dealer,
    doraIndicators: doraIndicators(s.wall),
    uraIndicators: uraDoraIndicators(s.wall),
    rules: s.config.rules,
  });
  if (!score) return null;
  const pao = s.config.rules.pao ? (paoSeat(hand.melds, score) as Seat | null) : null;
  return { winner, from, tile, flags, score, pao: pao === winner ? null : pao };
}

/** 론 가능: 화료형 + 후리텐 아님 + 역 있음 */
function canRon(s: RoundState, seat: Seat, from: Seat, tile: TileId, how: 'ron' | 'chankan'): boolean {
  return isWinningHand(addTile(s.hands[seat], tile)) && !isFuriten(s, seat) && evaluateWin(s, seat, from, tile, how) !== null;
}

/** 점수 정산: 리치봉 → 화료/텐파이 지불 → 본장/공탁 */
export function settle(s: RoundState, result: RoundResult): Settlement {
  const deltas: [number, number, number, number] = [0, 0, 0, 0];
  const dealer = s.config.dealer;
  const honba = s.config.honba;
  let sticks = s.config.riichiSticks;
  s.seats.forEach((st, seat) => {
    if (st.riichi?.established) {
      deltas[seat] -= 1000;
      sticks++;
    }
  });
  const pay = (from: number, to: number, amount: number) => {
    deltas[from] -= amount;
    deltas[to] += amount;
  };

  if (result.type === 'win') {
    result.wins.forEach((w, i) => {
      const hb = i === 0 ? honba : 0; // 본장/공탁은 방총자 다음 순서의 첫 화료자만
      const sc = w.score;
      if (w.from !== null) {
        if (w.pao !== null && w.pao !== w.from) {
          pay(w.pao, w.winner, sc.ron / 2);
          pay(w.from, w.winner, sc.ron / 2 + 300 * hb);
        } else {
          pay(w.from, w.winner, sc.ron + 300 * hb);
        }
      } else if (w.pao !== null) {
        pay(w.pao, w.winner, sc.ron + 300 * hb); // 책임지불 쯔모: 책임자가 론 금액 전부
      } else {
        for (const p of SEATS) {
          if (p === w.winner) continue;
          const base = p === dealer ? sc.tsumoDealer : sc.tsumoNonDealer;
          pay(p, w.winner, base + 100 * hb);
        }
      }
      if (i === 0) {
        deltas[w.winner] += sticks * 1000;
        sticks = 0;
      }
    });
  } else if (result.reason === 'exhaustive') {
    if (result.nagashi.length > 0) {
      // 유국만관: 만관 쯔모로 지불, 텐파이료 없음
      for (const n of result.nagashi) {
        for (const p of SEATS) {
          if (p === n) continue;
          pay(p, n, n === dealer || p === dealer ? 4000 : 2000);
        }
      }
    } else {
      const t = result.tenpai.length;
      if (t > 0 && t < 4) {
        for (const p of SEATS) deltas[p] += result.tenpai.includes(p) ? 3000 / t : -3000 / (4 - t);
      }
    }
  }
  return { deltas, riichiSticks: sticks };
}

function end(s: RoundState, events: GameEvent[], result: RoundResult): Step {
  const settlement = settle(s, result);
  return { state: { ...s, phase: { kind: 'ended', result, settlement } }, events: [...events, { type: 'end', result, settlement }] };
}

// ---------- 플레이어 시점 ----------

/**
 * 한 좌석이 볼 수 있는 정보만. 사람 클라이언트와 봇(Claude 포함)은 이것만 받는다.
 * 남의 손패, 패산 순서, 우라도라는 절대 들어가지 않는다.
 */
export interface PlayerView {
  seat: Seat;
  dealer: Seat;
  roundWind: Kind;
  seatWind: Kind;
  roundNumber: number;
  honba: number;
  riichiSticks: number;
  scores: number[];
  hand: Hand;
  /** 내 차례에 방금 쯔모한 패 */
  drawnTile: TileId | null;
  /** 내가 후리텐인가 */
  furiten: boolean;
  discards: Discard[][];
  melds: Meld[][];
  handSizes: number[];
  /** 좌석별 리치 여부 (선언 포함) */
  riichi: boolean[];
  /** 내가 건 리치가 더블리치인가 */
  doubleRiichi: boolean;
  doraIndicators: TileId[];
  tilesLeft: number;
  phase:
    | { kind: 'turn'; seat: Seat; afterCall: boolean }
    | { kind: 'response'; reason: ResponseReason; from: Seat; tile: TileId }
    | { kind: 'ended'; result: RoundResult; settlement: Settlement };
}

export function viewFor(s: RoundState, seat: Seat): PlayerView {
  const ph = s.phase;
  const isMyTurn = ph.kind === 'turn' && ph.seat === seat;
  return {
    seat,
    dealer: s.config.dealer,
    roundWind: s.config.roundWind,
    seatWind: seatWind(seat, s.config.dealer),
    roundNumber: s.config.roundNumber,
    honba: s.config.honba,
    riichiSticks: s.config.riichiSticks,
    scores: s.config.scores.map((sc, i) => sc - (s.seats[i].riichi?.established ? 1000 : 0)),
    hand: { concealed: [...s.hands[seat].concealed], melds: [...s.hands[seat].melds] },
    drawnTile: isMyTurn ? s.drawnTile : null,
    furiten: isFuriten(s, seat),
    discards: s.discards.map((d) => [...d]),
    melds: s.hands.map((h) => [...h.melds]),
    handSizes: s.hands.map((h) => h.concealed.length),
    riichi: s.seats.map((st) => st.riichi !== null),
    doubleRiichi: s.seats[seat].riichi?.double ?? false,
    doraIndicators: doraIndicators(s.wall),
    tilesLeft: tilesLeft(s.wall),
    phase:
      ph.kind === 'turn'
        ? { kind: 'turn', seat: ph.seat, afterCall: ph.afterCall }
        : ph.kind === 'response'
          ? { kind: 'response', reason: ph.reason, from: ph.from, tile: ph.tile }
          : ph,
  };
}

/** 내 손 밖에서 보이는 패 개수 (강 + 모든 부로 + 도라표시패). 유효패 남은 장수 계산용. */
export function visibleCounts(v: PlayerView): number[] {
  const c = new Array<number>(NUM_KINDS).fill(0);
  for (const pile of v.discards) for (const d of pile) if (d.calledBy === undefined) c[kindOf(d.tile)]++;
  for (const ms of v.melds) for (const m of ms) for (const t of m.tiles) c[kindOf(t)]++;
  for (const t of v.doraIndicators) c[kindOf(t)]++;
  return c;
}

/** 디버그/테스트: 판 위의 모든 패 (패산 + 왕패 + 손패 + 부로 + 강). 항상 136장 고유해야 한다. */
export function allTiles(s: RoundState): TileId[] {
  const out: TileId[] = [...s.wall.live, ...s.wall.dead.slice(s.wall.rinshanTaken)];
  for (const h of s.hands) {
    out.push(...h.concealed);
    for (const m of h.melds) out.push(...m.tiles);
  }
  for (const pile of s.discards) for (const d of pile) if (d.calledBy === undefined) out.push(d.tile);
  return out;
}

