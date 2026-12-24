/** 패 모델. 번호 체계는 src/core/tiles.ts 와 같음 (id = kind*4 + copy, 적5 = 16/52/88). */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { W, H, D } from './layout.js';

const kindOf = (id) => id >> 2;
const isRed = (id) => id === 16 || id === 52 || id === 88;

const BACK = 0.09; // 뒷면 색 판의 두께
const painted = (geo, hex) => {
  const c = new THREE.Color(hex), n = geo.attributes.position.count;
  return geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => c.toArray()).flat(), 3));
};
/** 몸과 뒷면은 한 덩어리로 그린다. 패가 136장이라 그리기 횟수가 크게 준다 */
const tileGeo = mergeGeometries([
  painted(new RoundedBoxGeometry(W * 0.97, H * 0.97, D - BACK + 0.03, 3, 0.03).translate(0, 0, BACK / 2), 0xe9dfc6),
  painted(new RoundedBoxGeometry(W * 0.97, H * 0.97, BACK + 0.03, 3, 0.03).translate(0, 0, -(D - BACK) / 2), 0x8a1c1c),
]);
const faceGeo = new THREE.PlaneGeometry(W * 0.86, H * 0.88).translate(0, 0, D / 2 + 0.0165);
const tileMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36 });

const INK = '#0c1010', RED = '#a80f12', GREEN = '#07552a', BLUE = '#0f2c6b';
const SERIF = '"Noto Serif CJK JP", "Noto Serif KR", "Yu Mincho", "Batang", serif';

/** 통수/삭수 배치: [x, y] 는 -1..1 */
const ROWS = {
  1: [[0]], 2: [[0], [0]], 3: [[-.6], [0], [.6]], 4: [[-.5, .5], [-.5, .5]], 5: [[-.6, .6], [0], [-.6, .6]],
  6: [[-.5, .5], [-.5, .5], [-.5, .5]], 7: [[0], [-.6, 0, .6], [-.6, 0, .6]],
  8: [[-.5, .5], [-.5, .5], [-.5, .5], [-.5, .5]], 9: [[-.6, 0, .6], [-.6, 0, .6], [-.6, 0, .6]],
};

/** 임시로 직접 그린 패 그림. 나중에 이미지로 바꾸려면 이 함수만 교체 */
export function faceCanvas(id) {
  const k = kindOf(id), red = isRed(id);
  const c = document.createElement('canvas');
  c.width = 192; c.height = 264;
  const g = c.getContext('2d');
  const text = (s, y, size, color) => {
    g.fillStyle = color;
    g.font = `bold ${size}px ${SERIF}`;
    g.fillText(s, 96, y);
  };
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const n = (k % 9) + 1;
  if (k < 9) {
    text('一二三四五六七八九'[k], 76, 112, red ? RED : INK);
    text('萬', 190, 112, RED);
  } else if (k < 27) {
    const rows = ROWS[n], gap = 216 / rows.length;
    rows.forEach((xs, r) => xs.forEach((x, i) => {
      const px = 96 + x * 92, py = 132 + (r - (rows.length - 1) / 2) * gap;
      const color = red ? RED : n === 1 ? RED : [GREEN, BLUE, RED][(r + i) % 3];
      if (k < 18) {
        const rad = n === 1 ? 74 : Math.min(gap * 0.42, 38);
        g.lineWidth = rad * 0.28; g.strokeStyle = color; g.fillStyle = color;
        g.beginPath(); g.arc(px, py, rad * 0.8, 0, 7); g.stroke();
        g.beginPath(); g.arc(px, py, rad * 0.32, 0, 7); g.fill();
      } else {
        const h = n === 1 ? 190 : gap * 0.86, w = n === 1 ? 46 : 30;
        g.fillStyle = red ? RED : n === 1 ? GREEN : (r + i) % 3 === 2 ? BLUE : GREEN;
        g.beginPath(); g.roundRect(px - w / 2, py - h / 2, w, h, w / 2); g.fill();
        g.fillStyle = '#e9dfc6'; g.fillRect(px - w / 2, py - 3, w, 6);
      }
    }));
  } else if (k === 31) {
    g.strokeStyle = BLUE; g.lineWidth = 9; g.strokeRect(26, 26, 140, 212);
  } else {
    text('東南西北白發中'[k - 27], 134, 164, k === 32 ? GREEN : k === 33 ? RED : INK);
  }
  return c;
}

const SHARPER = '-0.8';
const faceCache = new Map();
function faceMaterial(id) {
  const key = isRed(id) ? `r${id}` : kindOf(id);
  if (!faceCache.has(key)) {
    const tex = new THREE.CanvasTexture(faceCanvas(id));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    // 빛을 반사하는 재질이면 조명 아래 놓인 패의 그림이 하얗게 날아간다
    const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true });
    // 멀리 있는 패는 줄인 그림을 쓰는데 기본값은 뿌옇다. 한 단계 가까이 또렷한 그림을 쓴다
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `diffuseColor *= texture2D( map, vMapUv, ${SHARPER} );`);
    };
    faceCache.set(key, mat);
  }
  return faceCache.get(key);
}

/** 패 그림을 모두 그려 그래픽 카드에 올린다. 안 하면 새 패가 처음 보일 때마다 조금씩 멈칫한다 */
export function prepareFaces(renderer) {
  for (let kind = 0; kind < 34; kind++) for (const copy of [0, 1]) renderer.initTexture(faceMaterial(kind * 4 + copy).map);
}

// 패 테두리 (도라, 방금 버린 패 등)
const frameTex = (() => {
  const c = document.createElement('canvas');
  c.width = 192; c.height = 264;
  const g = c.getContext('2d');
  g.strokeStyle = '#fff'; g.lineWidth = 22;
  g.beginPath(); g.roundRect(11, 11, 170, 242, 22); g.stroke();
  return new THREE.CanvasTexture(c);
})();
const frameGeo = new THREE.PlaneGeometry(W * 0.97, H * 0.97).translate(0, 0, D / 2 + 0.019);
const FRAMES = Object.fromEntries(Object.entries({ call: 0xff4a26, same: 0x3fb4ff, last: 0xffffff, dora: 0xffa51f })
  .map(([k, color]) => [k, new THREE.MeshBasicMaterial({ map: frameTex, color, transparent: true, toneMapped: false })]));

export function setFrame(tile, mark) {
  const { frame } = tile.userData;
  frame.visible = mark !== null;
  if (mark !== null) frame.material = FRAMES[mark];
}

/** 앞면이 +z 를 보고 서 있는 패. id 가 null 이면 앞면을 그리지 않음 (남의 패) */
export function createTile(id = null) {
  const root = new THREE.Group();
  const body = new THREE.Mesh(tileGeo, tileMat);
  body.castShadow = body.receiveShadow = true;
  root.add(body);
  if (id !== null) root.add(new THREE.Mesh(faceGeo, faceMaterial(id)));
  const frame = new THREE.Mesh(frameGeo, FRAMES.dora);
  frame.visible = false;
  root.userData.frame = frame;
  root.add(frame);
  return root;
}
