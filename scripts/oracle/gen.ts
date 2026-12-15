/**
 * 점수 계산 교차검증용 랜덤 화료 손 생성기.
 * 손 + 우리 계산 결과를 JSON 한 줄씩 출력 → check.py 가 Python `mahjong` 결과와 비교.
 *
 *   node scripts/oracle/gen.ts 20000 seed | .venv/bin/python scripts/oracle/check.py
 */
import { createRng, type Rng } from '../../src/core/rng.ts';
import { NUM_TILES, kindOf, TERMINALS_AND_HONORS, isTerminalOrHonor, type Kind, type TileId } from '../../src/core/tiles.ts';
import { scoreHand, type ScoreInput } from '../../src/core/scoring/score.ts';
import { DEFAULT_RULES } from '../../src/core/rules.ts';
import type { Meld } from '../../src/core/hand.ts';
import type { WinFlags } from '../../src/core/round.ts';

const n = Number(process.argv[2] ?? 1000);
const rng = createRng(process.argv[3] ?? 'oracle');

class Pool {
  used = new Set<TileId>();
  take(k: Kind, r: Rng): TileId {
    const free = [0, 1, 2, 3].map((c) => k * 4 + c).filter((t) => !this.used.has(t));
    if (free.length === 0) throw new Error('exhausted');
    const t = free[r.int(free.length)];
    this.used.add(t);
    return t;
  }
  any(r: Rng): TileId {
    for (;;) {
      const t = r.int(NUM_TILES);
      if (!this.used.has(t)) { this.used.add(t); return t; }
    }
  }
}

type Style = 'mixed' | 'flush' | 'toitoi' | 'terminal' | 'tanyao' | 'honors';

function pickKind(r: Rng, style: Style, suit: number, forShuntsu: boolean): Kind {
  const honorsOk = !forShuntsu;
  switch (style) {
    case 'flush':
      if (honorsOk && r.int(4) === 0) return 27 + r.int(7);
      return suit * 9 + r.int(forShuntsu ? 7 : 9);
    case 'terminal':
      if (forShuntsu) return r.int(3) * 9 + (r.int(2) ? 0 : 6);
      return TERMINALS_AND_HONORS[r.int(13)];
    case 'tanyao':
      return r.int(3) * 9 + 1 + r.int(forShuntsu ? 5 : 7);
    case 'honors':
      if (honorsOk) return 27 + r.int(7);
      return r.int(3) * 9 + r.int(7);
    default:
      if (forShuntsu) return r.int(3) * 9 + r.int(7);
      return r.int(34);
  }
}

function generate(r: Rng): ScoreInput | null {
  const pool = new Pool();
  const rules = DEFAULT_RULES;
  const seatWind = 27 + r.int(4);
  const roundWind = 27 + r.int(2);
  const tsumo = r.int(2) === 0;
  const mode = r.int(100);
  const concealed: TileId[] = [];
  const melds: Meld[] = [];

  if (mode < 6) {
    // 치또이
    const flush = r.int(3) === 0;
    const suit = r.int(3);
    const kinds = new Set<Kind>();
    while (kinds.size < 7) kinds.add(flush ? (r.int(4) === 0 ? 27 + r.int(7) : suit * 9 + r.int(9)) : r.int(34));
    for (const k of kinds) concealed.push(pool.take(k, r), pool.take(k, r));
  } else if (mode < 8) {
    // 국사
    for (const k of TERMINALS_AND_HONORS) concealed.push(pool.take(k, r));
    concealed.push(pool.take(TERMINALS_AND_HONORS[r.int(13)], r));
  } else {
    const styles: Style[] = ['mixed', 'mixed', 'flush', 'flush', 'toitoi', 'terminal', 'tanyao', 'honors'];
    const style = styles[r.int(styles.length)];
    const suit = r.int(3);
    const openRate = [0, 0.15, 0.4][r.int(3)];
    for (let b = 0; b < 4; b++) {
      const shuntsu = style !== 'toitoi' && style !== 'honors' && r.int(10) < 6;
      const k = pickKind(r, style, suit, shuntsu);
      if (shuntsu) {
        const tiles = [pool.take(k, r), pool.take(k + 1, r), pool.take(k + 2, r)];
        if (r.next() < openRate) melds.push({ type: 'chi', tiles, called: tiles[r.int(3)], from: r.int(3) as 0 });
        else concealed.push(...tiles);
      } else {
        const kan = r.int(10) === 0;
        const tiles = [pool.take(k, r), pool.take(k, r), pool.take(k, r)];
        if (kan) {
          tiles.push(pool.take(k, r));
          const t = (['ankan', 'minkan', 'kakan'] as const)[r.int(3)];
          melds.push(t === 'ankan' ? { type: 'ankan', tiles } : { type: t, tiles, called: tiles[0], from: r.int(4) as 0 });
        } else if (r.next() < openRate) {
          melds.push({ type: 'pon', tiles, called: tiles[0], from: r.int(4) as 0 });
        } else concealed.push(...tiles);
      }
    }
    const pk = pickKind(r, style === 'tanyao' ? 'tanyao' : style, suit, false);
    concealed.push(pool.take(pk, r), pool.take(pk, r));
  }

  const winTile = concealed[r.int(concealed.length)];
  const closed = melds.every((m) => m.type === 'ankan');
  const hasKan = melds.some((m) => m.type.endsWith('kan'));
  const riichi = closed && r.int(10) < 4;
  const double = riichi && r.int(10) === 0;
  const lastTile = r.int(25) === 0;
  const firstTurn = closed && melds.length === 0 && tsumo && !riichi && r.int(50) === 0;
  const flags: WinFlags = {
    tsumo,
    riichi: riichi && !double,
    doubleRiichi: double,
    ippatsu: false,
    rinshan: tsumo && hasKan && r.int(5) === 0,
    chankan: !tsumo && !lastTile && r.int(30) === 0 && !isTerminalOrHonor(kindOf(winTile)),
    haitei: false,
    houtei: false,
    tenhou: firstTurn && seatWind === 27,
    chiihou: firstTurn && seatWind !== 27,
  };
  flags.ippatsu = riichi && !flags.rinshan && r.int(4) === 0; // 영상개화(내 깡)는 일발을 지움
  flags.haitei = tsumo && lastTile && !flags.rinshan;
  flags.houtei = !tsumo && lastTile;

  const doraCount = 1 + r.int(3);
  const doraIndicators = Array.from({ length: doraCount }, () => pool.any(r));
  const uraIndicators = riichi ? Array.from({ length: doraCount }, () => pool.any(r)) : [];
  return { concealed, melds, winTile, flags, seatWind, roundWind, isDealer: seatWind === 27, doraIndicators, uraIndicators, rules };
}

let made = 0;
while (made < n) {
  let input: ScoreInput | null;
  try {
    input = generate(rng);
  } catch {
    continue; // 같은 패 5장 필요 → 다시
  }
  if (!input) continue;
  const res = scoreHand(input);
  const total = !res ? 0 : input.flags.tsumo ? (input.isDealer ? 3 * res.tsumoNonDealer : res.tsumoDealer + 2 * res.tsumoNonDealer) : res.ron;
  const { rules: _rules, ...rest } = input;
  console.log(
    JSON.stringify({
      ...rest,
      ours: res && {
        han: res.han, fu: res.fu, yakuman: res.yakuman, total,
        yaku: res.yaku.map((y) => y.id), dora: res.dora + res.aka + res.ura,
      },
    }),
  );
  made++;
}
