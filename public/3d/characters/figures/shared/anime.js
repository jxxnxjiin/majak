import * as T from 'three';
import { copyPart, modelHead, seatedModel } from './model.js';

const ramp = new T.DataTexture(new Uint8Array([120, 200, 255, 255]), 4, 1, T.RedFormat);
ramp.minFilter = ramp.magFilter = T.NearestFilter;
ramp.needsUpdate = true;

/** 만화풍 재질: 빛과 그늘을 단계로 나누고, 어두운 술집 조명에서도 도안의 색이 남게 제 색으로 조금 밝힌다 */
function anime(mesh, glow = .34, light = .36) {
  mesh.material.dispose();
  const mat = new T.MeshToonMaterial({ vertexColors: true, gradientMap: ramp, side: T.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * ${glow.toFixed(3)};
      diffuseColor.rgb *= ${light.toFixed(3)};
    `);
  };
  mat.customProgramCacheKey = () => `anime ${glow} ${light}`;
  mesh.material = mat;
}

/** 뒤집은 겉면을 화면에서 일정한 굵기로 넓혀 윤곽선을 그린다. keep(x, y, z) 로 선을 넣을 곳을 고른다 */
function ink(mesh, keep) {
  const mat = new T.MeshBasicMaterial({ color: 0x0d0b14, side: T.BackSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float away = length((modelViewMatrix * vec4(position, 1.)).xyz);
        transformed += normalize(normal) * .0019 * clamp(away, 2., 9.);`);
  };
  mat.customProgramCacheKey = () => 'ink';
  let { geometry } = mesh;
  if (keep) {
    const p = geometry.attributes.position, { array } = geometry.index, index = [];
    for (let i = 0; i < array.length; i += 3) {
      const v = array[i];
      if (keep(p.getX(v), p.getY(v), p.getZ(v))) index.push(array[i], array[i + 1], array[i + 2]);
    }
    geometry = geometry.clone();
    geometry.setIndex(index);
  }
  const line = mesh.isSkinnedMesh ? new T.SkinnedMesh(geometry, mat) : new T.Mesh(geometry, mat);
  if (mesh.isSkinnedMesh) line.bind(mesh.skeleton, mesh.bindMatrix);
  if (mesh.morphTargetInfluences) {
    line.morphTargetDictionary = mesh.morphTargetDictionary;
    line.morphTargetInfluences = mesh.morphTargetInfluences;
  }
  line.name = 'Ink';
  line.frustumCulled = mesh.frustumCulled;
  line.raycast = () => {};
  mesh.add(line);
}

/** 윗부분이 어둡고 아래가 밝은 만화풍 눈동자. 시선 신호(주황, 빨강)도 같은 모양으로 그린다 */
const animeIris = (dark) => (color) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const dot = (x, y, rx, ry, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    ctx.fill();
  };
  ctx.fillStyle = '#fff8f6';
  ctx.fillRect(0, 0, 256, 256);
  // flipY 를 끄면 캔버스의 아래쪽이 눈의 위쪽이 된다.
  const glow = ctx.createLinearGradient(0, 232, 0, 24);
  const base = new T.Color(color), mix = (to, k) => `#${base.clone().lerp(new T.Color(to), k).getHexString()}`;
  glow.addColorStop(0, mix(dark, .72));
  glow.addColorStop(.45, color);
  glow.addColorStop(1, mix('#ffffff', .28));
  dot(128, 128, 124, 124, mix(dark, .8));
  dot(128, 128, 111, 113, glow);
  dot(128, 134, 42, 50, dark);
  dot(84, 168, 20, 17, '#ffffff');
  dot(172, 92, 10, 9, '#fff8ee');
  const map = new T.CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  return map;
};

/**
 * tools/characters/shared/anime.py 로 만든 모델의 머리.
 * iris 눈동자 색, dark 눈동자의 어두운 색, hair 머리카락 메시 이름 (제 색으로 더 밝힌다), bodyParts 몸에 붙는 메시, portrait 초상화 확대
 */
