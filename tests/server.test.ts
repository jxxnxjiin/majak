/**
 * 서버 끝-끝 테스트: 진짜 WebSocket 으로 붙어서 동풍전 한 판을 끝까지 둔다.
 * 사람 자리는 간단한 자동 클라이언트가 대신 고른다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../src/server/server.ts';
import { PROTOCOL_VERSION, type ServerMsg } from '../src/server/protocol.ts';
import type { Action, PlayerView } from '../src/core/round.ts';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileSessionStore } from '../src/server/store.ts';
import { kindOf } from '../src/core/tiles.ts';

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
    c.send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: 'nope' });
    assert.equal((await c.next('error')).message, 'no-session');

    c.send({ type: 'new', protocolVersion: PROTOCOL_VERSION, seed: 'server-test', length: 'east' });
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
    c.send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: sess.id });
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
    c.send({ type: 'new', protocolVersion: PROTOCOL_VERSION, seed: 'delay' });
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
    c.send({ type: 'new', protocolVersion: PROTOCOL_VERSION, seed: 'config' });
    const hello = await c.next('session');
    assert.equal(hello.botDelayMs, 0);
    const [session] = srv.sessions.values();
    const setAndRead = async (botDelayMs: unknown) => {
      c.send({ type: 'config', botDelayMs });
      // 메시지 처리 순서는 보장되니까 아무 응답이나 하나 더 받으면 반영돼 있음
      c.send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: session.id });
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

test('서버: 재시작해도 저장된 세션을 같은 자리부터 이어서 친다', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sessions-'));
  try {
    const store = new FileSessionStore(dir);
    let srv = await startServer({ port: 0, botDelayMs: 0, store });
    let c = new Client(srv.port);
    await c.opened;
    c.send({ type: 'new', protocolVersion: PROTOCOL_VERSION, seed: 'restart-test', length: 'east' });
    const sess = await c.next('session');
    // 몇 수 두고 나서 서버를 끔
    for (let i = 0; i < 5; i++) {
      const ask = await c.next('ask');
      c.send({ type: 'action', action: choose(ask.legal, ask.hints) });
    }
    const ask = await c.next('ask');
    let lastView: PlayerView | null = null;
    for (const m of c.inbox) if (m.type === 'view') lastView = m.view;
    c.close();
    await srv.close();

    const saved = (await store.loadAll()).find((r) => r.id === sess.id)!;
    assert.ok(saved, '세션 파일이 저장됨');
    assert.equal(saved.ended, false);
    assert.equal(saved.kifu.rounds.length, 1);

    // 새 서버가 파일에서 복원 → 같은 id 로 다시 붙으면 같은 화면, 같은 질문
    srv = await startServer({ port: 0, botDelayMs: 0, store: new FileSessionStore(dir) });
    assert.ok(srv.sessions.has(sess.id));
    c = new Client(srv.port);
    await c.opened;
    c.send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: sess.id });
    assert.deepEqual((await c.next('session')).names, sess.names);
    const again = await c.next('ask');
    assert.deepEqual(again.legal, ask.legal);
    let view: PlayerView | null = null;
    for (const m of c.inbox) if (m.type === 'view') view = m.view;
    assert.deepEqual(view, lastView);
    c.close();
    await srv.close();
  } finally {
    await rm(dir, { recursive: true });
  }
});

test('서버: 패보 목록 → 리플레이 열기 → 앞뒤 이동 → 대국으로 복귀', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0 });
  try {
    const c = new Client(srv.port);
    await c.opened;
    c.send({ type: 'new', protocolVersion: PROTOCOL_VERSION, seed: 'replay-test', length: 'east' });
    const sess = await c.next('session');
    for (let i = 0; i < 3; i++) {
      const ask = await c.next('ask');
      c.send({ type: 'action', action: choose(ask.legal, ask.hints) });
    }
    const pendingAsk = await c.next('ask');

    c.send({ type: 'kifuList' });
    const list = await c.next('kifuList');
    const item = list.items.find((x) => x.id === sess.id)!;
    assert.ok(item.live && !item.ended && item.rounds === 1);

    c.send({ type: 'replay', id: sess.id });
    const rp = await c.next('replay');
    assert.deepEqual(rp.names, sess.names);
    assert.equal(rp.rounds.length, 1);
    const steps = rp.rounds[0].steps;
    assert.ok(steps > 0);
    const f0 = await c.next('replayFrame');
    assert.deepEqual([f0.round, f0.step, f0.seat], [0, 0, 0]);
    assert.match(f0.caption[0], /국/);

    // 한 수 앞으로: 친(좌석 0)의 첫 타패
    c.send({ type: 'seek', round: 0, step: 1, seat: 2 });
    const f1 = await c.next('replayFrame');
    assert.equal(f1.seat, 2);
    assert.equal(f1.view.seat, 2, '고른 좌석 시점');
    assert.equal(f1.view.discards[0].length, 1);
    assert.equal(JSON.stringify(f1.view).includes('"hands"'), false, '남의 손패는 안 보임');

    // 범위 밖은 끝으로 잘림
    c.send({ type: 'seek', round: 9, step: 999 });
    const fEnd = await c.next('replayFrame');
    assert.deepEqual([fEnd.round, fEnd.step], [0, steps]);

    // 내려받은 패보 JSON 으로도 열림, 망가진 건 에러
    c.send({ type: 'replay', kifu: rp.kifu });
    assert.equal((await c.next('replay')).rounds[0].steps, steps);
    c.send({ type: 'replay', kifu: { ...rp.kifu, version: 99 } });
    assert.match((await c.next('error')).message, /리플레이 실패/);

    // 대국으로 돌아가면 기다리던 질문을 다시 받는다
    c.inbox.length = 0;
    c.send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: sess.id });
    await c.next('session');
    assert.deepEqual((await c.next('ask')).legal, pendingAsk.legal);
    c.close();
  } finally {
    await srv.close();
  }
});

test('서버: welcome → 버전 다르면 거절, 룰 옵션으로 새 대국, 이벤트는 남의 쯔모패를 가림', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0 });
  try {
    const c = new Client(srv.port);
    await c.opened;
    const w = await c.next('welcome');
    assert.equal(w.protocolVersion, PROTOCOL_VERSION);
    assert.equal(w.defaultRules.akaDora, true);

    c.send({ type: 'hello', protocolVersion: 1 });
    assert.match((await c.next('error')).message, /protocol-mismatch/);
    c.send({ type: 'new' });
    assert.match((await c.next('error')).message, /protocol-mismatch/);
    c.send({ type: 'action', action: { type: 'discard', tile: 'x' } });
    assert.match((await c.next('error')).message, /tile/);
    c.send({ type: 'whatever' });
    assert.match((await c.next('error')).message, /모르는 메시지/);
    c.send({ type: 'new', protocolVersion: PROTOCOL_VERSION, rules: { akaDora: 'yes' } });
    assert.match((await c.next('error')).message, /룰 오류/);

    c.send({ type: 'new', protocolVersion: PROTOCOL_VERSION, seed: 'rules-test', length: 'east', rules: { akaDora: false, startScore: 30000, targetScore: 30000 } });
    const sess = await c.next('session');
    const saved = srv.sessions.get(sess.id)!.snapshot();
    assert.equal(saved.kifu.rules.akaDora, false);
    assert.equal(saved.kifu.rules.kuitan, true, '안 보낸 룰은 기본값');
    const v = await c.next('view');
    assert.deepEqual(v.view.scores, [30000, 30000, 30000, 30000]);

    // 몇 수 두면서 이벤트 확인: 이벤트 다음엔 항상 view, 남의 쯔모패는 null
    for (let i = 0; i < 4; i++) {
      const ask = await c.next('ask');
      c.send({ type: 'action', action: choose(ask.legal, ask.hints) });
    }
    await c.next('ask');
    const evs = c.inbox.filter((m) => m.type === 'event').map((m) => (m as Extract<ServerMsg, { type: 'event' }>).event);
    const draws = evs.filter((e) => e.type === 'draw');
    assert.ok(draws.some((e) => e.seat === 0 && e.tile !== null), '내 쯔모패는 보임');
    assert.ok(draws.some((e) => e.seat !== 0));
    assert.ok(draws.every((e) => e.seat === 0 || e.tile === null), '남의 쯔모패는 가림');
    assert.ok(evs.some((e) => e.type === 'discard'));
    c.close();
  } finally {
    await srv.close();
  }
});

test('서버: 봇 강도를 골라 새 대국 → 세션/패보에 기록, 판단 이유 로그는 켰을 때만', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0 });
  try {
    const c = new Client(srv.port);
    await c.opened;
    c.send({ type: 'new', protocolVersion: PROTOCOL_VERSION, bots: ['easy', 'hard'] });
    assert.match((await c.next('error')).message, /bots/);

    c.send({ type: 'new', protocolVersion: PROTOCOL_VERSION, seed: 'levels', length: 'east', bots: ['easy', 'normal', 'hard'] });
    const sess = await c.next('session');
    assert.deepEqual(sess.levels, [null, 'easy', 'normal', 'hard']);
    assert.equal(sess.showBotReasons, false);
    const kifu = srv.sessions.get(sess.id)!.snapshot().kifu;
    assert.deepEqual(kifu.players.map((p) => p.level), [undefined, 'easy', 'normal', 'hard']);

    c.send({ type: 'config', showBotReasons: 'yes' });
    assert.match((await c.next('error')).message, /showBotReasons/);
    c.send({ type: 'config', showBotReasons: true });
    // easy 봇은 실수가 잦아서 몇 국 안에 이유 로그가 나온다
    let reasons = 0;
    for (let i = 0; i < 300 && reasons === 0; i++) {
      const m = await c.next('ask', 'roundEnd', 'matchEnd', 'log');
      if (m.type === 'log' && m.text.startsWith('🤖')) reasons++;
      if (m.type === 'ask') c.send({ type: 'action', action: choose(m.legal, m.hints) });
      if (m.type === 'roundEnd') c.send({ type: 'next' });
      if (m.type === 'matchEnd') break;
    }
    assert.ok(reasons > 0, '봇 판단 이유 로그가 나옴');
    c.close();
  } finally {
    await srv.close();
  }
});
