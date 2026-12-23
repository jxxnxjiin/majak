/**
 * 서버 끝-끝 테스트: 진짜 WebSocket 으로 붙어서 동풍전 한 판을 끝까지 둔다.
 * 사람 자리는 간단한 자동 클라이언트가 대신 고른다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../src/server/server.ts';
import { PROTOCOL_VERSION, type ServerMsg } from '../src/server/protocol.ts';
import type { Action, PlayerView } from '../src/core/round.ts';
import { MemoryStore } from './memoryStore.ts';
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
  const store = new MemoryStore();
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

  const saved = (await store.load(sess.id))!;
  assert.ok(saved, '세션이 저장됨');
  assert.equal(saved.ranking, null);
  assert.equal(saved.kifu.rounds.length, 1);

  // 새 서버가 저장소에서 복원 → 같은 id 로 다시 붙으면 같은 화면, 같은 질문
  srv = await startServer({ port: 0, botDelayMs: 0, store });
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

// ---------- 사람 여러 명 (멀티플레이 LAN) ----------

/** 대국이 끝날 때까지 자기 자리를 자동으로 친다. 받은 view 는 전부 자기 시점이어야 함 */
async function autoPlay(c: Client, seat: number): Promise<Extract<ServerMsg, { type: 'matchEnd' }>> {
  let sawResponse = false;
  for (;;) {
    const m = await c.next('ask', 'roundEnd', 'matchEnd', 'error', 'view');
    // 울기/론 대기 화면은 내가 고를 수 있을 때만 온다 (아니면 남의 숨은 정보)
    if (sawResponse) assert.equal(m.type, 'ask', `자리 ${seat}: 고를 게 없는데 response 화면이 옴`);
    sawResponse = m.type === 'view' && m.view.phase.kind === 'response';
    if (m.type === 'error') assert.fail(`자리 ${seat}: ${m.message}`);
    if (m.type === 'view') assert.equal(m.view.seat, seat);
    if (m.type === 'ask') c.send({ type: 'action', action: choose(m.legal, m.hints) });
    if (m.type === 'roundEnd') c.send({ type: 'next' });
    if (m.type === 'matchEnd') return m;
  }
}

test('서버: 사람 2 + 봇 2 · 대기실 → join → 각자 자기 시점으로 동풍전 끝까지', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0, newSeed: () => 'multi' });
  try {
    const host = new Client(srv.port);
    await host.opened;
    host.send({ type: 'new', protocolVersion: PROTOCOL_VERSION, length: 'east', humans: 2, bots: ['easy', 'hard'], name: '지인' });
    const hs = await host.next('session');
    assert.equal(hs.seat, 0);
    assert.equal(hs.hostSeat, 0);
    assert.deepEqual(hs.humanSeats, [0, 1]);
    assert.deepEqual(hs.levels, [null, null, 'easy', 'hard']);
    assert.equal(hs.names[0], '지인');
    const lobby0 = await host.next('lobby');
    assert.equal(lobby0.started, false);
    assert.deepEqual(lobby0.seats.map((s) => s.joined), [true, false, true, true]);
    // 다 안 찼으면 판을 시작하지 않는다
    await new Promise((r) => setTimeout(r, 50));
    assert.ok(!host.inbox.some((m) => m.type === 'view'), '대기실에선 view 가 안 옴');

    const guest = new Client(srv.port);
    await guest.opened;
    guest.send({ type: 'join', protocolVersion: PROTOCOL_VERSION, sessionId: hs.id, name: '  친구  ' });
    const gs = await guest.next('session');
    assert.equal(gs.seat, 1);
    assert.notEqual(gs.token, hs.token);
    assert.equal(gs.names[1], '친구');

    // 자리가 다 찼으니 세 번째는 못 들어옴
    const third = new Client(srv.port);
    await third.opened;
    third.send({ type: 'join', protocolVersion: PROTOCOL_VERSION, sessionId: hs.id });
    assert.match((await third.next('error')).message, /join-failed: 빈 자리가 없음/);
    third.close();

    // 손님은 설정을 못 바꾸고, 사람이 둘이면 봇 판단 이유도 못 켬
    guest.send({ type: 'config', botDelayMs: 3000 });
    assert.match((await guest.next('error')).message, /방장만/);
    host.send({ type: 'config', showBotReasons: true });
    assert.match((await host.next('error')).message, /봇 판단 이유/);

    const [a, b] = await Promise.all([autoPlay(host, 0), autoPlay(guest, 1)]);
    assert.deepEqual(a.ranking, b.ranking);
    assert.equal(a.ranking.reduce((x, r) => x + r.score, 0), 100000);
    // 남의 손패가 새지 않음
    assert.ok(![...host.inbox, ...guest.inbox].some((m) => JSON.stringify(m).includes('"hands"')));
    // 끝난 뒤에는 패보를 볼 수 있다
    host.send({ type: 'kifuList' });
    assert.ok((await host.next('kifuList')).items.some((x) => x.id === hs.id && x.ended));
    host.send({ type: 'replay', id: hs.id });
    await host.next('replay');
    host.close();
    guest.close();
  } finally {
    await srv.close();
  }
});

