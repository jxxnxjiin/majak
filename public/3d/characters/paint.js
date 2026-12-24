/**
 * 사람 얼굴 그리기: 눈, 눈썹, 입, 화장을 캔버스에 그려 머리 앞면에 붙인다 (그림 파일 없음).
 * 좌표는 머리 반지름을 1 로 본 정면 그림: 가운데가 (0, 0), y 는 아래로 커진다.
 */
import { GAZE } from './motion.js';

const css = (hex, a = 1) => `rgba(${hex >> 16}, ${(hex >> 8) & 255}, ${hex & 255}, ${a})`;
const mix = (hex, to, k) => [16, 8, 0].reduce((sum, s) => sum + (Math.round(((hex >> s) & 255) * (1 - k) + ((to >> s) & 255) * k) << s), 0);

/** 눈매. w 반 폭, top/bot 위아래 높이, inn/out 눈머리와 눈꼬리 높이(위가 -) */
const EYES = {
  round: { w: 0.17, top: 0.235, bot: 0.15, inn: 0.03, out: 0.01 },
  cat: { w: 0.185, top: 0.21, bot: 0.125, inn: 0.05, out: -0.035 },
  droopy: { w: 0.175, top: 0.2, bot: 0.14, inn: 0, out: 0.05 },
  narrow: { w: 0.175, top: 0.12, bot: 0.075, inn: 0.02, out: -0.01 },
};
const LASHES = { none: 0, natural: 0.045, long: 0.07 };

function layer(SIZE) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d');
  g.setTransform(SIZE / 2, 0, 0, SIZE / 2, SIZE / 2, SIZE / 2);
  g.lineCap = g.lineJoin = 'round';
  return { canvas, g };
}
function glow(g, x, y, rx, ry, color, a) {
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  const f = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  f.addColorStop(0, css(color, a));
  f.addColorStop(1, css(color, 0));
  g.fillStyle = f;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}

