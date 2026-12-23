/**
 * 봇 시뮬레이션.
 *
 *   npm run sim -- --seed 3            한 국을 텍스트로 관전
 *   npm run sim -- --match 3           반장전 한 판 (국별 요약)
 *   npm run sim -- --matches 200       반장전 여러 판 통계
 *   npm run sim -- --rounds 2000       국 단위 통계
 *   --bots simple,simple,random,simple   좌석별 봇 (기본: 전원 simple)
 *       simple, random, tsumogiri, rule(=balanced), aggressive, timid, greedy
 *       성격 뒤에 실력: aggressive:easy, timid:normal, greedy:hard (안 쓰면 hard)
 *   --east                              동풍전
 */
import { parseArgs } from 'node:util';
import { playRound, type RoundRecord } from '../src/game/playRound.ts';
import { playMatch } from '../src/game/playMatch.ts';
import { formatEvent, formatMatchEnd, formatRoundSummary } from '../src/game/textLog.ts';
import { ranking } from '../src/core/match.ts';
import { YAKU_NAMES, type YakuId } from '../src/core/scoring/score.ts';
import { SimpleBot } from '../src/players/simpleBot.ts';
import { RuleBot, SKILLS, STYLES } from '../src/players/ruleBot.ts';
import { RandomBot, TsumogiriBot } from '../src/players/testBots.ts';
import type { Player } from '../src/players/types.ts';
import type { Seat } from '../src/core/hand.ts';

const { values } = parseArgs({
  options: {
    seed: { type: 'string' },
    match: { type: 'string' },
    matches: { type: 'string' },
    rounds: { type: 'string' },
    bots: { type: 'string', default: 'simple,simple,simple,simple' },
    east: { type: 'boolean', default: false },
  },
});
const length = values.east ? 'east' : 'south';

function makePlayers(seed: string | number): Player[] {
  return values.bots!.split(',').map((spec, i) => {
    const [b, skill = 'hard'] = spec.split(':');
    if (!Object.hasOwn(SKILLS, skill)) throw new Error(`모르는 실력: ${skill}`);
    const level = SKILLS[skill as keyof typeof SKILLS];
    if (b === 'simple') return new SimpleBot(`Simple${i}`);
    if (b === 'rule') return new RuleBot(`Rule${i}`, STYLES.balanced, level, `${seed}:${i}`);
    if (Object.hasOwn(STYLES, b)) return new RuleBot(`${b}${i}`, STYLES[b as keyof typeof STYLES], level, `${seed}:${i}`);
    if (b === 'random') return new RandomBot(`${seed}:${i}`, `Random${i}`);
    if (b === 'tsumogiri') return new TsumogiriBot();
    throw new Error(`모르는 봇: ${b}`);
  });
}

