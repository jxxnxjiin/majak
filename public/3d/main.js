/**
 * 3D 클라이언트: 1인칭으로 앉아 서버의 봇 3명과 친다.
 * 룰 판정은 전부 서버가 한다. 여기서는 받은 시점(view)을 그리고, 허용된 행동(legal) 중 하나를 돌려보낸다.
 */
import * as THREE from 'three';
import { layoutTable, relOf } from './layout.js';
import { createTableView } from './tableView.js';
import { createTile, prepareFaces } from './tiles.js';
import { createRiichiSticks, createRoom } from './room.js';
import { CAST, defOf, loadMe, portraitOf, SEATED } from './characters/index.js';
import { createCharacter, drawPortraits, EYE, prepareFigures } from './characters/rig.js';
import { becomePlayer, connect, forgetSession, playerId, sessionId } from './connection.js';
import { animalOf, createLobby } from './lobby.js';
import { createReplay } from './replay.js';
import { createTutorial } from './tutorial.js';
import { cheer, chime, clack, click, drum, gong, say, setVolume, sigh, slam, tick, unlockAudio } from './sound.js';
import * as hud from './hud.js';

// 패 그림을 그리기 전에 글꼴을 받아 둔다. 늦으면 있는 글꼴로 그린다
const fonts = Promise.race([
  document.fonts.load('900 40px "Noto Serif KR"', '一二三四五六七八九萬東南西北白發中').catch(() => {}),
  new Promise((r) => setTimeout(r, 2500)),
]);

// ---------- 화면 ----------

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false; // 그림자는 두 장에 한 번 이하로만 새로 그린다 (아래 매 프레임)
renderer.debug.checkShaderErrors = new URLSearchParams(location.search).has('debug'); // 켜 두면 셰이더마다 멈춰서 확인한다
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const canvas = renderer.domElement;
canvas.tabIndex = 0;
canvas.setAttribute('aria-label', '3D 마작 탁자');
document.body.prepend(canvas);

const scene = new THREE.Scene();
const PEEK_FOV = 30; // 훔쳐보는 동안은 시야가 좁아져 다른 봇이 안 보인다
/** 세로 시야각. 폭이 좁은 화면에서는 넓혀서 내 손패 14장이 항상 다 보이게 한다 */
const homeFov = () => 2 * THREE.MathUtils.radToDeg(Math.atan(Math.max(Math.tan(Math.PI / 6), 0.8 / (innerWidth / innerHeight))));
const camera = new THREE.PerspectiveCamera(homeFov(), 1, 0.1, 60);
camera.rotation.order = 'YXZ';
const HOME = { yaw: 0, pitch: -0.44 };
const OVERHEAD = { yaw: 0, pitch: -1.1 }; // 다시 보기: 위에서 네 명의 패를 다 내려다본다
const homeLook = () => (mode === 'replay' ? OVERHEAD : HOME);
const look = { ...HOME };      // 바라보려는 방향
const lookNow = { ...HOME };   // 실제 방향 (부드럽게 따라감)

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
await prepareFigures(SEATED.map((id) => CAST[id]));
/** 미리 그려 둔 초상화. 그리는 법은 portraitOf 에 있다 */
const portraits = Object.fromEntries(Object.keys(CAST).map((id) => [id, portraitOf(id)]));
const me = loadMe();
const myFace = me && (portraits[me.animal] ?? Object.values(drawPortraits(renderer, [defOf(me)]))[0]); // 꾸민 내 얼굴. 없으면 필살기의 동물
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
resize();

const updateRoom = createRoom(scene);
const setRiichiSticks = createRiichiSticks(scene);
setRiichiSticks([]);
/** 사람은 동물보다 몸이 작아 크게 앉힌다. 맞은편은 멀어서 더 크게. 옆자리는 더 키우면 눈(들킴 신호)이 왼쪽 위 정보판에 가린다. 순서는 bots 와 같다 */
const PERSON_SIZE = [1.15, 1.75, 1.15];
export const bots = SEATED.map((id, i) => createCharacter(CAST[id], i + 1, undefined, CAST[id].figure || CAST[id].paint ? PERSON_SIZE[i] : 1)); // bots[rel - 1]
bots.forEach((b) => scene.add(b.root));
export const table = createTableView(scene, {
  onDiscard: (rel, point) => bots[rel - 1]?.reach(point, 0.75),
  onLand: clack,
});