/** 한쪽 눈. 바깥쪽이 +x 가 되게 뒤집어서 그린다. shine: 눈동자만 담는 발광용 그림 */
function eye(g, shine, side, p, { mood, gaze, closed }) {
  const e = EYES[p.eyes], lash = LASHES[p.lashes], lid = mood === 'sad' ? 0.35 : 0, top = e.top * (1 - lid);
  for (const c of [g, shine]) { c.save(); c.translate(side * p.gap, -p.height); c.scale(side * p.size, p.size); }
  const upper = (c, up = 0) => c.bezierCurveTo(-e.w * 0.6, e.inn - top * 1.3 - up, e.w * 0.55, e.out - top * 1.35 - up, e.w, e.out - up * 0.4);
  const shape = (c) => { c.beginPath(); c.moveTo(-e.w, e.inn); upper(c); c.bezierCurveTo(e.w * 0.7, e.out + e.bot * 1.2, -e.w * 0.5, e.inn + e.bot * 1.3, -e.w, e.inn); };
  const ink = css(0x2a171a);

  if (closed || mood === 'happy') {
    const up = mood === 'happy' ? -0.13 : 0.075;
    g.strokeStyle = ink;
    g.lineWidth = 0.034;
    g.beginPath(); g.moveTo(-e.w, 0.03); g.quadraticCurveTo(0, 0.03 + up * 1.5, e.w, 0.02); g.stroke();
    if (lash) { g.lineWidth = 0.02; g.beginPath(); g.moveTo(e.w * 0.98, 0.02); g.lineTo(e.w + lash * 0.7, 0.02 - lash * 0.35); g.stroke(); }
  } else {
    if (p.shadow !== null) for (let i = 0; i < 6; i++) { // 아이섀도: 겹쳐 칠해 번지게
      g.fillStyle = css(p.shadow, 0.09);
      g.beginPath(); g.moveTo(-e.w, e.inn); upper(g, 0.02 + i * 0.016); g.lineTo(e.w + i * 0.008, e.out - i * 0.006); upper(g); g.fill();
    }
    g.fillStyle = css(0xfffaf5);
    shape(g); g.fill();
    for (const c of [g, shine]) { c.save(); shape(c); c.clip(); }
    const iris = gaze === 'away' ? p.iris : GAZE[gaze].eye, r = 0.135, cy = (e.bot - e.top) * 0.3 + lid * 0.05, tall = 1.18;
    const f = g.createLinearGradient(0, cy - r, 0, cy + r);
    f.addColorStop(0, css(mix(iris, 0x000000, 0.65)));
    f.addColorStop(0.55, css(iris));
    f.addColorStop(1, css(mix(iris, 0xffffff, 0.45)));
    g.fillStyle = f;
    g.beginPath(); g.ellipse(0, cy, r, r * tall, 0, 0, 7); g.fill();
    g.strokeStyle = css(mix(iris, 0x000000, 0.7)); g.lineWidth = 0.012; g.stroke();
    glow(g, 0, cy + r * 0.62, r * 0.75, r * 0.42, mix(iris, 0xffffff, 0.75), 0.75); // 아래쪽에 고인 빛
    g.fillStyle = css(0x120a0c);
    g.beginPath(); g.ellipse(0, cy - 0.005, 0.05, 0.068, 0, 0, 7); g.fill();
    g.strokeStyle = css(0x4a3038, 0.35); g.lineWidth = 0.07; // 윗눈꺼풀 그림자
    g.beginPath(); g.moveTo(-e.w, e.inn); upper(g); g.stroke();
    g.fillStyle = css(0xffffff);
    g.beginPath(); g.ellipse(side * -0.05, cy - 0.065, 0.042, 0.05, 0, 0, 7); g.fill();
    g.beginPath(); g.arc(side * 0.055, cy + 0.065, 0.02, 0, 7); g.fill();
    shine.fillStyle = css(iris, gaze === 'away' ? 0.25 : 1);
    shine.beginPath(); shine.ellipse(0, cy, r, r * tall, 0, 0, 7); shine.fill();
    g.restore(); shine.restore();
    // 윗속눈썹 선은 눈꼬리로 갈수록 두껍다
    g.fillStyle = ink;
    g.beginPath(); g.moveTo(-e.w, e.inn); upper(g, 0.035); g.lineTo(e.w + lash, e.out - 0.035 - lash * 0.7); g.lineTo(e.w, e.out + 0.012);
    g.bezierCurveTo(e.w * 0.55, e.out - top * 1.35, -e.w * 0.6, e.inn - top * 1.3, -e.w, e.inn); g.fill();
    g.strokeStyle = css(0x8a5048, 0.5); g.lineWidth = 0.009; // 쌍꺼풀, 아랫선
    g.beginPath(); g.moveTo(-e.w * 0.75, e.inn - top * 0.62 - 0.05); g.bezierCurveTo(-e.w * 0.4, e.inn - top * 1.3 - 0.055, e.w * 0.5, e.out - top * 1.35 - 0.055, e.w * 0.95, e.out - 0.06); g.stroke();
    g.beginPath(); g.moveTo(e.w * 0.9, e.out + 0.02); g.quadraticCurveTo(e.w * 0.5, e.bot * 1.02, 0, e.bot * 0.98); g.stroke();
  }
  // 눈썹
  const lift = mood === 'happy' ? 0.03 : 0, tilt = mood === 'happy' ? Math.max(0, p.browTilt) : p.browTilt + (mood === 'sad' ? 0.3 : 0);
  const t = { thin: 0.011, normal: 0.018, thick: 0.03 }[p.brows];
  g.translate(0.015, -e.top - 0.115 - lift);
  g.rotate(tilt);
  g.fillStyle = css(p.browColor, 0.85);
  g.beginPath(); g.moveTo(-0.13, 0.012 - t); g.quadraticCurveTo(0.02, -0.05 - t, 0.16, 0.012); g.quadraticCurveTo(0.02, -0.045 + t, -0.13, 0.012 + t); g.quadraticCurveTo(-0.15, 0.012, -0.13, 0.012 - t); g.fill();
  for (const c of [g, shine]) c.restore();
}