test('서버: 사람 2명 · 다음 국은 둘 다 눌러야 넘어가고, 토큰으로 자기 자리에 다시 붙는다', async () => {
  const store = new MemoryStore();
  let srv = await startServer({ port: 0, botDelayMs: 0, newSeed: () => 'multi-next', store });
  const host = new Client(srv.port);
  await host.opened;
  host.send({ type: 'new', protocolVersion: PROTOCOL_VERSION, length: 'east', humans: 2, bots: ['normal', 'normal'] });
  const hs = await host.next('session');
  let guest = new Client(srv.port);
  await guest.opened;
  guest.send({ type: 'join', protocolVersion: PROTOCOL_VERSION, sessionId: hs.id });
  const gs = await guest.next('session');
  assert.equal(gs.names[1], '손님1');

  // 토큰 없이 hello 하면 (사람 2명 세션) 거절, 남의 토큰은 그 사람 자리
  const stranger = new Client(srv.port);
  await stranger.opened;
  stranger.send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: hs.id });
  assert.equal((await stranger.next('error')).message, 'no-session');
  stranger.close();

  // 첫 국이 끝날 때까지 둘 다 침
  const playUntilRoundEnd = async (c: Client) => {
    for (;;) {
      const m = await c.next('ask', 'roundEnd', 'error');
      if (m.type === 'error') assert.fail(m.message);
      if (m.type === 'ask') c.send({ type: 'action', action: choose(m.legal, m.hints) });
      else return m;
    }
  };
  await Promise.all([playUntilRoundEnd(host), playUntilRoundEnd(guest)]);
  host.send({ type: 'next' });
  let lobby;
  do lobby = await host.next('lobby');
  while (lobby.waitingNext.length !== 1);
  assert.deepEqual(lobby.waitingNext, [1]);

  // 손님이 나갔다가 토큰으로 다시 붙으면 자기 자리 + 국 결과 화면
  guest.close();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(srv.sessions.get(hs.id)!.lobby().seats[1].connected, false);
  guest = new Client(srv.port);
  await guest.opened;
  guest.send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: hs.id, token: gs.token });
  assert.equal((await guest.next('session')).seat, 1);
  await guest.next('roundEnd');
  // 서버를 재시작해도 자리 토큰은 남는다
  await srv.close();
  host.close();
  guest.close();
  const saved = (await store.load(hs.id))!;
  assert.deepEqual(saved.humans.map((h) => [h.seat, h.token, h.joined]), [[0, hs.token, true], [1, gs.token, true]]);

  srv = await startServer({ port: 0, botDelayMs: 0, store });
  guest = new Client(srv.port);
  await guest.opened;
  guest.send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: hs.id, token: gs.token });
  assert.equal((await guest.next('session')).seat, 1);
  await guest.next('roundEnd');
  const host2 = new Client(srv.port);
  await host2.opened;
  host2.send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: hs.id, token: hs.token });
  assert.equal((await host2.next('session')).seat, 0);
  await host2.next('roundEnd');
  // 둘 다 다음을 누르면 2국 시작
  guest.send({ type: 'next' });
  host2.send({ type: 'next' });
  const v = await guest.next('view');
  assert.equal(v.view.seat, 1);
  guest.close();
  host2.close();
  await srv.close();
});

test('서버: 시드는 세션 id 와 다르고, 사람이 둘 이상이면 시드를 정할 수 없다', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0 });
  try {
    const c = new Client(srv.port);
    await c.opened;
    c.send({ type: 'new', protocolVersion: PROTOCOL_VERSION });
    const sess = await c.next('session');
    const { seed } = srv.sessions.get(sess.id)!.snapshot().kifu;
    assert.ok(seed);
    assert.notEqual(seed, sess.id);
    c.send({ type: 'new', protocolVersion: PROTOCOL_VERSION, humans: 2, seed: 'mine' });
    assert.match((await c.next('error')).message, /seed/);
    c.close();
  } finally {
    await srv.close();
  }
});

