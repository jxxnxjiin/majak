/**
 * 터미널 클라이언트 (라즈베리파이 경량판).
 *
 * 서버/브라우저 없이 이 프로세스 안에서 GameSession(사람 1 + 봇 3)을 돌리고 터미널에 그린다.
 * SSH 로 접속해서 치거나, 파이에 키보드/키패드를 꽂고 바로 칠 수 있다.
 *
 *   npm run play                                   진행 중이던 대국이 있으면 이어서, 없으면 새 대국
 *   npm run play -- --new --east --bots easy,normal,hard --delay 500 --seed abc
 *
 * 조작 (버튼 몇 개짜리 입력 기기로도 칠 수 있게 방향키 + Enter 만으로 전부 된다)
 *   ← →  (a d / h l)   버릴 패 고르기
 *   ↑ ↓  (w s / k j)   행동 고르기 (버리기 / 리치 / 쯔모 / 론 / 퐁 / 치 / 깡 / 패스 ...)
 *   Enter / Space      실행, 국 결과 화면에서 다음 국
 *   + -                봇 생각 시간 조절
 *   q / Ctrl-C         저장하고 나가기 (다시 켜면 이어서)
 *
 * 대국은 한 수마다 SESSION_DIR(기본 logs/sessions)에 패보로 저장된다.
 */
import { randomUUID } from 'node:crypto';
import { GameSession, MAX_BOT_DELAY_MS } from '../server/session.ts';
import { FileSessionStore, type SavedSession } from '../server/store.ts';
import type { DiscardHint, RoundEndInfo, ServerMsg } from '../server/protocol.ts';
import type { Action, PlayerView } from '../core/round.ts';
import type { Hand, Meld } from '../core/hand.ts';
import { isRed, kindOf, type Kind, type TileId } from '../core/tiles.ts';
import { isBotLevel, type BotLevel } from '../players/ruleBot.ts';
import type { MatchLength } from '../core/match.ts';

// ---------- 옵션 ----------

interface Options {
  fresh: boolean;
  length: MatchLength;
  bots?: BotLevel[];
  delay?: number;
  seed?: string;
}

function parseArgs(argv: string[]): Options {
  const o: Options = { fresh: false, length: 'south' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--new') o.fresh = true;
    else if (a === '--east') o.length = 'east';
    else if (a === '--south') o.length = 'south';
    else if (a === '--seed') o.seed = argv[++i];
    else if (a === '--delay') o.delay = Number(argv[++i]);
    else if (a === '--bots') {
      const list = (argv[++i] ?? '').split(',');
      const bots = list.length === 1 ? [list[0], list[0], list[0]] : list;
      if (bots.length !== 3 || !bots.every(isBotLevel)) fail(`--bots 는 easy/normal/hard 1개 또는 3개: ${argv[i]}`);
      o.bots = bots as BotLevel[];
    } else if (a === '-h' || a === '--help') {
      console.log('사용법: npm run play -- [--new] [--east] [--bots easy,normal,hard] [--delay ms] [--seed 문자열]');
      process.exit(0);
    } else fail(`모르는 옵션: ${a}`);
  }
  if (o.delay !== undefined && !(Number.isFinite(o.delay) && o.delay >= 0)) fail('--delay 는 0 이상의 ms');
  return o;
}

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

// ---------- 패 그리기 ----------

const ESC = '\x1b[';
const RESET = `${ESC}0m`;
const sgr = (code: string, s: string) => `${ESC}${code}m${s}${RESET}`;
const HONORS = ['東', '南', '西', '北', '白', '發', '中'];
const SUIT_LETTER = ['m', 'p', 's'];
/** 만 빨강, 통 파랑, 삭 초록, 자패 노랑 */
const SUIT_COLOR = ['31', '36', '32', '33'];

/** 패 한 장 = 항상 화면 2칸 ("5m" 또는 "東") */
function tileText(t: TileId): string {
  const k = kindOf(t);
  return k >= 27 ? HONORS[k - 27] : `${(k % 9) + 1}${SUIT_LETTER[Math.floor(k / 9)]}`;
}

function kindText(k: Kind): string {
  return tileText(k * 4 + 1);
}