// 처음 보일 때 멈칫하지 않게, 대국에서 쓸 셰이더를 첫 화면 전에 다 준비한다
await fonts;
prepareFaces(renderer);
const warmTile = createTile(0);
warmTile.userData.frame.visible = true;
scene.add(warmTile);
setRiichiSticks([true, true, true, true]);
await renderer.compileAsync(scene, camera).catch(() => {});
renderer.shadowMap.needsUpdate = true;
renderer.render(scene, camera);
scene.remove(warmTile);
setRiichiSticks([]);
document.getElementById('loading').remove();

// ---------- 상태 ----------

// swap: null 안 쓰는 중 / 'pick' 내줄 패를 고르는 중 / 패 번호 = 바꿀 상대를 고르는 중
/** 대국 중의 입력이 가는 곳. 연습에서는 서버 대신 연습판이 받는다 */
const play = (msg) => { if (mode === 'tutorial') tutorial.handle(msg); else server.turn(msg); };

const NO_ASK = { ask: null, clock: null, riichiMode: false, selected: null, swap: null };
export let state = { ...NO_ASK, view: null, tenpai: null, last: null, names: [], revealed: {}, peek: null, accused: [], history: [], coached: null };
const update = (patch, opts) => { state = { ...state, ...patch }; render(opts); };

/** 지금 패를 눌러서 할 수 있는 행동들: 타패 (리치 모드면 리치 선언만), 바꿔치기 중이면 내줄 패 */
const tileActions = () => (state.ask?.legal ?? []).filter((a) =>
  state.swap !== null ? state.swap === 'pick' && a.type === 'swap' : a.type === 'discard' && !!a.riichi === state.riichiMode);

function render(opts) {
  const { view, ask, riichiMode, selected, names, revealed, tenpai, last } = state;
  if (!view) return;
  const riichiTiles = new Set(riichiMode || state.swap === 'pick' ? tileActions().map((a) => a.tile) : state.coached ? [state.coached] : []);
  const lift = (id) => (id !== null && (id === selected || id === state.swap) ? 0.18 : riichiTiles.has(id) ? 0.09 : 0);
  const callable = ask && view.phase.kind === 'response' ? view.phase.tile : null;
  const same = selected === null ? undefined : selected >> 2;
  table.sync(layoutTable(view, { revealed, lift, callable, last, same }), opts);
  const won = view.phase.kind === 'ended' && view.phase.result.type === 'win' ? view.phase.result.wins : [];
  for (const b of bots) {
    const isMe = (s) => s !== null && relOf(s, view.seat) === b.seat;
    b.mood(won.some((w) => isMe(w.winner)) ? 'happy' : won.some((w) => isMe(w.from)) ? 'sad' : null);
  }
  setRiichiSticks([0, 1, 2, 3].map((rel) => view.riichi[(view.seat + rel) % 4]));
  hud.showInfo(view, names, tenpai, state.peek);
  hud.showActions(ask, view, names, {
    act, riichiMode, swap: state.swap,
    toggleRiichi: () => update({ riichiMode: !riichiMode, swap: null, selected: null }),
    toggleSwap: () => update({ swap: state.swap === null ? 'pick' : null, riichiMode: false, selected: null }),
  });
  hud.showSkill({ skill: state.skill, open: state.skillOpen, peek: state.peek, swapped: state.swapped });
  hud.showHelper({ ask, selected, tenpai, riichiMode });
  for (const b of bots) {
    const seat = (view.seat + b.seat) % 4;
    hud.catchButtons[b.seat].hidden = !state.skillOpen || view.phase.kind === 'ended' || state.accused.some((a) => !a.right || a.seat === seat);
  }
}
hud.catchButtons.forEach((btn, rel) => btn.addEventListener('click', () => {
  play({ type: 'accuse', seat: (state.view.seat + rel) % 4 });
  canvas.focus({ preventScroll: true });
}));

function act(action) {
  if (!state.ask) return;
  update(NO_ASK);
  play({ type: 'action', action });
  canvas.focus({ preventScroll: true });
}

const select = (id) => { if (id !== state.selected) update({ selected: id }); };
function discardSelected() {
  const a = tileActions().find((x) => x.tile === state.selected);
  if (a?.type === 'swap') update({ swap: a.tile, selected: null });
  else if (a) act(a);
}

// ---------- 서버 메시지 ----------

const sameRound = (a, b) => a && ['roundWind', 'roundNumber', 'honba', 'dealer'].every((k) => a[k] === b[k]) && a.tilesLeft >= b.tilesLeft;
const CALLS = { chi: '치! 吃', pon: '퐁! 碰', minkan: '깡! 槓', ankan: '깡! 槓', kakan: '깡! 槓' };
/** 외침 하나: 띄울 글, 외친 자리, 소리 */
const shoutOf = (seat, word, sound) => ({ text: cry(seat, word), voice: [word.split('!')[0], relOf(seat, state.seat)], sound });

