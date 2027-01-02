import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameAction, startRound, legalActions, viewFor, type Action, type RoundState } from '../src/core/round.ts';
import { wallFromScenario, type Scenario } from '../src/core/scenario.ts';
import { kindOf, parseTiles } from '../src/core/tiles.ts';
import { doraIndicators, tilesLeft } from '../src/core/wall.ts';
import { playRound, replayRound } from '../src/game/playRound.ts';
import { RandomBot } from '../src/players/testBots.ts';
import { SimpleBot } from '../src/players/simpleBot.ts';
import { waits, type Seat } from '../src/core/hand.ts';
import { act, checkInvariants, discardKind, kindOfStr, passAll, tileIn, tsumogiri, turnSeat, types } from './helpers.ts';

const start = (sc: Scenario): RoundState => startRound({ seed: 0, wall: wallFromScenario(sc) }).state;
const result = (s: RoundState) => {
  assert.equal(s.phase.kind, 'ended');
  return s.phase.kind === 'ended' ? s.phase.result : (null as never);
};

const N0 = '147m258p369s1357z';

test('퐁: 차례가 건너뛰고, 쯔모 없이 타패만, 강에 울림 표시', () => {
  let s = start({ hands: [N0, '369m147p258s2346z', '258m369p258s1124z', '258m369p147s2567z'], draws: '9m' });
  s = act(s, 0, { type: 'discard', tile: tileIn(s, 0, '1z') });
  assert.deepEqual(types(s, 2), ['pon', 'pass']);
  const pon = legalActions(s, 2).find((a) => a.type === 'pon')!;
  s = act(s, 2, pon);
  assert.deepEqual(s.phase.kind === 'turn' && [s.phase.seat, s.phase.afterCall], [2, true]);
  assert.ok(!types(s, 2).includes('tsumo'));
  assert.equal(s.hands[2].melds[0].type, 'pon');
  assert.equal(s.hands[2].melds[0].from, 0);
  assert.equal(s.discards[0][0].calledBy, 2);
  checkInvariants(s);
  s = discardKind(s, '4z');
  assert.equal(turnSeat(s), 3, '좌석 1 은 건너뜀');
  checkInvariants(s);
});

test('치: 다음 사람만, 쿠이카에(같은 패 + 스지) 금지', () => {
  // 좌석1 이 23m 으로 4m 을 치면 4m, 1m 을 바로 버릴 수 없음
  let s = start({ hands: [N0, '1234m258p369s123z', '258m369p258s1124z', '569m147p147s4567z'], draws: '9m' });
  s = act(s, 0, { type: 'discard', tile: tileIn(s, 0, '4m') });
  assert.deepEqual(types(s, 1), ['chi', 'pass']);
  s = act(s, 1, legalActions(s, 1).find((a) => a.type === 'chi')!);
  const discardKinds = new Set(legalActions(s, 1).map((a) => a.type === 'discard' && kindOf(a.tile)));
  assert.ok(!discardKinds.has(kindOfStr('4m')) && !discardKinds.has(kindOfStr('1m')));
  assert.ok(discardKinds.has(kindOfStr('9s')));
  assert.ok(s.hands[1].concealed.some((t) => kindOf(t) === kindOfStr('1m')), '1m 은 손에 있지만 못 버림');
});

test('우선순위: 퐁 > 치, 론 > 퐁', () => {
  const hands: Scenario['hands'] = [N0, '2589m34p147s2346z', '258m369p258s1124z', '369m1559p258s567z'];
  const s0 = start({ hands, draws: '9m' });
  const d = act(s0, 0, { type: 'discard', tile: tileIn(s0, 0, '5p') });
  assert.deepEqual(types(d, 1), ['chi', 'pass']);
  assert.deepEqual(types(d, 3), ['pon', 'pass']);
  // 좌석1이 먼저 치를 눌러도 퐁이 이김
  let s = act(d, 1, legalActions(d, 1)[0]);
  s = act(s, 3, legalActions(s, 3)[0]);
  assert.deepEqual(s.phase.kind === 'turn' && s.phase.seat, 3);
  assert.equal(s.hands[1].melds.length, 0);
  // 퐁이 패스하면 치
  s = act(d, 1, legalActions(d, 1)[0]);
  s = act(s, 3, { type: 'pass' });
  assert.deepEqual(s.phase.kind === 'turn' && s.phase.seat, 1);

  // 좌석1 이 5p 간짱 텐파이면 론이 퐁보다 우선
  const r0 = start({ hands: [N0, '123m456p789s46p11z', '258m369p258s2344z', '369m1559p258s567z'], draws: '9m' });
  let r = act(r0, 0, { type: 'discard', tile: tileIn(r0, 0, '5p') });
  r = act(r, 3, legalActions(r, 3).find((a) => a.type === 'pon')!);
  r = act(r, 1, { type: 'ron' });
  const res = result(r);
  assert.ok(res.type === 'win' && res.wins[0].winner === 1);
});

