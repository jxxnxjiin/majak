// 마작 디버그 클라이언트 (빌드 없이 그냥 브라우저 JS).
// 서버가 보내준 내 시점(view)과 할 수 있는 행동(legal)만으로 화면을 그린다.

const $ = (sel) => document.querySelector(sel);
const AVATAR = { 나: '🙂', 냥봇: '🐱', 멍봇: '🐶', 삐봇: '🤖' };
const WIND = ['東', '南', '西', '北'];
const HONOR = ['東', '南', '西', '北', '白', '發', '中'];
const SUIT_CHAR = { m: '萬', p: '筒', s: '索' };
const MELD_NAME = { chi: '치', pon: '퐁', minkan: '명깡', ankan: '안깡', kakan: '가깡' };

const state = {
  ws: null,
  sessionId: localStorage.getItem('mahjong.session'),
  seat: 0,
  names: ['나', '냥봇', '멍봇', '삐봇'],
  view: null,
  ask: null, // { legal, hints }
  riichiMode: false,
};

// ---------- 패 ----------

const kindOf = (t) => t >> 2;
const isRed = (t) => t === 16 || t === 52 || t === 88;
const suitOf = (k) => (k < 9 ? 'm' : k < 18 ? 'p' : k < 27 ? 's' : 'z');

function kindLabel(k) {
  return k >= 27 ? HONOR[k - 27] : `${(k % 9) + 1}${suitOf(k)}`;
}

/** 패 하나. opts: { small, back, side, cls } */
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
  el.title = kindLabel(k) + (isRed(t) ? ' (적도라)' : '');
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

function seatHead(v, seat) {
  const head = document.createElement('div');
  head.className = 'head';
  const name = state.names[seat];
  const windK = 27 + ((seat - v.dealer + 4) % 4);
  head.innerHTML = `<span class="avatar">${AVATAR[name] ?? '🀄'}</span><span>${name}</span>
    <span class="wind">${HONOR[windK - 27]}${seat === v.dealer ? ' · 친' : ''}</span>`;
  if (v.riichi[seat]) head.append(Object.assign(document.createElement('span'), { className: 'riichi-stick', title: '리치' }));
  const sc = document.createElement('span');
  sc.className = 'score';
  sc.textContent = v.scores[seat].toLocaleString();
  head.append(sc);
  return head;
}

function pondEl(v, seat) {
  const pond = document.createElement('div');
  pond.className = 'pond';
  const pile = v.discards[seat];
  const lastIdx = pile.length - 1;
  const ph = v.phase;
  pile.forEach((d, i) => {
    const cls = [d.calledBy !== undefined ? 'called' : '', d.tsumogiri ? 'tsumogiri' : ''];
    if (ph.kind === 'response' && ph.reason === 'discard' && ph.from === seat && i === lastIdx) cls.push('last');
    pond.append(tileEl(d.tile, { small: true, side: !!d.riichi, cls: cls.join(' ') }));
  });
  return pond;
}

function renderSeat(sec, v, seat) {
  sec.replaceChildren();
  const ph = v.phase;
  sec.classList.toggle('active', ph.kind === 'turn' && ph.seat === seat);
  sec.classList.toggle('mine', seat === state.seat);
  sec.append(seatHead(v, seat));

  if (seat !== state.seat) {
    const line = document.createElement('div');
    line.className = 'hand-line';
    const hidden = document.createElement('div');
    hidden.className = 'row';
    for (let i = 0; i < v.handSizes[seat]; i++) hidden.append(tileEl(null, { small: true, back: true }));
    const melds = document.createElement('div');
    melds.className = 'melds';
    for (const m of v.melds[seat]) melds.append(meldEl(m, seat));
    line.append(hidden, melds);
    sec.append(line, pondEl(v, seat));
    return;
  }

  // ----- 내 자리 -----
  sec.append(pondEl(v, seat));
  const line = document.createElement('div');
  line.className = 'hand-line';
  const hand = document.createElement('div');
  hand.className = 'row my-hand';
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
    const el = tileEl(t, { cls: cls.join(' ') });
    if (canClick) {
      el.addEventListener('click', () => act({ type: 'discard', tile: t, ...(state.riichiMode ? { riichi: true } : {}) }));
      el.addEventListener('mouseenter', () => showHint(kindOf(t)));
    }
    hand.append(el);
  }
  const melds = document.createElement('div');
  melds.className = 'melds';
  for (const m of v.hand.melds) melds.append(meldEl(m, seat));
  line.append(hand, melds);
  if (v.furiten) line.append(Object.assign(document.createElement('span'), { className: 'tag warn', textContent: '후리텐' }));
  sec.append(line, actionsEl(v, legal));
}

