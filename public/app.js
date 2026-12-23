// 마작 디버그 클라이언트 (빌드 없이 그냥 브라우저 JS).
// 서버가 보내준 내 시점(view)과 할 수 있는 행동(legal)만으로 화면을 그린다.

import { faceUrl } from './tiles.js';

const $ = (sel) => document.querySelector(sel);
const WIND = ['東', '南', '西', '北'];
const HONOR = ['東', '南', '西', '北', '白', '發', '中'];
const SUIT_CHAR = { m: '만', p: '통', s: '삭' };
const MELD_NAME = { chi: '치', pon: '퐁', minkan: '명깡', ankan: '안깡', kakan: '가깡' };
const DELAY_KEY = 'mahjong.botDelay';
/** 서버 protocol.ts 의 PROTOCOL_VERSION 과 같아야 한다 */
const PROTOCOL_VERSION = 3;
const SHOUT_MS = 1500;
const BOT_NAMES = ['냥봇', '멍봇', '삐봇'];
const LEVEL_NAMES = { easy: '쉬움', normal: '보통', hard: '어려움' };
const LEVELS_KEY = 'mahjong.botLevels';
/** 새 대국 화면의 룰 체크박스 (순서 = 화면 순서) */
const RULE_LABELS = {
  akaDora: '적도라 3장',
  kuitan: '쿠이탄',
  doubleRon: '더블론 (끄면 두파)',
  tripleRonAbort: '트리플론 유국',
  doubleYakuman: '더블역만',
  kazoeYakuman: '헤아림 역만',
  kiriage: '절상만관',
  nagashiMangan: '유국만관',
  pao: '책임지불',
  tobi: '토비 종료',
  agariYame: '아가리야메',
  westExtension: '서입',
};
const HIDE_KEY = 'mahjong.hideDiscards';
const NAME_KEY = 'mahjong.name';
const TOKEN_KEY = 'mahjong.token';
const PLAYER_KEY = 'mahjong.player'; // 전적의 주인. 비밀 값이라 화면에 보여주지 않는다
const HINTS_KEY = 'mahjong.showHints'; // 연습용. 기본은 꺼짐 (실전에선 안 보임)
/** ?join=<세션 id> 로 들어오면 그 방에 참가 */
const joinParam = new URLSearchParams(location.search).get('join');

const state = {
  ws: null,
  sessionId: localStorage.getItem('mahjong.session'),
  /** 내 자리 토큰 (다시 접속할 때 hello 에 실음) */
  token: localStorage.getItem(TOKEN_KEY),
  /** 들어가려는 방 (참가 화면을 띄운 뒤 session 을 받으면 지움) */
  joinId: joinParam && joinParam !== localStorage.getItem('mahjong.session') ? joinParam : null,
  seat: 0,
  hostSeat: 0,
  humanSeats: [0],
  /** 터치 화면에서 고른 패 (한 번 더 탭하면 버림) */
  selected: null,
  /** 국 결과 창이 떠 있나 (다른 사람이 다음을 누를 때까지 열어 둠) */
  roundEndOpen: false,
  names: ['나', '냥봇', '멍봇', '삐봇'],
  /** 좌석별 봇 강도 (사람 자리 null) */
  levels: [null, null, null, null],
  view: null,
  ask: null, // { legal, hints }
  riichiMode: false,
  /** 가장 최근에 버려진 패 { seat, idx, at } — 다음 타패까지 강조 */
  lastDiscard: null,
  /** 봇 생각 시간 (ms). 서버 값과 맞춘다 */
  botDelayMs: 1000,
  /** 지금 차례가 시작된 시각 { seat, at } — 생각 막대용 */
  turnStart: null,
  /** 리플레이 중이면 { names, rounds, kifu, round, step, seat } */
  replay: null,
  /** 재연결 뒤 리플레이를 다시 열면 돌아갈 위치 */
  replayResume: null,
  /** 서버가 welcome 으로 알려준 기본 룰 */
  defaultRules: null,
  /** 방금 타패 이벤트가 온 좌석 (바로 뒤 view 에서 강조 위치를 정함) */
  pendingDiscard: null,
  /** 좌석별 외침 { text, at } — 치/퐁/깡/리치/론/쯔모 */
  shouts: {},
};

// ---------- 패 ----------

const kindOf = (t) => t >> 2;
const isRed = (t) => t === 16 || t === 52 || t === 88;
const suitOf = (k) => (k < 9 ? 'm' : k < 18 ? 'p' : k < 27 ? 's' : 'z');

function kindLabel(k) {
  return k >= 27 ? HONOR[k - 27] : `${(k % 9) + 1}${SUIT_CHAR[suitOf(k)]}`;
}

/** 터치 화면이면 패를 한 번 탭해서 고르고, 한 번 더 탭해서 버린다 */
const TOUCH = matchMedia('(hover: none)').matches;

// ---------- 화면 모양 ----------
// 폰은 항상 가로로 그린다. 세로로 들고 있으면 body 를 90도 돌려서 (아이폰은 방향 잠금을 못 하니까).
// 클래스: phone (폰) · rot (폰을 세로로 듦) · narrow (좁은 브라우저 창) · drawer (옆 패널이 서랍)
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) <= 540;
function fitScreen() {
  const r = document.documentElement;
  const w = innerWidth;
  const h = innerHeight;
  const rot = PHONE && h > w;
  r.classList.toggle('phone', PHONE);
  r.classList.toggle('rot', rot);
  r.classList.toggle('narrow', !PHONE && w <= 760);
  r.classList.toggle('drawer', PHONE || w <= 760);
  r.classList.toggle('can-full', PHONE && !!r.requestFullscreen && !document.fullscreenElement);
  if (PHONE) {
    r.style.setProperty('--W', `${rot ? h : w}px`);
    r.style.setProperty('--H', `${rot ? w : h}px`);
  }
}
fitScreen();
addEventListener('resize', fitScreen);
document.addEventListener('fullscreenchange', fitScreen);
// 안드로이드 크롬: 전체 화면에서만 가로 잠금이 된다
$('#fullBtn').addEventListener('click', async () => {
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch {
    // 잠금이 안 되는 브라우저: 돌려 그리기로 충분
  }
});
const narrow = () => document.documentElement.classList.contains('drawer');

/** 패 하나. opts: { small, back, side, cls, title } */
function tileEl(t, opts = {}) {
  const e = document.createElement('div');
  e.className = 'tile';
  if (opts.small) e.classList.add('small');
  if (opts.side) e.classList.add('side');
  if (opts.cls) e.classList.add(...opts.cls.split(' ').filter(Boolean));
  if (opts.back || t === null || t === undefined) {
    e.classList.add('back');
    return e;
  }
  const k = kindOf(t);
  e.classList.add(`suit-${suitOf(k)}`);
  if (isRed(t)) e.classList.add('red');
  e.style.setProperty('--face', faceUrl(t));
  e.title = (opts.title ? `${opts.title} ` : '') + kindLabel(k) + (isRed(t) ? ' (적도라)' : '');
  return e;
}