test('명깡: 영상패 쯔모, 깡도라는 타패 후 공개, 쯔모산 1장 감소', () => {
  let s = start({ hands: [N0, '369m147p258s2346z', '258m369p258s1114z', '258m369p147s2567z'], draws: '9m', dead: '7z' });
  s = act(s, 0, { type: 'discard', tile: tileIn(s, 0, '1z') });
  assert.deepEqual(types(s, 2), ['pon', 'minkan', 'pass']);
  const liveBefore = tilesLeft(s.wall);
  s = act(s, 2, { type: 'minkan' });
  assert.equal(tilesLeft(s.wall), liveBefore - 1);
  assert.equal(s.drawnTile !== null && kindOf(s.drawnTile), kindOfStr('7z'), '영상패 = 왕패 0번');
  assert.ok(s.afterKan);
  assert.equal(doraIndicators(s.wall).length, 1, '아직 안 뒤집음');
  assert.ok(s.phase.kind === 'turn' && !s.phase.afterCall, '영상패 쯔모 후엔 일반 차례');
  checkInvariants(s);
  s = discardKind(s, '7z');
  assert.equal(doraIndicators(s.wall).length, 2, '타패 후 깡도라');
  checkInvariants(s);
});

test('안깡: 도라 즉시 공개, 영상개화, 천화 아님', () => {
  let s = start({ hands: ['111z123m456p789s5z', '369m147p258s2346z', '258m369p258s2344z', '258m369p147s2567z'], draws: '1z', dead: '5z' });
  assert.ok(legalActions(s, 0).some((a) => a.type === 'ankan' && a.kind === kindOfStr('1z')));
  s = act(s, 0, { type: 'ankan', kind: kindOfStr('1z') });
  assert.equal(doraIndicators(s.wall).length, 2);
  assert.ok(types(s, 0).includes('tsumo'));
  s = act(s, 0, { type: 'tsumo' });
  const r = result(s);
  assert.ok(r.type === 'win');
  assert.ok(r.wins[0].flags.rinshan);
  assert.ok(!r.wins[0].flags.tenhou, '안깡하면 천화 불가');
  checkInvariants(s);
});

test('가깡 → 창깡, 동순 후리텐은 내 타패로 해제', () => {
  // 좌석1: 46s 간짱 텐파이 (역 없음 → 론 불가, 하지만 화료패를 보냈으니 동순 후리텐). 좌석2 가 퐁.
  // 가깡 때는 창깡이 역이 되어 론 가능.
  let s = start({
    hands: [N0, '123m456p789m46s11z', '258m369m147p255s2z', '258m134679p4567z'],
    draws: '5s9p9p9p5s',
  });
  s = act(s, 0, { type: 'discard', tile: tileIn(s, 0, '5s') });
  assert.deepEqual(types(s, 1), ['chi', 'pass'], '역이 없어 론 불가, 46s 로 치는 가능');
  s = act(s, 1, { type: 'pass' });
  s = act(s, 2, legalActions(s, 2).find((a) => a.type === 'pon')!);
  assert.ok(viewFor(s, 1).furiten, '론 패스 → 동순 후리텐');
  s = discardKind(s, '2z'); // 좌석2
  s = tsumogiri(s); // 좌석3
  s = tsumogiri(s); // 좌석0
  assert.ok(viewFor(s, 1).furiten, '아직 내 타패 전');
  s = tsumogiri(s); // 좌석1
  assert.ok(!viewFor(s, 1).furiten, '내 타패로 해제');
  assert.equal(turnSeat(s), 2);
  const kakan = legalActions(s, 2).find((a) => a.type === 'kakan');
  assert.ok(kakan);
  s = act(s, 2, kakan);
  assert.deepEqual(types(s, 1), ['ron', 'pass']);
  s = act(s, 1, { type: 'ron' });
  const r = result(s);
  assert.ok(r.type === 'win' && r.wins[0].flags.chankan && r.wins[0].from === 2);
  checkInvariants(s);
});

