/**
 * 브라우저(나중엔 3D 클라이언트) ↔ 서버 메시지. 전부 JSON.
 *
 * 서버는 각 플레이어에게 자기 시점(PlayerView)만 보낸다. 남의 손패나 패산은 절대 안 나감.
 * 할 수 있는 행동도 서버가 계산해서 보내고, 클라이언트는 그중 하나를 골라 돌려준다.
 */
import type { Action, PlayerView } from '../core/round.ts';
import type { Hand, Seat } from '../core/hand.ts';
import type { TenpaiInfo } from '../core/waitAnalysis.ts';
import type { Gaze } from '../game/peek.ts';
import type { Accusation, Move } from '../game/cheat.ts';
import type { Level } from '../game/level.ts';
import type { Kind, TileId } from '../core/tiles.ts';
import type { MatchLength } from '../core/match.ts';

/** 고른 캐릭터의 필살기. peek: 훔쳐보기(눈치꾼), swap: 바꿔치기(타짜) */
export type Skill = 'peek' | 'swap';

/**
 * 내가 고르는 시간 (ms). base 는 매번 새로, bank 는 base 를 넘겼을 때 쓰는 여유로 국마다 새로 찬다.
 * 다 쓰면 울기는 넘기고 타패는 쯔모기리한다.
 */
export const TIME_LIMITS = {
  none: null,
  normal: { base: 5000, bank: 20000 },
  slow: { base: 10000, bank: 60000 },
} as const;
export type TimeLimit = keyof typeof TIME_LIMITS;

// ---------- 클라이언트 → 서버 ----------

export type ClientMsg =
  /** 접속 직후. 예전 세션 id 가 있으면 이어서 */
  | { type: 'hello'; sessionId?: string }
  /** 새 대국. sessionId 는 메인 화면에서 그만두기로 한 하던 판 */
  | { type: 'new'; seed?: string; length?: MatchLength; skill?: Skill; level?: Level; playerId?: string; sessionId?: string }
  /** 메인 화면으로. 판은 그대로 두고 연결만 뗀다. hello 로 다시 이어 한다 */
  | { type: 'leave' }
  /** 첫판 연습의 장면들을 달라 */
  | { type: 'tutorial' }
  /** 회원 가입: 지금 브라우저의 전적(playerId)을 그대로 가져간다 */
  | { type: 'register'; loginId: string; password: string; name?: string; playerId?: string }
  | { type: 'login'; loginId: string; password: string }
  /** 이 playerId 의 회원 정보 */
  | { type: 'me'; playerId: string }
  | { type: 'rename'; playerId: string; name: string }
  /** 전적. playerId 는 session 메시지로 받은 것 */
  | { type: 'stats'; playerId: string }
  /** 다시 보기: 내가 끝까지 친 대국의 round 번째 국 (0부터) */
  | { type: 'replay'; playerId: string; matchId: string; round: number }
  /** ask 에 대한 답. legal 중 하나여야 함 */
  | { type: 'action'; action: Action }
  /** 국 결과 화면에서 다음 국으로 */
  | { type: 'next' }
  /** 속임수: seat 의 손패를 훔쳐보기 시작 / 그만두기 (game/peek.ts) */
  | { type: 'peek'; seat: Seat }
  | { type: 'peekStop' }
  /** 현장 잡기: seat 가 지금 속임수를 쓰고 있다고 지목 (game/cheat.ts) */
  | { type: 'accuse'; seat: Seat }
  /** 설정. botDelayMs = 봇 생각 시간 (0~5000ms), timeLimit = 내 제한 시간. 보낸 것만 바뀐다 */
  | { type: 'config'; botDelayMs?: number; timeLimit?: TimeLimit };

// ---------- 서버 → 클라이언트 ----------

export interface DiscardHint {
  kind: Kind;
  /** 이 패를 버린 뒤 샹텐 (0 = 텐파이) */
  shanten: number;
  /** 유효패 종류와 남은 장수 */
  ukeire: Array<{ kind: Kind; remaining: number }>;
  ukeireCount: number;
  /** 버린 뒤 텐파이면 대기패별 역과 점수 */
  tenpai: TenpaiInfo | null;
  /** 적5를 버릴 때 (도라가 줄어 점수가 다름). 적5가 없으면 null */
  tenpaiRed: TenpaiInfo | null;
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
  /** 화료 점수 합계 (본장/공탁 제외) */
  points: number;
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
  /** 벌점까지 더한 점수 변화 */
  deltas: number[];
  /** 훔쳐보다 들켰으면 벌점을 받아 간 좌석 */
  caughtBy: Seat | null;
  /** 이번 국의 지목 결과 */
  accused: Accusation[];
  /** 들키지 않고 바꿔치기한 봇 */
  missed: Seat[];
  scoresAfter: number[];
  matchEnded: boolean;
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
  /** 최근 대국부터 */
  recent: Array<{ id: string; endedAt: string; length: MatchLength; level: Level; rank: number; score: number }>;
}

