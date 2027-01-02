/** 시작 화면의 캐릭터 고르기. 나와 상대 셋을 한 번에 정한다 */
import { CAST, choose, portraitOf, saveMe, saveSeats } from './characters/index.js';
import { button, closeDialog, el, showDialog } from './hud.js';

const SLOTS = ['나', '오른쪽', '맞은편', '왼쪽'];
const portrait = (id) => Object.assign(el('img'), { src: portraitOf(id), alt: '' });

/** picks: [나, 오른쪽, 맞은편, 왼쪽] 의 캐릭터 이름. slot: 처음에 고를 자리 */
export function pickCharacters(picks, slot) {
  const start = picks.join();
  const slots = el('div', 'slots'), cast = el('div', 'cast');
  const tile = (id, label, pressed, act) => {
    const b = button('pick', act, portrait(id), label);
    b.setAttribute('aria-pressed', pressed);
    return b;
  };
  function draw() {
    slots.replaceChildren(...SLOTS.map((name, i) => tile(picks[i], el('span', '', el('small', '', name), CAST[picks[i]].name), i === slot, () => { slot = i; draw(); slots.children[i].focus(); })));
    cast.replaceChildren(...Object.values(CAST).map(({ id, name }, i) => tile(id, el('span', '', name), id === picks[slot], () => { picks = choose(picks, slot, id); draw(); cast.children[i].focus(); })));
  }
  draw();
  const look = el('a', 'link', '표정과 동작 미리 보기');
  look.href = 'characters.html';
  showDialog(true, el('h2', '', '캐릭터 고르기'), el('p', '', '자리를 누르고 캐릭터를 고르세요. ', look), slots, cast,
    el('div', 'row', button('', closeDialog, '취소'), button('primary', () => {
      if (picks.join() === start) return closeDialog();
      const [me, ...seats] = picks;
      saveMe({ animal: me });
      saveSeats(seats);
      const url = new URL(location.href); // 주소의 시험용 자리가 남아 있으면 고른 것이 가려진다
      url.searchParams.delete('seats');
      if (url.href === location.href) location.reload(); else location.replace(url);
    }, '이대로 앉히기')));
}
