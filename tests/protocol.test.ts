import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventFor, startRound, applyAction, legalActions } from '../src/core/round.ts';
import { DEFAULT_RULES, mergeRules } from '../src/core/rules.ts';
import { parseClientMsg, PROTOCOL_VERSION } from '../src/server/protocol.ts';

test('eventFor: 쯔모패는 본인만, 관전자(null)는 아무도 못 봄. 나머지 이벤트는 그대로', () => {
  let { state } = startRound({ seed: 'ev' });
  const discard = legalActions(state, 0).find((a) => a.type === 'discard')!;
  // 타패 → (울 수 있는 사람이 있으면 전원 패스) → 다음 사람 쯔모. 그동안 나온 이벤트를 다 모음
  const step = applyAction(state, 0, discard);
  state = step.state;
  const events = [...step.events];
  while (state.phase.kind === 'response') {
    const r = applyAction(state, state.phase.waiting[0], { type: 'pass' });
    state = r.state;
    events.push(...r.events);
  }
  const draw = events.find((e) => e.type === 'draw')!;
  assert.ok(draw && draw.type === 'draw');
  assert.equal(eventFor(draw, draw.seat), draw);
  assert.deepEqual(eventFor(draw, ((draw.seat + 1) % 4) as 0 | 1 | 2 | 3), { ...draw, tile: null });
  assert.deepEqual(eventFor(draw, null), { ...draw, tile: null });
  const d = { type: 'discard', seat: 0, tile: 5, tsumogiri: false, riichi: false } as const;
  assert.equal(eventFor(d, 2), d);
});

test('mergeRules: 바꾼 것만 덮고, 이상한 값은 에러 문자열', () => {
  assert.equal(mergeRules(undefined), DEFAULT_RULES);
  const r = mergeRules({ kuitan: false, startScore: 30000, targetScore: 35000 });
  assert.ok(typeof r === 'object');
  assert.equal(r.kuitan, false);
  assert.equal(r.akaDora, DEFAULT_RULES.akaDora);
  assert.equal(r.startScore, 30000);
  assert.match(mergeRules({ nope: true }) as string, /모르는 룰/);
  assert.match(mergeRules({ kuitan: 1 }) as string, /true\/false/);
  assert.match(mergeRules({ startScore: 25050 }) as string, /100점 단위/);
  assert.match(mergeRules({ startScore: 40000 }) as string, /기준점/);
  assert.match(mergeRules([]) as string, /객체/);
});

test('parseClientMsg: 버전, 모양, 행동 필드 검사', () => {
  const v = PROTOCOL_VERSION;
  assert.deepEqual(parseClientMsg({ type: 'hello', protocolVersion: v, sessionId: 'a' }), { type: 'hello', protocolVersion: v, sessionId: 'a' });
  assert.match(parseClientMsg({ type: 'hello' }) as string, /protocol-mismatch/);
  assert.match(parseClientMsg({ type: 'new', protocolVersion: v, length: 'west' }) as string, /length/);
  assert.match(parseClientMsg({ type: 'new', protocolVersion: v, rules: 3 }) as string, /rules/);
  assert.equal(typeof parseClientMsg({ type: 'action', action: { type: 'chi', tiles: [1, 2] } }), 'object');
  assert.match(parseClientMsg({ type: 'action', action: { type: 'chi', tiles: [1] } }) as string, /tiles/);
  assert.match(parseClientMsg({ type: 'action', action: { type: 'fly' } }) as string, /action/);
  assert.match(parseClientMsg({ type: 'config', botDelayMs: 'x' }) as string, /숫자/);
  assert.match(parseClientMsg({ type: 'seek', round: 0, step: 1.5 }) as string, /정수/);
  assert.match(parseClientMsg(null) as string, /객체/);
  assert.match(parseClientMsg([]) as string, /객체/);
});

test('parseClientMsg: 사람 수와 봇 강도 개수, join', () => {
  const v = PROTOCOL_VERSION;
  assert.equal(typeof parseClientMsg({ type: 'new', protocolVersion: v, humans: 2, bots: ['easy', 'hard'] }), 'object');
  assert.match(parseClientMsg({ type: 'new', protocolVersion: v, humans: 2, bots: ['easy', 'hard', 'hard'] }) as string, /2개/);
  assert.match(parseClientMsg({ type: 'new', protocolVersion: v, bots: ['easy'] }) as string, /3개/);
  assert.match(parseClientMsg({ type: 'new', protocolVersion: v, humans: 5 }) as string, /1~4/);
  assert.equal(typeof parseClientMsg({ type: 'new', protocolVersion: v, humans: 4, bots: [] }), 'object');
  assert.equal(typeof parseClientMsg({ type: 'join', protocolVersion: v, sessionId: 'x', name: '친구' }), 'object');
  assert.match(parseClientMsg({ type: 'join', protocolVersion: v }) as string, /sessionId/);
  assert.match(parseClientMsg({ type: 'join', protocolVersion: v, sessionId: 'x', name: 3 }) as string, /name/);
  assert.match(parseClientMsg({ type: 'hello', protocolVersion: v, token: 3 }) as string, /token/);
});