/** 국 단위 통계 누적 */
class Stats {
  rounds = 0; tsumo = 0; ron = 0; draw = 0; abort = 0; riichi = 0; calls = 0;
  wins = [0, 0, 0, 0]; seatPoints = [0, 0, 0, 0]; seatMelds = [0, 0, 0, 0]; dealIns = [0, 0, 0, 0]; winPoints = 0; winCount = 0;
  yaku = new Map<YakuId, number>();
  add(rec: RoundRecord) {
    this.rounds++;
    const r = rec.result;
    if (r.type === 'win') {
      for (const w of r.wins) {
        this.wins[w.winner]++;
        this.winCount++;
        if (w.from !== null) this.dealIns[w.from]++;
        const points = rec.final.phase.kind === 'ended' ? rec.final.phase.settlement.deltas[w.winner] : 0;
        this.winPoints += points;
        this.seatPoints[w.winner] += points;
        for (const y of w.score.yaku) this.yaku.set(y.id, (this.yaku.get(y.id) ?? 0) + 1);
      }
      if (r.wins[0].from === null) this.tsumo++; else this.ron++;
    } else if (r.reason === 'exhaustive') this.draw++;
    else this.abort++;
    this.riichi += rec.final.seats.filter((st) => st.riichi).length;
    rec.final.hands.forEach((h, s) => { this.seatMelds[s] += h.melds.length; });
    this.calls += rec.final.hands.reduce((a, h) => a + h.melds.length, 0);
  }
  print() {
    const n = this.rounds;
    const pct = (x: number) => `${((x / n) * 100).toFixed(1)}%`;
    console.log(`  국 ${n}개: 쯔모 ${pct(this.tsumo)}  론 ${pct(this.ron)}  황패유국 ${pct(this.draw)}  도중유국 ${pct(this.abort)}`);
    console.log(`  좌석별 화료율: ${this.wins.map(pct).join(' / ')}   방총률: ${this.dealIns.map(pct).join(' / ')}`);
    console.log(`  좌석별 국당 부로: ${this.seatMelds.map((m) => (m / n).toFixed(2)).join(' / ')}   평균 화료 수입: ${this.seatPoints.map((p, s) => Math.round(p / Math.max(1, this.wins[s]))).join(' / ')}`);
    console.log(`  평균 화료 수입 ${Math.round(this.winPoints / Math.max(1, this.winCount))}점  국당 리치 ${(this.riichi / n).toFixed(2)}  국당 부로 ${(this.calls / n).toFixed(2)}`);
    const top = [...this.yaku.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
    console.log(`  역 빈도(화료당): ${top.map(([id, c]) => `${YAKU_NAMES[id]} ${((c / this.winCount) * 100).toFixed(0)}%`).join(', ')}`);
  }
}

if (values.seed !== undefined) {
  const seed = values.seed;
  await playRound({ seed }, makePlayers(seed), {
    onEvent: (e, s) => {
      const line = formatEvent(e, s);
      if (line) console.log(line);
    },
  });
} else if (values.match !== undefined) {
  const seed = values.match;
  const rec = await playMatch({ seed, length }, makePlayers(seed), {
    onRoundEnd: (m) => console.log(formatRoundSummary(m.history.at(-1)!)),
  });
  console.log(formatMatchEnd(rec.final, ranking(rec.final.scores)));
} else if (values.matches !== undefined) {
  const n = Number(values.matches);
  const stats = new Stats();
  const rankSum = [0, 0, 0, 0];
  const firsts = [0, 0, 0, 0];
  let tobi = 0, west = 0;
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    const rec = await playMatch({ seed: `m${i}`, length }, makePlayers(i));
    rec.rounds.forEach((r) => stats.add(r));
    ranking(rec.final.scores).forEach((seat, place) => {
      rankSum[seat] += place + 1;
      if (place === 0) firsts[seat]++;
    });
    if (rec.final.scores.some((s) => s < 0)) tobi++;
    if (rec.final.history.some((h) => h.roundIndex >= (length === 'east' ? 4 : 8))) west++;
  }
  const ms = performance.now() - t0;
  console.log(`${n}판 ${length === 'east' ? '동풍전' : '반장전'} (${values.bots})  ${(ms / n).toFixed(0)}ms/판  판당 ${(stats.rounds / n).toFixed(1)}국`);
  console.log(`  좌석별 평균 순위: ${rankSum.map((r) => (r / n).toFixed(2)).join(' / ')}   1위 횟수: ${firsts.join(' / ')}`);
  console.log(`  토비 ${tobi}판, 연장전 ${west}판`);
  stats.print();
} else {
  const n = Number(values.rounds ?? 1000);
  const stats = new Stats();
  const t0 = performance.now();
  for (let i = 0; i < n; i++) stats.add(await playRound({ seed: i, dealer: (i % 4) as Seat }, makePlayers(i)));
  console.log(`${n}국 (${values.bots})  ${((performance.now() - t0) / n).toFixed(2)}ms/국`);
  stats.print();
}
