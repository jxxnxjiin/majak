/**
 * 3D 클라이언트: 1인칭으로 앉아 서버의 봇 3명과 친다.
 * 룰 판정은 전부 서버가 한다. 여기서는 받은 시점(view)을 그리고, 허용된 행동(legal) 중 하나를 돌려보낸다.
 */
import { layoutTable, relOf } from './layout.js';
import { CAST, loadMe, portraitOf, SEATED } from './characters/index.js';
import { createDisplay } from './display.js';
import { connect, sessionId } from './connection.js';
import { createLobby } from './lobby.js';
import * as hud from './hud.js';
import { handHelp } from './generated/tools/3d/hints.js';
import { practice } from './generated/tools/3d/practice.js';

// 패 그림을 그리기 전에 글꼴을 받아 둔다. 늦으면 있는 글꼴로 그린다
const fonts = Promise.race([
  document.fonts.load('900 40px "Noto Serif KR"', '一二三四五六七八九萬東南西北白發中').catch(() => {}),
  new Promise((r) => setTimeout(r, 2500)),
]);

await fonts;
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');
const me = loadMe() ?? { animal: 'cat' };
const stage = await createDisplay(me, calmMotion);
const { canvas, look, home: HOME } = stage;
const faces = [stage.myFace, ...SEATED.map(portraitOf)];
const names = ['나', ...SEATED.map((id) => id === 'cat' ? '냥봇' : CAST[id].name)];
document.getElementById('loading').remove();

// ---------- 상태 ----------

const hints = document.getElementById('hints');
hints.checked = localStorage.getItem('majak3d.hints') === '1';
hints.addEventListener('change', () => {
  localStorage.setItem('majak3d.hints', hints.checked ? '1' : '0');
  render();
});

let lesson = null, dealing = false;
const coach = document.getElementById('coach');
const NO_ASK = { ask: null, riichiMode: false, selected: null };
let state = { ...NO_ASK, view: null, last: null, revealed: {} };
const update = (patch, opts) => { state = { ...state, ...patch }; render(opts); };
const tileActions = () => (state.ask?.legal ?? []).filter((a) => a.type === 'discard' && !!a.riichi === state.riichiMode);

function render(opts) {
  const { view, ask, riichiMode, selected, revealed, last } = state;
  if (!view) return;
  const target = lesson ? ask?.legal[0] : null;
  const riichiTiles = new Set(riichiMode ? tileActions().map((a) => a.tile) : []);
  const lift = (id) => {
    if (id !== null && id === selected) return 0.18;
    return riichiTiles.has(id) || target?.tile === id ? 0.09 : 0;
  };
  const callable = ask && view.phase.kind === 'response' ? view.phase.tile : null;
  const same = selected === null ? undefined : selected >> 2;
  const placements = layoutTable(view, { revealed, lift, callable, last, same, selected });
  stage.sync(placements, calmMotion.matches ? { snap: true } : opts, view);
  hud.preview(selected);
  const help = hints.checked || lesson ? handHelp(view, ask, target?.tile ?? selected, riichiMode || !!target?.riichi) : null;
  hud.showInfo(view, names, help?.tenpai);
  hud.showActions(ask, view, names, { act, riichiMode, toggleRiichi: () => update({ riichiMode: !riichiMode, selected: null }) });
  hud.showHelper(help);
}

function act(action) {
  if (!state.ask) return;
  update(NO_ASK);
  if (lesson) advanceLesson();
  else server.act(action);
  canvas.focus({ preventScroll: true });
}

const select = (id) => { if (id !== state.selected) update({ selected: id }); };
function discardSelected() {
  const a = tileActions().find((x) => x.tile === state.selected);
  if (a) act(a);
}

// ---------- 기존 서버가 보내는 공개 정보로 장면 갱신 ----------

const CALLS = { chi: '치! 吃', pon: '퐁! 碰', minkan: '깡! 槓', ankan: '깡! 槓', kakan: '깡! 槓' };
const cry = (seat, word) => seat === 0 ? word : `${names[seat]} ${word}`;
function announce(e) {
  if (!calmMotion.matches && (e.type === 'riichi' || e.type === 'call')) stage.react(relOf(e.seat, state.view?.seat ?? 0), e.type);
  if (e.type === 'dora' && !calmMotion.matches) document.getElementById('board').animate([{filter:'brightness(2)'}, {filter:'none'}], 520);
  if (e.type === 'discard') state.last = e.tile;
  if (e.type === 'riichi') hud.shout(cry(e.seat, '리치! 立直'));
  if (e.type === 'call') hud.shout(cry(e.seat, CALLS[e.meld.type]));
  if (e.type === 'end') {
    if (e.result.type !== 'win') return hud.shout('유국 流局');
    const wins = e.result.wins;
    hud.shout(wins.map((w) => cry(w.winner, w.from === null ? '쯔모! 自摸' : '론! 榮')).join(' '));
  }
}

