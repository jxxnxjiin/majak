/**
 * 캐릭터 설정(cast/*.js)을 받아 3D 로 만들고 공통 움직임(motion.js)을 입힌다.
 * 얼굴은 -z 를 본다. 3D 파일 없이 공과 원뿔을 붙여 만든다.
 */
import * as THREE from 'three';
import { bodyY, GAZE, HAND, idleLook, moveWeights, reachWeight, TELLS } from './motion.js';

const UP = new THREE.Vector3(0, 1, 0);
/** 플레이어 눈 위치 (월드 좌표) */
export const EYE = new THREE.Vector3(0, 3.5, 6.1);
const R = 0.74; // 머리 반지름
const ball = new THREE.SphereGeometry(1, 28, 20);

const soft = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
function add(parent, geo, material, [x, y, z], scale = 1, rotation = [0, 0, 0]) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.scale.set(...(Array.isArray(scale) ? scale : [scale, scale, scale]));
  m.rotation.set(...rotation);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
const on = (x, y, out = 0) => [x, y, -Math.sqrt(Math.max(0, R * R - x * x - y * y)) - out];

/** 캐릭터 파일의 face, hat, outfit 이 받는 도구 */
const createKit = ({ colors }) => ({
  THREE, add, soft, on, ball,
  mats: {
    ...Object.fromEntries(Object.entries(colors).map(([k, c]) => [k, soft(c)])),
    dark: soft(0x2a1c18), pink: soft(0xff9aa2),
  },
});

/** 머리 하나: 털, 얼굴, 눈. 표정(null / 'happy' / 'sad'), 눈 색, 깜빡임을 바꿀 수 있다 */
function createHead(def, kit) {
  const head = new THREE.Group(), { dark, pink, fur } = kit.mats, { gap, height, size } = def.eyes;
  add(head, ball, fur, [0, 0, 0], [R * 1.06, R, R]);
  def.face(head, kit);

  const eyeMat = new THREE.MeshBasicMaterial({ color: GAZE.away.eye }), white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const arc = new THREE.TorusGeometry(0.095, 0.024, 8, 16, Math.PI);
  const eyes = [-1, 1].map((s) => {
    const open = new THREE.Group(), closed = add(head, arc, dark, on(s * gap, height - 0.03, 0.04), size, [0, s * 0.4, 0]);
    open.position.set(...on(s * gap, height, 0.01));
    open.scale.setScalar(size);
    head.add(open);
    add(open, ball, eyeMat, [0, 0, 0], [0.105, 0.13, 0.06]).castShadow = false;
    add(open, ball, white, [0.035, 0.05, -0.05], 0.034).castShadow = false;
    add(head, ball, pink, on(s * 0.45, -0.17, -0.02), [0.1, 0.06, 0.04], [0, s * 0.65, 0]).castShadow = false;
    return { open, closed };
  });
  const setMood = (mood) => {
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
    blink(t) { const k = t % 3.7 < 0.13 ? 0.1 : 1; for (const e of eyes) e.open.scale.y = size * k; },
  };
}

/**
 * 캐릭터를 자리에 앉힌다. seat: 1 = 오른쪽, 2 = 맞은편, 3 = 왼쪽
 * 게임(main.js)이 쓰는 것:
 *   tell               버릇이 나오는 중인가 (true/false, 서버가 정함)
 *   gaze               'away' 딴 데 봄 / 'turning' 고개를 돌리는 중 / 'watching' 나를 쳐다봄 (서버가 정함)
 *   reach(점, 초)      손을 그 위치(월드 좌표)로 뻗었다가 되돌림
 *   move(종류, 초)     손장난. 'cheat' 소매에 손을 넣음(속임수) / 'fidget' 모자를 만짐 / null 멈춤
 *   mood(기분)         'happy' 화료 / 'sad' 방총, 들킴 / null 보통
 *   update(t, dt)      매 프레임 호출
 */
