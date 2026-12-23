/** 여러 캐릭터가 같이 쓰는 장식. (붙일 곳, kit) 을 받는다. kit 설명은 README.md */

/** 귀 사이에 비스듬히 얹은 작은 중산모 */
export function bowler(head, { THREE, add, soft, mats }) {
  const hat = new THREE.Group(), felt = soft(0x2a2430);
  hat.position.set(0.1, 0.72, -0.06);
  hat.rotation.set(-0.12, 0, -0.18);
  head.add(hat);
  add(hat, new THREE.CylinderGeometry(0.4, 0.42, 0.05, 24), felt, [0, 0, 0]);
  add(hat, new THREE.CylinderGeometry(0.22, 0.27, 0.26, 24), felt, [0, 0.14, 0]);
  add(hat, new THREE.CylinderGeometry(0.275, 0.28, 0.07, 24), mats.tie, [0, 0.06, 0]);
}

export function bowTie(body, { THREE, add, ball, mats }) {
  for (const s of [-1, 1]) add(body, new THREE.ConeGeometry(0.15, 0.3, 12), mats.tie, [s * 0.15, 1.02, -0.72], [1, 1, 0.5], [0, 0, s * Math.PI / 2]);
  add(body, ball, mats.tie, [0, 1.02, -0.75], 0.07);
}

/** 사람 얼굴의 기본: 귀, 코, 눈썹, 입. 피부색은 colors.fur 다. 머리카락은 hair() 로 따로 얹는다 */
export function personFace(head, { THREE, add, soft, on, ball, mats }, { brow = 0x2a1c18, lips = 0xa8453a, browTilt = 0 } = {}) {
  const browMat = soft(brow);
  for (const s of [-1, 1]) {
    add(head, ball, mats.fur, [s * 0.78, -0.02, 0.03], [0.09, 0.16, 0.11]);
    add(head, new THREE.CapsuleGeometry(0.026, 0.15, 4, 10), browMat, on(s * 0.29, 0.25, 0.02), 1, [0, s * 0.4, Math.PI / 2 + s * browTilt]);
  }
  add(head, ball, mats.fur, on(0, -0.1, 0.03), [0.065, 0.075, 0.07]);
  add(head, new THREE.TorusGeometry(0.1, 0.02, 8, 18, Math.PI * 0.8), soft(lips), on(0, -0.24, 0.015), 1, [0.35, 0, Math.PI * 1.1]);
}

/** 머리통을 덮는 머리카락. line: 이마 선의 높이 (클수록 이마가 넓다) */
export function hair(head, { THREE, add, soft }, color, line = 0.5) {
  const mat = soft(color);
  add(head, new THREE.SphereGeometry(1, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2), mat, [0, 0, 0.01], [0.86, 0.81, 0.81], [line, 0, 0]);
  return mat;
}
