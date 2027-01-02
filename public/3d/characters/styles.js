/** 사람을 꾸미는 부품. 모두 (붙일 곳, kit, 설정) 을 받아 3D 로 붙인다. 이름은 recipe.js 의 고르기 목록에 나온다 */
import { bowler, bowTie } from './parts.js';

/** 머리통을 덮는 머리카락 */
function cap(h, { THREE, add }, mat, line = 0.52, puff = 1) {
  add(h, new THREE.SphereGeometry(1, 40, 24, 0, Math.PI * 2, 0, Math.PI / 2), mat, [0, 0.01, 0.02], [0.8 * puff, 0.8 * puff, 0.81 * puff], [line, 0, 0]);
}
/** 뒤통수부터 목까지 */
const back = (h, { add, ball }, mat, low, width = 0.78) => add(h, ball, mat, [0, (0.35 + low) / 2, 0.3], [width, (0.5 - low) / 2 + 0.15, 0.5]);
/** 귀 앞으로 내려오는 옆머리 */
const sides = (h, { add, ball }, mat, low, w = 0.1) => { for (const s of [-1, 1]) add(h, ball, mat, [s * 0.67, (0.3 + low) / 2, -0.2], [w, (0.35 - low) / 2 + 0.08, 0.17], [0, 0, s * 0.06]); };

const HAIR = {
  bald() {},
  short(h, kit, mat) { cap(h, kit, mat); back(h, kit, mat, -0.15, 0.74); sides(h, kit, mat, 0.02, 0.07); },
  bob(h, kit, mat) { cap(h, kit, mat, 0.6, 1.03); back(h, kit, mat, -0.6, 0.84); sides(h, kit, mat, -0.55, 0.16); },
  long(h, kit, mat) { cap(h, kit, mat, 0.6, 1.02); back(h, kit, mat, -1.5, 0.8); sides(h, kit, mat, -0.85, 0.13); },
  ponytail(h, kit, mat) {
    cap(h, kit, mat); back(h, kit, mat, -0.05, 0.72); sides(h, kit, mat, -0.2, 0.06);
    kit.add(h, kit.ball, kit.mats.tie, [0, 0.62, 0.62], 0.15);
    kit.add(h, kit.ball, mat, [0.12, 0.15, 0.98], [0.24, 0.72, 0.24], [-0.35, 0, 0.15]);
  },
  bun(h, kit, mat, hatted) {
    cap(h, kit, mat); back(h, kit, mat, -0.1, 0.74); sides(h, kit, mat, -0.15, 0.08);
    const [y, z] = hatted ? [0.2, 0.85] : [0.88, 0.2];
    kit.add(h, kit.ball, mat, [0, y, z], [0.34, 0.3, 0.34]);
    kit.add(h, new kit.THREE.CylinderGeometry(0.02, 0.02, 1, 8), kit.mats.tie, [0, y + 0.04, z], 1, [0, 0, 1.15]);
    for (const s of [-1, 1]) kit.add(h, kit.ball, kit.mats.tie, [s * 0.46, y + 0.04 - s * 0.2, z], 0.05);
  },
  // 양쪽 만두머리: 천으로 감싸고 리본을 늘어뜨린다
  buns(h, kit, mat) {
    const { THREE, add, ball, mats } = kit;
    cap(h, kit, mat); back(h, kit, mat, -0.15, 0.74); sides(h, kit, mat, -0.5, 0.09);
    for (const s of [-1, 1]) {
      add(h, ball, mats.coat, [s * 0.62, 0.62, 0.16], [0.24, 0.23, 0.24]);
      add(h, new THREE.TorusGeometry(0.2, 0.05, 10, 24), mats.tie, [s * 0.5, 0.5, 0.14], 1, [0, Math.PI / 2, s * 0.8]);
      for (const k of [0, 1]) add(h, new THREE.CapsuleGeometry(0.05, 0.42 + k * 0.12, 4, 10), mats.tie, [s * (0.76 + k * 0.08), 0.24 - k * 0.05, 0.26 + k * 0.08], [1, 1, 0.35], [0, 0, s * (0.16 + k * 0.14)]);
    }
  },
  spiky(h, kit, mat) {
    cap(h, kit, mat, 0.62, 1.02); back(h, kit, mat, -0.1, 0.76); sides(h, kit, mat, 0, 0.07);
    for (const [x, y, z, rx, rz] of [[0, 0.95, -0.2, -0.35, 0], [-0.32, 0.86, -0.12, -0.3, 0.45], [0.32, 0.86, -0.12, -0.3, -0.45], [-0.56, 0.6, 0.1, 0, 0.95], [0.56, 0.6, 0.1, 0, -0.95], [-0.2, 0.92, 0.28, 0.45, 0.25], [0.24, 0.9, 0.3, 0.45, -0.3], [0, 0.6, 0.66, 1.1, 0]])
      kit.add(h, new kit.THREE.ConeGeometry(0.21, 0.52, 10), mat, [x, y, z], 1, [rx, 0, rz]);
  },
  curly(h, kit, mat) {
    cap(h, kit, mat, 0.6, 1.02);
    for (let i = 0; i < 46; i++) { // 고르게 흩은 곱슬 (황금각)
      const y = 0.98 - (i / 46) * 1.45, a = i * 2.39996, r = Math.sqrt(1 - Math.min(1, y * y)), z = Math.sin(a) * r;
      if (z < -0.35 && y < 0.62) continue;
      kit.add(h, kit.ball, mat, [Math.cos(a) * r * 0.8, y * 0.8, z * 0.78 + 0.04], 0.22);
    }
  },
};

