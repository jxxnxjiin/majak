import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startMatch } from '../src/core/match.ts';
import { viewFor } from '../src/core/round.ts';
import { playMatch } from '../src/game/playMatch.ts';
import { playRound, replayRound, type LoggedAction } from '../src/game/playRound.ts';
import { KifuError, newKifu, parseKifu, replayKifu, truncateKifu, type Kifu } from '../src/game/kifu.ts';
import { SimpleBot } from '../src/players/simpleBot.ts';
import { RandomBot } from '../src/players/testBots.ts';
import { kifuAt, loadKifu } from './helpers.ts';

const bots = (seed: string) => [new SimpleBot('a'), new RandomBot(`${seed}:1`, 'b'), new SimpleBot('c'), new RandomBot(`${seed}:3`, 'd')];
const PLAYERS = ['a', 'b', 'c', 'd'].map((name) => ({ name, kind: 'bot' as const }));

async function recordedMatch(seed: string): Promise<{ kifu: Kifu; scores: readonly number[]; roundCount: number }> {
  const rec = await playMatch({ seed, length: 'east' }, bots(seed));
  const kifu = newKifu(startMatch({ seed, length: 'east' }).config, PLAYERS);
  kifu.rounds = rec.rounds.map((r) => r.log);
  return { kifu, scores: rec.final.scores, roundCount: rec.rounds.length };
}

test('패보: 대국 전체를 재생하면 같은 최종 점수, JSON 왕복해도 같음', async () => {
  for (const seed of ['kifu-1', 'kifu-2', 'kifu-3']) {
    const { kifu, scores } = await recordedMatch(seed);
    const r = replayKifu(parseKifu(JSON.stringify(kifu)));
    assert.equal(r.match.ended, true, seed);
    assert.deepEqual(r.match.scores, scores, seed);
    assert.equal(r.round?.phase.kind, 'ended');
  }
});

test('패보: 중간까지 자르면 그 국을 그 행동까지 재생한 상태', async () => {
  const { kifu, roundCount } = await recordedMatch('kifu-cut');
  const ri = Math.min(2, roundCount - 1);
  const step = Math.floor(kifu.rounds[ri].length / 2);
  const r = kifuAt(kifu, ri, step);
  assert.equal(r.match.history.length, ri, '앞 국들은 반영됨');
  assert.notEqual(r.round!.phase.kind, 'ended');
  assert.equal(r.match, r.matchBefore, '진행 중 국은 대국에 아직 반영 안 됨');

  // 같은 지점을 replayRound 로 직접 재생한 것과 같다
  const before = kifuAt(kifu, ri, 0).matchBefore;
  assert.deepEqual(before, r.matchBefore);
  assert.deepEqual(r.round!.hands, replayRound(r.round!.config, kifu.rounds[ri].slice(0, step)).hands);

  assert.deepEqual(truncateKifu(kifu, ri, 0).rounds.at(-1), []);
  assert.throws(() => truncateKifu(kifu, roundCount, 0), KifuError);
  assert.throws(() => truncateKifu(kifu, 0, kifu.rounds[0].length + 1), KifuError);
});

test('패보: 잘못된 패보는 KifuError', async () => {
  const { kifu } = await recordedMatch('kifu-bad');
  assert.throws(() => parseKifu({ ...kifu, version: 99 }), /버전/);
  assert.throws(() => parseKifu({ ...kifu, players: [] }), KifuError);
  // 행동을 하나 빼먹으면 재생이 어긋남
  const broken = { ...kifu, rounds: [kifu.rounds[0].slice(1), ...kifu.rounds.slice(1)] };
  assert.throws(() => parseKifu(broken), KifuError);
  // 끝나지 않은 국 뒤에 다음 국
  const gap = { ...kifu, rounds: [kifu.rounds[0].slice(0, 5), ...kifu.rounds.slice(1)] };
  assert.throws(() => replayKifu(gap), /끝나지 않았는데/);
});

test('패보: 테스트 헬퍼 loadKifu 는 패보 파일과 세션 저장 파일을 둘 다 읽는다', async () => {
  const { kifu } = await recordedMatch('kifu-file');
  const dir = await mkdtemp(join(tmpdir(), 'kifu-'));
  try {
    await writeFile(join(dir, 'a.json'), JSON.stringify(kifu));
    await writeFile(join(dir, 'b.json'), JSON.stringify({ version: 1, id: 'x', kifu }));
    assert.deepEqual(loadKifu(join(dir, 'a.json')), kifu);
    assert.deepEqual(loadKifu(join(dir, 'b.json')), kifu);
  } finally {
    await rm(dir, { recursive: true });
  }
});

test('playRound: resume 으로 앞부분을 적용하고 이어서 두면 처음부터 둔 것과 같다', async () => {
  // RandomBot 은 난수 상태를 들고 있어서 중간부터 두면 달라짐 → 상태 없는 SimpleBot 으로
  const simple = () => [0, 1, 2, 3].map((i) => new SimpleBot(`s${i}`));
  const cfg = { seed: 'resume-test' };
  const full = await playRound(cfg, simple());
  const half = Math.floor(full.log.length / 2);

  const fresh: LoggedAction[] = [];
  const resumed = await playRound(cfg, simple(), {
    resume: full.log.slice(0, half),
    onAction: (e) => fresh.push(e),
  });
  assert.deepEqual(resumed.log, full.log);
  assert.deepEqual(fresh, full.log.slice(half), 'onAction 은 새로 둔 행동만');
  assert.deepEqual(viewFor(resumed.final, 0), viewFor(full.final, 0));
});
