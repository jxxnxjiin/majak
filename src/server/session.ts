/**
 * 대국 세션: 사람 1명 + 봇 3명이 반장전(또는 동풍전) 하나를 친다.
 *
 * 통신 방식(WebSocket 등)은 모른다. 메시지를 내보낼 send 함수만 붙였다 뗐다 한다.
 * 그래서 브라우저 새로고침으로 연결이 끊겨도 판은 그대로 기다리고, 다시 붙으면 이어서 친다.
 */
import { randomUUID } from 'node:crypto';
import { applyRoundResult, nextRoundConfig, ranking, startMatch, type MatchLength, type MatchState } from '../core/match.ts';
import { actingSeats, isSkillTime, sameAction, viewFor, visibleCounts, type Action, type GameEvent, type PlayerView, type RoundState } from '../core/round.ts';
import { tilesLeft, uraDoraIndicators } from '../core/wall.ts';
import { discardOptions } from '../core/shanten.ts';
import { countsFromTiles, isRed, kindOf, type TileId } from '../core/tiles.ts';
import { analyzeTenpai, totalPoints } from '../core/waitAnalysis.ts';
import { createRng, type Rng } from '../core/rng.ts';
import { DEFAULT_RULES } from '../core/rules.ts';
import { YAKU_NAMES } from '../core/scoring/score.ts';
import { handShanten, removeTile, type Seat } from '../core/hand.ts';
import { playRound, replayRound, type LoggedAction } from '../game/playRound.ts';
import { beginPeek, calm, forgetGone, penaltyDeltas, startPeek, stopPeek, tickPeek, type PeekState } from '../game/peek.ts';
import { accuseDeltas, canAccuse, GRACE_MS, MOVE_MS, MOVE_PROFILES, rollMove, type Accusation, type Move } from '../game/cheat.ts';
import { LEVELS, movesAt, tellsAt, type Level } from '../game/level.ts';
import { nextTells, TELL_PROFILES } from '../game/tells.ts';
import { formatMeld, LIMIT_NAMES, t } from '../game/textLog.ts';
import { RuleBot, STYLES, type BotStyle } from '../players/ruleBot.ts';
import type { Player } from '../players/types.ts';
import type { RoundOutcome, RoundSave, SavedOptions, SavedPeek, SavedRound } from './store.ts';
import { TIME_LIMITS, type ClientMsg, type DiscardHint, type RoundEndInfo, type ScoreRow, type ServerMsg, type Skill, type TimeLimit } from './protocol.ts';

export type Send = (msg: ServerMsg) => void;

export class SessionClosedError extends Error {}

/** 프론트에서 정할 수 있는 봇 생각 시간 상한 */
export const MAX_BOT_DELAY_MS = 5000;

/** 봇 시선과 훔쳐보기 시간이 흐르는 간격 */
const PEEK_TICK_MS = 100;

/** 룰 옵션을 고를 수 있게 되면(M7) 세션 설정으로 옮긴다 */
const RULES = DEFAULT_RULES;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const WIND = ['東', '南', '西', '北'];
const SUIT_KO = ['만', '통', '삭'];
/** 로그용 패 이름: 3만 / 5통 / 7삭 / 東 */
const tileKo = (tile: number) => {
  const k = tile >> 2;
  return k >= 27 ? t(tile) : `${(k % 9) + 1}${SUIT_KO[Math.floor(k / 9)]}`;
};

/** 사람 쪽 Player: decide 가 불리면 클라이언트에 묻고, 답이 올 때까지 기다린다 */
class RemotePlayer implements Player {
  readonly name: string;
  private session: GameSession;
  pending: { legal: Action[]; hints: DiscardHint[]; fallback: Action; resolve: (a: Action) => void; reject: (e: Error) => void } | null = null;

  constructor(name: string, session: GameSession) {
    this.name = name;
    this.session = session;
  }

  decide(view: PlayerView, legal: Action[]): Promise<Action> {
    // 선택지가 패스뿐이면 묻지 않는다
    if (legal.length === 1 && legal[0].type === 'pass') return Promise.resolve(legal[0]);
    return new Promise((resolve, reject) => {
      this.pending = { legal, hints: hintsFor(view, legal), fallback: fallbackAction(view, legal), resolve, reject };
      this.session.sendAsk();
    });
  }

