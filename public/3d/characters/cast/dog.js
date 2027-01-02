import { defineCharacter } from '../define.js';

export default defineCharacter({
  id: 'dog',
  name: '강아지',
  colors: { fur: 0xc98f5a, light: 0xfff4e4, coat: 0x7a3030, tie: 0xf2c14e },
  tell: 'glance',
  hint: '자기 패를 자꾸 내려다본다…',
  face(h, { add, soft, on, ball, mats: { light, dark } }) {
    const brown = soft(0x7d4f2c);
    for (const s of [-1, 1]) add(h, ball, brown, [s * 0.74, 0.12, 0], [0.17, 0.46, 0.27], [0, 0, s * 0.28]);
    add(h, ball, brown, on(0.27, 0.12, -0.05), [0.24, 0.26, 0.09], [0, -0.35, 0]);
    add(h, ball, light, on(0, -0.22, -0.02), [0.3, 0.23, 0.22]);
    add(h, ball, dark, on(0, -0.1, 0.2), [0.1, 0.07, 0.06]);
    add(h, ball, soft(0xf27d8a), on(0, -0.42, 0.06), [0.08, 0.13, 0.04], [0.3, 0, 0]);
  },
});
