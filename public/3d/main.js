/**
 * 3D 클라이언트: 1인칭으로 앉아 서버의 봇 3명과 친다.
 * 룰 판정은 전부 서버가 한다. 여기서는 받은 시점(view)을 그리고, 허용된 행동(legal) 중 하나를 돌려보낸다.
 */
import * as THREE from 'three';
import { layoutTable, relOf } from './layout.js';
import { createTableView } from './tableView.js';
import { createEffects } from './effects.js';
import { createRiichiSticks, createRoom } from './room.js';
import { CAST, defOf, loadMe, portraitOf, SEATED } from './characters/index.js';
import { createCharacter, drawPortraits, EYE, prepareFigures } from './characters/rig.js';
import { connect, sessionId } from './connection.js';
import { createLobby } from './lobby.js';
import * as hud from './hud.js';
import { handHelp } from './generated/tools/3d/hints.js';
import { practice } from './generated/tools/3d/practice.js';

// 패 그림을 그리기 전에 글꼴을 받아 둔다. 늦으면 있는 글꼴로 그린다
const fonts = Promise.race([
  document.fonts.load('900 40px "Noto Serif KR"', '一二三四五六七八九萬東南西北白發中').catch(() => {}),
  new Promise((r) => setTimeout(r, 2500)),
]);

// ---------- 화면 ----------

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false; // 그림자는 두 장에 한 번 이하로만 새로 그린다 (아래 매 프레임)
renderer.debug.checkShaderErrors = new URLSearchParams(location.search).has('debug'); // 켜 두면 셰이더마다 멈춰서 확인한다
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const canvas = renderer.domElement;
canvas.tabIndex = 0;
canvas.setAttribute('aria-label', '3D 마작 탁자');
document.body.prepend(canvas);

const scene = new THREE.Scene();
/** 세로 시야각. 폭이 좁은 화면에서는 넓혀서 내 손패 14장이 항상 다 보이게 한다 */
const homeFov = () => 2 * THREE.MathUtils.radToDeg(Math.atan(Math.max(0.61, 0.86 / (innerWidth / innerHeight))));
const camera = new THREE.PerspectiveCamera(homeFov(), 1, 0.1, 60);
camera.rotation.order = 'YXZ';
const HOME = { yaw: 0, pitch: -0.44 };
const look = { ...HOME };      // 바라보려는 방향
const lookNow = { ...HOME };   // 실제 방향 (부드럽게 따라감)

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = homeFov();
  camera.updateProjectionMatrix();
  // 폭이 좁을 때 손패를 더 줄이지 않고 옆자리 얼굴이 보이도록 조금 뒤에 앉힌다.
  const setback = THREE.MathUtils.clamp((1.75 - camera.aspect) * 2.5, 0, 1.35);
  for (const b of bots) if (b.seat !== 2) b.root.position.z = -setback;
}
await prepareFigures(SEATED.map((id) => CAST[id]));
const me = loadMe() ?? { animal: 'owl' };
const myFace = me.animal ? portraitOf(me.animal) : drawPortraits(renderer, [defOf(me)]).me;
const faces = [myFace, ...SEATED.map(portraitOf)];
const names = ['나', ...SEATED.map((id) => id === 'cat' ? '냥봇' : CAST[id].name)];
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

const updateRoom = createRoom(scene);
const setRiichiSticks = createRiichiSticks(scene);
setRiichiSticks([]);
/** 사람은 동물보다 몸이 작아 크게 앉힌다. 맞은편은 멀어서 더 크게. 옆자리는 더 키우면 눈이 왼쪽 위 정보판에 가린다. 순서는 bots 와 같다 */
const PERSON_SIZE = [1.15, 1.75, 1.15];
const bots = SEATED.map((id, i) => createCharacter(CAST[id], i + 1, undefined, CAST[id].figure || CAST[id].paint ? PERSON_SIZE[i] : 1)); // bots[rel - 1]
bots.forEach((b) => scene.add(b.root));
addEventListener('resize', resize);
resize();
await fonts;
const effects = createEffects(scene);
const table = createTableView(scene, {
  onDiscard: (rel, point) => bots[rel - 1]?.reach(point, 0.75),
  onLand(spot, point) {
    if (spot.riichi && !calmMotion.matches && state.view?.phase.kind !== 'ended') effects.land(spot, point);
  },
});

