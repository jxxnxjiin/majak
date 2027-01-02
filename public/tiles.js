// 패 앞면 그림 (SVG). 외부 이미지 없이 코드로 그려서 data URI 로 쓴다.
//
//   faceUrl(tileId) → 'url("data:image/svg+xml,...")'  (종류 + 적도라 여부로 캐시)
//
// 그림 영역은 60×80. 패 몸통(상아색 면, 두께, 그림자)은 CSS 가 그린다.

const INK = '#1b2433';
const RED = '#c8322f';
const RED_DARK = '#8e1f1d';
const GREEN = '#1d7a4c';
const GREEN_DARK = '#11502f';
const BLUE = '#1f4f9e';
const CREAM = '#fffaf0';
const SERIF = `'Noto Serif CJK KR','Noto Serif KR','Noto Serif CJK JP','Source Han Serif','Songti SC','SimSun','Batang',serif`;

const isRedFive = (t) => t === 16 || t === 52 || t === 88;

// ---------- 통수: 동그라미 ----------

const COLORS = { b: BLUE, g: GREEN, r: RED };

function coin(cx, cy, r, c) {
  const color = COLORS[c];
  return `<g>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.74}" fill="${CREAM}"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.58}" fill="${color}"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.3}" fill="${CREAM}"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 0.14}" fill="${color}"/>
  </g>`;
}

/** [cx, cy, 색] 목록. 반지름은 숫자별 */
const PIN = {
  2: [12.5, [[30, 22, 'g'], [30, 58, 'b']]],
  3: [10.5, [[16, 16, 'b'], [30, 40, 'r'], [44, 64, 'g']]],
  4: [11, [[17, 22, 'b'], [43, 22, 'g'], [17, 58, 'g'], [43, 58, 'b']]],
  5: [9.6, [[16, 16, 'b'], [44, 16, 'g'], [30, 40, 'r'], [16, 64, 'g'], [44, 64, 'b']]],
  6: [9, [[19, 14, 'g'], [41, 14, 'g'], [19, 44, 'r'], [41, 44, 'r'], [19, 66, 'r'], [41, 66, 'r']]],
  7: [7.8, [[13, 11, 'g'], [30, 18, 'g'], [47, 25, 'g'], [19, 48, 'r'], [41, 48, 'r'], [19, 67, 'r'], [41, 67, 'r']]],
  8: [8.6, [[19, 11, 'b'], [41, 11, 'b'], [19, 30.5, 'b'], [41, 30.5, 'b'], [19, 50, 'b'], [41, 50, 'b'], [19, 69.5, 'b'], [41, 69.5, 'b']]],
  9: [8.2, [[13, 15, 'b'], [30, 15, 'b'], [47, 15, 'b'], [13, 40, 'r'], [30, 40, 'r'], [47, 40, 'r'], [13, 65, 'g'], [30, 65, 'g'], [47, 65, 'g']]],
};

function pinFace(n, red) {
  if (n === 1) {
    // 큰 장식 동그라미
    const rings = [[24, GREEN], [21, CREAM], [18.5, RED], [14.5, CREAM], [12, BLUE], [7.5, CREAM], [4.5, RED]];
    const petals = Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return `<circle cx="${30 + Math.cos(a) * 16.5}" cy="${40 + Math.sin(a) * 16.5}" r="1.6" fill="${CREAM}"/>`;
    }).join('');
    return rings.map(([r, c]) => `<circle cx="30" cy="40" r="${r}" fill="${c}"/>`).join('') + petals;
  }
  const [r, list] = PIN[n];
  return list.map(([x, y, c]) => coin(x, y, r, red ? 'r' : c)).join('');
}

// ---------- 삭수: 대나무 ----------

function stick(cx, cy, h, c, rot = 0) {
  const color = c === 'r' ? RED : c === 'b' ? BLUE : GREEN;
  const dark = c === 'r' ? RED_DARK : c === 'b' ? '#173a73' : GREEN_DARK;
  const top = cy - h / 2;
  return `<g transform="rotate(${rot} ${cx} ${cy})">
    <rect x="${cx - 4.4}" y="${top}" width="8.8" height="${h}" rx="3.8" fill="${color}"/>
    <rect x="${cx - 5.2}" y="${top}" width="10.4" height="3" rx="1.5" fill="${dark}"/>
    <rect x="${cx - 5.2}" y="${cy - 1.5}" width="10.4" height="3" rx="1.5" fill="${dark}"/>
    <rect x="${cx - 5.2}" y="${top + h - 3}" width="10.4" height="3" rx="1.5" fill="${dark}"/>
    <line x1="${cx - 1.4}" y1="${top + 4.5}" x2="${cx - 1.4}" y2="${cy - 3}" stroke="${CREAM}" stroke-width="1.4" opacity=".55"/>
    <line x1="${cx - 1.4}" y1="${cy + 3}" x2="${cx - 1.4}" y2="${top + h - 4.5}" stroke="${CREAM}" stroke-width="1.4" opacity=".55"/>
  </g>`;
}

