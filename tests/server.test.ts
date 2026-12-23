/**
 * 서버 끝-끝 테스트: 진짜 WebSocket 으로 붙어서 동풍전 한 판을 끝까지 둔다.
 * 사람 자리는 간단한 자동 클라이언트가 대신 고른다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket as WsClient } from 'ws';
import { startServer } from '../src/server/server.ts';
import type { ServerMsg } from '../src/server/protocol.ts';
import type { Action } from '../src/core/round.ts';
import { kindOf } from '../src/core/tiles.ts';
import { nextRoundConfig, startMatch } from '../src/core/match.ts';
import { legalActions, startRound, viewFor } from '../src/core/round.ts';
import { wallFromScenario } from '../src/core/scenario.ts';
import { GameSession, hintsFor } from '../src/server/session.ts';

/** 메시지를 큐에 쌓고 조건에 맞는 걸 기다리는 작은 클라이언트 */
class Client {
  ws: WebSocket;
  inbox: ServerMsg[] = [];
  private waiters: Array<() => void> = [];
  opened: Promise<void>;
  constructor(port: number) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.opened = new Promise((r) => this.ws.addEventListener('open', () => r()));
    this.ws.addEventListener('message', (ev) => {
      this.inbox.push(JSON.parse(String(ev.data)));
      for (const w of this.waiters.splice(0)) w();
    });
  }
  send(msg: unknown) {
    this.ws.send(JSON.stringify(msg));
  }
  /** 받은 메시지 중 pred 에 맞는 첫 것을 꺼냄 (없으면 올 때까지 대기) */
  async next<T extends ServerMsg['type']>(...types: T[]): Promise<Extract<ServerMsg, { type: T }>> {
    for (;;) {
      const i = this.inbox.findIndex((m) => (types as string[]).includes(m.type));
      if (i >= 0) return this.inbox.splice(i, 1)[0] as Extract<ServerMsg, { type: T }>;
      await new Promise<void>((r) => {
        const timer = setTimeout(() => r(), 5000);
        this.waiters.push(() => {
          clearTimeout(timer);
          r();
        });
      });
    }
  }
  close() {
    this.ws.close();
  }
}

function choose(legal: Action[], hints: Extract<ServerMsg, { type: 'ask' }>['hints']): Action {
  const win = legal.find((a) => a.type === 'tsumo' || a.type === 'ron');
  if (win) return win;
  const discards = legal.filter((a) => a.type === 'discard' && !a.riichi);
  if (discards.length) {
    const best = hints.find((h) => discards.some((d) => d.type === 'discard' && kindOf(d.tile) === h.kind));
    return discards.find((d) => d.type === 'discard' && best && kindOf(d.tile) === best.kind) ?? discards[0];
  }
  return legal.find((a) => a.type === 'pass') ?? legal[0];
}

test('서버: 동풍전 한 판 끝까지 + 재접속 + 잘못된 행동 거부', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0 });
  try {
    let c = new Client(srv.port);
    await c.opened;
    c.send({ type: 'hello', sessionId: 'nope' });
    assert.equal((await c.next('error')).message, 'no-session');

    c.send({ type: 'new', seed: 'server-test', length: 'east' });
    const sess = await c.next('session');
    assert.equal(sess.seat, 0);
    assert.equal(sess.names.length, 4);

    // 잘못된 행동은 에러로 돌려받고 판은 계속
    const ask0 = await c.next('ask');
    c.send({ type: 'action', action: { type: 'discard', tile: 999 } });
    assert.match((await c.next('error')).message, /불가능한 행동/);

    // 재접속: 끊고 다시 붙으면 같은 질문을 다시 받는다
    c.close();
    c = new Client(srv.port);
    await c.opened;
    c.send({ type: 'hello', sessionId: sess.id });
    assert.equal((await c.next('session')).id, sess.id);
    const view = await c.next('view');
    assert.equal(view.view.seat, 0);
    // 남의 손패는 안 보임
    assert.equal(view.view.hand.concealed.length >= 13, true);
    assert.equal(JSON.stringify(view.view).includes('"hands"'), false);
    const again = await c.next('ask');
    assert.deepEqual(again.legal, ask0.legal);

    let pending: Extract<ServerMsg, { type: 'ask' }> | null = again;
    let rounds = 0;
    for (;;) {
      if (pending) {
        c.send({ type: 'action', action: choose(pending.legal, pending.hints) });
        pending = null;
      }
      const m = await c.next('ask', 'roundEnd', 'matchEnd', 'error');
      if (m.type === 'error') assert.fail(m.message);
      if (m.type === 'ask') pending = m;
      if (m.type === 'roundEnd') {
        rounds++;
        assert.equal(m.info.deltas.length, 4);
        c.send({ type: 'next' });
      }
      if (m.type === 'matchEnd') {
        assert.equal(m.ranking.length, 4);
        const total = m.ranking.reduce((a, r) => a + r.score, 0);
        assert.equal(total % 1000, 0); // 남은 공탁은 1등에게
        assert.equal(total, 100000);
        break;
      }
    }
    assert.ok(rounds >= 4, `국 수 ${rounds}`);
    c.close();
  } finally {
    await srv.close();
  }
});

