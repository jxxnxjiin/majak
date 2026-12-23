/**
 * Postgres 저장소. DATABASE_URL 이 있을 때만 돈다 (.env 를 만들고 npm run db).
 * 진짜 기록을 건드리지 않게 테스트마다 임시 스키마를 만들고 지운다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { GameSession, seatResult } from '../src/server/session.ts';
import { PgSessionStore, type SavedSession } from '../src/server/store.ts';
import type { ServerMsg } from '../src/server/protocol.ts';
import { playRound } from '../src/game/playRound.ts';
import { SimpleBot } from '../src/players/simpleBot.ts';
import type { PlayerView } from '../src/core/round.ts';
import type { Seat } from '../src/core/hand.ts';

const DB = process.env.DATABASE_URL;
const skip = DB ? false : 'DATABASE_URL 없음';
const bot = new SimpleBot();

async function withStore(fn: (store: PgSessionStore, db: pg.Client, url: string) => Promise<void>): Promise<void> {
  const schema = `test_${randomUUID().replaceAll('-', '')}`;
  const db = new pg.Client({ connectionString: DB });
  await db.connect();
  await db.query(`CREATE SCHEMA ${schema}`);
  await db.query(`SET search_path TO ${schema}`);
  const url = new URL(DB!);
  url.searchParams.set('options', `-c search_path=${schema}`);
  url.searchParams.set('application_name', schema);
  const store = await PgSessionStore.open(url.href);
  try {
    await fn(store, db, url.href);
  } finally {
    await store.close();
    await db.query(`DROP SCHEMA ${schema} CASCADE`);
    await db.end();
  }
}

/** 사람 자리를 봇이 대신 친다. stopAt 이 참이 되면 그 자리에서 멈춘다 */
function autoplay(s: GameSession, stopAt: (m: ServerMsg) => boolean): Promise<ServerMsg> {
  return new Promise((resolve) => {
    let stopped = false;
    for (const seat of s.humanSeats) {
      let view: PlayerView;
      s.attach(seat, (m) => {
        if (stopped) return;
        if (m.type === 'view') view = m.view;
        if (stopAt(m)) {
          stopped = true;
          resolve(m);
        } else if (m.type === 'ask') queueMicrotask(() => s.handle(seat, { type: 'action', action: bot.decide(view, m.legal) }));
        else if (m.type === 'roundEnd') queueMicrotask(() => s.handle(seat, { type: 'next' }));
      });
    }
  });
}

/** 자리가 다 찬 사람 2명 대국 */
function twoHumans(store: PgSessionStore, seed: string): GameSession {
  const s = new GameSession(randomUUID(), { seed, length: 'east', botDelayMs: 0, humanSeats: [0, 2], humanName: '지인', bots: ['easy', 'hard'], onSave: (r) => store.save(r) });
  s.claimSeat('친구');
  return s;
}

const plain = (r: SavedSession) => JSON.parse(JSON.stringify({ ...r, results: [] }));

test('저장소: 끝까지 친 대국을 그대로 불러오고, 사람마다 국별 성적이 남는다', { skip }, () =>
  withStore(async (store, db) => {
    const s = twoHumans(store, 'store-full');
    await autoplay(s, (m) => m.type === 'matchEnd');
    await store.flush();
    const saved = s.snapshot();
    assert.deepEqual(await store.load(s.id), plain(saved));
    assert.equal(saved.ranking!.length, 4);

    const { rows } = await db.query('SELECT * FROM round_results ORDER BY round_index, seat');
    assert.deepEqual(rows.map((r) => [r.round_index, r.seat]), saved.kifu.rounds.flatMap((_, i) => [[i, 0], [i, 2]]));
    assert.deepEqual(rows.map((r) => r.won), saved.results.map((r) => r.won));

    const [item] = await store.list();
    assert.deepEqual([item.id, item.ended, item.humans, item.rounds, item.names[0], item.names[2]], [s.id, true, 2, saved.kifu.rounds.length, '지인', '친구']);
    assert.deepEqual(await store.unfinished(new Date(0)), []);
    // 끝난 대국은 지우지 않는다
    await store.discard(s.id);
    assert.ok(await store.load(s.id));
  }));

