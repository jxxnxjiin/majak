/**
 * 동물 머리 만들기와 초상화. 3D 파일 없이 공과 원뿔을 붙여 만든다.
 * 얼굴은 -z 를 본다.
 */
import * as THREE from 'three';

const R = 0.74; // 머리 반지름
export const SPECIES = {
  cat: { fur: 0xf0a04b, light: 0xfff1dc, coat: 0x34506e, tie: 0xe04a3a },
  dog: { fur: 0xc98f5a, light: 0xfff4e4, coat: 0x7a3030, tie: 0xf2c14e },
  chick: { fur: 0xffd84d, light: 0xffeb9a, coat: 0x3f6b45, tie: 0xff7f50 },
  owl: { fur: 0x8a6a52, light: 0xf3e2c6, coat: 0x4a3a6a, tie: 0xf2c14e },
  raccoon: { fur: 0x8d929b, light: 0xf2f2f0, coat: 0x2f4a3e, tie: 0xe04a3a },
};

export const soft = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
const sphere = new THREE.SphereGeometry(1, 28, 20);
export function add(parent, geo, material, [x, y, z], scale = [1, 1, 1], rotation = [0, 0, 0]) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.scale.set(...[scale].flat().length === 1 ? [scale, scale, scale] : scale);
  m.rotation.set(...rotation);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
/** 머리 겉면의 점 (x, y 를 주면 앞쪽 z) */
const on = (x, y, out = 0) => [x, y, -Math.sqrt(Math.max(0, R * R - x * x - y * y)) - out];

/** 귀, 무늬, 입: 동물마다 다른 부분 */
const FEATURES = {
  cat(h, fur, light, dark, pink) {
    const ear = new THREE.ConeGeometry(0.27, 0.46, 4);
    for (const s of [-1, 1]) {
      add(h, ear, fur, [s * 0.44, 0.68, 0.02], [1, 1, 0.6], [0, 0, -s * 0.38]);
      add(h, ear, pink, [s * 0.43, 0.66, -0.09], [0.6, 0.66, 0.4], [0, 0, -s * 0.38]);
      for (const y of [-0.12, -0.22]) add(h, new THREE.CylinderGeometry(0.008, 0.008, 0.5), light, [s * 0.68, y, -0.5], 1, [0, s * 0.5, Math.PI / 2 + s * (y + 0.17) * 3]);
      add(h, sphere, light, on(s * 0.11, -0.22), [0.16, 0.12, 0.1]);
    }
    for (const x of [-0.17, 0, 0.17]) add(h, sphere, soft(0xc26f25), on(x, 0.58 - Math.abs(x) * 0.3, -0.01), [0.035, 0.13, 0.04], [0.8, 0, 0]);
    add(h, sphere, pink, on(0, -0.13, 0.07), [0.055, 0.04, 0.04]);
  },
  dog(h, fur, light, dark) {
    const brown = soft(0x7d4f2c);
    for (const s of [-1, 1]) add(h, sphere, brown, [s * 0.74, 0.12, 0], [0.17, 0.46, 0.27], [0, 0, s * 0.28]);
    add(h, sphere, brown, on(0.27, 0.12, -0.05), [0.24, 0.26, 0.09], [0, -0.35, 0]);
    add(h, sphere, light, on(0, -0.22, -0.02), [0.3, 0.23, 0.22]);
    add(h, sphere, dark, on(0, -0.1, 0.2), [0.1, 0.07, 0.06]);
    add(h, sphere, soft(0xf27d8a), on(0, -0.42, 0.06), [0.08, 0.13, 0.04], [0.3, 0, 0]);
  },
  chick(h, fur, light) {
    const orange = soft(0xff8a2a);
    add(h, new THREE.ConeGeometry(0.16, 0.26, 4), orange, on(0, -0.12, 0.1), [1.25, 1, 0.7], [-Math.PI / 2, 0, 0]);
    for (const s of [-1, 0, 1]) add(h, sphere, fur, [s * 0.1, 0.8 - Math.abs(s) * 0.05, 0.05], [0.055, 0.17, 0.055], [0, 0, -s * 0.5]);
  },
  owl(h, fur, light) {
    for (const s of [-1, 1]) {
      add(h, new THREE.ConeGeometry(0.17, 0.42, 8), fur, [s * 0.47, 0.66, 0], [1, 1, 0.7], [0, 0, -s * 0.6]);
      add(h, sphere, light, on(s * 0.27, 0.05, -0.05), [0.29, 0.31, 0.1], [0, s * 0.36, 0]);
    }
    add(h, new THREE.ConeGeometry(0.09, 0.22, 4), soft(0xffa630), on(0, -0.12, 0.05), 1, [Math.PI + 0.5, 0, 0]);
  },
  raccoon(h, fur, light, dark) {
    const mask = soft(0x3a3d45);
    for (const s of [-1, 1]) {
      add(h, sphere, fur, [s * 0.5, 0.62, 0.02], [0.23, 0.23, 0.12]);
      add(h, sphere, light, [s * 0.5, 0.61, -0.07], [0.14, 0.14, 0.08]);
      add(h, sphere, mask, on(s * 0.3, 0.02, -0.05), [0.27, 0.19, 0.09], [0, s * 0.4, -s * 0.35]);
      add(h, sphere, light, on(s * 0.3, 0.29, -0.04), [0.2, 0.07, 0.07], [0, s * 0.4, -s * 0.25]);
    }
    add(h, sphere, light, on(0, -0.24, -0.02), [0.24, 0.17, 0.18]);
    add(h, sphere, dark, on(0, -0.15, 0.15), [0.08, 0.06, 0.05]);
  },
};