test('서버: 세션 id 로 패산을 계산할 수 없다', async () => {
  // 예전엔 시드를 안 주면 세션 id 가 그대로 시드라서, 클라이언트가 남의 손패까지 재현할 수 있었음
  const srv = await startServer({ port: 0, botDelayMs: 0 });
  try {
    const c = new Client(srv.port);
    await c.opened;
    c.send({ type: 'new' });
    const { id, seat, names } = await c.next('session');
    assert.deepEqual([1, 2, 3].map((r) => names[(seat + r) % 4]), ['냥봇', '멍봇', '삐봇']);
    const { view, tells } = await c.next('view');
    const guess = startRound(nextRoundConfig(startMatch({ seed: id }))).state;
    assert.notDeepEqual(guess.hands[seat].concealed, view.hand.concealed);
    assert.deepEqual(tells, []);
    c.close();
  } finally {
    await srv.close();
  }
});

test('서버: public 밖 파일은 못 읽음', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0 });
  try {
    const ok = await fetch(`http://127.0.0.1:${srv.port}/`);
    assert.equal(ok.status, 200);
    for (const p of ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json']) {
      const r = await fetch(`http://127.0.0.1:${srv.port}${p}`);
      assert.notEqual(r.status, 200, p);
    }
  } finally {
    await srv.close();
  }
});

test('서버: BOT_DELAY 를 안 주면 봇 타패 간격 기본값(1000ms)이 적용된다', async () => {
  // 예전엔 botDelayMs: undefined 가 기본값을 덮어써서 봇이 쉬지 않고 연달아 버렸음
  const srv = await startServer({ port: 0 });
  try {
    const c = new Client(srv.port);
    await c.opened;
    c.send({ type: 'new', seed: 'delay' });
    await c.next('session');
    const [session] = srv.sessions.values();
    assert.equal(session.opts.botDelayMs, 1000);
    c.close();
  } finally {
    await srv.close();
  }
});

test('서버: config 메시지로 봇 생각 시간을 바꾼다 (0~5000ms로 자름)', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0 });
  try {
    const c = new Client(srv.port);
    await c.opened;
    c.send({ type: 'new', seed: 'config' });
    const hello = await c.next('session');
    assert.equal(hello.botDelayMs, 0);
    const [session] = srv.sessions.values();
    const setAndRead = async (botDelayMs: unknown) => {
      c.send({ type: 'config', botDelayMs });
      // 메시지 처리 순서는 보장되니까 아무 응답이나 하나 더 받으면 반영돼 있음
      c.send({ type: 'hello', sessionId: session.id });
      await c.next('session');
      return session.opts.botDelayMs;
    };
    assert.equal(await setAndRead(1500), 1500);
    assert.equal(await setAndRead(99999), 5000);
    assert.equal(await setAndRead(-3), 0);
    assert.equal(await setAndRead('abc'), 0); // 숫자가 아니면 무시
    c.close();
  } finally {
    await srv.close();
  }
});

test('서버: 이상한 메시지를 받아도 꺼지지 않고 판이 이어진다', async () => {
  // 예전엔 null 하나로 핸들러에서 예외가 나 서버 전체가 종료됐음
  const srv = await startServer({ port: 0, botDelayMs: 0 });
  try {
    const c = new Client(srv.port);
    await c.opened;
    for (const bad of [null, 1, 'x', [], {}]) {
      c.send(bad);
      await c.next('error');
    }
    c.send({ type: 'new', seed: { a: 1 } });
    const { id } = await c.next('session');
    const ask = await c.next('ask');
    const inGame = [null, { type: 'nope' }, { type: 'action' }, { type: 'action', action: null }, { type: 'config', botDelayMs: { toString: 1, valueOf: 1 } }];
    for (const bad of inGame) {
      c.send(bad);
      await c.next('error');
    }

    // 너무 큰 메시지는 그 연결만 끊긴다
    const big = new Client(srv.port);
    await big.opened;
    const closed = new Promise<void>((r) => big.ws.addEventListener('close', () => r()));
    big.ws.send('x'.repeat(1024 * 1024));
    await closed;

    c.send({ type: 'hello', sessionId: id });
    assert.deepEqual((await c.next('ask')).legal, ask.legal);
    c.close();
  } finally {
    await srv.close();
  }
});

