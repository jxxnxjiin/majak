/** 캐릭터 파일이 꼭 지켜야 하는 설정. 빠지거나 틀리면 어디가 문제인지 바로 알려 준다 */
import { TELLS } from './motion.js';
import { bowler, bowTie } from './parts.js';

const COLORS = ['fur', 'light', 'coat', 'tie'];

/**
 * 필수
 *   id      영어 소문자 이름 (파일 이름과 같게)
 *   name    한국어 이름
 *   colors  { fur 털이나 피부, light 배와 입가, 셔츠, coat 옷, tie 넥타이와 모자 띠 } 0xRRGGBB
 *   tell    버릇: motion.js 의 TELLS 중 하나
 *   hint    버릇이 보일 때 나오는 설명
 *   face    (머리, kit) => 귀, 무늬, 입을 붙인다. 눈과 볼은 공통이다.
 * 선택
 *   paint   사람 얼굴 그림 (recipe.js 가 만든다). 있으면 공통 눈 대신 눈, 눈썹, 입을 그려 붙인다
 *   jaw     사람의 턱선 0 (둥근 얼굴) ~ 0.5 (갸름한 얼굴)
 *   nose    사람의 코 { height 높이, width 폭 }
 *   build   몸집 (1)
 *   figure  figures/ 의 통째로 만든 인물 이름. 있으면 face, hat, outfit 을 쓰지 않는다
 *   eyes    { gap 눈 사이 (0.29), height 높이 (0.05), size 크기 (1) }
 *   hat     (머리, kit) => 모자를 씌운다. null 이면 맨머리. 기본은 중산모
 *   outfit  (몸, kit) => 옷 장식, 꼬리 등을 붙인다. 기본은 나비넥타이
 *   touch   딴짓할 때 손이 가는 곳 [x, y, z]. 키가 큰 모자를 씌웠을 때 등
 */
export function defineCharacter(def) {
  const who = `캐릭터 "${def.id ?? def.name ?? '?'}"`;
  const need = (ok, what) => { if (!ok) throw new Error(`${who}: ${what}`); };
  need(/^[a-z][a-z0-9-]*$/.test(def.id ?? ''), 'id 는 영어 소문자로 시작하는 이름이어야 합니다');
  need(typeof def.name === 'string' && def.name, 'name 이 없습니다');
  for (const c of COLORS) need(Number.isInteger(def.colors?.[c]) && def.colors[c] >= 0 && def.colors[c] <= 0xffffff, `colors.${c} 는 0xRRGGBB 색이어야 합니다`);
  need(Object.hasOwn(TELLS, def.tell ?? ''), `tell 은 ${Object.keys(TELLS).join(', ')} 중 하나여야 합니다`);
  need(typeof def.hint === 'string' && def.hint, 'hint 가 없습니다');
  need(def.figure ? typeof def.figure === 'string' : typeof def.face === 'function', 'face 함수가 없습니다');
  for (const k of ['hat', 'outfit']) need(def[k] == null || typeof def[k] === 'function', `${k} 은(는) 함수이거나 null 이어야 합니다`);
  need(def.touch === undefined || (def.touch.length === 3 && def.touch.every(Number.isFinite)), 'touch 는 [x, y, z] 여야 합니다');
  const known = ['id', 'name', 'colors', 'tell', 'hint', 'face', 'eyes', 'hat', 'outfit', 'touch', 'paint', 'jaw', 'nose', 'build', 'figure'];
  for (const k of Object.keys(def)) need(known.includes(k), `모르는 설정 "${k}" (오타인지 확인하세요)`);
  return Object.freeze({ hat: bowler, outfit: bowTie, jaw: 0.3, nose: { height: 0.15, width: 0.065 }, build: 1, ...def, eyes: { gap: 0.29, height: 0.05, size: 1, ...def.eyes } });
}
