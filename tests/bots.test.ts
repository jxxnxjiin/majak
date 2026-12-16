import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playRound } from '../src/game/playRound.ts';
import { playMatch } from '../src/game/playMatch.ts';
import { ranking } from '../src/core/match.ts';
import type { Action, PlayerView } from '../src/core/round.ts';
import { SimpleBot } from '../src/players/simpleBot.ts';
import { BOT_PROFILES, RuleBot, SIMPLE_PROFILE, parseBotSpec, type BotLevel } from '../src/players/ruleBot.ts';
import type { Player } from '../src/players/types.ts';

/** 4자리 모두 같은 결정을 두 봇에 물어보고 비교하는 관찰자 */
function twin(a: Player, b: Player, onDiff: (x: Action, y: Action) => void): Player {
  return {
    name: 'twin',
    decide(v: PlayerView, legal: Action[]) {
      const x = a.decide(v, legal) as Action;
      const y = b.decide(v, legal) as Action;
      if (JSON.stringify(x) !== JSON.stringify(y)) onDiff(x, y);
      return x;
    },
  };
}

test('RuleBot (M9 기능을 끈 SIMPLE_PROFILE) = SimpleBot: 같은 판에서 같은 결정', async () => {
  let diffs = 0;
  const p = twin(new SimpleBot('s'), new RuleBot('h', SIMPLE_PROFILE, 'seed'), () => diffs++);
  for (let i = 0; i < 40; i++) await playRound({ seed: `eq${i}` }, [p, p, p, p]);
  assert.equal(diffs, 0);
});

test('RuleBot: 같은 시드 + 같은 상황 = 같은 결정 (봇 상태 없음), 시드가 다르면 갈림', async () => {
  let same = 0;
  let other = 0;
  const p1 = twin(new RuleBot('a', 'easy', 'x'), new RuleBot('b', 'easy', 'x'), () => same++);
  for (let i = 0; i < 20; i++) await playRound({ seed: `det${i}` }, [p1, p1, p1, p1]);
  assert.equal(same, 0);
  const p2 = twin(new RuleBot('a', 'easy', 'x'), new RuleBot('b', 'easy', 'y'), () => other++);
  for (let i = 0; i < 20; i++) await playRound({ seed: `det${i}` }, [p2, p2, p2, p2]);
  assert.ok(other > 0, 'easy 는 시드에 따라 다른 수를 둔다');
});

test('RuleBot: 중간부터 이어 쳐도(resume) 처음부터 친 것과 같다', async () => {
  const bots = () => (['easy', 'normal', 'hard', 'easy'] as BotLevel[]).map((l, i) => new RuleBot(`b${i}`, l, `r:${i}`));
  const full = await playRound({ seed: 'rb-resume' }, bots());
  const half = Math.floor(full.log.length / 2);
  const resumed = await playRound({ seed: 'rb-resume' }, bots(), { resume: full.log.slice(0, half) });
  assert.deepEqual(resumed.log, full.log);
});

test('RuleBot 프로필: riichiRate 0 이면 리치 안 함, easy 는 베타오리 안 함', async () => {
  const dama = new RuleBot('d', { ...BOT_PROFILES.hard, riichiRate: 0 });
  let riichi = 0;
  let damaReasons = 0;
  const spy: Player = {
    name: 'spy',
    decide(v, legal) {
      const a = dama.decide(v, legal);
      if (a.type === 'discard' && a.riichi) riichi++;
      if (dama.lastReason === '텐파이지만 다마') damaReasons++;
      return a;
    },
  };
  for (let i = 0; i < 30; i++) await playRound({ seed: `dama${i}` }, [spy, spy, spy, spy]);
  assert.equal(riichi, 0);
  assert.ok(damaReasons > 0, '리치할 수 있던 순간이 있었다');

  const easy = new RuleBot('e', 'easy');
  const reasons = new Set<string | null>();
  const spyE: Player = { name: 'e', decide: (v, l) => { const a = easy.decide(v, l); reasons.add(easy.lastReason); return a; } };
  for (let i = 0; i < 30; i++) await playRound({ seed: `easy${i}` }, [spyE, new SimpleBot('a'), new SimpleBot('b'), new SimpleBot('c')]);
  assert.ok(!reasons.has('베타오리 (현물)'));
});

test('parseBotSpec: 기능 끄기 조합', () => {
  assert.deepEqual(parseBotSpec('hard'), BOT_PROFILES.hard);
  assert.equal(parseBotSpec('hard-calls-kan')?.callAggression, 0);
  assert.equal(parseBotSpec('hard-calls-kan')?.kan, false);
  assert.equal(parseBotSpec('hard-danger')?.defense, 'genbutsu');
  assert.equal(parseBotSpec('hard-nope'), null);
  assert.equal(parseBotSpec('simple'), null);
});

test('hard: 울기도 하고, 운 손은 역 있는 화료만 (엔진이 막지만 봇이 역 없는 텐파이에 갇히지 않는지)', async () => {
  let calls = 0;
  let openWins = 0;
  for (let i = 0; i < 30; i++) {
    const bots = [0, 1, 2, 3].map((s) => new RuleBot(`h${s}`, 'hard', `c${i}:${s}`));
    const rec = await playRound({ seed: `call${i}` }, bots);
    calls += rec.final.hands.filter((h) => h.melds.some((m) => m.type !== 'ankan')).length;
    if (rec.result.type === 'win') openWins += rec.result.wins.filter((w) => rec.final.hands[w.winner].melds.some((m) => m.type !== 'ankan')).length;
  }
  assert.ok(calls >= 15, `운 손 ${calls}개 (30국 × 4명)`);
  assert.ok(openWins > 0, '운 손으로도 화료한다');
});

test('강도 회귀: 동풍전 64판(자리 순환)에서 평균 순위 hard < normal < easy', async () => {
  const order: BotLevel[] = ['hard', 'normal', 'easy', 'hard'];
  const rank = { hard: 0, normal: 0, easy: 0 };
  const games = { hard: 0, normal: 0, easy: 0 };
  const N = 64;
  for (let i = 0; i < N; i++) {
    const seats = order.map((_, s) => order[(s + i) % 4]);
    const rec = await playMatch({ seed: `m${i}`, length: 'east' }, seats.map((l, s) => new RuleBot(`${l}${s}`, l, `${i}:${s}`)));
    ranking(rec.final.scores).forEach((seat, place) => {
      rank[seats[seat]] += place + 1;
      games[seats[seat]]++;
    });
  }
  const avg = (l: BotLevel) => rank[l] / games[l];
  const msg = `hard ${avg('hard').toFixed(2)} / normal ${avg('normal').toFixed(2)} / easy ${avg('easy').toFixed(2)}`;
  assert.ok(avg('hard') < avg('normal'), msg);
  assert.ok(avg('normal') < avg('easy'), msg);
});
