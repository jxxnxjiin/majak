/**
 * 저장과 이어 하기. DB 테스트는 .env 의 DATABASE_URL 이 있을 때만 돈다 (npm run db).
 * 진짜 전적을 건드리지 않게 테스트마다 임시 스키마를 만들고 지운다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import pg from 'pg';
import { GameSession, replayMatch } from '../src/server/session.ts';
import { openStore, type RoundSave, type SavedOptions } from '../src/server/store.ts';
import { startServer } from '../src/server/server.ts';
import { buildReplay } from '../src/server/replay.ts';
import type { ServerMsg } from '../src/server/protocol.ts';
import { SimpleBot } from '../src/players/simpleBot.ts';

const bot = new SimpleBot();
type View = Extract<ServerMsg, { type: 'view' }>;
type RoundEnd = Extract<ServerMsg, { type: 'roundEnd' }>;

/** 사람 자리를 봇이 대신 친다. stopAt 이 참이 되면 멈춘다 */
function autoplay(s: GameSession, stopAt: (m: ServerMsg) => boolean): Promise<ServerMsg[]> {
  return new Promise((resolve) => {
    const got: ServerMsg[] = [];
    let view: View | undefined, stopped = false;
    s.attach((m) => {
      if (stopped) return;
      got.push(m);
      if (m.type === 'view') view = m;
      if (stopAt(m)) { stopped = true; resolve(got); return; }
      if (m.type === 'ask') queueMicrotask(() => s.handle({ type: 'action', action: bot.decide(view!.view, m.legal) }));
      if (m.type === 'roundEnd') queueMicrotask(() => s.handle({ type: 'next' }));
    });
  });
}

test('이어 하기: 저장한 기록으로 되살린 판은 같은 결과로 끝난다', async () => {
  const saves = new Map<number, RoundSave>();
  let options: SavedOptions | undefined;
  const opts = { seed: 'resume', length: 'east' as const, botDelayMs: 0 };
  const a = new GameSession('a', { ...opts, onSave: (o, r) => { options = o; saves.set(r.index, structuredClone(r)); } });
  let rounds = 0, asks = 0;
  let atBreak: { rounds: RoundSave[]; view: View; ask: ServerMsg } | undefined, view: View | undefined;
  // 둘째 국 다섯 번째 선택에서 서버가 꺼졌다고 치고 그때의 저장본을 떠 둔 채, 원래 판은 끝까지 친다
  const full = await autoplay(a, (m) => {
    if (m.type === 'view') view = m;
    if (m.type === 'roundEnd') rounds++;
    if (m.type === 'ask' && rounds === 1 && ++asks === 5) atBreak = { rounds: structuredClone([...saves.values()]), view: view!, ask: m };
    return m.type === 'matchEnd';
  });
  assert.ok(atBreak && options);
  assert.equal(atBreak.rounds.length, 2);

  const b = new GameSession('b', { ...options, botDelayMs: 0, resume: atBreak.rounds });
  const resumed = await autoplay(b, (m) => m.type === 'matchEnd');
  assert.deepEqual(resumed.find((m) => m.type === 'view'), atBreak.view);
  assert.deepEqual(resumed.find((m) => m.type === 'ask'), atBreak.ask);
  const ends = (ms: ServerMsg[]) => ms.filter((m): m is RoundEnd => m.type === 'roundEnd').map((m) => m.info);
  assert.deepEqual(ends(resumed), ends(full).slice(1));
  assert.deepEqual(resumed.at(-1), full.at(-1));

  // 패보 전체를 재생해도 같은 최종 점수
  const replayed = replayMatch(options, [...saves.values()]);
  assert.equal(replayed.ended, true);
  assert.deepEqual([...replayed.scores], ends(full).at(-1)!.scoresAfter);

  // 다시 보기: 국마다 결과가 실제와 같고, 첫 장면은 배패, 마지막 장면은 끝난 판이다
  const saved = { options, rounds: [...saves.values()] };
  for (const [i, info] of ends(full).entries()) {
    const r = buildReplay('a', saved, i)!;
    assert.deepEqual(r.info, info);
    assert.equal(r.frames[0].view.tilesLeft, 69);
    assert.equal(r.frames.at(-1)!.view.phase.kind, 'ended');
  }
  assert.equal(buildReplay('a', saved, saved.rounds.length), null);
  // 이어 한 판의 점수표에도 앞 국이 들어 있다
  const rows = resumed.filter((m) => m.type === 'history').at(-1);
  assert.deepEqual(rows?.rounds.map((r) => r.scoresAfter), ends(full).map((e) => e.scoresAfter));
  const last = [...saves.values()].at(-1)!;
  assert.equal(last.final?.score, replayed.scores[0]);
});

