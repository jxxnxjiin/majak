/** 내 캐릭터 고르기 (/characters.html). 고른 이름을 브라우저에 저장하고 게임이 읽는다 */
import { CAST, defOf, loadMe, portraitOf, saveMe } from './index.js';

const $ = (id) => document.getElementById(id);
const download = new URLSearchParams(location.search).has('portraits');
const quality = localStorage.getItem('majak3d.quality') || 'medium';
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
let me = loadMe() ?? { animal: 'cat' };
function seat() {
  if (studio) studio.seat(me);
  else image.src = portraitOf(me.animal);
}

const tiles = Object.values(CAST).map(({ id, name }) => {
  const b = document.createElement('button');
  b.className = 'tile';
  b.append(Object.assign(new Image(), { src: portraitOf(id), alt: '' }), name);
  b.onclick = async () => {
    me = { animal: id };
    mark();
    await prepareFigures?.([CAST[id]]);
    if (me.animal === id) seat(); // 모델을 받는 사이에 다른 캐릭터를 골랐으면 그쪽을 따른다
  };
  return [id, b];
});
const mark = () => { for (const [id, b] of tiles) b.setAttribute('aria-pressed', id === me.animal); };
$('fields').append(...tiles.map(([, b]) => b));
$('cancel').onclick = () => { location.href = '3d.html'; };
$('save').onclick = () => { saveMe(me); location.href = '3d.html'; };
mark();

const queue = []; // 초상화는 한 장씩 나눠 그려서 화면이 멈추지 않게 한다
if (studio) {
  await prepareFigures(download ? Object.values(CAST) : [defOf(me)]);
  // 첫 모델이 로드되기 전에 표정 단추를 누르면 아직 대상이 없다.
  for (const [label, act] of studio.actions) $('act').append(Object.assign(document.createElement('button'), { textContent: label, onclick: act }));
  studio.start(() => queue.shift()?.());
}
seat();
if (studio && download) {
  for (const def of Object.values(CAST)) queue.push(() => Object.assign(document.createElement('a'), { href: studio.portrait(def), download: def.id + '.png' }).click());
}
