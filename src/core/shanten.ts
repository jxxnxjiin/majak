/**
 * 샹텐 계산.
 *
 * 입력은 34칸 개수 배열(손에 있는 패만, 부로 제외) + 부로 수.
 * 손패 장수는 13 - 3*부로 (대기 상태) 또는 14 - 3*부로 (쯔모 직후).
 *
 * 반환값: -1 = 화료형, 0 = 텐파이, 1 = 이샹텐, ...
 *
 * 일반형은 수트별(만/통/삭/자)로 "몸통 m, 탑쯔 t, 머리 p" 조합 후보를 구해
 * (메모이즈) 4개 그룹을 합친다. shanten = 8 - 2m - t - p, 단 m + t ≤ 4.
 */
import { NUM_KINDS, TERMINALS_AND_HONORS, type Kind } from './tiles.ts';

type Opt = readonly [m: number, t: number, p: number];

/** 열쇠: 개수를 5진수로 이어 붙인 수. 자패는 음수 */
const suitMemo = new Map<number, Opt[]>();

function suitOptions(counts: readonly number[], start: number, honor: boolean): Opt[] {
  const end = honor ? start + 7 : start + 9;
  let key = 1;
  for (let i = start; i < end; i++) key = key * 5 + counts[i];
  if (honor) key = -key;
  const hit = suitMemo.get(key);
  if (hit) return hit;

  const c = counts.slice(start, end);
  const n = c.length;
  const found: Opt[] = [];
  const dfs = (i: number, m: number, t: number, p: number): void => {
    while (i < n && c[i] === 0) i++;
    if (i >= n) {
      found.push([m, t, p]);
      return;
    }
    // 커쯔
    if (c[i] >= 3) {
      c[i] -= 3; dfs(i, m + 1, t, p); c[i] += 3;
    }
    // 슌쯔
    if (!honor && i + 2 < n && c[i + 1] > 0 && c[i + 2] > 0) {
      c[i]--; c[i + 1]--; c[i + 2]--;
      dfs(i, m + 1, t, p);
      c[i]++; c[i + 1]++; c[i + 2]++;
    }
    if (c[i] >= 2) {
      c[i] -= 2;
      if (p === 0) dfs(i, m, t, 1); // 머리
      dfs(i, m, t + 1, p); // 또이쯔 탑쯔
      c[i] += 2;
    }
    // 양면/변짱
    if (!honor && i + 1 < n && c[i + 1] > 0) {
      c[i]--; c[i + 1]--; dfs(i, m, t + 1, p); c[i]++; c[i + 1]++;
    }
    // 간짱
    if (!honor && i + 2 < n && c[i + 2] > 0) {
      c[i]--; c[i + 2]--; dfs(i, m, t + 1, p); c[i]++; c[i + 2]++;
    }
    // 고립패로 버림
    c[i]--; dfs(i, m, t, p); c[i]++;
  };
  dfs(0, 0, 0, 0);

  // 파레토 최적만 남김 (m, t, p 모두 더 크거나 같은 옵션이 있으면 제거)
  const uniq = [...new Map(found.map((o) => [o.join(','), o])).values()];
  const pareto = uniq.filter(
    (a) => !uniq.some((b) => b !== a && b[0] >= a[0] && b[1] >= a[1] && b[2] >= a[2] && (b[0] > a[0] || b[1] > a[1] || b[2] > a[2])),
  );
  suitMemo.set(key, pareto);
  return pareto;
}

export function regularShanten(counts: readonly number[], meldCount = 0): number {
  const groups = [
    suitOptions(counts, 0, false),
    suitOptions(counts, 9, false),
    suitOptions(counts, 18, false),
    suitOptions(counts, 27, true),
  ];
  let best = 8;
  for (const a of groups[0])
    for (const b of groups[1])
      for (const c of groups[2])
        for (const d of groups[3]) {
          const p = a[2] + b[2] + c[2] + d[2];
          if (p > 1) continue;
          const m = meldCount + a[0] + b[0] + c[0] + d[0];
          const t = Math.min(a[1] + b[1] + c[1] + d[1], 4 - m);
          const s = 8 - 2 * m - t - p;
          if (s < best) best = s;
        }
  return best;
}

export function chiitoitsuShanten(counts: readonly number[]): number {
  let pairs = 0, kinds = 0;
  for (const n of counts) {
    if (n >= 1) kinds++;
    if (n >= 2) pairs++;
  }
  return 6 - pairs + Math.max(0, 7 - kinds);
}