const kindChip = (k) => tileEl(k * 4 + 1, { small: true });

function meldEl(m, owner) {
  const box = document.createElement('div');
  box.className = 'meld';
  box.title = MELD_NAME[m.type];
  if (m.type === 'ankan') {
    m.tiles.forEach((t, i) => box.append(tileEl(t, { back: i === 0 || i === 3 })));
    return box;
  }
  // 울어온 패는 옆으로 눕힘 (상가 = 왼쪽, 대면 = 가운데, 하가 = 오른쪽)
  const others = m.tiles.filter((t) => t !== m.called);
  const rel = (m.from - owner + 4) % 4; // 1 하가, 2 대면, 3 상가
  const pos = rel === 3 ? 0 : rel === 2 ? 1 : others.length;
  const order = [...others];
  order.splice(pos, 0, m.called);
  for (const t of order) box.append(tileEl(t, { side: t === m.called }));
  return box;
}

const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text !== undefined ? { textContent: text } : {});
const seatColor = (seat) => `var(--seat${seat})`;
/** 내 자리 기준 상대 위치 (0 나, 1 하가(오른쪽), 2 대면, 3 상가(왼쪽)) */
const relOf = (seat) => (seat - state.seat + 4) % 4;

// ---------- 그리기 ----------

function render() {
  const v = state.view;
  if (!v) return;
  const ph = v.phase;
  for (let rel = 0; rel < 4; rel++) {
    const seat = (state.seat + rel) % 4;
    const cell = $(`#pond${rel}`);
    cell.replaceChildren(pondEl(v, seat));
    cell.classList.toggle('active', ph.kind === 'turn' && ph.seat === seat);
    renderPlate($(`#plate${rel}`), v, seat);
  }
  renderCenter(v);
  renderMe(v);
}

/** 귀퉁이 이름표: 바람, 이름, 점수, 리치/외침, (남이면) 손패 수와 울기 */
function renderPlate(box, v, seat) {
  box.replaceChildren();
  const ph = v.phase;
  const active = ph.kind === 'turn' && ph.seat === seat;
  box.classList.toggle('active', active);
  box.classList.toggle('mine', seat === state.seat);
  box.classList.toggle('riichi', !!v.riichi[seat]);
  box.style.setProperty('--c', seatColor(seat));

  const top = el('div', 'plate-top');
  const windIdx = (seat - v.dealer + 4) % 4;
  top.append(el('span', seat === v.dealer ? 'wind dealer' : 'wind', HONOR[windIdx]), el('span', 'name', state.names[seat]));
  const score = el('div', 'score mono', v.scores[seat].toLocaleString());
  const badges = el('div', 'badges');
  const lv = state.replay ? null : state.levels[seat];
  if (lv) badges.append(el('span', `badge level ${lv}`, LEVEL_NAMES[lv]));
  if (seat === state.seat && v.furiten) badges.append(el('span', 'badge furiten', '후리텐'));
  if (seat !== state.seat) badges.append(el('span', 'badge count mono', `손 ${v.handSizes[seat]}`));
  box.append(top, score, badges);
  if (v.riichi[seat]) box.append(el('div', 'stick'));

  if (seat !== state.seat && v.melds[seat].length) {
    const melds = el('div', 'plate-melds');
    for (const m of v.melds[seat]) melds.append(meldEl(m, seat));
    box.append(melds);
  }
  const shout = state.shouts[seat];
  if (shout && Date.now() - shout.at < SHOUT_MS) box.append(el('div', 'shout', shout.text));
  if (active && seat !== state.seat) {
    const bar = thinkBar(seat);
    if (bar) box.append(bar);
  }
}

function pondEl(v, seat) {
  const pond = el('div', 'pond');
  v.discards[seat].forEach((d, i) => {
    const cls = [d.calledBy !== undefined ? 'called' : '', d.tsumogiri ? 'tsumogiri' : ''];
    const ld = state.lastDiscard;
    if (ld && ld.seat === seat && ld.idx === i) {
      cls.push('last');
      if (Date.now() - ld.at < 300) cls.push('fresh');
    }
    const notes = [`#${i + 1}`, d.tsumogiri ? '쯔모기리' : '', d.riichi ? '리치 선언' : '', d.calledBy !== undefined ? `${state.names[d.calledBy]}가 울어감` : ''];
    pond.append(tileEl(d.tile, { side: !!d.riichi, cls: cls.join(' '), title: notes.filter(Boolean).join(' · ') }));
  });
  return pond;
}

/** 봇 생각 시간 막대. 다시 그려도 이어지게 시작 시각 기준으로 음수 delay 를 준다 */
function thinkBar(seat) {
  if (state.replay) return null;
  if (state.botDelayMs <= 0 || state.turnStart?.seat !== seat) return null;
  const bar = el('div', 'think');
  bar.style.animationDuration = `${state.botDelayMs}ms`;
  bar.style.animationDelay = `${-(Date.now() - state.turnStart.at)}ms`;
  return bar;
}

/** 내 손패와 행동 버튼 */
function renderMe(v) {
  const seat = state.seat;
  const legal = state.ask?.legal ?? [];
  $('#actions').replaceWith(actionsEl(v, legal));

  const line = $('#hand');
  line.replaceChildren();
  const hand = el('div', 'my-hand');
  const discards = legal.filter((a) => a.type === 'discard');
  const riichiTiles = new Set(discards.filter((a) => a.riichi).map((a) => a.tile));
  const normalTiles = new Set(discards.filter((a) => !a.riichi).map((a) => a.tile));
  const ok = state.riichiMode ? riichiTiles : normalTiles;
  if (!ok.has(state.selected)) state.selected = null;

  const tiles = [...v.hand.concealed].sort((a, b) => a - b);
  const drawn = v.drawnTile;
  const ordered = drawn !== null ? [...tiles.filter((t) => t !== drawn), drawn] : tiles;
  for (const t of ordered) {
    const canClick = ok.has(t);
    const cls = [t === drawn ? 'drawn' : '', canClick ? 'clickable' : discards.length ? 'dim' : ''];
    if (state.riichiMode && riichiTiles.has(t)) cls.push('riichi-ok');
    if (t === state.selected) cls.push('selected');
    const tile = tileEl(t, { cls: cls.join(' '), title: t === drawn ? '쯔모' : '' });
    if (canClick) {
      tile.addEventListener('click', () => {
        // 터치: 첫 탭은 고르기(힌트), 같은 패를 한 번 더 탭하면 버리기
        if (TOUCH && state.selected !== t) {
          state.selected = t;
          showHint(kindOf(t));
          render();
          return;
        }
        act({ type: 'discard', tile: t, ...(state.riichiMode ? { riichi: true } : {}) });
      });
      if (!TOUCH) tile.addEventListener('mouseenter', () => showHint(kindOf(t)));
    }
    hand.append(tile);
  }
  const melds = el('div', 'melds');
  for (const m of v.hand.melds) melds.append(meldEl(m, seat));
  line.append(hand, melds);
  $('#me').classList.toggle('my-turn', discards.length > 0);
}

