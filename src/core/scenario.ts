/**
 * 테스트/디버깅용 패산 빌더: 배패와 쯔모 순서를 직접 지정한다.
 *
 *   wallFromScenario({
 *     hands: ['123m456p789s1122z', '...', '...', '...'],  // 좌석 0..3 의 배패 13장
 *     draws: '1z9m',      // 배패 후 쯔모 순서 (친부터 차례로)
 *     dead: '1234m5p',    // 왕패 앞에서부터 (영상패 0-3, 도라표시 4 ...)
 *   })
 *
 * 지정하지 않은 자리는 남은 패를 시드로 섞어서 채운다.
 */
import { NUM_TILES, parseTiles, type TileId } from './tiles.ts';
import { createRng, shuffled } from './rng.ts';
import { DEAD_WALL_SIZE, wallFromOrder, type Wall } from './wall.ts';

export interface Scenario {
  hands: [string, string, string, string];
  draws?: string;
  dead?: string;
  seed?: number | string;
}

export function wallFromScenario(sc: Scenario): Wall {
  const used = new Set<TileId>();
  const hands = sc.hands.map((h) => parseTiles(h, used));
  hands.forEach((h, i) => {
    if (h.length !== 13) throw new Error(`좌석 ${i} 배패가 13장이 아님 (${h.length}장)`);
  });
  const draws = parseTiles(sc.draws ?? '', used);
  const dead = parseTiles(sc.dead ?? '', used);
  if (dead.length > DEAD_WALL_SIZE) throw new Error('왕패 지정이 14장을 넘음');

  const rest = shuffled(
    Array.from({ length: NUM_TILES }, (_, i) => i).filter((t) => !used.has(t)),
    createRng(sc.seed ?? 'scenario'),
  );
  const liveSize = NUM_TILES - DEAD_WALL_SIZE;
  const order: TileId[] = [];
  for (let i = 0; i < 52; i++) order.push(hands[i % 4][Math.floor(i / 4)]);
  order.push(...draws);
  if (order.length > liveSize) throw new Error('쯔모 지정이 너무 많음');
  while (order.length < liveSize) order.push(rest.pop()!);
  order.push(...dead);
  while (order.length < NUM_TILES) order.push(rest.pop()!);
  return wallFromOrder(order);
}
