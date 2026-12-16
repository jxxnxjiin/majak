// 마작 디버그 클라이언트 (빌드 없이 그냥 브라우저 JS).
// 서버가 보내준 내 시점(view)과 할 수 있는 행동(legal)만으로 화면을 그린다.

const $ = (sel) => document.querySelector(sel);
const WIND = ['東', '南', '西', '北'];
const HONOR = ['東', '南', '西', '北', '白', '發', '中'];
const SUIT_CHAR = { m: '만', p: '통', s: '삭' };
const MELD_NAME = { chi: '치', pon: '퐁', minkan: '명깡', ankan: '안깡', kakan: '가깡' };
const DELAY_KEY = 'mahjong.botDelay';
/** 서버 protocol.ts 의 PROTOCOL_VERSION 과 같아야 한다 */
const PROTOCOL_VERSION = 2;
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

const state = {
  ws: null,
  sessionId: localStorage.getItem('mahjong.session'),
  seat: 0,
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

/** 패 하나. opts: { small, back, side, cls, title } */
function tileEl(t, opts = {}) {
  const el = document.createElement('div');
  el.className = 'tile';
  if (opts.small) el.classList.add('small');
  if (opts.side) el.classList.add('side');
  if (opts.cls) el.classList.add(...opts.cls.split(' ').filter(Boolean));
  if (opts.back || t === null || t === undefined) {
    el.classList.add('back');
    return el;
  }
  const k = kindOf(t);
  const suit = suitOf(k);
  el.classList.add(suit);
  el.title = (opts.title ? `${opts.title} ` : '') + kindLabel(k) + (isRed(t) ? ' (적도라)' : '');
  if (suit === 'z') {
    if (k === 31) el.classList.add('dragon-w');
    if (k === 32) el.classList.add('dragon-g');
    if (k === 33) el.classList.add('dragon-r');
    el.innerHTML = `<span class="n">${k === 31 ? '' : HONOR[k - 27]}</span>`;
  } else {
    if (isRed(t)) el.classList.add('red');
    el.innerHTML = `<span class="n">${(k % 9) + 1}</span><span class="s">${SUIT_CHAR[suit]}</span>`;
  }
  return el;
}

const kindChip = (k) => tileEl(k * 4 + 1, { small: true });

function meldEl(m, owner) {
  const box = document.createElement('div');
  box.className = 'meld';
  box.title = MELD_NAME[m.type];
  if (m.type === 'ankan') {
    m.tiles.forEach((t, i) => box.append(tileEl(t, { small: true, back: i === 0 || i === 3 })));
    return box;
  }
  // 울어온 패는 옆으로 눕힘 (상가 = 왼쪽, 대면 = 가운데, 하가 = 오른쪽)
  const others = m.tiles.filter((t) => t !== m.called);
  const rel = (m.from - owner + 4) % 4; // 1 하가, 2 대면, 3 상가
  const pos = rel === 3 ? 0 : rel === 2 ? 1 : others.length;
  const order = [...others];
  order.splice(pos, 0, m.called);
  for (const t of order) box.append(tileEl(t, { small: true, side: t === m.called }));
  return box;
}

const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text !== undefined ? { textContent: text } : {});
const seatColor = (seat) => `var(--seat${seat})`;

// ---------- 그리기 ----------

function render() {
  const v = state.view;
  if (!v) return;
  for (const sec of document.querySelectorAll('.seat')) {
    const seat = (state.seat + Number(sec.dataset.rel)) % 4;
    renderSeat(sec, v, seat);
  }
  renderCenter(v);
}