  /** 클라이언트가 고른 행동. 불가능한 행동이면 에러 문자열 */
  answer(action: Action): string | null {
    const p = this.pending;
    if (!p) return '지금은 고를 차례가 아니야';
    const chosen = p.legal.find((a) => sameAction(a, action));
    if (!chosen) return `불가능한 행동: ${JSON.stringify(action)}`;
    this.pending = null;
    p.resolve(chosen);
    return null;
  }
}

/** 시간이 다 됐을 때: 넘기거나 쯔모기리. 뽑은 패가 없으면(울거나 바꿔치기한 뒤) 맨 오른쪽 패 */
function fallbackAction(view: PlayerView, legal: Action[]): Action {
  const discards = legal.filter((a) => a.type === 'discard' && !a.riichi);
  return legal.find((a) => a.type === 'pass') ?? discards.find((a) => a.type === 'discard' && a.tile === view.drawnTile) ?? discards.at(-1) ?? legal[0];
}

/** 봇이 너무 빨리 두면 화면에서 안 보이니까 타패 전에 잠깐 쉰다 (시간은 세션 설정을 매번 읽음) */
class Paced implements Player {
  readonly name: string;
  private inner: Player;
  private session: GameSession;
  constructor(inner: Player, session: GameSession) {
    this.inner = inner;
    this.name = inner.name;
    this.session = session;
  }
  async decide(view: PlayerView, legal: Action[]): Promise<Action> {
    const delayMs = this.session.opts.botDelayMs;
    if (delayMs > 0 && legal.some((a) => a.type === 'discard')) await sleep(delayMs);
    this.session.throwIfClosed();
    return this.session.sneak(view, legal, await this.inner.decide(view, legal));
  }
}

export function hintsFor(view: PlayerView, legal: Action[]): DiscardHint[] {
  const legalKinds = new Set(legal.flatMap((a) => (a.type === 'discard' ? [kindOf(a.tile)] : [])));
  if (legalKinds.size === 0) return [];
  const opts = discardOptions(countsFromTiles(view.hand.concealed), view.hand.melds.length, visibleCounts(view));
  return opts.filter((o) => legalKinds.has(o.kind)).map((o) => {
    const same = view.hand.concealed.filter((x) => kindOf(x) === o.kind);
    const after = (tile?: TileId) =>
      o.shanten === 0 && tile !== undefined ? analyzeTenpai(view, removeTile(view.hand, tile), RULES, o.kind) : null;
    const red = same.find(isRed), plain = same.find((x) => !isRed(x));
    return {
      kind: o.kind, shanten: o.shanten, ukeire: o.ukeire, ukeireCount: o.ukeireCount,
      tenpai: after(plain ?? red), tenpaiRed: after(red),
    };
  });
}

/** 지금 내 대기. 쯔모한 패가 있으면 빼고 본다 */
export function currentTenpai(view: PlayerView) {
  if (view.hand.concealed.length % 3 === 2 && view.drawnTile === null) return null; // 치/퐁 직후
  return analyzeTenpai(view, view.drawnTile === null ? view.hand : removeTile(view.hand, view.drawnTile), RULES);
}

export interface SessionOptions {
  seed: string;
  length?: MatchLength;
  /** 사람 캐릭터의 필살기 (기본 훔쳐보기) */
  skill?: Skill;
  /** 난이도 (기본 보통) */
  level?: Level;
  /** 사람이 앉는 자리 (기본 0 = 동가) */
  humanSeat?: Seat;
  humanName?: string;
  /** 봇 타패 간격 (ms, 기본 1000). 테스트에선 0 */
  botDelayMs?: number;
  /** 봇이 속임수를 쓰는 동작의 길이 (ms). 0 이면 봇은 속임수를 쓰지 않는다. 기본은 봇이 쉬지 않고 두면 0 */
  moveMs?: number;
  /** 전적의 주인 */
  playerId?: string;
  /** 바뀔 때마다 불린다 (저장용) */
  onSave?: (options: SavedOptions, round: RoundSave) => void;
  /** 이어 하기: 저장해 둔 국들. 마지막 것이 하던 국 */
  resume?: readonly SavedRound[];
}