/** 머리 하나. eyes 색과 표정(mood: null / 'happy' / 'sad'), 깜빡임을 바꿀 수 있다 */
export function createHead(species) {
  const { fur, light } = SPECIES[species];
  const head = new THREE.Group(), furMat = soft(fur), dark = soft(0x2a1c18), pink = soft(0xff9aa2);
  add(head, sphere, furMat, [0, 0, 0], [R * 1.06, R, R]);
  FEATURES[species](head, furMat, soft(light), dark, pink);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1c1210 }), white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const arc = new THREE.TorusGeometry(0.095, 0.024, 8, 16, Math.PI);
  const eyes = [-1, 1].map((s) => {
    const open = new THREE.Group(), closed = add(head, arc, dark, on(s * 0.29, 0.02, 0.04), 1, [0, s * 0.4, 0]);
    open.position.set(...on(s * 0.29, 0.05, 0.01));
    head.add(open);
    add(open, sphere, eyeMat, [0, 0, 0], [0.105, 0.13, 0.06]).castShadow = false;
    add(open, sphere, white, [0.035, 0.05, -0.05], 0.034).castShadow = false;
    add(head, sphere, pink, on(s * 0.45, -0.17, -0.02), [0.1, 0.06, 0.04], [0, s * 0.65, 0]).castShadow = false;
    return { open, closed };
  });
  let mood = null;
  const setMood = (next) => {
    mood = next;
    for (const e of eyes) {
      e.open.visible = !mood;
      e.closed.visible = !!mood;
      e.closed.rotation.z = mood === 'sad' ? Math.PI : 0; // ^ ^ 와 ᴗ ᴗ
    }
  };
  setMood(null);
  return {
    head,
    setMood,
    setEyeColor: (hex) => eyeMat.color.setHex(hex),
    /** 가끔 눈을 깜빡인다 */
    blink(t) { const k = t % 3.7 < 0.13 ? 0.1 : 1; for (const e of eyes) e.open.scale.y = k; },
  };
}

/** 동물별 초상화 (data URL). 게임 화면과 같은 렌더러를 잠깐 빌려 쓴다. 부른 쪽이 크기를 되돌려야 한다 */
export function drawPortraits(renderer) {
  const SIZE = 192;
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.set(-0.5, 0.25, -3.9);
  camera.lookAt(0, 0.1, 0);
  return Object.fromEntries(Object.keys(SPECIES).map((species) => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x7c1a14);
    const key = new THREE.DirectionalLight(0xfff0dd, 2.6);
    key.position.set(-2, 3, -4);
    scene.add(createHead(species).head, key, new THREE.HemisphereLight(0xffffff, 0x8a5a44, 2));
    renderer.render(scene, camera);
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    c.getContext('2d').drawImage(renderer.domElement, 0, 0);
    return [species, c.toDataURL()];
  }));
}