export interface Account {
  playerId: string;
  loginId: string;
  name: string;
  /** 어느 기기에서든 이어 할 수 있는 하던 판 */
  sessionId: string | null;
}

/** 지난 국 하나의 점수 변화 */
export type ScoreRow = Pick<RoundEndInfo, 'title' | 'deltas' | 'scoresAfter'>;

/** 끝난 대국의 한 국. 이미 끝난 판이라 네 명의 손패가 다 들어 있다 */
export interface Replay {
  matchId: string;
  round: number;
  /** 이 대국의 국 수 */
  rounds: number;
  seat: Seat;
  skill: Skill;
  names: string[];
  frames: Array<{ view: PlayerView; hands: Hand[] }>;
  info: RoundEndInfo;
}

/** 연습에서 시키는 일. 행동이 아니면 화면 안에서만 일어난다 */
export type LessonWant = Action | { type: 'next' } | { type: 'accuse'; seat: Seat } | { type: 'peek'; seat: Seat; tile: TileId };

export interface LessonFrame {
  view: PlayerView;
  tenpai: TenpaiInfo | null;
  tells: Seat[];
  /** 설명과 시키는 일. 둘 다 null 이면 잠시 뒤 저절로 넘어간다 */
  say: string | null;
  want: LessonWant | null;
  legal: Action[];
  hints: DiscardHint[];
}

/** 첫판 연습 한 판 (tutorial.ts) */
export interface Lesson {
  title: string;
  names: string[];
  frames: LessonFrame[];
  info: RoundEndInfo;
}

export type ServerMsg =
  | { type: 'tutorial'; lessons: Lesson[] }
  | { type: 'session'; id: string; seat: Seat; names: string[]; botDelayMs: number; skill: Skill; level: Level; playerId: string }
  /**
   * 판 상태가 바뀔 때마다.
   * tenpai: 내 손이 텐파이면 대기 분석 (쯔모한 패는 빼고 봄)
   * skillOpen: 필살기를 쓸 수 있는 초중반인가, swapped: 이번 국에 바꿔치기를 썼나
   * tells: 버릇이 나오고 있는 봇 좌석. 숨은 손패에서 확률로 뽑은 힌트라 일부러 보내는 것 (game/tells.ts)
   */
  | { type: 'view'; view: PlayerView; tenpai: TenpaiInfo | null; tells: Seat[]; skillOpen: boolean; swapped: boolean }
  /** 봇이 어디를 보고 있나 (바뀔 때마다). 나를 쳐다보는 봇이 있을 때 훔쳐보면 들킨다 */
  | { type: 'gaze'; gaze: Array<{ seat: Seat; gaze: Gaze }> }
  /** 훔쳐보기 상태 (바뀔 때마다). seen 은 알아낸 패 중 아직 그 손에 있는 것: 속임수의 보상이라 일부러 보내는 것 */
  | { type: 'peek'; target: Seat | null; peeksLeft: number; caughtBy: Seat | null; seen: Array<{ seat: Seat; tile: TileId }> }
  /** 봇이 손을 움직인다. 눈으로 구별하라고 일부러 보내는 것 */
  | { type: 'move'; seat: Seat; move: Move; ms: number }
  /** 이번 국의 지목 결과 (바뀔 때마다) */
  | { type: 'accused'; accused: Accusation[] }
  /** 내가 결정할 차례. hints 는 타패 후보 분석 (디버그용 도움말), time 은 지금부터 남은 시간 (ms, 제한이 없으면 null) */
  | { type: 'ask'; legal: Action[]; hints: DiscardHint[]; time: { base: number; bank: number } | null }
  /** 사람이 읽을 로그 한 줄 */
  | { type: 'log'; text: string }
  | { type: 'roundEnd'; info: RoundEndInfo }
  /** 이 대국에서 끝난 국들 (붙었을 때와 국이 끝날 때마다) */
  | { type: 'history'; rounds: ScoreRow[] }
  | { type: 'matchEnd'; ranking: Array<{ seat: Seat; name: string; score: number }> }
  /** 저장소 없이 켠 서버거나 읽지 못했으면 null */
  | { type: 'stats'; stats: PlayerStats | null }
  /** register / login / me / rename 의 답. 회원이 아니면 account 가 null, 실패했으면 error 에 사람이 읽을 이유 */
  | { type: 'account'; account: Account | null; error?: string }
  /** 내 대국이 아니거나, 끝나지 않았거나, 룰이 바뀌어 재생할 수 없으면 null */
  | { type: 'replay'; replay: Replay | null }
  /** message 가 'no-session' 이면 이어 할 세션이 없음, 'load-failed' 면 저장된 판을 못 읽음 (지워진 것은 아님), 'taken-over' 면 다른 탭이 조작권을 가져감, 'server-full' 이면 새 판 자리가 없음 */
  | { type: 'error'; message: string };
