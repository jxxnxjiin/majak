import { defineCharacter } from '../define.js';

export default defineCharacter({
  id: 'fennec',
  name: '사막여우',
  colors: { fur: 0xffdccb, light: 0xf3e7da, coat: 0xf3e7da, tie: 0xf2b02c },
  figure: 'fennec',
  tell: 'tap',
  hint: '신이 나면 탁자를 톡톡 두드린다…',
  touch: [0.78, 2.5, 5.0], // 큰 귀
});