function seatHead(v, seat, active) {
  const head = el('div', 'head');
  head.append(el('span', 'seat-id', `S${seat}`), el('span', 'name', state.names[seat]));
  const lv = state.replay ? null : state.levels[seat];
  if (lv) head.append(el('span', `badge level ${lv}`, LEVEL_NAMES[lv]));
  const windK = 27 + ((seat - v.dealer + 4) % 4);
  head.append(el('span', seat === v.dealer ? 'badge dealer' : 'badge', `${HONOR[windK - 27]}${seat === v.dealer ? ' 친' : ''}`));
  if (v.riichi[seat]) head.append(el('span', 'badge riichi', '리치'));
  if (seat === state.seat && v.furiten) head.append(el('span', 'badge furiten', '후리텐'));
  if (active) head.append(el('span', 'badge turn', seat === state.seat ? '내 차례' : '생각 중'));
  const shout = state.shouts[seat];
  if (shout && Date.now() - shout.at < SHOUT_MS) head.append(el('span', 'badge shout', shout.text));
  head.append(
    el('span', 'meta mono', `손 ${v.handSizes[seat]} · 버림 ${v.discards[seat].length} · 울기 ${v.melds[seat].length}`),
    el('span', 'score', v.scores[seat].toLocaleString()),
  );
  return head;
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
    pond.append(tileEl(d.tile, { small: true, side: !!d.riichi, cls: cls.join(' '), title: notes.filter(Boolean).join(' · ') }));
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

function renderSeat(sec, v, seat) {
  sec.replaceChildren();
  const ph = v.phase;
  const active = ph.kind === 'turn' && ph.seat === seat;
  sec.dataset.seat = String(seat);
  sec.classList.toggle('active', active);
  sec.classList.toggle('mine', seat === state.seat);
  sec.append(seatHead(v, seat, active));

  if (seat !== state.seat) {
    if (active) {
      const bar = thinkBar(seat);
      if (bar) sec.append(bar);
    }
    const line = el('div', 'hand-line');
    const hidden = el('div', 'row');
    // 쯔모한 직후(손패 3n+2장)면 마지막 한 장을 살짝 떼서 방금 뽑은 패처럼 보여준다
    const justDrew = active && v.handSizes[seat] % 3 === 2;
    for (let i = 0; i < v.handSizes[seat]; i++) {
      const drawn = justDrew && i === v.handSizes[seat] - 1;
      hidden.append(tileEl(null, { small: true, back: true, cls: drawn ? 'drawn' : '' }));
    }
    const melds = el('div', 'melds');
    for (const m of v.melds[seat]) melds.append(meldEl(m, seat));
    line.append(hidden, melds);
    sec.append(line, pondEl(v, seat));
    return;
  }

  // ----- 내 자리 -----
  sec.append(pondEl(v, seat));
  const line = el('div', 'hand-line');
  const hand = el('div', 'row my-hand');
  const legal = state.ask?.legal ?? [];
  const discards = legal.filter((a) => a.type === 'discard');
  const riichiTiles = new Set(discards.filter((a) => a.riichi).map((a) => a.tile));
  const normalTiles = new Set(discards.filter((a) => !a.riichi).map((a) => a.tile));

  const tiles = [...v.hand.concealed].sort((a, b) => a - b);
  const drawn = v.drawnTile;
  const ordered = drawn !== null ? [...tiles.filter((t) => t !== drawn), drawn] : tiles;
  for (const t of ordered) {
    const canClick = state.riichiMode ? riichiTiles.has(t) : normalTiles.has(t);
    const cls = [t === drawn ? 'drawn' : '', canClick ? 'clickable' : discards.length ? 'dim' : ''];
    if (state.riichiMode && riichiTiles.has(t)) cls.push('riichi-ok');
    const tile = tileEl(t, { cls: cls.join(' '), title: t === drawn ? '쯔모' : '' });
    if (canClick) {
      tile.addEventListener('click', () => act({ type: 'discard', tile: t, ...(state.riichiMode ? { riichi: true } : {}) }));
      tile.addEventListener('mouseenter', () => showHint(kindOf(t)));
    }
    hand.append(tile);
  }
  const melds = el('div', 'melds');
  for (const m of v.hand.melds) melds.append(meldEl(m, seat));
  line.append(hand, melds);
  sec.append(line, actionsEl(v, legal));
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
    p.append(`${state.names[ph.from]}의 ${what}`, tileEl(ph.tile, { small: true }), '→');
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
      case 'kyuushu': btn('구종구패 (유국)', 'call', a); break;
      case 'pass': btn('넘기기', '', a); break;
    }
  }
  if (legal.some((a) => a.type === 'discard' && a.riichi)) {
    const b = el('button', 'riichi' + (state.riichiMode ? ' on' : ''), state.riichiMode ? '리치 취소' : '리치');
    b.addEventListener('click', () => {
      state.riichiMode = !state.riichiMode;
      render();
    });
    bar.append(b);
  }
  return bar;
}