function actionsEl(v, legal) {
  const bar = el('div');
  bar.id = 'actions';
  if (!legal.length) return bar;
  const btn = (label, cls, action) => {
    const b = el('button', cls);
    if (typeof label === 'string') b.textContent = label;
    else b.append(...label);
    b.addEventListener('click', () => act(action));
    bar.append(b);
    return b;
  };
  const ph = v.phase;
  if (ph.kind === 'response') {
    const what = ph.reason === 'discard' ? '타패' : ph.reason === 'kakan' ? '가깡' : '안깡';
    const p = el('span', 'prompt');
    p.append(`${state.names[ph.from]}의 ${what}`, tileEl(ph.tile, { small: true }));
    bar.append(p);
  }
  for (const a of legal) {
    switch (a.type) {
      case 'tsumo': btn('쯔모', 'win', a); break;
      case 'ron': btn('론', 'win', a); break;
      case 'chi': case 'pon':
        btn([`${a.type === 'chi' ? '치' : '퐁'}`, ...a.tiles.map((t) => tileEl(t, { small: true }))], 'call', a);
        break;
      case 'minkan': btn('깡', 'call', a); break;
      case 'ankan': btn(['안깡', kindChip(a.kind)], 'call', a); break;
      case 'kakan': btn(['가깡', tileEl(a.tile, { small: true })], 'call', a); break;
      case 'kyuushu': btn('구종구패', 'call', a); break;
      case 'pass': btn('넘기기', 'pass', a); break;
    }
  }
  if (legal.some((a) => a.type === 'discard' && a.riichi)) {
    const b = el('button', 'riichi' + (state.riichiMode ? ' on' : ''), state.riichiMode ? '리치 취소' : '리치');
    b.addEventListener('click', () => {
      state.riichiMode = !state.riichiMode;
      state.selected = null;
      render();
    });
    bar.append(b);
  }
  return bar;
}

/** 판 가운데: 국, 본장/공탁, 도라, 남은 패. 지금 차례인 쪽 변이 빛난다 */
function renderCenter(v) {
  const c = $('#center');
  c.replaceChildren();
  const ph = v.phase;
  if (ph.kind === 'turn') c.dataset.turn = String(relOf(ph.seat));
  else delete c.dataset.turn;

  const round = el('div', 'round', `${WIND[v.roundWind - 27]}${v.roundNumber}국`);
  const sub = el('div', 'sub mono');
  sub.append(el('span', '', `${v.honba}본장`), el('span', 'sticks', `공탁 ${v.riichiSticks}`));
  const dora = el('div', 'dora');
  for (let i = 0; i < 5; i++) dora.append(tileEl(v.doraIndicators[i] ?? null, { back: i >= v.doraIndicators.length }));
  const left = el('div', 'left mono');
  left.append(el('span', 'muted', '남은 패 '), el('b', '', String(v.tilesLeft)));
  c.append(round, sub, dora, left);
  // 판 변마다 그 자리의 바람
  for (let rel = 0; rel < 4; rel++) {
    const seat = (state.seat + rel) % 4;
    c.append(el('span', `edge-wind e${rel}${seat === v.dealer ? ' dealer' : ''}`, HONOR[(seat - v.dealer + 4) % 4]));
  }
}

/** 차례가 언제 시작됐는지 기록 (생각 막대용) */
function trackTurn(next) {
  const ph = next.phase;
  const turnSeat = ph.kind === 'turn' ? ph.seat : null;
  if (turnSeat === null) state.turnStart = null;
  else if (state.turnStart?.seat !== turnSeat) state.turnStart = { seat: turnSeat, at: Date.now() };
}

/** 대국 중: 서버 이벤트로 강조/외침을 정한다 (화면 자체는 바로 뒤에 오는 view 로 그림) */
function onEvent(e) {
  const shout = (seat, text) => {
    state.shouts[seat] = { text, at: Date.now() };
    setTimeout(render, SHOUT_MS + 50);
  };
  switch (e.type) {
    case 'start':
      state.lastDiscard = null;
      state.shouts = {};
      break;
    case 'discard':
      state.pendingDiscard = e.seat;
      break;
    case 'call':
      shout(e.seat, MELD_NAME[e.meld.type]);
      break;
    case 'riichi':
      shout(e.seat, '리치');
      break;
    case 'end':
      if (e.result.type === 'win') for (const w of e.result.wins) shout(w.winner, w.from === null ? '쯔모' : '론');
      break;
  }
}

/** 리플레이: 이전 view 와 비교해서 누가 방금 패를 버렸는지 기록 */
function diffDiscards(prev, next) {
  trackTurn(next);

  const sameRound = prev && prev.roundWind === next.roundWind && prev.roundNumber === next.roundNumber && prev.honba === next.honba;
  if (!sameRound) {
    state.lastDiscard = null;
    return;
  }
  for (let s = 0; s < 4; s++) {
    if (next.discards[s].length > prev.discards[s].length) {
      state.lastDiscard = { seat: s, idx: next.discards[s].length - 1, at: Date.now() };
    }
  }
}

// ---------- 힌트 (샹텐/유효패) ----------
// 자기 손패만 보고 계산한 거라 숨은 정보는 아니지만, 실전에선 보이면 안 되니 기본은 꺼 둔다.

const hintsOn = () => localStorage.getItem(HINTS_KEY) === '1';
$('#showHints').checked = hintsOn();
$('#showHints').addEventListener('change', (e) => {
  localStorage.setItem(HINTS_KEY, e.target.checked ? '1' : '0');
  showHint(state.ask?.hints?.[0]?.kind ?? null);
});

function showHint(kind) {
  const box = $('#hint');
  const hints = state.ask?.hints ?? [];
  const h = hints.find((x) => x.kind === kind);
  const compact = $('#handHint');
  if (!hintsOn()) {
    box.replaceChildren(el('span', 'muted', '꺼져 있음'));
    compact.replaceChildren();
    return;
  }
  if (!h) {
    box.replaceChildren(el('span', 'muted', '내 차례가 되면 패를 가리키거나 탭'));
    compact.replaceChildren();
    return;
  }
  const best = hints[0];
  const sh = h.shanten === -1 ? '화료형' : h.shanten === 0 ? '텐파이' : `${h.shanten}샹텐`;
  const isBest = h.shanten === best.shanten && h.ukeireCount === best.ukeireCount;
  const line = el('div', 'mono');
  line.append(tileEl(kind * 4 + 1, { small: true }), ` 버림 → ${sh} · 유효패 ${h.ukeireCount}장${isBest ? ' · 최선' : ''}`);
  line.style.display = 'flex';
  line.style.alignItems = 'center';
  line.style.gap = '6px';
  const row = el('div', 'row');
  for (const u of h.ukeire) {
    const chip = kindChip(u.kind);
    chip.title = `${kindLabel(u.kind)} 남은 ${u.remaining}장`;
    if (u.remaining === 0) chip.classList.add('dim');
    row.append(chip);
  }
  box.replaceChildren(line, row);
  // 손패 위 한 줄 요약 (폰에서 옆 패널을 안 열어도 보이게)
  compact.replaceChildren(tileEl(kind * 4 + 1, { small: true }), el('span', '', `→ ${sh} · 유효패 ${h.ukeireCount}장${isBest ? ' · 최선' : ''}`));
}

