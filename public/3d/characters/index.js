/** 등장인물 목록. 새 캐릭터는 cast/ 에 파일을 만들고 여기에 한 줄씩 더한다 */
import boss from './cast/boss.js';
import cat from './cast/cat.js';
import chick from './cast/chick.js';
import dog from './cast/dog.js';
import fox from './cast/fox.js';
import madam from './cast/madam.js';
import owl from './cast/owl.js';
import raccoon from './cast/raccoon.js';

/** id → 설정 */
export const CAST = Object.fromEntries([cat, dog, chick, owl, raccoon, fox, madam, boss].map((c) => [c.id, c]));

/** 탁자에 앉는 순서: 오른쪽, 맞은편, 왼쪽. 여기만 바꾸면 갈아 끼워진다 */
export const SEATED = ['cat', 'dog', 'chick'];
