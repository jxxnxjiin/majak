/**
 * 브라우저(나중엔 3D 클라이언트) ↔ 서버 메시지. 전부 JSON.
 *
 * 서버는 각 플레이어에게 자기 시점(PlayerView)만 보낸다. 남의 손패나 패산은 절대 안 나감.
 * 할 수 있는 행동도 서버가 계산해서 보내고, 클라이언트는 그중 하나를 골라 돌려준다.
 *
 * 판이 바뀌면 무슨 일이 있었는지(event)를 먼저 보내고, 이어서 바뀐 뒤 상태(view)를 보낸다.
 * 화면은 view 를 기준으로 그리고, event 는 애니메이션/강조/로그에 쓴다.
 *
 * 접속하면 서버가 먼저 welcome(프로토콜 버전)을 보낸다. 클라이언트는 hello/new 에 자기가 아는
 * 버전을 실어 보내고, 다르면 서버가 protocol-mismatch 에러로 거절한다.
 */
import type { Action, PlayerView, PublicEvent } from '../core/round.ts';
import type { RuleConfig } from '../core/rules.ts';
import type { Hand, Seat } from '../core/hand.ts';
import type { Kind, TileId } from '../core/tiles.ts';
import type { MatchLength } from '../core/match.ts';
import type { Kifu } from '../game/kifu.ts';
import { isBotLevel, type BotLevel } from '../players/ruleBot.ts';

/** 메시지 모양이 바뀌면 올린다. 1 = M5, 2 = M7 (event, welcome, 룰 옵션), 3 = 멀티플레이 LAN (사람 여러 명: join, 토큰, lobby) */
export const PROTOCOL_VERSION = 3;

// ---------- 클라이언트 → 서버 ----------

export type ClientMsg =
  /** 접속 직후. 예전 세션 id 와 자리 토큰이 있으면 그 자리에 다시 붙는다 (사람 1명 세션은 토큰 없이도 됨) */
  | { type: 'hello'; protocolVersion: number; sessionId?: string; token?: string }
  /**
   * 새 대국. rules 는 기본 룰에서 바꿀 것만. humans = 사람 수 (기본 1, 보낸 사람이 방장이고 0번 자리).
   * seed 는 혼자 칠 때만.
   * bots = 봇 자리(좌석 순, 사람 자리 빼고 4 - humans 개)의 강도. name = 방장 이름.
   * playerId = 전적의 주인 (지난번 session 이나 account 로 받은 것. 없으면 서버가 새로 만든다)
   */
  | { type: 'new'; protocolVersion: number; seed?: string; length?: MatchLength; rules?: Partial<RuleConfig>; humans?: number; bots?: BotLevel[]; name?: string; playerId?: string }
  /** 다른 사람이 만든 방의 빈 사람 자리에 앉기. 답으로 session (토큰 포함) 이 온다 */
  | { type: 'join'; protocolVersion: number; sessionId: string; name?: string; playerId?: string }
  /** 회원 가입: 지금 브라우저의 전적(playerId)을 그대로 가져간다. 답은 모두 account */
  | { type: 'register'; loginId: string; password: string; name?: string; playerId?: string }
  | { type: 'login'; loginId: string; password: string }
  /** 이 playerId 의 회원 정보 */
  | { type: 'me'; playerId: string }
  | { type: 'rename'; playerId: string; name: string }
  /** 전적 */
  | { type: 'stats'; playerId: string }
  /** ask 에 대한 답. legal 중 하나여야 함 */
  | { type: 'action'; action: Action }
  /** 국 결과 화면에서 다음 국으로 (사람 전원이 눌러야 넘어감) */
  | { type: 'next' }
  /** 디버그 설정 (방장만). botDelayMs = 봇 생각 시간 (0~5000ms), showBotReasons = 봇 판단 이유를 로그에 (치트) */
  | { type: 'config'; botDelayMs?: number; showBotReasons?: boolean }
  /** 저장된 패보 목록 요청 */
  | { type: 'kifuList' }
  /** 리플레이 열기: 저장된 세션 id 또는 패보 JSON. 열면 지금 세션에서 떨어진다 (돌아갈 땐 hello) */
  | { type: 'replay'; id?: string; kifu?: unknown }
  /** 리플레이에서 round 번째 국(0부터)의 처음 step 개 행동까지 둔 화면을 seat 시점으로 */
  | { type: 'seek'; round: number; step: number; seat?: Seat };

// ---------- 서버 → 클라이언트 ----------

export interface DiscardHint {
  kind: Kind;
  /** 이 패를 버린 뒤 샹텐 (0 = 텐파이) */
  shanten: number;
  /** 유효패 종류와 남은 장수 */
  ukeire: Array<{ kind: Kind; remaining: number }>;
  ukeireCount: number;
}

