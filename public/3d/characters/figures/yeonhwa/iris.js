import * as T from 'three';

// 아래쪽에 호박색 빛을 모으고 세 시선의 반사광 위치를 맞춘다.
export function makeIris(color) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const c = canvas.getContext('2d');
  c.scale(1.5, 1.5);
  c.fillStyle = '#fffaf8';
  c.fillRect(0, 0, 256, 256);
  const oval = (x, y, rx, ry, paint) => {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    c.fillStyle = paint;
    c.fill();
  };
  const gradient = (colors) => {
    const g = c.createLinearGradient(0, 7, 0, 247);
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  };
  const brown = color === '#844832';
  oval(128, 128, 124, 125, gradient(['#23121a', '#2b1119', '#5a3026']));
  oval(128, 132, 115, 117, gradient(brown
    ? ['#1d1119', '#33201f', '#4f2c22', '#7f4a30', '#d9a274']
    : ['#431122', color, color, color, '#ffcc78']));
  for (let i = 0; i < 32; i++) {
    c.save();
    c.translate(128, 128);
    c.rotate(i * Math.PI / 16);
    oval(0, 83 + 8 * Math.sin(i * 31), 2 + i % 4, 12 + i % 8, i % 2 ? '#fff4cb1e' : '#6e24141a');
    c.restore();
  }
  const glow = c.createRadialGradient(128, 218, 2, 128, 218, 60);
  glow.addColorStop(0, '#ffd499');
  glow.addColorStop(1, '#ffb28800');
  oval(128, 208, 74, 34, glow);
  oval(128, 121, 49, 61, gradient(['#170d17', '#2f151b', '#a35639']));
  for (const [x, y, r] of [[94, 86, 19], [69, 101, 6], [176, 177, 7]]) {
    oval(x, y, r, r * .93, '#fffdfa');
  }
  const map = new T.CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  return map;
}
