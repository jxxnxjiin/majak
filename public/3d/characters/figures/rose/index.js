import { loadModel, modelHead, copyPart, seatedModel } from '../shared/model.js';

const bodyParts = ['Dress', 'Lace', 'Jewels', 'Skirt', 'Garland', 'Legs'];
let model;

export async function load() {
  model = await loadModel(new URL('./rose.glb', import.meta.url), ['Band', 'Bows', 'Crown', 'Fall', ...bodyParts]);
}

export function createHead() {
  // GLB의 눈 그림은 같은 하이라이트를 쓰는 세 색을 가로로 잇는다.
  const atlas = model.getObjectByName('Eyes').material.map;
  const irisMaps = Object.fromEntries(['away', 'turning', 'watching'].map((name, i) => {
    const map = atlas.clone();
    map.offset.x = i / 3;
    return [name, map];
  }));
  const face = modelHead(model, {
    irisMaps, skin: 0xffcaba, glow: 0, hair: 0xbc773a, sheen: [.066, .045, .027], bodyParts,
  });
  face.head.traverse((m) => {
    if (m.name === 'Eyes' || m.name === 'Lids') m.castShadow = false;
    if (['Face', 'Crown', 'Bows', 'Band'].includes(m.name)) soften(m.material);
  });
  return { ...face, portraitScale: .73 };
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

export function createBody(root, body) {
  for (const name of bodyParts) {
    const mesh = copyPart(model.getObjectByName(name));
    mesh.rotation.y = Math.PI;
    soften(mesh.material);
    body.add(mesh);
  }
  const figure = seatedModel(model, root, body, 0x180c10);
  root.traverse((m) => { if (m.name === 'Sleeve') soften(m.material); });
  return { ...figure, headAt: [0, 2.065, 0], headScale: 1, rest: [1.24, .2, 4.11], standing: [1.49, -.435, 4.97] };
}