/** extra: 덧붙일 SGR (7 = 반전, 2 = 흐리게 ...) */
function tile(t: TileId, extra = ''): string {
  const k = kindOf(t);
  const color = isRed(t) ? '1;97;41' : SUIT_COLOR[Math.floor(k / 9)];
  return sgr([color, extra].filter(Boolean).join(';'), tileText(t));
}

const sortTiles = (ts: readonly TileId[]) => [...ts].sort((a, b) => a - b);
const meldText = (m: Meld) => `[${sortTiles(m.tiles).map((x) => tile(x)).join('')}]`;
const handText = (h: Hand) => [sortTiles(h.concealed).map((x) => tile(x)).join(' '), ...h.melds.map(meldText)].join(' ');

const WIND = ['東', '南', '西', '北'];
const REL = ['나', '하가', '대면', '상가'];
const LEVEL_KO: Record<BotLevel, string> = { easy: '쉬움', normal: '보통', hard: '어려움' };

// ---------- 상태 ----------

type Ranking = Extract<ServerMsg, { type: 'matchEnd' }>['ranking'];

interface MenuItem {
  label: string;
  /** discard / riichi 는 커서가 가리키는 패를 버린다 */
  mode: 'discard' | 'riichi' | 'action';
  action?: Action;
}

const st = {
  seat: 0,
  names: [] as string[],
  levels: [] as Array<BotLevel | null>,
  botDelayMs: 1000,
  view: null as PlayerView | null,
  legal: [] as Action[],
  hints: [] as DiscardHint[],
  menu: [] as MenuItem[],
  menuIdx: 0,
  cursor: null as TileId | null,
  log: [] as string[],
  roundEnd: null as RoundEndInfo | null,
  matchEnd: null as Ranking | null,
  message: '',
};

function buildMenu(legal: Action[]): MenuItem[] {
  const out: MenuItem[] = [];
  const add = (type: Action['type'], label: (a: Action) => string) => {
    for (const a of legal.filter((x) => x.type === type)) out.push({ label: label(a), mode: 'action', action: a });
  };
  add('tsumo', () => '쯔모');
  add('ron', () => '론');
  const discards = legal.filter((a) => a.type === 'discard');
  if (discards.some((a) => !a.riichi)) out.push({ label: '버리기', mode: 'discard' });
  if (discards.some((a) => a.riichi)) out.push({ label: '리치', mode: 'riichi' });
  add('pass', () => '패스');
  add('pon', (a) => `퐁 ${(a as Extract<Action, { type: 'pon' }>).tiles.map(tileText).join('')}`);
  add('chi', (a) => `치 ${(a as Extract<Action, { type: 'chi' }>).tiles.map(tileText).join('')}`);
  add('minkan', () => '깡');
  add('ankan', (a) => `안깡 ${kindText((a as Extract<Action, { type: 'ankan' }>).kind)}`);
  add('kakan', (a) => `가깡 ${tileText((a as Extract<Action, { type: 'kakan' }>).tile)}`);
  add('kyuushu', () => '구종구패');
  return out;
}

const currentItem = (): MenuItem | undefined => st.menu[st.menuIdx];

/** 지금 고른 행동으로 버릴 수 있는 패 */
function selectable(): Set<TileId> {
  const mode = currentItem()?.mode;
  if (mode !== 'discard' && mode !== 'riichi') return new Set();
  const riichi = mode === 'riichi';
  return new Set(st.legal.filter((a) => a.type === 'discard' && !!a.riichi === riichi).map((a) => (a as { tile: TileId }).tile));
}

/** 손패를 그리는 순서: 정렬 + 방금 쯔모한 패는 맨 끝 */
function handOrder(v: PlayerView): TileId[] {
  const sorted = sortTiles(v.hand.concealed);
  const d = v.drawnTile;
  return d !== null && sorted.includes(d) ? [...sorted.filter((x) => x !== d), d] : sorted;
}

/** 커서가 버릴 수 없는 패 위에 있으면 쯔모패(없으면 맨 오른쪽)로 옮긴다 */
function fixCursor(): void {
  const ok = selectable();
  if (ok.size === 0 || !st.view) return;
  if (st.cursor !== null && ok.has(st.cursor)) return;
  const order = handOrder(st.view).filter((x) => ok.has(x));
  const d = st.view.drawnTile;
  st.cursor = d !== null && ok.has(d) ? d : (order.at(-1) ?? null);
}

