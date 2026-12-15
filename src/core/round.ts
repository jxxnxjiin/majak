/**
 * 한 국(局)의 상태 머신.
 *
 *   startRound(config)              → { state, events }   배패 + 친 첫 쯔모
 *   legalActions(state, seat)       → Action[]            지금 이 좌석이 할 수 있는 것
 *   applyAction(state, seat, act)   → { state, events }   순수 함수 (state 를 바꾸지 않음)
 *
 * 흐름:
 *   turn(seat)  ── 쯔모화료 ──────────────→ ended
 *     │ 타패
 *     ▼
 *   (론 가능한 사람이 있으면) response ── 론 ─→ ended
 *     │ 전원 패스 / 론 가능자 없음
 *     ▼
 *   쯔모산 남음 → 다음 사람 쯔모 → turn
 *   쯔모산 없음 → 황패유국 → ended
 *
 * M2 범위: 울기(치/퐁/깡), 리치, 후리텐, 역 유무 판정은 아직 없음 (M3/M4).
 * 지금은 화료 "형태"만 되면 쯔모/론 가능.
 */
import { kindOf, NUM_KINDS, type Kind, type TileId } from './tiles.ts';
import { createWall, deal, draw, doraIndicators, tilesLeft, type Wall } from './wall.ts';
import { addTile, removeTile, handShanten, type Hand, type Meld, type Seat } from './hand.ts';
import { DEFAULT_RULES, type RuleConfig } from './rules.ts';

// ---------- 타입 ----------

export type Action =
  | { type: 'discard'; tile: TileId }
  | { type: 'tsumo' }
  | { type: 'ron' }
  | { type: 'pass' };

export interface Discard {
  tile: TileId;
  /** 쯔모한 패를 그대로 버렸나 (상대 읽기에 쓰이는 정보) */
  tsumogiri: boolean;
  /** 누가 울어갔나 (M3) — 울린 패는 강에서 빠진 것으로 본다 */
  calledBy?: Seat;
  /** 리치 선언패 (M3) */
  riichi?: boolean;
}

export type RoundResult =
  | { type: 'tsumo'; winner: Seat; tile: TileId }
  | { type: 'ron'; winners: Seat[]; loser: Seat; tile: TileId }
  | { type: 'ryuukyoku'; reason: 'exhaustive' | 'sanchahou'; tenpai: Seat[] };

export type Phase =
  | { kind: 'turn'; seat: Seat }
  | {
      kind: 'response';
      discarder: Seat;
      tile: TileId;
      /** 응답해야 하는 좌석 (론 가능자) */
      waiting: Seat[];
      responses: Array<{ seat: Seat; action: Action }>;
    }
  | { kind: 'ended'; result: RoundResult };

export interface RoundConfig {
  seed: number | string;
  dealer: Seat;
  /** 장풍: 27 = 동, 28 = 남 */
  roundWind: Kind;
  /** 국 번호 (동1국 = 1) — 표시용 */
  roundNumber: number;
  honba: number;
  riichiSticks: number;
  rules: RuleConfig;
  /** 지정하면 seed 대신 이 패산을 씀 (시나리오 테스트) */
  wall?: Wall;
}

export interface RoundState {
  readonly config: RoundConfig;
  readonly wall: Wall;
  readonly hands: readonly Hand[];
  readonly discards: readonly (readonly Discard[])[];
  /** 현재 차례인 사람이 방금 쯔모한 패 (타패 후 null) */
  readonly drawnTile: TileId | null;
  readonly phase: Phase;
}

export type GameEvent =
  | { type: 'start'; dealer: Seat; roundWind: Kind; roundNumber: number; honba: number; doraIndicator: TileId }
  | { type: 'draw'; seat: Seat; tile: TileId }
  | { type: 'discard'; seat: Seat; tile: TileId; tsumogiri: boolean }
  | { type: 'end'; result: RoundResult };

export interface Step {
  state: RoundState;
  events: GameEvent[];
}

export class IllegalActionError extends Error {}

// ---------- 유틸 ----------

export const nextSeat = (s: Seat): Seat => ((s + 1) % 4) as Seat;
export const SEATS: readonly Seat[] = [0, 1, 2, 3];

/** 자풍: 친 = 동(27) */
export const seatWind = (seat: Seat, dealer: Seat): Kind => 27 + ((seat - dealer + 4) % 4);

export const isWinningHand = (h: Hand): boolean => handShanten(h) === -1;

export function sameAction(a: Action, b: Action): boolean {
  if (a.type !== b.type) return false;
  if (a.type === 'discard' && b.type === 'discard') return a.tile === b.tile;
  return true;
}

function replaceAt<T>(arr: readonly T[], i: number, v: T): T[] {
  const out = [...arr];
  out[i] = v;
  return out;
}

// ---------- 시작 ----------

export function startRound(partial: Partial<RoundConfig> & Pick<RoundConfig, 'seed'>): Step {
  const config: RoundConfig = {
    dealer: 0,
    roundWind: 27,
    roundNumber: 1,
    honba: 0,
    riichiSticks: 0,
    rules: DEFAULT_RULES,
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
    drawnTile: tile,
    phase: { kind: 'turn', seat: config.dealer },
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
      { type: 'draw', seat: config.dealer, tile },
    ],
  };
}

// ---------- 합법 행동 ----------

