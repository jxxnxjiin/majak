import * as T from 'three';
import { loadModel, modelHead, copyPart, seatedModel } from '../shared/model.js';
import { damask } from '../shared/mesh.js';
import { smooth } from '../../motion.js';
import { makeIris } from './iris.js';

const bodyParts = ['Dress', 'Trim', 'Legs', 'Neck'];
let model;

export async function load() {
  model = await loadModel(new URL('./yeonhwa.glb', import.meta.url), ['Pins', 'Flowers', 'Drops', 'Fringe', ...bodyParts]);
}

// 어두운 자리에서도 천과 장식의 고유색만 조금 남긴다.
function fill(material, strength) {
  const apply = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => 'yeonhwa' + key + strength;
  material.onBeforeCompile = (shader, renderer) => {
    apply.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      totalEmissiveRadiance += ${strength} * diffuseColor.rgb;
    `);
  };
}

export function createHead() {
  const face = modelHead(model, {
    makeIris, irisColor: '#844832', skin: 0xffc3ad, hair: 0x170c15, glow: .046,
    sheen: [.012, .006, .009], bodyParts, sway: ['Drops', 'Fringe'], riichiSmile: .14,
  });
  face.head.traverse((m) => {
    if (m.name === 'Eyes' || m.name === 'Lids') m.castShadow = false;
    if (m.name === 'Pins' || m.name === 'Drops') m.material.color.setRGB(1.31, 1.06, .94);
    if (m.name === 'Face') m.material.color.setRGB(1.26, 1.11, 1.085);
    if (m.name === 'Hair') m.material.emissiveIntensity = .24;
    if (m.isMesh && m.name && m.name !== 'Eyes') fill(m.material, m.name === 'Face' ? .12 : .095);
  });
  return { ...face, portraitScale: 1.035 };
}

export function seatSize(seat, size) {
  return seat === 2 ? Math.min(size, 1.55) : Math.min(size, 1.1);
}

export function createBody(root, body) {
  for (const name of bodyParts) {
    const mesh = copyPart(model.getObjectByName(name));
    mesh.rotation.y = Math.PI;
    if (name === 'Dress') damask(mesh.material, .86);
    fill(mesh.material, .072);
    body.add(mesh);
  }
  const rig = seatedModel(model, root, body, 0x130910, { shoulder: [.61, 1.344], elbowPole: [.48, -1, -.24] });
  root.traverse((m) => { if (m.name === 'Sleeve') fill(m.material, .075); });
  // 손목에서 손끝으로 갈수록 가볍게 모아 양 손바닥을 마주 본다.
  const palms = root.children.filter(m => m.name === 'Arm').map(arm => arm.getObjectByName('Palm'));
  const folded = palms.map((_, i) => {
    const y = new T.Vector3(i ? .158 : .207, -1, .1).normalize();
    const x = y.clone().cross(new T.Vector3(-1, 0, 0)).normalize();
    return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, x.clone().cross(y)));
  });
  const size = root.scale.x, homeZ = root.position.z;
  const pose = { arm: .194, hand: -.94 };
  let standing = false;
  return {
    ...rig, headScale: .91, headAt: [0, 2.51, -.093],
    rest: [1.27, .16, 4.046],
    temple: [.958, -.538, 4.49], chin: [.385, -1.015, 4.565],
    sleeve: [-.929, .395 + .19 * body.position.y, 4.28],
    stand(on) {
      standing = on;
      // 꾸미기의 동작 단추 위로 구두를 올리고 카메라 중심은 유지한다.
      root.scale.setScalar(on ? size * .91 : size);
      root.position.z = homeZ + (root.scale.x - size) * 5.5;
      root.position.y = on ? .085 : 0;
    },
    place(i, target, grip, dt, victory) {
      const h = target.y - body.position.y;
      const lift = smooth(h, 1.15, 1.78);
      target.y = Math.max(.154, target.y);
      target.z = Math.min(target.z, 4.65 + .16 * smooth(Math.abs(target.x), .61, .91));
      rig.place(i, target, grip, dt, standing && pose, .04 * lift);
      if (victory && !standing) palms[i].quaternion.slerp(folded[i], victory);
    },
  };
}
