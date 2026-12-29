import { loadModel, modelHead, copyPart, seatedModel } from '../shared/model.js';
import { damask } from '../shared/mesh.js';
import { smooth } from '../../motion.js';
import { makeIris } from './iris.js';

const bodyParts = ['Dress', 'Trim', 'Legs'];
let model;

export async function load() {
  model = await loadModel(new URL('./yeonhwa.glb', import.meta.url), ['Pins', 'Flowers', 'Drops', 'Fringe', ...bodyParts]);
}

// 술의 흔들림과 머릿결을 남긴 채 어두운 방에서도 원래의 색을 더한다.
function soften(material) {
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => 'yeonhwa' + key;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      totalEmissiveRadiance += .39 * diffuseColor.rgb;
    `);
  };
}

export function createHead() {
  const face = modelHead(model, {
    makeIris, irisColor: '#844832', skin: 0xffc3ad, hair: 0x170c15, glow: 0,
    sheen: [.012, .006, .009], bodyParts, sway: ['Drops', 'Fringe'], riichiSmile: .14,
  });
  face.head.traverse((m) => {
    if (m.name === 'Eyes' || m.name === 'Lids') m.castShadow = false;
    if (m.name === 'Pins' || m.name === 'Drops') m.material.color.setRGB(1.31, 1.06, .94);
    if (m.name === 'Face') m.material.color.setRGB(1.48, 1.095, 1.048);
    if (m.isMesh && m.name && m.name !== 'Eyes') soften(m.material);
  });
  return { ...face, portraitScale: .91 };
}

export function seatSize(seat, size) {
  return seat === 2 ? Math.min(size, 1.42) : size;
}

export function createBody(root, body) {
  for (const name of bodyParts) {
    const mesh = copyPart(model.getObjectByName(name));
    mesh.rotation.y = Math.PI;
    if (name === 'Dress') damask(mesh.material, .86);
    soften(mesh.material);
    body.add(mesh);
  }
  const rig = seatedModel(model, root, body, 0x180c10, { shoulder: [.517, 1.104], elbowPole: [.46, -.95, -.35] });
  root.traverse((m) => { if (m.name === 'Sleeve') soften(m.material); });
  const pose = { arm: .267, hand: -.94 };
  let standing = false;
  return {
    ...rig, headScale: 1.366, headAt: [0, 2.242, -.064],
    rest: [1.135, .206, 4.05],
    temple: [1.02, -.46, 4.07], chin: [.21, -.997, 4.11],
    sleeve: [-1.17, .415 + .69 * body.position.y, 4.205],
    stand(on) { standing = on; },
    place(i, target, grip, dt) {
      const h = target.y - body.position.y;
      const lift = smooth(h, .95, 1.37) * smooth(target.z, 3.9, 4.08);
      target.z = Math.min(target.z, 5.14 - 1.1 * lift);
      target.y -= Math.max(0, h - 1.56) * .8;
      rig.place(i, target, grip, dt, standing && pose, .18 * lift);
    },
  };
}
