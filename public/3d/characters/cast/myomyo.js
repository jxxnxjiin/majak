import { defineCharacter } from '../define.js';

export default defineCharacter({
  id: 'myomyo',
  name: '묘묘',
  colors: { fur: 0xffc2ae, light: 0xead3b5, coat: 0xcba995, tie: 0xa63250 },
  figure: 'myomyo',
  tell: 'tap',
  hint: '궁금한 게 생기면 고양이처럼 탁자를 톡톡 두드린다…',
  touch: [.8, 2.216, 4.346],
});
