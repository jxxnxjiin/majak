/**
 * 대국 세션: 사람 1명 + 봇 3명이 반장전(또는 동풍전) 하나를 친다.
 *
 * 통신 방식(WebSocket 등)은 모른다. 메시지를 내보낼 send 함수만 붙였다 뗐다 한다.
 * 그래서 브라우저 새로고침으로 연결이 끊겨도 판은 그대로 기다리고, 다시 붙으면 이어서 친다.
 *
 * 둔 행동은 전부 패보(kifu)에 쌓고, 바뀔 때마다 onSave 로 넘긴다. 서버가 재시작되면
 * 저장된 패보를 opts.kifu 로 넘겨 같은 자리부터 이어서 친다.
 */
import { applyRoundResult, nextRoundConfig, ranking, startMatch, type MatchLength, type MatchState } from '../core/match.ts';
import { DEFAULT_RULES, type RuleConfig } from '../core/rules.ts';
import { eventFor, sameAction, viewFor, visibleCounts, type Action, type GameEvent, type PlayerView, type RoundState } from '../core/round.ts';
import { uraDoraIndicators } from '../core/wall.ts';
import { discardOptions } from '../core/shanten.ts';
import { countsFromTiles } from '../core/tiles.ts';
import { YAKU_NAMES } from '../core/scoring/score.ts';
import type { Seat } from '../core/hand.ts';
import { playRound, type LoggedAction } from '../game/playRound.ts';
import { matchConfigOf, newKifu, replayKifu, type Kifu } from '../game/kifu.ts';
import { formatMeld, LIMIT_NAMES, t } from '../game/textLog.ts';
import { RuleBot, type BotLevel } from '../players/ruleBot.ts';
import type { Player } from '../players/types.ts';
import type { ClientMsg, DiscardHint, RoundEndInfo, ServerMsg } from './protocol.ts';
import { SAVED_SESSION_VERSION, type SavedSession } from './store.ts';

export type Send = (msg: ServerMsg) => void;

export class SessionClosedError extends Error {}

