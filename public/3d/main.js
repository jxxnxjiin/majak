/**
 * 3D 클라이언트: 1인칭으로 앉아 서버의 봇 3명과 친다.
 * 룰 판정은 전부 서버가 한다. 여기서는 받은 시점(view)을 그리고, 허용된 행동(legal) 중 하나를 돌려보낸다.
 */
import * as THREE from 'three';
import { layoutTable, relOf } from './layout.js';
import { createTableView } from './tableView.js';
import { createRiichiSticks, createRoom } from './room.js';
import { createCharacter } from './characters.js';
import { connect } from './connection.js';
import { clack, unlockAudio } from './sound.js';
import * as hud from './hud.js';

// ---------- 화면 ----------

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const canvas = renderer.domElement;
canvas.tabIndex = 0;
canvas.setAttribute('aria-label', '3D 마작 탁자');
document.body.prepend(canvas);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 60);
camera.rotation.order = 'YXZ';
const HOME = { yaw: 0, pitch: -0.47 };
const EYE = new THREE.Vector3(0, 3.5, 6.1);
const look = { ...HOME };      // 바라보려는 방향
const lookNow = { ...HOME };   // 실제 방향 (부드럽게 따라감)

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const updateRoom = createRoom(scene);
const setRiichiSticks = createRiichiSticks(scene);
export const bots = [1, 2, 3].map(createCharacter); // bots[rel - 1]
bots.forEach((b) => scene.add(b.root));
export const table = createTableView(scene, {
  onDiscard: (rel, point) => bots[rel - 1]?.reach(point, 0.75),
  onLand: clack,
});

// ---------- 상태 ----------

const NO_ASK = { ask: null, riichiMode: false, selected: null };
export let state = { ...NO_ASK, view: null, tenpai: null, last: null, names: [], revealed: {} };
const update = (patch, opts) => { state = { ...state, ...patch }; render(opts); };

/** 지금 버릴 수 있는 행동들 (리치 모드면 리치 선언만) */
const discards = () => (state.ask?.legal ?? []).filter((a) => a.type === 'discard' && !!a.riichi === state.riichiMode);

function render(opts) {
  const { view, ask, riichiMode, selected, names, revealed, tenpai, last } = state;
  if (!view) return;
  const riichiTiles = new Set(riichiMode ? discards().map((a) => a.tile) : []);
  const lift = (id) => (id !== null && id === selected ? 0.18 : riichiTiles.has(id) ? 0.09 : 0);
  const callable = ask && view.phase.kind === 'response' ? view.phase.tile : null;
  const same = selected === null ? undefined : selected >> 2;
  table.sync(layoutTable(view, { revealed, lift, callable, last, same }), opts);
  setRiichiSticks([0, 1, 2, 3].map((rel) => view.riichi[(view.seat + rel) % 4]));
  hud.showInfo(view, names, tenpai);
  hud.showActions(ask, view, names, { act, riichiMode, toggleRiichi: () => update({ riichiMode: !riichiMode, selected: null }) });
  hud.showHelper({ ask, selected, tenpai, riichiMode });
}

function act(action) {
  if (!state.ask) return;
  update(NO_ASK);
  send({ type: 'action', action });
  canvas.focus({ preventScroll: true });
}

const select = (id) => { if (id !== state.selected) update({ selected: id }); };
function discardSelected() {
  const a = discards().find((x) => x.tile === state.selected);
  if (a) act(a);
}

// ---------- 서버 메시지 ----------

const sameRound = (a, b) => a && ['roundWind', 'roundNumber', 'honba', 'dealer'].every((k) => a[k] === b[k]) && a.tilesLeft >= b.tilesLeft;
const CALLS = { chi: '치!', pon: '퐁!', minkan: '깡!', ankan: '깡!', kakan: '깡!' };

/** 이전 시점과 비교해서 방금 외칠 만한 일이 있었나 */
function announce(prev, next) {
  for (let s = 0; s < 4; s++) {
    if (next.riichi[s] && !prev.riichi[s]) return `${state.names[s]} 리치!`;
    const m = next.melds[s].find((x, i) => x.type !== prev.melds[s][i]?.type);
    if (m) return `${state.names[s]} ${CALLS[m.type]}`;
  }
  if (next.phase.kind !== 'ended' || prev.phase.kind === 'ended') return null;
  const r = next.phase.result;
  if (r.type !== 'win') return '유국';
  return r.wins.map((w) => `${state.names[w.winner]} ${w.from === null ? '쯔모!' : '론!'}`).join(' ');
}

/** 방금 강에 놓인 패. 새로 버린 게 없으면 이전 값 유지 */
function lastDiscard(prev, next) {
  const seat = [0, 1, 2, 3].find((s) => next.discards[s].length > prev.discards[s].length);
  return seat === undefined ? state.last : next.discards[seat].at(-1).tile;
}

function onView({ view, tenpai, tells }) {
  bots.forEach((b) => { b.tell = tells.some((s) => relOf(s, view.seat) === b.seat); });
  const continues = sameRound(state.view, view);
  const text = continues ? announce(state.view, view) : null;
  const last = continues ? lastDiscard(state.view, view) : null;
  update({ view, tenpai, last, revealed: {}, ...NO_ASK }, { snap: !continues });
  if (text) hud.shout(text);
}