export function animeHead(model, { iris, dark, hair, bodyParts, portrait }) {
  const face = modelHead(model, { makeIris: animeIris(dark), irisColor: iris, skin: 0, hair: 0, bodyParts });
  const inner = face.head.children[0], old = face.head.getObjectByName('Face'), pos = old.geometry.attributes.position;
  // 고개를 숙여도 목이 깃을 뚫지 않게 목 아래는 몸을 따른다.
  const index = [], weight = [];
  for (let i = 0; i < pos.count; i++) {
    const w = T.MathUtils.smoothstep(-pos.getY(i), .3, .56) * T.MathUtils.smoothstep(.2 - pos.getZ(i), 0, .15);
    index.push(0, 1, 0, 0);
    weight.push(1 - w, w, 0, 0);
  }
  old.geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(index, 4));
  old.geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weight, 4));
  const skin = new T.SkinnedMesh(old.geometry, old.material);
  skin.name = 'Face';
  skin.frustumCulled = false;
  skin.castShadow = skin.receiveShadow = true;
  skin.raycast = () => {};
  // 표정 값을 공용 코드와 같이 쓴다.
  skin.morphTargetDictionary = old.morphTargetDictionary;
  skin.morphTargetInfluences = old.morphTargetInfluences;
  skin.bind(face.skeleton, new T.Matrix4());
  inner.remove(old);
  inner.add(skin);
  // 입술 둘레는 윤곽선을 빼 깨끗하게 둔다.
  const noLips = (x, y, z) => z < .2 || y > -.08 || y < -.32 || Math.abs(x) > .2;
  for (const mesh of [...inner.children]) {
    if (!mesh.isMesh || mesh.name === 'Eyes') continue;
    anime(mesh, hair.includes(mesh.name) ? .8 : .34);
    if (mesh.name !== 'Lids') ink(mesh, mesh.name === 'Face' && noLips);
  }
  face.portraitScale = portrait;
  return face;
}

/** 머리와 같은 도구로 만든 몸. 팔은 어깨에서 손끝까지 한 메시다. parts 몸통 메시 이름, hairSize 머리카락까지 포함한 머리의 반지름 [x, y, z] */
export function animeBody(model, root, body, { parts, shoulder, headAt, hairSize, glow = .62, armGlow = .34, ...rest }) {
  for (const name of parts) {
    const mesh = copyPart(model.getObjectByName(name));
    mesh.rotation.y = Math.PI;
    anime(mesh, glow);
    ink(mesh);
    body.add(mesh);
  }
  const seated = seatedModel(model, root, body, 0, { shoulder, elbowPole: [.7, -.9, .4] });
  const sleeves = [];
  root.traverse((mesh) => { if (mesh.name === 'Sleeve') sleeves.push(mesh); });
  for (const mesh of sleeves) {
    anime(mesh, armGlow);
    ink(mesh);
  }
  const center = new T.Vector3(...headAt), size = new T.Vector3(...hairSize);
  const goal = new T.Vector3(), tip = new T.Vector3(), push = new T.Vector3();
  return {
    ...seated,
    headAt,
    headScale: 1,
    temple: [.98, -.02, 5.2], // 머리를 짚는 손이 눈을 가리지 않게
    chin: [.16, -.66, 4.72],
    // 팔이 짧아진 만큼 먼 패를 놓을 때 몸을 앞으로 기울인다.
    lean(hand, extension) { body.position.z = 5.5 - .55 * extension; },
    /** 손목에서 손끝까지 몇 점을 재어, 머리카락 속으로 들어간 만큼 손을 밖으로 민다 */
    place(i, target, grip, dt, pose, tilt) {
      let palm = seated.place(i, target, grip, dt, pose, tilt);
      if (!palm) return palm;
      const side = i ? 1 : -1;
      goal.copy(target);
      for (let step = 0; step < 6; step++) {
        let depth = 0;
        for (const reach of [0, .2, .4, .62]) {
          // 팔은 어깨를 원점으로 하고 왼팔은 좌우가 뒤집혀 있다.
          tip.set(0, -reach, 0).applyQuaternion(palm.quaternion).add(palm.position);
          tip.x = side * (tip.x + shoulder[0]);
          tip.y += shoulder[1];
          tip.sub(center).divide(size);
          const far = tip.length();
          if (1 - far > depth) {
            depth = 1 - far;
            push.copy(tip).multiply(size).multiplyScalar(1 / Math.max(far, .2) - 1);
          }
        }
        if (depth < .01) break;
        goal.add(push);
        palm = seated.place(i, goal, grip, 0, pose, tilt);
      }
      return palm;
    },
    ...rest,
  };
}
