/**
 * 봇 시뮬레이션.
 *
 *   npm run sim -- --seed 3            한 국을 텍스트로 관전
 *   npm run sim -- --match 3           반장전 한 판 (국별 요약)
 *   npm run sim -- --matches 200       반장전 여러 판 통계
 *   npm run sim -- --rounds 2000       국 단위 통계
 *   --bots simple,simple,random,simple   좌석별 봇 (기본: 전원 simple)
 *                                       easy / normal / hard = RuleBot 프로필
 *                                       hard-calls 처럼 붙이면 그 기능을 끈 프로필
 *                                       (calls / dama / danger / judge / kan, 여러 개 가능: hard-calls-kan)
 *   --matches 에서는 판마다 자리를 한 칸씩 돌려서 (자리 편향 제거) 봇 종류별로 통계를 낸다
 *     npm run sim -- --matches 400 --east --bots hard,easy,hard,easy
 *   --east                              동풍전
 */
import { parseArgs } from 'node:util';
import { playRound, type RoundRecord } from '../src/game/playRound.ts';
import { playMatch } from '../src/game/playMatch.ts';
import { formatEvent, formatMatchEnd, formatRoundSummary } from '../src/game/textLog.ts';
import { ranking } from '../src/core/match.ts';
import { YAKU_NAMES, type YakuId } from '../src/core/scoring/score.ts';
import { SimpleBot } from '../src/players/simpleBot.ts';
import { RandomBot, TsumogiriBot } from '../src/players/testBots.ts';
import { parseBotSpec, RuleBot } from '../src/players/ruleBot.ts';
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

const BOTS = values.bots!.split(',');
if (BOTS.length !== 4) throw new Error(`--bots 는 4개: ${values.bots}`);

function makePlayers(seed: string | number, order: readonly string[] = BOTS): Player[] {
  return order.map((b, i) => {
    const profile = parseBotSpec(b);
    if (profile) return new RuleBot(`${b}${i}`, profile, `${seed}:${i}`);
    if (b === 'simple') return new SimpleBot(`Simple${i}`);
    if (b === 'random') return new RandomBot(`${seed}:${i}`, `Random${i}`);
    if (b === 'tsumogiri') return new TsumogiriBot();
    throw new Error(`모르는 봇: ${b}`);
  });
}

/** 봇 종류 하나의 통계 (자리 수 = 그 봇이 앉은 자리 × 판 수) */
class BotStats {
  games = 0; rankSum = 0; firsts = 0; scoreSum = 0;
  rounds = 0; wins = 0; dealIns = 0; riichi = 0; calls = 0; winPoints = 0;
  addMatch(place: number, score: number) {
    this.games++;
    this.rankSum += place;
    if (place === 1) this.firsts++;
    this.scoreSum += score;
  }
  addRound(rec: RoundRecord, seat: Seat) {
    this.rounds++;
    if (rec.final.seats[seat].riichi) this.riichi++;
    if (rec.final.hands[seat].melds.some((m) => m.type !== 'ankan')) this.calls++;
    const r = rec.result;
    if (r.type !== 'win') return;
    for (const w of r.wins) {
      if (w.winner === seat) {
        this.wins++;
        if (rec.final.phase.kind === 'ended') this.winPoints += rec.final.phase.settlement.deltas[seat];
      }
      if (w.from === seat) this.dealIns++;
    }
  }
  get avgRank() {
    return this.rankSum / Math.max(1, this.games);
  }
  line(label: string) {
    const pct = (x: number, n: number) => `${((x / Math.max(1, n)) * 100).toFixed(1)}%`.padStart(6);
    return [
      label.padEnd(14),
      String(this.games).padStart(6),
      this.avgRank.toFixed(3).padStart(9),
      pct(this.firsts, this.games),
      pct(this.wins, this.rounds),
      pct(this.dealIns, this.rounds),
      pct(this.riichi, this.rounds),
      pct(this.calls, this.rounds),
      String(Math.round(this.winPoints / Math.max(1, this.wins))).padStart(9),
      String(Math.round(this.scoreSum / Math.max(1, this.games))).padStart(9),
    ].join('  ');
  }
}

