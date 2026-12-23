/**
 * 첫판 연습: 패산과 순서를 미리 정해 둔 짧은 세 판.
 * 다시 보기처럼 장면을 한꺼번에 만들어 보내고, 화면은 시킨 행동을 해야 다음 장면으로 넘어간다.
 * 그래서 세션도 저장도 없다. 상대는 화료 → 리치 → 쯔모기리만 한다.
 */
import { startMatch } from '../core/match.ts';
import { actingSeats, applyAction, legalActions, startRound, viewFor, type Action, type RoundState } from '../core/round.ts';
import { wallFromScenario, type Scenario } from '../core/scenario.ts';
import { DEFAULT_RULES } from '../core/rules.ts';
import { kindOf, parseTiles } from '../core/tiles.ts';
import type { Seat } from '../core/hand.ts';
import { currentTenpai, hintsFor, namesFor, roundEndInfo, settle } from './session.ts';
import type { Lesson, LessonFrame, LessonWant } from './protocol.ts';

const ME: Seat = 0;

/** [할 일, 설명]. 할 일: 'next' 읽기만 / 'discard 4z' / 'riichi 6z' / 'pon' / 'chi' / 'ron' / 'tsumo' / 'accuse 자리' / 'peek 자리 패' */
type Step = readonly [todo: string, say: string];

interface Script {
  title: string;
  wall: Scenario;
  steps: readonly Step[];
  /** 이 자리의 버릇을 마지막 차례에 보여 준다 */
  tell?: Seat;
}

const SCRIPTS: readonly Script[] = [
  {
    title: '패를 모아 나기',
    wall: {
      hands: ['2367m6789p345s46z', '1358m2469p17s127z', '1469m158p2258s36z', '2579m37p13689s57z'],
      draws: '9p132z4m132z8m',
      dead: '2233p4s',
    },
    steps: [
      ['next', '마작은 패 14장을 먼저 완성하는 놀이입니다. 3장 묶음 4개와 똑같은 패 2장이면 완성입니다.'],
      ['next', '묶음은 같은 종류로 이어진 숫자(3·4·5)나 똑같은 패 3장입니다. 종류는 만(萬), 통(동그라미), 삭(대나무)이고, 東이나 發 같은 글자 패는 똑같은 것끼리만 모입니다.'],
      ['discard 4z', '내 차례마다 한 장을 뽑고 한 장을 버립니다. 9통이 두 장이 됐네요. 짝이 없는 北은 쓸모가 없습니다. 올라온 北을 눌러 버리세요.'],
      ['riichi 6z', '4만이 와서 2·3·4만이 이어졌습니다. 이제 한 장만 더 오면 완성입니다. 이 상태가 텐파이입니다. 리치 버튼을 누르고 發을 버려 선언하세요. 1000점을 걸고 더 크게 이깁니다.'],
      ['tsumo', '기다리던 8만을 직접 뽑았습니다! 6·7·8만이 이어져 완성입니다. 쯔모 버튼을 누르세요.'],
    ],
  },
  {
    title: '남이 버린 패로 나기',
    wall: {
      hands: ['22456m34p67s5534z', '1379m158p249s136z', '258m1469p135s127z', '147m268p2679s367z'],
      draws: '1s9p5z9m1s2p8s',
      dead: '3377p1m',
    },
    steps: [
      ['next', '이번에는 남이 버린 패를 가져와 봅니다. 완성하려면 "역"이라는 조건도 하나는 있어야 합니다. 앞 판에서는 리치가 역이었습니다.'],
      ['discard 1s', '1삭은 이어질 짝이 없습니다. 버리세요.'],
      ['pon', '멍봇이 白을 버렸습니다. 내게 두 장 있으니 가져오면 세 장입니다. 白, 發, 中은 세 장만 모아도 역이 됩니다. 퐁을 누르세요.'],
      ['discard 4z', '가져온 만큼 한 장 버립니다. 짝이 없는 北을 버리세요.'],
      ['chi', '왼쪽 삐봇이 2통을 버렸습니다. 내 3·4통과 이어집니다. 치는 왼쪽 사람이 버린 패로만 할 수 있습니다. 치를 누르세요.'],
      ['discard 3z', '이제 西만 버리면 텐파이입니다. 이렇게 남의 패를 가져오면 빠르지만, 리치는 할 수 없습니다.'],
      ['ron', '냥봇이 기다리던 8삭을 버렸습니다! 남이 버린 패로 나는 것이 론이고, 점수는 버린 사람이 다 냅니다. 론을 누르세요.'],
    ],
  },
  {
    title: '속임수와 수비',
    wall: {
      hands: ['258m1479p369s136z', '136m2568p12s2577z', '456678m2349p56s4z', '1479m36p158s2356z'],
      draws: '4z9m1p7z5s1z9p7z4s7s',
      dead: '3388s1z',
    },
    steps: [
      ['next', '여기는 뒷골목이라 다들 속임수를 씁니다. 이번 판은 패가 나쁘니, 속임수를 막고 점수를 지키는 연습을 합니다.'],
      ['discard 4z', '짝이 없는 北부터 버리세요.'],
      ['accuse 1', '냥봇이 소매에 손을 넣고 있습니다! 패를 몰래 바꾸려는 겁니다. 명패의 잡기를 누르세요. 잡으면 1000점을 받지만, 모자만 만진 것이면 내가 1000점을 냅니다.'],
      ['peek 2 6s', '나도 속일 수 있습니다. 맞은편 멍봇을 1.5초 동안 꾹 누르고 있으세요. 패 한 장이 보입니다. 실제 판에서는 눈이 빨간 상대가 있으면 들키니 조심하세요.'],
      ['discard 3z', '멍봇은 6삭을 들고 있습니다. 그 근처의 삭 패가 필요할지도 모릅니다. 기억해 두고 西를 버리세요.'],
      ['next', '멍봇이 리치했습니다! 자꾸 자기 패를 내려다보죠? 텐파이일 때 나오는 버릇입니다. 리치하지 않은 상대도 이런 몸짓을 보이면 조심하세요.'],
      ['discard 1p', '내 패는 완성까지 멀었으니 피합니다. 상대가 이미 버린 패로는 론을 당하지 않습니다. 멍봇 앞에 1통이 있으니, 방금 뽑은 4삭 대신 1통을 버리세요.'],
    ],
    tell: 2,
  },
];

