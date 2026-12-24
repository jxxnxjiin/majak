/** 꾸민 캐릭터 = 고른 것만 담은 작은 JSON(레시피). 저장하고 주고받는 건 이것뿐이고, 여기서 캐릭터 설정으로 바꾼다 */
import { defineCharacter } from './define.js';
import { BEARDS, COVERS_TOP, EARRINGS, ears, GLASSES, hair, HATS, OUTFITS } from './styles.js';

const R = 0.74;
const pick = (label, choices) => ({ kind: 'pick', label, choices });
const color = (label, colors, none = false) => ({ kind: 'color', label, colors, none });
const slide = (label, min, max) => ({ kind: 'slide', label, min, max });
const HAIR_COLORS = [0x1d1618, 0x4a2c1d, 0x8a5230, 0xd9a65a, 0xb23a2a, 0xe88fb0, 0x6a4fa0, 0x3a6ea5, 0x3f8f7a, 0x8a8a90, 0xf0ece4];
const CLOTH = [0x2b3f8c, 0x3f7fc4, 0x2f7f72, 0x5b8a3c, 0xe0a020, 0xc9502b, 0x8c1622, 0xd0688a, 0x6b4a8a, 0x2c3444, 0x1f1b1e, 0xf2ece0];

/** 꾸미기 화면의 탭과 항목. 여기에 있는 값만 받는다 */
export const TABS = {
  얼굴: {
    skin: color('피부', [0xffe2d4, 0xf8cfb4, 0xe5ac80, 0xc98a5c, 0x9a6240, 0x6b4029]),
    jaw: slide('턱선', 0, 0.6),
    nose: pick('코', { small: '아담', normal: '오똑', big: '큼직' }),
    mouth: pick('입', { smile: '미소', calm: '담담', smirk: '씩', pout: '뾰로통' }),
    mark: pick('특징', { none: '없음', mole: '점', freckles: '주근깨', scar: '흉터' }),
  },
  눈: {
    eyes: pick('눈매', { round: '동그란', cat: '고양이', droopy: '처진', narrow: '가느다란' }),
    // 주황과 빨강은 훔쳐보기를 들키는 신호라서 고를 수 없다
    iris: color('눈동자', [0x3a2216, 0x7a4a24, 0x3d7a4a, 0x2f74b5, 0x6a4fa0, 0x6d757d]),
    eyeSize: slide('크기', 0.75, 1.2),
    eyeGap: slide('사이', 0.27, 0.38),
    eyeHeight: slide('높이', -0.16, 0),
    lashes: pick('속눈썹', { none: '없음', natural: '자연', long: '길게' }),
    brows: pick('눈썹', { thin: '가늘게', normal: '보통', thick: '굵게' }),
    browTilt: slide('눈썹 기울기', -0.35, 0.3),
  },
  화장: {
    lips: color('입술', [0xd98880, 0xe0607a, 0xc21f35, 0x8c1f3a, 0xe8784a, 0x7a3f6a], true),
    shadow: color('아이섀도', [0xd46a8a, 0xb0503a, 0x8a5ab0, 0x3f7fb5, 0x3f8f7a, 0x5a4038], true),
    blush: color('볼', [0xf08a8a, 0xf5a070, 0xe070a0], true),
  },
  머리: {
    hair: pick('머리 모양', { bald: '민머리', short: '짧은', bob: '단발', long: '긴 머리', ponytail: '포니테일', bun: '올림', buns: '양쪽 만두', spiky: '뾰족', curly: '곱슬' }),
    bangs: pick('앞머리', { none: '없음', straight: '일자', parted: '가르마', swept: '넘긴' }),
    hairColor: color('색', HAIR_COLORS),
    beard: pick('수염', { none: '없음', stubble: '수염 자국', mustache: '콧수염', goatee: '염소수염', full: '덥수룩' }),
  },
  옷: {
    outfit: pick('옷', { bowtie: '나비넥타이', suit: '정장', scarf: '목도리', qipao: '차이나풍', hoodie: '후드', kimono: '기모노' }),
    coat: color('겉옷', CLOTH),
    light: color('안감·셔츠', CLOTH),
    accent: color('포인트', [0xf2c14e, ...CLOTH]),
    build: slide('몸집', 0.85, 1.15),
  },
  장식: {
    hat: pick('머리 위', { none: '없음', bowler: '중산모', beret: '베레모', cap: '야구 모자', band: '머리띠', flower: '꽃' }),
    glasses: pick('안경', { none: '없음', round: '동그란', square: '네모난' }),
    earrings: pick('귀걸이', { none: '없음', stud: '진주', hoop: '링' }),
  },
  버릇: { tell: pick('좋은 패가 들어오면', { tap: '탁자 두드리기', glance: '패 내려다보기', shake: '떨기' }) },
};
export const FIELDS = Object.assign({}, ...Object.values(TABS));
const NOSES = { small: { height: 0.12, width: 0.055 }, normal: { height: 0.17, width: 0.062 }, big: { height: 0.22, width: 0.095 } };
const HINTS = { tap: '손끝으로 탁자를 톡톡 두드리고 있다…', glance: '자기 패를 자꾸 내려다본다…', shake: '몸을 오들오들 떨고 있다…' };

