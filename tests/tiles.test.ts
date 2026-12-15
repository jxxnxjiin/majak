import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTiles, parseKinds, tilesToString, kindOf, isRed, doraFromIndicator, kindName, countsFromKinds, countsToString,
} from '../src/core/tiles.ts';

test('파싱/출력 왕복', () => {
  const s = '123m406p789s1234z';
  assert.equal(tilesToString(parseTiles(s)), s); // 적5는 5 자리에 0 으로 출력
});

test('적도라는 copy 0, 일반 5는 적도라가 아님', () => {
  const [red, normal] = parseTiles('05m');
  assert.ok(isRed(red));
  assert.ok(!isRed(normal));
  assert.equal(kindOf(red), kindOf(normal));
  // 일반 5 가 먼저 와도 적도라 자리를 뺏지 않음
  const ts = parseTiles('5550m');
  assert.equal(ts.filter(isRed).length, 1);
  assert.equal(new Set(ts).size, 4);
});

test('5장 이상이면 에러', () => {
  assert.throws(() => parseTiles('11111m'));
  assert.throws(() => parseTiles('8z'));
  assert.throws(() => parseTiles('123'));
});

test('도라 표시패 → 도라 (순환)', () => {
  const d = (s: string) => kindName(doraFromIndicator(parseKinds(s)[0]));
  assert.equal(d('1m'), '2m');
  assert.equal(d('9m'), '1m');
  assert.equal(d('9s'), '1s');
  assert.equal(d('4z'), '東'); // 북 → 동
  assert.equal(d('1z'), '南');
  assert.equal(d('7z'), '白'); // 중 → 백
  assert.equal(d('5z'), '發');
});

test('counts 변환', () => {
  const c = countsFromKinds(parseKinds('112m9s7z'));
  assert.equal(c[0], 2);
  assert.equal(c[26], 1);
  assert.equal(c[33], 1);
  assert.equal(countsToString(c), '112m9s7z');
});