test('서버: 같은 세션을 연 탭 중 하나를 닫아도 남은 탭의 판은 안 지워진다', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0, idleTtlMs: 50 });
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const closeTab = (c: Client) =>
    new Promise<void>((r) => {
      c.ws.addEventListener('close', () => r());
      c.close();
    });
  try {
    const a = new Client(srv.port);
    await a.opened;
    a.send({ type: 'new' });
    const { id } = await a.next('session');
    const b = new Client(srv.port);
    await b.opened;
    b.send({ type: 'hello', sessionId: id });
    await b.next('session');

    await closeTab(a);
    await wait(200);
    assert.ok(srv.sessions.has(id));

    await closeTab(b);
    await wait(200);
    assert.ok(!srv.sessions.has(id));
  } finally {
    await srv.close();
  }
});

test('서버: 훔쳐보기는 결과만 알려주고, 들키면 국이 끝날 때 벌점이 반영된다', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0 });
  try {
    const c = new Client(srv.port);
    await c.opened;
    c.send({ type: 'new', seed: 'peek' });
    assert.deepEqual((await c.next('gaze')).gaze.map((g) => g.seat), [1, 2, 3]);
    let ask = await c.next('ask');
    c.inbox = [];

    // 새 국 직후엔 봇이 모두 딴 데를 보고 있어서 첫 번째는 반드시 성공
    c.send({ type: 'peek', seat: 2 });
    assert.equal((await c.next('peek')).target, 2);
    const ok = await c.next('peek');
    assert.deepEqual([ok.target, ok.peeksLeft, ok.seen.length, ok.seen[0].seat], [null, 2, 1, 2]);

    // 누가 쳐다볼 때 시작하면 들킨다
    let watcher;
    while (!watcher) watcher = (await c.next('gaze')).gaze.find((g) => g.gaze === 'watching');
    c.send({ type: 'peek', seat: 1 });
    assert.equal((await c.next('peek')).caughtBy, watcher.seat);

    for (;;) {
      c.send({ type: 'action', action: choose(ask.legal, ask.hints) });
      const m = await c.next('ask', 'roundEnd');
      if (m.type === 'ask') { ask = m; continue; }
      assert.equal(m.info.caughtBy, watcher.seat);
      assert.deepEqual(m.info.scoresAfter, m.info.deltas.map((d) => 25000 + d));
      break;
    }
    c.close();
  } finally {
    await srv.close();
  }
});

test('서버: 나중에 연 탭이 조작권을 갖고, 밀려난 탭은 판을 건드리지 못한다', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0 });
  try {
    const a = new Client(srv.port);
    await a.opened;
    a.send({ type: 'new', seed: 'tabs' });
    const { id } = await a.next('session');
    const ask = await a.next('ask');
    a.send({ type: 'peek', seat: 1 });
    assert.equal((await a.next('peek')).target, null); // 접속 때 받은 상태
    assert.equal((await a.next('peek')).target, 1);

    const b = new Client(srv.port);
    await b.opened;
    b.send({ type: 'hello', sessionId: id });
    assert.equal((await b.next('peek')).target, null, '이전 탭의 훔쳐보기는 이어받지 않음');
    assert.equal((await a.next('error')).message, 'taken-over');

    a.send({ type: 'action', action: ask.legal[0] });
    assert.match((await a.next('error')).message, /세션 없음/);
    a.send({ type: 'new' });
    assert.notEqual((await a.next('session')).id, id);
    assert.ok(srv.sessions.has(id));
    b.send({ type: 'action', action: ask.legal[0] });
    await b.next('view');
    a.close();
    b.close();
  } finally {
    await srv.close();
  }
});