function moveCursor(dir: 1 | -1): void {
  if (!st.view) return;
  const ok = selectable();
  const order = handOrder(st.view).filter((x) => ok.has(x));
  if (order.length === 0) return;
  const i = st.cursor === null ? -1 : order.indexOf(st.cursor);
  st.cursor = order[(i + dir + order.length) % order.length];
}

// ---------- 화면 ----------

const out = process.stdout;
const width = () => out.columns || 80;

function seatHeader(v: PlayerView, seat: number): string {
  const rel = (seat - st.seat + 4) % 4;
  const wind = WIND[(seat - v.dealer + 4) % 4];
  const turn = v.phase.kind === 'turn' && v.phase.seat === seat;
  const lvl = st.levels[seat];
  const parts = [
    turn ? sgr('1;33', '▶') : ' ',
    sgr('1', `${wind} ${st.names[seat] ?? `좌석${seat}`}`),
    rel ? sgr('2', `(${REL[rel]}${lvl ? `·${LEVEL_KO[lvl]}` : ''})`) : '',
    sgr('1', String(v.scores[seat]).padStart(6)),
    v.riichi[seat] ? sgr('1;91', '리치') : '',
    seat === st.seat && v.furiten ? sgr('1;95', '후리텐') : '',
    seat !== st.seat ? sgr('2', `손 ${v.handSizes[seat]}장`) : '',
    v.melds[seat].map(meldText).join(' '),
  ];
  return parts.filter(Boolean).join(' ');
}

function riverLine(v: PlayerView, seat: number): string {
  const ds = v.discards[seat];
  const lastResponse = v.phase.kind === 'response' && v.phase.from === seat;
  const tiles = ds.map((d, i) => {
    if (lastResponse && i === ds.length - 1) return tile(d.tile, '7;1');
    if (d.calledBy !== undefined) return tile(d.tile, '2');
    if (d.riichi) return tile(d.tile, '4;1');
    return tile(d.tile);
  });
  return `   ${tiles.join(' ') || sgr('2', '(강 비어 있음)')}`;
}

function hintLine(): string {
  if (st.cursor === null || !selectable().has(st.cursor)) return '';
  const h = st.hints.find((x) => x.kind === kindOf(st.cursor!));
  if (!h) return '';
  const sh = h.shanten === 0 ? sgr('1;92', '텐파이') : h.shanten < 0 ? sgr('1;92', '화료형') : `${h.shanten}샹텐`;
  const uk = h.ukeire.filter((u) => u.remaining > 0).map((u) => `${kindText(u.kind)}${sgr('2', `×${u.remaining}`)}`).join(' ');
  return `   ${tileText(st.cursor)} 버리면 ${sh} · ${h.shanten === 0 ? '대기' : '유효패'} ${h.ukeireCount}장  ${uk}`;
}

function roundEndLines(info: RoundEndInfo): string[] {
  const lines = ['', sgr('1;7', ` ${info.title} 결과 `)];
  for (const w of info.wins) {
    const how = w.from === null ? '쯔모' : `론 ← ${st.names[w.from]}`;
    const size = w.limit ?? `${w.han}판 ${w.fu}부`;
    lines.push(` ${sgr('1;93', st.names[w.winner])} ${how} ${tile(w.tile, '7')}  ${sgr('1', size)}`);
    const yaku = w.yaku.map((y) => (y.yakuman ? `${y.name}(역만${y.yakuman > 1 ? `×${y.yakuman}` : ''})` : `${y.name} ${y.han}`));
    const extra = [w.dora && `도라 ${w.dora}`, w.aka && `적도라 ${w.aka}`, w.ura && `뒷도라 ${w.ura}`].filter(Boolean);
    lines.push(`   ${[...yaku, ...extra].join(' · ')}`);
    lines.push(`   ${handText(w.hand)}${w.uraIndicators.length ? `   뒷도라표시 ${w.uraIndicators.map((x) => tile(x)).join(' ')}` : ''}`);
  }
  if (info.draw) lines.push(` ${info.draw}`);
  for (const t of info.tenpaiHands) lines.push(`   ${st.names[t.seat]}: ${handText(t.hand)}`);
  const deltas = info.deltas
    .map((d, s) => `${st.names[s]} ${d > 0 ? sgr('92', `+${d}`) : d < 0 ? sgr('91', String(d)) : '±0'} → ${info.scoresAfter[s]}`)
    .join('   ');
  lines.push(` ${deltas}`);
  lines.push(sgr('2', info.matchEnded ? ' Enter: 최종 결과' : ' Enter: 다음 국'));
  return lines;
}

