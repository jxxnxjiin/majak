/**
 * 캐릭터 설정(cast/*.js)을 받아 3D 로 만들고 공통 움직임(motion.js)을 입힌다.
 * 얼굴은 -z 를 본다.
 */
import * as THREE from 'three';
import { DEFAULT, fromRecipe } from './recipe.js';
import { paintFace } from './paint.js';
import { bodyY, GAZE, gripWeight, HAND, idleLook, moveWeights, reachWeight, smooth, TELLS } from './motion.js';

/** 공과 원뿔 대신 통째로 만든 인물. 캐릭터의 figure 에 이름을 적는다 */
const FIGURES = {};
/** 모델 파일(.glb)을 읽어야 하는 인물. 앉힐 때만 받는다 */
const FILES = {
  yoyo: () => import('./figures/yoyo/index.js'),
  yeonhwa: () => import('./figures/yeonhwa/index.js'),
  myomyo: () => import('./figures/myomyo/index.js'),
  fennec: () => import('./figures/fennec/index.js'),
};
const loading = {};

/** createCharacter 와 drawPortraits 를 부르기 전에 기다린다. 실패해도 게임은 멈추지 않는다 (usable) */
export async function prepareFigures(defs) {
  await Promise.all([...new Set(defs.map((def) => def.figure))].filter((name) => Object.hasOwn(FILES, name ?? '')).map((name) => {
    loading[name] ??= FILES[name]().then(async (figure) => {
      await figure.load();
      FIGURES[name] = figure;
    }).catch((error) => {
      delete loading[name]; // 다음에 다시 시도한다
      console.warn(`${name} 모델을 불러오지 못했습니다.`, error);
    });
    return loading[name];
  }));
}

/** 모델을 못 읽은 인물은 이름과 버릇만 남기고 기본 사람으로 그린다 */
function usable(def) {
  if (!def.figure || FIGURES[def.figure]) return def;
  const { id, name, tell, hint } = def;
  return { ...fromRecipe(id, name, DEFAULT), tell, hint };
}

const HANDS_Z = 4;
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

/** 머리 겉면에 붙인다. 납작한 면(-z)이 바깥을 보게 돌린 뒤 roll 만큼 기울인다 */
function stick(parent, geo, material, [x, y], out, scale = 1, roll = 0) {
  const at = new THREE.Vector3(...on(x, y)), normal = at.clone().normalize();
  const m = add(parent, geo, material, at.addScaledVector(normal, out).toArray(), scale);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), normal);
  m.rotateZ(roll);
  return m;
}

/** 캐릭터 파일의 face, hat, outfit 이 받는 도구 */
const createKit = ({ colors }) => ({
  THREE, add, stick, soft, on, ball,
  mats: {
    ...Object.fromEntries(Object.entries(colors).map(([k, c]) => [k, soft(c)])),
    dark: soft(0x2a1c18), pink: soft(0xff9aa2),
  },
});

