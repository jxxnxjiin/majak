import { loadModel } from '../shared/model.js';
import { animeBody, animeHead } from '../shared/anime.js';

const parts = ['Dress', 'Lower'];
const line = 0x3a0d10; // 다홍 머리에 검은 선이 뜨지 않게 짙은 적갈색으로 긋는다
let model;

export async function load() {
  model = await loadModel(new URL('./yeonhwa.glb', import.meta.url), ['Lock', 'Flowers', ...parts]);
}

/** 왼쪽 자리에서 만두머리가 화면 밖으로 나가지 않게 조금 작게 앉힌다 */
export const seatSize = (seat, size) => (seat === 3 ? Math.min(size, 1.08) : size);

export function createHead() {
  return animeHead(model, { iris: '#a85a24', dark: '#2a120c', hair: ['Hair', 'Lock'], hairGlow: .5, line, bodyParts: parts, portrait: 1.42 });
}

export function createBody(root, body) {
  return animeBody(model, root, body, { parts, shoulder: [.515, 1.31], headAt: [0, 2.086, .088], hairSize: [.61, .78, .7], glow: .42, line });
}
