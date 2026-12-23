import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, isLevel, tellsAt, type Level } from '../src/game/level.ts';
import { TELL_PROFILES } from '../src/game/tells.ts';
import { playMatch } from '../src/game/playMatch.ts';
import { ranking } from '../src/core/match.ts';
import { RuleBot, STYLES } from '../src/players/ruleBot.ts';
import { GameSession } from '../src/server/session.ts';
import type { ServerMsg } from '../src/server/protocol.ts';

/** 둘씩 섞어 앉혔을 때 앞쪽의 평균 순위 (비기면 2.5) */
async function rankAgainst(a: Level, b: Level, matches: number): Promise<number> {
  let sum = 0;
  for (let i = 0; i < matches; i++) {
    const mine = (s: number) => (s + i) % 2 === 0;
    const players = [0, 1, 2, 3].map((s) => new RuleBot(`${s}`, STYLES.balanced, LEVELS[mine(s) ? a : b].skill, `${i}:${s}`));
    const { final } = await playMatch({ seed: `level${i}`, length: 'east' }, players);
    ranking(final.scores).forEach((s, place) => { if (mine(s)) sum += (place + 1) / 2; });
  }
  return sum / matches;
}

// 시드가 정해져 있어 결과는 늘 같다. 판 수를 늘려 잰 값은 docs/FEATURES.md 에
test('난이도: 쉬움은 보통에게, 보통은 어려움에게 진다', async () => {
  const [easy, normal] = [await rankAgainst('easy', 'normal', 24), await rankAgainst('normal', 'hard', 24)];
  assert.ok(easy > 2.5, `쉬움 평균 ${easy}위`);
  assert.ok(normal > 2.5, `보통 평균 ${normal}위`);
});

test('난이도: 버릇 확률은 1을 넘지 않고, 어려울수록 텐파이를 숨기고 허세가 는다', () => {
  for (const p of TELL_PROFILES) {
    const [easy, normal, hard] = (['easy', 'normal', 'hard'] as const).map((l) => tellsAt(LEVELS[l], p));
    for (const t of [easy, normal, hard]) assert.ok(Object.values(t).every((x) => x >= 0 && x <= 1));
    assert.ok(easy.tenpai > normal.tenpai && normal.tenpai > hard.tenpai);
    assert.ok(easy.far < normal.far && normal.far < hard.far);
  }
});

test('난이도: 모르는 값은 거르고, 고른 것은 세션과 저장 옵션에 남는다', () => {
  assert.deepEqual(['easy', 'hard', 'toString', 3, undefined].map(isLevel), [true, true, false, false, false]);
  let saved: string | undefined, sent: ServerMsg | undefined;
  const s = new GameSession('level', { seed: 'level', level: 'hard', botDelayMs: 0, onSave: (o) => { saved = o.level; } });
  s.attach((m) => { if (m.type === 'session') sent = m; });
  s.close();
  assert.equal(saved, 'hard');
  assert.ok(sent?.type === 'session' && sent.level === 'hard');
});
