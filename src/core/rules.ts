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