/** 앞머리: 이마에 붙는 머리 다발 [가로, 세로, 폭, 길이, 기울기]. 눈은 가리지 않는다 */
const LOCKS = {
  none: [],
  straight: [-0.57, -0.43, -0.29, -0.145, 0, 0.145, 0.29, 0.43, 0.57].map((x) => [x, 0.36 - x * x * 0.3, 0.105, 0.24, x * 0.25]),
  parted: [-1, 1].flatMap((s) => [[s * 0.1, 0.47, 0.11, 0.2, -s * 0.85], [s * 0.21, 0.41, 0.12, 0.25, -s * 0.6], [s * 0.34, 0.35, 0.12, 0.28, -s * 0.42], [s * 0.47, 0.25, 0.11, 0.32, -s * 0.28], [s * 0.59, 0.12, 0.09, 0.36, -s * 0.12]]),
  swept: [[-0.58, 0.14, 0.09, 0.34, 0.12], [-0.46, 0.3, 0.11, 0.26, 0], [-0.32, 0.38, 0.12, 0.24, -0.25], [-0.16, 0.42, 0.13, 0.25, -0.5], [0.01, 0.43, 0.13, 0.27, -0.7], [0.18, 0.41, 0.13, 0.28, -0.72], [0.34, 0.35, 0.12, 0.29, -0.6], [0.48, 0.25, 0.11, 0.31, -0.35], [0.59, 0.12, 0.09, 0.34, -0.12]],
};
export function hair(h, kit, { style, bangs, color, hatted }) {
  if (style === 'bald') return;
  const mat = new kit.THREE.MeshStandardMaterial({ color, roughness: 0.55 });
  HAIR[style](h, kit, mat, hatted);
  const lock = new kit.THREE.SphereGeometry(1, 20, 20), p = lock.attributes.position; // 끝으로 갈수록 가늘어지는 다발
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setX(i, p.getX(i) * (1 + p.getY(i) * 0.55));
  lock.computeVertexNormals();
  for (const [x, y, w, len, roll] of LOCKS[bangs]) kit.stick(h, lock, mat, [x, y], 0.015, [w, len, 0.05], roll);
}

/** 귀. 코는 머리 모양(rig.js), 나머지 얼굴은 그림(paint.js)이다 */
export function ears(h, { add, ball, mats }) {
  for (const s of [-1, 1]) add(h, ball, mats.fur, [s * 0.71, -0.1, 0.06], [0.07, 0.13, 0.09]);
}

