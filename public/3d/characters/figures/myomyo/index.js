import { loadModel } from '../shared/model.js';
import { animeBody, animeHead } from '../shared/anime.js';

const parts = ['Jacket', 'Lower'];
let model;

export async function load() {
  model = await loadModel(new URL('./myomyo.glb', import.meta.url), ['Lock', 'Ears', 'Flowers', ...parts]);
}

export function createHead() {
  return animeHead(model, { iris: '#cf2233', dark: '#2a0a10', hair: ['Hair', 'Lock'], bodyParts: parts, portrait: 1.25 });
}

export function createBody(root, body) {
  return animeBody(model, root, body, { parts, shoulder: [.43, 1.42], headAt: [0, 2.086, .088], hairSize: [.74, .78, .88], glow: .5 });
}
