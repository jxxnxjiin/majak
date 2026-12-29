import { defineCharacter } from '../define.js';

export default defineCharacter({
  id: 'cat',
  name: '고양이',
  colors: { fur: 0xf0a04b, light: 0xfff1dc, coat: 0x34506e, tie: 0xe04a3a },
  tell: 'tap',
  hint: '앞발로 탁자를 톡톡 두드리고 있다…',
  face(h, { THREE, add, soft, on, ball, mats: { fur, light, pink } }) {
    const ear = new THREE.ConeGeometry(0.27, 0.46, 4);
    for (const s of [-1, 1]) {
      add(h, ear, fur, [s * 0.44, 0.68, 0.02], [1, 1, 0.6], [0, 0, -s * 0.38]);
      add(h, ear, pink, [s * 0.43, 0.66, -0.09], [0.6, 0.66, 0.4], [0, 0, -s * 0.38]);
      for (const y of [-0.12, -0.22]) add(h, new THREE.CylinderGeometry(0.008, 0.008, 0.5), light, [s * 0.68, y, -0.5], 1, [0, s * 0.5, Math.PI / 2 + s * (y + 0.17) * 3]);
      add(h, ball, light, on(s * 0.11, -0.22), [0.16, 0.12, 0.1]);
    }
    for (const x of [-0.17, 0, 0.17]) add(h, ball, soft(0xc26f25), on(x, 0.58 - Math.abs(x) * 0.3, -0.01), [0.035, 0.13, 0.04], [0.8, 0, 0]);
    add(h, ball, pink, on(0, -0.13, 0.07), [0.055, 0.04, 0.04]);
  },
});