test('이어 하기: 훔쳐보다 들킨 벌점도 되살아난다', () => {
  const o = { seed: 'penalty', length: 'east' as const, skill: 'peek' as const, humanSeat: 0 as const };
  const saves: RoundSave[] = [];
  const s = new GameSession('p', { ...o, botDelayMs: 0, onSave: (_, r) => saves.push(r) });
  return autoplay(s, (m) => m.type === 'roundEnd').then(() => {
    s.close();
    const { log, peek } = saves.at(-1)!;
    const plain = replayMatch(o, [{ log, peek }]);
    const caught = replayMatch(o, [{ log, peek: { ...peek, caughtBy: 2 } }]);
    assert.deepEqual(caught.scores.map((x, i) => x - plain.scores[i]), [-1000, 0, 1000, 0]);
  });
});

test('이어 하기: 재생할 수 없는 기록이면 세션을 만들지 않는다', () => {
  const bad = { log: [{ seat: 3 as const, action: { type: 'tsumo' as const } }], peek: { peeksLeft: 3, caughtBy: null, seen: [] } };
  assert.throws(() => new GameSession('x', { seed: 'bad', resume: [bad] }));
});

// ---------- 진짜 Postgres ----------

const url = process.env.DATABASE_URL;
const dbTest = (name: string, fn: (url: string, admin: pg.Client) => Promise<void>) =>
  test(name, { skip: url ? false : 'DATABASE_URL 없음 (npm run db)' }, async () => {
    const schema = `test_${randomUUID().replaceAll('-', '')}`;
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`CREATE SCHEMA ${schema}`);
    await admin.query(`SET search_path = ${schema}`);
    const scoped = new URL(url!);
    scoped.searchParams.set('options', `-c search_path=${schema}`);
    try {
      await fn(scoped.href, admin);
    } finally {
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.end();
    }
  });

/** 붙어서 메시지를 보내고, 원하는 종류의 답이 올 때까지 받는다 */
async function dial(port: number) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const inbox: ServerMsg[] = [];
  let wake = () => {};
  ws.on('message', (d) => { inbox.push(JSON.parse(String(d))); wake(); });
  await new Promise((r) => ws.once('open', r));
  return {
    ws,
    send: (m: unknown) => ws.send(JSON.stringify(m)),
    async next<T extends ServerMsg['type']>(type: T): Promise<Extract<ServerMsg, { type: T }>> {
      for (;;) {
        const i = inbox.findIndex((m) => m.type === type);
        if (i >= 0) return inbox.splice(i, 1)[0] as Extract<ServerMsg, { type: T }>;
        await new Promise<void>((r) => { wake = r; });
      }
    },
  };
}

