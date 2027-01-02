import { isRed } from './layout.js';

const INK = '#151626', RED = '#bd1823', GREEN = '#006044', BLUE = '#123473', GOLD = '#cb8928';
const SERIF = '"Noto Serif CJK JP", "Noto Serif KR", "Yu Mincho", "Batang", serif';

/** 통수/삭수 배치: [x, y] 는 -1..1 */
const ROWS = {
  1: [[0]], 2: [[0], [0]], 3: [[-.6], [0], [.6]], 4: [[-.5, .5], [-.5, .5]], 5: [[-.6, .6], [0], [-.6, .6]],
  6: [[-.5, .5], [-.5, .5], [-.5, .5]], 7: [[0], [-.6, 0, .6], [-.6, 0, .6]],
  8: [[-.5, .5], [-.5, .5], [-.5, .5], [-.5, .5]], 9: [[-.6, 0, .6], [-.6, 0, .6], [-.6, 0, .6]],
};

function disk(g, x, y, radius, color) {
  g.fillStyle = color;
  g.beginPath(); g.arc(x, y, radius, 0, 2 * Math.PI); g.fill();
}

/** 일통은 꽃무늬, 일삭은 공작 */
function rosette(g) {
  disk(g, 96, 132, 85, BLUE);
  disk(g, 96, 132, 76, '#f6e5c1');
  disk(g, 96, 132, 71, GREEN);
  g.translate(96, 132);
  for (let i = 0; i < 12; i++) {
    g.rotate(Math.PI / 6);
    g.fillStyle = '#ffe3a2';
    g.beginPath(); g.ellipse(0, -47, 8, 19, 0, 0, 7); g.fill();
    disk(g, 0, -53, 5, BLUE);
  }
  disk(g, 0, 0, 34, GOLD);
  disk(g, 0, 0, 29, RED);
  disk(g, 0, 0, 12, '#ffe3a2');
}

function peacock(g) {
  const fill = (color, path) => { g.fillStyle = color; g.fill(new Path2D(path)); };
  for (let i = -2; i <= 2; i++) {
    g.save();
    g.translate(98, 132); g.rotate(i * 0.32);
    const h = 62 - i * i * 4;
    g.fillStyle = GREEN;
    g.beginPath(); g.ellipse(0, h, 13, h, 0, 0, 7); g.fill();
    disk(g, 0, h * 2 - 19, 10, GOLD);
    disk(g, 0, h * 2 - 19, 6, BLUE);
    g.restore();
  }
  fill(RED, 'M58 44 L14 64 L59 64 Z M74 42 L57 9 L79 24 L94 8 L89 46 Z');
  fill(BLUE, 'M49 61 Q47 27 75 32 C127 41 83 102 156 109 Q150 169 88 164 C28 153 96 53 49 61');
  disk(g, 68, 48, 8, '#fff3cd');
  disk(g, 67, 48, 4, INK);
  fill(GOLD, 'M79 113 Q92 82 161 95 Q140 151 79 141 Z');
  fill(GREEN, 'M86 117 Q100 97 148 102 Q124 131 86 131 Z');
}

export function faceCanvas(id) {
  const k = id >> 2, red = isRed(id);
  const c = document.createElement('canvas');
  c.width = 192; c.height = 264;
  const g = c.getContext('2d');
  const text = (s, y, size, color) => {
    g.fillStyle = color;
    g.font = `900 ${size}px ${SERIF}`;
    const m = g.measureText(s);
    g.fillText(s, 96, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  };
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const n = (k % 9) + 1;
  if (k < 9) {
    text('一二三四五六七八九'[k], 68, 122, red ? RED : INK);
    text('萬', 193, 118, RED);
  } else if (k === 9) rosette(g);
  else if (k === 18) peacock(g);
  else if (k < 27) {
    const rows = ROWS[n], gap = 216 / rows.length;
    rows.forEach((xs, r) => xs.forEach((x) => {
      const px = 96 + x * 92, py = 132 + (r - (rows.length - 1) / 2) * gap;
      if (k < 18) {
        const radius = [3, 5, 7, 9].includes(n) ? 27 : Math.min(gap * 0.46, 43);
        const color = red || (n === 5 && r === 1) ? RED : [BLUE, GREEN, RED][r % 3];
        disk(g, px, py, radius, color);
        disk(g, px, py, radius * 0.64, '#fbebcb');
        disk(g, px, py, radius * 0.41, color);
      } else {
        const h = Math.min(84, gap * 0.84);
        g.fillStyle = red ? RED : n === 5 && r === 1 ? BLUE : GREEN;
        g.beginPath(); g.roundRect(px - 13, py - h / 2, 26, h, 7); g.fill();
        for (const offset of [-0.33, 0, 0.33]) g.fillRect(px - 19, py + h * offset - 4, 38, 8);
        g.fillStyle = '#bce7bb';
        g.fillRect(px - 7, py - h * 0.32 + 4, 4, h * 0.64 - 8);
      }
    }));
  } else if (k === 31) {
    g.strokeStyle = BLUE; g.lineWidth = 14; g.strokeRect(24, 23, 144, 218);
    g.lineWidth = 5; g.strokeRect(40, 39, 112, 186);
    for (const x of [24, 168]) for (const y of [23, 241]) disk(g, x, y, 7, GOLD);
  } else {
    text('東南西北白發中'[k - 27], 132, 168, k === 32 ? GREEN : k === 33 ? RED : INK);
  }
  if (red) disk(g, 170, 21, 10, RED);
  return c;
}
