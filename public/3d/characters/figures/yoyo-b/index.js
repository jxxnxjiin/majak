import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { proxy, SCALE, shadows } from '../shared/seated.js';
import { outfit } from '../yoyo/costume.js';
import { meteor } from '../yoyo/meteor.js';

const joints = ['Shoulder', 'Upper', 'Elbow', 'Fore', 'Palm'];
let model;

export async function load() {
  const url = new URL('./yoyo.glb', import.meta.url);
  const file = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!file.ok) throw new Error(`yoyo.glb HTTP ${file.status}`);
  const { scene } = await new GLTFLoader().parseAsync(await file.arrayBuffer(), url.href);
  const skeleton = scene.getObjectByName('Arm')?.getObjectByName('Sleeve')?.skeleton;
  if (!joints.every(name => skeleton?.getBoneByName(name)) ||
      !['Face', 'Lids', 'Eyes', 'Hair', 'Lock', 'Fall', 'Star'].every(name => scene.getObjectByName(name)?.isMesh)) {
    throw new Error('요요 B 모델에 필요한 메시나 뼈가 없습니다.');
  }
  model = scene;
}

function iris(color) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff8f6';
  ctx.fillRect(0, 0, 256, 256);
  const fill = (x, y, r, style) => {
    ctx.fillStyle = style;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
  };
  const glow = ctx.createLinearGradient(0, 15, 0, 242);
  glow.addColorStop(0, '#150b1a');
  glow.addColorStop(.68, color);
  glow.addColorStop(1, '#20192d');
  fill(128, 128, 124, '#150e1f');
  fill(128, 128, 108, glow);
  fill(128, 128, 55, '#100b19');
  fill(83, 86, 19, '#ffffff');
  fill(177, 177, 9, '#ffeadf');
  const map = new T.CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

