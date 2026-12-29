import { loadModel, modelHead, copyPart, seatedModel } from '../shared/model.js';
import { makeIris } from './iris.js';

const bodyParts = ['Jacket', 'Trim', 'Skirt', 'Legs', 'Bow', 'Lace', 'Embroidery'];
let model;

export async function load() {
  model = await loadModel(new URL('./myomyo.glb', import.meta.url), ['Ears', 'Flowers', 'Bell', ...bodyParts]);
}

export function createHead() {
  const face = modelHead(model, {
    makeIris, irisColor: '#83b63e', skin: 0xffbea3, hair: 0x522b24,
    bodyParts, glow: .26,
  });
  // 볼과 입 안의 색이 조명 속에서 피부색으로 바래지 않게 한다.
  face.head.getObjectByName('Face').material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      totalEmissiveRadiance *= mix(vec3(.16), diffuseColor.rgb, .84);
    `);
  };
  const hair = face.head.getObjectByName('Hair');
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
    ears.rotation.z = .075 * Math.sin(phase * 23) * Math.exp(-((phase - .43) ** 2) / .045);
  };
  return face;
}

export function createBody(root, body) {
  for (const name of bodyParts) {
    const mesh = copyPart(model.getObjectByName(name));
    mesh.rotation.y = Math.PI;
    body.add(mesh);
  }
  const rig = seatedModel(model, root, body, 0x4d2c25, [.462, 1.07]);
  const pose = { arm: .403, hand: -.69 };
  let standing = false;
  return {
    ...rig,
    stand(on) { standing = on; },
    place(i, target, grip, dt) {
      // 넓은 소매는 난간 위에 두고 손끝을 아래로 기울인다.
      const tilt = -.76 * Math.max(0, 1 - Math.abs(target.z - 4) * 2);
      rig.place(i, target, grip, dt, standing && pose, tilt);
    },
    rest: [1.09, .485, 4],
    headScale: 1.22,
    headAt: [0, 2.11, -.072],
  };
}
