/** 패 모델. 번호 체계는 src/core/tiles.ts 와 같음 (id = kind*4 + copy, 적5 = 16/52/88). */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { W, H, D, isRed } from './layout.js';
import { faceCanvas } from './faces.js';
export { faceCanvas };

const BACK = 0.09; // 뒷면 색 판의 두께
const painted = (geo, hex) => {
  const c = new THREE.Color(hex), n = geo.attributes.position.count;
  return geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => c.toArray()).flat(), 3));
};
/** 몸과 뒷면은 한 덩어리로 그린다. 패가 136장이라 그리기 횟수가 크게 준다 */
const tileGeo = mergeGeometries([
  painted(new RoundedBoxGeometry(W * 0.97, H * 0.97, D - BACK + 0.014, 2, 0.033).translate(0, 0, BACK / 2), 0xf3e8ce),
  painted(new RoundedBoxGeometry(W * 0.97, H * 0.97, BACK + 0.014, 2, 0.026).translate(0, 0, -(D - BACK) / 2), 0x70142a),
]);
const faceGeo = new THREE.PlaneGeometry(W * 0.86, H * 0.88).translate(0, 0, D / 2 + 0.0085);
const tileMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.31 });

// 각 칸에 8px 여백을 둬 밉맵에서 이웃 무늬가 섞이지 않게 한다.
const faceIndex = (id) => isRed(id) ? 34 + Math.floor(id / 36) : id >> 2;
function faceMaterial(quality) {
  const c = document.createElement('canvas');
  c.width = 8 * 208; c.height = 5 * 280;
  const g = c.getContext('2d');
  const ids = [...Array.from({ length: 34 }, (_, k) => k * 4 + 1), 16, 52, 88];
  ids.forEach((id, i) => g.drawImage(faceCanvas(id), i % 8 * 208 + 8, Math.floor(i / 8) * 280 + 8));
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = quality === 'high' ? 16 : 4;
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute vec2 cell;\n' + shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vMapUv = (cell + (vMapUv * vec2(192., 264.) + 8.) / vec2(208., 280.)) / vec2(8., 5.);
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec4 ink = texture2D(map, vMapUv, -0.6);
      // 문양의 알파를 깊이로 써서 음각 아래 모서리에만 빛이 걸린다.
      float bevel = dFdy(ink.a) - 0.45 * dFdx(ink.a);
      ink.rgb *= 1.0 + 0.6 * min(bevel, 0.0);
      ink.rgb += vec3(0.32, 0.27, 0.20) * max(bevel, 0.0);
      diffuseColor *= ink;
    `);
  };
  return mat;
}

// 패 테두리 (도라, 방금 버린 패 등)
const frameTex = (() => {
  const c = document.createElement('canvas');
  c.width = 192; c.height = 264;
  const g = c.getContext('2d');
  g.strokeStyle = g.shadowColor = '#fff'; g.lineWidth = 12; g.shadowBlur = 10;
  g.beginPath(); g.roundRect(11, 11, 170, 242, 22); g.stroke();
  return new THREE.CanvasTexture(c);
})();
const frameGeo = new THREE.PlaneGeometry(W * 0.97, H * 0.97).translate(0, 0, D / 2 + 0.01);
const FRAMES = Object.fromEntries(Object.entries({ selected: 0xffdb59, call: 0xff4a26, same: 0x3fb4ff, last: 0xffffff, dora: 0xffa51f })
  .map(([k, color]) => [k, new THREE.Color(color)]));

function contactShadows() {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  g.shadowColor = '#000'; g.shadowBlur = 12;
  g.beginPath(); g.roundRect(16, 16, 64, 64, 8); g.fill();
  return new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.46, depthWrite: false }), 136);
}

/** 화면에는 본체·문양·테두리를 각각 한 번씩 그리고 손패 선택에는 개별 메시를 쓴다. */
export function createTileBatch(scene, theme, quality) {
  const material = theme === 'cyber' ? tileMat.clone() : tileMat;
  if (theme === 'cyber') {
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        if (vColor.g < 0.1) {
          diffuseColor.rgb = vec3(0.005, 0.045, 0.12);
          totalEmissiveRadiance = vec3(0.0, 0.55, 0.92) * smoothstep(0.55, 0.99, 1.0 - abs(normalize(vNormal).z));
        } else {
          diffuseColor.rgb = vec3(0.72, 0.93, 1.0);
          totalEmissiveRadiance = vec3(0.035, 0.12, 0.16);
        }
      `);
    };
  }
  const bodies = new THREE.InstancedMesh(tileGeo, material, 136);
  bodies.castShadow = bodies.receiveShadow = true;
  const cells = new THREE.InstancedBufferAttribute(new Float32Array(136 * 2), 2);
  const faces = new THREE.InstancedMesh(faceGeo.clone().setAttribute('cell', cells), faceMaterial(quality), 136);
  const frames = new THREE.InstancedMesh(frameGeo, new THREE.MeshBasicMaterial({
    map: frameTex, transparent: true, toneMapped: false,
  }), 136);
  frames.setColorAt(0, FRAMES.dora);
  frames.renderOrder = 1;
  const shadows = contactShadows(), footprint = new THREE.Object3D();
  shadows.renderOrder = -1;
  const batches = [bodies, faces, frames, shadows];
  for (const mesh of batches) {
    mesh.count = 0;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  return (tiles) => {
    for (const mesh of batches) mesh.count = 0;
    for (const { mesh, spot, tween } of tiles) {
      if (tween?.time < 0) continue;
      mesh.updateMatrixWorld();
      bodies.setMatrixAt(bodies.count++, mesh.matrixWorld);
      if (mesh.position.y < 0.38 || spot.selected) {
        footprint.position.set(mesh.position.x, 0.003, mesh.position.z);
        footprint.rotation.y = (spot.rel + Number(spot.side)) * Math.PI / 2;
        footprint.scale.set(W * 1.5, 1, (spot.pose === 'stand' ? D : H) * 1.5);
        footprint.updateMatrix();
        shadows.setMatrixAt(shadows.count++, footprint.matrix);
      }
      if (spot.id === null) continue;
      const i = faceIndex(spot.id);
      cells.setXY(faces.count, i % 8, 4 - Math.floor(i / 8));
      faces.setMatrixAt(faces.count++, mesh.matrixWorld);
      if (spot.selected || spot.mark) {
        frames.setColorAt(frames.count, spot.selected ? FRAMES.selected : FRAMES[spot.mark]);
        frames.setMatrixAt(frames.count++, mesh.matrixWorld);
      }
    }
    for (const mesh of batches) mesh.instanceMatrix.needsUpdate = true;
    cells.needsUpdate = frames.instanceColor.needsUpdate = true;
  };
}

export const createTile = () => new THREE.Mesh(tileGeo, tileMat);
