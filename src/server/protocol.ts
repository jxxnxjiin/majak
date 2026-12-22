/**
 * 브라우저(나중엔 3D 클라이언트) ↔ 서버 메시지. 전부 JSON.
 *
 * 서버는 각 플레이어에게 자기 시점(PlayerView)만 보낸다. 남의 손패나 패산은 절대 안 나감.
 * 할 수 있는 행동도 서버가 계산해서 보내고, 클라이언트는 그중 하나를 골라 돌려준다.
 */
import type { Action, PlayerView } from '../core/round.ts';
import type { Hand, Seat } from '../core/hand.ts';
import type { TenpaiInfo } from '../core/waitAnalysis.ts';
import type { Kind, TileId } from '../core/tiles.ts';
import type { MatchLength } from '../core/match.ts';

// ---------- 클라이언트 → 서버 ----------

export type ClientMsg =
  /** 접속 직후. 예전 세션 id 가 있으면 이어서 */
  | { type: 'hello'; sessionId?: string }
  /** 새 대국 */
  | { type: 'new'; seed?: string; length?: MatchLength }
  /** ask 에 대한 답. legal 중 하나여야 함 */
  | { type: 'action'; action: Action }
  /** 국 결과 화면에서 다음 국으로 */
  | { type: 'next' }
  /** 디버그 설정. botDelayMs = 봇 생각 시간 (0~5000ms) */
  | { type: 'config'; botDelayMs: number };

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
  deltas: number[];
  scoresAfter: number[];
  matchEnded: boolean;
}

export type ServerMsg =
  | { type: 'session'; id: string; seat: Seat; names: string[]; botDelayMs: number }
  /**
   * 판 상태가 바뀔 때마다.
   * tenpai: 내 손이 텐파이면 대기 분석 (쯔모한 패는 빼고 봄)
   * tells: 버릇이 나오고 있는 봇 좌석. 숨은 손패에서 확률로 뽑은 힌트라 일부러 보내는 것 (game/tells.ts)
   */
  | { type: 'view'; view: PlayerView; tenpai: TenpaiInfo | null; tells: Seat[] }
  /** 내가 결정할 차례. hints 는 타패 후보 분석 (디버그용 도움말) */
  | { type: 'ask'; legal: Action[]; hints: DiscardHint[] }
  /** 사람이 읽을 로그 한 줄 */
  | { type: 'log'; text: string }
  | { type: 'roundEnd'; info: RoundEndInfo }
  | { type: 'matchEnd'; ranking: Array<{ seat: Seat; name: string; score: number }> }
  | { type: 'error'; message: string };
