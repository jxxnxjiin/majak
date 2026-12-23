import { defineCharacter } from '../define.js';
import { hair, personFace } from '../parts.js';

export default defineCharacter({
  id: 'madam',
  name: '마담',
  colors: { fur: 0xf0c3a0, light: 0xb3202c, coat: 0x8c1622, tie: 0xe8c15a }, // fur 는 피부, light 는 옷 앞면
  tell: 'tap',
  hint: '손톱으로 탁자를 톡톡 두드리고 있다…',
  face(h, kit) {
    const { THREE, add, ball, mats } = kit;
    personFace(h, kit, { lips: 0xc21f35, browTilt: -0.12 });
    const black = hair(h, kit, 0x1d1618, 0.6);
    for (const s of [-1, 1]) {
      add(h, ball, black, [s * 0.68, 0.12, -0.22], [0.13, 0.36, 0.2], [0, 0, s * 0.12]); // 옆머리
      add(h, ball, mats.tie, [s * 0.82, -0.24, 0], 0.06); // 귀걸이
    }
    add(h, ball, black, [0, 0.84, 0.2], [0.34, 0.3, 0.34]); // 올린 머리
    add(h, new THREE.CylinderGeometry(0.02, 0.02, 1, 8), mats.tie, [0, 0.88, 0.2], 1, [0, 0, 1.15]); // 비녀
    for (const s of [-1, 1]) add(h, ball, mats.tie, [s * 0.46, 0.88 - s * 0.2, 0.2], 0.05);
  },
  hat: null,
  touch: [0.6, 2.45, 4.95], // 옆머리를 매만진다
  // 금빛 깃과 매듭단추
  outfit(body, { THREE, add, ball, mats }) {
    add(body, new THREE.TorusGeometry(0.36, 0.06, 10, 28), mats.tie, [0, 1.2, -0.12], 1, [Math.PI / 2, 0, 0]);
    for (const [y, z] of [[0.95, -0.74], [0.7, -0.88], [0.45, -0.94]]) add(body, ball, mats.tie, [0, y, z], [0.09, 0.045, 0.045]);
  },
});
