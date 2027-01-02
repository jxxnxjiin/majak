import { defineCharacter } from '../define.js';

export default defineCharacter({
  id: 'mir',
  name: '미르',
  colors: { fur: 0xffd9c8, light: 0xf5efe3, coat: 0x4d7f60, tie: 0xe89a62 },
  figure: 'mir',
  tell: 'shake',
  hint: '차분한 척해도 땋은 고리가 살랑살랑 떨린다…',
  touch: [0.8, 2.25, 4.75], // 땋은 고리
});
