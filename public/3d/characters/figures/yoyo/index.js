import * as T from 'three';
import { SCALE } from '../shared/seated.js';
import { loadModel, modelHead, copyPart, seatedModel } from '../shared/model.js';
import { outfit } from './costume.js';
import { meteor } from './meteor.js';

let model;

export async function load() {
  model = await loadModel(new URL('./yoyo.glb', import.meta.url), ['Lock', 'Fall', 'Star']);
}

export function createHead() {
  return modelHead(model, { irisColor: '#414262', skin: 0xffcbd7, hair: 0x0a0f2a });
}

// 꾸미기에서 다시 고를 때 수만 개의 정점을 새로 계산하지 않는다.
let jacket, weapon;
export function createBody(root, body) {
  if (!jacket) {
    weapon = new T.Group();
    meteor(weapon);
    jacket = new T.Group();
    jacket.rotation.y = Math.PI;
    jacket.scale.setScalar(SCALE);
    jacket.position.y = -4.7 * SCALE - .55;
    outfit(jacket);
  }
  root.add(copyPart(weapon));
  body.add(copyPart(jacket));
  return seatedModel(model, root, body, 0x101937);
}
