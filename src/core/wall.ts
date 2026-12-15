/**
 * 패산.
 *
 * 136장을 섞은 뒤 마지막 14장을 왕패(dead wall), 나머지 122장을 쯔모산(live)으로 쓴다.
 * 배패 52장(13×4)을 빼면 쯔모 가능한 패는 70장.
 *
 * 왕패 레이아웃 (dead[i]):
 *   0..3   영상패 (깡 후 쯔모)
 *   4,6,8,10,12  도라 표시패 (앞에서부터 1,2,...,5번째)
 *   5,7,9,11,13  우라도라 표시패
 *
 * 깡을 하면 영상패를 1장 가져가고, 왕패를 14장으로 유지하기 위해
 * 쯔모산 맨 끝 1장이 왕패로 넘어간다 (= 쯔모 가능 패가 1장 줄어듦). 해저패 계산에 중요.
 *
 * 모든 함수는 순수 함수: 새 Wall 을 반환한다.
 */
import { NUM_TILES, kindOf, doraFromIndicator, type Kind, type TileId } from './tiles.ts';
import { createRng, shuffled } from './rng.ts';

export interface Wall {
  /** 남은 쯔모산. 앞에서부터 뽑는다. */
  readonly live: readonly TileId[];
  /** 왕패. 0..13 레이아웃은 위 주석. 깡마다 쯔모산 끝 패가 뒤에 붙는다. */
  readonly dead: readonly TileId[];
  /** 뒤집힌 도라 표시패 수 (1..5) */
  readonly doraRevealed: number;
  /** 가져간 영상패 수 (0..4) */
  readonly rinshanTaken: number;
}

export const DEAD_WALL_SIZE = 14;
export const MAX_KANS = 4;

export function createWall(seed: number | string): Wall {
  const all = Array.from({ length: NUM_TILES }, (_, i) => i);
  return wallFromOrder(shuffled(all, createRng(seed)));
}

/** 테스트/시나리오용: 정해진 순서로 패산을 만든다. */
export function wallFromOrder(order: readonly TileId[]): Wall {
  if (order.length !== NUM_TILES) throw new Error(`패산은 ${NUM_TILES}장이어야 함 (받은 수: ${order.length})`);
  return {
    live: order.slice(0, NUM_TILES - DEAD_WALL_SIZE),
    dead: order.slice(NUM_TILES - DEAD_WALL_SIZE),
    doraRevealed: 1,
    rinshanTaken: 0,
  };
}

export const tilesLeft = (w: Wall): number => w.live.length;

/** 일반 쯔모 */
export function draw(w: Wall): [TileId, Wall] {
  if (w.live.length === 0) throw new Error('쯔모산이 비었음');
  return [w.live[0], { ...w, live: w.live.slice(1) }];
}

/** 배패: 4명에게 13장씩. 결과 hands[seat] */
export function deal(w: Wall): [TileId[][], Wall] {
  const n = 13 * 4;
  if (w.live.length < n) throw new Error('배패할 패가 부족함');
  const hands: TileId[][] = [[], [], [], []];
  for (let i = 0; i < n; i++) hands[i % 4].push(w.live[i]);
  return [hands, { ...w, live: w.live.slice(n) }];
}

/**
 * 영상패 쯔모 (깡 직후). 쯔모산 끝 1장이 왕패로 이동한다.
 * 깡도라 공개는 타이밍이 룰마다 달라서 (암깡 즉시 / 명깡 타패 후) 여기서 하지 않음 → revealDora 따로 호출.
 */
export function drawRinshan(w: Wall): [TileId, Wall] {
  if (w.rinshanTaken >= MAX_KANS) throw new Error('영상패가 더 없음');
  if (w.live.length === 0) throw new Error('쯔모산이 비어서 깡 불가');
  const tile = w.dead[w.rinshanTaken];
  // 쯔모산 끝 패는 왕패 뒤에 붙인다 (인덱스 0..13 레이아웃은 유지)
  return [tile, { ...w, live: w.live.slice(0, -1), dead: [...w.dead, w.live.at(-1)!], rinshanTaken: w.rinshanTaken + 1 }];
}

export function revealDora(w: Wall): Wall {
  if (w.doraRevealed >= 5) throw new Error('도라 표시패를 더 뒤집을 수 없음');
  return { ...w, doraRevealed: w.doraRevealed + 1 };
}

export function doraIndicators(w: Wall): TileId[] {
  return Array.from({ length: w.doraRevealed }, (_, i) => w.dead[4 + i * 2]);
}

export function uraDoraIndicators(w: Wall): TileId[] {
  return Array.from({ length: w.doraRevealed }, (_, i) => w.dead[5 + i * 2]);
}

/** 현재 도라 종류 목록 (중복 가능: 같은 도라가 두 번이면 2판) */
export function doraKinds(w: Wall): Kind[] {
  return doraIndicators(w).map((t) => doraFromIndicator(kindOf(t)));
}
