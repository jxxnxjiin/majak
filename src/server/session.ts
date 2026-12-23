/**
 * 대국 세션: 사람 1~4명 + 나머지 봇이 반장전(또는 동풍전) 하나를 친다.
 *
 * 통신 방식(WebSocket 등)은 모른다. 사람 자리마다 메시지를 내보낼 send 함수만 붙였다 뗐다 한다.
 * 그래서 브라우저 새로고침으로 연결이 끊겨도 판은 그대로 기다리고, 다시 붙으면 이어서 친다.
 *
 * 사람 자리 하나하나에 토큰이 있다. 방장 자리는 만들 때부터 주인이 있고, 나머지 자리는 join 으로
 * 잡는다. 사람 자리가 다 찰 때까지 첫 국을 시작하지 않는다 (대기실). 다시 접속할 땐 토큰으로 자기 자리에 붙는다.
 *
 * 둔 행동은 전부 패보(kifu)에 쌓고, 바뀔 때마다 onSave 로 넘긴다. 서버가 재시작되면
 * 저장된 패보를 opts.kifu 로 넘겨 같은 자리부터 이어서 친다.
 */
import { randomUUID } from 'node:crypto';
import { nextRoundConfig, ranking, startMatch, type MatchLength, type MatchState } from '../core/match.ts';
import { DEFAULT_RULES, type RuleConfig } from '../core/rules.ts';
import { actingSeats, eventFor, sameAction, viewFor, visibleCounts, type Action, type GameEvent, type PlayerView, type RoundState } from '../core/round.ts';
import { uraDoraIndicators } from '../core/wall.ts';
import { discardOptions } from '../core/shanten.ts';
import { countsFromTiles } from '../core/tiles.ts';
import { YAKU_NAMES } from '../core/scoring/score.ts';
import type { Seat } from '../core/hand.ts';
import { playRound, type LoggedAction } from '../game/playRound.ts';
import { matchConfigOf, newKifu, newKifuRound, replayKifu, settleRound, type Kifu } from '../game/kifu.ts';
import { formatMeld, LIMIT_NAMES, t } from '../game/textLog.ts';
import { RuleBot, type BotLevel } from '../players/ruleBot.ts';
import type { Player } from '../players/types.ts';
import type { ClientMsg, DiscardHint, LobbySeat, RoundEndInfo, ServerMsg } from './protocol.ts';
import type { SavedHuman, SavedSession, SeatResult } from './store.ts';

export type Send = (msg: ServerMsg) => void;

export class SessionClosedError extends Error {}

/** 프론트에서 정할 수 있는 봇 생각 시간 상한 */
export const MAX_BOT_DELAY_MS = 5000;
/** 사람 이름 최대 길이 */
export const MAX_NAME_LENGTH = 12;

const SEATS: readonly Seat[] = [0, 1, 2, 3];
const BOT_NAMES = ['냥봇', '멍봇', '삐봇', '꿀봇'];
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const WIND = ['東', '南', '西', '北'];
const SUIT_KO = ['만', '통', '삭'];
/** 로그용 패 이름: 3만 / 5통 / 7삭 / 東 */
const tileKo = (tile: number) => {
  const k = tile >> 2;
  return k >= 27 ? t(tile) : `${(k % 9) + 1}${SUIT_KO[Math.floor(k / 9)]}`;
};

/** 사람 쪽 Player: decide 가 불리면 그 자리 클라이언트에 묻고, 답이 올 때까지 기다린다 */
class RemotePlayer implements Player {
  name: string;
  private session: GameSession;
  private seat: Seat;
  pending: { legal: Action[]; hints: DiscardHint[]; resolve: (a: Action) => void; reject: (e: Error) => void } | null = null;

  constructor(name: string, seat: Seat, session: GameSession) {
    this.name = name;
    this.seat = seat;
    this.session = session;
  }

