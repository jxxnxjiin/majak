/** 메인 화면. 고른 모습과 상대의 초상화는 대국 결과에도 쓴다. */
import { button, el } from './hud.js';
import { pickCharacters } from './picker.js';

export function createLobby({ play, resume, learn, faces, names, picks }) {
  const root = document.getElementById('lobby');
  const face = (i) => el('span', 'face', Object.assign(el('img'), { src: faces[i], alt: '' }));
  const edit = button('link', () => pickCharacters(picks, 0), '캐릭터 고르기');
  const options = { easy: '쉬움', normal: '보통', hard: '어려움' };
  const saved = localStorage.getItem('majak3d.level');
  let level = Object.hasOwn(options, saved) ? saved : 'normal';
  const levels = el('div', 'levels', ...Object.entries(options).map(([id, text]) => {
    const input = Object.assign(el('input'), { type: 'radio', name: 'level', checked: id === level });
    input.addEventListener('change', () => { level = id; localStorage.setItem('majak3d.level', id); });
    return el('label', '', input, text);
  }));
  levels.setAttribute('role', 'radiogroup');
  levels.setAttribute('aria-label', '봇 난이도');
  const go = button('go primary', resume, '이어서 하기');
  const south = button('go', () => play('south', level), '반장전', el('small', '', '동·남 8국'));
  const east = button('go', () => play('east', level), '동풍전', el('small', '', '동 4국'));
  const link = (text, href) => Object.assign(el('a', 'link', text), { href, target: '_blank', rel: 'noopener' });
  // 저작자 표시 조건(CC BY 4.0). 지우면 안 된다
  const credit = el('p', 'fine credit', '연화, 요요, 묘묘, 사막여우, 로제, 미르의 얼굴과 손은 toyxyz의 ', link('Anime Character AI Guide', 'https://github.com/toyxyz/Anime-Character-AI-Guide'),
    ' 기본 메시를 고쳐 만들었습니다 (', link('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/deed.ko'), ').');
  root.append(
    el('header', '', el('div', 'neon', '麻雀'), el('h1', '', document.getElementById('theme').selectedOptions[0].textContent + ' 마작')),
    el('nav', '', go, levels, south, east,
      button('go', learn, '첫판 연습', el('small', '', '리치와 쯔모 · 3단계'))),
    el('section', 'me', face(0), el('b', '', '나'), edit),
    el('section', 'cards', ...[1, 2, 3].map((i) => button('card', () => pickCharacters(picks, i), face(i), el('b', '', names[i]), el('small', '', '바꾸기'))),
      el('p', 'fine', '패를 클릭하거나 방향키로 고른 뒤 Enter를 누르세요. 터치 화면에서는 두 번 누르면 버립니다.'),
      el('p', 'fine', '화면을 드래그하거나 상대를 눌러 둘러보세요. 스페이스바를 누르면 정면을 봅니다.'),
      credit),
  );
  return {
    show(saved) {
      go.hidden = !saved;
      south.classList.toggle('primary', !saved);
    },
    setOnline(ok) { for (const b of [go, south, east]) b.disabled = !ok; },
  };
}
