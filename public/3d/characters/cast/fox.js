import { defineCharacter } from '../define.js';

export default defineCharacter({
  id: 'fox',
  name: '여우',
  colors: { fur: 0xe2622b, light: 0xfff3e2, coat: 0x2b2d42, tie: 0x3fa796 },
  tell: 'glance',
  hint: '자기 패를 자꾸 내려다본다…',
  eyes: { gap: 0.27, height: 0.08, size: 0.9 },
  face(h, { THREE, add, on, ball, mats: { fur, light, dark } }) {
    const ear = new THREE.ConeGeometry(0.27, 0.62, 4);
    for (const s of [-1, 1]) {
      add(h, ear, fur, [s * 0.46, 0.74, 0.02], [1, 1, 0.55], [0, 0, -s * 0.3]);
      add(h, ear, dark, [s * 0.45, 0.7, -0.09], [0.55, 0.62, 0.35], [0, 0, -s * 0.3]);
      add(h, ball, light, on(s * 0.3, -0.27, -0.09), [0.33, 0.24, 0.13], [-0.35, s * 0.42, s * 0.35]); // 하얀 볼
    }
    add(h, ball, light, on(0, -0.2, -0.04), [0.2, 0.15, 0.3]); // 뾰족한 주둥이
    add(h, ball, dark, on(0, -0.15, 0.23), [0.075, 0.06, 0.06]);
  },
  // 나비넥타이 대신 목도리
  outfit(body, { THREE, add, mats }) {
    add(body, new THREE.TorusGeometry(0.46, 0.15, 12, 28), mats.tie, [0, 1.12, -0.1], [1, 1, 0.9], [Math.PI / 2, 0, 0]);
    add(body, new THREE.CapsuleGeometry(0.13, 0.5, 6, 14), mats.tie, [0.24, 0.72, -0.82], [1, 1, 0.5], [0.22, 0, 0.12]);
  },
});
