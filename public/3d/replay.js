/** 다시 보기 조작판. 장면을 넘기기만 하고, 그리는 일은 main.js 가 한다 */
import { button, el } from './hud.js';

const STEP_MS = 800;

/**
 * load(대국 id, 국): 서버에 달라고 한다. 답은 open() 으로 넘겨받는다
 * show(장면, step): step 이 참이면 바로 다음 장면 (움직임과 외침을 보여 준다)
 * finish(국 정보, next): 국이 끝났다. next 는 다음 국으로 (마지막 국이면 null)
 */
export function createReplay({ load, show, finish }) {
  const bar = document.getElementById('replayBar');
  let replay = null, at = 0, timer = null;

  const title = el('b'), slider = el('input');
  slider.type = 'range';
  slider.min = 0;
  slider.setAttribute('aria-label', '장면');
  const round = (d) => { pause(); load(replay.matchId, replay.round + d); };
  const prevRound = button('tag', () => round(-1), '이전 국'), nextRound = button('tag', () => round(1), '다음 국');
  const playButton = button('tag', () => (timer ? pause() : play()), '');
  bar.append(title, slider, el('div', 'keys', prevRound, button('tag', () => { pause(); go(at - 1); }, '‹ 뒤로'), playButton,
    button('tag', () => { pause(); go(at + 1); }, '앞으로 ›'), nextRound));
  slider.addEventListener('input', () => { pause(); go(Number(slider.value)); });

  function pause() {
    clearTimeout(timer);
    timer = null;
    playButton.textContent = '재생';
  }
  function play() {
    if (at === replay.frames.length - 1) go(0);
    playButton.textContent = '멈춤';
    const tick = () => { timer = setTimeout(() => { tick(); go(at + 1); }, STEP_MS); };
    tick();
  }
  function go(to) {
    const end = replay.frames.length - 1, next = Math.max(0, Math.min(end, to));
    if (next === at && to !== 0) return;
    const step = next === at + 1;
    at = next;
    slider.value = at;
    title.textContent = `${replay.info.title}  ${at}/${end}`;
    show(replay.frames[at], step);
    if (at !== end) return;
    pause();
    if (step) finish(replay.info, replay.round + 1 < replay.rounds ? () => round(1) : null);
  }

  return {
    open(r) {
      replay = r;
      at = 0;
      slider.max = r.frames.length - 1;
      prevRound.disabled = r.round === 0;
      nextRound.disabled = r.round + 1 === r.rounds;
      go(0);
      play();
    },
    close: pause,
  };
}