// ---------- 로그 ----------

const DISCARD_LINE = /^\S+: (\d[만통삭]|[東南西北白發中])( \(쯔모기리\))?$/;

function addLog(text) {
  const li = el('li');
  if (text.startsWith('──')) li.className = 'round';
  else if (text.startsWith('⚠')) li.className = 'warn';
  else if (DISCARD_LINE.test(text)) li.className = 'discard';

  const body = el('span');
  const m = text.match(/^(\S+): (.*)$/);
  const seat = m ? state.names.indexOf(m[1]) : -1;
  if (seat >= 0) {
    const who = el('span', 'who', m[1]);
    who.style.color = seatColor(seat);
    body.append(who, ` ${m[2]}`);
  } else {
    body.textContent = li.className === 'round' ? text.replace(/─/g, '').trim() : text;
  }
  li.append(body);
  const log = $('#log');
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 30;
  log.append(li);
  while (log.children.length > 500) log.firstChild.remove();
  if (atBottom) log.scrollTop = log.scrollHeight;
}

// ---------- 설정 (봇 생각 시간) ----------

function showDelay(ms) {
  state.botDelayMs = ms;
  $('#delay').value = String(ms);
  $('#delayOut').value = ms === 0 ? '즉시' : `${(ms / 1000).toFixed(1)}s`;
  for (const b of document.querySelectorAll('.presets button')) b.classList.toggle('on', Number(b.dataset.ms) === ms);
}

function setDelay(ms) {
  showDelay(ms);
  localStorage.setItem(DELAY_KEY, String(ms));
  send({ type: 'config', botDelayMs: ms });
}

$('#showReasons').addEventListener('change', (e) => send({ type: 'config', showBotReasons: e.target.checked }));
$('#delay').addEventListener('input', (e) => showDelay(Number(e.target.value)));
$('#delay').addEventListener('change', (e) => setDelay(Number(e.target.value)));
for (const b of document.querySelectorAll('.presets button')) b.addEventListener('click', () => setDelay(Number(b.dataset.ms)));

const hideBox = $('#hideDiscards');
hideBox.checked = localStorage.getItem(HIDE_KEY) === '1';
$('#log').classList.toggle('hide-discards', hideBox.checked);
hideBox.addEventListener('change', () => {
  localStorage.setItem(HIDE_KEY, hideBox.checked ? '1' : '0');
  $('#log').classList.toggle('hide-discards', hideBox.checked);
});

// ---------- 모달 ----------

function openModal(nodes) {
  $('#modal').replaceChildren(...nodes);
  $('#overlay').hidden = false;
}
const closeModal = () => ($('#overlay').hidden = true);

function showStart() {
  const frag = $('#startTpl').content.cloneNode(true);
  const saved = JSON.parse(localStorage.getItem(LEVELS_KEY) ?? '[]');
  const lvBox = frag.querySelector('.bot-levels');
  const nameInput = frag.querySelector('input[name=name]');
  nameInput.value = localStorage.getItem(NAME_KEY) ?? '';
  const seedLabel = frag.querySelector('label.seed');
  const humansSel = frag.querySelector('select[name=humans]');
  // 사람이 늘면 봇 자리가 줄어든다 (앞에서부터 남김)
  const syncBots = () => {
    const n = 4 - Number(humansSel.value);
    lvBox.querySelectorAll('label').forEach((l, i) => (l.hidden = i >= n));
    // 같이 칠 땐 시드를 못 정한다 (정한 사람이 패산을 알게 됨)
    seedLabel.hidden = n < 3;
  };
  humansSel.addEventListener('change', syncBots);
  BOT_NAMES.forEach((name, i) => {
    const l = el('label', '', name);
    const sel = el('select');
    sel.dataset.bot = String(i);
    for (const [v, t] of Object.entries(LEVEL_NAMES)) sel.append(Object.assign(el('option', '', t), { value: v }));
    sel.value = saved[i] ?? 'normal';
    l.append(sel);
    lvBox.append(l);
  });
  syncBots();
  const box = frag.querySelector('.rules');
  const r = state.defaultRules;
  if (r) {
    for (const [k, label] of Object.entries(RULE_LABELS)) {
      const l = el('label', 'check');
      const c = Object.assign(el('input'), { type: 'checkbox', checked: r[k] });
      c.dataset.rule = k;
      l.append(c, label);
      box.append(l);
    }
    for (const [k, label] of [['startScore', '시작 점수'], ['targetScore', '기준점']]) {
      const l = el('label', 'num', label);
      const n = Object.assign(el('input'), { type: 'number', step: '1000', min: '1000', value: String(r[k]) });
      n.dataset.rule = k;
      l.append(n);
      box.append(l);
    }
  } else {
    box.append(el('span', 'muted', '서버에서 룰 정보를 못 받음 (기본 룰로 시작)'));
  }
  openModal([...frag.childNodes]);
  $('#modal [data-act=record]').addEventListener('click', openRecord);
  $('#modal [data-act=start]').addEventListener('click', () => {
    const length = $('#modal select[name=length]').value;
    const seed = $('#modal input[name=seed]').value.trim();
    $('#log').replaceChildren();
    // 기본값과 다른 룰만 보낸다
    const rules = {};
    for (const box of document.querySelectorAll('#modal input[data-rule]')) {
      const k = box.dataset.rule;
      const v = box.type === 'checkbox' ? box.checked : Number(box.value);
      if (state.defaultRules && v !== state.defaultRules[k]) rules[k] = v;
    }
    const allBots = [...document.querySelectorAll('#modal select[data-bot]')].map((s) => s.value);
    localStorage.setItem(LEVELS_KEY, JSON.stringify(allBots));
    const humans = Number($('#modal select[name=humans]').value);
    const bots = allBots.slice(0, 4 - humans);
    const name = $('#modal input[name=name]').value.trim();
    localStorage.setItem(NAME_KEY, name);
    send({
      type: 'new', protocolVersion: PROTOCOL_VERSION, length, humans, bots,
      ...(name ? { name } : {}), ...playerId(), ...(seed && humans === 1 ? { seed } : {}), ...(Object.keys(rules).length ? { rules } : {}),
    });
    closeModal();
  });
}