test('저장소: 중간에 꺼져도 되살린 판이 원래와 같은 결과로 끝난다', { skip }, () =>
  withStore(async (store, _db, url) => {
    const s = twoHumans(store, 'store-resume');
    let rounds = 0, asks = 0;
    let saved: Promise<SavedSession> | undefined;
    const end = await autoplay(s, (m) => {
      if (m.type === 'roundEnd') rounds++;
      // 둘째 국 중간에 서버가 꺼졌다고 치고 그때 저장된 것을 떠 둔다
      if (m.type === 'ask' && rounds >= 2 && ++asks === 5) {
        const half = { ...s.snapshot(), id: randomUUID() };
        store.save(half);
        saved = store.flush().then(async () => {
          const other = await PgSessionStore.open(url); // 새로 켠 서버
          const rec = (await other.unfinished(new Date(0))).find((r) => r.id === half.id)!;
          await other.close();
          return rec;
        });
      }
      return m.type === 'matchEnd';
    });
    const rec = (await saved)!;
    assert.ok(rec.kifu.rounds.length >= 2);
    const again = new GameSession(rec.id, { seed: '', humans: rec.humans, botDelayMs: 0, kifu: rec.kifu, onSave: (r) => store.save(r) });
    assert.deepEqual(await autoplay(again, (m) => m.type === 'matchEnd'), end);
    await store.flush();
    assert.deepEqual((await store.load(rec.id))!.kifu.rounds, s.snapshot().kifu.rounds);
  }));

test('저장소: 심리전 설정, 벌점, 훔쳐본 패도 그대로 남는다', { skip }, () =>
  withStore(async (store) => {
    const s = new GameSession(randomUUID(), { seed: 'store-mind', length: 'east', botDelayMs: 0 });
    await autoplay(s, (m) => m.type === 'ask');
    const rec = s.snapshot();
    rec.kifu.mind = { skill: 'peek' };
    rec.kifu.rounds = [{ ...rec.kifu.rounds[0], penalties: [{ reason: 'accuse-wrong', from: 0, to: 2, points: 1000 }], peek: { left: 2, seen: [{ seat: 1, tile: 5 }] } }];
    store.save(rec);
    await store.flush();
    assert.deepEqual((await store.load(rec.id))!.kifu, plain(rec).kifu);
    s.close();
  }));

test('저장소: 그만둔 판은 지우고, 밀린 저장이 되살리지 않는다', { skip }, () =>
  withStore(async (store) => {
    const s = twoHumans(store, 'store-discard');
    await autoplay(s, (m) => m.type === 'ask');
    store.save(s.snapshot());
    const gone = store.discard(s.id);
    store.save(s.snapshot());
    await gone;
    await store.flush();
    assert.equal(await store.load(s.id), null);
    assert.equal(await store.load('../../etc/passwd'), null);
    s.close();
  }));

test('저장소: DB 접속이 끊겨도 다시 붙어서 밀린 것을 쓴다', { skip }, () =>
  withStore(async (store, db) => {
    const s = twoHumans(store, 'store-retry');
    await autoplay(s, (m) => m.type === 'ask');
    await store.flush();
    const rec = s.snapshot();
    // 표를 잠가 쓰기를 멈춰 놓고, 그 접속을 끊는다
    await db.query('BEGIN');
    await db.query('LOCK TABLE matches IN ACCESS EXCLUSIVE MODE');
    store.save({ ...rec, botDelayMs: 1234 });
    await new Promise((r) => setTimeout(r, 100));
    const { rowCount } = await db.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = current_schema() AND state = 'active'");
    assert.ok(rowCount! >= 1, '쓰던 접속이 있었음');
    await db.query('COMMIT');
    let got = 0;
    for (let i = 0; i < 50 && got !== 1234; i++) {
      await new Promise((r) => setTimeout(r, 100));
      got = (await store.load(s.id))!.botDelayMs;
    }
    assert.equal(got, 1234);
    s.close();
  }));

test('국별 성적: 화료자, 방총자, 화료 점수가 정산과 맞는다', async () => {
  let wins = 0;
  for (let i = 0; i < 40; i++) {
    const { final } = await playRound({ seed: `result:${i}` }, [0, 1, 2, 3].map((x) => new SimpleBot(`s${x}`)));
    assert.ok(final.phase.kind === 'ended');
    const { result, settlement } = final.phase;
    const rs = ([0, 1, 2, 3] as Seat[]).map((seat) => seatResult(i, seat, final));
    if (result.type !== 'win') {
      assert.ok(rs.every((r) => !r.won && !r.dealtIn && r.winPoints === null));
      continue;
    }
    if (result.wins.length > 1) continue;
    wins++;
    const [w] = result.wins;
    assert.deepEqual(rs.filter((r) => r.won).map((r) => r.seat), [w.winner]);
    assert.deepEqual(rs.filter((r) => r.dealtIn).map((r) => r.seat), w.from === null ? [] : [w.from]);
    // 첫 국(0본장, 공탁 0): 화료자 수입 = 화료 점수 + 이번 국의 리치봉 - 자기 리치봉
    const sticks = final.seats.filter((x) => x.riichi?.established).length;
    const mine = final.seats[w.winner].riichi?.established ? 1000 : 0;
    assert.equal(rs[w.winner].winPoints, settlement.deltas[w.winner] - sticks * 1000 + mine);
  }
  assert.ok(wins > 10);
});