// 첫 화면에서 탁자와 패의 셰이더를 미리 준비한다.
setRiichiSticks([true, true, true, true]);
await renderer.compileAsync(scene, camera).catch(() => {});
renderer.shadowMap.needsUpdate = true;
renderer.render(scene, camera);
setRiichiSticks([]);
document.getElementById('loading').remove();

// ---------- 상태 ----------

const hints = document.getElementById('hints');
hints.checked = localStorage.getItem('majak3d.hints') === '1';
hints.addEventListener('change', () => {
  localStorage.setItem('majak3d.hints', hints.checked ? '1' : '0');
  render();
});

let lesson = null;
const coach = document.getElementById('coach');
const NO_ASK = { ask: null, riichiMode: false, selected: null };
let state = { ...NO_ASK, view: null, last: null, revealed: {} };
const update = (patch, opts) => { state = { ...state, ...patch }; render(opts); };
const tileActions = () => (state.ask?.legal ?? []).filter((a) => a.type === 'discard' && !!a.riichi === state.riichiMode);

function render(opts) {
  const { view, ask, riichiMode, selected, revealed, last } = state;
  if (!view) return;
  const target = lesson ? ask?.legal[0] : null;
  const riichiTiles = new Set(riichiMode ? tileActions().map((a) => a.tile) : []);
  const lift = (id) => {
    if (id !== null && id === selected) return 0.18;
    return riichiTiles.has(id) || target?.tile === id ? 0.09 : 0;
  };
  const callable = ask && view.phase.kind === 'response' ? view.phase.tile : null;
  const same = selected === null ? undefined : selected >> 2;
  table.sync(layoutTable(view, { revealed, lift, callable, last, same }), calmMotion.matches ? { snap: true } : opts);
  const won = view.phase.kind === 'ended' && view.phase.result.type === 'win' ? view.phase.result.wins : [];
  for (const b of bots) {
    const isMe = (s) => s !== null && relOf(s, view.seat) === b.seat;
    b.mood(won.some((w) => isMe(w.winner)) ? 'happy' : won.some((w) => isMe(w.from)) ? 'sad' : null);
  }
  setRiichiSticks([0, 1, 2, 3].map((rel) => view.riichi[(view.seat + rel) % 4]));
  const help = hints.checked || lesson ? handHelp(view, ask, target?.tile ?? selected, riichiMode || !!target?.riichi) : null;
  hud.showInfo(view, names, help?.tenpai);
  hud.showActions(ask, view, names, { act, riichiMode, toggleRiichi: () => update({ riichiMode: !riichiMode, selected: null }) });
  hud.showHelper(help);
}

function act(action) {
  if (!state.ask) return;
  update(NO_ASK);
  if (lesson) advanceLesson();
  else server.act(action);
  canvas.focus({ preventScroll: true });
}

const select = (id) => { if (id !== state.selected) update({ selected: id }); };
function discardSelected() {
  const a = tileActions().find((x) => x.tile === state.selected);
  if (a) act(a);
}

// ---------- 기존 서버가 보내는 공개 정보로 장면 갱신 ----------

const CALLS = { chi: '치! 吃', pon: '퐁! 碰', minkan: '깡! 槓', ankan: '깡! 槓', kakan: '깡! 槓' };
const cry = (seat, word) => seat === 0 ? word : `${names[seat]} ${word}`;
function announce(e) {
  if (e.type === 'discard') state.last = e.tile;
  if (e.type === 'riichi') hud.shout(cry(e.seat, '리치! 立直'));
  if (e.type === 'call') hud.shout(cry(e.seat, CALLS[e.meld.type]));
  if (e.type === 'end') {
    if (e.result.type !== 'win') return hud.shout('유국 流局');
    const wins = e.result.wins;
    if (wins.some((w) => w.from !== null)) shake = 1;
    hud.shout(wins.map((w) => cry(w.winner, w.from === null ? '쯔모! 自摸' : '론! 榮')).join(' '));
  }
}