function render(): void {
  const v = st.view;
  const lines: string[] = [];
  if (st.matchEnd) {
    lines.push(sgr('1;7', ' 종국 '), '');
    st.matchEnd.forEach((r, i) => lines.push(` ${i + 1}위  ${r.name.padEnd(4)} ${String(r.score).padStart(6)}`));
    lines.push('', sgr('2', ' Enter: 새 대국 · q: 나가기'));
  } else if (!v) {
    lines.push('대국 준비 중…');
  } else {
    const ph = v.phase;
    lines.push(
      sgr('1', `${WIND[v.roundWind - 27]}${v.roundNumber}국 ${v.honba}본장`) +
        `  공탁 ${v.riichiSticks}  남은 패 ${v.tilesLeft}  도라표시 ${v.doraIndicators.map((x) => tile(x)).join(' ')}` +
        sgr('2', `   봇 ${st.botDelayMs}ms (+/-)`),
    );
    lines.push('─'.repeat(Math.min(width(), 80)));
    for (const rel of [3, 2, 1]) {
      const seat = (st.seat + rel) % 4;
      lines.push(seatHeader(v, seat), riverLine(v, seat));
    }
    lines.push('─'.repeat(Math.min(width(), 80)));
    lines.push(seatHeader(v, st.seat), riverLine(v, st.seat));

    // 손패
    const ok = selectable();
    const d = v.drawnTile;
    const hand = handOrder(v)
      .map((x) => {
        const sep = x === d ? '  ' : ' ';
        const look = x === st.cursor && ok.has(x) ? '7;1' : ok.size && !ok.has(x) ? '2' : '';
        return sep + tile(x, look);
      })
      .join('');
    lines.push(` ${hand}  ${v.hand.melds.map(meldText).join(' ')}`);
    lines.push(hintLine());

    // 행동
    if (st.roundEnd) {
      lines.push(...roundEndLines(st.roundEnd));
    } else if (st.menu.length) {
      const what = ph.kind === 'response' ? `${st.names[ph.from]} 의 ${tileText(ph.tile)}: ` : '';
      lines.push(' ' + what + st.menu.map((m, i) => (i === st.menuIdx ? sgr('1;30;103', ` ${m.label} `) : ` ${m.label} `)).join(' '));
      lines.push(sgr('2', '   ←→ 패 · ↑↓ 행동 · Enter 실행 · q 나가기'));
    } else {
      lines.push(sgr('2', ph.kind === 'turn' ? ` ${st.names[ph.seat]} 생각 중…` : ' …'));
    }
  }
  if (!st.roundEnd && !st.matchEnd) {
    lines.push('');
    for (const l of st.log.slice(-5)) lines.push(sgr('2', ` ${l}`));
  }
  if (st.message) lines.push(sgr('1;91', ` ${st.message}`));
  out.write(`${ESC}H` + lines.map((l) => `${l}${ESC}K`).join('\r\n') + `${ESC}J`);
}

// ---------- 세션 ----------

const store = new FileSessionStore(process.env.SESSION_DIR ?? 'logs/sessions');
let session: GameSession | null = null;

function onMsg(msg: ServerMsg): void {
  switch (msg.type) {
    case 'session':
      st.seat = msg.seat;
      st.names = msg.names;
      st.levels = msg.levels;
      st.botDelayMs = msg.botDelayMs;
      break;
    case 'view':
      st.view = msg.view;
      if (msg.view.phase.kind !== 'ended') st.roundEnd = null;
      break;
    case 'ask':
      st.legal = msg.legal;
      st.hints = msg.hints;
      st.menu = buildMenu(msg.legal);
      st.menuIdx = 0;
      st.cursor = null;
      fixCursor();
      break;
    case 'log':
      st.log.push(msg.text);
      if (st.log.length > 50) st.log.shift();
      break;
    case 'roundEnd':
      st.roundEnd = msg.info;
      st.menu = [];
      st.legal = [];
      break;
    case 'matchEnd':
      st.matchEnd = msg.ranking;
      st.roundEnd = null;
      break;
    case 'error':
      st.message = msg.message;
      break;
    default:
      break;
  }
  render();
}

