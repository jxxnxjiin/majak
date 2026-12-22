/**
 * 서버 끝-끝 테스트: 진짜 WebSocket 으로 붙어서 동풍전 한 판을 끝까지 둔다.
 * 사람 자리는 간단한 자동 클라이언트가 대신 고른다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../src/server/server.ts';
import type { ServerMsg } from '../src/server/protocol.ts';
import type { Action } from '../src/core/round.ts';
import { kindOf } from '../src/core/tiles.ts';
import { nextRoundConfig, startMatch } from '../src/core/match.ts';
import { startRound } from '../src/core/round.ts';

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
    const { id } = await c.next('session');
    const { view, tells } = await c.next('view');
    const guess = startRound(nextRoundConfig(startMatch({ seed: id }))).state;
    assert.notDeepEqual(guess.hands[0].concealed, view.hand.concealed);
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