/** 봇은 언제나 바꿔치기할 수 있다. 실제로 하는지는 sneak() 이 정한다 */
const roundConfig = (match: MatchState, skill: Skill, seat: Seat) =>
  ({ ...nextRoundConfig(match), swapSeats: ([0, 1, 2, 3] as Seat[]).filter((s) => s !== seat || skill === 'swap') });

/** 끝난 국을 벌점까지 정산한다 */
export function settle(match: MatchState, ended: RoundState, peek: Pick<SavedPeek, 'caughtBy' | 'accused'>, seat: Seat): MatchState {
  const accuse = accuseDeltas(peek.accused ?? [], seat);
  const penalty = penaltyDeltas(peek, seat).map((x, i) => x + accuse[i]);
  return applyRoundResult({ ...match, scores: match.scores.map((x, i) => x + penalty[i]) }, ended);
}

type ReplayOptions = Pick<SavedOptions, 'seed' | 'length' | 'skill' | 'humanSeat'>;

/** 저장해 둔 끝난 국들을 차례로 재생한다. 룰이 바뀌어 재생할 수 없으면 예외 */
export function replayRounds(o: ReplayOptions, rounds: readonly SavedRound[]) {
  let match = startMatch({ seed: o.seed, length: o.length, rules: RULES });
  const names = namesFor(o.humanSeat);
  const played = rounds.map((r) => {
    const before = match, config = roundConfig(match, o.skill, o.humanSeat), final = replayRound(config, r.log);
    match = settle(match, final, r.peek, o.humanSeat);
    return { config, info: roundEndInfo(before, match, final, names, r.peek, o.humanSeat) };
  });
  return { match, played };
}

/** 다음 국 직전의 상태 */
export const replayMatch = (o: ReplayOptions, rounds: readonly SavedRound[]): MatchState => replayRounds(o, rounds).match;

const scoreRow = ({ title, deltas, scoresAfter }: RoundEndInfo): ScoreRow => ({ title, deltas, scoresAfter });

/** 하가, 대면, 상가. 내 자리가 바뀌어도 같은 캐릭터가 같은 곳에 앉는다 (버릇도 이 순서: 솔직함, 포커페이스, 허세꾼) */
const CAST: [string, BotStyle][] = [['냥봇', STYLES.aggressive], ['멍봇', STYLES.timid], ['삐봇', STYLES.greedy]];
const castAt = (s: Seat, me: Seat) => CAST[(s - me + 3) % 4];
export const namesFor = (me: Seat, human = '나'): string[] => ([0, 1, 2, 3] as Seat[]).map((s) => (s === me ? human : castAt(s, me)[0]));

export class GameSession {
  readonly id: string;
  readonly seat: Seat;
  readonly names: string[];
  private players: Player[];
  private human: RemotePlayer;
  private send: Send | null = null;
  private closed = false;
  private lastView: Extract<ServerMsg, { type: 'view' }> | null = null;
  private tells: Seat[] = [];
  private tellRng: Rng;
  private peekRng: Rng;
  private peek: PeekState;
  /** 훔쳐보기가 가능한 동안의 좌석별 손패. 다른 필살기거나, 후반이거나, 국 사이면 null 이라 시선도 멈춘다 */
  private liveHands: TileId[][] | null = null;
  private peekTimer: NodeJS.Timeout;
  private moveRng: Rng;
  /** 지금 손을 움직이는 봇 */
  private move: { seat: Seat; move: Move; caught: boolean } | null = null;
  /** 방금 바꿔치기를 끝낸 봇. 같은 차례에 또 움직이지 않게 */
  private swappedNow: Seat | null = null;
  private accused: readonly Accusation[] = [];
  private timeLimit: TimeLimit = 'none';
  /** 이번 국에 남은 여유 시간 */
  private bank = 0;
  private bankFor: TimeLimit = 'none';
  /** 지금 재고 있는 시계 */
  private clock: { at: number; timer: NodeJS.Timeout } | null = null;
  private history: ScoreRow[];
  private lastRoundEnd: RoundEndInfo | null = null;
  private waitNext: (() => void) | null = null;
  private finalRanking: Extract<ServerMsg, { type: 'matchEnd' }>['ranking'] | null = null;
  private logTail: string[] = [];
  readonly opts: Required<Omit<SessionOptions, 'onSave' | 'resume'>>;
  private onSave: SessionOptions['onSave'];
  /** 하던 국: 몇 번째이고 지금까지 무슨 행동이 있었나 */
  private roundIndex = 0;
  private actions: LoggedAction[] = [];
  /** run() 이 끝나면 resolve */
  readonly done: Promise<void>;

