/**
 * 연화: 공과 원뿔이 아니라 따로 만든 사람 (Codex 가 만든 서 있는 캐릭터에서 상체만 옮김).
 * 생김새와 팔 관절만 여기 있고, 언제 어디로 움직일지는 다른 캐릭터처럼 rig.js 와 motion.js 가 정한다.
 */
import * as THREE from 'three';
import { foreArm, FORE, hand, UPPER, upperArm } from './arms.js';
import { fitted, outfit } from './costume.js';
import { face } from './face.js';
import { hairdo } from './hair.js';
import { batch } from './mesh.js';

const SCALE = 1.36, WAIST = 4.7, DROP = -0.55; // 허리(만든 높이 4.7)를 탁자 조금 아래에 둔다
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), DOWN = V(0, -1, 0);
const height = (y) => (y - WAIST) * SCALE + DROP;

function shadows(root) {
  root.traverse((m) => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; m.raycast = () => {}; } }); // 누르는 판정은 단순한 몸통(proxy)이 대신한다
}
const proxy = (parent, y, r, h) => {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, h, 4, 10), new THREE.MeshBasicMaterial());
  m.position.y = y;
  m.visible = false; // 안 보여도 Raycaster 에는 걸린다
  parent.add(m);
};

/** 머리. 부모는 -z 를 본다 */
export function createHead() {
  const head = new THREE.Group(), inner = new THREE.Group();
  inner.rotation.y = Math.PI;
  inner.scale.set(0.75 * SCALE, 0.829 * SCALE, 0.806 * SCALE);
  head.add(inner);
  const eyes = face(inner);
  hairdo(inner);
  batch(inner);
  // 방이 어두워서 살갗을 살짝 밝힌다
  inner.traverse((o) => { if (o.isMesh && o.material.vertexColors && o.material.isMeshStandardMaterial) { o.material.emissive.setHex(0xffa27e); o.material.emissiveIntensity = 0.13; } });
  shadows(head);
  proxy(head, 0.1, 0.6, 0.4);
  const sway = [];
  inner.traverse((o) => { if (o.name === 'pendant' || o.name === 'wisp') sway.push(o); });
  let mood = null, smile = 0, sad = 0;
  return {
    head,
    setMood: (next) => { mood = next ?? null; },
    setGaze: eyes.gaze,
    blink(t) {
      smile += ((mood === 'happy') - smile) * 0.12;
      sad += ((mood === 'sad') - sad) * 0.12;
      eyes.feel(smile, sad);
      inner.rotation.x = 0.05 * smile - 0.2 * sad; // 지면 고개를 떨군다
      eyes.blink(Math.max(0.42 * smile + 0.5 * sad, 1 - Math.abs((t % 3.7) - 0.09) / 0.09));
      sway.forEach((o, i) => { o.rotation.z = (o.name === 'wisp' ? 0.022 : 0.05) * Math.sin(t * 2.4 + i * 2); });
    },
    dispose: eyes.dispose,
  };
}

/** 몸통과 두 팔. place(손 위치, 몸 위치)를 부르면 어깨에서 손까지 팔꿈치를 굽혀 잇는다 */
export function createBody(root, body) {
  const torso = new THREE.Group();
  torso.rotation.y = Math.PI;
  torso.scale.setScalar(SCALE);
  torso.position.y = height(0);
  outfit(torso);
  body.add(torso);
  shadows(torso);
  proxy(body, 0, 0.6, 1.2);

  const arms = [-1, 1].map((side) => {
    const make = (build) => { const g = new THREE.Group(); build(g); g.scale.setScalar(SCALE); root.add(g); shadows(g); return g; };
    const palm = make((g) => { const h = new THREE.Group(); h.scale.set(-side * 0.724, 0.851, 0.753); g.add(h); hand(h); batch(g); });
    const [x, y, z] = fitted(0.7, 6.02, 0);
    return { side, at: V(side * x * SCALE, height(y), -z * SCALE), upper: make(upperArm), fore: make(foreArm), palm };
  });

  const a = UPPER * SCALE, b = FORE * SCALE;
  const shoulder = V(), wrist = V(), along = V(), pole = V(), elbow = V(), dir = V(), flat = V(), inward = V(), x = V(), basis = new THREE.Matrix4();
  function place(i, target) {
    const { side, at, upper, fore, palm } = arms[i];
    shoulder.copy(at).add(body.position);
    // 손 위치는 손바닥 가운데이므로 손목은 조금 뒤에 둔다
    dir.subVectors(target, shoulder).setY(0).normalize();
    wrist.copy(target).addScaledVector(dir, -0.24);
    along.subVectors(wrist, shoulder);
    const d = Math.min(along.length(), (a + b) * 0.995); // 팔보다 먼 곳은 닿는 데까지만
    along.normalize();
    wrist.copy(shoulder).addScaledVector(along, d);
    // 팔꿈치는 바깥쪽 아래로
    pole.set(side, -0.75, 0.45);
    pole.addScaledVector(along, -pole.dot(along)).normalize();
    const k = (a * a - b * b + d * d) / (2 * d);
    elbow.copy(shoulder).addScaledVector(along, k).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - k * k)));
    upper.position.copy(shoulder);
    upper.quaternion.setFromUnitVectors(UP, dir.subVectors(elbow, shoulder).normalize());
    fore.position.copy(elbow);
    fore.quaternion.setFromUnitVectors(UP, dir.subVectors(wrist, elbow).normalize());
    // 탁자 가까이에서는 손바닥이 바닥을, 들어 올리면 몸 안쪽을 본다
    const lift = THREE.MathUtils.smoothstep(target.y, 0.5, 1.5);
    dir.y *= 0.25 + 0.75 * lift;
    dir.normalize();
    flat.copy(DOWN).lerp(inward.set(-side, 0, 0.3), lift);
    flat.addScaledVector(dir, -flat.dot(dir)).normalize();
    x.crossVectors(dir, flat);
    palm.position.copy(wrist);
    palm.quaternion.setFromRotationMatrix(basis.makeBasis(x, dir, flat));
  }
  return { rest: [1.3, 0.15, 4.0], headAt: [0, height(6.9), -0.055 * SCALE], place };
}