export interface WinSummary {
  winner: Seat;
  from: Seat | null;
  tile: TileId;
  hand: Hand;
  yaku: Array<{ name: string; han: number; yakuman: number }>;
  dora: number;
  aka: number;
  ura: number;
  han: number;
  fu: number;
  /** 만관/하네만/... 없으면 null */
  limit: string | null;
  uraIndicators: TileId[];
}

export interface RoundEndInfo {
  /** 한 줄 요약 (예: "동2국 1본장") */
  title: string;
  wins: WinSummary[];
  /** 유국이면 사유 문장 */
  draw: string | null;
  /** 유국 때 공개되는 텐파이 손 */
  tenpaiHands: Array<{ seat: Seat; hand: Hand }>;
  deltas: number[];
  scoresAfter: number[];
  matchEnded: boolean;
}

/** 자리 하나의 현황 */
export interface LobbySeat {
  seat: Seat;
  name: string;
  kind: 'human' | 'bot';
  level: BotLevel | null;
  /** 사람 자리에 누가 앉았나 (봇은 항상 true) */
  joined: boolean;
  /** 지금 화면이 붙어 있나 (봇은 항상 true) */
  connected: boolean;
}

export interface KifuListItem {
  id: string;
  updatedAt: string;
  ended: boolean;
  /** 지금 서버 메모리에서 진행 중인 세션 */
  live: boolean;
  seed: string;
  length: MatchLength;
  names: string[];
  rounds: number;
}

export interface ReplayRoundInfo {
  /** "東2국 1본장" */
  title: string;
  /** 이 국의 행동 수 (step 은 0..steps) */
  steps: number;
  ended: boolean;
}

export interface ReplayFrame {
  round: number;
  step: number;
  seat: Seat;
  view: PlayerView;
  /** 방금 둔 행동을 사람 말로 (여러 줄일 수 있음) */
  caption: string[];
  /** 이 국 처음부터 지금까지의 로그 (넘기기 같은 조용한 행동은 빠짐) */
  log: string[];
}

/** 끝까지 친 대국만 센 전적. 비율은 0~1, 셀 것이 없으면 null */
export interface PlayerStats {
  matches: number;
  avgRank: number | null;
  /** 1위부터 4위까지 횟수 */
  ranks: number[];
  rounds: number;
  winRate: number | null;
  dealInRate: number | null;
  riichiRate: number | null;
  callRate: number | null;
  avgWinPoints: number | null;
  /** 최근 대국부터. humans = 사람 수 */
  recent: Array<{ id: string; endedAt: string; length: MatchLength; humans: number; rank: number; score: number }>;
}

export interface Account {
  playerId: string;
  loginId: string;
  name: string;
  /** 하던 판. 어느 기기에서든 이 값으로 hello 하면 이어 한다 */
  resume: { sessionId: string; token: string } | null;
}

export type ServerMsg =
  /** 접속 직후 한 번. 기본 룰은 새 대국 화면의 초기값용 */
  | { type: 'welcome'; protocolVersion: number; defaultRules: RuleConfig }
  /**
   * 자리에 붙음. token = 이 자리로 다시 접속할 때 hello 에 실을 값 (저장해 둘 것).
   * levels = 좌석별 봇 강도 (사람 자리는 null). hostSeat = 설정을 바꿀 수 있는 방장 자리
   */
  | {
      type: 'session'; id: string; seat: Seat; token: string; hostSeat: Seat; humanSeats: Seat[];
      names: string[]; levels: Array<BotLevel | null>; botDelayMs: number; showBotReasons: boolean;
      /** 이 자리의 전적 주인. 비밀 값이라 본인에게만 온다. 같은 사람이 두 자리에 앉으면 둘째 자리는 null (전적 없음) */
      playerId: string | null;
    }
  /** 자리 현황. 누가 들어오거나 나갈 때, 국 결과 화면에서 누가 다음을 눌렀을 때. started = 첫 국 시작함 */
  | { type: 'lobby'; seats: LobbySeat[]; started: boolean; waitingNext: Seat[] }
  /** 판에서 일어난 일 (남의 쯔모패는 가림). 바로 뒤에 바뀐 view 가 온다 */
  | { type: 'event'; event: PublicEvent }
  /** 판 상태가 바뀔 때마다 */
  | { type: 'view'; view: PlayerView }
  /** 내가 결정할 차례. hints 는 타패 후보 분석 (디버그용 도움말) */
  | { type: 'ask'; legal: Action[]; hints: DiscardHint[] }
  /** 사람이 읽을 로그 한 줄 */
  | { type: 'log'; text: string }
  | { type: 'roundEnd'; info: RoundEndInfo }
  | { type: 'matchEnd'; ranking: Array<{ seat: Seat; name: string; score: number }> }
  | { type: 'kifuList'; items: KifuListItem[] }
  /** 리플레이가 열림. kifu 는 파일로 내려받기용 */
  | { type: 'replay'; names: string[]; rounds: ReplayRoundInfo[]; kifu: Kifu }
  | ({ type: 'replayFrame' } & ReplayFrame)
  /** 저장소 없이 켠 서버거나 읽지 못했으면 null */
  | { type: 'stats'; stats: PlayerStats | null }
  /** register / login / me / rename 의 답. 회원이 아니면 null, 실패했으면 error 에 사람이 읽을 이유 */
  | { type: 'account'; account: Account | null; error?: string }
  | { type: 'error'; message: string };