  constructor(id: string, opts: SessionOptions) {
    this.id = id;
    // opts 에 undefined 로 들어온 값이 기본값을 덮어쓰지 않게 ?? 로 채운다
    this.opts = {
      seed: opts.seed,
      length: opts.length ?? 'south',
      skill: opts.skill ?? 'peek',
      level: opts.level ?? 'normal',
      humanSeat: opts.humanSeat ?? 0,
      humanName: opts.humanName ?? '나',
      botDelayMs: opts.botDelayMs ?? 1000,
      moveMs: opts.moveMs ?? (opts.botDelayMs === 0 ? 0 : MOVE_MS),
      playerId: opts.playerId ?? randomUUID(),
    };
    this.seat = this.opts.humanSeat;
    this.onSave = opts.onSave;
    const saved = opts.resume?.at(-1);
    const { match, played } = replayRounds(this.opts, opts.resume?.slice(0, -1) ?? []);
    this.history = played.map((p) => scoreRow(p.info));
    // 하던 국도 재생되는지 미리 본다. 안 되면 여기서 예외가 나고 세션은 만들어지지 않는다
    if (saved) replayRound(roundConfig(match, this.opts.skill, this.seat), saved.log);
    this.tellRng = createRng(`${opts.seed}:tells`);
    this.peekRng = createRng(`${opts.seed}:peek`);
    this.peek = startPeek(this.seat, this.peekRng);
    this.moveRng = createRng(`${opts.seed}:moves`);
    this.peekTimer = setInterval(() => {
      if (this.connected && this.liveHands) this.setPeek(tickPeek(this.peek, PEEK_TICK_MS, this.liveHands, this.peekRng));
    }, PEEK_TICK_MS).unref();
    this.human = new RemotePlayer(this.opts.humanName, this);
    this.players = ([0, 1, 2, 3] as Seat[]).map((s) =>
      s === this.seat ? this.human : new Paced(new RuleBot(...castAt(s, this.seat), LEVELS[this.opts.level].skill, `${opts.seed}:${s}`), this),
    );
    this.names = namesFor(this.seat, this.opts.humanName);
    this.done = this.run(match, saved).catch((e) => {
      if (!(e instanceof SessionClosedError)) {
        console.error(`[session ${id}]`, e);
        this.emit({ type: 'error', message: `서버 오류: ${(e as Error).message}` });
      }
    });
  }

  // ---------- 연결 ----------

  /** 클라이언트 연결. 지금 상태를 처음부터 다시 보내준다. 한 번에 한 탭만: 먼저 붙어 있던 탭은 조작권을 잃는다 */
  attach(send: Send): void {
    if (this.send !== send) this.send?.({ type: 'error', message: 'taken-over' });
    this.peek = stopPeek(this.peek);
    this.stopClock();
    this.send = send;
    send({ type: 'session', id: this.id, seat: this.seat, names: this.names, botDelayMs: this.opts.botDelayMs, skill: this.opts.skill, level: this.opts.level, playerId: this.opts.playerId });
    for (const text of this.logTail) send({ type: 'log', text });
    if (this.lastView) send(this.lastView);
    this.sendGaze();
    this.sendPeek();
    this.sendAccused();
    send({ type: 'history', rounds: this.history });
    if (this.finalRanking) send({ type: 'matchEnd', ranking: this.finalRanking });
    else if (this.waitNext && this.lastRoundEnd) send({ type: 'roundEnd', info: this.lastRoundEnd });
    else this.sendAsk();
  }