/** 사람 머리: 턱선이 있는 머리통에 paint.js 의 그림을 붙인다. 돌려주는 것은 createHead 와 같다 */
function createPaintedHead(def, kit, detail) {
  const head = new THREE.Group(), geo = new THREE.SphereGeometry(1, detail > 512 ? 180 : 90, detail > 512 ? 130 : 64), pos = geo.attributes.position, uv = geo.attributes.uv;
  const step = THREE.MathUtils.smoothstep;
  /** 콧대에서 코끝까지 점점 솟았다가 인중에서 뚝 떨어진다 */
  const nose = (x, y) => {
    const tip = step(y, -0.3, -0.225), rise = 1 - step(y, -0.2, 0.1), width = def.nose.width * (0.62 + 0.38 * rise ** 2);
    return def.nose.height * tip * (0.12 * (1 - step(y, 0, 0.2)) + 0.88 * rise ** 1.4) * Math.exp(-((x / width) ** 2));
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), low = Math.max(0, -y - 0.22) / 0.78, front = Math.max(0, -z); // 볼은 통통하게 두고 턱만 모은다
    uv.setXY(i, 0.5 - x / 2, 0.5 + y / 2); // 정면에서 본 그대로 붙인다
    pos.setXYZ(i, x * (1 - def.jaw * low ** 1.25), y * (1 + 0.07 * low), z * (1 - 0.25 * def.jaw * low) - 0.05 * front * low - (z < 0 ? nose(x, y) : 0));
  }
  geo.computeVertexNormals();
  const skinMat = kit.mats.fur;
  skinMat.emissive.setHex(def.colors.fur); // 얼굴에 짙은 그늘이 지지 않게 살짝 밝힌다
  skinMat.emissiveIntensity = 0.1;
  add(head, geo, skinMat, [0, 0, 0], [R * 0.97, R, R]);
  // 앞면만 떼어 살짝 띄운 투명 막
  const front = geo.clone(), index = [];
  for (let i = 0; i < geo.index.count; i += 3) {
    const tri = [0, 1, 2].map((k) => geo.index.getX(i + k));
    if (tri.every((v) => pos.getZ(v) < -0.12)) index.push(...tri);
  }
  front.setIndex(index);
  const mat = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.75, emissive: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2 });
  const skin = add(head, front, mat, [0, 0, 0], [R * 0.974, R * 1.004, R * 1.004]);
  skin.castShadow = false;
  def.face(head, kit);

  const cache = new Map(), state = { mood: null, gaze: 'away', closed: false };
  const texture = (canvas) => Object.assign(new THREE.CanvasTexture(canvas), { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 });
  const show = () => {
    const key = `${state.mood} ${state.gaze} ${state.closed}`;
    if (!cache.has(key)) { const { color, shine } = paintFace(def.paint, state, detail); cache.set(key, [texture(color), texture(shine)]); }
    [mat.map, mat.emissiveMap] = cache.get(key);
  };
  const set = (name, value) => { if (state[name] !== value) { state[name] = value; show(); } };
  show();
  mat.needsUpdate = true;
  return {
    head,
    setMood: (mood) => set('mood', mood ?? null),
    setGaze: (gaze) => set('gaze', gaze),
    blink: (t) => set('closed', t % 3.7 < 0.13),
    dispose: () => { for (const pair of cache.values()) for (const x of pair) x.dispose(); },
  };
}

/** 머리 하나: 털, 얼굴, 눈. 표정(null / 'happy' / 'sad'), 눈 색, 깜빡임을 바꿀 수 있다 */
function createHead(def, kit, detail = 1024) {
  if (def.figure) return FIGURES[def.figure].createHead();
  if (def.paint) return createPaintedHead(def, kit, detail);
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
    setGaze: (gaze) => eyeMat.color.setHex(GAZE[gaze].eye),
    /** 가끔 눈을 깜빡인다 */
    blink(t, dt, surprise, tension) {
      const k = t % 3.7 < 0.13 ? .1 : 1 + .38 * surprise - .35 * tension; for (const e of eyes) e.open.scale.y = size * k;
    },
  };
}

/**
 * 캐릭터를 자리에 앉힌다. seat: 1 = 오른쪽, 2 = 맞은편, 3 = 왼쪽
 * side: 딴 데 볼 때 고개를 돌려 두는 각도. 맞은편은 가만히 있어도 나를 향하므로 옆으로 돌린다
 * 대국 화면과 꾸미기 미리보기에서 쓰는 동작:
 *   tell               버릇이 나오는 중인가 (true/false)
 *   gaze               'away' 딴 데 봄 / 'turning' 고개를 돌리는 중 / 'watching' 나를 쳐다봄
 *   watch(점)          버린 패나 상대의 월드 좌표 / null 자유 시선
 *   react(종류)        call / riichi / ron / tsumo / surprise / null
 *   reach(점, 초, 다음 점)  손을 뻗었다가 되돌림. 다음 점이 있으면 이어서 뻗는다
 *   move(종류, 초)     손장난. 'cheat' 소매에 손을 넣음(속임수) / 'fidget' 모자를 만짐 / null 멈춤
 *   mood(기분)         'happy' 화료 / 'sad' 방총, 들킴 / null 보통
 *   update(t, dt)      매 프레임 호출
 *
 * size: 앉힐 때의 크기 배율 (탁자와 패는 그대로)
 */
