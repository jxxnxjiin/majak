import { defineCharacter } from '../define.js';

export default defineCharacter({
  id: 'chick',
  name: '병아리',
  colors: { fur: 0xffd84d, light: 0xffeb9a, coat: 0x3f6b45, tie: 0xff7f50 },
  tell: 'shake',
  hint: '몸을 오들오들 떨고 있다…',
  face(h, { THREE, add, soft, on, ball, mats: { fur } }) {
    const orange = soft(0xff8a2a);
    add(h, new THREE.ConeGeometry(0.16, 0.26, 4), orange, on(0, -0.12, 0.1), [1.25, 1, 0.7], [-Math.PI / 2, 0, 0]);
    for (const s of [-1, 0, 1]) add(h, ball, fur, [s * 0.1, 0.8 - Math.abs(s) * 0.05, 0.05], [0.055, 0.17, 0.055], [0, 0, -s * 0.5]);
  },
});
