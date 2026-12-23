/**
 * 디버그용 게임 서버: public/ 정적 파일 + WebSocket(/ws).
 *
 *   npm run serve            → http://localhost:8787
 *   PORT=9000 npm run serve
 *
 * 브라우저 한 탭 = 사람 자리 하나. 새 대국은 사람 1~4명 + 나머지 봇이고, 만든 사람이 방장이다.
 * 다른 사람은 세션 id 로 join 해서 빈 사람 자리에 앉는다 (같은 와이파이에서 같이 치기).
 * 세션 id 와 자리 토큰은 브라우저 localStorage 에 저장돼서 새로고침해도 이어서 친다.
 *
 * 같은 네트워크의 다른 기기에서 들어오려면 HOST=0.0.0.0 으로 띄운다.
 *
 * DATABASE_URL 을 주면 대국을 Postgres 에 패보로 저장하고, 서버를 다시 켜면 최근(24시간)
 * 진행 중이던 대국을 복원한다. 없으면 메모리에만 있어서 서버를 끄면 사라진다.
 */
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { GameSession, type Send } from './session.ts';
import { isUuid, PgSessionStore, RESUME_MAX_AGE_MS, summaryOf, type MemberStore, type SavedSession, type SavedSummary, type SessionStore } from './store.ts';
import { parseClientMsg, PROTOCOL_VERSION, type ClientMsg, type KifuListItem } from './protocol.ts';
import { DEFAULT_RULES, mergeRules } from '../core/rules.ts';
import { Replay } from './replay.ts';
import { createAccounts } from './accounts.ts';
import { parseKifu, type Kifu } from '../game/kifu.ts';
import type { Seat } from '../core/hand.ts';

const PUBLIC_DIR = fileURLToPath(new URL('../../public/', import.meta.url));
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

/** 연결이 끊긴 세션을 얼마나 살려둘지 */
const IDLE_TTL_MS = 30 * 60 * 1000;

export interface ServerOptions {
  port?: number;
  host?: string;
  botDelayMs?: number;
  /** 세션 저장소. 없으면 저장/복원 안 함 (테스트 기본) */
  store?: SessionStore;
  /** 전적과 회원. 없으면 그 기능이 꺼진다 */
  members?: MemberStore;
  /** 시드를 안 정한 대국의 시드 (기본 무작위). 테스트에서 고정할 때만 */
  newSeed?: () => string;
}

export interface RunningServer {
  server: Server;
  port: number;
  sessions: Map<string, GameSession>;
  close(): Promise<void>;
}

/**
 * 사람이 둘 이상인데 아직 안 끝났고 더 이어질 수 있는 대국. 패보에는 시드와 모두의 행동이 있어서
 * 끝나기 전에 보여주면 남의 손패와 패산이 샌다. (혼자 치는 판은 디버그용으로 열어 둔다)
 */
function isSecret(r: Pick<SavedSummary, 'humans' | 'ended' | 'updatedAt'>, live: boolean): boolean {
  return r.humans > 1 && !r.ended && (live || Date.now() - Date.parse(r.updatedAt) <= RESUME_MAX_AGE_MS);
}

