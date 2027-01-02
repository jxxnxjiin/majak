import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseKinds, countsFromKinds, kindName, NUM_KINDS, TERMINALS_AND_HONORS } from '../src/core/tiles.ts';
import { shanten, regularShanten, chiitoitsuShanten, kokushiShanten, ukeire, discardOptions } from '../src/core/shanten.ts';
import { createRng } from '../src/core/rng.ts';

const c = (s: string) => countsFromKinds(parseKinds(s));
const sh = (s: string, melds = 0) => shanten(c(s), melds);

test('화료형 = -1', () => {
  assert.equal(sh('123m456p789s11122z'), -1);
  assert.equal(sh('11223344556677z'), -1); // 치또이 (자일색)
  assert.equal(sh('19m19p19s12345677z'), -1); // 국사
  assert.equal(sh('111222333m11z', 1), -1, '부로 1개 + 11장');
});

test('텐파이 = 0', () => {
  assert.equal(sh('123m456p789s1122z'), 0); // 샤보
  assert.equal(sh('123m456p789s23m11z'), 0); // 양면
  assert.equal(sh('1122m3344p5566s7z'), 0); // 치또이 단기
  assert.equal(sh('19m19p19s1234567z'), 0); // 국사 13면
  assert.equal(sh('1112345678999m'), 0); // 구련보등
  assert.equal(sh('5z', 4), 0, '4부로 단기');
});

test('n샹텐', () => {
  assert.equal(sh('123m456p789s1z2z3z4z'), 2); // 몸통 3 + 고립 4장
  assert.equal(sh('147m258p369s1234z'), 6); // 치또이 기준 6샹텐이 최소
  assert.equal(regularShanten(c('147m258p369s1234z')), 8);
});

test('치또이/국사 단독 계산', () => {
  assert.equal(chiitoitsuShanten(c('1122m3344p5566s7z')), 0);
  assert.equal(chiitoitsuShanten(c('1111m2233p4455s6z')), 2); // 같은 패 4장은 두 쌍이 아님
  assert.equal(kokushiShanten(c('19m19p19s1234567z')), 0);
  assert.equal(kokushiShanten(c('19m19p19s1234566z')), 0); // 7z 대기
  assert.equal(kokushiShanten(c('5m19m19p19s123455z')), 1);
});

test('유효패', () => {
  const names = (s: string) => ukeire(c(s)).map((u) => kindName(u.kind));
  assert.deepEqual(names('123m456p789s23m11z'), ['1m', '4m']);
  assert.deepEqual(names('123m456p789s1122z'), ['東', '南']);
  assert.deepEqual(names('1112345678999m'), ['1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m']);
  const u = ukeire(c('123m456p789s23m11z'));
  assert.equal(u[0].remaining, 3); // 1m 은 손에 1장 있음
  assert.equal(u[1].remaining, 4);
  const visible = new Array(NUM_KINDS).fill(0);
  visible[0] = 3;
  assert.equal(ukeire(c('123m456p789s23m11z'), 0, visible)[0].remaining, 0);
});

test('타패 후보: 고립 자패를 버리는 게 최선', () => {
  const opts = discardOptions(c('123m456p789s23m11z7z'));
  assert.equal(kindName(opts[0].kind), '中');
  assert.equal(opts[0].shanten, 0);
  assert.equal(opts[0].ukeireCount, 7); // 1m×3 + 4m×4
});

// ---- 독립 검증: 브루트포스 화료 판정으로 샹텐 0/1 을 정의대로 확인 ----

function isAgari(counts: number[]): boolean {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total !== 14) return false;
  if (counts.every((n) => n === 0 || n === 2)) return true; // 치또이 (같은 패 4장 불가)
  if (TERMINALS_AND_HONORS.every((k) => counts[k] >= 1) && TERMINALS_AND_HONORS.reduce((a, k) => a + counts[k], 0) === 14) return true;
  for (let h = 0; h < NUM_KINDS; h++) {
    if (counts[h] < 2) continue;
    const r = [...counts];
    r[h] -= 2;
    if (decomposeGreedy(r)) return true;
  }
  return false;
}