test('일발: 가깡을 창깡하면 붙고, 창깡 없이 깡이 성립하면 사라진다', () => {
  // 좌석1 이 5s 대기로 리치한 직후 좌석2 가 5s 를 가깡
  let s = start({
    hands: [N0, '123m456p789m46s11z', '258m369m147p255s2z', '258m134679p4567z'],
    draws: '5s9p9p9p5s',
  });
  s = act(s, 0, { type: 'discard', tile: tileIn(s, 0, '5s') });
  s = act(s, 1, { type: 'pass' });
  s = act(s, 2, legalActions(s, 2).find((a) => a.type === 'pon')!);
  s = discardKind(s, '2z');
  s = tsumogiri(s);
  s = tsumogiri(s);
  s = act(s, 1, legalActions(s, 1).find((a) => a.type === 'discard' && a.riichi && kindOf(a.tile) === kindOfStr('9p'))!);
  s = passAll(s);
  s = act(s, 2, legalActions(s, 2).find((a) => a.type === 'kakan')!);

  const r = result(act(s, 1, { type: 'ron' }));
  assert.ok(r.type === 'win');
  assert.deepEqual([r.wins[0].flags.chankan, r.wins[0].flags.ippatsu], [true, true]);

  const passed = act(s, 1, { type: 'pass' });
  assert.equal(passed.seats[1].riichi?.ippatsu, false);
});

test('리치: 텐파이 유지 타패만 선언 가능, 이후 쯔모기리만, 더블리치·일발 쯔모', () => {
  let s = start({ hands: ['123m456p789s1122z', '369m147p258s3456z', '258m369p258s3467z', '258m147p147s3567z'], draws: '9m9p9p9p1z' });
  const riichi = legalActions(s, 0).filter((a): a is Extract<Action, { type: 'discard' }> => a.type === 'discard' && a.riichi === true);
  assert.deepEqual(riichi.map((a) => kindOf(a.tile)), [kindOfStr('9m')]);
  s = act(s, 0, riichi[0]);
  s = passAll(s);
  assert.ok(s.seats[0].riichi?.established && s.seats[0].riichi.double);
  s = tsumogiri(s); s = tsumogiri(s); s = tsumogiri(s);
  assert.deepEqual(types(s, 0), ['tsumo', 'discard'], '리치 중: 화료 또는 쯔모기리만');
  s = act(s, 0, { type: 'tsumo' });
  const r = result(s);
  assert.ok(r.type === 'win');
  assert.deepEqual(
    [r.wins[0].flags.doubleRiichi, r.wins[0].flags.riichi, r.wins[0].flags.ippatsu, r.wins[0].flags.tsumo],
    [true, false, true, true],
  );
});

test('리치 선언패로 론 당하면 리치 불성립', () => {
  // 좌석1 이 9m 단기 대기 (백 커쯔로 역 있음), 친이 9m 으로 리치 선언
  let s = start({ hands: ['123m456p789s1122z', '123m456p789s555z9m', '258m369p258s3467z', '258m147p147s3567z'], draws: '9m' });
  s = act(s, 0, { type: 'discard', tile: s.drawnTile!, riichi: true });
  s = act(s, 1, { type: 'ron' });
  assert.equal(s.seats[0].riichi?.established, false);
  const r = result(s);
  assert.ok(r.type === 'win' && r.wins[0].winner === 1);
});

test('후리텐: 내 강에 대기패가 있으면 론 불가 (퐁은 가능), 쯔모는 가능', () => {
  let s = start({
    hands: [N0, '123m456p789s1122z', '258m369p258s3467z', '258m147p147s3456z'],
    draws: '9m2z1z',
  });
  s = tsumogiri(s); // 친 9m
  s = tsumogiri(s); // 좌석1: 2z 쯔모기리 → 대기(1z·2z) 중 2z 를 버림
  assert.ok(viewFor(s, 1).furiten);
  s = act(s, 2, { type: 'discard', tile: tileIn(s, 2, '1z') });
  assert.deepEqual(types(s, 1), ['pon', 'pass'], '론 없음');
});

test('구종구패: 첫 쯔모에 요구패 9종 이상이면 선언 가능', () => {
  let s = start({ hands: ['19m19p19s1234z556m', '369m147p258s2346z', '258m369p258s1124z', '258m369p147s2567z'], draws: '8m' });
  assert.ok(types(s, 0).includes('kyuushu'));
  const ended = act(s, 0, { type: 'kyuushu' });
  assert.deepEqual(result(ended), { type: 'ryuukyoku', reason: 'kyuushu' });
  s = tsumogiri(s);
  s = tsumogiri(s); s = tsumogiri(s); s = tsumogiri(s);
  assert.ok(!types(s, 0).includes('kyuushu'), '두 번째 차례엔 불가');
});