test('서버: 봇만 응답을 고민하는 상태는 보내지 않는다. 결과 화면에서 닫아도 세션이 끝난다', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0 });
  try {
    const c = new Client(srv.port);
    await c.opened;
    c.send({ type: 'new', seed: 'test2', length: 'east' });
    const [session] = await c.next('session').then(() => [...srv.sessions.values()]);
    for (;;) {
      const m = await c.next('ask', 'view', 'roundEnd');
      if (m.type === 'view' && m.view.phase.kind === 'response') {
        // 내가 고를 게 있을 때만 응답 상태가 온다
        await c.next('ask').then((ask) => {
          assert.ok(ask.legal.some((a) => a.type === 'pass'));
          c.send({ type: 'action', action: choose(ask.legal, ask.hints) });
        });
      } else if (m.type === 'ask') c.send({ type: 'action', action: choose(m.legal, m.hints) });
      else if (m.type === 'roundEnd') break;
    }
    c.send({ type: 'new' });
    await session.done;
    c.close();
  } finally {
    await srv.close();
  }
});

test('도움말: 적5를 버릴 때와 일반 5를 버릴 때의 점수가 다르다', async () => {
  const wall = wallFromScenario({ hands: ['234m304p456s67s88m', '147m147p147s2345z', '258m258p258s2345z', '369m369p36s23456z'], draws: '5p', dead: '11z77z9s' });
  const s = startRound({ seed: 1, wall }).state;
  const h = hintsFor(viewFor(s, 0), legalActions(s, 0)).find((x) => x.kind === 13)!;
  const points = (t: typeof h.tenpai) => t!.waits[1].ron!.points;
  assert.deepEqual([points(h.tenpai), points(h.tenpaiRed)], [5800, 2900]);
});

test('서버: 판이 꽉 차면 끊긴 판부터 치우고, 모두 접속 중이면 거절한다', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0, maxSessions: 1 });
  try {
    const [a, b] = [new Client(srv.port), new Client(srv.port)];
    await Promise.all([a.opened, b.opened]);
    a.send({ type: 'new' });
    const { id } = await a.next('session');
    b.send({ type: 'new' });
    assert.equal((await b.next('error')).message, 'server-full');
    assert.ok(srv.sessions.has(id));
    a.close();
    while (srv.sessions.get(id)?.connected) await new Promise((r) => setTimeout(r, 5));
    b.send({ type: 'new' });
    assert.notEqual((await b.next('session')).id, id);
    assert.equal(srv.sessions.size, 1);
    b.close();
  } finally {
    await srv.close();
  }
});

test('서버: ping 에 답하지 않는 연결은 끊고, 답하는 연결은 둔다', async () => {
  const srv = await startServer({ port: 0, pingMs: 50 });
  try {
    const url = `ws://127.0.0.1:${srv.port}/ws`;
    const alive = new WsClient(url), dead = new WsClient(url, { autoPong: false });
    await new Promise((r) => dead.on('close', r));
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(alive.readyState, WsClient.OPEN);
    alive.close();
  } finally {
    await srv.close();
  }
});

test('서버: / 는 3D 게임, /healthz 는 상태 확인', async () => {
  const srv = await startServer({ port: 0 });
  try {
    const get = async (path: string) => (await fetch(`http://127.0.0.1:${srv.port}${path}`)).text();
    assert.equal(await get('/healthz'), 'ok');
    assert.equal(await get('/'), await get('/3d.html'));
  } finally {
    await srv.close();
  }
});

test('도움말: 쿠이카에로 못 버리는 패는 추천하지 않는다', () => {
  const s = startRound({ seed: 1, wall: wallFromScenario({ hands: ['234m123p789s5551z', '147m147p147s2345z', '258m258p258s2346z', '369m369p36s23466z'] }) }).state;
  const view = viewFor(s, 0);
  const legal = legalActions(s, 0).filter((a) => a.type === 'discard' && kindOf(a.tile) !== 31);
  assert.ok(view.hand.concealed.some((t) => kindOf(t) === 31));
  assert.ok(!hintsFor(view, legal).some((h) => h.kind === 31));
});

