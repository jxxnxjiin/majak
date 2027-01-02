import { loadModel } from '../shared/model.js';
import { animeBody, animeHead } from '../shared/anime.js';

const parts = ['Coat', 'Lower'];
const line = 0x6e4a3a; // 옅은 머리와 옷에 검은 선이 뜨지 않게 갈색으로 긋는다
let model;

export async function load() {
  model = await loadModel(new URL('./fennec.glb', import.meta.url), ['Lock', 'Ears', ...parts]);
}

/** 큰 귀가 화면 밖으로 나가지 않게 조금 작게 앉힌다 */
export const seatSize = (seat, size) => Math.min(size, seat === 2 ? 1.4 : .92);

export function createHead() {
  // 들킴 신호(주황, 빨강)와 헷갈리지 않게 레몬빛에 가까운 노랑을 쓴다.
  return animeHead(model, { iris: '#e9ae1e', dark: '#2b1a08', hair: ['Hair', 'Lock', 'Ears'], hairGlow: .36, line, bodyParts: parts, portrait: 1.2 });
}

export function createBody(root, body) {
  return animeBody(model, root, body, { parts, shoulder: [.56, 1.27], headAt: [0, 2.086, .088], hairSize: [.66, .72, .7], glow: .46, armGlow: .46, line });
}
