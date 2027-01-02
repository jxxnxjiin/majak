import { defineCharacter } from '../define.js';

export default defineCharacter({
  id: 'otter',
  name: '수달',
  colors: { fur: 0x8a5a3c, light: 0xf0dcc0, coat: 0x2f6f8f, tie: 0xffb84d },
  tell: 'tap',
  hint: '앞발로 조개를 톡톡 두드리고 있다…',
  eyes: { gap: 0.33, height: 0.08, size: 0.88 },
  face(h, { THREE, add, soft, on, ball, mats: { fur, light, dark, pink } }) {
    const whisker = soft(0x4a3226);
    for (const s of [-1, 1]) {
      add(h, ball, fur, [s * 0.62, 0.42, 0.06], [0.16, 0.15, 0.1]); // 작고 동그란 귀
      add(h, ball, pink, [s * 0.63, 0.42, -0.02], [0.09, 0.08, 0.05]);
      add(h, ball, light, on(s * 0.15, -0.2, -0.02), [0.23, 0.18, 0.17]); // 통통한 주둥이
      add(h, ball, light, on(s * 0.27, 0.27, -0.015), [0.09, 0.045, 0.035]);
      for (const k of [-1, 0, 1]) add(h, new THREE.CylinderGeometry(0.008, 0.008, 0.42), whisker, [s * 0.52, -0.2 + k * 0.07, -0.72], 1, [0, s * 0.35, Math.PI / 2 + s * k * 0.16]);
    }
    add(h, ball, light, [0, -0.42, -0.24], [0.5, 0.3, 0.42]);
    add(h, ball, dark, on(0, -0.09, 0.14), [0.13, 0.085, 0.07]);
    add(h, ball, soft(0xffffff), on(-0.03, -0.06, 0.2), [0.03, 0.018, 0.015]);
    add(h, new THREE.BoxGeometry(0.1, 0.09, 0.03), soft(0xffffff), on(0, -0.36, 0.09), 1, [0.2, 0, 0]); // 앞니
  },
  hat: null,
  // 가슴에 안은 조개와 목도리
  outfit(body, { THREE, add, soft, ball, mats }) {
    add(body, new THREE.TorusGeometry(0.42, 0.13, 12, 28), mats.tie, [0, 1.14, -0.1], 1, [Math.PI / 2, 0, 0]);
    const shell = soft(0xf6b7a8);
    add(body, ball, shell, [0, 0.55, -0.93], [0.24, 0.2, 0.09]);
    for (const a of [-0.8, -0.4, 0, 0.4, 0.8]) add(body, new THREE.CapsuleGeometry(0.014, 0.22, 4, 8), mats.light, [Math.sin(a) * 0.12, 0.56, -1.02], 1, [0, 0, -a]);
  },
});
