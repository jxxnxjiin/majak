/**
 * 룰 옵션. 기본값은 작혼/텐호 계열 일반 룰.
 * (적도라 유무 같은 점수 관련 옵션은 M4 점수 계산에서 사용)
 */
export interface RuleConfig {
  /** 적도라 3장 (5m/5p/5s 각 1장) */
  akaDora: boolean;
  /** 쿠이탄 (울어도 탕야오 인정) */
  kuitan: boolean;
  /** 더블론 허용. false 면 두파 (방총자 다음 순서가 우선) */
  doubleRon: boolean;
  /** 트리플론이면 유국 (산가호) */
  tripleRonAbort: boolean;
}

export const DEFAULT_RULES: RuleConfig = {
  akaDora: true,
  kuitan: true,
  doubleRon: true,
  tripleRonAbort: true,
};
