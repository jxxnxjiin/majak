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

// 모서리에만 붉은 간판과 등불의 반사를 더한다.
function shade(material, light, hair = false) {
  material.customProgramCacheKey = () => 'yoyo' + light + hair;
  material.onBeforeCompile = (shader) => {
    if (hair) {
      shader.vertexShader = 'varying vec2 fiber;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfiber = uv;');
      shader.fragmentShader = 'varying vec2 fiber;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        float v = 1. - fiber.y;
        float p = 73. * fiber.x + 1.5 * sin(3. * v + fiber.x);
        float grain = (.26 * cos(p) + .15 * sin(p * 1.72) + .18 * cos(p * .41)) * (1. - smoothstep(.8, 4., fwidth(p)));
        float h = (v - .407 + .019 * sin(fiber.x * .94) + .009 * sin(fiber.x * 4.)) / .061;
        float band = exp(-h*h) * (.75 + .21 * cos(fiber.x * .6)) + .12 * exp(-pow(abs((v+1.67)/.24), 2.));
        diffuseColor.rgb *= 1. + grain;
        totalEmissiveRadiance += vec3(.017,.026,.052) * band * (1. + grain);
      `);
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      totalEmissiveRadiance += ${light} * diffuseColor.rgb;
    `).replace('#include <opaque_fragment>', `
      float rim = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.);
      vec3 tint = mix(vec3(.22,.043,.031), vec3(.204,.126,.101), smoothstep(-.5,.85,normal.x));
      outgoingLight += rim * tint * .42 * (1. - smoothstep(.08,.34,diffuseColor.r));
      #include <opaque_fragment>
    `);
  };
}

export function createHead() {
  const face = modelHead(model, {
    makeIris, irisColor: '#718bb9', skin: 0xffc9b3, hair: 0x0b0d20, bodyParts, glow: .045, riichiSmile: .09,
  });
  face.head.traverse((m) => {
    if (m.name === 'Eyes' || m.name === 'Lids') m.castShadow = false;
    if (m.name === 'Eyes') m.material.color.setHex(0xf6f1ec);
    if (m.name === 'Face') shade(m.material, .165);
    // 볼을 지날 때까지 고개를 따라간 뒤 어깨 뒤에서 몸통으로 옮긴다.
    if (m.name === 'Lock' || m.name === 'Fall') {
      const { position, skinWeight } = m.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        const w = smooth(-position.getY(i), .155, .818);
        skinWeight.setXY(i, 1 - w, w);
      }
    }
    if (['Hair', 'Lock', 'Fall'].includes(m.name)) {
      m.material.emissiveIntensity = .23;
      m.material.roughness = .58;
      shade(m.material, .15, true);
    }
  });
  return { ...face, portraitScale: 1.05 };
}

export function seatSize(seat, size) {
  return seat === 2 ? Math.min(size, 1.54) : Math.min(size, 1.065);
}

export function createBody(root, body) {
  for (const name of bodyParts) {
    const mesh = copyPart(model.getObjectByName(name));
    mesh.rotation.y = Math.PI;
    shade(mesh.material, .147);
    body.add(mesh);
  }
  const rig = seatedModel(model, root, body, 0x0e0912, { shoulder: [.623, 1.356], elbowPole: [.42, -1, -.088] });
  const palms = [];
  root.traverse((m) => {
    if (m.name !== 'Sleeve') return;
    shade(m.material, .145);
    m.material.emissiveIntensity = .18;
    palms.push(m.skeleton.getBoneByName('Palm'));
    // 손가락의 첫 마디부터 안쪽으로 말아 쥔다.
    const points = m.geometry.attributes.position;
    const fist = m.geometry.morphAttributes.position[0];
    const wrist = m.skeleton.getBoneByName('Palm').position.length();
    for (let j = 0; j < points.count; j++) {
      const x = points.getX(j), y = points.getY(j), z = points.getZ(j);
      const bend = -y - wrist - .254;
      if (bend <= 0) continue;
      const angle = Math.min(3.13, bend / .096);
      const radius = .108 - z;
      fist.setXYZ(j, x - (x + .071) * .25 * smooth(bend, 0, .17),
        y + bend - radius * Math.sin(angle), .108 - radius * Math.cos(angle));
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
  const size = root.scale.x, homeZ = root.position.z;
  const pose = { arm: .193, hand: -.98 };
  let standing = false;
  return {
    ...rig, headScale: .91, headAt: [0, 2.465, -.097],
    rest: [1.171, .168, 4.038], temple: [.858, -.427, 4.596], chin: [.254, -.976, 4.53],
    sleeve: [-.924, .431 + .56 * body.position.y, 4.261],
    stand(on) {
      standing = on;
      root.scale.setScalar(on ? size * .91 : size);
      root.position.z = homeZ + (root.scale.x - size) * 5.5;
      root.position.y = on ? .085 : 0;
      (on ? body : root).add(spool);
      if (on) spool.position.set(1.084, -1.796, -.045);
      else spool.position.copy(table);
      spool.getObjectByName('TableCord').visible = !on;
      spool.getObjectByName('HandCord').visible = on;
    },
    place(i, target, grip, dt, victory) {
      const across = smooth(i ? -target.x : target.x, -.16, .54) * smooth(target.z, 4.09, 4.26);
      target.y += across * ((i ? 0 : .2) + Math.max(0, -body.position.y * .56));
      target.y = Math.max(.154, target.y);
      const lift = smooth(target.y - body.position.y, 1.25, 1.79);
      target.z = Math.min(target.z, 4.842 - .226 * lift);
      const curl = standing ? 0 : Math.max(grip, lift * .695 - .51 * victory);
      rig.place(i, target, curl, dt, standing && pose, .12 * lift);
      if (!standing) palms[i].rotateY(-.49 * lift);
    },
  };
}
