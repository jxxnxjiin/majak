import * as T from 'three';

// 홍채 아래쪽에 빛을 모으고 유리알의 반사광은 시선 색과 무관하게 남긴다.
export function makeIris(color) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const c = canvas.getContext('2d');
  c.scale(1.5, 1.5);
  c.fillStyle = '#fffbf6';
  c.fillRect(0, 0, 256, 256);
  const oval = (x, y, rx, ry, paint) => {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    c.fillStyle = paint;
    c.fill();
  };
  const green = color === '#83b63e';
  const gradient = (colors) => {
    const g = c.createLinearGradient(0, 12, 0, 244);
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  };
  oval(128, 128, 124, 126, gradient(['#23131e', '#342329', green ? '#776126' : '#751729']));
  oval(128, 131, 114, 117, gradient(green
    ? ['#251e22', '#174740', '#397242', color, '#ffef73']
    : ['#300f24', color, color, color, '#fff184']));
  for (let i = 0; i < 38; i++) {
    const a = i * 2 * Math.PI / 38;
    c.save();
    c.translate(128, 128);
    c.rotate(a);
    c.globalAlpha = .1 + .12 * Math.sin(43 * i) ** 2;
    oval(0, 80 + 7 * Math.sin(i * 48), 3 + 3 * (i % 3), 22 + 4 * Math.sin(i), i % 2 ? '#fffeb2' : '#413022');
    c.restore();
  }
  const glow = c.createRadialGradient(125, 222, 3, 125, 222, 90);
  glow.addColorStop(0, '#fffeb6');
  glow.addColorStop(1, '#fffd6d00');
  oval(128, 201, 77, 40, glow);
  oval(128, 118, 37, 64, gradient(['#130e1a', '#19211a', green ? '#79811e' : '#951420']));
  for (const [x, y, r, paint] of [
    [91, 65, 24, '#fffdf5'], [132, 47, 11, '#ffffff'], [106, 105, 6, '#ffffdc'],
    [188, 179, 8, '#ffffcd'], [58, 162, 5, '#fffcb9'], [164, 83, 3, '#fffce6'],
    [109, 216, 5, '#ffffff'], [200, 95, 8, '#ffffff66'],
  ]) oval(x, y, r, r * .94, paint);
  for (const [x, y, r] of [[42, 103, 11], [162, 196, 13], [79, 186, 7]]) {
    c.fillStyle = x === 42 && green ? '#78ece1be' : '#fffac3';
    c.beginPath();
    c.moveTo(x, y - r);
    for (const [i, j] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) c.quadraticCurveTo(x, y, x + i * r, y + j * r);
    c.fill();
  }
  const map = new T.CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  return map;
}