export function createHead() {
  const head = new T.Group(), inner = new T.Group();
  inner.rotation.y = Math.PI;
  head.add(inner);
  const maps = { away: iris('#414262'), turning: iris('#ff9200'), watching: iris('#ff1c07') };
  const eyes = new T.MeshBasicMaterial({ map: maps.away, side: T.DoubleSide, vertexColors: true });
  const skeleton = new T.Skeleton([inner, inner]);
  const shapes = [];
  for (const src of model.children) {
    if (!src.isMesh) continue;
    const geo = src.geometry.clone(), mat = src.name === 'Eyes' ? eyes : src.material.clone();
    let mesh;
    // 두 번째 뼈는 앉힐 때 몸으로 바꾼다. 초상화에서는 둘 다 머리다.
    if (['Fall', 'Lock'].includes(src.name)) {
      const pos = geo.attributes.position, idx = [], weights = [];
      for (let i = 0; i < pos.count; i++) {
        const w = src.name === 'Lock' ? T.MathUtils.smoothstep(-pos.getY(i), -.16, .64)
          : T.MathUtils.smoothstep(-pos.getY(i), -.38, .71);
        idx.push(0, 1, 0, 0);
        weights.push(1 - w, w, 0, 0);
      }
      geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(idx, 4));
      geo.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
      mesh = new T.SkinnedMesh(geo, mat);
      mesh.bind(skeleton, new T.Matrix4());
      mesh.frustumCulled = false;
    } else {
      mesh = new T.Mesh(geo, mat);
    }
    if (['Face', 'Lids'].includes(src.name)) {
      mat.emissive.setHex(0xffcbd7);
      mat.emissiveIntensity = src.name === 'Face' ? .115 : .016;
    }
    if (mesh.morphTargetInfluences) {
      mesh.morphTargetDictionary = src.morphTargetDictionary;
      shapes.push(mesh);
    }
    // 멀어지면 가는 결을 지워 반짝임을 줄인다.
    if (['Hair', 'Fall', 'Lock'].includes(src.name)) {
      mat.emissive.setHex(0x0a0f2a);
      mat.emissiveIntensity = .48;
      mat.roughness = .49;
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = 'varying vec2 strand;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nstrand = uv;');
        shader.fragmentShader = 'varying vec2 strand;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
          #include <color_fragment>
          float u = strand.x * 48. + 1.2 * sin(strand.y * 6. + strand.x);
          float grain = .5 * cos(u) + .25 * sin(u * 1.91) + .17 * cos(u * .37);
          float f = 1. - smoothstep(.6, 3.5, fwidth(u));
          diffuseColor.rgb *= 1. + grain*f;
          totalEmissiveRadiance += vec3(.017, .019, .045) * smoothstep(.16, .78, grain) * f;
        `);
      };
    }
    mesh.name = src.name;
    inner.add(mesh);
  }
  shadows(head);
  proxy(head, .08, .58, .4);
  let mood, happy = 0, sad = 0;
  return {
    head,
    attach(body) {
      skeleton.bones[1] = body;
      skeleton.boneInverses[1].makeRotationY(Math.PI).setPosition(head.position);
    },
    setMood(next) { mood = next; },
    setGaze(gaze) { eyes.map = maps[gaze]; },
    blink(t) {
      happy += ((mood === 'happy') - happy) * .12;
      sad += ((mood === 'sad') - sad) * .12;
      const blink = Math.max(0, 1 - Math.abs(t % 3.7 - .09) / .09);
      for (const mesh of shapes) {
        const keys = mesh.morphTargetDictionary, values = mesh.morphTargetInfluences;
        const open = 'blink' in keys ? 1 - blink : 1;
        values[keys.happy] = happy * open;
        values[keys.sad] = sad * open;
        if ('blink' in keys) values[keys.blink] = blink;
      }
    },
    dispose() {
      for (const map of Object.values(maps)) map.dispose();
      skeleton.dispose();
    },
  };
}

const down = new T.Vector3(0, -1, 0);
function arm(root, side) {
  const rig = clone(model.getObjectByName('Arm'));
  const mesh = rig.getObjectByName('Sleeve');
  mesh.geometry = mesh.geometry.clone();
  mesh.material = mesh.material.clone();
  mesh.material.emissive.setHex(0x101937);
  mesh.material.emissiveIntensity = .62;
  mesh.frustumCulled = false;
  const { skeleton } = mesh;
  const [base, upper, elbow, fore, palm] = joints.map(name => skeleton.getBoneByName(name));
  // Blender의 뼈 축을 아래 방향으로 통일한다.
  const a = elbow.position.length(), b = palm.position.length() - a;
  base.quaternion.identity();
  for (const bone of [elbow, fore, palm]) bone.position.set(0, -bone.position.length(), 0);
  rig.updateMatrixWorld(true);
  mesh.bind(skeleton);
  rig.scale.x = side;
  shadows(rig);
  root.add(rig);

  const along = new T.Vector3(), pole = new T.Vector3(), wrist = new T.Vector3();
  const dir = new T.Vector3(), flat = new T.Vector3(), x = new T.Vector3(), basis = new T.Matrix4();
  return {
    skeleton,
    place(body, target) {
      rig.position.copy(body.position);
      rig.position.x += side * .744;
      rig.position.y += 1.344;
      // 양팔을 같은 좌표계에서 풀고 어깨에서 좌우를 뒤집는다.
      wrist.subVectors(target, rig.position);
      wrist.x *= side;
      dir.copy(wrist).setY(0).normalize();
      wrist.addScaledVector(dir, -.24);
      const d = T.MathUtils.clamp(wrist.length(), Math.abs(a - b) + .001, (a + b) * .997);
      along.copy(wrist).normalize();
      wrist.copy(along).multiplyScalar(d);
      // 몸을 가로지를 때 팔꿈치를 재킷 앞으로 뺀다.
      const cross = T.MathUtils.smoothstep(-wrist.x, .1, 1.38);
      pole.set(.84, -.88, .52 - 1.48 * cross);
      pole.addScaledVector(along, -pole.dot(along)).normalize();
      const k = (a * a - b * b + d * d) / (2 * d);
      elbow.position.copy(along).multiplyScalar(k).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - k * k)));
      fore.position.copy(elbow.position);
      palm.position.copy(wrist);
      upper.quaternion.setFromUnitVectors(down, dir.copy(elbow.position).normalize());
      dir.subVectors(wrist, elbow.position).normalize();
      fore.quaternion.setFromUnitVectors(down, dir);
      elbow.quaternion.slerpQuaternions(upper.quaternion, fore.quaternion, .5);

      const lift = T.MathUtils.smoothstep(target.y, .5, 1.5);
      dir.y *= .25 + .75 * lift;
      dir.normalize().negate();
      flat.set(-lift, lift - 1, .3 * lift);
      flat.addScaledVector(dir, -flat.dot(dir)).normalize();
      x.crossVectors(dir, flat);
      palm.quaternion.setFromRotationMatrix(basis.makeBasis(x, dir, flat));
    },
  };
}

// 꾸미기에서 다시 고를 때 수만 개의 정점을 새로 계산하지 않는다.
let jacket, weapon;
function copyPart(template) {
  const part = template.clone();
  part.traverse((mesh) => {
    if (!mesh.isMesh) return;
    mesh.geometry = mesh.geometry.clone();
    mesh.material = mesh.material.clone();
  });
  shadows(part);
  return part;
}

export function createBody(root, body) {
  if (!jacket) {
    weapon = new T.Group();
    meteor(weapon);
    jacket = new T.Group();
    jacket.rotation.y = Math.PI;
    jacket.scale.setScalar(SCALE);
    jacket.position.y = -4.7 * SCALE - .55;
    outfit(jacket);
  }
  root.add(copyPart(weapon));
  body.add(copyPart(jacket));
  proxy(body, 0, .6, 1.2);
  const arms = [-1, 1].map(side => arm(root, side));
  return {
    rest: [1.3, .15, 4],
    headAt: [0, 2.28, -.075],
    headScale: .86, // 어깨너비에 맞춘 머리 크기
    place(i, target) { arms[i].place(body, target); },
    dispose() { for (const a of arms) a.skeleton.dispose(); },
  };
}
