/**
 * 모든 캐릭터가 같이 쓰는 움직임. 숫자만 계산하고 3D 는 모른다 (그리는 건 rig.js).
 *
 * 캐릭터마다 따로 만들지 않는 이유: 속임수(cheat)와 딴짓(fidget)은 처음이 똑같아야 한다.
 * 캐릭터 파일에서 움직임을 바꿀 수 있으면 시작만 보고 속임수를 알아채게 된다.
 */
export const smooth = (x, a, b) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/** 좌석 기준 손 위치: +z 가 자기 등 뒤, 탁자는 -z 쪽 */
export const HAND = {
  rest: [1.75, 0.16, 3.75],   // 평소 (왼손은 x 가 반대)
  chest: [0.75, 1.0, 4.35],   // 손장난이 갈라지기 전까지 가는 곳
  sleeve: [-1.3, 0.62, 4.3],  // 속임수: 반대쪽 소매
  touch: [0.62, 2.5, 4.95],   // 딴짓: 모자. 캐릭터의 touch 로 바꿀 수 있다
};

/**
 * 손장난의 진행 (f: 0~1). 가슴까지 → 갈라짐 → 꼼지락 → 제자리.
 * 종류를 일부러 받지 않는다. 종류에 따라 다른 건 목적지(goal)뿐이고, SPLIT 전에는 쓰이지 않는다.
 */
export const SPLIT = 0.25;
export const moveWeights = (f) => ({
  chest: smooth(f, 0, 0.2),
  goal: smooth(f, SPLIT, 0.45),
  wiggle: 0.03 * smooth(f, 0.45, 0.5),
  back: smooth(f, 0.85, 1),
});

/** 패를 버리러 손을 뻗었다가 되돌리는 정도 (f: 0~1) */
export const reachWeight = (f) => Math.sin(f * Math.PI);

/**
 * 버릇. 캐릭터의 tell 에 이름을 적는다. t 는 시각, p 는 좌석마다 어긋난 시각.
 * 바꿀 것만 돌려준다: bodyX 몸 좌우, handY 왼손 높이, look 고개 각도
 */
export const TELLS = {
  tap: (t) => ({ handY: Math.max(0, Math.sin(t * 17)) * 0.13 }),
  glance: (t, p) => (Math.sin(p * 2.4) > 0.1 ? { look: { x: -0.55, y: 0 } } : {}),
  shake: (t) => ({ bodyX: Math.sin(t * 43) * 0.03 }),
};

/** 가만히 있을 때의 고개 각도. side: 옆으로 돌려 두는 각도 */
export const idleLook = (p, side) => ({ x: -0.12 + Math.sin(p * 0.6) * 0.04, y: side + Math.sin(p * 0.37) * 0.3 });
/** 몸의 높이. 신나면 들썩들썩, 평소에는 숨쉬기 */
export const bodyY = (t, p, happy) => (happy ? Math.abs(Math.sin(t * 7)) * 0.22 : Math.sin(p * 1.5) * 0.02);

/** 서버가 정한 시선: 나를 향하는 정도와 눈 색 */
export const GAZE = {
  away: { toward: 0, eye: 0x1c1210 },
  turning: { toward: 0.5, eye: 0xff8a00 },
  watching: { toward: 1, eye: 0xff2a14 },
};

/** 패를 밀어 놓는 순간 손가락을 편다. */
export const gripWeight = f => smooth(f, 0, .21) * (1 - smooth(f, .4, .57));

/** 감쇠 진동의 해를 사용해 프레임 간격이 길어져도 튀지 않는다. */
export function spring() {
  let value = 0, speed = 0;
  return (target, dt) => {
    const x = value - target, fade = Math.exp(-7 * dt);
    const c = Math.cos(11 * dt), s = Math.sin(11 * dt) / 11;
    value = target + fade * (x * c + (speed + 7 * x) * s);
    speed = fade * (speed * c - (7 * speed + 170 * x) * s);
    return value;
  };
}