  decide(view: PlayerView, legal: Action[]): Promise<Action> {
    // 선택지가 패스뿐이면 묻지 않는다
    if (legal.length === 1 && legal[0].type === 'pass') return Promise.resolve(legal[0]);
    return new Promise((resolve, reject) => {
      this.pending = { legal, hints: hintsFor(view, legal), resolve, reject };
      this.session.sendAsk(this.seat);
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

/** 사람 자리 하나: 주인(토큰), 접속, 그 자리 시점의 마지막 화면 */
interface HumanSeat {
  seat: Seat;
  player: RemotePlayer;
  token: string;
  /** 전적의 주인. 본인에게만 보낸다 */
  playerId: string | null;
  /** 누가 이 자리를 잡았나 (방장 자리는 처음부터) */
  joined: boolean;
  send: Send | null;
  lastView: PlayerView | null;
  /** 국 결과 화면에서 다음 국을 눌렀나 */
  readyNext: boolean;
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
    const action = await this.inner.decide(view, legal);
    if (this.inner instanceof RuleBot && this.inner.lastReason) this.session.botReason(this.name, this.inner.lastReason);
    return action;
  }
}

function hintsFor(view: PlayerView, legal: Action[]): DiscardHint[] {
  if (!legal.some((a) => a.type === 'discard')) return [];
  const opts = discardOptions(countsFromTiles(view.hand.concealed), view.hand.melds.length, visibleCounts(view));
  return opts.map((o) => ({ kind: o.kind, shanten: o.shanten, ukeire: o.ukeire, ukeireCount: o.ukeireCount }));
}

/** 사람 이름 다듬기: 앞뒤 공백 제거, 길이 제한. 비면 null */
export function cleanName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const s = name.trim().slice(0, MAX_NAME_LENGTH);
  return s || null;
}

export interface SessionOptions {
  seed: string;
  length?: MatchLength;
  /** 룰 (기본 DEFAULT_RULES). 패보에서 이어서 칠 땐 패보 것을 씀 */
  rules?: RuleConfig;
  /** 사람이 앉는 자리들 (기본 [0]). 첫 자리가 방장 */
  humanSeats?: Seat[];
  /** 방장 이름 */
  humanName?: string;
  /** 방장의 전적 주인 (없으면 새로 만든다) */
  playerId?: string;
  /** 봇 타패 간격 (ms, 기본 1000). 테스트에선 0 */
  botDelayMs?: number;
  /** 봇 자리(좌석 순, 사람 자리 빼고)의 강도. 개수는 4 - 사람 수. 기본 전원 hard */
  bots?: BotLevel[];
  /** 봇 판단 이유를 로그에 (디버그용 치트, 기본 꺼짐. 사람이 둘 이상이면 못 켬) */
  showBotReasons?: boolean;
  /** 저장해 둔 패보에서 이어서 칠 때. seed / length / 이름 / 사람 자리는 패보 것을 쓴다 */
  kifu?: Kifu;
  /** 패보와 같이 저장해 둔 사람 자리 (토큰, 참가 여부). 없으면 패보의 사람 자리에 새 토큰 */
  humans?: SavedHuman[];
  /** 패보나 설정이 바뀔 때마다 호출 (저장소에 쓰기) */
  onSave?: (rec: SavedSession) => void;
}

export class GameSession {
  readonly id: string;
  /** 사람 자리들 (좌석 순) */
  readonly humanSeats: Seat[];
  /** 방장 자리: 봇 생각 시간 같은 설정은 방장만 바꾼다 */
  readonly hostSeat: Seat;
  readonly names: string[];
  private players: Player[];
  private humans = new Map<Seat, HumanSeat>();
  private closed = false;
  private started = false;
  private lastRoundEnd: RoundEndInfo | null = null;
  private waitNext: (() => void) | null = null;
  private waitJoin: (() => void) | null = null;
  private finalRanking: Extract<ServerMsg, { type: 'matchEnd' }>['ranking'] | null = null;
  /** 이 세션이 메모리에 있는 동안 끝난 국들의 사람별 성적 (저장용) */
  private results: SeatResult[] = [];
  private logTail: string[] = [];
  readonly opts: { seed: string; length: MatchLength; botDelayMs: number; showBotReasons: boolean };
  /** 좌석별 봇 강도 (사람 자리는 null) */
  readonly levels: Array<BotLevel | null>;
  private readonly kifu: Kifu;
  private readonly onSave: ((rec: SavedSession) => void) | undefined;
  /** 패보나 설정이 마지막으로 바뀐 시각 */
  private updatedAt = new Date().toISOString();
  /** run() 이 끝나면 resolve */
  readonly done: Promise<void>;

  constructor(id: string, opts: SessionOptions) {
    this.id = id;
    const k = opts.kifu;
    // 사람 자리: 패보가 있으면 패보에서, 없으면 옵션에서
    const humanSeats: Seat[] = k
      ? SEATS.filter((s) => k.players[s].kind === 'human')
      : [...new Set<Seat>(opts.humanSeats ?? [0])].sort((a, b) => a - b);
    if (humanSeats.length < 1 || !humanSeats.every((s) => (SEATS as readonly number[]).includes(s))) {
      throw new Error(`사람 자리가 이상함: ${JSON.stringify(opts.humanSeats)}`);
    }
    const botSeats = SEATS.filter((s) => !humanSeats.includes(s));
    if (!k && opts.bots && opts.bots.length !== botSeats.length) {
      throw new Error(`봇 강도는 ${botSeats.length}개여야 함 (받은 것 ${opts.bots.length}개)`);
    }
    this.humanSeats = humanSeats;
    // 방장 = 저장된 자리 목록이나 옵션의 첫 자리
    const host = opts.humans?.[0]?.seat ?? opts.humanSeats?.[0];
    this.hostSeat = host !== undefined && humanSeats.includes(host) ? host : humanSeats[0];
    // opts 에 undefined 로 들어온 값이 기본값을 덮어쓰지 않게 ?? 로 채운다
    this.opts = {
      seed: String(k?.seed ?? opts.seed),
      length: k?.length ?? opts.length ?? 'south',
      botDelayMs: opts.botDelayMs ?? 1000,
      showBotReasons: (opts.showBotReasons ?? false) && humanSeats.length === 1,
    };
    // 봇 자리마다 강도. 패보에서 이어 치면 패보 것 (강도가 없던 옛 패보는 hard = SimpleBot)
    this.levels = SEATS.map((s) => {
      if (humanSeats.includes(s)) return null;
      return k ? (k.players[s].level ?? 'hard') : (opts.bots?.[botSeats.indexOf(s)] ?? 'hard');
    });
    const saved = new Map((opts.humans ?? []).map((h) => [h.seat, h]));
    let guest = 1;
    this.players = SEATS.map((s) => {
      if (humanSeats.includes(s)) {
        const isHost = s === this.hostSeat;
        const name = k ? k.players[s].name : isHost ? (cleanName(opts.humanName) ?? '나') : `손님${guest++}`;
        const player = new RemotePlayer(name, s, this);
        const h = saved.get(s);
        // 패보에서 이어 치는데 저장된 자리 정보가 없으면 (옛 저장 파일) 이미 다 앉아 있던 것으로 본다
        const joined = h ? h.joined : isHost || (k !== undefined && k.rounds.length > 0);
        this.humans.set(s, { seat: s, player, token: h?.token ?? randomUUID(), playerId: h ? h.playerId : isHost ? (opts.playerId ?? randomUUID()) : null, joined, send: null, lastView: null, readyNext: false });
        return player;
      }
      const name = k ? k.players[s].name : BOT_NAMES[botSeats.indexOf(s)];
      return new Paced(new RuleBot(name, this.levels[s]!, `${this.opts.seed}:bot:${s}`), this);
    });
    this.names = this.players.map((p) => p.name);
    this.kifu =
      k ??
      newKifu(
        { seed: this.opts.seed, length: this.opts.length, rules: opts.rules ?? DEFAULT_RULES },
        this.players.map((p, s) => (this.levels[s] === null ? { name: p.name, kind: 'human' } : { name: p.name, kind: 'bot', level: this.levels[s]! })),
      );
    this.onSave = opts.onSave;
    this.done = this.run().catch((e) => {
      if (!(e instanceof SessionClosedError)) {
        console.error(`[session ${id}]`, e);
        this.broadcast({ type: 'error', message: `서버 오류: ${(e as Error).message}` });
      }
    });
  }

  // ---------- 자리와 연결 ----------

  /** 토큰으로 자리 찾기. 토큰이 없으면 사람이 한 명뿐인 세션에서만 그 자리 (예전 클라이언트 호환) */
  seatForToken(token: string | undefined): Seat | null {
    if (token === undefined) return this.humanSeats.length === 1 ? this.hostSeat : null;
    for (const h of this.humans.values()) if (h.joined && h.token === token) return h.seat;
    return null;
  }

  /** 빈 사람 자리 하나 잡기. 대국이 시작됐거나 자리가 없으면 에러 문자열 */
  claimSeat(name: unknown, playerId: string = randomUUID()): Seat | string {
    if (this.closed) return '끝난 방';
    const free = [...this.humans.values()].find((h) => !h.joined);
    if (!free) return '빈 자리가 없음';
    free.joined = true;
    // 같은 사람이 두 자리에 앉으면 (탭 두 개) 전적은 먼저 앉은 자리에만 남긴다
    free.playerId = [...this.humans.values()].some((h) => h.playerId === playerId) ? null : playerId;
    const clean = cleanName(name);
    if (clean) {
      free.player.name = clean;
      this.names[free.seat] = clean;
      this.kifu.players[free.seat].name = clean;
    }
    this.save();
    this.log(`${this.names[free.seat]} 님이 들어왔어요`);
    this.sendLobby();
    if ([...this.humans.values()].every((h) => h.joined)) {
      const w = this.waitJoin;
      this.waitJoin = null;
      w?.();
    }
    return free.seat;
  }

  /** 이 자리에 붙어 있는 클라이언트 수 (0 이면 서버가 세션을 언젠가 내린다) */
  get connectedCount(): number {
    let n = 0;
    for (const h of this.humans.values()) if (h.send) n++;
    return n;
  }

  /** 클라이언트를 자리에 연결. 지금 상태를 처음부터 다시 보내준다. 같은 자리에 붙어 있던 연결은 밀려난다 */
  attach(seat: Seat, send: Send): void {
    const h = this.humanAt(seat);
    const old = h.send;
    h.send = send;
    if (old && old !== send) old({ type: 'error', message: 'replaced: 다른 화면에서 이 자리에 접속했어요' });
    send({
      type: 'session', id: this.id, seat, token: h.token, hostSeat: this.hostSeat, humanSeats: this.humanSeats,
      names: this.names, levels: this.levels, botDelayMs: this.opts.botDelayMs, showBotReasons: this.opts.showBotReasons,
      playerId: h.playerId,
    });
    for (const text of this.logTail) send({ type: 'log', text });
    if (h.lastView) send({ type: 'view', view: h.lastView });
    this.sendLobby();
    if (this.finalRanking) send({ type: 'matchEnd', ranking: this.finalRanking });
    else if (this.waitNext && this.lastRoundEnd) send({ type: 'roundEnd', info: this.lastRoundEnd });
    else this.sendAsk(seat);
  }

  detach(seat: Seat, send: Send): void {
    const h = this.humans.get(seat);
    if (h && h.send === send) {
      h.send = null;
      this.sendLobby();
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    for (const h of this.humans.values()) {
      h.send = null;
      h.player.pending?.reject(new SessionClosedError());
      h.player.pending = null;
    }
  }

  throwIfClosed(): void {
    if (this.closed) throw new SessionClosedError();
  }

  get ended(): boolean {
    return this.finalRanking !== null || this.closed;
  }

  /** seat 자리 클라이언트가 보낸 메시지 */
  handle(seat: Seat, msg: ClientMsg): void {
    const h = this.humanAt(seat);
    const reply = (message: string) => h.send?.({ type: 'error', message });
    if (msg.type === 'action') {
      const err = h.player.answer(msg.action);
      if (err) reply(err);
    } else if (msg.type === 'next') {
      if (!this.waitNext) return;
      h.readyNext = true;
      if ([...this.humans.values()].every((x) => x.readyNext)) {
        const w = this.waitNext;
        this.waitNext = null;
        w();
      } else {
        this.sendLobby();
      }
    } else if (msg.type === 'config') {
      if (seat !== this.hostSeat) {
        reply('설정은 방장만 바꿀 수 있어요');
        return;
      }
      if (msg.botDelayMs !== undefined) {
        const ms = Number(msg.botDelayMs);
        if (!Number.isFinite(ms)) {
          reply(`봇 생각 시간이 숫자가 아님: ${msg.botDelayMs}`);
          return;
        }
        this.opts.botDelayMs = Math.round(Math.min(MAX_BOT_DELAY_MS, Math.max(0, ms)));
        this.save();
      }
      if (typeof msg.showBotReasons === 'boolean') {
        if (msg.showBotReasons && this.humanSeats.length > 1) reply('사람이 둘 이상이면 봇 판단 이유는 못 켜요');
        else this.opts.showBotReasons = msg.showBotReasons;
      }
    }
  }

  /** 봇 판단 이유 한 줄 (켜 뒀을 때만) */
  botReason(name: string, reason: string): void {
    if (this.opts.showBotReasons) this.log(`🤖 ${name} · ${reason}`);
  }

  sendAsk(seat: Seat): void {
    const h = this.humanAt(seat);
    const p = h.player.pending;
    if (p) h.send?.({ type: 'ask', legal: p.legal, hints: p.hints });
  }

  /** 자리 현황 (대기실, 접속 상태, 다음 국 대기) */
  lobby(): Extract<ServerMsg, { type: 'lobby' }> {
    const seats: LobbySeat[] = SEATS.map((s) => {
      const h = this.humans.get(s);
      return h
        ? { seat: s, name: this.names[s], kind: 'human', level: null, joined: h.joined, connected: h.send !== null }
        : { seat: s, name: this.names[s], kind: 'bot', level: this.levels[s], joined: true, connected: true };
    });
    const waitingNext = this.waitNext ? [...this.humans.values()].filter((h) => !h.readyNext).map((h) => h.seat) : [];
    return { type: 'lobby', seats, started: this.started, waitingNext };
  }

  /** 저장용 스냅숏 (패보는 복사본) */
  snapshot(): SavedSession {
    return {
      id: this.id,
      // 방장 자리를 맨 앞에
      humans: [...this.humans.values()]
        .sort((a, b) => Number(b.seat === this.hostSeat) - Number(a.seat === this.hostSeat))
        .map((h) => ({ seat: h.seat, token: h.token, joined: h.joined, playerId: h.playerId })),
      botDelayMs: this.opts.botDelayMs,
      ranking: this.finalRanking?.map(({ seat, score }) => ({ seat, score })) ?? null,
      updatedAt: this.updatedAt,
      results: [...this.results],
      kifu: { ...this.kifu, players: this.kifu.players.map((p) => ({ ...p })), rounds: this.kifu.rounds.map((r) => ({ ...r, log: [...r.log], penalties: [...r.penalties] })) },
    };
  }

  private humanAt(seat: Seat): HumanSeat {
    const h = this.humans.get(seat);
    if (!h) throw new Error(`사람 자리가 아님: ${seat}`);
    return h;
  }

  private save(): void {
    this.updatedAt = new Date().toISOString();
    if (this.closed || !this.onSave) return;
    this.onSave(this.snapshot());
  }

  private broadcast(msg: ServerMsg): void {
    for (const h of this.humans.values()) h.send?.(msg);
  }

  private sendLobby(): void {
    if (!this.closed) this.broadcast(this.lobby());
  }

  private log(text: string): void {
    this.logTail.push(text);
    if (this.logTail.length > 200) this.logTail.shift();
    this.broadcast({ type: 'log', text });
  }

  /**
   * 사람마다 자기 시점의 화면을 보낸다. "누가 이 패를 울거나 론할 수 있다"는 숨은 정보라서
   * response 단계는 고를 수 있는 사람에게만 알린다.
   * - 봇만 고민 중이거나, 여럿 중 일부의 답만 적용된 중간 상태면: 보내지 않는다 (바로 다음 상태가 온다)
   * - 다른 사람이 고민 중이면: 버린 패는 보이되 아직 버린 사람 차례인 것처럼 보낸다
   */
  private setViews(s: RoundState): void {
    const ph = s.phase;
    const acting = actingSeats(s);
    if (ph.kind === 'response' && ph.responses.length > 0) return;
    const humanThinking = acting.some((seat) => this.humans.has(seat));
    for (const h of this.humans.values()) {
      const view = viewFor(s, h.seat);
      if (ph.kind === 'response' && !acting.includes(h.seat)) {
        if (!humanThinking) continue;
        view.phase = { kind: 'turn', seat: ph.from, afterCall: false };
      }
      h.lastView = view;
      h.send?.({ type: 'view', view: h.lastView });
    }
  }

  // ---------- 진행 ----------

  private async run(): Promise<void> {
    // 사람 자리가 다 찰 때까지 대기실
    if (![...this.humans.values()].every((h) => h.joined)) {
      await new Promise<void>((resolve) => (this.waitJoin = resolve));
      this.throwIfClosed();
    }
    this.started = true;
    this.sendLobby();

    // 저장된 패보가 있으면 그 자리까지 재생
    const restored = this.kifu.rounds.length > 0 ? replayKifu(this.kifu) : null;
    let match = restored?.match ?? startMatch(matchConfigOf(this.kifu));
    let resume: LoggedAction[] | undefined;
    if (restored?.round) {
      if (restored.round.phase.kind === 'ended') {
        // 국은 끝났고 다음 국 버튼을 기다리던 중
        for (const h of this.humans.values()) h.lastView = viewFor(restored.round, h.seat);
        await this.roundEnded(restored.matchBefore, match, restored.round);
      } else {
        resume = this.kifu.rounds.at(-1)!.log;
      }
    }

    let guard = 0;
    while (!match.ended) {
      if (++guard > 200) throw new Error('국이 너무 많음');
      if (!resume) {
        this.kifu.rounds.push(newKifuRound());
        this.save();
      }
      const { log, penalties } = this.kifu.rounds.at(-1)!;
      const rec = await playRound(nextRoundConfig(match), this.players, {
        resume: resume ? [...resume] : undefined,
        onAction: (entry) => {
          log.push(entry);
          this.save();
        },
        onState: (s) => {
          this.throwIfClosed();
          this.setViews(s);
        },
        onEvent: (e) => {
          for (const h of this.humans.values()) h.send?.({ type: 'event', event: eventFor(e, h.seat) });
          const line = describeEvent(e, this.names);
          if (line) this.log(line);
        },
      });
      resume = undefined;
      const before = match;
      match = settleRound(match, rec.final, penalties);
      await this.roundEnded(before, match, rec.final);
    }
    this.finalRanking = ranking(match.scores).map((seat) => ({ seat, name: this.names[seat], score: match.scores[seat] }));
    this.save();
    this.log(`종국! ${this.finalRanking.map((r, i) => `${i + 1}위 ${r.name} ${r.score}`).join(' · ')}`);
    this.broadcast({ type: 'matchEnd', ranking: this.finalRanking });
  }

  /** 국 결과를 보여주고 사람 전원이 다음 국 버튼을 누를 때까지 기다림 */
  private async roundEnded(before: MatchState, after: MatchState, final: RoundState): Promise<void> {
    this.lastRoundEnd = roundEndInfo(before, after, final, this.names);
    this.results.push(...this.humanSeats.map((seat) => seatResult(before.history.length, seat, final)));
    this.save();
    for (const h of this.humans.values()) h.readyNext = false;
    await new Promise<void>((resolve) => {
      this.waitNext = resolve;
      this.broadcast({ type: 'roundEnd', info: this.lastRoundEnd! });
      this.sendLobby();
    });
    this.throwIfClosed();
    this.sendLobby();
  }
}

/** 사람 눈에 보이는 이벤트만 로그로 (남의 쯔모패는 비밀) */
export function describeEvent(e: GameEvent, names: readonly string[]): string | null {
  const n = (seat: number) => names[seat];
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

/** 끝난 국에서 한 사람의 성적 */
export function seatResult(round: number, seat: Seat, s: RoundState): SeatResult {
  if (s.phase.kind !== 'ended') throw new Error('끝나지 않은 국');
  const wins = s.phase.result.type === 'win' ? s.phase.result.wins : [];
  const win = wins.find((w) => w.winner === seat);
  const points = (w: NonNullable<typeof win>): number => {
    if (w.from !== null) return w.score.ron;
    return seat === s.config.dealer ? w.score.tsumoNonDealer * 3 : w.score.tsumoDealer + w.score.tsumoNonDealer * 2;
  };
  return {
    round,
    seat,
    won: win !== undefined,
    dealtIn: wins.some((w) => w.from === seat),
    riichi: s.seats[seat].riichi !== null,
    called: s.hands[seat].melds.some((m) => m.type !== 'ankan'),
    winPoints: win ? points(win) : null,
  };
}

export function roundEndInfo(before: MatchState, after: MatchState, s: RoundState, names: string[]): RoundEndInfo {
  if (s.phase.kind !== 'ended') throw new Error('끝나지 않은 국');
  const { result, settlement } = s.phase;
  const title = `${WIND[Math.floor(before.roundIndex / 4)]}${(before.roundIndex % 4) + 1}국 ${before.honba}본장`;
  const ura = uraDoraIndicators(s.wall);
  const info: RoundEndInfo = {
    title,
    wins: [],
    draw: null,
    tenpaiHands: [],
    deltas: [...settlement.deltas],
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
