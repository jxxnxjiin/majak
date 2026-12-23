/**
 * 대국 저장소 (Postgres). 형식 설명은 docs/DB.md.
 *
 * 판의 상태가 아니라 패보(시드 + 룰 + 행동)를 저장한다. 서버를 다시 켜면 재생해서 이어 친다.
 *
 * 행동마다 save 가 불리므로 쓰기는 대국별로 한 번에 하나만 하고, 그 사이 들어온 저장은 마지막 것만 쓴다.
 * DB 가 잠깐 끊겨도 대국은 메모리에서 계속되고, 다시 붙으면 밀린 것부터 쓴다.
 */
import pg from 'pg';
import { parseKifu, type Kifu } from '../game/kifu.ts';
import type { MatchLength } from '../core/match.ts';
import type { Seat } from '../core/hand.ts';
import type { Account, PlayerStats } from './protocol.ts';

/** 사람 자리 하나: 다시 접속할 때 쓰는 토큰과 누가 앉았는지 */
export interface SavedHuman {
  seat: Seat;
  token: string;
  joined: boolean;
  /** 전적의 주인. 전적을 남기지 않는 자리면 null. 아는 것만으로 권한이 되는 값이라 본인에게만 보낸다 */
  playerId: string | null;
}

/** 끝난 국에서 사람 한 명의 성적 (전적용) */
export interface SeatResult {
  round: number;
  seat: Seat;
  won: boolean;
  dealtIn: boolean;
  riichi: boolean;
  called: boolean;
  /** 화료 점수 (본장/공탁 제외). 못 났으면 null */
  winPoints: number | null;
}

export interface SavedSession {
  id: string;
  /** 사람 자리들. 첫 번째가 방장 */
  humans: SavedHuman[];
  botDelayMs: number;
  /** 대국이 끝났으면 최종 순위 (1등부터). 아니면 null */
  ranking: Array<{ seat: Seat; score: number }> | null;
  /** 마지막 저장 시각 (ISO) */
  updatedAt: string;
  kifu: Kifu;
  /** 세션이 메모리에 있는 동안 끝난 국들의 성적 (불러온 것은 비어 있음. 이미 DB 에 있다) */
  results: SeatResult[];
}

/** 패보 목록용 요약 */
export interface SavedSummary {
  id: string;
  updatedAt: string;
  ended: boolean;
  seed: string;
  length: MatchLength;
  names: string[];
  humans: number;
  rounds: number;
}

export interface SessionStore {
  save(rec: SavedSession): void;
  /** 대국 하나. 없거나 못 읽는 형식이면 null */
  load(id: string): Promise<SavedSession | null>;
  /** since 뒤에 손댄, 안 끝난 대국들. 읽을 수 없는 것은 건너뛰고 경고만 */
  unfinished(since: Date): Promise<SavedSession[]>;
  /** 최근 대국 요약 */
  list(): Promise<SavedSummary[]>;
  /** 그만둔 대국을 지운다. 끝난 대국은 남긴다 */
  discard(id: string): Promise<void>;
  /** 밀린 쓰기가 끝날 때까지 기다림 */
  flush(): Promise<void>;
}

/** 전적과 회원 */
export interface MemberStore {
  /** 끝까지 친 대국만 센 전적 */
  stats(playerId: string): Promise<PlayerStats>;
  /** 새 회원. 'id-taken' 아이디가 이미 있음, 'already' 이 전적은 이미 다른 회원 것 */
  addMember(m: { playerId: string; loginId: string; name: string; passwordHash: string }): Promise<'ok' | 'id-taken' | 'already'>;
  passwordOf(loginId: string): Promise<{ playerId: string; passwordHash: string } | null>;
  account(playerId: string): Promise<Account | null>;
  rename(playerId: string, name: string): Promise<void>;
}

/** 이보다 오래 손대지 않은 진행 중 대국은 이어 하지 않는다 */
export const RESUME_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export const summaryOf = (r: SavedSession): SavedSummary => ({
  id: r.id,
  updatedAt: r.updatedAt,
  ended: r.ranking !== null,
  seed: String(r.kifu.seed),
  length: r.kifu.length,
  names: r.kifu.players.map((p) => p.name),
  humans: r.humans.length,
  rounds: r.kifu.rounds.length,
});