export function legalActions(s: RoundState, seat: Seat): Action[] {
  const ph = s.phase;
  if (ph.kind === 'turn') {
    if (ph.seat !== seat) return [];
    const out: Action[] = [];
    if (isWinningHand(s.hands[seat])) out.push({ type: 'tsumo' });
    for (const tile of s.hands[seat].concealed) out.push({ type: 'discard', tile });
    return out;
  }
  if (ph.kind === 'response') {
    if (!ph.waiting.includes(seat) || ph.responses.some((r) => r.seat === seat)) return [];
    return [{ type: 'ron' }, { type: 'pass' }];
  }
  return [];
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
  const ph = s.phase;
  if (ph.kind === 'turn') return applyTurn(s, seat, action);
  if (ph.kind === 'response') return applyResponse(s, ph, seat, action);
  throw new IllegalActionError('이미 끝난 국');
}

function applyTurn(s: RoundState, seat: Seat, action: Action): Step {
  if (action.type === 'tsumo') {
    return end(s, [], { type: 'tsumo', winner: seat, tile: s.drawnTile ?? s.hands[seat].concealed.at(-1)! });
  }
  if (action.type !== 'discard') throw new IllegalActionError(`turn 에서 ${action.type} 불가`);

  const tile = action.tile;
  const discard: Discard = { tile, tsumogiri: tile === s.drawnTile };
  const after: RoundState = {
    ...s,
    hands: replaceAt(s.hands, seat, removeTile(s.hands[seat], tile)),
    discards: replaceAt(s.discards, seat, [...s.discards[seat], discard]),
    drawnTile: null,
  };
  const events: GameEvent[] = [{ type: 'discard', seat, tile, tsumogiri: discard.tsumogiri }];

  // 론 가능자: 방총자 다음 사람부터 순서대로
  const waiting: Seat[] = [];
  for (let i = 1; i < 4; i++) {
    const other = ((seat + i) % 4) as Seat;
    if (isWinningHand(addTile(after.hands[other], tile))) waiting.push(other);
  }
  if (waiting.length > 0) {
    return { state: { ...after, phase: { kind: 'response', discarder: seat, tile, waiting, responses: [] } }, events };
  }
  return advance(after, seat, events);
}

function applyResponse(s: RoundState, ph: Extract<Phase, { kind: 'response' }>, seat: Seat, action: Action): Step {
  const responses = [...ph.responses, { seat, action }];
  const state: RoundState = { ...s, phase: { ...ph, responses } };
  if (responses.length < ph.waiting.length) return { state, events: [] };

  // 전원 응답 완료 → 판정. waiting 이 이미 방총자 다음 순서로 정렬돼 있음.
  let rons = ph.waiting.filter((w) => responses.some((r) => r.seat === w && r.action.type === 'ron'));
  const rules = s.config.rules;
  if (rons.length === 3 && rules.tripleRonAbort) {
    return end(state, [], { type: 'ryuukyoku', reason: 'sanchahou', tenpai: [] });
  }
  if (rons.length > 1 && !rules.doubleRon) rons = rons.slice(0, 1);
  if (rons.length > 0) {
    return end(state, [], { type: 'ron', winners: rons, loser: ph.discarder, tile: ph.tile });
  }
  return advance(state, ph.discarder, []);
}

/** 타패가 통과된 뒤: 다음 사람 쯔모, 또는 황패유국 */
function advance(s: RoundState, discarder: Seat, events: GameEvent[]): Step {
  if (tilesLeft(s.wall) === 0) {
    const tenpai = SEATS.filter((seat) => handShanten(s.hands[seat]) === 0);
    return end(s, events, { type: 'ryuukyoku', reason: 'exhaustive', tenpai });
  }
  const next = nextSeat(discarder);
  const [tile, wall] = draw(s.wall);
  return {
    state: {
      ...s,
      wall,
      hands: replaceAt(s.hands, next, addTile(s.hands[next], tile)),
      drawnTile: tile,
      phase: { kind: 'turn', seat: next },
    },
    events: [...events, { type: 'draw', seat: next, tile }],
  };
}

function end(s: RoundState, events: GameEvent[], result: RoundResult): Step {
  return { state: { ...s, phase: { kind: 'ended', result } }, events: [...events, { type: 'end', result }] };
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
  hand: Hand;
  /** 내 차례에 방금 쯔모한 패 */
  drawnTile: TileId | null;
  discards: Discard[][];
  melds: Meld[][];
  handSizes: number[];
  doraIndicators: TileId[];
  tilesLeft: number;
  phase:
    | { kind: 'turn'; seat: Seat }
    | { kind: 'response'; discarder: Seat; tile: TileId }
    | { kind: 'ended'; result: RoundResult };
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
    hand: { concealed: [...s.hands[seat].concealed], melds: [...s.hands[seat].melds] },
    drawnTile: isMyTurn ? s.drawnTile : null,
    discards: s.discards.map((d) => [...d]),
    melds: s.hands.map((h) => [...h.melds]),
    handSizes: s.hands.map((h) => h.concealed.length),
    doraIndicators: doraIndicators(s.wall),
    tilesLeft: tilesLeft(s.wall),
    phase:
      ph.kind === 'response' ? { kind: 'response', discarder: ph.discarder, tile: ph.tile } : ph,
  };
}

/** 내 손 밖에서 보이는 패 개수 (강 + 모든 부로 + 도라표시패). 유효패 남은 장수 계산용. */
export function visibleCounts(v: PlayerView): number[] {
  const c = new Array<number>(NUM_KINDS).fill(0);
  for (const pile of v.discards) for (const d of pile) if (d.calledBy === undefined) c[kindOf(d.tile)]++;
  for (const ms of v.melds) for (const m of ms) for (const t of m.tiles) c[kindOf(t)]++; // 내 부로 포함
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