/** 내가 외칠 때는 이름 없이 ("나 치!"는 이상하다) */
const cry = (seat, word) => (seat === state.seat ? word : `${state.names[seat]} ${word}`);

/** 이전 시점과 비교해서 방금 외칠 만한 일이 있었나 */
function announce(prev, next) {
  for (let s = 0; s < 4; s++) {
    if (next.riichi[s] && !prev.riichi[s]) return shoutOf(s, '리치! 立直', 'drum');
    const m = next.melds[s].find((x, i) => x.type !== prev.melds[s][i]?.type);
    if (m) return shoutOf(s, CALLS[m.type], 'drum');
  }
  if (next.phase.kind !== 'ended' || prev.phase.kind === 'ended') return null;
  const r = next.phase.result;
  if (r.type !== 'win') return { text: '유국 流局' };
  const [first] = r.wins, one = shoutOf(first.winner, first.from === null ? '쯔모!' : '론!', first.from === null ? 'gong' : 'ron');
  return { ...one, text: r.wins.map((w) => cry(w.winner, w.from === null ? '쯔모! 自摸' : '론! 榮')).join(' ') };
}

/** 방금 강에 놓인 패. 새로 버린 게 없으면 이전 값 유지 */
function lastDiscard(prev, next) {
  const seat = [0, 1, 2, 3].find((s) => next.discards[s].length > prev.discards[s].length);
  return seat === undefined ? state.last : next.discards[seat].at(-1).tile;
}

/** 바꿔치기로 새로 들어온 패 */
function swappedIn(prev, next) {
  return next.hand.concealed.find((t) => !prev.hand.concealed.includes(t)) ?? null;
}

function onView({ view, tenpai, tells, skillOpen, swapped }) {
  bots.forEach((b) => { b.tell = tells.some((s) => relOf(s, view.seat) === b.seat); });
  const continues = sameRound(state.view, view);
  const got = continues && swapped && !state.swapped ? swappedIn(state.view, view) : null;
  const said = !continues ? null : got !== null ? { text: `바꿔치기! ${hud.kindName(got >> 2)}` } : announce(state.view, view);
  const last = continues ? lastDiscard(state.view, view) : null;
  update({ view, tenpai, last, skillOpen, swapped, revealed: {}, ...NO_ASK }, { snap: !continues });
  if (!continues) document.getElementById('skip').checked = false; // 스킵은 그 국까지만
  if (!continues) {
    sendSpeed();
    sendLimit();
    localStorage.setItem('majak3d.where', `${hud.LEVEL_NAMES[state.level]} · ${'東南西北'[view.roundWind - 27]}${view.roundNumber}국 · ${view.scores[view.seat].toLocaleString()}점`); // 메인 화면의 이어서 하기에
  }
  if (said) perform(said);
}

const SOUNDS = { drum, gong, ron: () => { slam(); gong(); }, slam };
/** 외침을 글과 소리와 흔들림으로 */
function perform({ text, voice, sound }) {
  hud.shout(text);
  if (sound === 'ron' || sound === 'slam') shake = 1;
  SOUNDS[sound]?.();
  if (voice) say(...voice);
}

function onPeek(peek) {
  const prev = state.peek;
  update({ peek });
  if (!prev) return;
  if (peek.caughtBy !== null && prev.caughtBy === null) hud.shout(`${state.names[peek.caughtBy]}에게 들켰다! 벌점 1000`);
  else if (peek.seen.length > prev.seen.length) {
    const { seat, tile } = peek.seen.at(-1);
    hud.shout(`${state.names[seat]}의 패: ${hud.kindName(tile >> 2)}`);
  }
}

function onAccused(accused) {
  const added = accused.length > state.accused.length && state.view ? accused.at(-1) : null;
  update({ accused });
  if (!added) return;
  const name = state.names[added.seat];
  if (added.right) {
    const bot = bots[relOf(added.seat, state.seat) - 1];
    bot.move(null);
    bot.mood('sad'); // 다음 장면까지 시무룩
  }
  perform({ text: added.right ? `잡았다! 捕 ${name}의 속임수 +1000` : `헛짚었다! ${name}에게 벌점 1000`, sound: added.right ? 'slam' : 'drum' });
}