const checked = (id) => document.getElementById(id).checked;

function onAsk(ask) {
  const win = ask.legal.find((a) => a.type === 'tsumo' || a.type === 'ron');
  const pass = ask.legal.find((a) => a.type === 'pass');
  if (!win && pass && checked('noCalls')) { send({ type: 'action', action: pass }); return; }
  update({ ...NO_ASK, ask });
  if (win && checked('autoWin')) setTimeout(() => { if (state.ask === ask) act(win); }, 500);
  // 리치 후에 쯔모기리밖에 할 게 없으면 알아서 버린다
  if (ask.legal.length === 1 && state.view.riichi[state.view.seat]) {
    setTimeout(() => { if (state.ask === ask) act(ask.legal[0]); }, 700);
  }
}

let resultTimer;
function onRoundEnd(info) {
  const open = [...info.wins.map((w) => [w.winner, w.hand]), ...info.tenpaiHands.map((t) => [t.seat, t.hand])];
  update({ ...NO_ASK, tenpai: null, revealed: Object.fromEntries(open) });
  // 손패가 펼쳐지는 걸 잠깐 보여준 뒤 결과창
  resultTimer = setTimeout(() => hud.showRoundEnd(info, state.names, state.view.doraIndicators, () => send({ type: 'next' })), 1600);
}

const newGame = (length) => {
  clearTimeout(resultTimer);
  state = { ...state, ...NO_ASK, view: null, revealed: {} };
  // 주소 뒤에 ?seed=abc 를 붙이면 같은 패산으로 다시 칠 수 있다
  const seed = new URLSearchParams(location.search).get('seed');
  send({ type: 'new', length, ...(seed ? { seed } : {}) });
};

const send = connect({
  onStatus: (ok) => { if (!ok) hud.shout('연결이 끊겼습니다. 다시 연결하는 중…'); },
  onNoSession: () => hud.showStart(newGame, false),
  onMessage(msg) {
    switch (msg.type) {
      case 'session':
        clearTimeout(resultTimer);
        state = { ...state, ...NO_ASK, view: null, names: msg.names };
        break;
      case 'view': onView(msg); break;
      case 'ask': onAsk({ legal: msg.legal, hints: msg.hints }); break;
      case 'roundEnd': onRoundEnd(msg.info); break;
      case 'matchEnd': hud.showMatchEnd(msg.ranking, () => hud.showStart(newGame, false)); break;
      case 'error': console.error(msg.message); hud.shout(msg.message); break;
    }
  },
});
document.getElementById('newGame').addEventListener('click', () => hud.showStart(newGame, true));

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
  const legal = new Set(discards().map((a) => a.tile));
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

let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  unlockAudio();
  drag = { x: e.clientX, y: e.clientY, yaw: look.yaw, pitch: look.pitch, moved: false };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 6) drag.moved = true;
    if (drag.moved) turnHead(drag.yaw + dx * 0.003, drag.pitch + dy * 0.003);
    return;
  }
  const id = tileAt(e);
  select(id);
  canvas.style.cursor = id !== null || botAt(e) ? 'pointer' : 'grab';
});
canvas.addEventListener('pointerup', (e) => {
  const click = drag && !drag.moved;
  drag = null;
  if (!click) return;
  const id = tileAt(e);
  if (id !== null) {
    // 터치는 미리 올려 볼 수 없으니 첫 탭은 고르기, 두 번째 탭이 버리기
    const confirmed = e.pointerType !== 'touch' || state.selected === id;
    select(id);
    if (confirmed) discardSelected();
    return;
  }
  const bot = botAt(e);
  if (bot) observe(bot);
});
canvas.addEventListener('pointercancel', () => { drag = null; });

addEventListener('keydown', (e) => {
  unlockAudio();
  if (e.target.closest?.('button, dialog, summary')) return; // 버튼에 포커스가 있으면 버튼이 처리
  if (e.code === 'Space') { turnHead(HOME.yaw, HOME.pitch); e.preventDefault(); }
  if (e.code === 'Enter') discardSelected();
  if (e.code !== 'ArrowLeft' && e.code !== 'ArrowRight') return;
  const legal = new Set(discards().map((a) => a.tile));
  const ids = table.myHand().sort((a, b) => a.spot.x - b.spot.x).map((t) => t.spot.id).filter((id) => legal.has(id));
  if (!ids.length) return;
  const i = ids.indexOf(state.selected), step = e.code === 'ArrowRight' ? 1 : -1;
  select(ids[i < 0 ? (step > 0 ? 0 : ids.length - 1) : (i + step + ids.length) % ids.length]);
});

// ---------- 매 프레임 ----------

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000), t = now / 1000;
  last = now;
  table.update(dt);
  updateRoom(t);
  bots.forEach((b) => b.update(t, dt));
  const f = 1 - Math.exp(-dt * 11);
  lookNow.yaw += (look.yaw - lookNow.yaw) * f;
  lookNow.pitch += (look.pitch - lookNow.pitch) * f;
  camera.rotation.set(lookNow.pitch, lookNow.yaw, 0);
  camera.position.set(EYE.x, EYE.y + Math.sin(t * 1.3) * 0.012, EYE.z);
  renderer.render(scene, camera);
});