  detach(send: Send): void {
    if (this.send !== send) return;
    this.send = null;
    this.peek = stopPeek(this.peek);
    this.stopClock(); // 끊겨 있는 동안에는 시간이 가지 않는다
  }

  heldBy(send: Send): boolean {
    return this.send === send;
  }

  get connected(): boolean {
    return this.send !== null;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.peekTimer);
    this.stopClock();
    this.send = null;
    this.human.pending?.reject(new SessionClosedError());
    this.human.pending = null;
    this.waitNext?.(); // 결과 화면에서 멈춰 있던 run() 도 끝나게
    this.waitNext = null;
  }

  throwIfClosed(): void {
    if (this.closed) throw new SessionClosedError();
  }

  get ended(): boolean {
    return this.finalRanking !== null || this.closed;
  }

  handle(msg: ClientMsg): void {
    if (msg.type === 'action') {
      const err = this.human.answer(msg.action);
      if (err) this.emit({ type: 'error', message: err });
      else this.stopClock();
    } else if (msg.type === 'next') {
      const w = this.waitNext;
      this.waitNext = null;
      w?.();
    } else if (msg.type === 'peek') {
      if (this.liveHands) this.setPeek(beginPeek(this.peek, msg.seat));
    } else if (msg.type === 'peekStop') {
      this.setPeek(stopPeek(this.peek));
    } else if (msg.type === 'accuse') {
      this.accuse(msg.seat);
    } else if (msg.type === 'config') {
      if (msg.timeLimit !== undefined) {
        if (!Object.hasOwn(TIME_LIMITS, msg.timeLimit)) this.emit({ type: 'error', message: '모르는 제한 시간' });
        else this.setTimeLimit(msg.timeLimit);
        if (msg.botDelayMs === undefined) return;
      }
      const ms = Number(msg.botDelayMs);
      if (!Number.isFinite(ms)) {
        this.emit({ type: 'error', message: `봇 생각 시간이 숫자가 아님: ${msg.botDelayMs}` });
        return;
      }
      this.opts.botDelayMs = Math.round(Math.min(MAX_BOT_DELAY_MS, Math.max(0, ms)));
    } else {
      this.emit({ type: 'error', message: '모르는 메시지' });
    }
  }

  sendAsk(): void {
    const p = this.human.pending;
    if (!p) return;
    this.stopClock();
    const limit = TIME_LIMITS[this.timeLimit];
    this.emit({ type: 'ask', legal: p.legal, hints: p.hints, time: limit && { base: limit.base, bank: this.bank } });
    if (!limit || !this.connected) return;
    const timer = setTimeout(() => {
      if (this.human.pending !== p) return;
      this.stopClock();
      this.human.answer(p.fallback);
    }, limit.base + this.bank + GRACE_MS);
    this.clock = { at: performance.now(), timer };
  }

  /** 시계를 멈추고, 기본 시간을 넘긴 만큼 여유에서 뺀다 */
  private stopClock(): void {
    if (!this.clock) return;
    clearTimeout(this.clock.timer);
    const over = performance.now() - this.clock.at - (TIME_LIMITS[this.timeLimit]?.base ?? Infinity);
    this.bank = Math.round(Math.max(0, this.bank - Math.max(0, over)));
    this.clock = null;
  }

  /** 'none' 으로 바꾸면 잠깐 멈춤이라 여유는 그대로 두고, 다른 제한으로 바꾸면 새로 채운다 */
  private setTimeLimit(next: TimeLimit): void {
    if (next === this.timeLimit) return;
    this.stopClock();
    this.timeLimit = next;
    if (next !== 'none' && next !== this.bankFor) { this.bankFor = next; this.bank = TIME_LIMITS[next].bank; }
    this.sendAsk();
  }

  /** 상태를 바꾸고, 화면에 보이는 부분이 달라졌을 때만 알린다 */
  private setPeek(next: PeekState): void {
    const prev = this.peek;
    this.peek = next;
    if (next.watchers.some((w, i) => w.gaze !== prev.watchers[i].gaze)) this.sendGaze();
    if ((['target', 'peeksLeft', 'caughtBy', 'seen'] as const).some((k) => next[k] !== prev[k])) this.sendPeek();
    if ((['peeksLeft', 'caughtBy', 'seen'] as const).some((k) => next[k] !== prev[k])) this.save();
  }

  // ---------- 봇의 속임수 (game/cheat.ts) ----------

  /** 봇이 action 을 버리려는 참. 가끔 그 전에 손을 움직이고, 안 들키면 버리려던 패를 다른 봇의 패와 바꾼다 */
  async sneak(view: PlayerView, legal: Action[], action: Action): Promise<Action> {
    const { seat } = view, level = LEVELS[this.opts.level], ms = Math.round(this.opts.moveMs * level.moveTime);
    const again = this.swappedNow === seat;
    this.swappedNow = null;
    // 보는 사람이 없을 때는 하지 않는다
    if (again || ms === 0 || !this.connected || action.type !== 'discard' || action.riichi || view.riichi[seat] || !isSkillTime(view.tilesLeft)) return action;
    const swaps = legal.filter((a) => a.type === 'swap' && a.tile === action.tile && a.target !== this.seat);
    const canCheat = swaps.length > 0 && !this.accused.some((a) => a.right && a.seat === seat);
    const move = rollMove(movesAt(level, MOVE_PROFILES[(seat - this.seat + 3) % 4]), canCheat, this.moveRng);
    if (!move) return action;
    const mine = { seat, move, caught: false };
    this.move = mine;
    this.emit({ type: 'move', seat, move, ms });
    await sleep(ms + GRACE_MS);
    this.throwIfClosed();
    this.move = null;
    if (move !== 'cheat' || mine.caught) return action;
    this.swappedNow = seat;
    return swaps[this.moveRng.int(swaps.length)];
  }

  private accuse(seat: Seat): void {
    const playing = this.lastView?.skillOpen && this.lastView.view.phase.kind !== 'ended' && !this.waitNext && !this.ended;
    if (!playing || ![0, 1, 2, 3].includes(seat) || seat === this.seat || !canAccuse(this.accused, seat)) return;
    const right = this.move?.seat === seat && this.move.move === 'cheat';
    if (right) this.move!.caught = true;
    this.accused = [...this.accused, { seat, right }];
    this.save();
    this.sendAccused();
  }

  private sendAccused(): void {
    this.emit({ type: 'accused', accused: [...this.accused] });
  }

  private save(outcome: RoundOutcome | null = null, final: RoundSave['final'] = null): void {
    const { peeksLeft, caughtBy, seen } = this.peek;
    this.onSave?.(this.opts, { index: this.roundIndex, log: [...this.actions], peek: { peeksLeft, caughtBy, seen, accused: this.accused }, outcome, final });
  }

  private sendGaze(): void {
    this.emit({ type: 'gaze', gaze: this.peek.watchers.map(({ seat, gaze }) => ({ seat, gaze })) });
  }

  private sendPeek(): void {
    const { target, peeksLeft, caughtBy, seen } = this.peek;
    this.emit({ type: 'peek', target, peeksLeft, caughtBy, seen: [...seen] });
  }

  private emit(msg: ServerMsg): void {
    this.send?.(msg);
  }

  private log(text: string): void {
    this.logTail.push(text);
    if (this.logTail.length > 200) this.logTail.shift();
    this.emit({ type: 'log', text });
  }

  // ---------- 진행 ----------

  private async run(match: MatchState, saved: SavedRound | undefined): Promise<void> {
    let guard = 0;
    while (!match.ended) {
      if (++guard > 200) throw new Error('국이 너무 많음');
      const resume = saved;
      saved = undefined;
      this.roundIndex = match.history.length;
      this.actions = [...(resume?.log ?? [])];
      // 국마다 새로 시작해야 하던 국만 재생해도 같은 버릇이 나온다
      this.tellRng = createRng(`${this.opts.seed}:tells:${this.roundIndex}`);
      const { accused = [], ...peek } = resume?.peek ?? {};
      this.accused = accused;
      this.peek = { ...startPeek(this.seat, this.peekRng), ...peek };
      this.sendAccused();
      this.bank = TIME_LIMITS[this.bankFor]?.bank ?? 0;
      this.sendGaze();
      this.sendPeek();
      if (!resume) this.save(); // 첫 행동 전에 꺼져도 이 국부터 이어 하게
      const rec = await playRound(roundConfig(match, this.opts.skill, this.seat), this.players, {
        resume: resume?.log,
        onLog: (log) => {
          this.actions = [...log];
          this.save();
        },
        onState: (s) => {
          this.throwIfClosed();
          const hands = s.hands.map((h) => [...h.concealed]);
          const skillOpen = isSkillTime(tilesLeft(s.wall));
          this.liveHands = this.opts.skill === 'peek' && skillOpen && s.phase.kind !== 'ended' ? hands : null;
          if (!this.liveHands) this.setPeek(calm(this.peek));
          this.setPeek(forgetGone(this.peek, hands));
          // 봇만 고민하는 순간을 보내면 "누군가 울 수 있는 패"라는 숨은 정보가 샌다
          // 여럿이 고민할 때 한 명씩 답한 중간 상태도 마찬가지
          if (s.phase.kind === 'response' && (s.phase.responses.length > 0 || !actingSeats(s).includes(this.seat))) return;
          const view = viewFor(s, this.seat);
          this.lastView = { type: 'view', view, tenpai: currentTenpai(view), tells: this.tells, skillOpen, swapped: s.swapped.includes(this.seat) };
          this.emit(this.lastView);
        },
        onEvent: (e, s) => {
          this.updateTells(e, s);
          const line = this.describe(e);
          if (line) this.log(line);
        },
      });
      this.setPeek(stopPeek(this.peek));
      const before = match;
      match = settle(match, rec.final, { caughtBy: this.peek.caughtBy, accused: this.accused }, this.seat);
      this.lastRoundEnd = roundEndInfo(before, match, rec.final, this.names, { caughtBy: this.peek.caughtBy, accused: this.accused }, this.seat);
      this.history = [...this.history, scoreRow(this.lastRoundEnd)];
      this.emit({ type: 'history', rounds: this.history });
      this.save(outcomeOf(this.lastRoundEnd, rec.final, this.seat),
        match.ended ? { rank: ranking(match.scores).indexOf(this.seat) + 1, score: match.scores[this.seat] } : null);
      // 다음 국 버튼을 누를 때까지 기다림
      await new Promise<void>((resolve) => {
        this.waitNext = resolve;
        this.emit({ type: 'roundEnd', info: this.lastRoundEnd! });
      });
      this.throwIfClosed();
    }
    clearInterval(this.peekTimer);
    this.finalRanking = ranking(match.scores).map((seat) => ({ seat, name: this.names[seat], score: match.scores[seat] }));
    this.log(`종국! ${this.finalRanking.map((r, i) => `${i + 1}위 ${r.name} ${r.score}`).join(' · ')}`);
    this.emit({ type: 'matchEnd', ranking: this.finalRanking });
  }

  private updateTells(e: GameEvent, s: RoundState): void {
    if (e.type === 'start') this.tells = [];
    if (e.type !== 'discard' || e.seat === this.seat) return;
    const profile = tellsAt(LEVELS[this.opts.level], TELL_PROFILES[(e.seat - this.seat + 3) % 4]); // 하가부터 0, 1, 2
    const hand = { shanten: handShanten(s.hands[e.seat]), riichi: s.seats[e.seat].riichi !== null };
    this.tells = nextTells(this.tells, e.seat, hand, profile, this.tellRng);
  }

  /** 사람 눈에 보이는 이벤트만 로그로 (남의 쯔모패는 비밀) */
  private describe(e: GameEvent): string | null {
    const n = (seat: number) => this.names[seat];
    switch (e.type) {
      case 'start':
        return `── ${WIND[e.roundWind - 27]}${e.roundNumber}국 ${e.honba}본장 · 친 ${n(e.dealer)} · 도라표시 ${tileKo(e.doraIndicator)} ──`;
      case 'draw':
        return null;
      case 'discard':
        return e.riichi ? `${n(e.seat)}: 리치! (${tileKo(e.tile)})` : `${n(e.seat)}: ${tileKo(e.tile)}${e.tsumogiri ? ' (쯔모기리)' : ''}`;
      case 'call':
        return `${n(e.seat)}: ${formatMeld(e.meld)}`;
      case 'riichi':
        return null;
      case 'dora':
        return `깡도라 표시 ${tileKo(e.indicator)}`;
      case 'end': {
        const r = e.result;
        if (r.type === 'win') {
          return r.wins
            .map((w) => `${n(w.winner)} ${w.from === null ? '쯔모' : `론 (방총 ${n(w.from)})`} ${t(w.tile)}`)
            .join(' / ');
        }
        return r.reason === 'exhaustive' ? '황패유국' : '도중유국';
      }
    }
  }
}

