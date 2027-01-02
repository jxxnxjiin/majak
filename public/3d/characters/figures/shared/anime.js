import * as T from 'three';
import { copyPart, modelHead, seatedModel } from './model.js';

// 그늘과 빛의 경계를 살짝 풀어 면의 모서리가 얼룩처럼 보이지 않게 한다.
const ramp = new T.DataTexture(Uint8Array.from({ length: 64 }, (_, i) => 150 + 105 * T.MathUtils.smoothstep(i / 63, .34, .62)), 64, 1, T.RedFormat);
ramp.minFilter = ramp.magFilter = T.LinearFilter;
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

/** 뒤집은 겉면을 화면에서 일정한 굵기로 넓혀 윤곽선을 그린다. 굵기는 정점 색의 알파에 들어 있다. */
function ink(mesh, color = 0x0d0b14) {
  const mat = new T.MeshBasicMaterial({ color, side: T.BackSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 color;\nvarying float vInk;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float away = length((modelViewMatrix * vec4(position, 1.)).xyz);
        transformed += normalize(normal) * .0019 * color.a * clamp(away, 2., 9.);`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvInk = color.a;');
    // 선을 넣지 않는 곳은 점 단위로 버린다. 꼭짓점을 치우면 이어진 면이 실처럼 늘어진다.
    shader.fragmentShader = 'varying float vInk;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vInk < .12) discard;');
  };
  mat.customProgramCacheKey = () => 'ink';
  const { geometry } = mesh;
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
  glow.addColorStop(0, mix(dark, .82));
  glow.addColorStop(.34, mix(dark, .3));
  glow.addColorStop(.6, color);
  glow.addColorStop(1, mix('#ffffff', .42));
  dot(128, 128, 124, 124, mix(dark, .8));
  dot(128, 128, 111, 113, glow);
  dot(128, 130, 38, 46, dark);
  dot(84, 176, 27, 25, '#ffffff');
  dot(174, 88, 14, 12, '#fff8ee');
  const map = new T.CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  return map;
};

/** 목의 한 점이 몸을 따르는 정도. 턱은 머리에, 옷깃 속은 몸에 붙는다. 앞쪽은 턱 바로 아래에서, 뒤쪽은 더 위에서 시작한다 */
function neckWeight(y, z) {
  const front = T.MathUtils.smoothstep(z, -.05, .25);
  return T.MathUtils.smoothstep(-y, .2 + .155 * front, .46 + .07 * front);
}

/**
 * tools/characters/shared/anime.py 로 만든 모델의 머리.
 * iris 눈동자 색, dark 눈동자의 어두운 색, hair 머리카락 메시 이름 (제 색으로 hairGlow 만큼 더 밝힌다), bodyParts 몸에 붙는 메시, portrait 초상화 확대,
 * line 윤곽선 색 (옅은 색 인물은 검정 대신 제 색을 어둡게 한 선이 어울린다), hang 위쪽만 고개를 따르고 아래는 몸에 남는 긴 머리
 */
export function animeHead(model, { iris, dark, hair, hairGlow = .8, bodyParts, portrait, hang = [], line }) {
  const face = modelHead(model, { makeIris: animeIris(dark), irisColor: iris, skin: 0, hair: 0, bodyParts });
  const inner = face.head.children[0];
  // 고개를 숙여도 목이 깃을 뚫지 않게 목 아래는 몸을 따른다.
  const split = (name, bodyWeight) => {
    const old = face.head.getObjectByName(name), pos = old.geometry.attributes.position, index = [], weight = [];
    for (let i = 0; i < pos.count; i++) {
      const w = bodyWeight(pos.getY(i), pos.getZ(i));
      index.push(0, 1, 0, 0);
      weight.push(1 - w, w, 0, 0);
    }
    old.geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(index, 4));
    old.geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weight, 4));
    const skin = new T.SkinnedMesh(old.geometry, old.material);
    skin.name = name;
    skin.frustumCulled = false;
    skin.castShadow = skin.receiveShadow = true;
    skin.raycast = () => {};
    // 표정 값을 공용 코드와 같이 쓴다.
    skin.morphTargetDictionary = old.morphTargetDictionary;
    skin.morphTargetInfluences = old.morphTargetInfluences;
    skin.bind(face.skeleton, new T.Matrix4());
    inner.remove(old);
    inner.add(skin);
  };
  split('Face', neckWeight);
  for (const name of hang) split(name, (y) => T.MathUtils.smoothstep(-y, .2, .68));
  // 카메라가 위에서 내려다봐 앞머리가 눈을 덮으므로 얼굴을 조금 들어 둔다.
  inner.rotation.x = .13;
  for (const mesh of [...inner.children]) {
    if (!mesh.isMesh || mesh.name === 'Eyes') continue;
    anime(mesh, hair.includes(mesh.name) ? hairGlow : .5);
    if (mesh.name !== 'Lids') ink(mesh, line);
  }
  face.portraitScale = portrait;
  return face;
}

/** 머리와 같은 도구로 만든 몸. 팔은 어깨에서 손끝까지 한 메시다. parts 몸통 메시 이름, hairSize 머리카락까지 포함한 머리의 반지름 [x, y, z] */
export function animeBody(model, root, body, { parts, shoulder, headAt, hairSize, glow = .62, armGlow = .5, line, ...rest }) {
  for (const name of parts) {
    const mesh = copyPart(model.getObjectByName(name));
    mesh.rotation.y = Math.PI;
    anime(mesh, glow);
    ink(mesh, line);
    body.add(mesh);
  }
  const seated = seatedModel(model, root, body, 0, { shoulder, elbowPole: [.7, -.9, .4] });
  const sleeves = [];
  root.traverse((mesh) => { if (mesh.name === 'Sleeve') sleeves.push(mesh); });
  for (const mesh of sleeves) {
    anime(mesh, armGlow);
    ink(mesh, line);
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