dbTest('DB: 서버를 껐다 켜도 하던 판이 이어지고, 새 판을 시작하면 그만둔 판은 지워진다', async (dbUrl, admin) => {
  let store = await openStore(dbUrl);
  let srv = await startServer({ port: 0, botDelayMs: 0, store });
  let c = await dial(srv.port);
  c.send({ type: 'new', length: 'east' });
  const { id, playerId } = await c.next('session');
  const first = await c.next('ask');
  c.send({ type: 'action', action: first.legal.find((a) => a.type === 'discard') ?? first.legal[0] });
  const before = await c.next('ask');
  await srv.close();
  await store.close();

  store = await openStore(dbUrl);
  srv = await startServer({ port: 0, botDelayMs: 0, store });
  try {
    c = await dial(srv.port);
    c.send({ type: 'hello', sessionId: randomUUID() });
    assert.equal((await c.next('error')).message, 'no-session');
    // 두 탭이 동시에 되살려도 판은 하나
    const d = await dial(srv.port);
    c.send({ type: 'hello', sessionId: id });
    d.send({ type: 'hello', sessionId: id });
    assert.equal((await c.next('session')).playerId, playerId);
    assert.deepEqual((await c.next('ask')).legal, before.legal);
    await d.next('session');
    assert.equal(srv.sessions.size, 1);

    const holder = srv.sessions.get(id)!;
    assert.ok(holder.connected);
    d.send({ type: 'new', length: 'east' });
    c.send({ type: 'new', length: 'east' });
    await d.next('session');
    for (let i = 0; i < 100; i++) {
      if ((await admin.query('SELECT 1 FROM matches WHERE id = $1', [id])).rowCount === 0) return;
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.fail('그만둔 판이 남아 있음');
  } finally {
    await srv.close();
    await store.close();
  }
});

dbTest('DB: 끝까지 친 대국만 전적에 들어간다', async (dbUrl) => {
  const store = await openStore(dbUrl);
  try {
    const me = randomUUID(), id = randomUUID();
    const s = new GameSession(id, { seed: 'stats', length: 'east', level: 'easy', botDelayMs: 0, playerId: me, onSave: (o, r) => store.save(id, o, r) });
    const msgs = await autoplay(s, (m) => m.type === 'matchEnd');
    const other = randomUUID();
    const quit = new GameSession(other, { seed: 'quit', botDelayMs: 0, playerId: me, onSave: (o, r) => store.save(other, o, r) });
    await autoplay(quit, (m) => m.type === 'roundEnd');
    quit.close();
    assert.equal(await store.load(id), null); // 끝난 판은 이어 할 것이 없다
    assert.equal((await store.load(other))!.rounds.length, 1);
    await store.discard(id); // 끝난 판은 지워지지 않는다

    const ends = msgs.filter((m): m is RoundEnd => m.type === 'roundEnd').map((m) => m.info);
    const rank = msgs.at(-1)!.type === 'matchEnd' ? (msgs.at(-1) as Extract<ServerMsg, { type: 'matchEnd' }>).ranking.findIndex((r) => r.seat === 0) + 1 : 0;
    const st = await store.stats(me);
    assert.equal(st.matches, 1);
    assert.equal(st.avgRank, rank);
    assert.deepEqual(st.ranks, [1, 2, 3, 4].map((r) => Number(r === rank)));
    assert.equal(st.rounds, ends.length);
    assert.equal(st.winRate, ends.filter((e) => e.wins.some((w) => w.winner === 0)).length / ends.length);
    assert.equal(st.dealInRate, ends.filter((e) => e.wins.some((w) => w.from === 0)).length / ends.length);
    assert.equal(st.recent[0].level, 'easy');
    assert.equal((await store.load(other))!.options.level, 'normal');
    assert.equal(st.recent[0].score, ends.at(-1)!.scoresAfter[0]);
    assert.equal((await store.stats(randomUUID())).matches, 0);

    // 다시 보기는 내가 끝까지 친 판만
    assert.equal(st.recent[0].id, id);
    assert.equal((await store.loadEnded(id, me))?.rounds.length, ends.length);
    assert.equal(await store.loadEnded(id, randomUUID()), null);
    assert.equal(await store.loadEnded(other, me), null);
    const srv = await startServer({ port: 0, store });
    const c = await dial(srv.port);
    const ask = async (playerId: string, round: number) => { c.send({ type: 'replay', playerId, matchId: id, round }); return (await c.next('replay')).replay; };
    assert.deepEqual((await ask(me, 1))?.info, ends[1]);
    assert.equal(await ask(me, 99), null);
    assert.equal(await ask(randomUUID(), 0), null);
    await srv.close();
  } finally {
    await store.close();
  }
});

dbTest('회원: 가입하면 전적을 가져가고, 다른 기기에서 로그인하면 하던 판까지 이어진다', async (dbUrl, admin) => {
  const store = await openStore(dbUrl);
  const srv = await startServer({ port: 0, botDelayMs: 0, store });
  try {
    const c = await dial(srv.port);
    const ask = async (m: object) => { c.send(m); return c.next('account'); };
    c.send({ type: 'new', length: 'east' });
    const { id, playerId } = await c.next('session');
    await c.next('ask');
    assert.equal((await ask({ type: 'me', playerId })).account, null); // 아직 손님

    assert.match((await ask({ type: 'register', loginId: 'a', password: 'password1' })).error!, /4~16자/);
    assert.match((await ask({ type: 'register', loginId: 'tester', password: 'short' })).error!, /8자/);
    assert.ok((await ask({ type: 'register', loginId: 7, password: null })).error);
    const joined = await ask({ type: 'register', loginId: 'Tester', password: 'password1', name: ' 고양이 ', playerId });
    assert.deepEqual(joined.account, { playerId, loginId: 'tester', name: '고양이', sessionId: id });
    assert.match((await ask({ type: 'register', loginId: 'tester', password: 'password1' })).error!, /이미 있는/);
    assert.match((await ask({ type: 'register', loginId: 'other', password: 'password1', playerId })).error!, /이미 가입/);
    assert.doesNotMatch(JSON.stringify((await admin.query('SELECT * FROM members')).rows), /password1/);

    const d = await dial(srv.port);
    d.send({ type: 'login', loginId: 'tester', password: 'password1' });
    assert.equal((await d.next('account')).account?.sessionId, id);
    assert.equal((await ask({ type: 'rename', playerId, name: '부엉이' })).account?.name, '부엉이');

    // 계속 틀리면 맞는 비밀번호도 잠시 막는다
    for (let i = 0; i < 5; i++) assert.match((await ask({ type: 'login', loginId: 'tester', password: 'wrong' })).error!, /맞지 않/);
    assert.match((await ask({ type: 'login', loginId: 'tester', password: 'password1' })).error!, /1분 뒤/);

    assert.equal((await store.members())[0].loginId, 'tester');
    assert.equal(await store.deleteMember('tester'), true);
    assert.equal(await store.deleteMember('tester'), false);
    assert.equal((await admin.query('SELECT 1 FROM matches')).rowCount, 0);
  } finally {
    await srv.close();
    await store.close();
  }
});
