import { loadModel, modelHead, copyPart, seatedModel } from '../shared/model.js';
import { smooth } from '../../motion.js';
import { makeIris } from './iris.js';

const bodyParts = ['Jacket', 'Trim', 'Skirt', 'Legs', 'Bow', 'Lace', 'Embroidery'];
let model;

export async function load() {
  model = await loadModel(new URL('./myomyo.glb', import.meta.url), ['Ears', 'Flowers', 'Bell', ...bodyParts]);
}

// 네온 반대편에서도 얼굴의 정점색을 조금 남긴다.
function soften(material, light) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      totalEmissiveRadiance += ${light} * diffuseColor.rgb;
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
    if (m.name === 'Eyes') m.material.color.setHex(0xf0e8df);
    if (m.name === 'Face') soften(m.material, '.34');
    if (['Ears', 'Flowers'].includes(m.name)) soften(m.material, '.16');
  });
  const hair = face.head.getObjectByName('Hair');
  hair.material.emissiveIntensity = .3;
  hair.material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 fiber;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfiber = uv;');
    shader.fragmentShader = 'varying vec2 fiber;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float p = 141. * fiber.x + 2. * sin(9. * fiber.y + fiber.x);
      diffuseColor.rgb *= 1. + (.14 * sin(p) + .12 * cos(p * .63)) * (1. - smoothstep(1., 4., fwidth(p)));
    `);
  };
  const ears = face.head.getObjectByName('Ears');
  const blink = face.blink;
  face.blink = (t, ...mood) => {
    blink(t, ...mood);
    const phase = t % 5.3;
    ears.rotation.z = .048 * Math.sin(phase * 23) * Math.exp(-((phase - .43) ** 2) / .045);
  };
  return { ...face, portraitScale: .986 };
}

// 맞은편에서 기뻐 들썩일 때도 선 귀 끝이 화면 안에 남는다.
export function seatSize(seat, size) {
  return seat === 2 ? Math.min(size, 1.46) : Math.min(size, 1.045);
}

export function createBody(root, body) {
  for (const name of bodyParts) {
    const mesh = copyPart(model.getObjectByName(name));
    mesh.rotation.y = Math.PI;
    soften(mesh.material, '.17');
    body.add(mesh);
  }
  const rig = seatedModel(model, root, body, 0x180d09, { shoulder: [.604, 1.374], elbowPole: [.43, -1, -.06] });
  const palms = [];
  root.traverse((m) => {
    if (m.name !== 'Sleeve') return;
    m.material.emissiveIntensity = .15;
    soften(m.material, '.17');
    // 작은 손에 맞춰 손바닥 끝부터 손가락이 안쪽으로 감기게 한다.
    const points = m.geometry.attributes.position;
    const fist = m.geometry.morphAttributes.position[0];
    const palm = m.skeleton.getBoneByName('Palm');
    palms.push(palm);
    const wrist = palm.position.length();
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
      const length = -y - wrist;
      if (length <= .15) continue;
      const thumb = smooth(-x, .189, .255) * smooth(length, .17, .29) * (1 - smooth(length, .32, .39));
      const bend = Math.max(0, length - .221);
      const angle = Math.min(Math.PI * 1.1, bend / .076);
      const radius = .09 - z + .051 * smooth(bend, .09, .26);
      fist.setXYZ(i,
        x + .084 * thumb - (x + .088) * .28 * smooth(bend, 0, .16),
        y + bend - radius * Math.sin(angle),
        .09 - radius * Math.cos(angle) + .025 * thumb);
    }
  });
  const rest = [1.137, .323, 4.033];
  const pose = { arm: .272, hand: -.69 };
  // 허리에서 살짝 숙이고 전신에서는 다시 편다.
  const lean = -.052;
  body.rotation.x = lean;
  let standing = false;
  return {
    ...rig,
    stand(on) {
      standing = on;
      body.rotation.x = on ? 0 : lean;
    },
    place(i, target, grip, dt) {
      // 쉬는 오른손을 조금 모은다. 팔을 포갤 때는 왼 소매를 위로 뺀다.
      if (i === 1) {
        const distance = Math.hypot(target.x - rest[0], target.z - rest[2]);
        target.x -= .17 * (1 - smooth(distance, 0, .41)) * (1 - grip);
      }
      const cross = smooth(i ? -target.x : target.x, -.25, .48) * smooth(target.z, 4.12, 4.27);
      target.y += cross * ((i ? 0 : .237) + Math.max(0, -body.position.y * .59));
      // 들어 올린 손은 뺨 앞에 두고, 탁자에서는 손끝만 아래로 굽힌다.
      const height = target.y - body.position.y;
      const lift = smooth(height, 1.23, 1.68) * smooth(target.z, 4, 4.26);
      target.z = Math.min(target.z, 5.02 - .687 * lift);
      const tilt = .16 * lift - .41 * (1 - lift) * smooth(target.z, 3.42, 3.97);
      rig.place(i, target, Math.max(grip, lift * .95), dt, standing && pose, tilt);
      if (!standing) palms[i].rotateY(-.73 * lift);
    },
    temple: [.764, -.3, 4.328],
    chin: [.166, -.926, 4.313],
    sleeve: [-.84, .705, 4.095],
    rest,
    headScale: .907,
    headAt: [0, 2.48, -.121],
  };
}