function startSession(s: GameSession): void {
  session?.close();
  Object.assign(st, { view: null, legal: [], hints: [], menu: [], log: [], roundEnd: null, matchEnd: null, message: '' });
  session = s;
  s.attach(onMsg);
}

function newSession(o: Options): GameSession {
  const id = randomUUID();
  return new GameSession(id, {
    seed: o.seed ?? id,
    length: o.length,
    bots: o.bots,
    botDelayMs: o.delay ?? 700,
    onSave: (rec) => store.save(rec),
  });
}

function resumeSession(rec: SavedSession, o: Options): GameSession {
  return new GameSession(rec.id, {
    seed: String(rec.kifu.seed),
    humanSeat: rec.humanSeat,
    botDelayMs: o.delay ?? rec.botDelayMs,
    kifu: rec.kifu,
    onSave: (r) => store.save(r),
  });
}

// ---------- 입력 ----------

function act(action: Action): void {
  st.legal = [];
  st.menu = [];
  st.hints = [];
  session?.handle({ type: 'action', action });
}

function confirm(o: Options): void {
  if (st.matchEnd) {
    startSession(newSession({ ...o, seed: undefined }));
    return;
  }
  if (st.roundEnd) {
    session?.handle({ type: 'next' });
    return;
  }
  const item = currentItem();
  if (!item) return;
  if (item.action) return act(item.action);
  const riichi = item.mode === 'riichi';
  const a = st.legal.find((x) => x.type === 'discard' && x.tile === st.cursor && !!x.riichi === riichi);
  if (a) act(a);
  else st.message = '그 패는 버릴 수 없음';
}

async function quit(code = 0): Promise<never> {
  session?.close();
  out.write(`${ESC}?25h${ESC}?1049l`);
  await store.flush();
  if (code === 0) console.log('저장했어요. npm run play 로 이어서 칠 수 있어요.');
  process.exit(code);
}

function onKey(key: string, o: Options): void {
  st.message = '';
  switch (key) {
    case '\x1b[D': case '\x1bOD': case 'a': case 'h':
      moveCursor(-1);
      break;
    case '\x1b[C': case '\x1bOC': case 'd': case 'l':
      moveCursor(1);
      break;
    case '\x1b[A': case '\x1bOA': case 'w': case 'k':
    case '\x1b[B': case '\x1bOB': case 's': case 'j': {
      if (!st.menu.length) break;
      const up = key.endsWith('A') || key === 'w' || key === 'k';
      st.menuIdx = (st.menuIdx + (up ? -1 : 1) + st.menu.length) % st.menu.length;
      fixCursor();
      break;
    }
    case '\r': case '\n': case ' ':
      confirm(o);
      break;
    case '+': case '=': case '-': case '_': {
      const step = key === '+' || key === '=' ? 250 : -250;
      st.botDelayMs = Math.min(MAX_BOT_DELAY_MS, Math.max(0, st.botDelayMs + step));
      session?.handle({ type: 'config', botDelayMs: st.botDelayMs });
      break;
    }
    case 'q': case 'Q': case '\x03':
      void quit();
      return;
    default:
      return;
  }
  render();
}

// ---------- 시작 ----------

async function main(): Promise<void> {
  const o = parseArgs(process.argv.slice(2));
  if (!process.stdin.isTTY) fail('터미널(TTY)에서 실행해 주세요.');

  const saved = o.fresh ? [] : (await store.loadAll()).filter((r) => !r.ended).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  out.write(`${ESC}?1049h${ESC}?25l${ESC}2J`);
  process.on('uncaughtException', (e) => {
    out.write(`${ESC}?25h${ESC}?1049l`);
    console.error(e);
    process.exit(1);
  });
  process.stdin.setRawMode(true);
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (data: string) => {
    for (const key of data.match(/\x1b[[O][A-D]|\x1b\[[0-9;]*[~A-Za-z]|[\s\S]/g) ?? []) onKey(key, o);
  });
  out.on('resize', render);

  startSession(saved[0] ? resumeSession(saved[0], o) : newSession(o));
  if (saved[0]) st.message = '이전 대국을 이어서 칩니다 (새로 시작: --new)';
  render();
}

void main();