export function kokushiShanten(counts: readonly number[]): number {
  let have = 0, pair = 0;
  for (const k of TERMINALS_AND_HONORS) {
    if (counts[k] >= 1) have++;
    if (counts[k] >= 2) pair = 1;
  }
  return 13 - have - pair;
}

/** 일반형/치또이/국사 중 최소. 치또이와 국사는 부로가 없을 때만. */
export function shanten(counts: readonly number[], meldCount = 0): number {
  const raw = rawShanten(counts, meldCount);
  if (raw !== 0) return raw;
  // 공식은 "5번째 패" 대기를 구분 못 한다 (예: 7777m 을 777m + 7m 단기로 봄).
  // 텐파이 판정은 게임 규칙(리치/노텐벌칙)에 직접 쓰이므로 여기서 실제 대기가 있는지 확인한다.
  // 4장을 다 쥔 패가 없으면 모든 대기패를 실제로 받을 수 있으니 검사 불필요 (대부분의 경우).
  if (!counts.some((n) => n === 4)) return 0;
  const c = [...counts];
  const total = c.reduce((a, b) => a + b, 0);
  if ((total + 3 * meldCount) % 3 === 1) return hasRealWait(c, meldCount) ? 0 : 1;
  // 14장 형태: 어떤 타패로든 진짜 텐파이가 되면 0
  for (let k = 0; k < NUM_KINDS; k++) {
    if (c[k] === 0) continue;
    c[k]--;
    const ok = rawShanten(c, meldCount) === 0 && hasRealWait(c, meldCount);
    c[k]++;
    if (ok) return 0;
  }
  return 1;
}

function rawShanten(counts: readonly number[], meldCount: number): number {
  const r = regularShanten(counts, meldCount);
  if (meldCount > 0) return r;
  return Math.min(r, chiitoitsuShanten(counts), kokushiShanten(counts));
}

/** 13장 형태: 손에 4장 다 있지 않은 패 중 받아서 화료되는 패가 있나 */
function hasRealWait(c: number[], meldCount: number): boolean {
  for (let k = 0; k < NUM_KINDS; k++) {
    if (c[k] >= 4) continue;
    c[k]++;
    const ok = rawShanten(c, meldCount) === -1;
    c[k]--;
    if (ok) return true;
  }
  return false;
}

export interface Ukeire {
  /** 유효패 종류 */
  kind: Kind;
  /** 남은 장수 (4 - 내 손 - 보이는 패) */
  remaining: number;
}

/**
 * 유효패 (받으면 샹텐이 줄어드는 패). 13장(-3*부로) 손패용.
 * visible: 내 손 밖에서 이미 보이는 패 수 (강, 부로, 도라표시패 등). 생략하면 0.
 */
export function ukeire(counts: readonly number[], meldCount = 0, visible?: readonly number[]): Ukeire[] {
  const c = [...counts];
  const base = shanten(c, meldCount);
  const out: Ukeire[] = [];
  for (let k = 0; k < NUM_KINDS; k++) {
    if (c[k] >= 4) continue;
    c[k]++;
    if (shanten(c, meldCount) < base) {
      const remaining = Math.max(0, 4 - counts[k] - (visible?.[k] ?? 0));
      out.push({ kind: k, remaining });
    }
    c[k]--;
  }
  return out;
}

export interface DiscardOption {
  kind: Kind;
  /** 버린 뒤 샹텐 */
  shanten: number;
  ukeire: Ukeire[];
  /** 유효패 총 장수 */
  ukeireCount: number;
}

/**
 * 14장(-3*부로) 손패에서 각 타패 후보 분석. 샹텐 오름차순 → 유효패 많은 순.
 * SimpleBot 과 Claude 봇에 넘길 힌트로 쓴다.
 */
export function discardOptions(counts: readonly number[], meldCount = 0, visible?: readonly number[]): DiscardOption[] {
  const c = [...counts];
  const out: DiscardOption[] = [];
  for (let k = 0; k < NUM_KINDS; k++) {
    if (c[k] === 0) continue;
    c[k]--;
    const s = shanten(c, meldCount);
    // 버린 패는 손에서 나가도 다시 받을 수 없다
    const u = ukeire(c, meldCount, visible?.map((n, i) => (i === k ? n + 1 : n)));
    out.push({ kind: k, shanten: s, ukeire: u, ukeireCount: u.reduce((acc, x) => acc + x.remaining, 0) });
    c[k]++;
  }
  return out.sort((a, b) => a.shanten - b.shanten || b.ukeireCount - a.ukeireCount);
}