/** ?join= 주소로 들어왔을 때: 이름을 받고 방에 참가 */
function showJoin() {
  const frag = $('#joinTpl').content.cloneNode(true);
  frag.querySelector('input[name=name]').value = localStorage.getItem(NAME_KEY) ?? '';
  openModal([...frag.childNodes]);
  $('#modal input[name=name]').focus();
  $('#modal [data-act=join]').addEventListener('click', () => {
    const name = $('#modal input[name=name]').value.trim();
    localStorage.setItem(NAME_KEY, name);
    send({ type: 'join', protocolVersion: PROTOCOL_VERSION, sessionId: state.joinId, ...(name ? { name } : {}), ...playerId() });
    closeModal();
  });
  $('#modal [data-act=cancel]').addEventListener('click', () => {
    clearJoin();
    if (state.sessionId) send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: state.sessionId, ...(state.token ? { token: state.token } : {}) });
    else showStart();
  });
}

/** 새 대국과 참가 메시지에 실을 전적 주인 (아직 없으면 서버가 만들어 준다) */
function playerId() {
  const id = localStorage.getItem(PLAYER_KEY);
  return id ? { playerId: id } : {};
}

function clearJoin() {
  state.joinId = null;
  if (location.search) history.replaceState(null, '', location.pathname);
}

// ---------- 자리 (같이 치기) ----------

const isHost = () => state.seat === state.hostSeat;

function renderLobby(msg) {
  // 손님이 들어오면 이름이 바뀐다
  state.names = msg.seats.map((s) => s.name);
  if (state.view) render();
  const multi = state.humanSeats.length > 1;
  $('#lobbyPanel').hidden = !multi;
  if (!multi) return;
  const list = $('#lobbySeats');
  list.replaceChildren();
  for (const s of msg.seats) {
    const li = el('li', s.kind === 'human' && !s.joined ? 'empty' : s.kind === 'human' && !s.connected ? 'away' : '');
    li.append(el('span', 'muted mono', `S${s.seat} `));
    if (s.kind === 'human' && !s.joined) li.append('빈 자리');
    else li.append(seatName(s.seat));
    if (s.seat === state.seat) li.append(el('span', 'badge', '나'));
    if (s.seat === state.hostSeat) li.append(el('span', 'badge', '방장'));
    if (s.kind === 'bot') li.append(el('span', `badge level ${s.level}`, LEVEL_NAMES[s.level]));
    if (s.kind === 'human' && s.joined && !s.connected) li.append(el('span', 'badge', '연결 끊김'));
    if (msg.waitingNext.includes(s.seat)) li.append(el('span', 'badge', '결과 보는 중'));
    list.append(li);
  }
  const empty = msg.seats.filter((s) => !s.joined).length;
  $('#lobbyState').textContent = !msg.started ? `· ${empty}자리 기다리는 중` : '';
  $('#invite').hidden = msg.started;
  // 대기실: 판 가운데에 안내, 폰이면 초대 주소가 보이게 서랍을 연다. 시작하면 닫는다
  if (!msg.started) {
    const c = $('#center');
    c.replaceChildren(el('div', 'round', '대기실'), el('div', 'sub', `${empty}자리 기다리는 중`), el('div', 'muted small', narrow() ? '☰ 메뉴의 초대 주소를 보내 주세요' : '오른쪽 초대 주소를 보내 주세요'));
    if (narrow() && !state.lobbyShown) setDrawer(true);
    state.lobbyShown = true;
  } else if (state.lobbyShown) {
    state.lobbyShown = false;
    setDrawer(false);
  }
  $('#inviteUrl').value = `${location.origin}${location.pathname}?join=${state.sessionId}`;
  $('#inviteWarn').hidden = !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  // 다른 사람이 다 누르면 국 결과 창을 닫는다
  if (state.roundEndOpen && msg.waitingNext.length === 0) {
    state.roundEndOpen = false;
    closeModal();
  }
  const wait = $('#modal .wait-next');
  if (wait) {
    const names = msg.waitingNext.filter((s) => s !== state.seat).map((s) => state.names[s]);
    wait.textContent = names.length ? `${names.join(', ')} 기다리는 중…` : '';
  }
}

// 좁은 화면: 옆 패널은 서랍
const setDrawer = (open) => document.body.classList.toggle('drawer-open', open);
$('#menuBtn').addEventListener('click', () => setDrawer(!document.body.classList.contains('drawer-open')));
$('#closeSide').addEventListener('click', () => setDrawer(false));
$('#shade').addEventListener('click', () => setDrawer(false));

$('#copyInvite').addEventListener('click', async () => {
  const input = $('#inviteUrl');
  try {
    await navigator.clipboard.writeText(input.value);
  } catch {
    // http(LAN) 에선 clipboard API 가 막힐 수 있어서 선택만 해 둔다
    input.select();
    document.execCommand?.('copy');
  }
  $('#copyInvite').textContent = '복사됨';
  setTimeout(() => ($('#copyInvite').textContent = '복사'), 1500);
});

function seatName(seat) {
  const s = el('span', 'who', state.names[seat]);
  s.style.color = seatColor(seat);
  return s;
}

function handEl(hand, winTile) {
  const row = el('div', 'hand-line');
  const r = el('div', 'row');
  // 쯔모면 화료패가 손 안에 있음 → 맨 끝으로 빼서 표시
  for (const t of [...hand.concealed].filter((x) => x !== winTile).sort((a, b) => a - b)) r.append(tileEl(t, { small: true }));
  if (winTile !== undefined) r.append(tileEl(winTile, { small: true, cls: 'last drawn' }));
  const m = el('div', 'melds');
  for (const x of hand.melds) m.append(meldEl(x, 0));
  row.append(r, m);
  return row;
}

