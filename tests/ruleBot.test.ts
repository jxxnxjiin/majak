import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RuleBot, dangerOf } from '../src/players/ruleBot.ts';
import { RandomBot } from '../src/players/testBots.ts';
import { playMatch } from '../src/game/playMatch.ts';
import { startRound, viewFor, visibleCounts, type Action, type PlayerView } from '../src/core/round.ts';
import { countsFromTiles, kindOf, parseTiles } from '../src/core/tiles.ts';
import { legalActions } from '../src/core/round.ts';
import { wallFromScenario } from '../src/core/scenario.ts';
import type { Seat } from '../src/core/hand.ts';
import { act, checkInvariants, kindOfStr } from './helpers.ts';

const bot = new RuleBot();
const OTHERS = ['147m147p147s2345z', '258m258p258s2346z'] as const;

/** 좌석 0(친)이 discard 를 버렸을 때 좌석 1 의 봇이 하는 일 */
function respond(hand: string, discard: string): Action {
  const s = startRound({ seed: 1, wall: wallFromScenario({ hands: ['369m369p369s5674z', hand, ...OTHERS], draws: discard }) }).state;
  const after = act(s, 0, { type: 'discard', tile: s.drawnTile! });
  assert.equal(after.phase.kind, 'response');
  return bot.decide(viewFor(after, 1), legalActions(after, 1));
}

test('RuleBot: 역패는 퐁하고, 역이 안 남는 울기는 하지 않는다', () => {
  assert.equal(respond('23m567p55s77z2389s', '7z').type, 'pon');
  // 1m 을 치면 역이 없어진다
  assert.equal(respond('23m999p55s789s33z4p', '1m').type, 'pass');
});

test('RuleBot: 울어서 텐파이가 되면 탕야오로 운다', () => {
  assert.equal(respond('234m567p55s6834s7m', '7s').type, 'chi');
});

test('RuleBot: 리치한 사람에게는 현물 < 스지 < 무스지 순으로 위험하게 본다', () => {
  const s = startRound({ seed: 1, wall: wallFromScenario({ hands: ['369m369p369s5674z', '19m19p19s1234567z', ...OTHERS] }) }).state;
  const v: PlayerView = { ...viewFor(s, 1), riichi: [true, false, false, false] };
  v.discards[0] = parseTiles('4p').map((tile) => ({ tile, tsumogiri: false }));
  const mine = countsFromTiles(v.hand.concealed), known = visibleCounts(v).map((n, k) => n + mine[k]);
  const d = (t: string) => dangerOf(v, kindOfStr(t), known);
  assert.equal(d('4p'), 0);
  assert.ok(d('1p') < d('1s'), '1통은 4통의 스지');
  assert.ok(d('1s') < d('5s'));
  // 손이 멀면 현물부터 버린다
  const legal = v.hand.concealed.map((tile): Action => ({ type: 'discard', tile }));
  v.discards[0].push({ tile: parseTiles('9s')[0], tsumogiri: false });
  const a = bot.decide({ ...v, hand: { concealed: parseTiles('24579m2468p9s135z'), melds: [] } }, parseTiles('24579m2468p9s135z').map((tile): Action => ({ type: 'discard', tile })));
  assert.ok(legal.length > 0 && a.type === 'discard' && [kindOfStr('4p'), kindOfStr('9s')].includes(kindOf(a.tile)));
});

test('RuleBot: 손이 나빠지지 않는 안깡은 하고, 순자를 깨는 안깡은 하지 않는다', () => {
  const first = (hand: string, draws: string) => {
    const s = startRound({ seed: 1, wall: wallFromScenario({ hands: [hand, '169m369p369s5674z', ...OTHERS], draws }) }).state;
    return bot.decide(viewFor(s, 0), legalActions(s, 0));
  };
  assert.equal(first('111z234m567p55s79s', '1z').type, 'ankan');
  assert.equal(first('33345m567p678s55p', '3m').type, 'tsumo'); // 화료가 먼저
  assert.equal(first('33345m567p68s13z9p', '3m').type, 'discard');
});

test('RuleBot: 아무나와 쳐도 불가능한 행동 없이 끝까지 가고, 실제로 운다', async () => {
  const melds = new Set<string>();
  for (let i = 0; i < 6; i++) {
    const players = ([0, 1, 2, 3] as Seat[]).map((s) => (s === i % 4 ? new RandomBot(`${i}:${s}`) : new RuleBot()));
    const rec = await playMatch({ seed: `rb${i}`, length: 'east' }, players, { onState: checkInvariants });
    for (const r of rec.rounds) for (const { seat, action } of r.log) if (seat !== i % 4) melds.add(action.type);
  }
  for (const t of ['chi', 'pon']) assert.ok(melds.has(t), t);
});
