/** 메인 화면: 내 이름과 기록, 캐릭터 고르기, 이어서 하기 / 새 대국. 뒤로는 3D 도박장이 그대로 보인다 */
import { button, el, LEVEL_NAMES } from './hud.js';

const CHARACTERS = [
  { skill: 'peek', name: '눈치꾼', animal: 'owl', title: '훔쳐보기', text: '상대를 1.5초 꾹 누르면 손패 한 장을 알아낸다. 한 국에 3번. 눈이 빨간 상대에게 들키면 1000점.' },
  { skill: 'swap', name: '타짜', animal: 'raccoon', title: '바꿔치기', text: '내 패 한 장과 상대의 손패 한 장을 바꾼다. 무엇이 올지는 모른다. 한 국에 1번.' },
];
/** 난이도. 무엇이 달라지는지는 서버의 game/level.ts */
const LEVEL_NOTES = {
  easy: '자주 실수하고 수비를 모른다. 버릇이 솔직하고 속임수가 느리다.',
  normal: '가끔 실수하지만 위험하면 접는다. 버릇에 허세가 섞인다.',
  hard: '실수하지 않는다. 버릇을 숨기고 속임수가 빠르다.',
};
const store = (key, value) => localStorage.setItem(`majak3d.${key}`, value);
const stored = (key) => localStorage.getItem(`majak3d.${key}`);

/** 고른 필살기의 동물 */
export const animalOf = (skill) => CHARACTERS.find((c) => c.skill === skill).animal;

/** play(길이, 필살기, 난이도), learn() 첫판 연습, resume(), rename(이름), login() 창 열기, logout(). portraits: 동물별 그림, myFace: 꾸민 내 얼굴 */
export function createLobby({ play, learn, resume, rename, login, logout, portraits, myFace }) {
  const root = document.getElementById('lobby');
  let picked = stored('skill') === 'swap' ? 'swap' : 'peek';

  const name = el('input', 'nickname');
  Object.assign(name, { value: stored('name') ?? '', placeholder: '이름을 지어 주세요', maxLength: 12, autocomplete: 'off', spellcheck: false });
  name.setAttribute('aria-label', '내 이름');
  name.addEventListener('change', () => { name.value = name.value.trim(); store('name', name.value); if (member) rename(name.value); });
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) name.blur(); });
  let member = null;
  const loginButton = button('link', () => (member ? logout() : login()), ''), who = el('div', 'who');
  const face = el('span', 'face'), record = el('div', 'record');

  const image = (src) => { const i = el('img'); i.src = src; i.alt = ''; return i; };
  const portrait = (animal) => image(portraits[animal]);
  const dressUp = el('a', 'link', '내 캐릭터 꾸미기');
  dressUp.href = 'characters.html';
  const showFace = () => face.replaceChildren(myFace ? image(myFace) : portrait(animalOf(picked)));
  const cards = CHARACTERS.map((c) => {
    const input = el('input');
    Object.assign(input, { type: 'radio', name: 'character', checked: c.skill === picked });
    input.addEventListener('change', () => { picked = c.skill; store('skill', picked); showFace(); });
    return el('label', 'card', input, el('span', 'face', portrait(c.animal)), el('b', '', c.name), el('span', 'title', c.title), el('small', '', c.text));
  });
  showFace();

  let level = Object.hasOwn(LEVEL_NAMES, stored('level') ?? '') ? stored('level') : 'normal';
  const note = el('small', '', LEVEL_NOTES[level]);
  note.setAttribute('aria-live', 'polite');
  const levels = el('div', 'levels', ...Object.entries(LEVEL_NAMES).map(([id, text]) => {
    const input = el('input');
    Object.assign(input, { type: 'radio', name: 'level', checked: id === level });
    input.addEventListener('change', () => { level = id; store('level', id); note.textContent = LEVEL_NOTES[id]; });
    return el('label', '', input, text);
  }), note);
  levels.setAttribute('role', 'radiogroup');
  levels.setAttribute('aria-label', '난이도');

  const where = el('small');
  const go = button('go primary', resume, '이어서 하기', where);
  const south = button('go', () => play('south', picked, level), '반장전', el('small', '', '동·남 8국 · 제대로 한 판'));
  const east = button('go', () => play('east', picked, level), '동풍전', el('small', '', '동 4국 · 짧게'));
  const lesson = button('go', learn, '첫판 연습', el('small', '', '마작이 처음이라면 · 5분'));
  root.append(
    el('header', '', el('div', 'neon', '麻雀'), el('h1', '', '뒷골목 마작')),
    el('nav', '', go, levels, south, east, lesson),
    el('section', 'me', face, name, record, who),
    el('section', 'cards', ...cards, el('p', 'fine', '필살기는 12순까지, 초중반에만 쓸 수 있습니다. 이어서 하는 판은 처음 고른 캐릭터와 난이도 그대로입니다.')),
  );

  return {
    /** saved: 하던 판이 있나 */
    show(saved) {
      go.hidden = !saved;
      where.textContent = stored('where') ?? '';
      south.classList.toggle('primary', !saved);
    },
    /** 회원 정보. 로그인하지 않았으면 null */
    setAccount(account) {
      member = account;
      if (account) { name.value = account.name; store('name', account.name); }
      loginButton.textContent = account ? '로그아웃' : '로그인 · 회원 가입';
      who.replaceChildren(el('span', '', account ? `아이디 ${account.loginId}` : '손님'), dressUp, loginButton);
    },
    clearName() { name.value = ''; store('name', ''); },
    setOnline(ok) { for (const b of [go, south, east, lesson]) b.disabled = !ok; },
    /** 전적 요약. null 이면 아직 없거나 못 읽음 */
    setStats(s) {
      record.textContent = s?.matches ? `${s.matches}판 · 평균 ${s.avgRank.toFixed(2)}위 · 1위 ${s.ranks[0]}번` : '아직 끝까지 친 대국이 없습니다';
    },
  };
}