function showRoundEnd(info) {
  const nodes = [el('h2', '', info.title)];
  for (const w of info.wins) {
    const box = el('div', 'win-box');
    const who = el('div');
    who.append(seatName(w.winner), w.from === null ? ' 쯔모' : ' 론 ← ', ...(w.from === null ? [] : [seatName(w.from)]));
    const yaku = el('div', 'yaku');
    for (const y of w.yaku) {
      yaku.append(el('span', '', y.yakuman ? `${y.name}${y.yakuman > 1 ? ` ×${y.yakuman}` : ''}` : `${y.name} ${y.han}판`));
    }
    for (const [label, n] of [['도라', w.dora], ['적도라', w.aka], ['우라도라', w.ura]]) {
      if (n) yaku.append(el('span', '', `${label} ${n}`));
    }
    const isYakuman = w.yaku.some((y) => y.yakuman);
    const pts = el('div', 'points', isYakuman ? w.limit : `${w.han}판 ${w.fu}부${w.limit ? ` · ${w.limit}` : ''}`);
    box.append(who, handEl(w.hand, w.tile), yaku, pts);
    if (w.uraIndicators.length) {
      const u = el('div', 'row');
      u.append(el('span', 'muted', '우라 표시패 '), ...w.uraIndicators.map((t) => tileEl(t, { small: true })));
      box.append(u);
    }
    nodes.push(box);
  }
  if (info.draw) {
    nodes.push(el('p', '', info.draw));
    for (const th of info.tenpaiHands) nodes.push(seatName(th.seat), handEl(th.hand));
  }
  const table = el('div', 'deltas');
  for (let s = 0; s < 4; s++) {
    const d = info.deltas[s];
    table.append(
      seatName(s),
      el('span', d > 0 ? 'plus' : d < 0 ? 'minus' : '', d > 0 ? `+${d}` : d < 0 ? `${d}` : '±0'),
      el('span', '', info.scoresAfter[s].toLocaleString()),
    );
  }
  nodes.push(table);
  const next = el('button', 'btn primary', info.matchEnded ? '최종 결과 보기' : '다음 국');
  const wait = el('p', 'muted wait-next');
  next.addEventListener('click', () => {
    send({ type: 'next' });
    if (state.humanSeats.length === 1) {
      closeModal();
      return;
    }
    // 같이 칠 땐 모두 누를 때까지 창을 열어 둔다 (lobby 가 닫아 줌)
    next.disabled = true;
    state.roundEndOpen = true;
    if (!wait.textContent) wait.textContent = '다른 사람 기다리는 중…';
  });
  nodes.push(next, wait);
  openModal(nodes);
}

function showMatchEnd(ranking) {
  const nodes = [el('h2', '', '종국')];
  const table = el('div', 'deltas');
  ranking.forEach((r, i) => {
    const name = seatName(r.seat);
    name.prepend(`${i + 1}위 `);
    table.append(name, el('span'), el('span', '', r.score.toLocaleString()));
  });
  const again = el('button', 'btn primary', '한 판 더');
  again.addEventListener('click', showStart);
  nodes.push(table, again);
  openModal(nodes);
}

// ---------- 전적 / 회원 ----------

const pct = (x) => (x === null ? '-' : `${(x * 100).toFixed(1)}%`);

function openRecord() {
  state.account = null;
  state.accountError = '';
  state.stats = undefined; // 아직 안 옴
  openModal([Object.assign(el('div'), { id: 'record' })]);
  requestRecord();
  renderRecord();
}

function requestRecord() {
  const { playerId: id } = playerId();
  if (!id) state.stats = { matches: 0 };
  else {
    send({ type: 'me', playerId: id });
    send({ type: 'stats', playerId: id });
  }
}

function onAccount(msg) {
  state.accountError = msg.error ?? '';
  if (msg.account) {
    state.account = msg.account;
    localStorage.setItem(NAME_KEY, msg.account.name);
    // 다른 전적으로 로그인했으면 그 전적을 다시 읽는다
    if (localStorage.getItem(PLAYER_KEY) !== msg.account.playerId) {
      localStorage.setItem(PLAYER_KEY, msg.account.playerId);
      send({ type: 'stats', playerId: msg.account.playerId });
    }
  }
  renderRecord();
}

function renderRecord() {
  const box = $('#record');
  if (!box) return; // 창을 닫은 뒤에 온 답
  const typed = Object.fromEntries([...box.querySelectorAll('input')].map((i) => [i.name, i.value]));
  const nodes = [el('h2', '', '내 전적')];
  const s = state.stats;
  if (s === undefined) nodes.push(el('p', 'muted', '불러오는 중…'));
  else if (s === null) nodes.push(el('p', 'muted', '저장소(DB)가 꺼져 있어 전적이 없어요'));
  else if (!s.matches) nodes.push(el('p', 'muted', '아직 끝까지 친 대국이 없어요'));
  else {
    const grid = el('div', 'stats mono');
    for (const [k, v] of [
      ['대국', `${s.matches}판`], ['평균 순위', s.avgRank.toFixed(2)], ['1·2·3·4위', s.ranks.join(' · ')], ['화료율', pct(s.winRate)],
      ['방총률', pct(s.dealInRate)], ['리치율', pct(s.riichiRate)], ['울기율', pct(s.callRate)], ['평균 화료', s.avgWinPoints === null ? '-' : `${Math.round(s.avgWinPoints)}점`],
    ]) grid.append(el('span', 'muted', k), el('b', '', v));
    nodes.push(grid);
    const list = el('div', 'kifu-list');
    for (const r of s.recent) {
      const b = el('button');
      b.append(
        el('b', '', `${r.rank}위 · ${r.score.toLocaleString()}점`), el('span', 'tag', r.length === 'east' ? '동풍전' : '반장전'),
        el('span', 'muted', r.humans > 1 ? `사람 ${r.humans}명` : '혼자'), el('span', 'muted mono', new Date(r.endedAt).toLocaleString()),
      );
      b.addEventListener('click', () => {
        send({ type: 'replay', id: r.id });
        closeModal();
      });
      list.append(b);
    }
    nodes.push(list);
  }

  const btn = (label, fn, cls = 'btn') => {
    const b = el('button', cls, label);
    b.addEventListener('click', fn);
    return b;
  };
  const input = (label, name, attrs) => {
    const l = el('label', '', label);
    l.append(Object.assign(el('input'), { name, value: typed[name] ?? '', ...attrs }));
    return l;
  };
  const val = (name) => box.querySelector(`input[name=${name}]`).value;
  const row = el('div', 'side-buttons');
  const a = state.account;
  if (a) {
    nodes.push(el('p', '', `${a.name} (${a.loginId}) 으로 로그인됨`));
    if (a.resume && a.resume.sessionId !== state.sessionId) {
      row.append(btn('하던 판 이어 하기', () => {
        send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, ...a.resume });
        closeModal();
      }, 'btn primary'));
    }
    row.append(btn('로그아웃', () => {
      localStorage.removeItem(PLAYER_KEY);
      openRecord();
    }));
  } else if (s !== null) {
    nodes.push(
      el('p', 'muted', '가입하면 지금까지의 전적을 가져가고, 다른 기기에서도 볼 수 있어요.'),
      input('아이디', 'loginId', { autocomplete: 'username', maxLength: 16, placeholder: '영어 소문자, 숫자, _ (4~16자)' }),
      input('비밀번호', 'password', { type: 'password', autocomplete: 'current-password', maxLength: 128, placeholder: '8자 이상' }),
    );
    row.append(
      btn('로그인', () => send({ type: 'login', loginId: val('loginId'), password: val('password') }), 'btn primary'),
      btn('가입', () => send({ type: 'register', loginId: val('loginId'), password: val('password'), name: localStorage.getItem(NAME_KEY) ?? '', ...playerId() })),
    );
  }
  if (state.accountError && s !== null) nodes.push(el('p', 'minus', state.accountError));
  row.append(btn('닫기', () => (state.sessionId || state.replay ? closeModal() : showStart())));
  box.replaceChildren(...nodes, row);
}

