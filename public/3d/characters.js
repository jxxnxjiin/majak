/**
 * 임시 인형 캐릭터.
 * 직접 만든 캐릭터(GLB)로 바꿀 때 main.js 가 쓰는 건 아래 여섯 가지뿐이다:
 *   root               클릭 판정용 3D 객체
 *   tell               버릇이 나오는 중인가 (true/false, 서버가 정함)
 *   gaze               'away' 딴 데 봄 / 'turning' 고개를 돌리는 중 / 'watching' 나를 쳐다봄 (서버가 정함)
 *   reach(점, 초)      손을 그 위치(월드 좌표)로 뻗었다가 되돌림
 *   move(종류, 초)     손장난. 'cheat' 소매에 손을 넣음(속임수) / 'fidget' 모자를 만짐 / null 멈춤. 처음은 똑같아야 한다
 *   update(t, dt)      매 프레임 호출
 */
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
/** 플레이어 눈 위치 (월드 좌표) */
export const EYE = new THREE.Vector3(0, 3.5, 6.1);
const EYE_COLOR = { away: 0xffe9b8, turning: 0xffa51f, watching: 0xff2a14 };
const LOOKS = [
  { coat: 0x2b3040, skin: 0xa9825f, hat: 0x14161c, tell: 'tap', hint: '손가락으로 탁자를 두드리고 있다…' },
  { coat: 0x4a1f22, skin: 0xb98f70, hat: 0x2a0f10, tell: 'glance', hint: '자기 패를 자꾸 내려다본다…' },
  { coat: 0x2f3a2a, skin: 0x8f6a4c, hat: 0x171d14, tell: 'shake', hint: '어깨가 잘게 떨리고 있다…' },
];

/** seat: 1 = 오른쪽, 2 = 맞은편, 3 = 왼쪽 */
export function createCharacter(seat) {
  const look = LOOKS[seat - 1];
  const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true });
  const coat = mat(look.coat), skin = mat(look.skin), hatMat = mat(look.hat);
  const root = new THREE.Group();
  root.rotation.y = seat * Math.PI / 2;
  const add = (parent, geo, material, x, y, z) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // 좌석 기준 좌표: +z 가 자기 등 뒤, 탁자는 -z 쪽
  const body = new THREE.Group();
  body.position.set(0, 0, 5.5);
  root.add(body);
  add(body, new THREE.CylinderGeometry(0.72, 0.95, 3.2, 9), coat, 0, -0.5, 0);
  add(body, new THREE.SphereGeometry(0.74, 9, 6), coat, 0, 1.05, 0).scale.set(1.35, 0.6, 0.9);
  const head = new THREE.Group();
  head.position.set(0, 2.05, -0.1);
  body.add(head);
  add(head, new THREE.IcosahedronGeometry(0.52, 1), skin, 0, 0, 0).scale.set(0.9, 1.1, 0.95);
  add(head, new THREE.ConeGeometry(0.1, 0.25, 5), skin, 0, -0.02, -0.52).rotation.x = -Math.PI / 2;
  add(head, new THREE.CylinderGeometry(0.82, 0.86, 0.07, 14), hatMat, 0, 0.32, 0);
  add(head, new THREE.CylinderGeometry(0.44, 0.52, 0.45, 12), hatMat, 0, 0.56, 0);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffe9b8 });
  for (const s of [-1, 1]) add(head, new THREE.SphereGeometry(0.045, 8, 6), eyeMat, s * 0.17, 0.08, -0.47).castShadow = false;

  // 팔: 어깨와 손 위치만 정하면 그 사이를 원기둥으로 잇는다
  const arms = [-1, 1].map((side) => ({
    shoulder: new THREE.Vector3(side * 0.85, 1.05, 5.4),
    rest: new THREE.Vector3(side * 1.75, 0.16, 3.75),
    pos: new THREE.Vector3(side * 1.75, 0.16, 3.75),
    limb: add(root, new THREE.CylinderGeometry(0.15, 0.24, 1, 8), coat, 0, 0, 0),
    hand: add(root, new THREE.SphereGeometry(0.19, 8, 6), skin, 0, 0, 0),
  }));

  // 나를 쳐다볼 때의 고개 각도
  root.updateMatrixWorld();
  const toPlayer = root.worldToLocal(EYE.clone()).sub(root.worldToLocal(head.getWorldPosition(new THREE.Vector3())));
  const facing = { x: Math.atan2(toPlayer.y, Math.hypot(toPlayer.x, toPlayer.z)), y: Math.atan2(-toPlayer.x, -toPlayer.z) };
  // 맞은편은 가만히 있어도 나를 향하므로, 딴 데 볼 때 고개를 옆으로 돌려 둔다
  const idleY = seat === 2 ? 0.55 : 0;

  let reaching = null, moving = null;
  const CHEST = new THREE.Vector3(0.75, 1.0, 4.35);
  const GOAL = { cheat: new THREE.Vector3(-1.3, 0.62, 4.3), fidget: new THREE.Vector3(0.62, 2.42, 4.95) };
  const dir = new THREE.Vector3();

  return {
    root,
    seat,
    hint: look.hint,
    tell: false,
    gaze: 'away',
    headPosition: () => head.getWorldPosition(new THREE.Vector3()),
    reach(world, seconds) {
      reaching = { to: root.worldToLocal(world.clone()).add(new THREE.Vector3(0, 0.3, 0.12)), seconds, time: 0 };
    },
    move(kind, seconds) {
      moving = kind && { goal: GOAL[kind], seconds, time: 0 };
    },
    update(t, dt) {
      const p = t + seat * 1.7;
      const on = (name) => this.tell && look.tell === name;
      body.position.y = Math.sin(p * 1.5) * 0.02;
      body.position.x = on('shake') ? Math.sin(t * 43) * 0.03 : 0;
      const glance = on('glance') && Math.sin(p * 2.4) > 0.1;
      const idle = glance ? { x: -0.55, y: 0 } : { x: -0.12 + Math.sin(p * 0.6) * 0.04, y: idleY + Math.sin(p * 0.37) * 0.3 };
      const toward = { away: 0, turning: 0.5, watching: 1 }[this.gaze];
      const targetX = idle.x + (facing.x - idle.x) * toward;
      const targetY = idle.y + (facing.y - idle.y) * toward;
      eyeMat.color.setHex(EYE_COLOR[this.gaze]);
      head.rotation.x += (targetX - head.rotation.x) * Math.min(1, dt * 7);
      head.rotation.y += (targetY - head.rotation.y) * Math.min(1, dt * 7);

      const [left, right] = arms;
      left.pos.copy(left.rest);
      if (on('tap')) left.pos.y += Math.max(0, Math.sin(t * 17)) * 0.13;
      right.pos.copy(right.rest);
      if (reaching) {
        reaching.time += dt;
        const f = Math.min(1, reaching.time / reaching.seconds);
        right.pos.lerp(reaching.to, Math.sin(f * Math.PI));
        if (f === 1) reaching = null;
      }
      if (moving) {
        moving.time += dt;
        const f = moving.time / moving.seconds, ease = (a, b) => THREE.MathUtils.smoothstep(f, a, b);
        // 가슴까지는 같은 동작 → 갈라짐 → 꼼지락 → 제자리
        right.pos.lerp(CHEST, ease(0, 0.2)).lerp(moving.goal, ease(0.25, 0.45));
        right.pos.y += Math.sin(t * 26) * 0.03 * ease(0.45, 0.5);
        right.pos.lerp(right.rest, ease(0.85, 1));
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
