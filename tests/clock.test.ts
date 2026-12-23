import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameSession } from '../src/server/session.ts';
import { TIME_LIMITS, type ServerMsg } from '../src/server/protocol.ts';
import type { RoundSave } from '../src/server/store.ts';

type Ask = Extract<ServerMsg, { type: 'ask' }>;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
// 진짜 시간으로는 오래 걸려서 줄여서 잰다
Object.assign(TIME_LIMITS.normal, { base: 40, bank: 120 });

function open(seed: string) {
  const asks: Ask[] = [];
  let save: RoundSave | undefined;
  const s = new GameSession(seed, { seed, botDelayMs: 0, onSave: (_, r) => { save = r; } });
  s.attach((m) => { if (m.type === 'ask') asks.push(m); });
  return { s, asks, mine: () => (save?.log ?? []).filter((l) => l.seat === 0) };
}

test('제한 시간: 답이 없으면 여유까지 쓴 뒤 쯔모기리하거나 넘기고, 여유는 줄어든다', async () => {
  const { s, asks, mine } = open('clock');
  await wait(20);
  assert.equal(asks[0].time, null, '정하기 전에는 제한이 없다');
  s.handle({ type: 'config', timeLimit: 'normal' });
  assert.deepEqual(asks.at(-1)!.time, { base: 40, bank: 120 });
  await wait(40 + 120 + 300 + 80);
  const [first] = mine();
  assert.ok(first && (first.action.type === 'discard' || first.action.type === 'pass'));
  assert.equal(first.action.type === 'discard' && first.action.riichi === true, false);
  assert.equal(asks.at(-1)!.time?.bank, 0, '여유를 다 썼다');
  s.close();
});

test('제한 시간: 안내 창을 보는 동안(none)과 끊긴 동안에는 멈추고, 여유는 그대로다', async () => {
  const { s, asks, mine } = open('clock');
  await wait(20);
  s.handle({ type: 'config', timeLimit: 'normal' });
  await wait(80);
  s.handle({ type: 'config', timeLimit: 'none' });
  await wait(550);
  assert.equal(mine().length, 0);
  s.handle({ type: 'config', timeLimit: 'normal' });
  const bank = asks.at(-1)!.time!.bank;
  assert.ok(bank < 120 && bank > 0, `${bank}`);
  const send = () => {};
  s.attach(send);
  s.detach(send);
  await wait(550);
  assert.equal(mine().length, 0);
  s.handle({ type: 'config', timeLimit: 'constructor' as 'none' });
  s.close();
});
