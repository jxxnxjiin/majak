import { loadModel } from '../shared/model.js';
import { animeBody, animeHead } from '../shared/anime.js';

const parts = ['Dress', 'Lower'];
let model;

export async function load() {
  model = await loadModel(new URL('./yeonhwa.glb', import.meta.url), ['Lock', 'Flowers', ...parts]);
}

/** 왼쪽 자리에서 만두머리가 화면 밖으로 나가지 않게 조금 작게 앉힌다 */
export const seatSize = (seat, size) => (seat === 3 ? Math.min(size, 1.08) : size);

export function createHead() {
  return animeHead(model, { iris: '#a85a24', dark: '#2a120c', hair: ['Hair', 'Lock'], bodyParts: parts, portrait: 1.42 });
}

export function createBody(root, body) {
  return animeBody(model, root, body, { parts, shoulder: [.515, 1.31], headAt: [0, 2.086, .088], hairSize: [.66, .8, .76], glow: .42 });
}