const checked = (id) => document.getElementById(id).checked;
// 설정은 다음에 와도 그대로
for (const id of ['sound', 'music']) {
  const slider = document.getElementById(id), saved = localStorage.getItem(`majak3d.volume.${id}`);
  if (saved !== null) slider.value = saved;
  setVolume(id, slider.value / 100);
  slider.addEventListener('input', () => { setVolume(id, slider.value / 100); localStorage.setItem(`majak3d.volume.${id}`, slider.value); });
}
// 어디를 누르든 첫 입력에서 소리를 켠다
for (const type of ['pointerup', 'keydown']) addEventListener(type, () => unlockAudio(), { capture: true });
addEventListener('click', (e) => { if (e.target.closest?.('button, summary, .tag, .card')) click(); }, true);
for (const id of ['autoWin', 'noCalls', 'fast']) {
  const box = document.getElementById(id), saved = localStorage.getItem(`majak3d.${id}`);
  if (saved) box.checked = saved === '1';
  box.addEventListener('change', () => localStorage.setItem(`majak3d.${id}`, box.checked ? '1' : '0'));
}
const timeLimit = document.getElementById('timeLimit');
timeLimit.value = localStorage.getItem('majak3d.timeLimit') ?? 'normal';
if (!timeLimit.value) timeLimit.value = 'normal';
timeLimit.addEventListener('change', () => { localStorage.setItem('majak3d.timeLimit', timeLimit.value); sendLimit(); });

/** 창을 보는 동안에는 시간이 가지 않는다 */
const sendLimit = () => { if (mode === 'play' && state.view) server.config({ timeLimit: document.getElementById('dialog').open ? 'none' : timeLimit.value }); };
document.getElementById('dialog').addEventListener('close', () => sendLimit());

const BOT_DELAY = { normal: 1000, fast: 200 };
let speed = 'normal'; // 서버가 알고 있는 빠르기
function sendSpeed() {
  if (mode !== 'play') return;
  const next = checked('fast') || checked('skip') ? 'fast' : 'normal';
  if (next === speed) return;
  speed = next;
  server.config({ botDelayMs: BOT_DELAY[next] });
}
document.getElementById('fast').addEventListener('change', sendSpeed);
document.getElementById('skip').addEventListener('change', () => { sendSpeed(); if (state.ask) autoAct(state.ask); });

function onAsk({ time, ...ask }) {
  update({ ...NO_ASK, ask, clock: time && { at: performance.now(), ...time } });
  if (!checked('skip')) chime();
  autoAct(ask);
}

/** 설정대로 대신 해 준다: 자동 화료, 울기 안 함, 스킵, 리치 후 쯔모기리 */
function autoAct(ask) {
  const win = ask.legal.find((a) => a.type === 'tsumo' || a.type === 'ron');
  const pass = ask.legal.find((a) => a.type === 'pass');
  const later = (action, ms) => setTimeout(() => { if (state.ask === ask) act(action); }, ms);
  if (win) { if (checked('autoWin')) later(win, 500); return; }
  if (pass) { if (checked('noCalls') || checked('skip')) act(pass); return; }
  if (ask.legal.length === 1 && state.view.riichi[state.view.seat]) { later(ask.legal[0], 700); return; }
  if (!checked('skip')) return;
  const discards = ask.legal.filter((a) => a.type === 'discard' && !a.riichi);
  const drawn = discards.find((a) => a.tile === state.view.drawnTile) ?? discards.at(-1);
  if (drawn) later(drawn, 250);
}

let resultTimer;
function onRoundEnd(info, nextLabel) {
  cancelInput();
  const open = [...info.wins.map((w) => [w.winner, w.hand]), ...info.tenpaiHands.map((t) => [t.seat, t.hand])];
  update({ ...NO_ASK, tenpai: null, revealed: Object.fromEntries(open) });
  // 손패가 펼쳐지는 걸 잠깐 보여준 뒤 결과창
  if (info.wins.some((w) => w.winner === state.seat)) setTimeout(cheer, 700);
  else if (info.wins.some((w) => w.from === state.seat)) setTimeout(sigh, 700);
  resultTimer = setTimeout(() => hud.showRoundEnd(info, state.names, state.seat, state.view.doraIndicators, () => { clearTimeout(resultTimer); play({ type: 'next' }); }, nextLabel), 1600);
}

/** 연결이 끊기거나 판을 넘겼다. 옛 선택이 새 연결로 나가지 않게 비운다. 다시 붙으면 서버가 상태를 새로 보낸다 */
function pause() {
  clearTimeout(resultTimer);
  cancelInput();
  update(NO_ASK);
}

// ---------- 메인 화면 / 대국 / 다시 보기 ----------

/** 'lobby' 메인 화면, 'play' 대국 중, 'replay' 다시 보기, 'tutorial' 첫판 연습. 무엇을 보일지는 style.css 가 data-mode 로 정한다 */
let mode = 'lobby';
function setMode(next) {
  mode = next;
  document.body.dataset.mode = next;
}

