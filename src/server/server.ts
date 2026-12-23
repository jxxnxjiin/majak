/**
 * 게임 서버: public/ 정적 파일 + WebSocket(/ws). `/` 는 3D 게임, `/index.html` 은 2D 디버그 화면.
 *
 *   npm run serve            → http://localhost:8787
 *   PORT=9000 npm run serve
 *
 * 브라우저 한 탭 = 세션 하나 (사람 1 + 봇 3). 세션 id 는 브라우저 localStorage 에 저장돼서
 * 새로고침해도 이어서 친다.
 */
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { randomInt, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { GameSession, type Send, type SessionOptions } from './session.ts';
import { openStore, type Store } from './store.ts';
import { buildReplay } from './replay.ts';
import { lessons } from './tutorial.ts';
import { createAccounts } from './accounts.ts';
import { isLevel } from '../game/level.ts';
import type { Seat } from '../core/hand.ts';
import type { ClientMsg, ServerMsg } from './protocol.ts';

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
/** 클라이언트 메시지는 전부 짧다. 이보다 크면 ws 가 연결을 끊는다 */
const MAX_MESSAGE_BYTES = 16 * 1024;
/** 받지 않고 쌓이기만 하는 연결은 이만큼 밀리면 끊는다 */
const MAX_BUFFERED_BYTES = 1024 * 1024;
/** 동시에 들고 있을 판 수. 판마다 메모리와 타이머를 쓴다 */
const MAX_SESSIONS = 200;
/** 판 없이 들어와만 있는 연결까지 합친 접속 수 */
const MAX_CONNECTIONS = 1000;
/** 이 간격으로 ping. 다음 ping 까지 답이 없으면 끊긴 연결로 본다 (중간 프록시가 조용한 연결을 끊는 것도 막음) */
const PING_MS = 30 * 1000;
/** 세션과 플레이어 id. DB 에 묻기 전에 거른다 */
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isUuid = (x: unknown): x is string => typeof x === 'string' && UUID.test(x);

export interface ServerOptions {
  port?: number;
  host?: string;
  botDelayMs?: number;
  /** 연결 없는 세션을 지우기까지 (기본 30분). 테스트용 */
  idleTtlMs?: number;
  /** 동시 판 수 제한 (기본 200) */
  maxSessions?: number;
  /** 동시 접속 수 제한 (기본 1000) */
  maxConnections?: number;
  /** ping 간격 (기본 30초). 테스트용 */
  pingMs?: number;
  /** 저장소. 없으면 판을 메모리에만 두고 전적도 없다. 닫는 것은 넘긴 쪽이 한다 */
  store?: Store;
}

export interface RunningServer {
  server: Server;
  port: number;
  sessions: Map<string, GameSession>;
  close(): Promise<void>;
}

export function startServer(opts: ServerOptions = {}): Promise<RunningServer> {
  const sessions = new Map<string, GameSession>();
  const { store } = opts;
  const accounts = createAccounts(store, isUuid);
  const idleTimers = new Map<string, NodeJS.Timeout>();

  const http = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname === '/healthz') {
        res.writeHead(200).end('ok');
        return;
      }
      const rel = url.pathname === '/' ? '3d.html' : decodeURIComponent(url.pathname.slice(1));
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

  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: MAX_MESSAGE_BYTES });

  const dropSession = (id: string) => {
    sessions.get(id)?.close();
    sessions.delete(id);
    clearTimeout(idleTimers.get(id));
    idleTimers.delete(id);
  };

  /** 이 연결을 세션에서 뗀다. 다른 탭이 붙어 있으면 세션은 그대로 둔다 */
  const release = (s: GameSession, send: Send) => {
    if (!s.heldBy(send)) return; // 이미 다른 탭에 넘긴 판
    s.detach(send);
    if (s.connected || !sessions.has(s.id)) return;
    clearTimeout(idleTimers.get(s.id));
    idleTimers.set(s.id, setTimeout(() => dropSession(s.id), opts.idleTtlMs ?? IDLE_TTL_MS).unref());
  };

  /** 새 판 자리가 있나. 꽉 찼으면 연결이 끊긴 지 가장 오래된 판부터 치우고, 그다음은 끝난 판 */
  const makeRoom = (): boolean => {
    if (sessions.size < (opts.maxSessions ?? MAX_SESSIONS)) return true;
    const [oldestIdle] = idleTimers.keys();
    const id = oldestIdle ?? [...sessions.values()].find((s) => s.ended)?.id;
    if (id === undefined) return false;
    dropSession(id);
    return true;
  };

  const openSession = (id: string, o: Omit<SessionOptions, 'onSave' | 'botDelayMs'>): GameSession => {
    const s = new GameSession(id, { ...o, botDelayMs: opts.botDelayMs, onSave: store && ((options, round) => store.save(id, options, round)) });
    sessions.set(id, s);
    return s;
  };

  const answered = new WeakSet<WebSocket>();
  const pingTimer = setInterval(() => {
    for (const ws of wss.clients) {
      if (!answered.delete(ws)) ws.terminate();
      else ws.ping();
    }
  }, opts.pingMs ?? PING_MS).unref();

  wss.on('connection', (ws: WebSocket) => {
    if (wss.clients.size > (opts.maxConnections ?? MAX_CONNECTIONS)) {
      ws.on('error', () => ws.terminate());
      ws.send(JSON.stringify({ type: 'error', message: 'server-full' } satisfies ServerMsg));
      ws.close(1013);
      return;
    }
    answered.add(ws);
    ws.on('pong', () => answered.add(ws));
    let session: GameSession | null = null;
    const send: Send = (msg) => {
      if (ws.bufferedAmount > MAX_BUFFERED_BYTES) ws.terminate();
      else if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
    };
    const bind = (s: GameSession) => {
      if (session && session !== s) release(session, send);
      session = s;
      clearTimeout(idleTimers.get(s.id));
      idleTimers.delete(s.id);
      s.attach(send);
    };

    /** DB 를 읽는 동안 새 대국을 시작했거나 연결이 끊겼으면 읽은 것을 버린다 */
    let loading: object | null = null;
    const loadSession = async (st: Store, id: string) => {
      const mine = (loading = {});
      let failure = 'load-failed';
      try {
        const saved = await st.load(id);
        if (loading !== mine) return;
        const alive = sessions.get(id); // 읽는 사이에 다른 탭이 먼저 되살렸을 수 있다
        if (alive) bind(alive);
        else if (!saved) send({ type: 'error', message: 'no-session' });
        else if (!makeRoom()) send({ type: 'error', message: 'server-full' });
        else {
          failure = 'no-session'; // 룰이 바뀌어 재생할 수 없는 판
          bind(openSession(id, { ...saved.options, resume: saved.rounds }));
        }
      } catch (e) {
        console.warn(`[db] 판을 되살리지 못함 (${id}):`, (e as Error).message);
        if (loading === mine) send({ type: 'error', message: failure });
      } finally {
        if (loading === mine) loading = null;
      }
    };

    let readingStats = false;
    const sendStats = async (playerId: unknown) => {
      if (readingStats) return;
      readingStats = true;
      try {
        send({ type: 'stats', stats: store && isUuid(playerId) ? await store.stats(playerId) : null });
      } catch (e) {
        console.warn('[db] 전적을 읽지 못함:', (e as Error).message);
        send({ type: 'stats', stats: null });
      } finally {
        readingStats = false;
      }
    };

    let readingReplay = false;
    const sendReplay = async (playerId: unknown, matchId: unknown, round: number) => {
      if (readingReplay) return;
      readingReplay = true;
      try {
        const saved = store && isUuid(playerId) && isUuid(matchId) ? await store.loadEnded(matchId, playerId) : null;
        send({ type: 'replay', replay: saved && buildReplay(matchId as string, saved, round) });
      } catch (e) {
        console.warn(`[db] 다시 보기 실패 (${matchId}):`, (e as Error).message);
        send({ type: 'replay', replay: null });
      } finally {
        readingReplay = false;
      }
    };

    /** 하던 판을 그만둔다. 다른 탭이 치고 있었으면 그 탭에도 알린다 */
    const abandon = (id: string) => {
      const s = sessions.get(id);
      if (s && !s.heldBy(send)) s.attach(() => {});
      dropSession(id);
      store?.discard(id).catch((e: Error) => console.warn(`[db] 그만둔 판을 지우지 못함 (${id}):`, e.message));
    };

    const receive = (msg: ClientMsg) => {
      // 다른 탭이 이어받은 판은 더 이상 이 연결의 것이 아니다
      if (session && !session.heldBy(send)) session = null;
      if (msg.type === 'hello') {
        const s = msg.sessionId ? sessions.get(msg.sessionId) : undefined;
        if (s) bind(s);
        else if (store && isUuid(msg.sessionId)) {
          if (!loading) void loadSession(store, msg.sessionId);
        } else send({ type: 'error', message: 'no-session' });
      } else if (msg.type === 'new') {
        loading = null;
        if (session) abandon(session.id);
        else if (isUuid(msg.sessionId)) abandon(msg.sessionId);
        session = null;
        if (!makeRoom()) {
          send({ type: 'error', message: 'server-full' });
          return;
        }
        bind(openSession(randomUUID(), {
          // id 는 클라이언트에 보내므로 시드로 쓰면 패산이 새어 나간다
          seed: typeof msg.seed === 'string' && msg.seed ? msg.seed : randomUUID(),
          length: msg.length === 'east' ? 'east' : 'south',
          skill: msg.skill === 'swap' ? 'swap' : 'peek',
          level: isLevel(msg.level) ? msg.level : 'normal',
          // 첫 친이 누구일지는 운. 시드를 정해 준 판은 그대로 재현되게 늘 동가
          humanSeat: typeof msg.seed === 'string' && msg.seed ? 0 : (randomInt(4) as Seat),
          playerId: isUuid(msg.playerId) ? msg.playerId : randomUUID(),
        }));
      } else if (msg.type === 'register' || msg.type === 'login' || msg.type === 'me' || msg.type === 'rename') {
        void accounts(msg).then(send);
      } else if (msg.type === 'leave') {
        loading = null;
        if (session) release(session, send);
        session = null;
      } else if (msg.type === 'tutorial') {
        send({ type: 'tutorial', lessons: lessons() });
      } else if (msg.type === 'replay') {
        void sendReplay(msg.playerId, msg.matchId, msg.round);
      } else if (msg.type === 'stats') {
        void sendStats(msg.playerId);
      } else if (session) {
        session.handle(msg);
      } else {
        send({ type: 'error', message: '세션 없음: 먼저 new 를 보내줘' });
      }
    };

    ws.on('message', (data) => {
      // 여기서 예외가 새면 서버 전체가 꺼진다: 뭐가 오든 그 연결에만 에러로 답한다
      try {
        receive(JSON.parse(String(data)));
      } catch (e) {
        console.warn('[ws] 잘못된 메시지:', (e as Error).message);
        send({ type: 'error', message: '잘못된 메시지' });
      }
    });

    // 깨진 프레임/너무 큰 메시지. 듣는 곳이 없으면 예외가 되어 서버가 꺼진다 (연결은 ws 가 닫음)
    ws.on('error', (e) => console.warn('[ws] 연결 오류:', e.message));

    ws.on('close', () => {
      loading = null;
      if (session) release(session, send);
    });
  });

  return new Promise((resolve) => {
    http.listen(opts.port ?? 8787, opts.host ?? '127.0.0.1', () => {
      const addr = http.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({
        server: http,
        port,
        sessions,
        close: async () => {
          clearInterval(pingTimer);
          for (const id of [...sessions.keys()]) dropSession(id);
          for (const c of wss.clients) c.terminate();
          await new Promise<void>((r) => wss.close(() => r()));
          await new Promise<void>((r) => http.close(() => r()));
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
  const maxSessions = process.env.MAX_SESSIONS ? Number(process.env.MAX_SESSIONS) : undefined;
  const url = process.env.DATABASE_URL;
  const store = url
    ? await openStore(url).catch((e: Error) => {
        console.error(`DB 에 연결하지 못했습니다 (${e.message || (e as NodeJS.ErrnoException).code}). 'npm run db' 로 먼저 켜 주세요.`);
        process.exit(1);
      })
    : undefined;
  const s = await startServer({ port, host, botDelayMs, maxSessions, store });
  console.log(`마작 서버: http://localhost:${s.port} (${store ? 'DB 에 저장' : 'DB 없음: 끄면 판이 사라짐'})`);
  for (const sig of ['SIGTERM', 'SIGINT'] as const) process.once(sig, () => void s.close().then(() => store?.close()).then(() => process.exit(0)));
}
