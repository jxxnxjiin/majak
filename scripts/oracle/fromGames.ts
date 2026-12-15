/**
 * 실제 봇 대국에서 나온 화료를 gen.ts 와 같은 형식으로 출력 → check.py 로 비교.
 * 엔진이 넘기는 상황역 플래그(일발/해저/영상개화/창깡...)까지 검증된다.
 *
 *   node scripts/oracle/fromGames.ts 300 | .venv/bin/python scripts/oracle/check.py
 */
import { playRound } from '../../src/game/playRound.ts';
import { SimpleBot } from '../../src/players/simpleBot.ts';
import { RandomBot } from '../../src/players/testBots.ts';
import { seatWind } from '../../src/core/round.ts';
import { doraIndicators, uraDoraIndicators } from '../../src/core/wall.ts';
import type { Seat } from '../../src/core/hand.ts';

const rounds = Number(process.argv[2] ?? 300);
for (let i = 0; i < rounds; i++) {
  const players = [0, 1, 2, 3].map((s) => (s === i % 4 && i % 3 === 0 ? new RandomBot(`g${i}`) : new SimpleBot()));
  const rec = await playRound({ seed: `games-${i}`, dealer: (i % 4) as Seat, roundWind: 27 + (i % 2) }, players);
  const r = rec.result;
  if (r.type !== 'win') continue;
  const s = rec.final;
  for (const w of r.wins) {
    const hand = s.hands[w.winner];
    const sc = w.score;
    const isDealer = w.winner === s.config.dealer;
    const total = w.flags.tsumo ? (isDealer ? 3 * sc.tsumoNonDealer : sc.tsumoDealer + 2 * sc.tsumoNonDealer) : sc.ron;
    console.log(
      JSON.stringify({
        concealed: w.flags.tsumo ? hand.concealed : [...hand.concealed, w.tile],
        melds: hand.melds,
        winTile: w.tile,
        flags: w.flags,
        seatWind: seatWind(w.winner, s.config.dealer),
        roundWind: s.config.roundWind,
        isDealer,
        doraIndicators: doraIndicators(s.wall),
        uraIndicators: w.flags.riichi || w.flags.doubleRiichi ? uraDoraIndicators(s.wall) : [],
        ours: { han: sc.han, fu: sc.fu, yakuman: sc.yakuman, total, yaku: sc.yaku.map((y) => y.id) },
      }),
    );
  }
}