let resultTimer, serverNames;
function onRoundEnd(info) {
  cancelInput();
  // 유국 사유에 들어 있는 서버의 기본 봇 이름만 좌석에 앉힌 캐릭터에 맞춘다.
  if (info.draw) info.draw = info.draw.replace(/[가-힣]+/g, (name) => names[serverNames.indexOf(name)] ?? name);
  const open = [...info.wins.map((w) => [w.winner, w.hand]), ...info.tenpaiHands.map((t) => [t.seat, t.hand])];
  update({ ...NO_ASK, revealed: Object.fromEntries(open) });
  if (!calmMotion.matches) {
    for (const w of info.wins) effects.win(relOf(w.winner, state.view.seat), w.from === null, w.yaku.some((y) => y.yakuman > 0));
  }
  // 국이 끝나 공개된 손을 보여 준 뒤 결과를 띄운다.
  resultTimer = setTimeout(() => hud.showRoundEnd(info, names, state.view.seat, state.view.doraIndicators, faces, server.next), 1600);
}

function clearTable() {
  clearTimeout(resultTimer);
  cancelInput();
  hud.closeDialog();
  state = { ...NO_ASK, view: null, last: null, revealed: {} };
  effects.reset();
  table.sync([], { snap: true });
  setRiichiSticks([]);
  bots.forEach((b) => b.mood(null));
  Object.assign(look, HOME);
}

const lobby = createLobby({
  names, faces,
  learn() {
    clearTable();
    document.body.dataset.mode = 'practice';
    lesson = practice();
    advanceLesson();
    canvas.focus({ preventScroll: true });
  },
  resume: () => server.resume(),
  play(length, level) {
    const start = () => server.start(length, level);
    if (sessionId()) hud.confirmNew(start);
    else start();
  },
});
function advanceLesson() {
  const { value, done } = lesson.next();
  if (done) {
    update({ ...NO_ASK, view: value, revealed: { 0: value.hand } });
    coach.replaceChildren();
    hud.shout('쯔모! 自摸');
    if (!calmMotion.matches) effects.win(0, true, false);
    resultTimer = setTimeout(() => hud.showPracticeEnd(toLobby), 1200);
    return;
  }
  const { view, action, hints, turn, between } = value;
  const prompt = [
    '올라온 北을 버리세요. 1만, 4만, 5만, 8만 중 하나가 오면 텐파이입니다.',
    '리치를 누르고 發을 버리세요. 5만과 8만을 기다립니다.',
    '기다리던 8만을 뽑았습니다. 쯔모를 누르세요.',
  ];
  if (turn === 2) hud.shout('리치! 立直');
  coach.replaceChildren();
  // 연습도 타패하는 순서대로 보여 준다. 나가면 clearTable에서 예약을 취소한다.
  function show(i) {
    if (!calmMotion.matches && i < between.length) {
      update({ ...NO_ASK, view: between[i] });
      resultTimer = setTimeout(() => show(i + 1), 460);
      return;
    }
    coach.replaceChildren(hud.el('b', '', `첫판 연습  ${turn + 1} / 3`), prompt[turn]);
    update({ ...NO_ASK, view, ask: { legal: [action], hints } }, { snap: turn === 0 });
  }
  show(0);
}

function toLobby() {
  lesson = null;
  coach.replaceChildren();
  document.body.dataset.mode = 'lobby';
  clearTable();
  lobby.show(!!sessionId());
}
document.getElementById('leave').addEventListener('click', toLobby);
lobby.setOnline(false);
lobby.show(!!sessionId());

const server = connect({
  onStatus(ok, text = '연결이 끊겼습니다. 다시 연결하는 중…') {
    const net = document.getElementById('net');
    net.hidden = ok;
    net.textContent = text;
    lobby.setOnline(ok);
    if (document.body.dataset.mode !== 'play') return;
    if (!ok) {
      cancelInput();
      update(NO_ASK);
    } else if (sessionId()) server.resume();
  },
  onMessage(msg) {
    if (lesson) return;
    if (msg.type === 'error') {
      if (msg.message === 'no-session') { toLobby(); hud.shout('하던 판이 남아 있지 않습니다'); }
      else hud.shout(msg.message);
      return;
    }
    if (msg.type === 'session') {
      serverNames = msg.names;
      clearTable();
      document.body.dataset.mode = 'play';
      canvas.focus({ preventScroll: true });
      return;
    }
    if (document.body.dataset.mode !== 'play') return;
    switch (msg.type) {
      case 'event':
        if (msg.event.type === 'start') clearTable();
        else announce(msg.event);
        break;
      case 'view': update({ ...NO_ASK, view: msg.view }, { snap: !state.view }); break;
      case 'ask': update({ ...NO_ASK, ask: msg }); break;
      case 'roundEnd': onRoundEnd(msg.info); break;
      case 'matchEnd': hud.showMatchEnd(msg.ranking.map((r) => ({ ...r, name: names[r.seat] })), toLobby); break;
    }
  },
});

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
}

