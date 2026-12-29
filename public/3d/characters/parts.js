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