/** 결과창에 나올 얼굴 */
const showFaces = (skill) => Object.assign(hud.faces, [myFace ?? portraits[animalOf(skill)], ...SEATED.map((id) => portraits[id])]);

/** 탁자를 치우고 상대를 가만히 앉혀 둔다 */
function clearTable() {
  pause();
  hud.closeDialog();
  state = { ...state, ...NO_ASK, view: null, tenpai: null, last: null, revealed: {}, peek: null, accused: [], history: [], skillOpen: false, swapped: false, coached: null };
  table.sync([], { snap: true });
  setRiichiSticks([]);
  bots.forEach((b) => { b.tell = false; b.gaze = 'away'; b.move(null); b.mood(null); });
  Object.assign(look, homeLook());
}

function toLobby() {
  if (mode === 'play') server.leave();
  replay.close();
  tutorial.close();
  clearInterval(cheating);
  watching = null;
  setMode('lobby');
  clearTable();
  refreshLobby();
}

function refreshLobby() {
  lobby.show(sessionId() !== undefined);
  if (playerId()) server.stats();
  else lobby.setStats(null);
}

const lobby = createLobby({
  portraits,
  myFace,
  rename: (name) => server.rename(name),
  login: () => hud.showLogin((type, loginId, password) => server.signIn(type, loginId, password, localStorage.getItem('majak3d.name') ?? '')),
  logout() {
    becomePlayer(null);
    lobby.clearName();
    lobby.setAccount(null);
    refreshLobby();
  },
  learn: () => server.tutorial(),
  resume: () => server.resume(),
  play(length, skill, level) {
    // 주소 뒤에 ?seed=abc 를 붙이면 같은 패산으로 다시 칠 수 있다
    const seed = new URLSearchParams(location.search).get('seed');
    const start = () => server.start({ length, skill, level, ...(seed ? { seed } : {}) });
    if (sessionId()) hud.confirmNew(start);
    else start();
  },
});

lobby.setAccount(null);
function onAccount({ account, error }) {
  if (error) { if (hud.loginOpen()) hud.loginFailed(error); else console.warn(error); return; }
  if (mode !== 'lobby') return;
  if (account) becomePlayer(account);
  lobby.setAccount(account);
  if (hud.loginOpen() && account) hud.closeDialog();
  refreshLobby();
}

let watching = null; // 보려고 하는 대국 id
const watch = (matchId, round = 0) => { watching = matchId; server.watch(matchId, round); };
const replay = createReplay({
  load: watch,
  show({ view, hands }, step) {
    const prev = step ? state.view : null;
    const said = prev && announce(prev, view);
    update({ view, last: prev && lastDiscard(prev, view), revealed: { ...hands } }, { snap: !step });
    if (said) perform(said);
  },
  finish: (info, next) => hud.showRoundEnd(info, state.names, state.seat, state.view.doraIndicators, next ?? toLobby, next ? '다음 국' : '메인으로'),
});
function onReplay(r) {
  if (!watching) return; // 그 사이 나갔다
  if (!r) { hud.shout('이 대국은 다시 볼 수 없습니다'); if (mode !== 'replay') watching = null; return; }
  if (r.matchId !== watching) return;
  setMode('replay');
  clearTable();
  showFaces(r.skill);
  state = { ...state, seat: r.seat, names: r.names };
  replay.open(r);
}

let cheating; // 연습에서 속임수 동작을 되풀이하는 타이머
const tutorial = createTutorial({
  show(f, first) {
    const prev = first ? null : state.view, said = prev && prev !== f.view && announce(prev, f.view);
    const { want } = f, aside = want?.type === 'accuse' || want?.type === 'peek';
    if (first) { clearTimeout(resultTimer); state = { ...state, peek: null, accused: [] }; }
    bots.forEach((b) => { b.tell = f.tells.some((s) => relOf(s, f.view.seat) === b.seat); b.move(null); });
    update({
      ...NO_ASK, view: f.view, tenpai: f.tenpai, revealed: {}, skillOpen: aside, last: prev && lastDiscard(prev, f.view),
      ask: f.legal.length ? { legal: f.legal, hints: f.hints } : null, coached: want?.type === 'discard' && !want.riichi ? want.tile : null,
    }, { snap: first });
    clearInterval(cheating);
    if (want?.type === 'accuse') { // 잡을 때까지 실제와 같은 빠르기로 되풀이한다
      const again = () => bots[relOf(want.seat, state.seat) - 1].move('cheat', 3);
      again();
      cheating = setInterval(again, 3200);
    }
    if (said) perform(said);
  },
  peek: onPeek,
  caught(seat) { clearInterval(cheating); onAccused([{ seat, right: true }]); },
  end: onRoundEnd,
  finish: () => { toLobby(); hud.showLearned(); },
});
function onTutorial(lessons) {
  if (mode !== 'lobby') return;
  setMode('tutorial');
  clearTable();
  showFaces('peek');
  state = { ...state, seat: 0, skill: 'peek', names: lessons[0].names };
  tutorial.open(lessons);
}