export const BEARDS = {
  none() {}, stubble() {}, // 수염 자국은 그림으로 그린다
  mustache(h, { stick, ball }, mat) { for (const s of [-1, 1]) stick(h, ball, mat, [s * 0.09, -0.265], 0.01, [0.12, 0.04, 0.035], -s * 0.25); },
  goatee(h, kit, mat) { BEARDS.mustache(h, kit, mat); kit.add(h, kit.ball, mat, [0, -0.66, -0.36], [0.13, 0.16, 0.12]); },
  full(h, kit, mat) {
    BEARDS.mustache(h, kit, mat);
    for (const a of [-1.25, -0.9, -0.55, -0.2, 0.2, 0.55, 0.9, 1.25]) kit.add(h, kit.ball, mat, [Math.sin(a) * 0.56, -0.53 + a * a * 0.18, -Math.cos(a) * 0.46], [0.17, 0.2, 0.14]);
  },
};

export const GLASSES = {
  none() {},
  round: (h, kit, mat, gap, y) => frames(h, kit, mat, gap, y, 32),
  square: (h, kit, mat, gap, y) => frames(h, kit, mat, gap, y, 4),
};
/** 안경테. 렌즈는 넣지 않는다: 눈 색이 보여야 한다 */
function frames(h, { THREE, add }, mat, gap, y, sides4) {
  const lens = new THREE.TorusGeometry(sides4 === 4 ? 0.215 : 0.185, 0.015, 8, sides4);
  if (sides4 === 4) lens.rotateZ(Math.PI / 4);
  for (const s of [-1, 1]) {
    add(h, lens, mat, [s * (gap + 0.01), y, -0.79], [1.05, sides4 === 4 ? 0.8 : 1, 1], [0, -s * 0.18, 0]);
    add(h, new THREE.CylinderGeometry(0.013, 0.013, 0.62, 8), mat, [s * 0.62, y + 0.02, -0.4], [1, 1.25, 1], [Math.PI / 2, 0, -s * 0.42]);
  }
  add(h, new THREE.CylinderGeometry(0.013, 0.013, Math.max(0.05, (gap - 0.17) * 2), 8), mat, [0, y + 0.02, -0.82], 1, [0, 0, Math.PI / 2]);
}

export const EARRINGS = {
  none() {},
  stud(h, { add, ball, mats }) { for (const s of [-1, 1]) add(h, ball, mats.tie, [s * 0.75, -0.24, 0.02], 0.05); },
  hoop(h, { THREE, add, mats }) { for (const s of [-1, 1]) add(h, new THREE.TorusGeometry(0.1, 0.016, 8, 24), mats.tie, [s * 0.76, -0.33, 0.02], 1, [0, 0.5, 0]); },
};

export const HATS = {
  none: null,
  bowler: (h, kit) => bowler(h, kit),
  beret(h, { add, ball, mats }) { add(h, ball, mats.tie, [0.14, 0.68, 0.08], [0.72, 0.2, 0.68], [0.12, 0, -0.22]); add(h, ball, mats.tie, [0.2, 0.9, 0.08], 0.05); },
  cap(h, { THREE, add, mats }) {
    add(h, new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), mats.tie, [0, 0.33, 0.03], [0.85, 0.62, 0.85]);
    add(h, new THREE.CylinderGeometry(0.52, 0.52, 0.04, 32), mats.tie, [0, 0.42, -0.62], [1, 1, 0.8], [0.12, 0, 0]);
  },
  band(h, { THREE, add, mats }) { add(h, new THREE.TorusGeometry(0.76, 0.06, 10, 48), mats.tie, [0, 0.42, 0.02], [1, 1.02, 0.7], [Math.PI / 2 - 0.14, 0, 0]); },
  flower(h, { add, ball, mats }) {
    for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4; add(h, ball, mats.tie, [-0.56 + Math.cos(a) * 0.12, 0.52 + Math.sin(a) * 0.12, -0.42], [0.1, 0.1, 0.05]); }
    add(h, ball, mats.light, [-0.56, 0.52, -0.46], 0.06);
  },
};
export const COVERS_TOP = ['bowler', 'beret', 'cap'];

