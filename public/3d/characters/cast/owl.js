import { defineCharacter } from '../define.js';

export default defineCharacter({
  id: 'owl',
  name: '부엉이',
  colors: { fur: 0x8a6a52, light: 0xf3e2c6, coat: 0x4a3a6a, tie: 0xf2c14e },
  tell: 'glance',
  hint: '자기 패를 자꾸 내려다본다…',
  face(h, { THREE, add, soft, on, ball, mats: { fur, light } }) {
    for (const s of [-1, 1]) {
      add(h, new THREE.ConeGeometry(0.17, 0.42, 8), fur, [s * 0.47, 0.66, 0], [1, 1, 0.7], [0, 0, -s * 0.6]);
      add(h, ball, light, on(s * 0.27, 0.05, -0.05), [0.29, 0.31, 0.1], [0, s * 0.36, 0]);
    }
    add(h, new THREE.ConeGeometry(0.09, 0.22, 4), soft(0xffa630), on(0, -0.12, 0.05), 1, [Math.PI + 0.5, 0, 0]);
  },
});
