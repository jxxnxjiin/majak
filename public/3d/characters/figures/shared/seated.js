import { T as THREE } from './mesh.js';

export function shadows(root) {
  root.traverse((m) => { if (m.isMesh) { m.receiveShadow = true; m.castShadow = !m.material.userData.noShadow; m.raycast = () => {}; } }); // 누르는 판정은 단순한 몸통(proxy)이 대신한다
}
export const proxy = (parent, y, r, h) => {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, h, 4, 10), new THREE.MeshBasicMaterial());
  m.position.y = y;
  m.visible = false; // 안 보여도 Raycaster 에는 걸린다
  parent.add(m);
};