test('서버: 다른 봇이 응답했다는 중간 상태를 보내지 않는다', async () => {
  const sent: ServerMsg[] = [];
  const session = new GameSession('t', { seed: 'm4', botDelayMs: 0 });
  session.attach((m) => sent.push(m));
  for (let i = 0; i < 400 && !session.ended; i++) {
    const ask = sent.filter((m) => m.type === 'ask').at(-1);
    const n = sent.length;
    if (sent.at(-1)?.type === 'roundEnd') session.handle({ type: 'next' });
    else if (ask?.type === 'ask') session.handle({ type: 'action', action: ask.legal.find((a) => a.type === 'pass') ?? ask.legal.find((a) => a.type === 'discard')! });
    for (let j = 0; j < 20 && sent.length === n; j++) await new Promise((r) => setImmediate(r));
  }
  session.close();
  const views = sent.filter((m) => m.type === 'view').map((m) => m.view.phase);
  assert.ok(views.some((p) => p.kind === 'response'));
  assert.ok(!views.some((p, i) => p.kind === 'response' && views[i + 1]?.kind === 'response' && JSON.stringify(p) === JSON.stringify(views[i + 1])));
});

test('서버: 끝난 판은 접속 중이어도 자리를 내준다', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0, maxSessions: 1 });
  try {
    const a = new Client(srv.port), b = new Client(srv.port);
    await Promise.all([a.opened, b.opened]);
    a.send({ type: 'new', seed: 'test', length: 'east' });
    for (;;) {
      const m = await a.next('ask', 'roundEnd', 'matchEnd');
      if (m.type === 'matchEnd') break;
      a.send(m.type === 'ask' ? { type: 'action', action: choose(m.legal, m.hints) } : { type: 'next' });
    }
    b.send({ type: 'new' });
    assert.equal((await b.next('session', 'error')).type, 'session');
    a.send({ type: 'new' });
    assert.equal((await a.next('error')).message, 'server-full');
    a.close();
    b.close();
  } finally {
    await srv.close();
  }
});

test('서버: 접속 수도 제한하고, 넘친 접속은 안내 후 끊는다', async () => {
  const srv = await startServer({ port: 0, maxConnections: 1 });
  try {
    const a = new Client(srv.port);
    await a.opened;
    const b = new Client(srv.port);
    const closed = new Promise((r) => b.ws.addEventListener('close', r));
    const winner = await Promise.race([b.next('error'), new Promise<null>((r) => setTimeout(() => r(null), 500))]);
    assert.equal(winner?.message, 'server-full');
    await closed;
    a.close();
  } finally {
    await srv.close();
  }
});

test('서버: 밀려난 탭을 닫아도 빈 판의 만료 시간이 늘어나지 않는다', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0, idleTtlMs: 300 });
  try {
    const a = new Client(srv.port), b = new Client(srv.port);
    await Promise.all([a.opened, b.opened]);
    a.send({ type: 'new' });
    const { id } = await a.next('session');
    b.send({ type: 'hello', sessionId: id });
    await b.next('session');
    b.close();
    while (srv.sessions.get(id)!.connected) await new Promise((r) => setTimeout(r, 5));
    await new Promise((r) => setTimeout(r, 200));
    a.close();
    await new Promise((r) => setTimeout(r, 200));
    assert.ok(!srv.sessions.has(id));
  } finally {
    await srv.close();
  }
});

test('서버: 새 대국의 자리는 무작위, 시드를 주면 늘 동가', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0 });
  try {
    const c = new Client(srv.port);
    await c.opened;
    const seats = new Set<number>();
    for (let i = 0; i < 60; i++) {
      c.send({ type: 'new' });
      seats.add((await c.next('session')).seat);
    }
    assert.equal(seats.size, 4); // 60번에 한 자리도 안 나올 확률은 1천만분의 1쯤
    c.close();
  } finally {
    await srv.close();
  }
});

test('메인 화면: 나갔다가 이어 하고, 새 대국을 시작하면 하던 판은 다른 탭에서도 끝난다', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0 });
  try {
    const a = new Client(srv.port);
    await a.opened;
    a.send({ type: 'new', length: 'east' });
    const { id } = await a.next('session');
    const ask = await a.next('ask');
    a.send({ type: 'leave' });
    a.send({ type: 'action', action: ask.legal[0] }); // 나간 뒤에는 둘 수 없다
    assert.match((await a.next('error')).message, /세션 없음/);
    assert.equal(srv.sessions.get(id)!.connected, false);
    a.send({ type: 'hello', sessionId: id });
    assert.equal((await a.next('session')).id, id);
    assert.deepEqual((await a.next('ask')).legal, ask.legal);

    const b = new Client(srv.port);
    await b.opened;
    b.send({ type: 'new', length: 'east', sessionId: id });
    assert.notEqual((await b.next('session')).id, id);
    assert.equal((await a.next('error')).message, 'taken-over');
    assert.equal(srv.sessions.has(id), false);
  } finally {
    await srv.close();
  }
});
