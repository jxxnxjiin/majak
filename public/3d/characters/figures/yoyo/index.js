import * as T from 'three';
import { loadModel, modelHead, copyPart, seatedModel } from '../shared/model.js';
import { smooth } from '../../motion.js';
import { makeIris } from './iris.js';
import { toy } from './toy.js';

const bodyParts = ['Jacket', 'Trim', 'Bow', 'Skirt', 'Legs', 'Shoes'];
let model, prop;

export async function load() {
  model = await loadModel(new URL('./yoyo.glb', import.meta.url), ['Lock', 'Fall', ...bodyParts]);
  prop = new T.Group();
  toy(prop);
}

// 붉은 방에서도 정점에 그린 색을 남긴다.
function soften(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      totalEmissiveRadiance += vec3(.38, .41, .47) * diffuseColor.rgb;
    `);
  };
}

function silk(material) {
  material.roughness = .63;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 fiber;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfiber = uv;');
    shader.fragmentShader = 'varying vec2 fiber;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float v = 1. - fiber.y;
      float p = 86. * fiber.x + 1.6 * sin(3. * v + fiber.x);
      float grain = (.32 * cos(p) + .18 * sin(p * 1.72) + .21 * cos(p * .41)) * (1. - smoothstep(.8, 4., fwidth(p)));
      float h = (v - .663 + .027 * sin(fiber.x * .94) + .014 * sin(fiber.x * 4.)) / .089;
      float band = exp(-h*h) * (.72 + .22 * cos(fiber.x * .6)) + .081 * exp(-pow(abs((v+1.63)/.19), 2.));
      diffuseColor.rgb *= 1. + grain;
      totalEmissiveRadiance += .56 * diffuseColor.rgb + vec3(.057,.08,.171) * band * (1. + grain * 1.55);
    `);
  };
}

export function createHead() {
  const face = modelHead(model, {
    makeIris, irisColor: '#718bb9', skin: 0xffc9b3, hair: 0x090a19, bodyParts, glow: .012, riichiSmile: .13,
  });
  face.head.traverse((m) => {
    if (m.name === 'Eyes' || m.name === 'Lids') m.castShadow = false;
    if (m.name === 'Lids') soften(m.material);
    if (m.name === 'Face') {
      m.material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', `
          #include <tonemapping_fragment>
          gl_FragColor.rgb = .435 * gl_FragColor.rgb + vec3(1., .95, .996) * diffuseColor.rgb;
        `);
      };
    }
    // 볼을 지날 때까지 고개를 따라간 뒤 어깨 뒤에서 몸통으로 옮긴다.
    if (m.name === 'Lock' || m.name === 'Fall') {
      const { position, skinWeight } = m.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        const w = smooth(-position.getY(i), .255, .949);
        skinWeight.setXY(i, 1 - w, w);
      }
    }
    if (['Hair', 'Lock', 'Fall'].includes(m.name)) silk(m.material);
  });
  return { ...face, portraitScale: .87 };
}

export function seatSize(seat, size) {
  return seat === 2 ? Math.min(size, 1.46) : size;
}

export function createBody(root, body) {
  for (const name of bodyParts) {
    const mesh = copyPart(model.getObjectByName(name));
    mesh.rotation.y = Math.PI;
    soften(mesh.material);
    body.add(mesh);
  }
  const rig = seatedModel(model, root, body, 0x0e0912, { shoulder: [.512, 1.103], elbowPole: [.6, -1.08, -.86] });
  root.traverse((m) => {
    if (m.name !== 'Sleeve') return;
    soften(m.material);
    // 짧아진 손가락의 첫 마디부터 안쪽으로 말아 쥔다.
    const points = m.geometry.attributes.position;
    const fist = m.geometry.morphAttributes.position[0];
    const wrist = m.skeleton.getBoneByName('Palm').position.length();
    for (let j = 0; j < points.count; j++) {
      const x = points.getX(j), y = points.getY(j), z = points.getZ(j);
      const bend = -y - wrist - .202;
      if (bend <= 0) continue;
      const angle = Math.min(3.13, bend / .083);
      const radius = .094 - z;
      fist.setXYZ(j, x - (x + .071) * .25 * smooth(bend, 0, .17),
        y + bend - radius * Math.sin(angle), .094 - radius * Math.cos(angle));
    }
  });
  const spool = copyPart(prop);
  // 옆자리에서는 탁자 뒤 모서리로 옮겨 안내 문구를 피한다.
  const corner = root.rotation.y === Math.PI / 2 ? 1 : -1;
  const table = root.rotation.y === Math.PI
    ? new T.Vector3(-2.1, .19, 3.762)
    : new T.Vector3(corner * 2.88, .19, 3.51);
  spool.position.copy(table);
  spool.scale.x *= corner;
  root.add(spool);
  const pose = { arm: .27, hand: -1.16 };
  let standing = false;
  return {
    ...rig, headScale: 1, headAt: [0, 2.115, -.052],
    rest: [1.04, .236, 4.036], temple: [.924, -.397, 4.335], chin: [.26, -.834, 4.255],
    sleeve: [-.814, .66 + .57 * body.position.y, 4.208],
    stand(on) {
      standing = on;
      (on ? body : root).add(spool);
      if (on) spool.position.set(1.017, -1.34, -.056);
      else spool.position.copy(table);
      spool.getObjectByName('TableCord').visible = !on;
      spool.getObjectByName('HandCord').visible = on;
    },
    place(i, target, grip, dt) {
      const across = smooth(i ? -target.x : target.x, 0, .58);
      const lift = smooth(target.y - body.position.y, .93, 1.48);
      target.y -= across * .102;
      target.z += across * .062;
      target.z = Math.min(target.z, 4.9 - .95 * lift);
      rig.place(i, target, Math.max(grip, lift * .85), dt, standing && pose, lift * .21);
    },
  };
}
