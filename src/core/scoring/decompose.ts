/**
 * 화료형 분해: 손패를 가능한 모든 "해석"으로 나눈다.
 *
 * 같은 손이라도 해석에 따라 역/부수가 달라진다
 * (예: 111222333m 은 커쯔 3개(삼암각)로도, 123m 슌쯔 3개(일배구+...)로도 볼 수 있고,
 *  화료패가 어느 몸통에 들어갔는지에 따라 양면/간짱/샤보가 갈린다).
 * 점수 계산은 모든 해석을 평가해서 가장 높은 것을 고른다.
 */
import { NUM_KINDS, TERMINALS_AND_HONORS, countsFromTiles, kindOf, isHonor, type Kind, type TileId } from '../tiles.ts';
import type { Meld } from '../hand.ts';

export type BlockType = 'shuntsu' | 'koutsu' | 'kantsu';

export interface Block {
  type: BlockType;
  /** 슌쯔면 가장 낮은 패, 커쯔/깡쯔면 그 패 */
  kind: Kind;
  /** 남에게서 울었거나, 론으로 완성된 커쯔(명각 취급) */
  open: boolean;
  /** 부로(치/퐁/깡)에서 온 몸통인가 */
  fromMeld: boolean;
}

export type Wait = 'ryanmen' | 'kanchan' | 'penchan' | 'shanpon' | 'tanki';

export type Interpretation =
  | { form: 'regular'; pair: Kind; blocks: Block[]; wait: Wait }
  | { form: 'chiitoitsu'; pairs: Kind[] }
  | { form: 'kokushi'; /** 13면 대기였나 (화료 전 13종 1장씩) */ thirteenWait: boolean };

export function meldToBlock(m: Meld): Block {
  const kinds = m.tiles.map(kindOf).sort((a, b) => a - b);
  const type: BlockType = m.type === 'chi' ? 'shuntsu' : m.type === 'pon' ? 'koutsu' : 'kantsu';
  return { type, kind: kinds[0], open: m.type !== 'ankan', fromMeld: true };
}

/** counts 를 몸통(커쯔/슌쯔)만으로 나누는 모든 방법 */
function splitBlocks(c: number[], from: number, acc: Block[], out: Block[][]): void {
  let i = from;
  while (i < NUM_KINDS && c[i] === 0) i++;
  if (i >= NUM_KINDS) {
    out.push([...acc]);
    return;
  }
  if (c[i] >= 3) {
    c[i] -= 3;
    acc.push({ type: 'koutsu', kind: i, open: false, fromMeld: false });
    splitBlocks(c, i, acc, out);
    acc.pop();
    c[i] += 3;
  }
  if (!isHonor(i) && i % 9 <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
    c[i]--; c[i + 1]--; c[i + 2]--;
    acc.push({ type: 'shuntsu', kind: i, open: false, fromMeld: false });
    splitBlocks(c, i, acc, out);
    acc.pop();
    c[i]++; c[i + 1]++; c[i + 2]++;
  }
}

/**
 * concealed: 화료패를 포함한 닫힌 손패, melds: 부로, winTile: 화료패, isTsumo.
 * 화료형이 아니면 빈 배열.
 */
export function decompose(concealed: readonly TileId[], melds: readonly Meld[], winTile: TileId, isTsumo: boolean): Interpretation[] {
  const c = countsFromTiles(concealed);
  const w = kindOf(winTile);
  const out: Interpretation[] = [];
  const meldBlocks = melds.map(meldToBlock);

  if (melds.length === 0) {
    // 치또이: 서로 다른 7쌍
    if (c.every((n) => n === 0 || n === 2) && c.filter((n) => n === 2).length === 7) {
      out.push({ form: 'chiitoitsu', pairs: c.flatMap((n, k) => (n === 2 ? [k] : [])) });
    }
    // 국사무쌍
    const total = c.reduce((a, b) => a + b, 0);
    if (total === 14 && TERMINALS_AND_HONORS.every((k) => c[k] >= 1) && TERMINALS_AND_HONORS.reduce((a, k) => a + c[k], 0) === 14) {
      out.push({ form: 'kokushi', thirteenWait: c[w] === 2 });
    }
  }

  const seen = new Set<string>();
  for (let pair = 0; pair < NUM_KINDS; pair++) {
    if (c[pair] < 2) continue;
    c[pair] -= 2;
    const splits: Block[][] = [];
    splitBlocks(c, 0, [], splits);
    c[pair] += 2;

    for (const blocks of splits) {
      // 화료패가 들어갈 수 있는 자리마다 해석 하나씩
      const variants: Array<{ wait: Wait; blocks: Block[] }> = [];
      if (pair === w) variants.push({ wait: 'tanki', blocks });
      blocks.forEach((b, idx) => {
        if (b.type === 'koutsu' && b.kind === w) {
          const opened = blocks.map((x, j) => (j === idx && !isTsumo ? { ...x, open: true } : x));
          variants.push({ wait: 'shanpon', blocks: opened });
        } else if (b.type === 'shuntsu' && w >= b.kind && w <= b.kind + 2) {
          const pos = w - b.kind; // 0,1,2
          const n = b.kind % 9; // 슌쯔 시작 숫자 - 1
          let wait: Wait;
          if (pos === 1) wait = 'kanchan';
          else if ((pos === 2 && n === 0) || (pos === 0 && n === 6)) wait = 'penchan'; // 12+3, 89+7
          else wait = 'ryanmen';
          variants.push({ wait, blocks });
        }
      });
      for (const v of variants) {
        const all = [...v.blocks, ...meldBlocks];
        const key = `${pair}|${v.wait}|${all.map((b) => `${b.type}${b.kind}${b.open ? 'o' : 'c'}${b.fromMeld ? 'm' : ''}`).sort().join(',')}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ form: 'regular', pair, blocks: all, wait: v.wait });
      }
    }
  }
  return out;
}
