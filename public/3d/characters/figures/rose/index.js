import * as T from 'three';
import { loadModel, modelHead, copyPart, seatedModel } from '../shared/model.js';
import { smooth } from '../../motion.js';

const bodyParts = ['Dress', 'Lace', 'Jewels', 'Skirt', 'Garland', 'Legs'];
let model;

export async function load() {
  model = await loadModel(new URL('./rose.glb', import.meta.url), ['Band', 'Bows', 'Crown', 'Fall', 'Lock', ...bodyParts]);
}

// 어두운 쪽에만 남길 바탕색. 머리카락의 결도 보존한다.
function fill(material, strength) {
  const apply = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => 'rose' + key + strength;
  material.onBeforeCompile = (shader, renderer) => {
    apply.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * ${strength};
    `);
  };
}

export function createHead() {
  const irisAtlas = model.getObjectByName('Eyes').material.map.clone();
  const face = modelHead(model, {
    irisAtlas, riichiSmile: .18, skin: 0xffcaba, glow: .043, hair: 0xeac190, sheen: [.025, .018, .012], bodyParts,
  });
  // 턱을 살짝 들되 시선과 손끝은 고개 회전을 그대로 따른다.
  const inner = face.head.getObjectByName('Face').parent;
  inner.name = 'RoseHead';
  inner.rotation.x = .055;
  face.head.traverse((m) => {
    if (['Hair', 'Fall', 'Lock'].includes(m.name)) {
      m.material.emissiveIntensity = .092;
      const strands = m.material.onBeforeCompile;
      m.material.onBeforeCompile = (shader) => {
        strands(shader);
        shader.fragmentShader = shader.fragmentShader.replace('grain*f', '.54*grain*f');
      };
    }
    if (m.name === 'Eyes' || m.name === 'Lids') m.castShadow = false;
    if (m.name === 'Face') fill(m.material, .205);
    if (['Crown', 'Bows', 'Band'].includes(m.name)) fill(m.material, .112);
  });
  const blink = face.blink;
  face.blink = (t, dt, surprise, ...mood) => {
    blink(t, dt, surprise, ...mood);
    const { x, y } = face.head.rotation;
    irisAtlas.offset.x -= .018 * y;
    irisAtlas.offset.y += .133 * smooth(-x, .16, .55);
  };
  return { ...face, portraitScale: .871 };
}

export function seatSize(seat, size) {
  return seat === 2 ? Math.min(size, 1.51) : Math.min(size, 1.05);
}

export function createBody(root, body) {
  for (const name of bodyParts) {
    const mesh = copyPart(model.getObjectByName(name));
    mesh.rotation.y = Math.PI;
    fill(mesh.material, .103);
    body.add(mesh);
  }
  const shoulder = [.61, 1.352];
  const rig = seatedModel(model, root, body, 0x13090c, { shoulder, elbowPole: [.435, -1, -.18] });
  const palms = [];
  root.traverse((m) => {
    if (m.name !== 'Sleeve') return;
    fill(m.material, .112);
    palms.push(m.skeleton.getBoneByName('Palm'));
  });
  const size = root.scale.x, homeZ = root.position.z;
  let standing = false;
  const pose = { arm: .285, hand: -.78 };
  const rest = [1.19, .173, 4.04];
  const restingHand = new T.Vector3(...rest);

  // 중지 끝에서 손목까지 거꾸로 계산해 고개를 돌려도 손끝을 입가에 둔다.
  const y = new T.Vector3(.48, -.84, -.33).normalize();
  const x = y.clone().cross(new T.Vector3(-.57, 0, .82)).normalize();
  const laugh = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, x.clone().cross(y)));
  const finger = new T.Vector3(-.035, -.627, .081).applyQuaternion(laugh);
  const wrist = new T.Vector3(), dir = new T.Vector3();
  let inner;
  return {
    ...rig, headAt: [0, 2.425, -.095], headScale: 1,
    rest,
    temple: [.809, -.511, 4.34], chin: [.279, -.992, 4.41],
    sleeve: [-.934, .435 + .26 * body.position.y, 4.178],
    stand(on) {
      standing = on;
      root.scale.setScalar(on ? size * .917 : size);
      root.position.z = homeZ + (root.scale.x - size) * 5.5;
      root.position.y = on ? .065 : 0;
    },
    place(i, target, grip, dt, victory) {
      if (!standing && victory > 0) {
        if (i) target.lerp(restingHand, victory);
        else {
          inner ??= body.getObjectByName('RoseHead');
          const head = inner.parent;
          wrist.set(.105, -.325, .505).applyQuaternion(inner.quaternion).applyQuaternion(head.quaternion);
          wrist.add(head.position).add(body.position);
          wrist.set(wrist.x + finger.x, wrist.y - finger.y, wrist.z - finger.z);
          // 공통 팔 풀이가 손목 앞에서 빼는 길이를 되돌린다.
          dir.subVectors(wrist, body.position).setY(0);
          dir.x += shoulder[0];
          target.lerp(wrist.addScaledVector(dir.normalize(), .24), victory);
        }
      }
      const lift = smooth(target.y - body.position.y, 1.2, 1.74);
      target.z = Math.min(target.z, 4.71 - .31 * lift + .35 * victory);
      target.y = Math.max(.16, target.y);
      rig.place(i, target, grip, dt, standing && pose, .12 * lift);
      if (!standing) {
        palms[i].rotateY(-.35 * lift);
        if (!i && victory) palms[i].quaternion.slerp(laugh, victory);
      }
    },
  };
}
