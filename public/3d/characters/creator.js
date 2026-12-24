/** 내 캐릭터 꾸미기 (/characters.html). 고른 값은 레시피(recipe.js)로 브라우저에 저장하고 게임이 읽는다 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createRoom } from '../room.js';
import { CAST, defOf, loadMe, portraitOf, saveMe } from './index.js';
import { DEFAULT, PRESETS, randomRecipe, TABS } from './recipe.js';
import { createCharacter, drawPortraits, EYE, prepareFigures } from './rig.js';

const $ = (id) => document.getElementById(id);
const START = '시작 모습';
const THUMBS = ['mouth', 'eyes', 'brows', 'hair', 'bangs', 'beard', 'hat', 'glasses', 'earrings', 'mark', 'nose']; // 얼굴 그림으로 고르는 항목

// ---------- 화면 ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), updateRoom = createRoom(scene);
const lamp = new THREE.PointLight(0xfff0dd, 14, 8); // 꾸밀 때 얼굴이 잘 보이게
lamp.position.set(-1.6, 3.2, -2.4);
scene.add(lamp);
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60), controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enablePan: false, minDistance: 2, maxDistance: 11 });
function look(kind) {
  const far = Math.max(1, 0.95 / (innerWidth > 760 ? (innerWidth - 400) / innerHeight : innerWidth / (innerHeight * 0.44)));
  controls.target.set(0, kind === 'body' ? 1.5 : 2.05, -5.6);
  if (kind === 'game') camera.position.copy(EYE);
  else if (kind === 'back') camera.position.set(1.4, 2.8, -9.2);
  else camera.position.set(0, 2.5, -5.6 + (kind === 'body' ? 5.2 : 4.1) * far);
  controls.update();
}
function resize() {
  const wide = innerWidth > 760;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  // 고르는 판에 가려지지 않게 화면 중심을 옮긴다. 폰에서는 위쪽 44% 에 맞춰 그린다
  if (wide) camera.setViewOffset(innerWidth, innerHeight, 200, 0, innerWidth, innerHeight);
  else { const h = innerHeight * 0.44; camera.aspect = innerWidth / h; camera.setViewOffset(innerWidth, h, 0, 0, innerWidth, innerHeight); }
}
addEventListener('resize', resize);
resize();
look('face');

// ---------- 고른 모습 ----------
let me = loadMe() ?? { recipe: PRESETS.fighter.recipe }, bot = null, tab = START;
const past = [], clock = new THREE.Clock();
function seat() {
  if (bot) { scene.remove(bot.root); bot.dispose(); }
  bot = createCharacter(defOf(me), 2, 0);
  scene.add(bot.root);
  bot.update(clock.elapsedTime, 1); // 고개를 바로 제자리로
}
/** 모습을 바꾼다. 슬라이더를 끄는 동안(live)은 되돌리기에 한 번만 남긴다 */
let dragging = false;
function change(next, live = false) {
  if (!dragging) past.push(me);
  dragging = live;
  me = next;
  $('undo').disabled = false;
  seat();
  if (!live) draw();
}
const set = (key, value, live) => change({ recipe: { ...me.recipe, [key]: value } }, live);