/** 저장소 파일 + 메모리에서 진행 중인 세션 (최근 것 먼저). 아직 보여주면 안 되는 대국은 뺀다 */
async function listKifu(sessions: Map<string, GameSession>, store: SessionStore | undefined): Promise<KifuListItem[]> {
  const recs = new Map(((await store?.list()) ?? []).map((r) => [r.id, r]));
  for (const s of sessions.values()) recs.set(s.id, summaryOf(s.snapshot()));
  return [...recs.values()]
    .filter((r) => !isSecret(r, sessions.has(r.id)) && r.rounds > 0)
    .map(({ humans: _, ...r }) => ({ ...r, live: sessions.has(r.id) }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function startServer(opts: ServerOptions = {}): Promise<RunningServer> {
  const sessions = new Map<string, GameSession>();
  const idleTimers = new Map<string, NodeJS.Timeout>();
  const store = opts.store;
  const onSave = store ? store.save.bind(store) : undefined;
  const accounts = createAccounts(opts.members);

  /** 저장된 대국을 메모리로 되살린다 */
  const openSaved = (rec: SavedSession): GameSession => {
    const s = new GameSession(rec.id, { seed: String(rec.kifu.seed), humans: rec.humans, botDelayMs: rec.botDelayMs, kifu: rec.kifu, onSave });
    sessions.set(rec.id, s);
    return s;
  };

  const http = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://x');
      const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
      const file = normalize(join(PUBLIC_DIR, rel));
      if (!file.startsWith(PUBLIC_DIR) || file.includes(`${sep}..`)) {
        res.writeHead(403).end();
        return;
      }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });

  const wss = new WebSocketServer({ server: http, path: '/ws' });

  const dropSession = (id: string) => {
    sessions.get(id)?.close();
    sessions.delete(id);
    clearTimeout(idleTimers.get(id));
    idleTimers.delete(id);
  };

  wss.on('connection', (ws: WebSocket) => {
    /** 이 연결이 앉아 있는 세션과 자리 */
    let bound: { session: GameSession; seat: Seat } | null = null;
    const send: Send = (msg) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
    };
    const unbind = () => {
      if (!bound) return;
      const { session: s, seat } = bound;
      bound = null;
      s.detach(seat, send);
      // 아무도 안 붙어 있는 세션은 한동안 기다렸다가 메모리에서 내림
      if (s.connectedCount === 0 && sessions.has(s.id)) {
        idleTimers.set(s.id, setTimeout(() => dropSession(s.id), IDLE_TTL_MS).unref());
      }
    };
    const bind = (s: GameSession, seat: Seat) => {
      unbind();
      bound = { session: s, seat };
      clearTimeout(idleTimers.get(s.id));
      idleTimers.delete(s.id);
      s.attach(seat, send);
    };

    send({ type: 'welcome', protocolVersion: PROTOCOL_VERSION, defaultRules: DEFAULT_RULES });
    let replay: Replay | null = null;
    /** 저장소에서 읽고 있는 hello. 그사이 다른 일이 생기면 바뀐다 */
    let loading: object | null = null;

    ws.on('message', async (data) => {
      let raw: unknown;
      try {
        raw = JSON.parse(String(data));
      } catch {
        send({ type: 'error', message: 'JSON 아님' });
        return;
      }
      const parsed = parseClientMsg(raw);
      if (typeof parsed === 'string') {
        send({ type: 'error', message: parsed });
        return;
      }
      const msg: ClientMsg = parsed;
      if (msg.type === 'hello' || msg.type === 'new' || msg.type === 'join' || msg.type === 'replay') loading = null;
      if (msg.type === 'kifuList') {
        try {
          send({ type: 'kifuList', items: await listKifu(sessions, store) });
        } catch (e) {
          console.warn('[store] 패보 목록을 읽지 못함:', (e as Error).message);
          send({ type: 'error', message: '패보 목록을 읽지 못했어요' });
        }
      } else if (msg.type === 'replay') {
        try {
          let kifu: Kifu | undefined;
          if (msg.kifu !== undefined) kifu = parseKifu(msg.kifu);
          else if (typeof msg.id === 'string') {
            const rec = sessions.get(msg.id)?.snapshot() ?? (await store?.load(msg.id));
            if (rec && isSecret(summaryOf(rec), sessions.has(msg.id))) throw new Error('같이 치는 대국은 끝난 뒤에 볼 수 있어요');
            kifu = rec?.kifu;
          }
          if (!kifu) throw new Error(`패보 없음: ${msg.id ?? '(id 없음)'}`);
          const r = new Replay(kifu);
          if (r.rounds.length === 0) throw new Error('아직 국이 하나도 없는 패보');
          unbind();
          replay = r;
          send({ type: 'replay', names: r.names, rounds: r.rounds, kifu });
          send({ type: 'replayFrame', ...r.frame(0, 0, 0) });
        } catch (e) {
          send({ type: 'error', message: `리플레이 실패: ${(e as Error).message}` });
        }
      } else if (msg.type === 'register' || msg.type === 'login' || msg.type === 'me' || msg.type === 'rename') {
        send(await accounts(msg));
      } else if (msg.type === 'stats') {
        const stats = opts.members && isUuid(msg.playerId)
          ? await opts.members.stats(msg.playerId).catch((e: Error) => void console.warn('[store] 전적을 읽지 못함:', e.message))
          : null;
        send({ type: 'stats', stats: stats ?? null });
      } else if (msg.type === 'seek') {
        if (!replay) {
          send({ type: 'error', message: '리플레이 중이 아님' });
          return;
        }
        const seat = ([0, 1, 2, 3] as const).includes(msg.seat as Seat) ? (msg.seat as Seat) : 0;
        try {
          send({ type: 'replayFrame', ...replay.frame(Number(msg.round), Number(msg.step), seat) });
        } catch (e) {
          send({ type: 'error', message: `리플레이 이동 실패: ${(e as Error).message}` });
        }
      } else if (msg.type === 'hello') {
        replay = null;
        let s = msg.sessionId ? sessions.get(msg.sessionId) : undefined;
        if (!s && store && msg.sessionId) {
          // 한동안 비어서 메모리에서 내린 대국이면 저장소에서 되살린다
          const mine = (loading = {});
          let rec: SavedSession | null;
          try {
            rec = await store.load(msg.sessionId);
          } catch (e) {
            // no-session 이라고 하면 화면이 자리 토큰을 지워 버린다
            console.warn('[store] 대국을 읽지 못함:', (e as Error).message);
            if (loading === mine) send({ type: 'error', message: 'load-failed: 저장된 대국을 읽지 못했어요. 잠시 뒤 새로고침해 주세요' });
            return;
          }
          // 읽는 동안 연결이 끊겼거나 새 대국을 시작했으면 버린다
          if (loading !== mine) return;
          s = sessions.get(msg.sessionId); // 다른 연결이 먼저 되살렸을 수 있다
          if (!s && rec && !rec.ranking && Date.now() - Date.parse(rec.updatedAt) <= RESUME_MAX_AGE_MS) {
            s = openSaved(rec);
            // 토큰이 틀리면 아무도 안 붙은 채로 남으니 바로 내린다
            if (s.seatForToken(msg.token) === null) {
              dropSession(s.id);
              s = undefined;
            }
          }
        }
        const seat = s?.seatForToken(msg.token) ?? null;
        if (s && seat !== null) bind(s, seat);
        else send({ type: 'error', message: 'no-session' });
      } else if (msg.type === 'join') {
        const s = sessions.get(msg.sessionId);
        if (!s || s.ended) {
          send({ type: 'error', message: 'join-failed: 방을 찾을 수 없어요' });
          return;
        }
        const seat = s.claimSeat(msg.name, isUuid(msg.playerId) ? msg.playerId : undefined);
        if (typeof seat === 'string') {
          send({ type: 'error', message: `join-failed: ${seat}` });
          return;
        }
        replay = null;
        bind(s, seat);
      } else if (msg.type === 'new') {
        const rules = mergeRules(msg.rules);
        if (typeof rules === 'string') {
          send({ type: 'error', message: `룰 오류: ${rules}` });
          return;
        }
        replay = null;
        // 혼자 치던 판은 버리고, 같이 치던 판은 자리에서만 일어난다 (남은 사람은 계속 기다림)
        if (bound && bound.session.humanSeats.length === 1) {
          const old = bound.session.id;
          bound = null;
          dropSession(old);
          store?.discard(old).catch((e: Error) => console.warn(`[store] 그만둔 대국 ${old} 을 지우지 못함:`, e.message));
        } else unbind();
        const id = randomUUID();
        const humans = msg.humans ?? 1;
        const s = new GameSession(id, {
          // 세션 id 는 초대 주소로 모두가 아는 값이라 시드로 쓰면 패산을 계산할 수 있다
          seed: msg.seed || (opts.newSeed ?? randomUUID)(),
          length: msg.length === 'east' ? 'east' : 'south',
          rules,
          humanSeats: ([0, 1, 2, 3] as Seat[]).slice(0, humans),
          humanName: msg.name,
          playerId: isUuid(msg.playerId) ? msg.playerId : undefined,
          bots: msg.bots,
          botDelayMs: opts.botDelayMs,
          onSave,
        });
        sessions.set(id, s);
        bind(s, s.hostSeat);
      } else if (bound) {
        bound.session.handle(bound.seat, msg);
      } else {
        send({ type: 'error', message: '세션 없음: 먼저 new 를 보내줘' });
      }
    });

    ws.on('close', () => {
      loading = null;
      unbind();
    });
  });

  // 저장된 진행 중 대국 복원. 접속이 없으면 보통 세션처럼 IDLE_TTL 뒤에 메모리에서 내림
  if (store) {
    for (const rec of await store.unfinished(new Date(Date.now() - RESUME_MAX_AGE_MS))) {
      openSaved(rec);
      idleTimers.set(rec.id, setTimeout(() => dropSession(rec.id), IDLE_TTL_MS).unref());
    }
  }

  return new Promise((resolve) => {
    http.listen(opts.port ?? 8787, opts.host ?? '127.0.0.1', () => {
      const addr = http.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({
        server: http,
        port,
        sessions,
        close: async () => {
          for (const id of [...sessions.keys()]) dropSession(id);
          for (const c of wss.clients) c.terminate();
          await new Promise<void>((r) => wss.close(() => r()));
          await new Promise<void>((r) => http.close(() => r()));
          await store?.flush();
        },
      });
    });
  });
}

// 직접 실행했을 때만 서버를 띄움
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT ?? 8787);
  const host = process.env.HOST ?? '127.0.0.1';
  const botDelayMs = process.env.BOT_DELAY ? Number(process.env.BOT_DELAY) : undefined;
  const url = process.env.DATABASE_URL;
  const store = url
    ? await PgSessionStore.open(url).catch((e: Error & { code?: string }) => {
        console.error(`DB 에 연결하지 못했습니다 (${e.message || e.code}). 'npm run db' 로 켜거나, DB 없이 하려면 DATABASE_URL 을 비워 주세요.`);
        process.exit(1);
      })
    : undefined;
  const s = await startServer({ port, host, botDelayMs, store, members: store });
  console.log(`마작 디버그 서버: http://localhost:${s.port} (${store ? `DB 에 저장, 세션 ${s.sessions.size}개 복원` : 'DB 없음: 서버를 끄면 대국이 사라짐'})`);
  // 밀린 저장을 마치고 끈다
  for (const sig of ['SIGTERM', 'SIGINT'] as const) {
    process.once(sig, () => void s.close().then(() => store?.close()).finally(() => process.exit(0)));
  }
}