export const DEFAULT = {
  skin: 0xf8cfb4, jaw: 0.28, nose: 'normal', mouth: 'smile', mark: 'none',
  eyes: 'round', iris: 0x3a2216, eyeSize: 1, eyeGap: 0.315, eyeHeight: -0.07, lashes: 'none', brows: 'normal', browTilt: 0,
  lips: null, shadow: null, blush: 0xf08a8a,
  hair: 'short', bangs: 'swept', hairColor: 0x4a2c1d, beard: 'none',
  outfit: 'hoodie', coat: 0x3f7fc4, light: 0xf2ece0, accent: 0xf2c14e, build: 1,
  hat: 'none', glasses: 'none', earrings: 'none', tell: 'tap',
};

/** 저장소나 주소에서 온 값을 그대로 믿지 않는다. 모르는 값은 기본값으로 바꾼다 */
export function normalize(raw) {
  const ok = (f, v) => (f.kind === 'pick' ? typeof v === 'string' && Object.hasOwn(f.choices, v)
    : f.kind === 'color' ? f.colors.includes(v) || (f.none && v === null)
      : typeof v === 'number' && v >= f.min && v <= f.max);
  return Object.fromEntries(Object.entries(FIELDS).map(([k, f]) => [k, raw && Object.hasOwn(raw, k) && ok(f, raw[k]) ? raw[k] : DEFAULT[k]]));
}

/** 아무렇게나 고른 모습. random: 0 이상 1 미만의 수를 주는 함수 */
export function randomRecipe(random) {
  const one = (list) => list[Math.floor(random() * list.length)];
  return Object.fromEntries(Object.entries(FIELDS).map(([k, f]) => [k,
    f.kind === 'pick' ? one(Object.keys(f.choices)) : f.kind === 'color' ? one(f.none ? [null, ...f.colors] : f.colors) : f.min + random() * (f.max - f.min)]));
}

export function fromRecipe(id, name, raw) {
  const r = normalize(raw), hatted = COVERS_TOP.includes(r.hat);
  return defineCharacter({
    id, name, tell: r.tell, hint: HINTS[r.tell], jaw: r.jaw, nose: NOSES[r.nose], build: r.build,
    colors: { fur: r.skin, light: r.light, coat: r.coat, tie: r.accent },
    paint: {
      eyes: r.eyes, iris: r.iris, size: r.eyeSize, gap: r.eyeGap, height: r.eyeHeight, lashes: r.lashes, brows: r.brows, browTilt: r.browTilt,
      browColor: r.hairColor === 0xf0ece4 ? 0x9a948a : r.hairColor, lips: r.lips, shadow: r.shadow, blush: r.blush, mouth: r.mouth, mark: r.mark, stubble: r.beard === 'stubble',
    },
    face(h, kit) {
      ears(h, kit);
      hair(h, kit, { style: r.hair, bangs: r.bangs, color: r.hairColor, hatted });
      BEARDS[r.beard](h, kit, kit.soft(r.hairColor));
      GLASSES[r.glasses](h, kit, kit.soft(0x2a2430), r.eyeGap * R, r.eyeHeight * R);
      EARRINGS[r.earrings](h, kit);
    },
    hat: HATS[r.hat],
    outfit: OUTFITS[r.outfit],
    touch: [0.6, 2.85, 4.95],
  });
}

const recipe = (changes) => ({ ...DEFAULT, ...changes });
/** 꾸미기의 시작 모습. 게임의 등장인물도 이 레시피로 만든다 */
export const PRESETS = {
  fighter: { name: '무도가', recipe: recipe({
    skin: 0xffe2d4, jaw: 0.32, mouth: 'smile', eyes: 'cat', iris: 0x7a4a24, eyeSize: 1.1, lashes: 'long', browTilt: -0.08,
    lips: 0xe0607a, shadow: 0xd46a8a, hair: 'buns', bangs: 'parted', hairColor: 0x4a2c1d, outfit: 'qipao', coat: 0x3f7fc4, light: 0xf2ece0, accent: 0xf2c14e, build: 0.9, earrings: 'stud' }) },
  madam: { name: '마담', recipe: recipe({
    skin: 0xffe2d4, jaw: 0.34, mouth: 'calm', mark: 'mole', eyes: 'droopy', iris: 0x3a2216, lashes: 'long', brows: 'thin', browTilt: -0.05, lips: 0xc21f35, shadow: 0x8a5ab0,
    hair: 'bun', bangs: 'swept', hairColor: 0x1d1618, outfit: 'kimono', coat: 0x8c1622, light: 0xf2ece0, accent: 0xf2c14e, build: 0.9, earrings: 'hoop' }) },
  boss: { name: '사장님', recipe: recipe({
    skin: 0xe5ac80, jaw: 0.1, nose: 'big', mouth: 'calm', eyes: 'narrow', brows: 'thick', browTilt: 0.05, blush: null,
    hair: 'short', bangs: 'none', hairColor: 0x8a8a90, beard: 'mustache', outfit: 'suit', coat: 0x2c3444, accent: 0x8c1622, build: 1.15, hat: 'bowler', glasses: 'round', tell: 'glance' }) },
};