// ---------- 고르는 판 ----------
const small = new THREE.WebGLRenderer({ antialias: true }); // 단추 그림용
const faces = new Map();
function faceOf(m) {
  if (m.animal) return portraitOf(m.animal);
  const key = JSON.stringify(m);
  if (!faces.has(key)) {
    if (faces.size > 300) faces.clear();
    faces.set(key, Object.values(drawPortraits(small, [defOf(m)], 144))[0]);
  }
  return faces.get(key);
}
let queue = []; // 단추 그림은 한 장씩 나눠 그려서 화면이 멈추지 않게 한다
function button(label, pressed, act, picture) {
  const b = document.createElement('button');
  b.setAttribute('aria-pressed', pressed);
  b.onclick = act;
  if (picture) {
    b.className = 'tile';
    const hole = document.createElement('i');
    b.append(hole);
    queue.push(() => hole.replaceWith(Object.assign(new Image(), { src: faceOf(picture), alt: '' })));
  }
  b.append(label);
  return b;
}
function group(label, ...children) {
  const f = document.createElement('fieldset'), l = document.createElement('legend'), row = document.createElement('div');
  l.textContent = label;
  row.className = 'row';
  row.append(...children);
  f.append(l, row);
  return f;
}
const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
function field(key, f) {
  const now = me.recipe[key];
  if (f.kind === 'pick') return group(f.label, ...Object.entries(f.choices).map(([v, name]) => button(name, v === now, () => set(key, v), THUMBS.includes(key) && { recipe: { ...me.recipe, [key]: v } })));
  if (f.kind === 'color') return group(f.label, ...[...(f.none ? [null] : []), ...f.colors].map((c, i) => {
    const b = button('', c === now, () => set(key, c));
    b.className = c === null ? 'swatch none' : 'swatch';
    b.setAttribute('aria-label', c === null ? `${f.label} 없음` : `${f.label} ${i + 1}`);
    if (c !== null) b.style.background = hex(c);
    return b;
  }));
  const input = Object.assign(document.createElement('input'), { type: 'range', min: f.min, max: f.max, step: 0.01, value: now });
  input.setAttribute('aria-label', f.label);
  input.oninput = () => set(key, input.valueAsNumber, true);
  input.onchange = () => { dragging = false; };
  return group(f.label, input);
}
let shown = null;
function draw() {
  queue = [];
  if (me.animal) tab = START; // 동물은 부품이 없다
  $('tabs').replaceChildren(...[START, ...Object.keys(TABS)].map((name) => {
    const b = document.createElement('button');
    b.textContent = name;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', name === tab);
    b.onclick = () => { if (me.animal && name !== START) change({ recipe: DEFAULT }); tab = name; draw(); };
    return b;
  }));
  const top = shown === tab ? $('fields').scrollTop : 0, same = (a) => JSON.stringify(a) === JSON.stringify(me);
  $('fields').replaceChildren(...(tab === START ? [
    group('사람 (골라서 마음대로 바꿔요)', ...[...Object.values(PRESETS), { name: '기본', recipe: DEFAULT }].map((p) => button(p.name, same({ recipe: p.recipe }), () => change({ recipe: p.recipe }), { recipe: p.recipe }))),
    group('고정 캐릭터 (모습이 정해져 있어요)', ...Object.values(CAST).filter((c) => !c.paint).map((c) => button(c.name, me.animal === c.id, async () => { await prepareFigures([c]); change({ animal: c.id }); }, { animal: c.id }))),
  ] : Object.entries(TABS[tab]).map(([key, f]) => field(key, f))));
  $('fields').scrollTop = top;
  shown = tab;
}
$('undo').disabled = true;
$('undo').onclick = () => { me = past.pop(); $('undo').disabled = !past.length; dragging = false; seat(); draw(); };
$('dice').onclick = () => change({ recipe: randomRecipe(Math.random) });
$('cancel').onclick = () => { location.href = '3d.html'; };
$('save').onclick = () => { saveMe(me); location.href = '3d.html'; };
for (const [label, act] of [
  ['얼굴', () => look('face')], ['전신', () => look('body')], ['뒤', () => look('back')], ['게임 시점', () => look('game')],
  ['보통', () => { bot.mood(null); bot.gaze = 'away'; bot.tell = false; }], ['기쁨', () => bot.mood('happy')], ['시무룩', () => bot.mood('sad')], ['노려보기', () => { bot.mood(null); bot.gaze = 'watching'; }],
  ['버릇', () => { bot.tell = !bot.tell; }], ['패 버리기', () => bot.reach(new THREE.Vector3(0, 0.1, 0), 0.75)], ['속임수', () => bot.move('cheat', 3)], ['딴짓', () => bot.move('fidget', 3)],
]) $('act').append(Object.assign(document.createElement('button'), { textContent: label, onclick: act }));

await prepareFigures(new URLSearchParams(location.search).has('portraits') ? Object.values(CAST) : [defOf(me)]);
seat();
draw();
if (new URLSearchParams(location.search).has('portraits')) { // 개발용: 모든 초상화를 파일로 내려받는다
  for (const def of Object.values(CAST)) queue.push(() => Object.assign(document.createElement('a'), { href: drawPortraits(small, [def])[def.id], download: `${def.id}.png` }).click());
}
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
  updateRoom(t, dt);
  bot.update(t, dt);
  renderer.render(scene, camera);
  queue.shift()?.();
});
