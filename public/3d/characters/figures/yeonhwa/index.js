/**
 * 연화: 공과 원뿔이 아니라 따로 만든 사람 (Codex 가 만든 서 있는 캐릭터에서 상체만 옮김).
 * 생김새와 팔 관절만 여기 있고, 언제 어디로 움직일지는 다른 캐릭터처럼 rig.js 와 motion.js 가 정한다.
 */
import * as THREE from 'three';
import { foreArm, hand, upperArm } from './arms.js';
import { fitted, outfit } from './costume.js';
import { face } from './face.js';
import { hairdo } from './hair.js';
import { batch } from '../shared/mesh.js';
import { seated, shadows, proxy, SCALE } from '../shared/seated.js';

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

export function createBody(root, body) {
  return seated(root, body, { outfit, hand, upperArm, foreArm, joint: fitted(0.7, 6.02, 0) });
}
