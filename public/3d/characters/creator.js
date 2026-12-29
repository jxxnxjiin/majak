/** 내 캐릭터 꾸미기 (/characters.html). 고른 값은 레시피(recipe.js)로 브라우저에 저장하고 게임이 읽는다 */
import { CAST, defOf, loadMe, portraitOf, saveMe } from './index.js';
import { DEFAULT, PRESETS, randomRecipe, TABS } from './recipe.js';
import { portrait } from './portrait.js';

const $ = (id) => document.getElementById(id);
const START = '시작 모습';
const THUMBS = ['mouth', 'eyes', 'brows', 'hair', 'bangs', 'beard', 'hat', 'glasses', 'earrings', 'mark', 'nose']; // 얼굴 그림으로 고르는 항목

const download = new URLSearchParams(location.search).has('portraits');
const quality = localStorage.getItem('majak3d.quality') || 'low';
let studio, prepareFigures;
if (download || quality !== 'low') {
  try {
    const module = await import('./studio.js');
    studio = module.createStudio(quality);
    prepareFigures = module.prepareFigures;
  } catch (error) {
    console.warn('초상화 미리보기로 전환합니다.', error);
  }
}
const image = new Image();
if (!studio) {
  image.id = 'portrait';
  image.alt = '내 캐릭터 초상화';
  document.body.prepend(image);
  $('act').textContent = 'CPU 미리보기 · 의상과 동작은 3D 모드에서 볼 수 있어요.';
}
let me = loadMe() ?? { recipe: PRESETS.fighter.recipe }, tab = START;
const past = [];
function seat() {
  if (studio) studio.seat(me);
  else image.src = portrait(me);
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
const faces = new Map();
function faceOf(m) {
  if (m.animal) return portraitOf(m.animal);
  const key = JSON.stringify(m);
  if (!faces.has(key)) {
    if (faces.size > 300) faces.clear();
    faces.set(key, studio ? studio.portrait(defOf(m)) : portrait(m));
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
    group('고정 캐릭터 (모습이 정해져 있어요)', ...Object.values(CAST).filter((c) => !c.paint).map((c) => button(c.name, me.animal === c.id, async () => { await prepareFigures?.([c]); change({ animal: c.id }); }, { animal: c.id }))),
  ] : Object.entries(TABS[tab]).map(([key, f]) => field(key, f))));
  $('fields').scrollTop = top;
  if (!studio) for (const fill of queue) fill();
  shown = tab;
}
$('undo').disabled = true;
$('undo').onclick = () => { me = past.pop(); $('undo').disabled = !past.length; dragging = false; seat(); draw(); };
$('dice').onclick = () => change({ recipe: randomRecipe(Math.random) });
$('cancel').onclick = () => { location.href = '3d.html'; };
$('save').onclick = () => { saveMe(me); location.href = '3d.html'; };
if (studio) {
  await prepareFigures(download ? Object.values(CAST) : [defOf(me)]);
  // 첫 모델이 로드되기 전에 표정 단추를 누르면 아직 대상이 없다.
  for (const [label, act] of studio.actions) $('act').append(Object.assign(document.createElement('button'), { textContent: label, onclick: act }));
  studio.start(() => queue.shift()?.());
}
seat();
// 캐릭터가 앉은 뒤에 동작 단추를 보여 준다. 먼저 누르면 움직일 캐릭터가 없다
if (studio) {
  for (const [label, act] of studio.actions) $('act').append(Object.assign(document.createElement('button'), { textContent: label, onclick: act }));
}
draw();
if (studio && download) {
  for (const def of Object.values(CAST)) queue.push(() => Object.assign(document.createElement('a'), { href: studio.portrait(def), download: def.id + '.png' }).click());
}
