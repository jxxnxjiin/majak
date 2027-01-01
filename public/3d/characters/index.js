/** 등장인물 목록. 새 동물은 cast/ 에 파일을 만들고 여기에 한 줄씩 더한다 */
import cat from './cast/cat.js';
import chick from './cast/chick.js';
import dog from './cast/dog.js';
import fox from './cast/fox.js';
import otter from './cast/otter.js';
import owl from './cast/owl.js';
import raccoon from './cast/raccoon.js';
import yeonhwa from './cast/yeonhwa.js';
import yoyo from './cast/yoyo.js';
import myomyo from './cast/myomyo.js';
import fennec from './cast/fennec.js';
import { fromRecipe, normalize, PRESETS } from './recipe.js';

const people = Object.entries(PRESETS).map(([id, p]) => fromRecipe(id, p.name, p.recipe));
/** id → 설정. 동물은 cast/ 의 파일, 사람은 recipe.js 의 레시피 */
export const CAST = Object.fromEntries([cat, dog, chick, owl, raccoon, fox, otter, yeonhwa, yoyo, myomyo, fennec, ...people].map((c) => [c.id, c]));

const KEY = 'majak3d.me';
/** 꾸민 내 모습. 없으면 null. { animal } 이거나 { recipe } */
export function loadMe() {
  try {
    const me = JSON.parse(localStorage.getItem(KEY));
    if (typeof me?.animal === 'string' && Object.hasOwn(CAST, me.animal) && !CAST[me.animal].paint) return { animal: me.animal };
    return me?.recipe ? { recipe: normalize(me.recipe) } : null;
  } catch { return null; }
}
export const saveMe = (me) => localStorage.setItem(KEY, JSON.stringify(me));
export const defOf = (me) => (me.animal ? CAST[me.animal] : fromRecipe('me', '나', me.recipe));

/** 미리 그려 둔 초상화. 게임을 켤 때 그리면 오래 걸린다. 캐릭터를 고치면 /characters.html?portraits 에서 다시 받아 portraits/ 에 넣는다 */
export const portraitOf = (id) => `/3d/characters/portraits/${id}.png`;

/** 탁자에 앉는 순서: 오른쪽, 맞은편, 왼쪽. 여기만 바꾸면 갈아 끼워진다 */
const SEATS = ['cat', 'yoyo', 'yeonhwa'];
/** 개발용: 주소 뒤에 ?seats=cat,fox,chick 을 붙이면 다른 캐릭터를 앉혀 볼 수 있다 */
const tried = new URLSearchParams(globalThis.location?.search).get('seats')?.split(',') ?? [];
export const SEATED = SEATS.map((id, i) => (Object.hasOwn(CAST, tried[i] ?? '') ? tried[i] : id));
