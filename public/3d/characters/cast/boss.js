import { defineCharacter } from '../define.js';
import { bowler, hair, personFace } from '../parts.js';

export default defineCharacter({
  id: 'boss',
  name: '사장님',
  colors: { fur: 0xdba47c, light: 0xf4efe6, coat: 0x2c3444, tie: 0x9c2f2f }, // fur 는 피부, light 는 셔츠
  tell: 'glance',
  hint: '자기 패를 자꾸 내려다본다…',
  face(h, kit) {
    const { THREE, add, soft, on, ball, mats } = kit, gray = 0x5b5654;
    personFace(h, kit, { brow: gray, browTilt: 0.15 });
    const hairMat = hair(h, kit, gray, 0.75), gold = soft(0xd8a94a);
    for (const s of [-1, 1]) {
      add(h, ball, hairMat, on(s * 0.1, -0.215, 0.03), [0.13, 0.05, 0.05], [0, 0, s * 0.25]); // 콧수염
      add(h, new THREE.TorusGeometry(0.17, 0.016, 8, 28), gold, on(s * 0.29, 0.04, 0.08), 1, [0, s * 0.3, 0]); // 안경테. 눈은 가리지 않는다
    }
    add(h, new THREE.CylinderGeometry(0.014, 0.014, 0.24, 8), gold, on(0, 0.06, 0.07), 1, [0, 0, Math.PI / 2]);
    add(h, ball, mats.fur, [0, -0.45, -0.3], [0.42, 0.24, 0.32]); // 두툼한 턱
  },
  hat: bowler,
  // 셔츠 깃과 긴 넥타이
  outfit(body, { THREE, add, ball, mats }) {
    for (const s of [-1, 1]) add(body, new THREE.ConeGeometry(0.17, 0.34, 3), mats.light, [s * 0.17, 1.08, -0.7], [1, 1, 0.4], [0.3, 0, s * 2.2]);
    add(body, ball, mats.tie, [0, 0.99, -0.8], [0.1, 0.08, 0.07]);
    add(body, new THREE.CapsuleGeometry(0.1, 0.55, 6, 14), mats.tie, [0, 0.6, -0.91], [1, 1, 0.45], [0.18, 0, 0]);
  },
});
