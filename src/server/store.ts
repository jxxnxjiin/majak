/**
 * 대국 저장소 (Postgres).
 *
 * 판의 상태가 아니라 "시드 + 행동 목록"(패보)을 저장한다. 엔진이 결정적이라 다시 재생하면 같은 판이 된다.
 * 행동이 있을 때마다 저장하되, 쓰는 동안 밀린 것은 국마다 최신 것 하나로 합친다.
 * DB 가 잠깐 끊겨도 대국은 메모리에서 계속되고, 다시 붙으면 밀린 것부터 쓴다.
 */
import pg from 'pg';
import type { LoggedAction } from '../game/playRound.ts';
import type { MatchLength } from '../core/match.ts';
import type { PeekState } from '../game/peek.ts';
import type { Accusation } from '../game/cheat.ts';
import type { Level } from '../game/level.ts';
import type { Seat } from '../core/hand.ts';
import type { Account, PlayerStats, Skill } from './protocol.ts';

export interface SavedOptions {
  playerId: string;
  seed: string;
  length: MatchLength;
  skill: Skill;
  level: Level;
  humanSeat: Seat;
}

/** 시간으로 정해져서 행동 목록만으로는 되살릴 수 없는 부분 */
/** accused: 현장 잡기 결과 (이 기능이 생기기 전에 저장한 판에는 없다) */
export type SavedPeek = Pick<PeekState, 'peeksLeft' | 'caughtBy' | 'seen'> & { accused?: readonly Accusation[] };

/** 끝난 국에서 사람의 성적 */
export interface RoundOutcome {
  won: boolean;
  dealtIn: boolean;
  riichi: boolean;
  called: boolean;
  /** 화료 점수 (본장/공탁 제외). 못 났으면 null */
  winPoints: number | null;
}

export interface SavedRound {
  log: LoggedAction[];
  peek: SavedPeek;
}

export interface RoundSave extends SavedRound {
  /** 이 대국의 몇 번째 국인가 (0부터) */
  index: number;
  outcome: RoundOutcome | null;
  /** 대국이 끝났으면 사람의 최종 순위와 점수 */
  final: { rank: number; score: number } | null;
}

export interface SavedMatch {
  options: SavedOptions;
  rounds: SavedRound[];
}

export interface Store {
  save(id: string, options: SavedOptions, round: RoundSave): void;
  /** 진행 중인 판. 없거나 이미 끝났으면 null */
  load(id: string): Promise<SavedMatch | null>;
  /** 이 사람이 끝까지 친 판 (다시 보기). 없으면 null */
  loadEnded(id: string, playerId: string): Promise<SavedMatch | null>;
  /** 그만둔 판을 지운다. 끝난 판은 전적이라 남긴다 */
  discard(id: string): Promise<void>;
  stats(playerId: string): Promise<PlayerStats>;
  /** 새 회원. 'id-taken' 아이디가 이미 있음, 'already' 이 전적은 이미 다른 회원 것 */
  addMember(m: { playerId: string; loginId: string; name: string; passwordHash: string }): Promise<'ok' | 'id-taken' | 'already'>;
  passwordOf(loginId: string): Promise<{ playerId: string; passwordHash: string } | null>;
  account(playerId: string): Promise<Account | null>;
  rename(playerId: string, name: string): Promise<void>;
  /** 여기부터는 관리용 (scripts/members.ts) */
  members(): Promise<Array<{ loginId: string; name: string; joinedAt: Date; matches: number }>>;
  setPassword(loginId: string, passwordHash: string): Promise<boolean>;
  deleteMember(loginId: string): Promise<boolean>;
  /** 밀린 저장을 마치고 닫는다 */
  close(): Promise<void>;
}

// ponytail: 열을 더하기만 해서 IF NOT EXISTS 로 충분. 열을 바꾸거나 지우게 되면 마이그레이션 도구로
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS matches (
    id uuid PRIMARY KEY,
    player_id uuid NOT NULL,
    seed text NOT NULL,
    length text NOT NULL,
    skill text NOT NULL,
    human_seat smallint NOT NULL,
    started_at timestamptz NOT NULL DEFAULT now(),
    ended_at timestamptz,
    final_rank smallint,
    final_score integer
  );
  ALTER TABLE matches ADD COLUMN IF NOT EXISTS level text NOT NULL DEFAULT 'normal';
  CREATE INDEX IF NOT EXISTS matches_player ON matches (player_id, ended_at DESC);
  CREATE TABLE IF NOT EXISTS rounds (
    match_id uuid NOT NULL REFERENCES matches ON DELETE CASCADE,
    index smallint NOT NULL,
    log jsonb NOT NULL,
    peek jsonb NOT NULL,
    won boolean,
    dealt_in boolean,
    riichi boolean,
    called boolean,
    win_points integer,
    PRIMARY KEY (match_id, index)
  );
  CREATE TABLE IF NOT EXISTS members (
    player_id uuid PRIMARY KEY,
    login_id text NOT NULL CONSTRAINT members_login_id UNIQUE,
    password_hash text NOT NULL,
    name text NOT NULL,
    joined_at timestamptz NOT NULL DEFAULT now()
  );