// 표를 더하기만 하는 동안은 IF NOT EXISTS 로 충분하다. 열을 바꾸게 되면 마이그레이션이 필요하다
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS members (
    player_id     uuid PRIMARY KEY,
    login_id      text NOT NULL CONSTRAINT members_login_id UNIQUE,
    password_hash text NOT NULL,
    name          text NOT NULL,
    joined_at     timestamptz NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS matches (
    id           uuid PRIMARY KEY,
    kifu_version smallint NOT NULL,
    seed         text NOT NULL,
    length       text NOT NULL CHECK (length IN ('east', 'south')),
    rules        jsonb NOT NULL,
    mind         jsonb,
    host_seat    smallint NOT NULL CHECK (host_seat BETWEEN 0 AND 3),
    bot_delay_ms integer NOT NULL,
    started_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    ended_at     timestamptz
  );
  CREATE INDEX IF NOT EXISTS matches_unfinished ON matches (updated_at) WHERE ended_at IS NULL;

  CREATE TABLE IF NOT EXISTS match_players (
    match_id    uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
    seat        smallint NOT NULL CHECK (seat BETWEEN 0 AND 3),
    kind        text NOT NULL CHECK (kind IN ('human', 'bot')),
    name        text NOT NULL,
    bot_level   text,
    bot_style   text,
    player_id   uuid,
    seat_token  uuid,
    joined      boolean NOT NULL,
    final_rank  smallint CHECK (final_rank BETWEEN 1 AND 4),
    final_score integer,
    PRIMARY KEY (match_id, seat),
    CHECK (kind = 'human' OR (player_id IS NULL AND seat_token IS NULL)),
    CHECK (kind = 'bot' OR seat_token IS NOT NULL)
  );
  CREATE INDEX IF NOT EXISTS match_players_player ON match_players (player_id) WHERE player_id IS NOT NULL;

  CREATE TABLE IF NOT EXISTS rounds (
    match_id  uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
    index     smallint NOT NULL CHECK (index >= 0),
    log       jsonb NOT NULL,
    penalties jsonb NOT NULL DEFAULT '[]',
    peek      jsonb,
    PRIMARY KEY (match_id, index)
  );

  CREATE TABLE IF NOT EXISTS round_results (
    match_id    uuid NOT NULL,
    round_index smallint NOT NULL,
    seat        smallint NOT NULL,
    won         boolean NOT NULL,
    dealt_in    boolean NOT NULL,
    riichi      boolean NOT NULL,
    called      boolean NOT NULL,
    win_points  integer,
    PRIMARY KEY (match_id, round_index, seat),
    FOREIGN KEY (match_id, round_index) REFERENCES rounds ON DELETE CASCADE,
    FOREIGN KEY (match_id, seat) REFERENCES match_players ON DELETE CASCADE
  );
`;

const RETRY_MS = 2000;
const LIST_LIMIT = 100;
const RECENT = 10;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (x: unknown): x is string => typeof x === 'string' && UUID.test(x);

/** 다시 해도 똑같이 실패할 오류 (값이 이상함, 제약 위반, SQL 오류) */
const isPermanent = (e: unknown): boolean => /^(22|23|42)/.test((e as { code?: unknown }).code as string);

export class PgSessionStore implements SessionStore, MemberStore {
  private pool: pg.Pool;
  private pending = new Map<string, SavedSession>();
  private writing = new Map<string, Promise<void>>();
  /** 대국별로 더는 바뀌지 않는 것까지 다 쓴 국 수. 없으면 처음부터 다시 쓴다 */
  private settled = new Map<string, number>();
  /** 지우는 중인 대국. 밀린 저장이 되살리지 않게 */
  private discarding = new Set<string>();
  /** flush 중에는 실패해도 다시 하지 않는다 (DB 가 꺼져 있어도 서버는 꺼지게) */
  private flushing = false;

  private constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  /** 접속하고 표를 만든다. 접속하지 못하면 예외 */
  static async open(url: string): Promise<PgSessionStore> {
    const pool = new pg.Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 3000, query_timeout: 5000 });
    // 쉬고 있던 연결이 끊긴 것. 듣는 곳이 없으면 예외가 되어 서버가 꺼진다
    pool.on('error', (e) => console.warn('[store] DB 연결 끊김:', e.message));
    try {
      await pool.query(SCHEMA);
    } catch (e) {
      await pool.end();
      throw e;
    }
    return new PgSessionStore(pool);
  }

  save(rec: SavedSession): void {
    if (this.discarding.has(rec.id)) return;
    this.pending.set(rec.id, rec);
    if (!this.writing.has(rec.id)) this.writing.set(rec.id, this.drain(rec.id));
  }

  private async drain(id: string): Promise<void> {
    await Promise.resolve(); // save 가 writing 에 넣은 뒤에 시작
    for (let rec = this.pending.get(id); rec; rec = this.pending.get(id)) {
      this.pending.delete(id);
      try {
        await this.write(rec);
        // 마지막 국은 아직 바뀔 수 있다
        if (rec.ranking) this.settled.delete(id);
        else this.settled.set(id, Math.max(0, rec.kifu.rounds.length - 1));
      } catch (e) {
        console.error(`[store] 대국 ${id} 저장 실패:`, (e as Error).message);
        if (isPermanent(e) || this.discarding.has(id)) continue;
        if (this.flushing) break;
        if (!this.pending.has(id)) this.pending.set(id, rec);
        await new Promise((r) => setTimeout(r, RETRY_MS));
      }
    }
    this.writing.delete(id);
  }

  private async write(rec: SavedSession): Promise<void> {
    const { id, kifu } = rec;
    const from = this.settled.get(id) ?? 0;
    const players = kifu.players.map((p, seat) => {
      const h = rec.humans.find((x) => x.seat === seat);
      const rank = rec.ranking?.findIndex((r) => r.seat === seat) ?? -1;
      return {
        seat, kind: p.kind, name: p.name, bot_level: p.level ?? null, seat_token: h?.token ?? null, joined: h?.joined ?? true, player_id: h?.playerId ?? null,
        final_rank: rank < 0 ? null : rank + 1, final_score: rec.ranking?.[rank]?.score ?? null,
      };
    });
    const rounds = kifu.rounds.map((r, index) => ({ index, ...r })).slice(from);
    const results = rec.results.filter((r) => r.round >= from).map((r) => ({
      round_index: r.round, seat: r.seat, won: r.won, dealt_in: r.dealtIn, riichi: r.riichi, called: r.called, win_points: r.winPoints,
    }));

    const c = await this.pool.connect();
    let broken: Error | undefined;
    // 쓰는 도중 접속이 끊긴 것. 듣는 곳이 없으면 예외가 되어 서버가 꺼진다
    const onError = (e: Error) => (broken = e);
    c.on('error', onError);
    try {
      await c.query('BEGIN');
      await c.query(
        `INSERT INTO matches (id, kifu_version, seed, length, rules, mind, host_seat, bot_delay_ms, updated_at, ended_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET bot_delay_ms = excluded.bot_delay_ms, updated_at = excluded.updated_at, ended_at = excluded.ended_at`,
        [id, kifu.version, String(kifu.seed), kifu.length, JSON.stringify(kifu.rules), kifu.mind && JSON.stringify(kifu.mind),
          rec.humans[0].seat, rec.botDelayMs, rec.updatedAt, rec.ranking && rec.updatedAt],
      );
      await c.query(
        `INSERT INTO match_players (match_id, seat, kind, name, bot_level, seat_token, joined, player_id, final_rank, final_score)
         SELECT $1, * FROM jsonb_to_recordset($2) AS p (seat smallint, kind text, name text, bot_level text, seat_token uuid, joined boolean, player_id uuid, final_rank smallint, final_score integer)
         ON CONFLICT (match_id, seat) DO UPDATE SET joined = excluded.joined, final_rank = excluded.final_rank, final_score = excluded.final_score,
           -- 앉은 뒤에는 바뀌지 않는다. 그사이 탈퇴해서 지운 이름과 주인을 되돌려 놓지 않게
           name = CASE WHEN match_players.joined THEN match_players.name ELSE excluded.name END,
           player_id = CASE WHEN match_players.joined THEN match_players.player_id ELSE excluded.player_id END`,
        [id, JSON.stringify(players)],
      );
      await c.query(
        `INSERT INTO rounds (match_id, index, log, penalties, peek)
         SELECT $1, * FROM jsonb_to_recordset($2) AS r (index smallint, log jsonb, penalties jsonb, peek jsonb)
         ON CONFLICT (match_id, index) DO UPDATE SET log = excluded.log, penalties = excluded.penalties, peek = excluded.peek`,
        [id, JSON.stringify(rounds)],
      );
      if (results.length > 0) {
        await c.query(
          `INSERT INTO round_results (match_id, round_index, seat, won, dealt_in, riichi, called, win_points)
           SELECT $1, * FROM jsonb_to_recordset($2) AS r (round_index smallint, seat smallint, won boolean, dealt_in boolean, riichi boolean, called boolean, win_points integer)
           ON CONFLICT (match_id, round_index, seat) DO NOTHING`,
          [id, JSON.stringify(results)],
        );
      }
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK').catch((e2: Error) => (broken = e2));
      throw e;
    } finally {
      c.off('error', onError);
      c.release(broken);
    }
  }

  async load(id: string): Promise<SavedSession | null> {
    if (!UUID.test(id)) return null;
    const m = (await this.pool.query('SELECT * FROM matches WHERE id = $1', [id])).rows[0];
    if (!m) return null;
    const [players, rounds] = await Promise.all([
      this.pool.query('SELECT * FROM match_players WHERE match_id = $1 ORDER BY seat', [id]).then((r) => r.rows),
      this.pool.query('SELECT log, penalties, peek FROM rounds WHERE match_id = $1 ORDER BY index', [id]).then((r) => r.rows),
    ]);
    try {
      return {
        id,
        humans: players
          .filter((p) => p.kind === 'human')
          .sort((a, b) => Number(b.seat === m.host_seat) - Number(a.seat === m.host_seat))
          .map((p) => ({ seat: p.seat, token: p.seat_token, joined: p.joined, playerId: p.player_id })),
        botDelayMs: m.bot_delay_ms,
        ranking: m.ended_at && [...players].sort((a, b) => a.final_rank - b.final_rank).map((p) => ({ seat: p.seat, score: p.final_score })),
        updatedAt: m.updated_at.toISOString(),
        kifu: parseKifu({
          version: m.kifu_version, seed: m.seed, length: m.length, rules: m.rules, mind: m.mind, rounds,
          players: players.map((p) => ({ name: p.name, kind: p.kind, ...(p.bot_level ? { level: p.bot_level } : {}) })),
        }),
        results: [],
      };
    } catch (e) {
      console.warn(`[store] 대국 ${id} 을 읽지 못해 건너뜀: ${(e as Error).message}`);
      return null;
    }
  }

  async unfinished(since: Date): Promise<SavedSession[]> {
    const { rows } = await this.pool.query('SELECT id FROM matches WHERE ended_at IS NULL AND updated_at >= $1 ORDER BY updated_at', [since]);
    const out: SavedSession[] = [];
    for (const { id } of rows) {
      const rec = await this.load(id);
      if (rec) out.push(rec);
    }
    return out;
  }

  async list(): Promise<SavedSummary[]> {
    const { rows } = await this.pool.query(
      `SELECT id, updated_at, ended_at IS NOT NULL AS ended, seed, length,
         (SELECT array_agg(name ORDER BY seat) FROM match_players WHERE match_id = id) AS names,
         (SELECT count(*)::int FROM match_players WHERE match_id = id AND kind = 'human') AS humans,
         (SELECT count(*)::int FROM rounds WHERE match_id = id) AS rounds
       FROM matches ORDER BY updated_at DESC LIMIT ${LIST_LIMIT}`);
    return rows.map(({ updated_at, ...r }) => ({ ...r, updatedAt: updated_at.toISOString() }));
  }

  async discard(id: string): Promise<void> {
    if (!UUID.test(id)) return;
    this.discarding.add(id);
    try {
      this.pending.delete(id);
      await this.writing.get(id);
      await this.pool.query('DELETE FROM matches WHERE id = $1 AND ended_at IS NULL', [id]);
      this.settled.delete(id);
    } finally {
      this.discarding.delete(id);
    }
  }

  // ---------- 전적과 회원 ----------

  async stats(playerId: string): Promise<PlayerStats> {
    const mine = 'FROM match_players p JOIN matches m ON m.id = p.match_id WHERE p.player_id = $1 AND m.ended_at IS NOT NULL';
    const [total, rounds, recent] = await Promise.all([
      this.pool.query(
        `SELECT count(*)::int AS matches, avg(final_rank)::float8 AS "avgRank",
           ARRAY[count(*) FILTER (WHERE final_rank = 1), count(*) FILTER (WHERE final_rank = 2),
                 count(*) FILTER (WHERE final_rank = 3), count(*) FILTER (WHERE final_rank = 4)]::int[] AS ranks ${mine}`, [playerId]),
      this.pool.query(
        `SELECT count(*)::int AS rounds, avg(won::int)::float8 AS "winRate", avg(dealt_in::int)::float8 AS "dealInRate",
           avg(riichi::int)::float8 AS "riichiRate", avg(called::int)::float8 AS "callRate", avg(win_points)::float8 AS "avgWinPoints"
         FROM round_results r JOIN match_players p USING (match_id, seat) JOIN matches m ON m.id = r.match_id
         WHERE p.player_id = $1 AND m.ended_at IS NOT NULL`, [playerId]),
      this.pool.query(
        `SELECT m.id, m.ended_at AS "endedAt", m.length, p.final_rank AS rank, p.final_score AS score,
           (SELECT count(*)::int FROM match_players h WHERE h.match_id = m.id AND h.kind = 'human') AS humans
         ${mine} ORDER BY m.ended_at DESC LIMIT ${RECENT}`, [playerId]),
    ]);
    return { ...total.rows[0], ...rounds.rows[0], recent: recent.rows.map((r) => ({ ...r, endedAt: r.endedAt.toISOString() })) };
  }

  async addMember(m: { playerId: string; loginId: string; name: string; passwordHash: string }): Promise<'ok' | 'id-taken' | 'already'> {
    try {
      await this.pool.query('INSERT INTO members (player_id, login_id, password_hash, name) VALUES ($1, $2, $3, $4)', [m.playerId, m.loginId, m.passwordHash, m.name]);
      return 'ok';
    } catch (e) {
      const { code, constraint } = e as pg.DatabaseError;
      if (code !== '23505') throw e; // 중복이 아닌 진짜 오류
      return constraint === 'members_login_id' ? 'id-taken' : 'already';
    }
  }

  async passwordOf(loginId: string): Promise<{ playerId: string; passwordHash: string } | null> {
    return (await this.pool.query('SELECT player_id AS "playerId", password_hash AS "passwordHash" FROM members WHERE login_id = $1', [loginId])).rows[0] ?? null;
  }

  async account(playerId: string): Promise<Account | null> {
    const [member, playing] = await Promise.all([
      this.pool.query('SELECT player_id AS "playerId", login_id AS "loginId", name FROM members WHERE player_id = $1', [playerId]),
      this.pool.query(
        `SELECT m.id AS "sessionId", p.seat_token AS token FROM match_players p JOIN matches m ON m.id = p.match_id
         WHERE p.player_id = $1 AND m.ended_at IS NULL AND m.updated_at >= $2 ORDER BY m.updated_at DESC LIMIT 1`,
        [playerId, new Date(Date.now() - RESUME_MAX_AGE_MS)]),
    ]);
    return member.rows[0] ? { ...member.rows[0], resume: playing.rows[0] ?? null } : null;
  }

  async rename(playerId: string, name: string): Promise<void> {
    await this.pool.query('UPDATE members SET name = $2 WHERE player_id = $1', [playerId, name]);
  }

  // 여기부터 관리용 (scripts/members.ts)

  async members(): Promise<Array<{ loginId: string; name: string; joinedAt: Date; matches: number }>> {
    return (await this.pool.query(
      `SELECT login_id AS "loginId", name, joined_at AS "joinedAt",
         (SELECT count(*)::int FROM match_players p JOIN matches m ON m.id = p.match_id WHERE p.player_id = members.player_id AND m.ended_at IS NOT NULL) AS matches
       FROM members ORDER BY joined_at`)).rows;
  }

  async setPassword(loginId: string, passwordHash: string): Promise<boolean> {
    return (await this.pool.query('UPDATE members SET password_hash = $2 WHERE login_id = $1', [loginId, passwordHash])).rowCount === 1;
  }

  /** 혼자 친 대국은 지우고, 같이 친 대국은 다른 사람의 전적이기도 하니 이름과 주인만 지운다 */
  async deleteMember(loginId: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `WITH gone AS (DELETE FROM members WHERE login_id = $1 RETURNING player_id),
            seats AS (SELECT match_id, seat, (SELECT count(*) FROM match_players h WHERE h.match_id = p.match_id AND h.kind = 'human') AS humans
                      FROM match_players p WHERE player_id IN (SELECT player_id FROM gone)),
            solo AS (DELETE FROM matches WHERE id IN (SELECT match_id FROM seats WHERE humans = 1)),
            shared AS (UPDATE match_players p SET player_id = NULL, name = '탈퇴한 회원' FROM seats s
                       WHERE s.humans > 1 AND p.match_id = s.match_id AND p.seat = s.seat)
       SELECT 1 FROM gone`, [loginId]);
    return rowCount === 1;
  }

  async flush(): Promise<void> {
    this.flushing = true;
    try {
      while (this.writing.size > 0) await Promise.all(this.writing.values());
    } finally {
      this.flushing = false;
    }
  }

  /** 밀린 쓰기를 마치고 접속을 닫는다 */
  async close(): Promise<void> {
    await this.flush();
    await this.pool.end();
  }
}
