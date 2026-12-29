import { loadModel, modelHead, copyPart, seatedModel } from '../shared/model.js';
import { smooth } from '../../motion.js';
import { makeIris } from './iris.js';

const bodyParts = ['Jacket', 'Trim', 'Skirt', 'Legs', 'Bow', 'Lace', 'Embroidery'];
let model;

export async function load() {
  model = await loadModel(new URL('./myomyo.glb', import.meta.url), ['Ears', 'Flowers', 'Bell', ...bodyParts]);
}

// 방 조명이 약해도 볼과 옷의 정점색, 입 안의 명암을 함께 남긴다.
function soften(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      totalEmissiveRadiance += .39 * diffuseColor.rgb;
    `);
  };
}

export function createHead() {
  const face = modelHead(model, {
    makeIris, irisColor: '#83b63e', skin: 0xffbea3, hair: 0x583c32,
    bodyParts, glow: 0,
  });
  face.head.traverse((m) => {
    if (m.name === 'Eyes' || m.name === 'Lids') m.castShadow = false;
    if (['Face', 'Lids', 'Ears', 'Flowers', 'Bell'].includes(m.name)) soften(m.material);
  });
  const hair = face.head.getObjectByName('Hair');
  hair.material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 fiber;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfiber = uv;');
    shader.fragmentShader = 'varying vec2 fiber;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float p = 141. * fiber.x + 2. * sin(9. * fiber.y + fiber.x);
      diffuseColor.rgb *= 1. + (.14 * sin(p) + .12 * cos(p * .63)) * (1. - smoothstep(1., 4., fwidth(p)));
      totalEmissiveRadiance += .31 * diffuseColor.rgb;
    `);
  };
  const ears = face.head.getObjectByName('Ears');
  const blink = face.blink;
  face.blink = (t, ...mood) => {
    blink(t, ...mood);
    const phase = t % 5.3;
    ears.rotation.z = .075 * Math.sin(phase * 23) * Math.exp(-((phase - .43) ** 2) / .045);
  };
  return { ...face, portraitScale: .92 };
}

// 맞은편에서 기뻐 들썩일 때도 선 귀 끝이 화면 안에 남는다.
export function seatSize(seat, size) {
  return seat === 2 ? Math.min(size, 1.41) : size;
}

export function createBody(root, body) {
  for (const name of bodyParts) {
    const mesh = copyPart(model.getObjectByName(name));
    mesh.rotation.y = Math.PI;
    soften(mesh.material);
    body.add(mesh);
  }
  const rig = seatedModel(model, root, body, 0x180d09, { shoulder: [.462, 1.07] });
  root.traverse((m) => {
    if (m.name !== 'Sleeve') return;
    soften(m.material);
    // 작은 손에 맞춰 손바닥 끝부터 손가락이 안쪽으로 감기게 한다.
    const points = m.geometry.attributes.position;
    const fist = m.geometry.morphAttributes.position[0];
    const wrist = m.skeleton.getBoneByName('Palm').position.length();
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
      const length = -y - wrist;
      if (length <= .15) continue;
      const thumb = smooth(-x, .17, .227) * smooth(length, .15, .26) * (1 - smooth(length, .27, .31));
      const bend = Math.max(0, length - .214);
      const angle = Math.min(Math.PI * 1.1, bend / .069);
      const radius = .079 - z + .048 * smooth(bend, .09, .26);
      fist.setXYZ(i,
        x + .084 * thumb - (x + .088) * .28 * smooth(bend, 0, .16),
        y + bend - radius * Math.sin(angle),
        .079 - radius * Math.cos(angle) + .025 * thumb);
    }
  });
  const pose = { arm: .403, hand: -.69 };
  let standing = false;
  return {
    ...rig,
    stand(on) { standing = on; },
    place(i, target, grip, dt) {
      // 탁자 위의 목표는 그대로 두고, 들어 올린 손만 머리 앞쪽으로 비킨다.
      const height = target.y - body.position.y;
      const lift = smooth(height, 1.02, 1.38) * smooth(target.z, 4.02, 4.2);
      const near = smooth(target.z, 4.38, 4.85);
      target.z = Math.min(target.z, 5.13 - 1.17 * lift);
      target.y -= lift * Math.max(0, height - 1.24) * (.63 + .29 * near);
      // 넓은 소매는 난간 위에 두고 손끝을 아래로 기울인다.
      const tilt = -.76 * Math.max(0, 1 - Math.abs(target.z - 4) * 2) * (1 - lift) + .19 * lift;
      rig.place(i, target, Math.max(grip, lift), dt, standing && pose, tilt);
    },
    rest: [1.09, .485, 4],
    headScale: 1.375,
    headAt: [0, 2.21, -.072],
  };
}