// ---------- 패보 / 리플레이 ----------

function showKifuList(items) {
  const nodes = [el('h2', '', '패보')];
  const list = el('div', 'kifu-list');
  if (!items.length) list.append(el('p', 'muted', '저장된 패보가 없어요'));
  for (const it of items) {
    const b = el('button');
    const when = new Date(it.updatedAt).toLocaleString();
    const tag = it.id === state.sessionId ? '지금 대국' : it.ended ? '종료' : it.live ? '진행 중' : '중단';
    b.append(
      el('b', '', `${it.length === 'east' ? '동풍전' : '반장전'} · 시드 ${it.seed}`),
      el('span', 'tag', tag),
      el('span', 'muted', `${it.names.join(' · ')} · ${it.rounds}국`),
      el('span', 'muted mono', when),
    );
    b.addEventListener('click', () => {
      send({ type: 'replay', id: it.id });
      closeModal();
    });
    list.append(b);
  }
  const file = el('input');
  file.type = 'file';
  file.accept = '.json,application/json';
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      const raw = JSON.parse(await f.text());
      // 옛 세션 저장 파일(logs/sessions/*.json)이면 안의 kifu 를 꺼낸다
      send({ type: 'replay', kifu: raw.kifu ?? raw });
      closeModal();
    } catch (e) {
      addLog(`⚠ 패보 파일을 읽지 못함: ${e.message}`);
    }
  });
  const upload = el('label', '', '파일 불러오기');
  upload.append(file);
  const cancel = el('button', 'btn', '닫기');
  cancel.addEventListener('click', closeModal);
  nodes.push(list, upload, cancel);
  openModal(nodes);
}

function enterReplay(msg) {
  const resume = state.replayResume;
  state.replayResume = null;
  state.replay = { names: msg.names, rounds: msg.rounds, kifu: msg.kifu, round: 0, step: 0, seat: 0 };
  state.names = msg.names;
  state.ask = null;
  state.view = null;
  state.lastDiscard = null;
  document.body.classList.add('replaying');
  $('#replayRound').replaceChildren(...msg.rounds.map((r, i) => Object.assign(el('option', '', `${i + 1}. ${r.title}${r.ended ? '' : ' (진행 중)'}`), { value: String(i) })));
  $('#replaySeat').replaceChildren(...msg.names.map((n, i) => Object.assign(el('option', '', `S${i} ${n} 시점`), { value: String(i) })));
  closeModal();
  if (resume) seek(resume.round, resume.step, resume.seat);
}

function onReplayFrame(f) {
  const r = state.replay;
  if (!r) return;
  // 같은 국에서 앞으로 한 수 갔을 때만 "방금 버린 패" 강조
  const forward = f.round === r.round && f.step === r.step + 1 && f.seat === r.seat;
  if (forward) diffDiscards(state.view, f.view);
  else state.lastDiscard = null;
  Object.assign(r, { round: f.round, step: f.step, seat: f.seat });
  state.view = f.view;
  state.seat = f.seat;
  state.turnStart = null;
  render();
  const steps = r.rounds[f.round].steps;
  $('#replayRound').value = String(f.round);
  $('#replaySeat').value = String(f.seat);
  $('#replaySlider').max = String(steps);
  $('#replaySlider').value = String(f.step);
  $('#replayPos').textContent = `${f.round + 1}/${r.rounds.length}국 · ${f.step}/${steps}수`;
  $('#log').replaceChildren();
  for (const line of f.log) addLog(line);
  $('#log').scrollTop = $('#log').scrollHeight;
  $('#replayCaption').replaceChildren(...(f.caption.length ? f.caption : ['배패']).map((t) => el('li', '', t)));
}

function seek(round, step, seat = state.replay?.seat ?? 0) {
  if (!state.replay) return;
  send({ type: 'seek', round, step, seat });
}

/** 한 수 이동. 국 끝/처음을 넘어가면 옆 국으로 */
function stepBy(d) {
  const r = state.replay;
  if (!r) return;
  const steps = r.rounds[r.round].steps;
  if (d > 0 && r.step >= steps) {
    if (r.round + 1 < r.rounds.length) seek(r.round + 1, 0);
  } else if (d < 0 && r.step <= 0) {
    if (r.round > 0) seek(r.round - 1, r.rounds[r.round - 1].steps);
  } else {
    seek(r.round, r.step + d);
  }
}

function roundBy(d) {
  const r = state.replay;
  if (!r) return;
  const next = Math.min(r.rounds.length - 1, Math.max(0, r.round + d));
  if (next !== r.round) seek(next, 0);
}

function exitReplay() {
  state.replay = null;
  state.view = null;
  state.lastDiscard = null;
  document.body.classList.remove('replaying');
  if (state.sessionId) send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: state.sessionId });
  else showStart();
}

function downloadKifu() {
  const k = state.replay?.kifu;
  if (!k) return;
  const blob = new Blob([JSON.stringify(k, null, 1)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `kifu-${k.seed}.json` });
  a.click();
  URL.revokeObjectURL(a.href);
}

$('#openKifu').addEventListener('click', () => send({ type: 'kifuList' }));
$('#replayExit').addEventListener('click', exitReplay);
$('#replayDownload').addEventListener('click', downloadKifu);
$('#replayRound').addEventListener('change', (e) => seek(Number(e.target.value), 0));
$('#replaySeat').addEventListener('change', (e) => state.replay && seek(state.replay.round, state.replay.step, Number(e.target.value)));
$('#replaySlider').addEventListener('input', (e) => state.replay && seek(state.replay.round, Number(e.target.value)));
for (const b of document.querySelectorAll('[data-go]')) {
  b.addEventListener('click', () => {
    const r = state.replay;
    if (!r) return;
    const go = b.dataset.go;
    if (go === 'prev') stepBy(-1);
    else if (go === 'next') stepBy(1);
    else seek(r.round, go === 'first' ? 0 : r.rounds[r.round].steps);
  });
}
document.addEventListener('keydown', (e) => {
  if (!state.replay || ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName) || !$('#overlay').hidden) return;
  const r = state.replay;
  if (e.key === 'ArrowRight') e.shiftKey ? roundBy(1) : stepBy(1);
  else if (e.key === 'ArrowLeft') e.shiftKey ? roundBy(-1) : stepBy(-1);
  else if (e.key === 'Home') seek(r.round, 0);
  else if (e.key === 'End') seek(r.round, r.rounds[r.round].steps);
  else return;
  e.preventDefault();
});

// ---------- 통신 ----------