/** 프론트에서 정할 수 있는 봇 생각 시간 상한 */
export const MAX_BOT_DELAY_MS = 5000;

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
  pending: { legal: Action[]; hints: DiscardHint[]; resolve: (a: Action) => void; reject: (e: Error) => void } | null = null;

  constructor(name: string, session: GameSession) {
    this.name = name;
    this.session = session;
  }

  decide(view: PlayerView, legal: Action[]): Promise<Action> {
    // 선택지가 패스뿐이면 묻지 않는다
    if (legal.length === 1 && legal[0].type === 'pass') return Promise.resolve(legal[0]);
    return new Promise((resolve, reject) => {
      this.pending = { legal, hints: hintsFor(view, legal), resolve, reject };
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

export interface SessionOptions {
  seed: string;
  length?: MatchLength;
  /** 룰 (기본 DEFAULT_RULES). 패보에서 이어서 칠 땐 패보 것을 씀 */
  rules?: RuleConfig;
  /** 사람이 앉는 자리 (기본 0 = 동가) */
  humanSeat?: Seat;
  humanName?: string;
  /** 봇 타패 간격 (ms, 기본 1000). 테스트에선 0 */
  botDelayMs?: number;
  /** 봇 자리(좌석 순, 사람 자리 빼고)의 강도. 기본 전원 hard */
  bots?: BotLevel[];
  /** 봇 판단 이유를 로그에 (디버그용 치트, 기본 꺼짐) */
  showBotReasons?: boolean;
  /** 저장해 둔 패보에서 이어서 칠 때. seed / length / 이름은 패보 것을 쓴다 */
  kifu?: Kifu;
  /** 패보나 설정이 바뀔 때마다 호출 (저장소에 쓰기) */
  onSave?: (rec: SavedSession) => void;
}

export class GameSession {
  readonly id: string;
  readonly seat: Seat;
  readonly names: string[];
  private players: Player[];
  private human: RemotePlayer;
  private send: Send | null = null;
  private closed = false;
  private lastView: PlayerView | null = null;
  private lastRoundEnd: RoundEndInfo | null = null;
  private waitNext: (() => void) | null = null;
  private finalRanking: Extract<ServerMsg, { type: 'matchEnd' }>['ranking'] | null = null;
  private logTail: string[] = [];
  readonly opts: Required<Omit<SessionOptions, 'kifu' | 'onSave' | 'rules' | 'bots'>>;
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
    // opts 에 undefined 로 들어온 값이 기본값을 덮어쓰지 않게 ?? 로 채운다
    const k = opts.kifu;
    const humanSeat = opts.humanSeat ?? 0;
    this.opts = {
      seed: String(k?.seed ?? opts.seed),
      length: k?.length ?? opts.length ?? 'south',
      humanSeat,
      humanName: k?.players[humanSeat].name ?? opts.humanName ?? '나',
      botDelayMs: opts.botDelayMs ?? 1000,
      showBotReasons: opts.showBotReasons ?? false,
    };
    this.seat = this.opts.humanSeat;
    this.human = new RemotePlayer(this.opts.humanName, this);
    // 봇 자리마다 이름과 강도. 패보에서 이어 치면 패보 것 (강도가 없던 옛 패보는 hard = SimpleBot)
    const seats = [0, 1, 2, 3] as Seat[];
    const botSeats = seats.filter((s) => s !== this.seat);
    const defaultNames = ['냥봇', '멍봇', '삐봇'];
    this.levels = seats.map((s) => {
      if (s === this.seat) return null;
      return k ? (k.players[s].level ?? 'hard') : (opts.bots?.[botSeats.indexOf(s)] ?? 'hard');
    });
    this.players = seats.map((s) => {
      if (s === this.seat) return this.human;
      const name = k ? k.players[s].name : defaultNames[botSeats.indexOf(s)];
      return new Paced(new RuleBot(name, this.levels[s]!, `${this.opts.seed}:bot:${s}`), this);
    });
    this.names = this.players.map((p) => p.name);
    this.kifu =
      k ??
      newKifu(
        { seed: this.opts.seed, length: this.opts.length, rules: opts.rules ?? DEFAULT_RULES },
        this.players.map((p, s) => (p === this.human ? { name: p.name, kind: 'human' } : { name: p.name, kind: 'bot', level: this.levels[s]! })),
      );
    this.onSave = opts.onSave;
    this.done = this.run().catch((e) => {
      if (!(e instanceof SessionClosedError)) {
        console.error(`[session ${id}]`, e);
        this.emit({ type: 'error', message: `서버 오류: ${(e as Error).message}` });
      }
    });
  }

  // ---------- 연결 ----------

  /** 클라이언트 연결. 지금 상태를 처음부터 다시 보내준다 */
  attach(send: Send): void {
    this.send = send;
    send({
      type: 'session', id: this.id, seat: this.seat, names: this.names, levels: this.levels,
      botDelayMs: this.opts.botDelayMs, showBotReasons: this.opts.showBotReasons,
    });
    for (const text of this.logTail) send({ type: 'log', text });
    if (this.lastView) send({ type: 'view', view: this.lastView });
    if (this.finalRanking) send({ type: 'matchEnd', ranking: this.finalRanking });
    else if (this.waitNext && this.lastRoundEnd) send({ type: 'roundEnd', info: this.lastRoundEnd });
    else this.sendAsk();
  }

  detach(send: Send): void {
    if (this.send === send) this.send = null;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.send = null;
    this.human.pending?.reject(new SessionClosedError());
    this.human.pending = null;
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
    } else if (msg.type === 'next') {
      const w = this.waitNext;
      this.waitNext = null;
      w?.();
    } else if (msg.type === 'config') {
      if (msg.botDelayMs !== undefined) {
        const ms = Number(msg.botDelayMs);
        if (!Number.isFinite(ms)) {
          this.emit({ type: 'error', message: `봇 생각 시간이 숫자가 아님: ${msg.botDelayMs}` });
          return;
        }
        this.opts.botDelayMs = Math.round(Math.min(MAX_BOT_DELAY_MS, Math.max(0, ms)));
        this.save();
      }
      if (typeof msg.showBotReasons === 'boolean') this.opts.showBotReasons = msg.showBotReasons;
    }
  }

  /** 봇 판단 이유 한 줄 (켜 뒀을 때만) */
  botReason(name: string, reason: string): void {
    if (this.opts.showBotReasons) this.log(`🤖 ${name} · ${reason}`);
  }

  sendAsk(): void {
    const p = this.human.pending;
    if (p) this.emit({ type: 'ask', legal: p.legal, hints: p.hints });
  }

  /** 저장용 스냅숏 (패보는 복사본) */
  snapshot(): SavedSession {
    return {
      version: SAVED_SESSION_VERSION,
      id: this.id,
      humanSeat: this.seat,
      botDelayMs: this.opts.botDelayMs,
      ended: this.finalRanking !== null,
      updatedAt: this.updatedAt,
      kifu: { ...this.kifu, players: this.kifu.players.map((p) => ({ ...p })), rounds: this.kifu.rounds.map((r) => [...r]) },
    };
  }

  private save(): void {
    this.updatedAt = new Date().toISOString();
    if (this.closed || !this.onSave) return;
    this.onSave(this.snapshot());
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

  private async run(): Promise<void> {
    // 저장된 패보가 있으면 그 자리까지 재생
    const restored = this.kifu.rounds.length > 0 ? replayKifu(this.kifu) : null;
    let match = restored?.match ?? startMatch(matchConfigOf(this.kifu));
    let resume: LoggedAction[] | undefined;
    if (restored?.round) {
      if (restored.round.phase.kind === 'ended') {
        // 국은 끝났고 다음 국 버튼을 기다리던 중
        this.lastView = viewFor(restored.round, this.seat);
        await this.roundEnded(restored.matchBefore, match, restored.round);
      } else {
        resume = this.kifu.rounds.at(-1)!;
      }
    }

    let guard = 0;
    while (!match.ended) {
      if (++guard > 200) throw new Error('국이 너무 많음');
      if (!resume) {
        this.kifu.rounds.push([]);
        this.save();
      }
      const log = this.kifu.rounds.at(-1)!;
      const rec = await playRound(nextRoundConfig(match), this.players, {
        resume: resume ? [...resume] : undefined,
        onAction: (entry) => {
          log.push(entry);
          this.save();
        },
        onState: (s) => {
          this.throwIfClosed();
          this.lastView = viewFor(s, this.seat);
          this.emit({ type: 'view', view: this.lastView });
        },
        onEvent: (e) => {
          this.emit({ type: 'event', event: eventFor(e, this.seat) });
          const line = describeEvent(e, this.names);
          if (line) this.log(line);
        },
      });
      resume = undefined;
      const before = match;
      match = applyRoundResult(match, rec.final);
      await this.roundEnded(before, match, rec.final);
    }
    this.finalRanking = ranking(match.scores).map((seat) => ({ seat, name: this.names[seat], score: match.scores[seat] }));
    this.save();
    this.log(`종국! ${this.finalRanking.map((r, i) => `${i + 1}위 ${r.name} ${r.score}`).join(' · ')}`);
    this.emit({ type: 'matchEnd', ranking: this.finalRanking });
  }

  /** 국 결과를 보여주고 다음 국 버튼을 누를 때까지 기다림 */
  private async roundEnded(before: MatchState, after: MatchState, final: RoundState): Promise<void> {
    this.lastRoundEnd = roundEndInfo(before, after, final, this.names);
    await new Promise<void>((resolve) => {
      this.waitNext = resolve;
      this.emit({ type: 'roundEnd', info: this.lastRoundEnd! });
    });
    this.throwIfClosed();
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