test('서버: 사람 2명 · 진행 중 패보는 숨기고, 남이 울지 고민 중인 건 알리지 않는다', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0, store: new MemoryStore(), newSeed: () => 'multi-secret' });
  try {
    const clients = [new Client(srv.port), new Client(srv.port)];
    await Promise.all(clients.map((c) => c.opened));
    clients[0].send({ type: 'new', protocolVersion: PROTOCOL_VERSION, length: 'east', humans: 2, bots: ['normal', 'normal'] });
    const { id } = await clients[0].next('session');
    clients[1].send({ type: 'join', protocolVersion: PROTOCOL_VERSION, sessionId: id });

    // 한 사람만 울기/론을 고민하는 순간까지 친다
    const views: Array<PlayerView | null> = [null, null];
    let thinker = -1;
    for (let i = 0; i < 500 && thinker < 0; i++) {
      await new Promise((r) => setTimeout(r, 5));
      const asks = clients.map((c, seat) => {
        let ask: Extract<ServerMsg, { type: 'ask' }> | null = null;
        for (const m of c.inbox.splice(0)) {
          if (m.type === 'view') views[seat] = m.view;
          if (m.type === 'ask') ask = m;
          if (m.type === 'roundEnd') c.send({ type: 'next' });
        }
        return ask;
      });
      const calling = [0, 1].filter((s) => asks[s] && views[s]!.phase.kind === 'response');
      if (calling.length === 1) thinker = calling[0];
      else asks.forEach((ask, s) => ask && clients[s].send({ type: 'action', action: choose(ask.legal, ask.hints) }));
    }
    assert.ok(thinker >= 0, '울기 고민 장면이 나옴');
    const mine = views[thinker]!.phase;
    assert.ok(mine.kind === 'response');
    const other = views[1 - thinker]!;
    assert.deepEqual(other.phase, { kind: 'turn', seat: mine.from, afterCall: false });
    assert.equal(other.discards[mine.from].at(-1)?.tile, mine.tile, '버린 패는 바로 보임');

    // 앉은 사람도, 상관없는 접속도 진행 중 패보를 못 본다
    const stranger = new Client(srv.port);
    await stranger.opened;
    for (const c of [clients[0], stranger]) {
      c.send({ type: 'kifuList' });
      assert.deepEqual((await c.next('kifuList')).items, []);
      c.send({ type: 'replay', id });
      assert.match((await c.next('error')).message, /끝난 뒤/);
    }
    for (const c of [...clients, stranger]) c.close();
  } finally {
    await srv.close();
  }
});

test('서버: 메모리에서 내린 대국도 hello 하면 저장소에서 되살린다 (토큰이 맞을 때만, 판은 하나)', async () => {
  const store = new MemoryStore();
  let srv = await startServer({ port: 0, botDelayMs: 0, store });
  const c = new Client(srv.port);
  await c.opened;
  c.send({ type: 'new', protocolVersion: PROTOCOL_VERSION, length: 'east' });
  const { id, token } = await c.next('session');
  const ask = await c.next('ask');
  c.close();
  await srv.close();

  // 켤 때는 복원 목록이 비어 있던 것으로 해서 메모리에 없는 상태를 만든다
  const lazy = Object.assign(Object.create(store), { unfinished: async () => [] }) as MemoryStore;
  srv = await startServer({ port: 0, botDelayMs: 0, store: lazy });
  try {
    assert.equal(srv.sessions.size, 0);
    const [bad, a, b] = [new Client(srv.port), new Client(srv.port), new Client(srv.port)];
    await Promise.all([bad.opened, a.opened, b.opened]);
    const hello = { type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: id };
    bad.send({ ...hello, token: 'wrong' });
    assert.equal((await bad.next('error')).message, 'no-session');
    assert.equal(srv.sessions.size, 0);
    a.send({ ...hello, token });
    b.send({ ...hello, token });
    await Promise.all([a.next('session'), b.next('session')]);
    assert.deepEqual((await a.next('ask')).legal, ask.legal);
    assert.equal(srv.sessions.size, 1);
    for (const x of [bad, a, b]) x.close();
  } finally {
    await srv.close();
  }
});

test('서버: 같은 사람이 두 자리에 앉으면 전적은 먼저 앉은 자리에만, DB 없으면 회원 기능은 꺼진다', async () => {
  const srv = await startServer({ port: 0, botDelayMs: 0 });
  try {
    const [a, b] = [new Client(srv.port), new Client(srv.port)];
    await Promise.all([a.opened, b.opened]);
    a.send({ type: 'new', protocolVersion: PROTOCOL_VERSION, humans: 2 });
    const { id, playerId } = await a.next('session');
    assert.ok(playerId);
    b.send({ type: 'join', protocolVersion: PROTOCOL_VERSION, sessionId: id, playerId });
    assert.equal((await b.next('session')).playerId, null);
    b.send({ type: 'login', loginId: 'tester', password: 'password1' });
    assert.match((await b.next('account')).error!, /꺼져/);
    b.send({ type: 'stats', playerId });
    assert.equal((await b.next('stats')).stats, null);
    b.send({ type: 'login', loginId: 7, password: 'x' });
    assert.match((await b.next('error')).message, /문자열/);
    a.close();
    b.close();
  } finally {
    await srv.close();
  }
});