const SOU = {
  2: [[30, 22, 26], [30, 58, 26]],
  3: [[30, 21, 25], [19, 59, 25], [41, 59, 25]],
  4: [[19, 22, 26], [41, 22, 26], [19, 58, 26], [41, 58, 26]],
  5: [[15, 21, 25], [45, 21, 25], [30, 40, 25, 'r'], [15, 59, 25], [45, 59, 25]],
  6: [[13, 22, 26], [30, 22, 26], [47, 22, 26], [13, 58, 26], [30, 58, 26], [47, 58, 26]],
  7: [[30, 13, 19, 'r'], [13, 40, 20], [30, 40, 20], [47, 40, 20], [13, 66, 20], [30, 66, 20], [47, 66, 20]],
  8: [[10, 22, 26], [23, 22, 26, 'g', 22], [37, 22, 26, 'g', -22], [50, 22, 26], [10, 58, 26], [23, 58, 26, 'g', -22], [37, 58, 26, 'g', 22], [50, 58, 26]],
  9: [[13, 14, 20], [30, 14, 20, 'r'], [47, 14, 20], [13, 40, 20], [30, 40, 20, 'r'], [47, 40, 20], [13, 66, 20], [30, 66, 20, 'r'], [47, 66, 20]],
};

/** 1삭: 대나무 위의 새 */
function bird() {
  return `<g>
    <path d="M30 50 L17 74 L25 72 L30 76 L35 72 L43 74 Z" fill="${BLUE}"/>
    <path d="M30 52 L22 72 L30 69 L38 72 Z" fill="${RED}"/>
    <ellipse cx="30" cy="40" rx="11" ry="14" fill="${GREEN}"/>
    <path d="M21 36 Q30 30 39 36 Q34 50 30 52 Q26 50 21 36 Z" fill="${GREEN_DARK}"/>
    <path d="M24 40 Q30 44 36 40" stroke="${CREAM}" stroke-width="1.2" fill="none" opacity=".7"/>
    <path d="M24 46 Q30 50 36 46" stroke="${CREAM}" stroke-width="1.2" fill="none" opacity=".7"/>
    <circle cx="30" cy="20" r="8" fill="${RED}"/>
    <path d="M27 13 Q30 5 33 13" fill="${RED_DARK}"/>
    <circle cx="32.5" cy="18.5" r="1.8" fill="${CREAM}"/>
    <circle cx="32.8" cy="18.5" r="0.9" fill="${INK}"/>
    <path d="M37 20 L44 22 L37 24 Z" fill="#e0a030"/>
  </g>`;
}

function souFace(n, red) {
  if (n === 1) return bird();
  return SOU[n].map(([x, y, h, c = 'g', rot = 0]) => stick(x, y, h, red ? 'r' : c, rot)).join('');
}

// ---------- 만수, 자패: 글자 ----------

const MAN_NUM = ['一', '二', '三', '四', '伍', '六', '七', '八', '九'];

const text = (x, y, size, color, s, weight = 700) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-family="${SERIF}" font-weight="${weight}" fill="${color}" text-anchor="middle" dominant-baseline="central">${s}</text>`;

function manFace(n, red) {
  return text(30, 25, 30, red ? RED : INK, MAN_NUM[n - 1], 800) + text(30, 59, 32, RED, '萬', 800);
}

function honorFace(k) {
  if (k === 31) {
    // 白: 파란 테두리만
    return `<rect x="13" y="15" width="34" height="50" rx="3" fill="none" stroke="${BLUE}" stroke-width="3"/>
      <rect x="17.5" y="19.5" width="25" height="41" rx="1.5" fill="none" stroke="${BLUE}" stroke-width="1.2"/>`;
  }
  const ch = ['東', '南', '西', '北', '', '發', '中'][k - 27];
  const color = k === 32 ? GREEN : k === 33 ? RED : INK;
  return text(30, 41, 44, color, ch, 900);
}

// ---------- 캐시 ----------

const cache = new Map();

/** 패 앞면 그림의 CSS url(...) 값 */
export function faceUrl(tile) {
  const k = tile >> 2;
  const red = isRedFive(tile);
  const key = red ? `${k}r` : String(k);
  let url = cache.get(key);
  if (!url) {
    const n = (k % 9) + 1;
    const body = k < 9 ? manFace(n, red) : k < 18 ? pinFace(n, red) : k < 27 ? souFace(n, red) : honorFace(k);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 80">${body}</svg>`;
    url = `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, '%27')}")`;
    cache.set(key, url);
  }
  return url;
}