const collar = (b, { THREE, add }, mat, r = 0.3, thick = 0.07, y = 1.25) => add(b, new THREE.TorusGeometry(r, thick, 10, 32), mat, [0, y, -0.1], 1, [Math.PI / 2 - 0.12, 0, 0]);
export const OUTFITS = {
  bowtie: (b, kit) => bowTie(b, kit),
  suit(b, { THREE, add, ball, mats }) {
    for (const s of [-1, 1]) add(b, new THREE.ConeGeometry(0.17, 0.34, 3), mats.light, [s * 0.17, 1.08, -0.7], [1, 1, 0.4], [0.3, 0, s * 2.2]);
    add(b, ball, mats.tie, [0, 0.99, -0.8], [0.1, 0.08, 0.07]);
    add(b, new THREE.CapsuleGeometry(0.1, 0.55, 6, 14), mats.tie, [0, 0.6, -0.91], [1, 1, 0.45], [0.18, 0, 0]);
  },
  scarf(b, { THREE, add, mats }) {
    add(b, new THREE.TorusGeometry(0.42, 0.15, 12, 28), mats.tie, [0, 1.14, -0.1], 1, [Math.PI / 2, 0, 0]);
    add(b, new THREE.CapsuleGeometry(0.13, 0.5, 6, 14), mats.tie, [0.24, 0.72, -0.82], [1, 1, 0.5], [0.22, 0, 0.12]);
  },
  // 차이나풍: 세운 깃, 사선 여밈, 매듭단추, 봉긋한 어깨
  qipao(b, kit) {
    const { THREE, add, ball, mats } = kit;
    add(b, ball, mats.coat, [0, 0.36, -0.235], [0.62, 0.87, 0.71]); // 앞섶도 옷 색
    add(b, new THREE.CylinderGeometry(0.27, 0.34, 0.24, 28), mats.coat, [0, 1.25, -0.1]);
    collar(b, kit, mats.tie, 0.275, 0.028, 1.37);
    const line = new THREE.CatmullRomCurve3([[0, 1.16, -0.52], [-0.14, 1.03, -0.71], [-0.36, 0.9, -0.76], [-0.56, 0.72, -0.72]].map((p) => new THREE.Vector3(...p)));
    add(b, new THREE.TubeGeometry(line, 24, 0.028, 8), mats.tie, [0, 0, 0]);
    for (const [x, y, z] of [[-0.02, 1.13, -0.58], [-0.25, 0.96, -0.77], [-0.47, 0.81, -0.76]]) { add(b, ball, mats.tie, [x, y, z], [0.09, 0.03, 0.04], [0, 0, 0.9]); add(b, ball, mats.light, [x, y, z - 0.035], 0.035); }
    for (const s of [-1, 1]) { add(b, ball, mats.coat, [s * 0.76, 0.78, -0.1], [0.36, 0.32, 0.36]); add(b, new THREE.TorusGeometry(0.29, 0.045, 10, 28), mats.tie, [s * 0.94, 0.66, -0.26], 1, [0.5, s * 1.1, 0]); }
  },
  hoodie(b, kit) {
    const { THREE, add, ball, mats } = kit;
    add(b, ball, mats.coat, [0, 0.36, -0.235], [0.62, 0.87, 0.71]);
    add(b, new THREE.TorusGeometry(0.42, 0.17, 12, 28), mats.coat, [0, 1.12, -0.02], [1, 1.1, 1], [Math.PI / 2 - 0.25, 0, 0]);
    for (const s of [-1, 1]) { add(b, new THREE.CapsuleGeometry(0.02, 0.32, 4, 8), mats.light, [s * 0.13, 0.86, -0.87], 1, [0.3, 0, 0]); add(b, ball, mats.tie, [s * 0.13, 0.68, -0.92], 0.035); }
  },
  kimono(b, { THREE, add, ball, mats }) {
    add(b, ball, mats.coat, [0, 0.36, -0.235], [0.62, 0.87, 0.71]);
    for (const s of [1, -1]) {
      const c = new THREE.CatmullRomCurve3([[s * 0.36, 1.24, -0.2], [s * 0.24, 1.0, -0.74], [-s * 0.02, 0.62, -0.94], [-s * 0.3, 0.2, -0.92]].map((p) => new THREE.Vector3(...p)));
      add(b, new THREE.TubeGeometry(c, 24, 0.085, 10), mats.light, [0, 0, 0]);
    }
    add(b, new THREE.CylinderGeometry(0.98, 0.98, 0.34, 40), mats.tie, [0, 0.0, -0.06], [1.02, 1, 0.95]);
  },
};
