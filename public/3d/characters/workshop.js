/** 캐릭터 작업실 (/characters.html): 서버의 판 없이 캐릭터의 모습과 공통 동작을 하나씩 눌러 본다 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createRoom } from '../room.js';
import { CAST } from './index.js';
import { createCharacter, drawPortraits, EYE } from './rig.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
const portraits = drawPortraits(renderer, Object.values(CAST));

const scene = new THREE.Scene();
const updateRoom = createRoom(scene);
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60);
const controls = new OrbitControls(camera, renderer.domElement);
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  // 조작판에 가려지지 않게 화면 중심을 옮긴다
  const wide = innerWidth > 640;
  camera.setViewOffset(innerWidth, innerHeight, wide ? -115 : 0, wide ? 0 : innerHeight * 0.225, innerWidth, innerHeight);
}
addEventListener('resize', resize);
resize();

// 고른 캐릭터와 자리는 주소에 남겨서, 파일을 고치고 새로고침해도 그대로다
const saved = new URLSearchParams(location.hash.slice(1));
let id = Object.hasOwn(CAST, saved.get('id') ?? '') ? saved.get('id') : Object.keys(CAST)[0];
let seat = [1, 2, 3].includes(Number(saved.get('seat'))) ? Number(saved.get('seat')) : 2;
let bot = null;

function look(kind) {
  const h = bot.headPosition(), out = new THREE.Vector3(-h.x, 0, -h.z).normalize(); // 탁자 쪽
  const far = Math.max(1, 1.1 / camera.aspect); // 폭이 좁은 화면에서는 물러난다
  controls.target.set(h.x, h.y - 0.5, h.z);
  if (kind === 'game') camera.position.copy(EYE);
  else camera.position.copy(h).addScaledVector(kind === 'back' ? out.negate() : out, (kind === 'back' ? 3.4 : 4.2) * far).add(new THREE.Vector3(0, 0.5, 0));
  controls.update();
}
function sit() {
  if (bot) scene.remove(bot.root);
  bot = createCharacter(CAST[id], seat);
  scene.add(bot.root);
  history.replaceState(null, '', `#id=${id}&seat=${seat}`);
  look('front');
  for (const g of ['mood', 'gaze', 'tell']) mark(g, 0);
}

const mark = (group, i) => [...document.getElementById(group).children].forEach((b, k) => b.setAttribute('aria-pressed', k === i));
/** items: [이름, 누르면 할 일]. keep 이면 누른 것이 켜진 채로 남는다 */
function buttons(group, items, keep = true) {
  document.getElementById(group).append(...items.map(([label, act, image], i) => {
    const b = document.createElement('button');
    if (image) b.append(Object.assign(new Image(), { src: image, alt: '' }));
    b.append(label);
    b.onclick = () => { act(); if (keep) mark(group, i); };
    return b;
  }));
}
buttons('cast', Object.values(CAST).map((c) => [c.name, () => { id = c.id; sit(); }, portraits[c.id]]));
buttons('seat', [['오른쪽', 1], ['맞은편', 2], ['왼쪽', 3]].map(([n, s]) => [n, () => { seat = s; sit(); }]));
buttons('view', [['가까이', () => look('front')], ['게임 시점', () => look('game')], ['뒤', () => look('back')]], false);
buttons('mood', [['보통', null], ['기쁨', 'happy'], ['시무룩', 'sad']].map(([n, m]) => [n, () => bot.mood(m)]));
buttons('gaze', [['딴 데', 'away'], ['돌리는 중', 'turning'], ['나를 봄', 'watching']].map(([n, g]) => [n, () => { bot.gaze = g; }]));
buttons('tell', [['끔', false], ['켬', true]].map(([n, on]) => [n, () => { bot.tell = on; }]));
buttons('hand', [
  ['패 버리기', () => bot.reach(new THREE.Vector3(0, 0.1, 0), 0.75)],
  ['속임수', () => bot.move('cheat', 3)],
  ['딴짓', () => bot.move('fidget', 3)],
], false);
sit();
mark('cast', Object.keys(CAST).indexOf(id));
mark('seat', seat - 1);

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
  updateRoom(t, dt);
  bot.update(t, dt);
  renderer.render(scene, camera);
});
