/**
 * 첫판 연습: 서버가 만들어 준 장면(src/server/tutorial.ts)을, 시킨 행동을 해야 넘긴다.
 * 대국 중의 서버 노릇을 한다. handle() 로 행동을 받고, 화면은 넘겨받은 함수들이 그린다.
 */
import { button, el } from './hud.js';

const AUTO_MS = 950;       // 상대가 두는 장면이 넘어가는 간격
const HOLD_MS = 1500;      // 훔쳐보기 (src/game/peek.ts 의 HOLD_MS)
const LOOK_MS = 1600;      // 알아낸 패나 잡은 순간을 보여 주는 시간
const NUDGE = {
  discard: '그 패 말고, 살짝 올라와 있는 패를 버려 보세요.',
  riichi: '먼저 리치 버튼을 누르고, 올라온 패를 고르세요.',
  peek: '맞은편 요요를 1.5초 동안 꾹 누르고 있어야 합니다. 숫자 키 2를 눌러도 됩니다.',
  other: '이번에는 넘기지 말고, 설명에 나온 버튼을 눌러 보세요.',
};

/** show(장면, 첫 장면인가), peek(상태), caught(자리), end(국 정보, 버튼 글), finish() */
export function createTutorial({ show, peek, caught, end, finish }) {
  const box = document.getElementById('coach');
  let lessons = [], lesson = 0, at = 0, timer = null, done = false;
  const frame = () => lessons[lesson].frames[at];
  const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };

  function coach(nudge) {
    const { say, want } = frame();
    if (say === null) { box.replaceChildren(); return; }
    const next = want.type === 'next' ? [button('primary', forward, '다음')] : [];
    box.replaceChildren(el('small', '', `연습 ${lesson + 1}/${lessons.length} · ${lessons[lesson].title}`), el('p', '', say),
      ...(nudge ? [el('p', 'nudge', nudge)] : []), ...next);
    next[0]?.focus({ preventScroll: true });
  }

  function go(to) {
    clearTimeout(timer);
    at = to;
    done = false;
    const f = frame();
    document.body.dataset.want = f.want?.type ?? '';
    show(f, at === 0);
    if (f.want?.type === 'peek') peek({ target: null, peeksLeft: 3, caughtBy: null, seen: [] });
    coach();
    if (at === lessons[lesson].frames.length - 1) end(lessons[lesson].info, lesson + 1 < lessons.length ? '다음 연습' : '연습 마치기');
    else if (!f.want) later(forward, AUTO_MS);
  }
  const forward = () => go(at + 1);

  function nudge() {
    const { want } = frame();
    show(frame(), false); // 고른 것을 되돌린다
    coach(want.riichi ? NUDGE.riichi : NUDGE[want.type] ?? NUDGE.other);
  }

  return {
    open(list) { lessons = list; lesson = 0; go(0); },
    close() { clearTimeout(timer); box.replaceChildren(); delete document.body.dataset.want; },
    handle(msg) {
      const { want } = frame();
      if (msg.type === 'next') {
        if (lesson + 1 === lessons.length) finish();
        else { lesson++; go(0); }
      } else if (done || !want) {
        // 이미 해냈고 다음 장면을 기다리는 중
      } else if (msg.type === 'action') {
        const a = msg.action;
        if (a.type === want.type && a.tile === want.tile && !!a.riichi === !!want.riichi) forward();
        else nudge();
      } else if (msg.type === 'accuse' && want.type === 'accuse') {
        if (msg.seat !== want.seat) { coach('지금 손을 움직이는 것은 오른쪽 냥봇입니다.'); return; }
        done = true;
        caught(msg.seat);
        later(forward, LOOK_MS);
      } else if (msg.type === 'peek' && want.type === 'peek') {
        if (msg.seat !== want.seat) { coach(NUDGE.peek); return; }
        const state = { target: msg.seat, peeksLeft: 3, caughtBy: null, seen: [] };
        peek(state);
        later(() => {
          done = true;
          peek({ ...state, target: null, peeksLeft: 2, seen: [{ seat: want.seat, tile: want.tile }] });
          later(forward, LOOK_MS);
        }, HOLD_MS);
      } else if (msg.type === 'peekStop' && want.type === 'peek') {
        clearTimeout(timer);
        peek({ target: null, peeksLeft: 3, caughtBy: null, seen: [] });
        coach(NUDGE.peek);
      }
    },
  };
}
