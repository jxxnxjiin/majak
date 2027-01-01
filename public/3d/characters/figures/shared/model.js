import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { spring } from '../../motion.js';
import { proxy, shadows } from './seated.js';

const joints = ['Shoulder', 'Upper', 'Elbow', 'Fore', 'Palm'];

export async function loadModel(url, parts) {
  const file = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!file.ok) throw new Error(`${url.pathname} HTTP ${file.status}`);
  const { scene } = await new GLTFLoader().parseAsync(await file.arrayBuffer(), url.href);
  const skeleton = scene.getObjectByName('Arm')?.getObjectByName('Sleeve')?.skeleton;
  if (!joints.every(name => skeleton?.getBoneByName(name)) ||
      !['Face', 'Lids', 'Eyes', 'Hair', ...parts].every(name => scene.getObjectByName(name)?.isMesh)) {
    throw new Error(`${url.pathname} 모델에 필요한 메시나 뼈가 없습니다.`);
  }
  return scene;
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

const irisColumn = { away: 0, turning: 1, watching: 2 };

export function modelHead(model, {
  irisColor, irisAtlas, makeIris = iris, skin, hair, sheen = [.017, .019, .045], bodyParts = [], sway = [], glow = .115, riichiSmile = .46,
}) {
  const head = new T.Group(), inner = new T.Group();
  inner.rotation.y = Math.PI;
  head.add(inner);
  const maps = irisAtlas ? null : { away: makeIris(irisColor), turning: makeIris('#ff9200'), watching: makeIris('#ff1c07') };
  let column = 0;
  const eyes = new T.MeshBasicMaterial({ map: irisAtlas ?? maps.away, side: T.DoubleSide, vertexColors: true });
  // 눈동자 그림의 끝 색이 흰자로 늘어나 가로줄이 생기지 않게, 눈동자 원 밖은 흰자색으로 칠한다.
  if (!irisAtlas) eyes.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .955, .925), smoothstep(.97, 1.03, 2. * distance(vMapUv, vec2(.5))));
    `);
  };
  const skeleton = new T.Skeleton([inner, inner]);
  const follow = spring(), swing = { value: 0 };
  const shapes = [], clock = { value: 0 };
  for (const src of model.children) {
    if (!src.isMesh || bodyParts.includes(src.name)) continue;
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
      mat.emissive.setHex(skin);
      mat.emissiveIntensity = src.name === 'Face' ? glow : .016;
    }
    if (mesh.morphTargetInfluences) {
      mesh.morphTargetDictionary = src.morphTargetDictionary;
      shapes.push(mesh);
    }
    // 멀어지면 가는 결을 지워 반짝임을 줄인다.
    if (['Hair', 'Fall', 'Lock'].includes(src.name)) {
      mat.emissive.setHex(hair);
      mat.emissiveIntensity = .48;
      mat.roughness = .49;
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = 'varying vec2 strand;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nstrand = uv;');
        shader.uniforms.sheenTint = { value: new T.Vector3(...sheen) };
        shader.fragmentShader = 'uniform vec3 sheenTint;\nvarying vec2 strand;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
          #include <color_fragment>
          float u = strand.x * 48. + 1.2 * sin(strand.y * 6. + strand.x);
          float grain = .5 * cos(u) + .25 * sin(u * 1.91) + .17 * cos(u * .37);
          float f = 1. - smoothstep(.6, 3.5, fwidth(u));
          diffuseColor.rgb *= 1. + grain*f;
          totalEmissiveRadiance += sheenTint * smoothstep(.16, .78, grain) * f;
        `);
      };
    }
    // 늘어진 술(바깥쪽)과 귀걸이(귀 밑)만 아래로 갈수록 크게 살랑거린다. 위에 달린 꽃과 비녀는 그대로다.
    if (sway.includes(src.name)) mat.onBeforeCompile = (shader) => {
      shader.uniforms.swayTime = clock;
      shader.uniforms.swing = swing;
      shader.vertexShader = 'uniform float swayTime, swing;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float hang = abs(position.x) > .66 ? smoothstep(-.22, .3, -position.y) : smoothstep(.21, .5, -position.y);
        transformed.x += hang * (.035 * sin(swayTime * 2.1 + sign(position.x)) + swing);
        transformed.z += hang * .02 * sin(swayTime * 1.6 + position.x * 3.);
      `);
    };
    mesh.name = src.name;
    inner.add(mesh);
  }
  shadows(head);
  proxy(head, .08, .58, .4);
  let mood, happy = 0, sad = 0;
  return {
    head,
    skeleton,
    attach(body) {
      skeleton.bones[1] = new T.Group();
      body.add(skeleton.bones[1]);
      skeleton.boneInverses[1].makeRotationY(Math.PI).setPosition(head.position);
    },
    setMood(next) { mood = next; },
    setGaze(gaze) {
      if (irisAtlas) {
        column = irisColumn[gaze];
        irisAtlas.offset.x = column / 3;
      } else eyes.map = maps[gaze];
    },
    blink(t, dt, surprise, tension, confidence) {
      clock.value = t;
      const yaw = head.rotation.y + head.rotation.z;
      swing.value = (follow(yaw, dt) - yaw) * .19;
      skeleton.bones[1].position.x = -swing.value;
      const map = eyes.map;
      map.repeat.setScalar(1 + surprise * .23);
      // 세 칸짜리 눈 그림은 첫 칸의 중심을 기준으로 확대하고 시선에 맞는 칸으로 옮긴다.
      if (irisAtlas) map.offset.set((column - .074 * head.rotation.y - surprise * .115) / 3, .085 * head.rotation.x - surprise * .115);
      else map.offset.set(-.18 * head.rotation.y - surprise * .115, .19 * head.rotation.x - surprise * .115);
      const damp = 1 - Math.exp(-9 * dt);
      happy += ((mood === 'happy' ? 1 : riichiSmile * confidence) - happy) * damp;
      sad += ((mood === 'sad' ? 1 : .32 * tension) - sad) * damp;
      const blink = Math.max(.22 * tension, 1 - Math.abs(t % 3.7 - .09) / .09);
      for (const mesh of shapes) {
        const keys = mesh.morphTargetDictionary, values = mesh.morphTargetInfluences;
        const open = 'blink' in keys ? 1 - blink : 1;
        values[keys.happy] = happy * open;
        values[keys.sad] = sad * open;
        if ('blink' in keys) values[keys.blink] = blink;
      }
    },
    dispose() {
      if (irisAtlas) irisAtlas.dispose();
      else for (const map of Object.values(maps)) map.dispose();
      skeleton.dispose();
    },
  };
}

const down = new T.Vector3(0, -1, 0);
function arm(model, root, side, shade, [xOffset, height], elbowPole) {
  const rig = clone(model.getObjectByName('Arm'));
  const mesh = rig.getObjectByName('Sleeve');
  mesh.geometry = mesh.geometry.clone();
  mesh.material = mesh.material.clone();
  mesh.material.emissive.setHex(shade);
  mesh.material.emissiveIntensity = .62;
  mesh.frustumCulled = false;
  const { skeleton } = mesh;
  const [base, upper, elbow, fore, palm] = joints.map(name => skeleton.getBoneByName(name));
  // Blender의 뼈 축을 아래 방향으로 통일한다.
  const a = elbow.position.length(), b = palm.position.length() - a;
  base.quaternion.identity();
  for (const bone of [elbow, fore, palm]) bone.position.set(0, -bone.position.length(), 0);
  // 손목 아래 정점만 한 번 구부려 쥐는 모양을 만든다. 손가락은 -Y, 손바닥 안쪽은 +Z.
  const points = mesh.geometry.attributes.position, fist = points.clone();
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
    const length = -y - palm.position.length();
    if (length < .18) continue;
    const thumb = T.MathUtils.smoothstep(-x, .14, .19) * T.MathUtils.smoothstep(length, .18, .38);
    const knuckle = Math.max(0, length - .39);
    const tip = Math.max(0, length - .53);
    fist.setXYZ(i, x + .085 * thumb, y + .22 * knuckle + .58 * tip, z + .08 * thumb + .58 * knuckle + .35 * tip);
  }
  mesh.geometry.morphAttributes.position = [fist];
  mesh.updateMorphTargets();
  const flutter = spring();
  rig.updateMatrixWorld(true);
  mesh.bind(skeleton);
  rig.scale.x = side;
  shadows(rig);
  root.add(rig);

  const along = new T.Vector3(), pole = new T.Vector3(), wrist = new T.Vector3();
  const dir = new T.Vector3(), flat = new T.Vector3(), x = new T.Vector3(), basis = new T.Matrix4();
  return {
    skeleton,
    place(body, target, grip, dt, pose, tilt) {
      mesh.morphTargetInfluences[0] = grip;
      rig.position.set(side * xOffset, height, 0).applyQuaternion(body.quaternion).add(body.position);
      // 서 있는 전신에서는 팔을 펴서 내린다.
      if (pose) {
        for (const bone of [upper, elbow, fore, palm]) bone.rotation.set(0, 0, pose.arm);
        elbow.position.set(0, -a, 0).applyQuaternion(upper.quaternion);
        fore.position.copy(elbow.position);
        palm.position.set(0, -a - b, 0).applyQuaternion(upper.quaternion);
        palm.rotation.set(0, pose.hand, pose.arm, 'ZYX');
        return;
      }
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
      pole.set(...elbowPole);
      pole.z -= 1.48 * cross;
      pole.addScaledVector(along, -pole.dot(along)).normalize();
      const k = (a * a - b * b + d * d) / (2 * d);
      elbow.position.copy(along).multiplyScalar(k).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - k * k)));
      fore.position.copy(elbow.position);
      palm.position.copy(wrist);
      upper.quaternion.setFromUnitVectors(down, dir.copy(elbow.position).normalize());
      dir.subVectors(wrist, elbow.position).normalize();
      fore.quaternion.setFromUnitVectors(down, dir);
      const drag = flutter(target.y, dt) - target.y;
      fore.rotateY(T.MathUtils.clamp(drag * .18, -.15, .15));
      elbow.quaternion.slerpQuaternions(upper.quaternion, fore.quaternion, .5);

      const lift = T.MathUtils.smoothstep(target.y, .5, 1.5);
      dir.y *= .25 + .75 * lift;
      dir.normalize().negate();
      flat.set(-lift, lift - 1, .3 * lift);
      flat.addScaledVector(dir, -flat.dot(dir)).normalize();
      x.crossVectors(dir, flat);
      palm.quaternion.setFromRotationMatrix(basis.makeBasis(x, dir, flat));
      if (tilt) palm.rotateX(tilt);
      return palm;
    },
  };
}

export function copyPart(template) {
  const part = template.clone();
  part.traverse((mesh) => {
    if (!mesh.isMesh) return;
    mesh.geometry = mesh.geometry.clone();
    mesh.material = mesh.material.clone();
  });
  shadows(part);
  return part;
}

/** shoulder 어깨의 좌우 간격과 높이, elbowPole 팔꿈치가 벌어지는 방향 */
export function seatedModel(model, root, body, shade, { shoulder = [.744, 1.344], elbowPole = [.84, -.88, .52] } = {}) {
  proxy(body, 0, .6, 1.2);
  const arms = [-1, 1].map(side => arm(model, root, side, shade, shoulder, elbowPole));
  return {
    rest: [1.3, .15, 4],
    headAt: [0, 2.28, -.075],
    headScale: .86, // 어깨너비에 맞춘 머리 크기
    place(i, target, grip, dt, pose, tilt) { return arms[i].place(body, target, grip, dt, pose, tilt); },
    dispose() { for (const a of arms) a.skeleton.dispose(); },
  };
}
