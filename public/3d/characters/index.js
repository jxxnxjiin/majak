/** 등장인물 목록. 새 동물은 cast/ 에 파일을 만들고 여기에 한 줄씩 더한다 */
import cat from './cast/cat.js';
import chick from './cast/chick.js';
import dog from './cast/dog.js';
import otter from './cast/otter.js';
import yeonhwa from './cast/yeonhwa.js';
import yoyo from './cast/yoyo.js';
import myomyo from './cast/myomyo.js';
import fennec from './cast/fennec.js';
import roze from './cast/roze.js';
import mir from './cast/mir.js';

/** id → 설정 (cast/ 의 파일) */
export const CAST = Object.fromEntries([cat, dog, chick, otter, yeonhwa, yoyo, myomyo, fennec, roze, mir].map((c) => [c.id, c]));

const KEY = 'majak3d.me';
/** 고른 내 모습 { animal }. 고른 적이 없거나 지금은 없는 캐릭터면 null */
export function loadMe() {
  try {
    const me = JSON.parse(localStorage.getItem(KEY));
    if (typeof me?.animal === 'string' && Object.hasOwn(CAST, me.animal)) return { animal: me.animal };
  } catch {}
  return null;
}
export const saveMe = (me) => localStorage.setItem(KEY, JSON.stringify(me));
export const defOf = (me) => CAST[me.animal];

/** 미리 그려 둔 초상화. 게임을 켤 때 그리면 오래 걸린다. 캐릭터를 고치면 /characters.html?portraits 에서 다시 받아 portraits/ 에 넣는다 */
export const portraitOf = (id) => `/3d/characters/portraits/${id}.png`;

/** 탁자에 앉는 순서: 오른쪽, 맞은편, 왼쪽. 시작 화면에서 고르지 않았을 때 앉는다 */
const SEATS = ['yeonhwa', 'yoyo', 'myomyo'];
const SEATS_KEY = 'majak3d.seats';
/** 바라는 자리에서 모르는 이름과 겹친 이름을 빼고 서로 다른 세 명으로 채운다 */
export function seatsFrom(wanted) {
  const list = Array.isArray(wanted) ? wanted : [], out = [];
  for (let i = 0; i < 3; i++) out.push([list[i], SEATS[i], ...SEATS, ...Object.keys(CAST)].find((id) => typeof id === 'string' && Object.hasOwn(CAST, id) && !out.includes(id)));
  return out;
}
/** 자리마다 고른 캐릭터에서 slot 을 id 로 바꾼다. 다른 자리에 있던 캐릭터면 서로 바꿔 앉는다 */
export function choose(picks, slot, id) {
  const next = [...picks], taken = picks.indexOf(id);
  if (taken >= 0) next[taken] = picks[slot];
  next[slot] = id;
  return next;
}
function savedSeats() {
  try { return JSON.parse(localStorage.getItem(SEATS_KEY)); } catch { return null; }
}
export const saveSeats = (ids) => localStorage.setItem(SEATS_KEY, JSON.stringify(ids));
/** 개발용: 주소 뒤에 ?seats=mir,fennec,roze 를 붙이면 고른 것보다 먼저 쓴다 */
export const SEATED = seatsFrom(new URLSearchParams(globalThis.location?.search).get('seats')?.split(',') ?? savedSeats());
