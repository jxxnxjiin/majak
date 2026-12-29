import { loadModel, modelHead, copyPart, seatedModel } from '../shared/model.js';

const bodyParts = ['Dress', 'Lace', 'Jewels', 'Skirt', 'Garland', 'Legs'];
let model;

export async function load() {
  model = await loadModel(new URL('./rose.glb', import.meta.url), ['Band', 'Bows', 'Crown', 'Fall', 'Lock', ...bodyParts]);
}

export function createHead() {
  // GLB의 눈 그림은 같은 하이라이트를 쓰는 세 색을 가로로 잇는다.
  const irisAtlas = model.getObjectByName('Eyes').material.map.clone();
  const face = modelHead(model, {
    irisAtlas, riichiSmile: .16, skin: 0xffcaba, glow: .083, hair: 0xffeddb, sheen: [.095, .079, .064], bodyParts,
  });
  face.head.traverse((m) => {
    if (['Hair', 'Fall', 'Lock'].includes(m.name)) {
      // 방 안의 붉은 빛을 줄이되 가닥별 명암과 넓은 윤기는 남긴다.
      const strands = m.material.onBeforeCompile;
      m.material.onBeforeCompile = (shader) => {
        strands(shader);
        shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
          #include <color_fragment>
          totalEmissiveRadiance *= .19 + .99 * diffuseColor.rgb;
        `);
      };
    }
    if (m.name === 'Eyes' || m.name === 'Lids') m.castShadow = false;
    if (['Face', 'Crown', 'Bows', 'Band'].includes(m.name)) soften(m.material);
  });
  return { ...face, portraitScale: .68 };
}

// 어두운 방에서 그늘진 부분에도 원단의 색을 남긴다.
function soften(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * .32;
    `);
  };
}

// 맞은편에서 들썩일 때도 티아라 끝이 기본 시야 안에 남는다.
export function seatSize(seat, size) {
  return seat === 2 ? Math.min(size, 1.42) : size;
}

export function createBody(root, body) {
  for (const name of bodyParts) {
    const mesh = copyPart(model.getObjectByName(name));
    mesh.rotation.y = Math.PI;
    soften(mesh.material);
    body.add(mesh);
  }
  const figure = seatedModel(model, root, body, 0x180c10, { elbowPole: [.31, -.95, -.48] });
  root.traverse((m) => { if (m.name === 'Sleeve') soften(m.material); });
  return {
    ...figure, headAt: [0, 2.065, 0], headScale: 1,
    // 확대된 대국 좌석에서는 손끝이 세워 둔 패 뒤에 머물게 한다.
    rest: [1.23, .2, root.scale.x > 1 ? 4.1 : 3.84], standing: [1.49, -.435, 4.97],
    temple: [.83, -.37, 4.18], chin: [.231, -.738, 4.428],
    sleeve: [-1.3, .62 + .65 * body.position.y, 4.16],
  };
}
