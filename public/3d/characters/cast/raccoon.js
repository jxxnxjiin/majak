import { defineCharacter } from '../define.js';

export default defineCharacter({
  id: 'raccoon',
  name: '너구리',
  colors: { fur: 0x8d929b, light: 0xf2f2f0, coat: 0x2f4a3e, tie: 0xe04a3a },
  tell: 'tap',
  hint: '앞발로 탁자를 톡톡 두드리고 있다…',
  face(h, { add, soft, on, ball, mats: { fur, light, dark } }) {
    const mask = soft(0x3a3d45);
    for (const s of [-1, 1]) {
      add(h, ball, fur, [s * 0.5, 0.62, 0.02], [0.23, 0.23, 0.12]);
      add(h, ball, light, [s * 0.5, 0.61, -0.07], [0.14, 0.14, 0.08]);
      add(h, ball, mask, on(s * 0.3, 0.02, -0.05), [0.27, 0.19, 0.09], [0, s * 0.4, -s * 0.35]);
      add(h, ball, light, on(s * 0.3, 0.29, -0.04), [0.2, 0.07, 0.07], [0, s * 0.4, -s * 0.25]);
    }
    add(h, ball, light, on(0, -0.24, -0.02), [0.24, 0.17, 0.18]);
    add(h, ball, dark, on(0, -0.15, 0.15), [0.08, 0.06, 0.05]);
  },
});
