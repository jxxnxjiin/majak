import { loadModel } from '../shared/model.js';
import { animeBody, animeHead } from '../shared/anime.js';

const parts = ['Shirt', 'Lower'];
let model;

export async function load() {
  model = await loadModel(new URL('./bichwi.glb', import.meta.url), ['Lock', 'Ears', 'Braid', ...parts]);
}

export function createHead() {
  return animeHead(model, { iris: '#5fa873', dark: '#0f2a1e', hair: ['Hair', 'Lock', 'Ears', 'Braid'], hang: ['Braid'], hairGlow: .6, bodyParts: parts, portrait: 1.3 });
}

export function createBody(root, body) {
  return animeBody(model, root, body, { parts, shoulder: [.46, 1.36], headAt: [0, 2.086, .088], hairSize: [.72, .74, .82], glow: .5 });
}