`;

const RETRY_MS = 2000;
const LOAD_TIMEOUT_MS = 5000;
const RECENT = 10;

interface Pending {
  options: SavedOptions;
  rounds: Map<number, RoundSave>;
  /** 다 쓰면 resolve */
  done: Promise<void>;
}

export async function openStore(url: string): Promise<Store> {
  const pool = new pg.Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 3000, query_timeout: 5000 });
  // 쉬고 있던 연결이 끊긴 것. 듣는 곳이 없으면 예외가 되어 서버가 꺼진다
  pool.on('error', (e) => console.warn('[db] 연결 끊김:', e.message));
  try {
    await pool.query(SCHEMA);
  } catch (e) {
    await pool.end();
    throw e;
  }

  const pending = new Map<string, Pending>();
  let closing = false;

  const write = async (id: string, o: SavedOptions, r: RoundSave): Promise<void> => {
    await pool.query(
      `INSERT INTO matches (id, player_id, seed, length, skill, level, human_seat) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
      [id, o.playerId, o.seed, o.length, o.skill, o.level, o.humanSeat],
    );
    await pool.query(
      `INSERT INTO rounds (match_id, index, log, peek, won, dealt_in, riichi, called, win_points) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (match_id, index) DO UPDATE SET log = excluded.log, peek = excluded.peek, won = excluded.won,
         dealt_in = excluded.dealt_in, riichi = excluded.riichi, called = excluded.called, win_points = excluded.win_points`,
      [id, r.index, JSON.stringify(r.log), JSON.stringify(r.peek),
        r.outcome?.won, r.outcome?.dealtIn, r.outcome?.riichi, r.outcome?.called, r.outcome?.winPoints],
    );
    if (r.final) {
      await pool.query('UPDATE matches SET ended_at = now(), final_rank = $2, final_score = $3 WHERE id = $1 AND ended_at IS NULL',
        [id, r.final.rank, r.final.score]);
    }
  };

  const drain = async (id: string, p: Pending): Promise<void> => {
    // 호출한 쪽이 pending 에 넣은 뒤에 시작하게 한 박자 쉰다
    await Promise.resolve();
    for (let next; (next = p.rounds.values().next().value); ) {
      try {
        await write(id, p.options, next);
        // 쓰는 동안 더 새로운 것이 들어왔으면 남겨 둔다
        if (p.rounds.get(next.index) === next) p.rounds.delete(next.index);
      } catch (e) {
        console.warn(`[db] 저장 실패 (${id}):`, (e as Error).message);
        if (closing) break;
        await new Promise((r) => setTimeout(r, RETRY_MS));
      }
    }
    pending.delete(id);
  };

  /** 밀린 저장이 끝나기를 기다린다. DB 가 끊겨 있으면 포기하고 에러 */
  const settled = async (id: string): Promise<void> => {
    const p = pending.get(id);
    if (!p) return;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('저장이 밀려 있음')), LOAD_TIMEOUT_MS); });
    await Promise.race([p.done, timeout]).finally(() => clearTimeout(timer));
  };

  const withRounds = async (m: pg.QueryResultRow | undefined): Promise<SavedMatch | null> => {
    if (!m) return null;
    const { rows } = await pool.query('SELECT index, log, peek FROM rounds WHERE match_id = $1 ORDER BY index', [m.id]);
    if (rows.length === 0 || rows.some((r, i) => r.index !== i)) return null;
    return {
      options: { playerId: m.player_id, seed: m.seed, length: m.length, skill: m.skill, level: m.level, humanSeat: m.human_seat },
      rounds: rows.map((r) => ({ log: r.log, peek: r.peek })),
    };
  };

  return {
    save(id, options, round) {
      const p = pending.get(id);
      if (p) {
        p.rounds.set(round.index, round);
        return;
      }
      const fresh: Pending = { options, rounds: new Map([[round.index, round]]), done: Promise.resolve() };
      pending.set(id, fresh);
      fresh.done = drain(id, fresh);
    },

    async load(id) {
      await settled(id);
      return withRounds((await pool.query('SELECT * FROM matches WHERE id = $1 AND ended_at IS NULL', [id])).rows[0]);
    },

    async loadEnded(id, playerId) {
      return withRounds((await pool.query('SELECT * FROM matches WHERE id = $1 AND player_id = $2 AND ended_at IS NOT NULL', [id, playerId])).rows[0]);
    },

    async discard(id) {
      await settled(id);
      await pool.query('DELETE FROM matches WHERE id = $1 AND ended_at IS NULL', [id]);
    },

    async stats(playerId) {
      const [total, rounds, recent] = await Promise.all([
        pool.query(
          `SELECT count(*)::int AS matches, avg(final_rank)::float8 AS "avgRank",
             ARRAY[count(*) FILTER (WHERE final_rank = 1), count(*) FILTER (WHERE final_rank = 2),
                   count(*) FILTER (WHERE final_rank = 3), count(*) FILTER (WHERE final_rank = 4)]::int[] AS ranks
           FROM matches WHERE player_id = $1 AND ended_at IS NOT NULL`, [playerId]),
        pool.query(
          `SELECT count(*)::int AS rounds, avg(won::int)::float8 AS "winRate", avg(dealt_in::int)::float8 AS "dealInRate",
             avg(riichi::int)::float8 AS "riichiRate", avg(called::int)::float8 AS "callRate", avg(win_points)::float8 AS "avgWinPoints"
           FROM rounds JOIN matches ON id = match_id WHERE player_id = $1 AND ended_at IS NOT NULL`, [playerId]),
        pool.query(
          `SELECT id, ended_at AS "endedAt", length, level, final_rank AS rank, final_score AS score
           FROM matches WHERE player_id = $1 AND ended_at IS NOT NULL ORDER BY ended_at DESC LIMIT ${RECENT}`, [playerId]),
      ]);
      return { ...total.rows[0], ...rounds.rows[0], recent: recent.rows.map((r) => ({ ...r, endedAt: r.endedAt.toISOString() })) };
    },

    async addMember(m) {
      try {
        await pool.query('INSERT INTO members (player_id, login_id, password_hash, name) VALUES ($1, $2, $3, $4)', [m.playerId, m.loginId, m.passwordHash, m.name]);
        return 'ok';
      } catch (e) {
        const { code, constraint } = e as pg.DatabaseError;
        if (code !== '23505') throw e; // 중복이 아닌 진짜 오류
        return constraint === 'members_login_id' ? 'id-taken' : 'already';
      }
    },

    async passwordOf(loginId) {
      return (await pool.query('SELECT player_id AS "playerId", password_hash AS "passwordHash" FROM members WHERE login_id = $1', [loginId])).rows[0] ?? null;
    },

    async account(playerId) {
      return (await pool.query(
        `SELECT player_id AS "playerId", login_id AS "loginId", name,
           (SELECT id FROM matches WHERE player_id = $1 AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1) AS "sessionId"
         FROM members WHERE player_id = $1`, [playerId])).rows[0] ?? null;
    },

    async rename(playerId, name) {
      await pool.query('UPDATE members SET name = $2 WHERE player_id = $1', [playerId, name]);
    },

    async members() {
      return (await pool.query(
        `SELECT login_id AS "loginId", name, joined_at AS "joinedAt",
           (SELECT count(*)::int FROM matches m WHERE m.player_id = members.player_id AND ended_at IS NOT NULL) AS matches
         FROM members ORDER BY joined_at`)).rows;
    },

    async setPassword(loginId, passwordHash) {
      return (await pool.query('UPDATE members SET password_hash = $2 WHERE login_id = $1', [loginId, passwordHash])).rowCount === 1;
    },

    async deleteMember(loginId) {
      const { rowCount } = await pool.query(
        `WITH gone AS (DELETE FROM members WHERE login_id = $1 RETURNING player_id),
              played AS (DELETE FROM matches WHERE player_id IN (SELECT player_id FROM gone))
         SELECT 1 FROM gone`, [loginId]);
      return rowCount === 1;
    },

    async close() {
      closing = true;
      await Promise.all([...pending.values()].map((p) => p.done));
      await pool.end();
    },
  };
}
