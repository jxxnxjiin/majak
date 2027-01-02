import { loadModel } from '../shared/model.js';
import { animeBody, animeHead } from '../shared/anime.js';

const parts = ['Dress', 'Lower'];
const line = 0x553034; // 금발에 검은 선이 뜨지 않게 짙은 적갈색으로 긋는다
let model;

export async function load() {
  model = await loadModel(new URL('./roze.glb', import.meta.url), ['Lock', 'Extra', ...parts]);
}

export function createHead() {
  return animeHead(model, { iris: '#b2385a', dark: '#2c0d1c', hair: ['Hair', 'Lock'], hairGlow: .5, line, bodyParts: parts, portrait: 1.2 });
}

export function createBody(root, body) {
  return animeBody(model, root, body, { parts, shoulder: [.44, 1.40], headAt: [0, 2.086, .088], hairSize: [.61, .76, .71], glow: .5, line });
}