const server = connect({
  onStatus: (ok) => { document.getElementById('net').hidden = ok; lobby.setOnline(ok); if (!ok && mode === 'play') pause(); },
  onOpen() {
    if (mode === 'lobby') refreshLobby();
    if (mode === 'lobby') server.me();
    else if (mode === 'play' && sessionId()) server.resume();
  },
  onMessage(msg) {
    // 나온 뒤에 도착한 대국 소식은 버린다
    if (mode !== 'play' && !['session', 'stats', 'replay', 'tutorial', 'account', 'error'].includes(msg.type)) return;
    switch (msg.type) {
      case 'session':
        setMode('play');
        clearTimeout(resultTimer);
        cancelInput();
        hud.closeDialog(); // 다시 접속했을 때 남아 있던 지난 국 결과창
        showFaces(msg.skill);
        state = { ...state, ...NO_ASK, view: null, peek: null, accused: [], swapped: false, skill: msg.skill, level: msg.level, seat: msg.seat, names: msg.names };
        speed = msg.botDelayMs === BOT_DELAY.fast ? 'fast' : 'normal';
        break;
      case 'view': onView(msg); break;
      case 'gaze': bots.forEach((b) => { b.gaze = msg.gaze.find((g) => relOf(g.seat, state.seat) === b.seat).gaze; }); break;
      case 'peek': onPeek(msg); break;
      case 'move': bots[relOf(msg.seat, state.seat) - 1].move(msg.move, msg.ms / 1000); break;
      case 'accused': onAccused(msg.accused); break;
      case 'ask': onAsk({ legal: msg.legal, hints: msg.hints, time: msg.time }); break;
      case 'roundEnd': onRoundEnd(msg.info); break;
      case 'history': state = { ...state, history: msg.rounds }; break;
      case 'stats': lobby.setStats(msg.stats); hud.fillStats(msg.stats); break;
      case 'account': onAccount(msg); break;
      case 'tutorial': onTutorial(msg.lessons); break;
      case 'replay': onReplay(msg.replay); break;
      case 'matchEnd': forgetSession(); hud.showMatchEnd(msg.ranking, toLobby); break;
      case 'error':
        if (msg.message === 'no-session') { toLobby(); hud.shout('하던 판이 남아 있지 않습니다'); break; }
        if (msg.message === 'server-full') { hud.showServerFull(() => location.reload()); break; }
        if (msg.message === 'load-failed') { hud.showLoadFailed(() => location.reload()); break; }
        if (msg.message === 'taken-over') { pause(); hud.showTakenOver(() => location.reload()); break; }
        console.error(msg.message); hud.shout(msg.message); break;
    }
  },
});
document.getElementById('leave').addEventListener('click', toLobby);
document.getElementById('scores').addEventListener('click', () => { cancelInput(); hud.showScores(state.history, state.names, state.seat); sendLimit(); });
document.getElementById('guide').addEventListener('click', () => { cancelInput(); hud.showGuide(); sendLimit(); });
document.getElementById('stats').addEventListener('click', () => { hud.showStats(watch); server.stats(); });
// 처음 온 사람에게는 연습부터 권한다
if (!localStorage.getItem('majak3d.guided')) { localStorage.setItem('majak3d.guided', '1'); hud.showWelcome(() => server.tutorial()); }

// ---------- 입력 ----------

const ray = new THREE.Raycaster();
/** 마우스 아래에 있는 물체의 번호. 없으면 -1 */
function hit(e, objects) {
  ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera);
  const found = ray.intersectObjects(objects, true)[0]?.object;
  return objects.findIndex((o) => { let p = found; while (p && p !== o) p = p.parent; return !!p; });
}

/** 마우스 아래의, 지금 버릴 수 있는 내 패 */
function tileAt(e) {
  const legal = new Set(tileActions().map((a) => a.tile));
  if (!legal.size) return null;
  const hand = table.myHand();
  const id = hand[hit(e, hand.map((t) => t.mesh))]?.spot.id;
  return legal.has(id) ? id : null;
}
const botAt = (e) => bots[hit(e, bots.map((b) => b.root))];

