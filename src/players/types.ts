import type { Action, PlayerView } from '../core/round.ts';

/**
 * 사람이든 봇이든 같은 인터페이스. 받는 건 자기 시점(view)과 할 수 있는 행동 목록뿐.
 * async 라서 나중에 WebSocket 입력이나 Claude API 호출을 그대로 끼울 수 있다.
 */
export interface Player {
  readonly name: string;
  decide(view: PlayerView, legal: Action[]): Action | Promise<Action>;
}