function outcomeOf(info: RoundEndInfo, s: RoundState, seat: Seat): RoundOutcome {
  return {
    won: info.wins.some((w) => w.winner === seat),
    dealtIn: info.wins.some((w) => w.from === seat),
    riichi: s.seats[seat].riichi !== null,
    called: s.hands[seat].melds.some((m) => m.type !== 'ankan'),
    winPoints: info.wins.find((w) => w.winner === seat)?.points ?? null,
  };
}

export function roundEndInfo(before: MatchState, after: MatchState, s: RoundState, names: string[], peek: Pick<SavedPeek, 'caughtBy' | 'accused'>, me: Seat): RoundEndInfo {
  if (s.phase.kind !== 'ended') throw new Error('끝나지 않은 국');
  const { result } = s.phase;
  const title = `${WIND[Math.floor(before.roundIndex / 4)]}${(before.roundIndex % 4) + 1}국 ${before.honba}본장`;
  const ura = uraDoraIndicators(s.wall);
  const info: RoundEndInfo = {
    title,
    wins: [],
    draw: null,
    tenpaiHands: [],
    // 실제 점수 차이: 벌점과 종국 때 받는 남은 공탁까지 들어간다
    deltas: after.scores.map((x, i) => x - before.scores[i]),
    caughtBy: peek.caughtBy,
    accused: [...(peek.accused ?? [])],
    missed: s.swapped.filter((seat) => seat !== me),
    scoresAfter: [...after.scores],
    matchEnded: after.ended,
  };
  if (result.type === 'win') {
    info.wins = result.wins.map((w) => {
      const sc = w.score;
      const riichi = s.seats[w.winner].riichi !== null;
      return {
        winner: w.winner,
        from: w.from,
        tile: w.tile,
        hand: { concealed: [...s.hands[w.winner].concealed], melds: [...s.hands[w.winner].melds] },
        yaku: sc.yaku.map((y) => ({ name: YAKU_NAMES[y.id], han: y.han, yakuman: y.yakuman })),
        dora: sc.dora,
        aka: sc.aka,
        ura: sc.ura,
        han: sc.han,
        fu: sc.fu,
        limit: sc.limit ? LIMIT_NAMES[sc.limit] : null,
        points: totalPoints(sc, w.from === null, w.winner === s.config.dealer),
        uraIndicators: riichi ? ura.slice(0, s.wall.doraRevealed) : [],
      };
    });
  } else if (result.reason === 'exhaustive') {
    const who = result.tenpai.map((seat) => names[seat]).join(', ');
    const nagashi = result.nagashi.length ? ` · 유국만관: ${result.nagashi.map((seat) => names[seat]).join(', ')}` : '';
    info.draw = `황패유국 · 텐파이: ${who || '없음'}${nagashi}`;
    info.tenpaiHands = result.tenpai.map((seat) => ({
      seat,
      hand: { concealed: [...s.hands[seat].concealed], melds: [...s.hands[seat].melds] },
    }));
  } else {
    const ABORT = { sanchahou: '산가호', kyuushu: '구종구패', suufon: '사풍연타', suucha_riichi: '사가리치', suukaikan: '사깡유국' };
    info.draw = `도중유국 · ${ABORT[result.reason]}`;
  }
  return info;
}