const kind = (text: string) => kindOf(parseTiles(text)[0]);

function wantedAction([todo]: Step, legal: readonly Action[]): Action {
  const [type, tile] = todo.split(' ');
  const found = legal.find((a) => (a.type === 'discard'
    ? type === (a.riichi ? 'riichi' : 'discard') && kindOf(a.tile) === kind(tile)
    : a.type === type));
  if (!found) throw new Error(`연습에서 할 수 없는 행동: ${todo}`);
  return found;
}

/** 읽기, 잡기, 훔쳐보기처럼 판을 바꾸지 않는 일. 판을 바꾸는 행동이면 null */
function wantedAside([todo]: Step, s: RoundState): LessonWant | null {
  const [type, seat, tile] = todo.split(' ');
  if (type === 'next') return { type };
  if (type === 'accuse') return { type, seat: Number(seat) as Seat };
  if (type === 'peek') return { type, seat: Number(seat) as Seat, tile: s.hands[Number(seat)].concealed.find((t) => kindOf(t) === kind(tile))! };
  return null;
}

function botAction(s: RoundState, legal: readonly Action[]): Action {
  return legal.find((a) => a.type === 'ron' || a.type === 'tsumo') ?? legal.find((a) => a.type === 'pass')
    ?? legal.find((a) => a.type === 'discard' && a.riichi) ?? legal.find((a) => a.type === 'discard' && a.tile === s.drawnTile)!;
}

function buildLesson({ title, wall, steps, tell }: Script): Lesson {
  const match = startMatch({ seed: 'tutorial', length: 'east', rules: DEFAULT_RULES });
  const frames: LessonFrame[] = [];
  const left = [...steps];
  let { state } = startRound({ seed: 'tutorial', wall: wallFromScenario(wall), scores: [...match.scores] as [number, number, number, number], rules: DEFAULT_RULES });
  const push = (say: string | null, want: LessonWant | null, legal: Action[] = []) => {
    const view = viewFor(state, ME);
    const tells = tell !== undefined && view.riichi[tell] ? [tell] : [];
    frames.push({ view, tenpai: currentTenpai(view), tells, say, want, legal, hints: hintsFor(view, legal) });
  };

  while (state.phase.kind !== 'ended') {
    const [who] = actingSeats(state), legal = legalActions(state, who);
    const mine = who === ME && legal.some((a) => a.type !== 'pass');
    const before = frames.length;
    // 상대 차례에 끼어드는 일은 잡기뿐이다
    while (left.length && (mine || (state.phase.kind === 'turn' && left[0][0] === `accuse ${who}`))) {
      const aside = wantedAside(left[0], state);
      if (!aside) break;
      push(left.shift()![1], aside);
    }
    let action: Action;
    if (mine) {
      const step = left.shift();
      if (!step) throw new Error(`연습 '${title}': 설명이 없는 차례`);
      action = wantedAction(step, legal);
      push(step[1], action, legal);
    } else {
      action = botAction(state, legal);
      // 남이 울지 고민하는 순간은 보여 주지 않는다
      if (state.phase.kind === 'turn' && frames.length === before) push(null, null);
    }
    state = applyAction(state, who, action).state;
  }
  if (left.length) throw new Error(`연습 '${title}': 쓰지 않은 설명 ${left.length}개`);
  push(null, null);

  const peek = { caughtBy: null, accused: steps.flatMap(([todo]) => (todo.startsWith('accuse') ? [{ seat: Number(todo.split(' ')[1]) as Seat, right: true }] : [])) };
  const names = namesFor(ME);
  return { title, names, frames, info: roundEndInfo(match, settle(match, state, peek, ME), state, names, peek, ME) };
}

/** 언제나 같은 내용이라 한 번만 만든다 */
let built: Lesson[] | null = null;
export const lessons = (): Lesson[] => (built ??= SCRIPTS.map(buildLesson));