function turnHead(yaw, pitch) {
  look.yaw = THREE.MathUtils.clamp(yaw, -1.7, 1.7);
  look.pitch = THREE.MathUtils.clamp(pitch, -1.1, 0.5);
}

function observe(bot) {
  const d = bot.headPosition().sub(camera.position);
  turnHead(Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z)) - 0.12);
  if (!state.view) return;
  const seat = (state.view.seat + bot.seat) % 4;
  const riichi = state.view.riichi[seat];
  hud.shout(`${state.names[seat]}: ${riichi ? '리치를 걸고 이쪽을 노려본다' : bot.tell ? bot.hint : '별다른 낌새가 없다'}`);
}

// 상대를 꾹 누르고 있으면(또는 숫자 키 1 2 3) 훔쳐본다. 성공/들킴 판정은 서버가 한다.
// 입력은 한 번에 하나만: 누르고 있는 포인터(press)나 키(peekKey)가 있으면 다른 입력은 무시한다.
let press = null, peekKey = null, lookBefore = null; // lookBefore: 훔쳐보기 전에 보던 방향 (null = 안 보는 중)

function startPeek(bot) {
  if (!state.view || !state.peek || state.skill !== 'peek') return;
  if (!state.skillOpen) { hud.shout('후반에는 필살기를 쓸 수 없다'); return; }
  if (state.peek.caughtBy !== null || !state.peek.peeksLeft) { hud.shout('이번 국에는 더 훔쳐볼 수 없다'); return; }
  lookBefore = { ...look };
  const d = new THREE.Vector3(0, 0.7, 3.7).applyEuler(bot.root.rotation).sub(camera.position);
  turnHead(Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z)));
  play({ type: 'peek', seat: (state.view.seat + bot.seat) % 4 });
}
function endPeek() {
  if (!lookBefore) return;
  play({ type: 'peekStop' });
  turnHead(lookBefore.yaw, lookBefore.pitch);
  lookBefore = null;
}
/** 누르고 있던 것을 모두 없던 일로 */
function cancelInput() {
  clearTimeout(press?.timer);
  press = null;
  peekKey = null;
  endPeek();
}
const PEEK_KEYS = { Digit1: 3, Digit2: 2, Digit3: 1 }; // 왼쪽, 맞은편, 오른쪽
addEventListener('keyup', (e) => { if (e.code === peekKey) cancelInput(); });
addEventListener('blur', cancelInput);