export function createCharacter(def, seat) {
  const kit = createKit(def), { mats } = kit;
  const root = new THREE.Group(); // 클릭 판정에도 쓴다
  root.rotation.y = seat * Math.PI / 2;

  const body = new THREE.Group();
  body.position.set(0, 0, 5.5);
  root.add(body);
  add(body, ball, mats.coat, [0, 0.1, 0], [0.98, 1.3, 0.85]);
  add(body, ball, mats.light, [0, 0.35, -0.22], [0.6, 0.85, 0.7]);
  def.outfit?.(body, kit);
  const face = createHead(def, kit), { head } = face;
  head.position.set(0, 1.85, -0.15);
  body.add(head);
  def.hat?.(head, kit);

  // 팔: 어깨와 손 위치만 정하면 그 사이를 원기둥으로 잇는다
  const arms = [-1, 1].map((side) => {
    const rest = new THREE.Vector3(side * HAND.rest[0], HAND.rest[1], HAND.rest[2]);
    return {
      shoulder: new THREE.Vector3(side * 0.72, 0.75, 5.35),
      rest,
      pos: rest.clone(),
      limb: add(root, new THREE.CylinderGeometry(0.17, 0.27, 1, 16), mats.coat, [0, 0, 0]),
      hand: add(root, ball, mats.fur, [0, 0, 0], [0.24, 0.2, 0.26]),
    };
  });

  // 나를 쳐다볼 때의 고개 각도
  root.updateMatrixWorld();
  const toPlayer = root.worldToLocal(EYE.clone()).sub(root.worldToLocal(head.getWorldPosition(new THREE.Vector3())));
  const facing = { x: Math.atan2(toPlayer.y, Math.hypot(toPlayer.x, toPlayer.z)), y: Math.atan2(-toPlayer.x, -toPlayer.z) };
  // 맞은편은 가만히 있어도 나를 향하므로, 딴 데 볼 때 고개를 옆으로 돌려 둔다
  const side = seat === 2 ? 0.55 : 0;

  let reaching = null, moving = null, happy = false;
  const chest = new THREE.Vector3(...HAND.chest);
  const goals = { cheat: new THREE.Vector3(...HAND.sleeve), fidget: new THREE.Vector3(...(def.touch ?? HAND.touch)) };
  const dir = new THREE.Vector3();

  return {
    root,
    seat,
    id: def.id,
    hint: def.hint,
    tell: false,
    gaze: 'away',
    headPosition: () => head.getWorldPosition(new THREE.Vector3()),
    reach(world, seconds) {
      reaching = { to: root.worldToLocal(world.clone()).add(new THREE.Vector3(0, 0.3, 0.12)), seconds, time: 0 };
    },
    move(kind, seconds) {
      moving = kind && { goal: goals[kind], seconds, time: 0 };
    },
    mood(next) {
      happy = next === 'happy';
      face.setMood(next);
    },
    update(t, dt) {
      const p = t + seat * 1.7;
      const { bodyX = 0, handY = 0, look = idleLook(p, side) } = this.tell ? TELLS[def.tell](t, p) : {};
      face.blink(p);
      body.position.y = bodyY(t, p, happy);
      body.position.x = bodyX;
      const { toward, eye } = GAZE[this.gaze];
      face.setEyeColor(eye);
      for (const axis of ['x', 'y']) {
        const target = look[axis] + (facing[axis] - look[axis]) * toward;
        head.rotation[axis] += (target - head.rotation[axis]) * Math.min(1, dt * 7);
      }

      const [left, right] = arms;
      left.pos.copy(left.rest);
      left.pos.y += handY;
      right.pos.copy(right.rest);
      if (reaching) {
        reaching.time += dt;
        const f = Math.min(1, reaching.time / reaching.seconds);
        right.pos.lerp(reaching.to, reachWeight(f));
        if (f === 1) reaching = null;
      }
      if (moving) {
        moving.time += dt;
        const f = moving.time / moving.seconds, w = moveWeights(f);
        right.pos.lerp(chest, w.chest).lerp(moving.goal, w.goal);
        right.pos.y += Math.sin(t * 26) * w.wiggle;
        right.pos.lerp(right.rest, w.back);
        if (f >= 1) moving = null;
      }
      for (const a of arms) {
        a.hand.position.copy(a.pos);
        dir.subVectors(a.shoulder, a.pos);
        a.limb.position.addVectors(a.shoulder, a.pos).multiplyScalar(0.5);
        a.limb.scale.y = dir.length();
        a.limb.quaternion.setFromUnitVectors(UP, dir.normalize());
      }
    },
  };
}

/** 캐릭터별 초상화 { id: data URL }. 게임 화면과 같은 렌더러를 잠깐 빌려 쓴다. 부른 쪽이 크기를 되돌려야 한다 */
export function drawPortraits(renderer, defs) {
  const SIZE = 192;
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.set(-0.5, 0.25, -3.9);
  camera.lookAt(0, 0.1, 0);
  return Object.fromEntries(defs.map((def) => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x7c1a14);
    const key = new THREE.DirectionalLight(0xfff0dd, 2.6);
    key.position.set(-2, 3, -4);
    scene.add(createHead(def, createKit(def)).head, key, new THREE.HemisphereLight(0xffffff, 0x8a5a44, 2));
    renderer.render(scene, camera);
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    c.getContext('2d').drawImage(renderer.domElement, 0, 0);
    return [def.id, c.toDataURL()];
  }));
}
