import { defineCharacter } from '../define.js';

export default defineCharacter({
  id: 'rose',
  name: '로제',
  colors: { fur: 0xffdfd6, light: 0xfff7ed, coat: 0xd0798c, tie: 0x95beef },
  figure: 'rose',
  tell: 'glance',
  hint: '새침하게 고개를 숙여 자기 패를 살핀다…',
  touch: [.815, 1.972, 4.39],
});