export function createCharacter(def, seat, side = seat === 2 ? 0.55 : 0, size = 1) {
  def = usable(def);
  const kit = createKit(def), { mats } = kit;
  const root = new THREE.Group(); // 클릭 판정에도 쓴다
  root.rotation.y = seat * Math.PI / 2;
  // 손이 놓이는 탁자 끝을 기준으로 키운다. 패를 집는 손은 크기와 상관없이 제자리에 닿는다
  const sink = (size - 1) * 0.85 + (def.figure && seat !== 2 && size > 1 ? 0.22 : 0); // 크게 앉히면 그만큼 낮게 앉혀 얼굴이 화면 위로 나가지 않게 한다
  // 앉는 높이는 좌석 기준으로 두고 머리 장식까지 들어오게 크기만 조절한다.
  size = FIGURES[def.figure]?.seatSize?.(seat, size) ?? size;
  root.scale.setScalar(size);
  root.position.set(0, 0, (1 - size) * HANDS_Z).applyEuler(root.rotation);

  const body = new THREE.Group();
  body.position.set(0, -sink, 5.5);
  root.add(body);
  const figure = def.figure && FIGURES[def.figure].createBody(root, body);
  if (!figure) {
    add(body, ball, mats.coat, [0, 0.1, 0], [0.98 * def.build, 1.3, 0.85]);
    add(body, ball, mats.light, [0, 0.35, -0.22], [0.6, 0.85, 0.7]);
    def.outfit?.(body, kit);
  }
  const face = createHead(def, kit), { head } = face;
  head.position.set(0, def.paint ? 2.26 : 1.85, -0.15);
  if (def.paint) head.scale.setScalar(0.92); // 사람은 머리를 조금 작게, 목이 보이게 올린다
  if (def.paint) add(body, new THREE.CylinderGeometry(0.17, 0.215, 0.7, 24), mats.fur, [0, 1.45, -0.06]);
  if (figure) {
    head.position.set(...figure.headAt);
    head.scale.setScalar(figure.headScale ?? 1);
  }
  body.add(head);
  face.attach?.(body);
  if (!figure) def.hat?.(head, kit);

  // 팔: 어깨와 손 위치만 정하면 그 사이를 원기둥으로 잇는다
  const arms = [-1, 1].map((side) => {
    const [x, y, z] = figure?.rest ?? HAND.rest, rest = new THREE.Vector3(side * x, y, z);
    return {
      shoulder: new THREE.Vector3(side * 0.72, 0.75 - sink, 5.35),
      rest,
      pos: rest.clone(),
      limb: !figure && add(root, new THREE.CylinderGeometry(0.17, 0.27, 1, 16), mats.coat, [0, 0, 0]),
      hand: !figure && add(root, ball, mats.fur, [0, 0, 0], [0.24, 0.2, 0.26]),
    };
  });

  // 나를 쳐다볼 때의 고개 각도
  root.updateMatrixWorld();
  const toPlayer = root.worldToLocal(EYE.clone()).sub(root.worldToLocal(head.getWorldPosition(new THREE.Vector3())));
  const facing = { x: Math.atan2(toPlayer.y, Math.hypot(toPlayer.x, toPlayer.z)), y: Math.atan2(-toPlayer.x, -toPlayer.z) };

  let reaching = null, moving = null, mood = null, reaction = null, age = 0;
  let watching = null, idle = 0, victory = 0;
  const target = new THREE.Vector3(), pose = new THREE.Vector3();
  // 승리할 때 손의 좌우 간격, 높이, 깊이와 고개 기울기.
  const win = {
    myomyo: [.62, 1.394, 4.172, .12], fennec: [.95, 1.5, 4.5, .12],
    cat: [1.03, 2.43, 4.46, .18], yoyo: [.5, 1.2, 4.3, -.14], yeonhwa: [.3, .92, 4.3, .08],
    dog: [1.4, 2.06, 4.1, -.23], chick: [1.62, 1.48, 4.62, .11], owl: [.46, 1.25, 4.38, -.06],
    fox: [.72, 2.12, 4.74, .25], raccoon: [.36, 1.05, 4.2, -.21], otter: [.32, 1.55, 4.3, .13],
    boss: [-.7, 1, 4.35, .05], madam: [.68, 2.12, 4.66, -.18], fighter: [1.1, 2.64, 4.54, -.07],
  }[def.id] ?? [.85, 1.75, 4.45, .12];
  const [templeX, templeY, templeZ] = figure?.temple ?? [.66, 0, 4.99];
  const [chinX, chinY, chinZ] = figure?.chin ?? [.18, -.68, 4.89];
  const chest = new THREE.Vector3(...HAND.chest);
  const goals = { cheat: new THREE.Vector3(...(figure?.sleeve ?? HAND.sleeve)), fidget: new THREE.Vector3(...(def.touch ?? HAND.touch)) };
  goals.fidget.y -= sink;
  const dir = new THREE.Vector3();

  return {
    root,
    seat,
    size,
    id: def.id,
    fullBody: figure?.fullBody,
    hint: def.hint,
    tell: false,
    gaze: 'away',
    dispose() {
      figure?.dispose?.();
      face.dispose?.();
      root.traverse((m) => { if (m.isMesh) { if (m.geometry !== ball) m.geometry.dispose(); m.material.dispose(); } });
    },
    /** 다리와 신발까지 있어 서 있는 전신을 보여 줄 수 있는가 */
    canStand: !!(figure?.standing || figure?.stand),
    stand(on) {
      figure?.stand?.(on);
      if (!figure?.standing) return;
      const [x, y, z] = on ? figure.standing : figure.rest;
      arms.forEach((arm, i) => arm.rest.set(i ? x : -x, y, z));
    },
    headPosition: () => head.getWorldPosition(new THREE.Vector3()),
    watch(world) { watching = world && root.worldToLocal(target.copy(world)).sub(body.position).sub(head.position); },
    react(kind) { reaction = kind; age = 0; },
    reach(world, seconds, next) {
      const point = root.worldToLocal(world.clone());
      const to = figure?.aim?.(point) ?? point.add(new THREE.Vector3(0, 0.3, 0.12).divideScalar(size));
      reaching = { to, seconds, time: 0, next };
    },
    move(kind, seconds) {
      moving = kind && { goal: goals[kind], seconds, time: 0 };
    },
    mood(next) {
      mood = next;
      face.setMood(next);
    },
    update(t, dt, elapsed = dt) {
      const p = t + seat * 1.7;
      const { bodyX = 0, handY = 0, look = idleLook(p, side) } = this.tell ? TELLS[def.tell](t, p) : {};
      age += dt;
      const pulse = reaction ? smooth(age, 0, .14) * (1 - smooth(age, .56, 1.35)) : 0;
      const surprise = reaction === 'surprise' ? pulse : 0;
      const tension = reaction === 'call' ? pulse : 0;
      const confidence = reaction === 'riichi' ? pulse : 0;
      const happy = mood === 'happy', sad = mood === 'sad';
      const winning = happy || reaction === 'tsumo' || reaction === 'ron';
      const damp = 1 - Math.exp(-8 * dt);
      victory += ((happy ? 1 : winning ? pulse : 0) - victory) * damp;
      const rise = bodyY(t, p, happy && def.id !== 'yeonhwa') + .12 * surprise - (sad ? .12 : 0);
      body.position.y = (figure?.seatLift?.(rise, seat) ?? rise) - sink;
      body.position.x = bodyX;
      const { toward } = GAZE[this.gaze];
      face.setGaze(this.gaze);
      if (watching && !this.tell && !mood) {
        look.x = Math.max(-.55, Math.min(.32, Math.atan2(watching.y, Math.hypot(watching.x, watching.z)) * .8));
        look.y = Math.max(-.88, Math.min(.88, Math.atan2(-watching.x, -watching.z) * .78));
      }
      if (!this.tell) look.x += .19 * surprise + .16 * confidence - .12 * tension + .14 * victory - (sad ? .3 : 0);
      head.rotation.z += ((win[3] * victory - .1 * confidence + (sad ? .13 : 0)) * (1 - toward) - head.rotation.z) * damp;
      for (const axis of ['x', 'y']) {
        const target = look[axis] + (facing[axis] - look[axis]) * toward;
        head.rotation[axis] += (target - head.rotation[axis]) * damp;
      }

      face.blink(p, dt, surprise, tension, confidence);
      const [left, right] = arms;
      left.pos.copy(left.rest);
      left.pos.y += handY;
      right.pos.copy(right.rest);
      const phase = p % 9, gesture = Math.floor(p / 9 + seat) % 3;
      const free = !this.tell && !moving && !reaching && !mood && !pulse && !toward;
      idle += ((free ? smooth(phase, 1, 2) * (1 - smooth(phase, 4, 5)) : 0) - idle) * damp;
      const lift = body.position.y;
      if (gesture === 0) left.pos.lerp(pose.set(-templeX, head.position.y + lift + templeY + .13 * Math.sin(p * 4), templeZ), idle);
      if (gesture === 1) left.pos.lerp(pose.set(-chinX, head.position.y + lift + chinY, chinZ), idle);
      if (gesture === 2) {
        left.pos.lerp(pose.set(.65, .92 + lift, 4.43), idle);
        right.pos.lerp(pose.set(-.65, .69 + lift, 4.27), idle);
      }
      if (!this.tell && !moving) {
        left.pos.lerp(pose.set(-.76, 1.18 + lift, 4.3), surprise + confidence);
        left.pos.lerp(pose.set(-win[0], win[1] + lift, win[2]), victory);
        right.pos.lerp(pose.set(win[0], win[1] + lift + (def.id === 'yeonhwa' ? .32 : 0), win[2]), victory);
      }
      let grip = 0, extension = 0;
      if (reaching) {
        reaching.time += elapsed;
        const f = Math.min(1, reaching.time / reaching.seconds);
        extension = reachWeight(f);
        right.pos.lerp(reaching.to, extension);
        right.pos.y += .16 * Math.sin(f * Math.PI * 2) ** 2;
        grip = gripWeight(f);
        if (f === 1) {
          const next = reaching.next;
          reaching = null;
          if (next) this.reach(next, .76);
        }
      }
      if (moving) {
        moving.time += dt;
        const f = moving.time / moving.seconds, w = moveWeights(f);
        right.pos.lerp(chest, w.chest).lerp(moving.goal, w.goal);
        right.pos.y += Math.sin(t * 26) * w.wiggle;
        right.pos.lerp(right.rest, w.back);
        if (f >= 1) moving = null;
      }
      figure?.gesture?.(idle, gesture, victory, head);
      figure?.lean?.(right.pos, extension);
      if (figure) arms.forEach((a, i) => figure.place(i, a.pos, i ? grip : 0, dt));
      else for (const a of arms) {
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
export function drawPortraits(renderer, defs, SIZE = 192) {
  defs = defs.map(usable);
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.set(-0.5, 0.25, -3.9);
  camera.lookAt(0, 0.1, 0);
  const wide = new THREE.PerspectiveCamera(38, 1, 0.1, 20); // 사람은 머리 모양과 모자까지 보이게
  wide.position.set(-0.7, 0.35, -3.9);
  wide.lookAt(0, 0.12, 0);
  return Object.fromEntries(defs.map((def) => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x7c1a14);
    const key = new THREE.DirectionalLight(0xfff0dd, 2.6);
    key.position.set(-2, 3, -4);
    const kit = createKit(def), face = createHead(def, kit, 256);
    if (def.paint) def.hat?.(face.head, kit);
    if (face.portraitScale) face.head.scale.setScalar(face.portraitScale);
    scene.add(face.head, key, new THREE.HemisphereLight(0xffffff, 0x8a5a44, 2));
    renderer.render(scene, def.paint ? wide : camera);
    face.dispose?.();
    scene.traverse((m) => { if (m.isMesh) { if (m.geometry !== ball) m.geometry.dispose(); m.material.dispose(); } });
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    c.getContext('2d').drawImage(renderer.domElement, 0, 0);
    return [def.id, c.toDataURL()];
  }));
}