function actionsEl(v, legal) {
  const bar = document.createElement('div');
  bar.id = 'actions';
  if (!legal.length) return bar;
  const btn = (label, cls, action) => {
    const b = document.createElement('button');
    b.className = cls;
    if (typeof label === 'string') b.textContent = label;
    else b.append(...label);
    b.addEventListener('click', () => act(action));
    bar.append(b);
    return b;
  };
  const ph = v.phase;
  if (ph.kind === 'response') {
    const what = ph.reason === 'discard' ? '타패' : ph.reason === 'kakan' ? '가깡' : '안깡';
    const p = document.createElement('span');
    p.className = 'prompt';
    p.append(`${state.names[ph.from]}의 ${what} `, tileEl(ph.tile, { small: true }), ' →');
    bar.append(p);
  }
  for (const a of legal) {
    switch (a.type) {
      case 'tsumo': btn('쯔모!', 'win', a); break;
      case 'ron': btn('론!', 'win', a); break;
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
    const b = document.createElement('button');
    b.className = 'riichi' + (state.riichiMode ? ' on' : '');
    b.textContent = state.riichiMode ? '리치 취소' : '리치';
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
  const round = document.createElement('div');
  round.className = 'round';
  round.textContent = `${WIND[v.roundWind - 27]}${v.roundNumber}국`;
  const sub = document.createElement('div');
  sub.className = 'sub';
  sub.textContent = `${v.honba}본장 · 공탁 ${v.riichiSticks} · 남은 패 ${v.tilesLeft}`;
  const dora = document.createElement('div');
  dora.className = 'dora';
  dora.title = '도라 표시패';
  for (let i = 0; i < 5; i++) dora.append(tileEl(v.doraIndicators[i] ?? null, { small: true, back: i >= v.doraIndicators.length }));
  const label = document.createElement('div');
  label.className = 'sub';
  label.textContent = '도라 표시패';
  c.append(round, sub, dora, label);
}

// ---------- 힌트 (샹텐/유효패) ----------

function showHint(kind) {
  const box = $('#hint');
  const h = state.ask?.hints?.find((x) => x.kind === kind);
  if (!h) {
    box.textContent = '';
    return;
  }
  const best = state.ask.hints[0];
  const sh = h.shanten === -1 ? '화료형' : h.shanten === 0 ? '텐파이' : `${h.shanten}샹텐`;
  const good = h.shanten === best.shanten && h.ukeireCount === best.ukeireCount ? ' 👍' : '';
  box.replaceChildren(`${kindLabel(kind)} 버리면 → ${sh}, 유효패 ${h.ukeireCount}장${good}`);
  const row = document.createElement('div');
  row.className = 'row';
  for (const u of h.ukeire) {
    const chip = kindChip(u.kind);
    chip.title = `${kindLabel(u.kind)} 남은 ${u.remaining}장`;
    if (u.remaining === 0) chip.classList.add('dim');
    row.append(chip);
  }
  box.append(row);
}

// ---------- 로그 / 모달 ----------

function addLog(text) {
  const li = document.createElement('li');
  li.textContent = text;
  if (text.startsWith('──')) li.className = 'round';
  const log = $('#log');
  log.append(li);
  while (log.children.length > 300) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
}

function openModal(nodes) {
  $('#modal').replaceChildren(...nodes);
  $('#overlay').hidden = false;
}
const closeModal = () => ($('#overlay').hidden = true);

function showStart() {
  const frag = $('#startTpl').content.cloneNode(true);
  openModal([...frag.childNodes]);
  $('#modal [data-act=start]').addEventListener('click', () => {
    const length = $('#modal select[name=length]').value;
    const seed = $('#modal input[name=seed]').value.trim();
    $('#log').replaceChildren();
    send({ type: 'new', length, ...(seed ? { seed } : {}) });
    closeModal();
  });
}

function handEl(hand, winTile) {
  const row = document.createElement('div');
  row.className = 'hand-line';
  const r = document.createElement('div');
  r.className = 'row';
  // 쯔모면 화료패가 손 안에 있음 → 맨 끝으로 빼서 표시
  for (const t of [...hand.concealed].filter((x) => x !== winTile).sort((a, b) => a - b)) r.append(tileEl(t, { small: true }));
  if (winTile !== undefined) {
    const w = tileEl(winTile, { small: true, cls: 'last' });
    w.style.marginLeft = '8px';
    r.append(w);
  }
  const m = document.createElement('div');
  m.className = 'melds';
  for (const x of hand.melds) m.append(meldEl(x, 0));
  row.append(r, m);
  return row;
}

function showRoundEnd(info) {
  const nodes = [];
  const h = document.createElement('h2');
  h.textContent = info.title;
  nodes.push(h);
  for (const w of info.wins) {
    const box = document.createElement('div');
    box.className = 'win-box';
    const who = document.createElement('div');
    who.innerHTML = `<b>${AVATAR[state.names[w.winner]] ?? ''} ${state.names[w.winner]}</b> ${w.from === null ? '쯔모' : `론 ← ${state.names[w.from]}`}`;
    const yaku = document.createElement('div');
    yaku.className = 'yaku';
    for (const y of w.yaku) {
      const s = document.createElement('span');
      s.textContent = y.yakuman ? `${y.name}${y.yakuman > 1 ? ` ×${y.yakuman}` : ''}` : `${y.name} ${y.han}판`;
      yaku.append(s);
    }
    for (const [label, n] of [['도라', w.dora], ['적도라', w.aka], ['우라도라', w.ura]]) {
      if (n) yaku.append(Object.assign(document.createElement('span'), { textContent: `${label} ${n}` }));
    }
    const pts = document.createElement('div');
    pts.className = 'points';
    const isYakuman = w.yaku.some((y) => y.yakuman);
    pts.textContent = isYakuman ? w.limit : `${w.han}판 ${w.fu}부${w.limit ? ` · ${w.limit}` : ''}`;
    box.append(who, handEl(w.hand, w.tile), yaku, pts);
    if (w.uraIndicators.length) {
      const u = document.createElement('div');
      u.className = 'row';
      u.append('우라 표시패 ', ...w.uraIndicators.map((t) => tileEl(t, { small: true })));
      box.append(u);
    }
    nodes.push(box);
  }
  if (info.draw) {
    const p = document.createElement('p');
    p.textContent = info.draw;
    nodes.push(p);
    for (const th of info.tenpaiHands) {
      const lbl = document.createElement('div');
      lbl.textContent = state.names[th.seat];
      nodes.push(lbl, handEl(th.hand));
    }
  }
  const table = document.createElement('div');
  table.className = 'deltas';
  for (let s = 0; s < 4; s++) {
    const d = info.deltas[s];
    table.append(
      Object.assign(document.createElement('span'), { textContent: `${AVATAR[state.names[s]] ?? ''} ${state.names[s]}` }),
      Object.assign(document.createElement('span'), { textContent: d > 0 ? `+${d}` : d < 0 ? `${d}` : '±0', className: d > 0 ? 'plus' : d < 0 ? 'minus' : '' }),
      Object.assign(document.createElement('span'), { textContent: info.scoresAfter[s].toLocaleString() }),
    );
  }
  nodes.push(table);
  const next = document.createElement('button');
  next.className = 'primary';
  next.textContent = info.matchEnded ? '최종 결과 보기' : '다음 국';
  next.addEventListener('click', () => {
    send({ type: 'next' });
    closeModal();
  });
  nodes.push(next);
  openModal(nodes);
}

function showMatchEnd(ranking) {
  const nodes = [Object.assign(document.createElement('h2'), { textContent: '종국 🎉' })];
  const table = document.createElement('div');
  table.className = 'deltas';
  ranking.forEach((r, i) => {
    table.append(
      Object.assign(document.createElement('span'), { textContent: `${i + 1}위 ${AVATAR[r.name] ?? ''} ${r.name}` }),
      Object.assign(document.createElement('span'), { textContent: '' }),
      Object.assign(document.createElement('span'), { textContent: r.score.toLocaleString() }),
    );
  });
  const again = Object.assign(document.createElement('button'), { className: 'primary', textContent: '한 판 더' });
  again.addEventListener('click', showStart);
  nodes.push(table, again);
  openModal(nodes);
}

// ---------- 통신 ----------

function act(action) {
  if (!state.ask) return;
  state.ask = null;
  state.riichiMode = false;
  $('#hint').textContent = '';
  send({ type: 'action', action });
  render();
}

function send(msg) {
  if (state.ws?.readyState === WebSocket.OPEN) state.ws.send(JSON.stringify(msg));
}

function onMessage(msg) {
  switch (msg.type) {
    case 'session':
      state.sessionId = msg.id;
      state.seat = msg.seat;
      state.names = msg.names;
      state.ask = null;
      localStorage.setItem('mahjong.session', msg.id);
      $('#log').replaceChildren();
      break;
    case 'view':
      state.view = msg.view;
      render();
      break;
    case 'ask':
      state.ask = { legal: msg.legal, hints: msg.hints };
      state.riichiMode = false;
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
    if (state.sessionId) send({ type: 'hello', sessionId: state.sessionId });
    else showStart();
  });
  ws.addEventListener('message', (ev) => onMessage(JSON.parse(ev.data)));
  ws.addEventListener('close', () => {
    $('#status').textContent = '연결 끊김… 다시 연결 중';
    setTimeout(connect, 1000);
  });
}

$('#newGame').addEventListener('click', showStart);
connect();