function mouth(g, p, mood) {
  g.save();
  g.translate(0, 0.45);
  g.scale(0.82, 0.82);
  const line = css(0x6b2b2b), lip = p.lips;
  if (mood === 'happy') {
    g.fillStyle = css(0x6b1f26);
    g.beginPath(); g.moveTo(-0.13, -0.035); g.quadraticCurveTo(0, 0, 0.13, -0.035); g.bezierCurveTo(0.1, 0.13, -0.1, 0.13, -0.13, -0.035); g.fill();
    g.save(); g.clip();
    g.fillStyle = css(0xffffff); g.fillRect(-0.12, -0.05, 0.24, 0.062);
    g.fillStyle = css(0xe0727a); g.beginPath(); g.ellipse(0, 0.09, 0.07, 0.04, 0, 0, 7); g.fill();
    g.restore();
    g.strokeStyle = css(lip ?? 0x6b2b2b); g.lineWidth = lip === null ? 0.014 : 0.026; g.stroke();
  } else {
    const [l, m, r] = mood === 'sad' ? [0.03, -0.035, 0.03] : { smile: [-0.03, 0.035, -0.03], calm: [0, 0.006, 0], smirk: [0.012, 0.03, -0.045], pout: [0.018, -0.012, 0.018] }[p.mouth];
    const w = p.mouth === 'pout' ? 0.075 : 0.115;
    if (lip !== null) {
      g.fillStyle = css(lip, 0.8);
      g.beginPath(); g.moveTo(-w, l);
      g.bezierCurveTo(-w * 0.5, m - 0.05, -w * 0.25, m - 0.055, 0, m - 0.03); g.bezierCurveTo(w * 0.25, m - 0.055, w * 0.5, m - 0.05, w, r);
      g.bezierCurveTo(w * 0.5, m + 0.075, -w * 0.5, m + 0.075, -w, l); g.fill();
      glow(g, 0.015, m + 0.035, 0.05, 0.014, 0xffffff, 0.6);
    }
    g.strokeStyle = line; g.lineWidth = 0.014;
    g.beginPath(); g.moveTo(-w, l); g.quadraticCurveTo(0, m * 2 - (l + r) / 2, w, r); g.stroke();
  }
  g.restore();
}

/** 표정, 시선, 깜빡임에 맞는 얼굴 그림. { color, shine } 캔버스 두 장 */
export function paintFace(p, state, SIZE = 1024) {
  const { canvas, g } = layer(SIZE), { canvas: shine, g: s } = layer(SIZE);
  s.setTransform(1, 0, 0, 1, 0, 0); s.fillStyle = '#000'; s.fillRect(0, 0, SIZE, SIZE);
  s.setTransform(SIZE / 2, 0, 0, SIZE / 2, SIZE / 2, SIZE / 2);
  for (const side of [-1, 1]) {
    if (p.blush !== null) glow(g, side * 0.46, 0.27, 0.15, 0.1, p.blush, state.mood === 'happy' ? 0.8 : 0.55);
  }
  for (const side of [-1, 1]) glow(g, side * 0.032, 0.268, 0.024, 0.013, 0x8a3f30, 0.8); // 콧구멍 그늘
  glow(g, 0, 0.21, 0.028, 0.026, 0xffffff, 0.45); // 코끝 윤기
  if (p.stubble) { glow(g, 0, 0.62, 0.42, 0.24, 0x3a3432, 0.4); glow(g, 0, 0.37, 0.24, 0.07, 0x3a3432, 0.3); }
  for (const side of [-1, 1]) eye(g, s, side, p, state);
  mouth(g, p, state.mood);
  if (p.mark === 'mole') { g.fillStyle = css(0x2a1512); g.beginPath(); g.arc(0.2, 0.42, 0.014, 0, 7); g.fill(); }
  if (p.mark === 'freckles') for (const side of [-1, 1]) for (const [x, y] of [[0.24, 0.2], [0.31, 0.17], [0.37, 0.22], [0.29, 0.25], [0.44, 0.18]]) { g.fillStyle = css(0x9a5a3a, 0.6); g.beginPath(); g.arc(side * x, y, 0.012, 0, 7); g.fill(); }
  if (p.mark === 'scar') { g.strokeStyle = css(0xa8584a, 0.9); g.lineWidth = 0.018; g.beginPath(); g.moveTo(0.4, 0.12); g.lineTo(0.52, 0.36); for (const k of [0.25, 0.5, 0.75]) { g.moveTo(0.4 + 0.12 * k - 0.04, 0.12 + 0.24 * k + 0.02); g.lineTo(0.4 + 0.12 * k + 0.04, 0.12 + 0.24 * k - 0.02); } g.stroke(); }
  if (state.mood === 'sad') { g.fillStyle = css(0x9fd8f5, 0.9); g.beginPath(); g.moveTo(0.6, -0.42); g.quadraticCurveTo(0.67, -0.27, 0.6, -0.25); g.quadraticCurveTo(0.53, -0.27, 0.6, -0.42); g.fill(); } // 땀 한 방울
  return { color: canvas, shine };
}