test('사풍연타: 첫 순 4명이 같은 바람을 버리면 유국', () => {
  let s = start({ hands: [N0, '258m369p147s1246z', '369m147p258s1567z', '147m258p369s1234z'], draws: '9m9p9s8m' });
  for (let i = 0; i < 3; i++) s = discardKind(s, '1z');
  s = act(s, 3, { type: 'discard', tile: tileIn(s, 3, '1z') });
  s = passAll(s);
  assert.deepEqual(result(s), { type: 'ryuukyoku', reason: 'suufon' });
});

test('퍼징: 랜덤 봇만 200국 (울기/깡/리치 난무), 불변 조건 + 리플레이', async () => {
  const reasons = new Map<string, number>();
  let melds = 0, kans = 0, riichis = 0;
  for (let i = 0; i < 200; i++) {
    const players = [0, 1, 2, 3].map((s) => (i % 5 === 0 && s === 0 ? new SimpleBot() : new RandomBot(`r${i}:${s}`)));
    const config = { seed: `calls-${i}`, dealer: (i % 4) as Seat };
    const rec = await playRound(config, players, { onState: checkInvariants });
    assert.deepEqual(replayRound(config, rec.log), rec.final);
    const key = rec.result.type === 'win' ? 'win' : rec.result.reason;
    reasons.set(key, (reasons.get(key) ?? 0) + 1);
    melds += rec.final.hands.reduce((a, h) => a + h.melds.length, 0);
    kans += rec.final.kanBy.length;
    riichis += rec.final.seats.filter((st) => st.riichi).length;
  }
  assert.ok(melds > 100 && kans > 10 && riichis > 10, `울기 ${melds}, 깡 ${kans}, 리치 ${riichis} — 퍼징이 충분히 다양해야 함`);
});

test('내가 네 장 다 쓴(안깡 포함) 패만 기다리면 텐파이가 아님: 리치 불가', () => {
  const ankan = { type: 'ankan' as const, tiles: [17, 18, 19, 16] };
  const hand = { concealed: parseTiles('46m123p789s11z', new Set()), melds: [ankan] };
  assert.deepEqual(waits(hand), []);
  let s = start({ hands: ['55546m123p789s11z', '147m147p147s2345z', '289m258p258s2345z', '369m369p36s23456z'], draws: '5m', dead: '9m' });
  s = act(s, 0, legalActions(s, 0).find((a) => a.type === 'ankan')!);
  assert.ok(!legalActions(s, 0).some((a) => a.type === 'discard' && a.riichi && kindOf(a.tile) === kindOfStr('9m')));
});

test('안깡은 국사가 아니면 론할 수 없으니 후리텐도 안 걸림', () => {
  let s = start({ hands: ['5555m19p19s12345z', '234p456p234s67m88s', '147m147p147s2345z', '369m369p36s23456z'], dead: '8m', draws: '7z' });
  s = act(s, 0, legalActions(s, 0).find((a) => a.type === 'ankan')!);
  assert.ok(!viewFor(s, 1).furiten);
  s = act(s, 0, { type: 'discard', tile: tileIn(s, 0, '8m') });
  assert.ok(types(s, 1).includes('ron'));
});

test('두 명 이상이 깡 네 번이면 다음 타패는 론만 가능하고, 아니면 사깡유국', () => {
  let s = start({
    hands: ['111222333m99p1s9s', '4444m147p147s234z', '258p258s2345677z', '369p369s1235566z'],
    draws: '1m', dead: '2m3m1z7z',
  });
  for (let i = 0; i < 3; i++) s = act(s, 0, legalActions(s, 0).find((a) => a.type === 'ankan')!);
  s = passAll(act(s, 0, legalActions(s, 0).find((a) => a.type === 'discard' && kindOf(a.tile) === kindOfStr('1s'))!));
  s = act(s, 1, legalActions(s, 1).find((a) => a.type === 'ankan')!);
  s = act(s, 1, { type: 'discard', tile: tileIn(s, 1, '7z') });
  const r = result(s);
  assert.ok(r.type === 'ryuukyoku' && r.reason === 'suukaikan');
});

test('행동 비교는 종류까지 본다', () => {
  assert.ok(!sameAction({ type: 'discard', tile: 76 }, { type: 'discard:76' } as unknown as Action));
});