function act(action) {
  if (!state.ask) return;
  state.ask = null;
  state.riichiMode = false;
  state.selected = null;
  showHint(null);
  send({ type: 'action', action });
  render();
}

// 리치 뒤에 쯔모패를 버리는 것밖에 할 게 없으면 (쯔모/깡이 없으면) 알아서 버린다.
// 뽑은 패를 잠깐 보여 주고 버린다. 그 사이 다른 ask 가 오면 취소.
const AUTO_TSUMOGIRI_MS = 600;
function autoTsumogiri() {
  const ask = state.ask;
  const legal = ask?.legal ?? [];
  if (!state.view?.riichi[state.seat] || legal.length !== 1 || legal[0].type !== 'discard') return;
  setTimeout(() => { if (state.ask === ask) act(legal[0]); }, AUTO_TSUMOGIRI_MS);
}

function send(msg) {
  if (state.ws?.readyState === WebSocket.OPEN) state.ws.send(JSON.stringify(msg));
}

function onMessage(msg) {
  // 리플레이 중에는 대국 메시지를 무시 (서버도 세션에서 떼어 둠)
  if (state.replay && ['event', 'view', 'ask', 'log', 'roundEnd', 'matchEnd'].includes(msg.type)) return;
  switch (msg.type) {
    case 'welcome':
      state.defaultRules = msg.defaultRules;
      if (msg.protocolVersion !== PROTOCOL_VERSION) {
        $('#status').textContent = `서버 프로토콜 v${msg.protocolVersion} ≠ 화면 v${PROTOCOL_VERSION} · 새로고침 필요`;
        $('#status').className = 'status bad';
      } else if (state.joinId && !state.replay) {
        showJoin();
      } else if (!state.sessionId && !state.replay) {
        showStart();
      }
      break;
    case 'event':
      onEvent(msg.event);
      break;
    case 'stats':
      state.stats = msg.stats;
      renderRecord();
      break;
    case 'account':
      onAccount(msg);
      break;
    case 'kifuList':
      showKifuList(msg.items);
      break;
    case 'replay':
      enterReplay(msg);
      break;
    case 'replayFrame':
      onReplayFrame(msg);
      break;
    case 'session': {
      // 리플레이 중에 새 대국을 시작하거나 돌아오면 리플레이 화면을 닫는다
      state.replay = null;
      document.body.classList.remove('replaying');
      state.sessionId = msg.id;
      state.seat = msg.seat;
      state.token = msg.token;
      state.hostSeat = msg.hostSeat;
      state.humanSeats = msg.humanSeats;
      state.roundEndOpen = false;
      localStorage.setItem(TOKEN_KEY, msg.token);
      if (msg.playerId && !localStorage.getItem(PLAYER_KEY)) localStorage.setItem(PLAYER_KEY, msg.playerId);
      clearJoin();
      state.names = msg.names;
      state.levels = msg.levels;
      state.ask = null;
      $('#showReasons').checked = msg.showBotReasons;
      localStorage.setItem('mahjong.session', msg.id);
      $('#log').replaceChildren();
      // 설정은 방장만. 저장해 둔 생각 시간이 있으면 서버에 맞춰 달라고 하고, 없으면 서버 값을 따른다
      const saved = localStorage.getItem(DELAY_KEY);
      if (isHost() && saved !== null && Number(saved) !== msg.botDelayMs) setDelay(Number(saved));
      else showDelay(msg.botDelayMs);
      for (const c of document.querySelectorAll('#configPanel input, #configPanel button')) c.disabled = !isHost();
      $('#showReasons').disabled = !isHost() || msg.humanSeats.length > 1;
      $('#configNote').textContent = isHost() ? '' : '· 방장만 바꿀 수 있음';
      $('#lobbyPanel').hidden = msg.humanSeats.length === 1;
      break;
    }
    case 'lobby':
      renderLobby(msg);
      break;
    case 'view':
      trackTurn(msg.view);
      if (state.pendingDiscard !== null) {
        const seat = state.pendingDiscard;
        state.pendingDiscard = null;
        state.lastDiscard = { seat, idx: msg.view.discards[seat].length - 1, at: Date.now() };
      }
      state.view = msg.view;
      render();
      break;
    case 'ask':
      state.ask = { legal: msg.legal, hints: msg.hints };
      state.riichiMode = false;
      // 타패 차례면 최선 후보를 먼저 보여준다
      if (msg.hints.length) showHint(msg.hints[0].kind);
      render();
      autoTsumogiri();
      break;
    case 'log':
      addLog(msg.text);
      break;
    case 'roundEnd':
      state.ask = null;
      render();
      showRoundEnd(msg.info);
      break;
    case 'matchEnd':
      showMatchEnd(msg.ranking);
      break;
    case 'error':
      if (msg.message === 'no-session') {
        localStorage.removeItem('mahjong.session');
        localStorage.removeItem(TOKEN_KEY);
        state.sessionId = null;
        state.token = null;
        showStart();
      } else if (msg.message.startsWith('join-failed')) {
        clearJoin();
        alert(`방에 못 들어갔어요: ${msg.message.slice('join-failed: '.length)}`);
        if (state.sessionId) send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: state.sessionId, ...(state.token ? { token: state.token } : {}) });
        else showStart();
      } else if (msg.message.startsWith('replaced')) {
        // 같은 자리에 다른 화면이 붙음: 이 화면은 더 이상 안 쓰임. 재연결로 자리를 뺏어오지 않게 끊는다
        $('#status').textContent = '다른 화면에서 이 자리에 접속함';
        $('#status').className = 'status bad';
        state.replaced = true;
        state.ws?.close();
      } else {
        addLog(`⚠ ${msg.message}`);
      }
      break;
  }
}

function connect() {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  state.ws = ws;
  ws.addEventListener('open', () => {
    $('#status').textContent = '연결됨';
    $('#status').className = 'status ok';
    if (state.replay) {
      // 서버는 리플레이 상태를 연결마다 들고 있으니 다시 연다
      state.replayResume = { round: state.replay.round, step: state.replay.step, seat: state.replay.seat };
      send({ type: 'replay', kifu: state.replay.kifu });
    } else if (state.sessionId && !state.joinId) {
      send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: state.sessionId, ...(state.token ? { token: state.token } : {}) });
    }
    // 세션이 없으면 welcome(기본 룰)을 받은 뒤 새 대국 화면(또는 참가 화면)을 연다
  });
  ws.addEventListener('message', (ev) => onMessage(JSON.parse(ev.data)));
  ws.addEventListener('close', () => {
    if (state.replaced) return;
    $('#status').textContent = '연결 끊김 · 재연결 중';
    $('#status').className = 'status bad';
    setTimeout(connect, 1000);
  });
}

showDelay(Number(localStorage.getItem(DELAY_KEY) ?? 1000));
$('#newGame').addEventListener('click', showStart);
$('#openRecord').addEventListener('click', openRecord);
connect();
