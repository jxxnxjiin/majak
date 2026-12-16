/**
 * 룰 옵션. 기본값은 작혼(雀魂) 단계 룰에 가까운 일반 룰.
 */
export interface RuleConfig {
  // ---- 국 진행 ----
  /** 적도라 3장 (5m/5p/5s 각 1장) */
  akaDora: boolean;
  /** 쿠이탄 (울어도 탕야오 인정) */
  kuitan: boolean;
  /** 더블론 허용. false 면 두파 (방총자 다음 순서가 우선) */
  doubleRon: boolean;
  /** 트리플론이면 유국 (산가호) */
  tripleRonAbort: boolean;

  // ---- 점수 ----
  /** 국사13면 / 사암각단기 / 순정구련 / 대사희 = 더블역만 */
  doubleYakuman: boolean;
  /** 13판 이상 = 헤아림 역만 */
  kazoeYakuman: boolean;
  /** 4판30부 / 3판60부 를 만관으로 절상 */
  kiriage: boolean;
  /** 유국만관 */
  nagashiMangan: boolean;
  /** 책임지불 (대삼원 / 대사희의 마지막 몸통을 울게 해 준 사람) */
  pao: boolean;

  // ---- 대국 (반장전) ----
  startScore: number;
  /** 오라스 종료 기준점. 아무도 못 넘으면 서입 */
  targetScore: number;
  /** 0점 미만이면 즉시 종료 (토비) */
  tobi: boolean;
  /** 오라스에 친이 1등이면 연짱이어도 종료 (화료/텐파이 그만두기 자동) */
  agariYame: boolean;
  /** 서입 (연장전) */
  westExtension: boolean;
}

export const DEFAULT_RULES: RuleConfig = {
  akaDora: true,
  kuitan: true,
  doubleRon: true,
  tripleRonAbort: true,

  doubleYakuman: true,
  kazoeYakuman: true,
  kiriage: false,
  nagashiMangan: true,
  pao: true,

  startScore: 25000,
  targetScore: 30000,
  tobi: true,
  agariYame: true,
  westExtension: true,
};

/** 점수 항목: 100점 단위 정수, 이 범위 안 */
const SCORE_KEYS = ['startScore', 'targetScore'] as const;
const SCORE_MIN = 1000;
const SCORE_MAX = 200000;

/**
 * 밖에서 들어온 룰 덮어쓰기(JSON)를 검사해서 기본 룰과 합친다.
 * 모르는 키, 타입이 다른 값, 이상한 점수는 에러 문자열로 돌려준다.
 */
export function mergeRules(input: unknown, base: RuleConfig = DEFAULT_RULES): RuleConfig | string {
  if (input === undefined || input === null) return base;
  if (typeof input !== 'object' || Array.isArray(input)) return '룰은 객체여야 함';
  const out: RuleConfig = { ...base };
  for (const [k, v] of Object.entries(input)) {
    if (!(k in base)) return `모르는 룰: ${k}`;
    const key = k as keyof RuleConfig;
    if ((SCORE_KEYS as readonly string[]).includes(key)) {
      if (typeof v !== 'number' || !Number.isInteger(v) || v % 100 !== 0 || v < SCORE_MIN || v > SCORE_MAX) {
        return `${k} 는 ${SCORE_MIN}~${SCORE_MAX} 사이 100점 단위 정수: ${JSON.stringify(v)}`;
      }
    } else if (typeof v !== 'boolean') {
      return `${k} 는 true/false: ${JSON.stringify(v)}`;
    }
    (out as unknown as Record<string, unknown>)[key] = v;
  }
  if (out.targetScore < out.startScore) return `기준점(${out.targetScore})이 시작 점수(${out.startScore})보다 낮음`;
  return out;
}
