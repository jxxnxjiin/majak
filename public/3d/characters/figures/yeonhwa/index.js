import { loadModel, modelHead, copyPart, seatedModel } from '../shared/model.js';
import { damask } from '../shared/mesh.js';

const bodyParts = ['Jacket', 'Trim', 'Collar'];
let model;

export async function load() {
  model = await loadModel(new URL('./yeonhwa.glb', import.meta.url), ['Pins', 'Flowers', ...bodyParts]);
}

export function createHead() {
  return modelHead(model, {
    irisColor: '#75422e', skin: 0xffbd96, hair: 0x100914, sheen: [.009, .005, .009], bodyParts, sway: ['Pins', 'Flowers'], glow: .15,
  });
}

export function createBody(root, body) {
  for (const name of bodyParts) {
    const mesh = copyPart(model.getObjectByName(name));
    mesh.rotation.y = Math.PI;
    if (name === 'Jacket') damask(mesh.material, 1.3);
    body.add(mesh);
  }
  return seatedModel(model, root, body, 0x291120);
}
