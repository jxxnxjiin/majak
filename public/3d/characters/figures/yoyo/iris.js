import * as T from 'three';

// 아래쪽에 모이는 푸른 빛과 작은 유리 조각 모양의 반사광.
export function makeIris(color) {
  const blue = color === '#718bb9';
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const c = canvas.getContext('2d');
  c.scale(1.5, 1.5);
  c.fillStyle = '#fffbfa';
  c.fillRect(0, 0, 256, 256);
  const oval = (x, y, w, h, fill) => {
    c.beginPath();
    c.ellipse(x, y, w, h, 0, 0, 2 * Math.PI);
    c.fillStyle = fill;
    c.fill();
  };
  function gradient(top, bottom, colors) {
    const g = c.createLinearGradient(0, top, 0, bottom);
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  }
  oval(128, 128, 125, 125, gradient(0, 256, blue ? ['#151328', '#323354', '#7295ba'] : ['#350717', '#9b2215', color]));
  oval(128, 128, 116, 118, gradient(9, 241, blue
    ? ['#1e2031', '#363855', '#536487', color, '#c1ecff']
    : ['#371323', color, color, '#ffdf8a']));
  for (let i = 0; i < 48; i++) {
    c.save();
    c.translate(128, 128);
    c.rotate(i * Math.PI / 24);
    oval(0, 86 + 11 * Math.sin(i * 5), 2 + i % 4, 17 + 7 * Math.sin(i), i % 3 ? '#bfe9ff18' : '#17153128');
    c.restore();
  }
  const glow = c.createRadialGradient(128, 213, 5, 128, 213, 96);
  glow.addColorStop(0, blue ? '#d1faff' : '#ffed97');
  glow.addColorStop(1, '#c1eaff00');
  oval(128, 201, 89, 42, glow);
  for (let i = 0; i < 14; i++) {
    c.save();
    c.translate(128, 128);
    c.rotate((i - 6.5) * .36);
    c.translate(0, 79 + 14 * Math.cos(i * 4));
    c.rotate(.8);
    c.fillStyle = i % 3 ? '#fffaff37' : '#fbfaff22';
    const w = 10 + 4 * Math.sin(i * 23);
    c.fillRect(-w, -w, w * 2, w * 2);
    c.restore();
  }
  oval(128, 117, 41, 49, gradient(70, 169, blue ? ['#181b31', '#252c47', '#6078a4'] : ['#240720', '#561222', '#af3313']));
  const haze = c.createRadialGradient(110, 161, 3, 113, 166, 75);
  haze.addColorStop(0, blue ? '#bddaff48' : '#ffbb472c');
  haze.addColorStop(1, '#ffffff00');
  oval(113, 166, 76, 74, haze);
  for (const [x, y, w, h, fill] of [
    [97, 69, 28, 25, '#fffefd'], [134, 57, 9, 9, '#fffaff'], [112, 102, 5, 5, '#ffffffcd'],
    [47, 98, 9, 8, '#e2f9ff9c'], [189, 175, 9, 9, '#fffaffeb'], [163, 195, 5, 5, '#ffffff'],
    [78, 199, 14, 11, '#ffffff9c'], [196, 86, 4, 4, '#ffffffbd'],
  ]) oval(x, y, w, h, fill);
  const map = new T.CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  return map;
}