// ---------- 클라이언트 메시지 검사 ----------

const ACTION_TYPES = new Set(['discard', 'tsumo', 'ron', 'pass', 'chi', 'pon', 'minkan', 'ankan', 'kakan', 'kyuushu']);
const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
const optString = (x: unknown) => x === undefined || typeof x === 'string';

/**
 * JSON.parse 결과를 ClientMsg 로. 모양이 틀리면 에러 문자열.
 * 행동(action)은 모양만 본다: 실제로 둘 수 있는지는 세션이 legal 목록과 비교한다.
 */
export function parseClientMsg(raw: unknown): ClientMsg | string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return '메시지는 JSON 객체여야 함';
  const m = raw as Record<string, unknown>;
  switch (m.type) {
    case 'hello':
    case 'new':
    case 'join': {
      if (m.protocolVersion !== PROTOCOL_VERSION) return `protocol-mismatch: 클라이언트 ${String(m.protocolVersion)}, 서버 ${PROTOCOL_VERSION}`;
      if (m.type === 'hello') return optString(m.sessionId) && optString(m.token) ? (m as ClientMsg) : 'sessionId/token 은 문자열';
      if (!optString(m.name) || !optString(m.playerId)) return 'name/playerId 는 문자열';
      if (m.type === 'join') return typeof m.sessionId === 'string' ? (m as ClientMsg) : 'sessionId 가 필요함';
      if (!optString(m.seed)) return 'seed 는 문자열';
      if (m.length !== undefined && m.length !== 'east' && m.length !== 'south') return `length 는 east/south: ${String(m.length)}`;
      if (m.rules !== undefined && (typeof m.rules !== 'object' || m.rules === null || Array.isArray(m.rules))) return 'rules 는 객체';
      if (m.humans !== undefined && !(isInt(m.humans) && m.humans >= 1 && m.humans <= 4)) return 'humans 는 1~4';
      if (m.seed && ((m.humans as number | undefined) ?? 1) > 1) return '사람이 둘 이상이면 seed 를 정할 수 없음 (정한 사람이 패산을 알게 됨)';
      const nBots = 4 - ((m.humans as number | undefined) ?? 1);
      if (m.bots !== undefined && !(Array.isArray(m.bots) && m.bots.length === nBots && m.bots.every(isBotLevel))) return `bots 는 easy/normal/hard ${nBots}개`;
      return m as ClientMsg;
    }
    case 'action': {
      const a = m.action as Record<string, unknown> | null;
      if (!a || typeof a !== 'object' || !ACTION_TYPES.has(a.type as string)) return `action 모양이 이상함: ${JSON.stringify(m.action)}`;
      if (a.tile !== undefined && !isInt(a.tile)) return 'action.tile 은 정수';
      if (a.kind !== undefined && !isInt(a.kind)) return 'action.kind 는 정수';
      if (a.tiles !== undefined && !(Array.isArray(a.tiles) && a.tiles.length === 2 && a.tiles.every(isInt))) return 'action.tiles 는 정수 2개';
      if (a.riichi !== undefined && typeof a.riichi !== 'boolean') return 'action.riichi 는 true/false';
      return m as ClientMsg;
    }
    case 'register':
    case 'login':
      if (typeof m.loginId !== 'string' || typeof m.password !== 'string') return 'loginId/password 는 문자열';
      return optString(m.name) && optString(m.playerId) ? (m as ClientMsg) : 'name/playerId 는 문자열';
    case 'me':
    case 'stats':
      return typeof m.playerId === 'string' ? (m as ClientMsg) : 'playerId 가 필요함';
    case 'rename':
      return typeof m.playerId === 'string' && typeof m.name === 'string' ? (m as ClientMsg) : 'playerId/name 이 필요함';
    case 'next':
    case 'kifuList':
      return m as ClientMsg;
    case 'config':
      if (m.botDelayMs !== undefined && !(typeof m.botDelayMs === 'number' && Number.isFinite(m.botDelayMs))) return `봇 생각 시간이 숫자가 아님: ${String(m.botDelayMs)}`;
      if (m.showBotReasons !== undefined && typeof m.showBotReasons !== 'boolean') return 'showBotReasons 는 true/false';
      return m as ClientMsg;
    case 'replay':
      return optString(m.id) ? (m as ClientMsg) : 'id 는 문자열';
    case 'seek':
      if (!isInt(m.round) || !isInt(m.step)) return 'round/step 은 정수';
      if (m.seat !== undefined && ![0, 1, 2, 3].includes(m.seat as number)) return 'seat 는 0~3';
      return m as ClientMsg;
    default:
      return `모르는 메시지: ${String(m.type)}`;
  }
}