function decomposeGreedy(r: number[]): boolean {
  for (let i = 0; i < NUM_KINDS; i++) {
    if (r[i] >= 3) r[i] -= 3;
    if (r[i] > 0) {
      if (i >= 27 || i % 9 > 6 || r[i + 1] < r[i] || r[i + 2] < r[i]) return false;
      r[i + 1] -= r[i];
      r[i + 2] -= r[i];
      r[i] = 0;
    }
  }
  return true;
}

/** 13장: 실제로 받을 수 있는 패(5번째 패 제외)로 화료 가능? */
function isTenpaiBrute(h: number[]): boolean {
  for (let k = 0; k < NUM_KINDS; k++) {
    if (h[k] >= 4) continue;
    h[k]++;
    const ok = isAgari(h);
    h[k]--;
    if (ok) return true;
  }
  return false;
}

/** 13장: 1번 교환(쯔모+타패)으로 텐파이 가능? */
function oneAwayBrute(h: number[]): boolean {
  for (let d = 0; d < NUM_KINDS; d++) {
    if (h[d] >= 4) continue;
    h[d]++;
    for (let x = 0; x < NUM_KINDS; x++) {
      if (h[x] === 0 || x === d) continue;
      h[x]--;
      const ok = isTenpaiBrute(h);
      h[x]++;
      if (ok) { h[d]--; return true; }
    }
    h[d]--;
  }
  return false;
}

function randomNearHand(rng: ReturnType<typeof createRng>): number[] {
  // 완성형에서 몇 장 바꿔서 텐파이 근처 손을 만든다
  for (;;) {
    const cnt = new Array(NUM_KINDS).fill(0);
    const put = (k: number) => cnt[k]++;
    const style = rng.int(10);
    if (style === 0) {
      for (let i = 0; i < 7; i++) { const k = rng.int(34); put(k); put(k); }
    } else {
      for (let i = 0; i < 4; i++) {
        if (rng.int(2)) { const k = rng.int(34); put(k); put(k); put(k); }
        else { const s = rng.int(3), n = rng.int(7); const k = s * 9 + n; put(k); put(k + 1); put(k + 2); }
      }
      const k = rng.int(34); put(k); put(k);
    }
    // 1장 빼서 13장, 그리고 0~2장 랜덤 교체
    const drop = () => { let k; do { k = rng.int(34); } while (cnt[k] === 0); cnt[k]--; };
    drop();
    for (let i = rng.int(3); i > 0; i--) { drop(); put(rng.int(34)); }
    if (cnt.every((n) => n <= 4)) return cnt;
  }
}

test('5번째 패 대기는 텐파이가 아님', () => {
  assert.equal(sh('7777m333p777s222z'), 1); // 7m 단기처럼 보이지만 7m 은 더 없음
  assert.equal(sh('7777m333p777s222z1z'), 0, '14장: 7m 하나 버리면 1z 단기 텐파이');
});

test('브루트포스 교차검증 (랜덤 손패 1500개)', () => {
  const rng = createRng('shanten-check');
  const mismatches: string[] = [];
  for (let i = 0; i < 1500; i++) {
    const h = randomNearHand(rng);
    const s = shanten(h);
    const tenpai = isTenpaiBrute(h);
    const expect = tenpai ? 0 : oneAwayBrute(h) ? 1 : 2; // 2 = "2 이상"
    const got = Math.min(s, 2);
    if (got !== expect) mismatches.push(`${h.join('')} formula=${s} brute=${expect}`);
  }
  assert.deepEqual(mismatches.slice(0, 10), [], `${mismatches.length}개 불일치`);
});

test('타패 분석: 버린 그 패는 더 받을 수 없는 것으로 센다', () => {
  const visible = new Array(NUM_KINDS).fill(0);
  const o = discardOptions(c('1236788m56p6779s4z'), 0, visible).find((x) => x.kind === 0)!;
  assert.equal(o.ukeire.find((u) => u.kind === 0)!.remaining, 3);
});