let resultTimer, serverNames;
function onRoundEnd(info) {
  cancelInput();
  // 유국 사유에 들어 있는 서버의 기본 봇 이름만 좌석에 앉힌 캐릭터에 맞춘다.
  if (info.draw) info.draw = info.draw.replace(/[가-힣]+/g, (name) => names[serverNames.indexOf(name)] ?? name);
  const open = [...info.wins.map((w) => [w.winner, w.hand]), ...info.tenpaiHands.map((t) => [t.seat, t.hand])];
  update({ ...NO_ASK, revealed: Object.fromEntries(open) });
  if (!calmMotion.matches) {
    for (const w of info.wins) {
      const yakuman = w.yaku.some((y) => y.yakuman > 0) || w.limit?.includes('역만');
      stage.win(relOf(w.winner, state.view.seat), w.from === null, yakuman);
      hud.winFlash(w.from === null, yakuman);
    }
  }
  // 국이 끝나 공개된 손을 보여 준 뒤 결과를 띄운다.
  resultTimer = setTimeout(() => hud.showRoundEnd(info, names, state.view.seat, state.view.doraIndicators, faces, server.next), 1600);
}

function clearTable() {
  clearTimeout(resultTimer);
  cancelInput();
  hud.closeDialog();
  state = { ...NO_ASK, view: null, last: null, revealed: {} };
  dealing = false;
  stage.reset();
  stage.restoreLook();
  hud.preview(null);
  hud.positionCenter(0, 0, 0, true);
}

const lobby = createLobby({
  names, faces, picks: [me.animal, ...SEATED],
  learn() {
    clearTable();
    document.body.dataset.mode = 'practice';
    lesson = practice();
    advanceLesson();
    canvas.focus({ preventScroll: true });
  },
  resume: () => server.resume(),
  play(length, level) {
    const start = () => { dealing = true; server.start(length, level); };
    if (sessionId()) hud.confirmNew(start);
    else start();
  },
});
function advanceLesson() {
  const { value, done } = lesson.next();
  if (done) {
    update({ ...NO_ASK, view: value, revealed: { 0: value.hand } });
    coach.replaceChildren();
    hud.shout('쯔모! 自摸');
    if (!calmMotion.matches) { stage.win(0, true, false); hud.winFlash(true, false); }
    resultTimer = setTimeout(() => hud.showPracticeEnd(toLobby), 1200);
    return;
  }
  const { view, action, hints, turn, between } = value;
  const prompt = [
    '올라온 北을 버리세요. 1만, 4만, 5만, 8만 중 하나가 오면 텐파이입니다.',
    '리치를 누르고 發을 버리세요. 5만과 8만을 기다립니다.',
    '기다리던 8만을 뽑았습니다. 쯔모를 누르세요.',
  ];
  if (turn === 2) { hud.shout('리치! 立直'); stage.react(0, 'riichi'); }
  coach.replaceChildren();
  // 연습도 타패하는 순서대로 보여 준다. 나가면 clearTable에서 예약을 취소한다.
  function show(i) {
    if (!calmMotion.matches && i < between.length) {
      update({ ...NO_ASK, view: between[i] });
      resultTimer = setTimeout(() => show(i + 1), 460);
      return;
    }
    coach.replaceChildren(hud.el('b', '', `첫판 연습  ${turn + 1} / 3`), prompt[turn]);
    update({ ...NO_ASK, view, ask: { legal: [action], hints } }, { deal: turn === 0 });
  }
  show(0);
}

function toLobby() {
  lesson = null;
  coach.replaceChildren();
  document.body.dataset.mode = 'lobby';
  clearTable();
  lobby.show(!!sessionId());
}
document.getElementById('leave').addEventListener('click', toLobby);
lobby.setOnline(false);
lobby.show(!!sessionId());
let restoring = sessionStorage.getItem('majak3d.restore') === sessionId() && !!sessionId();
sessionStorage.removeItem('majak3d.restore');