/** 국 단위 통계 누적 */
class Stats {
  rounds = 0; tsumo = 0; ron = 0; draw = 0; abort = 0; riichi = 0; calls = 0;
  wins = [0, 0, 0, 0]; dealIns = [0, 0, 0, 0]; winPoints = 0; winCount = 0;
  yaku = new Map<YakuId, number>();
  add(rec: RoundRecord) {
    this.rounds++;
    const r = rec.result;
    if (r.type === 'win') {
      for (const w of r.wins) {
        this.wins[w.winner]++;
        this.winCount++;
        if (w.from !== null) this.dealIns[w.from]++;
        this.winPoints += rec.final.phase.kind === 'ended' ? rec.final.phase.settlement.deltas[w.winner] : 0;
        for (const y of w.score.yaku) this.yaku.set(y.id, (this.yaku.get(y.id) ?? 0) + 1);
      }
      if (r.wins[0].from === null) this.tsumo++; else this.ron++;
    } else if (r.reason === 'exhaustive') this.draw++;
    else this.abort++;
    this.riichi += rec.final.seats.filter((st) => st.riichi).length;
    this.calls += rec.final.hands.reduce((a, h) => a + h.melds.length, 0);
  }
  print() {
    const n = this.rounds;
    const pct = (x: number) => `${((x / n) * 100).toFixed(1)}%`;
    console.log(`  국 ${n}개: 쯔모 ${pct(this.tsumo)}  론 ${pct(this.ron)}  황패유국 ${pct(this.draw)}  도중유국 ${pct(this.abort)}`);
    console.log(`  좌석별 화료율: ${this.wins.map(pct).join(' / ')}   방총률: ${this.dealIns.map(pct).join(' / ')}`);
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
  const byBot = new Map<string, BotStats>();
  let tobi = 0, west = 0;
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    // 판마다 자리를 돌림: seat s 에 BOTS[(s + i) % 4]
    const order = BOTS.map((_, s) => BOTS[(s + i) % 4]);
    const rec = await playMatch({ seed: `m${i}`, length }, makePlayers(i, order));
    rec.rounds.forEach((r) => stats.add(r));
    const place = new Map(ranking(rec.final.scores).map((seat, p) => [seat, p + 1]));
    order.forEach((label, seat) => {
      const b = byBot.get(label) ?? new BotStats();
      byBot.set(label, b);
      b.addMatch(place.get(seat as Seat)!, rec.final.scores[seat]);
      rec.rounds.forEach((r) => b.addRound(r, seat as Seat));
    });
    if (rec.final.scores.some((s) => s < 0)) tobi++;
    if (rec.final.history.some((h) => h.roundIndex >= (length === 'east' ? 4 : 8))) west++;
  }
  const ms = performance.now() - t0;
  console.log(`${n}판 ${length === 'east' ? '동풍전' : '반장전'} (${values.bots}, 자리 순환)  ${(ms / n).toFixed(0)}ms/판  판당 ${(stats.rounds / n).toFixed(1)}국`);
  console.log(`  토비 ${tobi}판, 연장전 ${west}판`);
  console.log('  봇             자리수  평균순위  1위율  화료율  방총률  리치율  울기율  평균타점  평균점수');
  for (const [label, b] of [...byBot.entries()].sort((x, y) => x[1].avgRank - y[1].avgRank)) console.log(`  ${b.line(label)}`);
  stats.print();
} else {
  const n = Number(values.rounds ?? 1000);
  const stats = new Stats();
  const t0 = performance.now();
  for (let i = 0; i < n; i++) stats.add(await playRound({ seed: i, dealer: (i % 4) as Seat }, makePlayers(i)));
  console.log(`${n}국 (${values.bots})  ${((performance.now() - t0) / n).toFixed(2)}ms/국`);
  stats.print();
}