canvas.addEventListener('pointerdown', (e) => {
  if (press || peekKey || e.button !== 0) return;
  const tile = tileAt(e), bot = tile === null ? botAt(e) : undefined;
  const mine = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: look.yaw, pitch: look.pitch, mode: 'press', ask: state.ask, tile, bot };
  if (bot) mine.timer = setTimeout(() => { if (press === mine && mine.mode === 'press') { mine.mode = 'peek'; startPeek(bot); } }, 300);
  press = mine;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (press) {
    if (e.pointerId !== press.id || press.mode === 'peek') return; // 훔쳐보는 중엔 손이 조금 흔들려도 그대로
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (Math.hypot(dx, dy) > 6) press.mode = 'drag';
    if (press.mode === 'drag') turnHead(press.yaw + dx * 0.003, press.pitch + dy * 0.003);
    return;
  }
  const id = tileAt(e);
  select(id);
  canvas.style.cursor = id !== null || botAt(e) ? 'pointer' : 'grab';
});
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerId !== press?.id) return;
  const { mode, tile, bot, ask } = press;
  cancelInput();
  if (mode !== 'press') return;
  if (tile !== null) {
    // 누르는 사이에 차례가 바뀌었거나 다른 패에서 뗐으면 무효
    if (state.ask !== ask || tileAt(e) !== tile) return;
    // 터치는 미리 올려 볼 수 없으니 첫 탭은 고르기, 두 번째 탭이 버리기
    const confirmed = e.pointerType !== 'touch' || state.selected === tile;
    select(tile);
    if (confirmed) discardSelected();
  } else if (bot) observe(bot);
});
for (const type of ['pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, (e) => { if (e.pointerId === press?.id) cancelInput(); });
}
canvas.addEventListener('contextmenu', (e) => e.preventDefault()); // 터치로 꾹 누를 때 메뉴가 뜨지 않게

addEventListener('keydown', (e) => {
  if (e.target.closest?.('button, dialog, summary, select, input')) return; // 버튼에 포커스가 있으면 버튼이 처리
  if (e.code === 'Space' && !lookBefore) { turnHead(homeLook().yaw, homeLook().pitch); e.preventDefault(); }
  if (e.code === 'Enter') discardSelected();
  if (e.code === 'Escape') { const pass = state.ask?.legal.find((a) => a.type === 'pass'); if (pass) act(pass); }
  if (PEEK_KEYS[e.code] && !e.repeat && !peekKey && !press) { peekKey = e.code; startPeek(bots[PEEK_KEYS[e.code] - 1]); }
  if (e.code !== 'ArrowLeft' && e.code !== 'ArrowRight') return;
  const legal = new Set(tileActions().map((a) => a.tile));
  const ids = table.myHand().sort((a, b) => a.spot.x - b.spot.x).map((t) => t.spot.id).filter((id) => legal.has(id));
  if (!ids.length) return;
  const i = ids.indexOf(state.selected), step = e.code === 'ArrowRight' ? 1 : -1;
  select(ids[i < 0 ? (step > 0 ? 0 : ids.length - 1) : (i + step + ids.length) % ids.length]);
});

// ---------- 매 프레임 ----------

/** 상대 명패를 가슴 앞에 붙인다. 맞은편은 몸이 작게 보여 손동작을 가리므로 옆에 둔다. 화면 밖으로는 나가지 않게, 등 뒤에 있으면 숨김 */
const platePoint = new THREE.Vector3();
function placePlates() {
  for (const b of bots) {
    const plate = hud.plates[b.seat];
    platePoint.copy(b.headPosition());
    const aside = b.seat === 2;
    platePoint.y -= (aside ? 0.9 : 1.6) * b.size;
    if (aside) platePoint.x -= 1.9 * b.size; // 손을 들어 올렸을 때의 팔꿈치까지
    platePoint.project(camera);
    const w = plate.offsetWidth / 2 + 8;
    const x = THREE.MathUtils.clamp((platePoint.x + 1) / 2 * innerWidth - (aside ? w : 0), w, innerWidth - w);
    const y = Math.max(plate.offsetHeight / 2 + 6, (1 - platePoint.y) / 2 * innerHeight);
    plate.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    plate.style.visibility = platePoint.z < 1 && Math.abs(platePoint.x) < 1.25 ? '' : 'hidden';
  }
}

const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');
let shake = 0; // 탁자를 내리친 뒤 화면이 흔들리는 정도 (1 → 0)
let last = performance.now(), frame = 0;

/**
 * 느린 기기에서는 그림자를 덜 자주 그린다 (두 장에 한 번 → 네 장 → 여덟 장).
 * 해상도는 낮추지 않는다. 남이 버린 패를 알아볼 수 없게 된다. 1초 평균이 두 번 이어서 초당 40장을 밑돌 때만 바꾼다.
 */
const pace = { sum: 0, count: 0, slow: 0, shadow: 2 };
function keepPace(ms) {
  if (ms > 250) return; // 다른 탭에 다녀온 것
  pace.sum += ms;
  pace.count++;
  if (pace.sum < 1000) return;
  pace.slow = pace.sum / pace.count > 25 ? pace.slow + 1 : 0;
  pace.sum = pace.count = 0;
  if (pace.slow < 2 || pace.shadow >= 8) return;
  pace.slow = 0;
  pace.shadow *= 2;
}
renderer.setAnimationLoop((now) => {
  keepPace(now - last);
  const dt = Math.min(0.05, (now - last) / 1000), t = now / 1000;
  last = now;
  table.update(dt);
  updateRoom(t);
  bots.forEach((b) => b.update(t, dt));
  const f = 1 - Math.exp(-dt * 11);
  lookNow.yaw += (look.yaw - lookNow.yaw) * f;
  lookNow.pitch += (look.pitch - lookNow.pitch) * f;
  const fov = state.peek?.target != null ? PEEK_FOV : homeFov();
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov += (fov - camera.fov) * f;
    camera.updateProjectionMatrix();
  }
  camera.rotation.set(lookNow.pitch, lookNow.yaw, 0);
  shake = calmMotion.matches ? 0 : Math.max(0, shake - dt * 2.2);
  if (mode === 'replay') camera.position.set(0, 8.4, 6.1);
  else if (mode === 'lobby') camera.position.set(Math.sin(t * 0.16) * 1.6, 4.4, 9.6); // 문가에서 탁자를 바라본다
  else camera.position.set(EYE.x + Math.sin(t * 71) * 0.06 * shake ** 2, EYE.y + Math.sin(t * 1.3) * 0.012 + Math.sin(t * 97) * 0.09 * shake ** 2, EYE.z);
  if (hud.showClock(state.clock, now)) tick();
  renderer.shadowMap.needsUpdate = frame++ % pace.shadow === 0;
  renderer.render(scene, camera);
  placePlates();
});