let press = null;
function cancelInput() { press = null; }
addEventListener('blur', cancelInput);

canvas.addEventListener('pointerdown', (e) => {
  if (press || e.button !== 0) return;
  const tile = tileAt(e), bot = tile === null ? botAt(e) : undefined;
  const mine = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: look.yaw, pitch: look.pitch, mode: 'press', ask: state.ask, tile, bot };
  press = mine;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (press) {
    if (e.pointerId !== press.id) return;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (Math.hypot(dx, dy) > 6) press.mode = 'drag';
    if (press.mode === 'drag') turnHead(press.yaw + dx * 0.003, press.pitch + dy * 0.003);
    return;
  }
  const id = tileAt(e);
  if (e.pointerType !== 'touch') select(id);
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
  if (e.target.closest?.('button, dialog, summary, select, input, a, #helper')) return; // 버튼에 포커스가 있으면 버튼이 처리
  if (e.code === 'Space') { turnHead(HOME.yaw, HOME.pitch); e.preventDefault(); }
  if (e.code === 'Enter') discardSelected();
  if (e.code === 'Escape') { const pass = state.ask?.legal.find((a) => a.type === 'pass'); if (pass) act(pass); }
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
const helper = document.getElementById('helper');
function placePlates() {
  if (!state.view) return;
  const panel = helper.getBoundingClientRect();
  for (const b of bots) {
    const plate = hud.plates[b.seat];
    platePoint.copy(b.headPosition());
    const aside = b.seat === 2;
    platePoint.y -= (aside ? 0.9 : 1.6) * b.size;
    if (aside) platePoint.x -= (camera.aspect < 1 ? 0.75 : 1.9) * b.size;
    platePoint.project(camera);
    const w = plate.offsetWidth / 2 + 8;
    let x = THREE.MathUtils.clamp((platePoint.x + 1) / 2 * innerWidth - (aside ? w : 0), w, innerWidth - w);
    const h = plate.offsetHeight / 2 + 6;
    let y = Math.max(h, (1 - platePoint.y) / 2 * innerHeight);
    if (panel.height && !aside && x - w < panel.right && y + h > panel.top) {
      y = panel.top - h;
      if (b.seat === 3) x = w;
    }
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
  const elapsed = Math.max(0, (now - last) / 1000), dt = Math.min(0.05, elapsed), t = now / 1000;
  last = now;
  table.update(elapsed);
  if (calmMotion.matches) effects.reset();
  else effects.update(Math.min(elapsed, 0.1));
  updateRoom(calmMotion.matches ? 0 : t);
  bots.forEach((b) => b.update(t, dt));
  const f = 1 - Math.exp(-dt * 11);
  lookNow.yaw += (look.yaw - lookNow.yaw) * f;
  lookNow.pitch += (look.pitch - lookNow.pitch) * f;
  camera.rotation.set(lookNow.pitch, lookNow.yaw, 0);
  shake = calmMotion.matches ? 0 : Math.max(0, shake - dt * 2.2);
  if (document.body.dataset.mode === 'lobby') camera.position.set(calmMotion.matches ? 0 : Math.sin(t * 0.16) * 1.6, 4.4, 9.6); // 문가에서 탁자를 바라본다
  else camera.position.set(EYE.x + Math.sin(t * 71) * 0.06 * shake ** 2, EYE.y + Math.sin(t * 1.3) * 0.012 + Math.sin(t * 97) * 0.09 * shake ** 2, EYE.z);
  renderer.shadowMap.needsUpdate = frame++ % pace.shadow === 0;
  renderer.render(scene, camera);
  placePlates();
});
