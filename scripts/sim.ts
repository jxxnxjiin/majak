/**
 * 봇 시뮬레이션.
 *
 *   npm run sim -- --seed 3          한 국을 텍스트로 관전
 *   npm run sim -- --rounds 2000     여러 국 돌려서 통계
 *   --bots simple,simple,random,simple   좌석별 봇 (기본: 전원 simple)
 */
import { parseArgs } from 'node:util';
import { playRound } from '../src/game/playRound.ts';
import { formatEvent } from '../src/game/textLog.ts';
import { SimpleBot } from '../src/players/simpleBot.ts';
import { RandomBot, TsumogiriBot } from '../src/players/testBots.ts';
import type { Player } from '../src/players/types.ts';
import type { Seat } from '../src/core/hand.ts';

const { values } = parseArgs({
  options: {
    seed: { type: 'string' },
    rounds: { type: 'string', default: '1000' },
    bots: { type: 'string', default: 'simple,simple,simple,simple' },
  },
});

function makePlayers(seed: string | number): Player[] {
  return values.bots!.split(',').map((b, i) => {
    if (b === 'simple') return new SimpleBot(`Simple${i}`);
    if (b === 'random') return new RandomBot(`${seed}:${i}`, `Random${i}`);
    if (b === 'tsumogiri') return new TsumogiriBot();
    throw new Error(`모르는 봇: ${b}`);
  });
}

if (values.seed !== undefined) {
  const seed = values.seed;
  await playRound({ seed }, makePlayers(seed), {
    onEvent: (e, s) => {
      const line = formatEvent(e, s);
      if (line) console.log(line);
    },
  });
} else {
  const n = Number(values.rounds);
  const stat = { tsumo: 0, ron: 0, draw: 0, abort: 0, turns: 0, wins: [0, 0, 0, 0], riichi: 0, calls: 0 };
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    const rec = await playRound({ seed: i, dealer: (i % 4) as Seat }, makePlayers(i));
    stat.turns += rec.final.discards.reduce((a, d) => a + d.length, 0);
    const r = rec.result;
    if (r.type === 'win') {
      if (r.wins[0].from === null) stat.tsumo++; else stat.ron++;
      r.wins.forEach((w) => stat.wins[w.winner]++);
    } else if (r.reason === 'exhaustive') stat.draw++;
    else stat.abort++;
    stat.riichi += rec.final.seats.filter((st) => st.riichi).length;
    stat.calls += rec.final.hands.reduce((a, h) => a + h.melds.length, 0);
  }
  const ms = performance.now() - t0;
  const pct = (x: number) => `${((x / n) * 100).toFixed(1)}%`;
  console.log(`${n}국 (${values.bots})  ${(ms / n).toFixed(2)}ms/국`);
  console.log(`  쯔모 ${pct(stat.tsumo)}  론 ${pct(stat.ron)}  황패유국 ${pct(stat.draw)}  도중유국 ${pct(stat.abort)}`);
  console.log(`  국당 리치 ${(stat.riichi / n).toFixed(2)}  국당 부로 ${(stat.calls / n).toFixed(2)}`);
  console.log(`  평균 타패 수 ${(stat.turns / n).toFixed(1)}  좌석별 화료: ${stat.wins.join(' / ')}`);
}
