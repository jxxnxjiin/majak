import { Group } from 'three';
import { loadModel } from '../shared/model.js';
import { animeBody, animeHead } from '../shared/anime.js';
import { toy } from './toy.js';

const parts = ['Jacket', 'Lower'];
let model;

export async function load() {
  model = await loadModel(new URL('./yoyo.glb', import.meta.url), ['Lock', 'Fall', ...parts]);
}

export function createHead() {
  return animeHead(model, { iris: '#3f80c6', dark: '#0b1024', hair: ['Hair', 'Fall', 'Lock'], bodyParts: parts, portrait: 1.42 });
}

export function createBody(root, body) {
  const prop = new Group();
  toy(prop);
  root.add(prop);
  return animeBody(model, root, body, { parts, shoulder: [.631, 1.25], headAt: [0, 2.086, .088], hairSize: [.66, 1, .76], armGlow: .62 });
}