function renderCenter(v) {
  const c = $('#center');
  c.replaceChildren();
  const h = el('h2', '', `${WIND[v.roundWind - 27]}${v.roundNumber}국`);
  h.append(el('span', 'muted mono', `${v.honba}본장`));

  const kv = el('dl', 'kv');
  const row = (k, ...vals) => {
    const dd = el('dd');
    dd.append(...vals);
    kv.append(el('dt', '', k), dd);
  };
  const dora = el('div', 'dora');
  for (let i = 0; i < 5; i++) dora.append(tileEl(v.doraIndicators[i] ?? null, { small: true, back: i >= v.doraIndicators.length }));

  const ph = v.phase;
  const phase = el('span', 'phase');
  if (ph.kind === 'turn') {
    phase.style.setProperty('--c', seatColor(ph.seat));
    phase.append('TURN ', el('b', '', `S${ph.seat} ${state.names[ph.seat]}`));
  } else if (ph.kind === 'response') {
    phase.append(`RESPONSE ← S${ph.from} (${ph.reason})`);
  } else {
    phase.append(ph.kind.toUpperCase());
  }
  const turns = v.discards.reduce((n, p) => n + p.length, 0);
  row('단계', phase);
  row('남은 패', String(v.tilesLeft));
  row('타패 수', String(turns));
  row('공탁', String(v.riichiSticks));
  row('도라 표시', dora);
  c.append(h, kv);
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

function showHint(kind) {
  const box = $('#hint');
  const hints = state.ask?.hints ?? [];
  const h = hints.find((x) => x.kind === kind);
  if (!h) {
    box.replaceChildren(el('span', 'muted', '내 차례가 되면 표시'));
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
  BOT_NAMES.forEach((name, i) => {
    const l = el('label', '', name);
    const sel = el('select');
    sel.dataset.bot = String(i);
    for (const [v, t] of Object.entries(LEVEL_NAMES)) sel.append(Object.assign(el('option', '', t), { value: v }));
    sel.value = saved[i] ?? 'normal';
    l.append(sel);
    lvBox.append(l);
  });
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
    const bots = [...document.querySelectorAll('#modal select[data-bot]')].map((s) => s.value);
    localStorage.setItem(LEVELS_KEY, JSON.stringify(bots));
    send({ type: 'new', protocolVersion: PROTOCOL_VERSION, length, bots, ...(seed ? { seed } : {}), ...(Object.keys(rules).length ? { rules } : {}) });
    closeModal();
  });
}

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
  next.addEventListener('click', () => {
    send({ type: 'next' });
    closeModal();
  });
  nodes.push(next);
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
      // 세션 저장 파일(logs/sessions/*.json)이면 안의 kifu 를 꺼낸다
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
  showHint(null);
  send({ type: 'action', action });
  render();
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
      } else if (!state.sessionId && !state.replay) {
        showStart();
      }
      break;
    case 'event':
      onEvent(msg.event);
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
      state.names = msg.names;
      state.levels = msg.levels;
      state.ask = null;
      $('#showReasons').checked = msg.showBotReasons;
      localStorage.setItem('mahjong.session', msg.id);
      $('#log').replaceChildren();
      // 저장해 둔 생각 시간이 있으면 서버에 맞춰 달라고 하고, 없으면 서버 값을 따른다
      const saved = localStorage.getItem(DELAY_KEY);
      if (saved !== null && Number(saved) !== msg.botDelayMs) setDelay(Number(saved));
      else showDelay(msg.botDelayMs);
      break;
    }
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
        showStart();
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
    } else if (state.sessionId) send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: state.sessionId });
    // 세션이 없으면 welcome(기본 룰)을 받은 뒤 새 대국 화면을 연다
  });
  ws.addEventListener('message', (ev) => onMessage(JSON.parse(ev.data)));
  ws.addEventListener('close', () => {
    $('#status').textContent = '연결 끊김 · 재연결 중';
    $('#status').className = 'status bad';
    setTimeout(connect, 1000);
  });
}

showDelay(Number(localStorage.getItem(DELAY_KEY) ?? 1000));
$('#newGame').addEventListener('click', showStart);
connect();