const server = connect({
  onStatus(ok, text = '연결이 끊겼습니다. 다시 연결하는 중…') {
    const net = document.getElementById('net');
    net.hidden = ok;
    net.textContent = text;
    lobby.setOnline(ok);
    if (ok && restoring) { restoring = false; server.resume(); return; }
    if (document.body.dataset.mode !== 'play') return;
    if (!ok) {
      cancelInput();
      update(NO_ASK);
    } else if (sessionId()) server.resume();
  },
  onMessage(msg) {
    if (lesson) return;
    if (msg.type === 'error') {
      dealing = false;
      if (msg.message === 'no-session') { toLobby(); hud.shout('하던 판이 남아 있지 않습니다'); }
      else hud.shout(msg.message);
      return;
    }
    if (msg.type === 'session') {
      serverNames = msg.names;
      const fresh = dealing;
      clearTable();
      dealing = fresh;
      document.body.dataset.mode = 'play';
      canvas.focus({ preventScroll: true });
      return;
    }
    if (document.body.dataset.mode !== 'play') return;
    switch (msg.type) {
      case 'event':
        if (msg.event.type === 'start') { clearTable(); dealing = true; }
        else announce(msg.event);
        break;
      case 'view':
        update({ ...NO_ASK, view: msg.view }, { snap: !state.view && !dealing, deal: dealing });
        dealing = false;
        break;
      case 'ask': update({ ...NO_ASK, ask: msg }); break;
      case 'roundEnd': onRoundEnd(msg.info); break;
      case 'matchEnd': hud.showMatchEnd(msg.ranking.map((r) => ({ ...r, name: names[r.seat] })), toLobby); break;
    }
  },
});

// ---------- 입력 ----------

function tileAt(e) {
  const id = stage.tileAt(e);
  return tileActions().some((a) => a.tile === id) ? id : null;
}
function turnHead(yaw, pitch) {
  look.yaw = Math.max(-1.7, Math.min(1.7, yaw));
  look.pitch = Math.max(-1.1, Math.min(0.5, pitch));
  stage.redraw?.();
}

let press = null;
function cancelInput() { press = null; }
addEventListener('blur', cancelInput);

canvas.addEventListener('pointerdown', (e) => {
  if (press || e.button !== 0) return;
  const tile = tileAt(e), bot = tile === null ? stage.botAt(e) : undefined;
  const mine = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: look.yaw, pitch: look.pitch, mode: 'press', ask: state.ask, tile, bot };
  press = mine;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (press) {
    if (e.pointerId !== press.id) return;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (Math.hypot(dx, dy) > 6) press.mode = 'drag';
    if (press.mode === 'drag') turnHead(press.yaw + dx * 0.003, press.pitch + dy * 0.003);
    return;
  }
  const id = tileAt(e);
  if (e.pointerType !== 'touch') select(id);
  canvas.style.cursor = id !== null || stage.botAt(e) ? 'pointer' : 'grab';
});
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerId !== press?.id) return;
  const { mode, tile, bot, ask } = press;
  cancelInput();
  if (mode !== 'press') { stage.saveLook(); return; }
  if (tile !== null) {
    // 누르는 사이에 차례가 바뀌었거나 다른 패에서 뗐으면 무효
    if (state.ask !== ask || tileAt(e) !== tile) return;
    // 터치는 미리 올려 볼 수 없으니 첫 탭은 고르기, 두 번째 탭이 버리기
    const confirmed = e.pointerType !== 'touch' || state.selected === tile;
    select(tile);
    if (confirmed) discardSelected();
  } else if (bot) stage.observe(bot);
});
for (const type of ['pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, (e) => { if (e.pointerId === press?.id) cancelInput(); });
}
canvas.addEventListener('contextmenu', (e) => e.preventDefault()); // 터치로 꾹 누를 때 메뉴가 뜨지 않게

/** 버림패를 내려다보거나 정면으로 돌아온다. 3D 에서만 쓴다 */
function togglePeek() {
  if (!stage.peek || document.body.dataset.mode === 'lobby') return;
  const to = look.pitch < -0.8 ? HOME : stage.peek;
  turnHead(to.yaw, to.pitch);
  stage.saveLook();
}
document.getElementById('peek').onclick = () => { togglePeek(); canvas.focus({ preventScroll: true }); };
addEventListener('keydown', (e) => {
  if (e.target.closest?.('button, dialog, summary, select, input, a, #helper')) return; // 버튼에 포커스가 있으면 버튼이 처리
  if (e.code === 'Space') { turnHead(HOME.yaw, HOME.pitch); stage.saveLook(); e.preventDefault(); }
  if (e.code === 'KeyV' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) togglePeek();
  if (e.code === 'Enter') discardSelected();
  if (e.code === 'Escape') { const pass = state.ask?.legal.find((a) => a.type === 'pass'); if (pass) act(pass); }
  if (e.code !== 'ArrowLeft' && e.code !== 'ArrowRight') return;
  if (!state.ask) return;
  const legal = new Set(tileActions().map((a) => a.tile));
  const ids = layoutTable(state.view).filter((p) => p.zone === 'hand' && !p.rel).map((p) => p.id).filter((id) => legal.has(id));
  if (!ids.length) return;
  const i = ids.indexOf(state.selected), step = e.code === 'ArrowRight' ? 1 : -1;
  select(ids[i < 0 ? (step > 0 ? 0 : ids.length - 1) : (i + step + ids.length) % ids.length]);
});
