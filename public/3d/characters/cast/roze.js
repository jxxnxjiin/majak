import { defineCharacter } from '../define.js';

export default defineCharacter({
  id: 'roze',
  name: '로제',
  colors: { fur: 0xffdcd0, light: 0xf6e7db, coat: 0x49304a, tie: 0x8f2f4c },
  figure: 'roze',
  tell: 'glance',
  hint: '시치미를 떼면서도 자꾸 제 패를 내려다본다…',
  touch: [0.78, 2.3, 4.8], // 양갈래 머리
});
