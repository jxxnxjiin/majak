/** 3D 화면 위에 얹는 글자와 버튼 (점수판, 행동 버튼, 국 결과) */
import { faceCanvas } from './faces.js';
import { doraKind, isRed } from './layout.js';

const $ = (sel) => document.querySelector(sel);
const WIND = ['東', '南', '西', '北'];
const SUIT = ['만', '통', '삭'];

export function el(tag, cls, ...children) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...children);
  return e;
}
export const button = (cls, onClick, ...children) => {
  const b = el('button', cls, ...children);
  b.addEventListener('click', onClick);
  return b;
};

const kindName = (k) => (k >= 27 ? '東南西北白發中'[k - 27] : `${(k % 9) + 1}${SUIT[Math.floor(k / 9)]}`);

function tileImg(id, cls = '') {
  // 원본(192x264)을 CSS 로 한 번에 줄이면 가는 획(一)이 사라져서, 두 배 크기로 곱게 줄여 둔다
  const c = document.createElement('canvas');
  c.width = 48; c.height = 66;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(faceCanvas(id), 0, 0, 48, 66);
  c.className = `t ${cls}`;
  c.title = kindName(id >> 2);
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', c.title);
  return c;
}
const kindImg = (k, cls) => tileImg(k * 4 + 1, cls); // copy 1 = 적도라가 아닌 것
const tileRow = (ids) => el('span', 'tiles', ...ids.map((id) => tileImg(id)));

/** 좌석별 명패. [나, 오른쪽, 맞은편, 왼쪽]. 상대 것은 main.js 가 매 프레임 몸 앞으로 옮긴다 */
export const plates = [0, 1, 2, 3].map((rel) => el('div', `plate rel${rel}`));
$('#plates').append(...plates);

export function showInfo(v, names, tenpai) {
  const sticks = v.riichiSticks + v.riichi.filter(Boolean).length;
  $('#board').replaceChildren(
    el('div', 'round', el('b', '', WIND[v.roundWind - 27]), `${v.roundNumber}국`, el('small', '', `${v.honba}본장`)),
    el('div', 'dora', el('span', '', '도라'), el('span', 'tiles', ...v.doraIndicators.map((t) => kindImg(doraKind(t), 'is-dora')))),
    el('div', 'rest', el('span', '', '남은 패 ', el('b', '', v.tilesLeft)), el('span', '', '공탁 ', el('b', '', sticks))),
  );
  const center = $('#centerScore');
  center.replaceChildren(el('b', '', WIND[v.roundWind - 27] + v.roundNumber),
    ...plates.map((_, rel) => {
      const seat = (v.seat + rel) % 4;
      return el('span', v.phase.seat === seat ? 'active' : '', String(v.scores[seat]));
    }));
  plates.forEach((plate, rel) => {
    const s = (v.seat + rel) % 4;
    plate.classList.toggle('turn', v.phase.kind === 'turn' && v.phase.seat === s);
    const badges = el('div', 'badges');
    if (v.riichi[s]) badges.append(el('span', 'badge riichi', '리치'));
    if (rel === 0 && tenpai) badges.append(el('span', 'badge tenpai', '텐파이'));
    if (rel === 0 && v.furiten) badges.append(el('span', 'badge furiten', '후리텐'));
    const wind = el('span', s === v.dealer ? 'wind dealer' : 'wind', WIND[(s - v.dealer + 4) % 4]);
    if (s === v.dealer) wind.title = '친';
    plate.replaceChildren(wind, el('span', 'name', names[s]), el('b', 'score', v.scores[s].toLocaleString()), badges);
  });
}

/** ask 가 null 이면 비움. act(행동) 은 서버로 보냄 */
export function showActions(ask, v, names, { act, riichiMode, toggleRiichi }) {
  const out = [];
  if (ask) {
    const ph = v.phase;
    if (ph.kind === 'response') out.push(el('span', 'prompt', `${names[ph.from]}의 `, tileImg(ph.tile)));
    // 네온 간판: 큰 글자 뒤에 한자가 흐리게 깔린다
    const sign = (cls, onClick, hanja, label, ...tiles) => {
      const ghost = el('span', 'ghost', hanja);
      ghost.setAttribute('aria-hidden', 'true');
      out.push(button(`sign ${cls}`, onClick, ghost, el('span', 'label', label), ...tiles));
    };
    const add = (cls, a, ...rest) => sign(cls, () => act(a), ...rest);
    if (!riichiMode && ask.legal.some((a) => a.type === 'discard' && !a.riichi)) out.push(el('span', 'prompt', '내 차례 · 버릴 패를 고르세요'));
    for (const a of ask.legal) {
      switch (a.type) {
        case 'tsumo': add('win', a, '自摸', '쯔모'); break;
        case 'ron': add('win', a, '榮', '론'); break;
        case 'chi': add('chi', a, '吃', '치', tileRow(a.tiles)); break;
        case 'pon': add('pon', a, '碰', '퐁', tileRow(a.tiles)); break;
        case 'minkan': add('kan', a, '槓', '깡'); break;
        case 'ankan': add('kan', a, '槓', '안깡', kindImg(a.kind)); break;
        case 'kakan': add('kan', a, '槓', '가깡', tileImg(a.tile)); break;
        case 'kyuushu': add('pass', a, '流', '구종구패'); break;
        case 'pass': add('pass', a, '過', '넘기기'); break;
      }
    }
    if (ask.legal.some((a) => a.riichi)) {
      if (riichiMode) out.push(el('span', 'prompt', '올라온 패 중에서 버릴 패를 고르세요'));
      sign(riichiMode ? 'pass' : 'riichi', toggleRiichi, riichiMode ? '消' : '立直', riichiMode ? '취소' : '리치');
    }
  }
  $('#actions').replaceChildren(...out);
}

export function showHelper(help) {
  const box = $('#helper');
  if (!help) { box.replaceChildren(); return; }
  const { discard, red, ready, waiting, useful, shanten, declaring, furiten } = help;
  const rows = [];
  const total = (list) => list.reduce((n, w) => n + w.remaining, 0);
  const title = discard === null ? '현재' : `${red ? '적' : ''}${kindName(discard >> 2)} 버리면`;
  if (waiting.length) {
    rows.push(el('h2', '', `${title} ${declaring ? '리치' : '텐파이'}`, el('small', '', `${waiting.length}종 · ${total(waiting)}장`)));
    if (furiten) rows.push(el('div', 'warn', '후리텐 · 론 불가'));
    const score = (points) => points ? points.toLocaleString() : '—';
    const table = el('table', '', el('tr', '', ...['대기', '남은 패', '론', '쯔모'].map((t) => el('th', '', t))));
    for (const w of waiting) {
      table.append(el('tr', w.remaining ? '' : 'gone', el('td', '', kindImg(w.kind)), el('td', '', `${w.remaining}장`),
        el('td', '', score(w.ron)), el('td', '', score(w.tsumo))));
    }
    rows.push(table, el('small', '', '예상 · 본장·공탁·일발·뒷도라 제외'));
  } else if (discard !== null && shanten !== undefined) {
    rows.push(el('h2', '', `${title} ${shanten ? shanten + '샹텐' : '대기 없음'}`),
      el('small', '', `유효패 ${useful.length}종 · ${total(useful)}장`),
      el('span', 'tiles', ...useful.map((u) => kindImg(u.kind, u.remaining ? '' : 'gone'))));
  }
  if (discard === null && ready.length) rows.push(el('div', 'ready', '버리면 텐파이', el('span', 'tiles', ...ready.map((k) => kindImg(k)))));
  box.replaceChildren(...rows);
}

export function showPracticeEnd(home) {
  open(false, el('h2', '', '쯔모 성공'), el('p', '', '리치 후 기다리던 8만을 직접 뽑아 화료했습니다.'),
    el('div', 'row', button('primary', home, '연습 마치기')));
}

let shoutTimer;
export function shout(text) {
  const s = $('#shout');
  s.replaceChildren(el('span', '', text));
  s.classList.add('show');
  clearTimeout(shoutTimer);
  shoutTimer = setTimeout(() => s.classList.remove('show'), 1300);
}

// ---------- 창 ----------

const dialog = $('#dialog');
// 국 결과를 Esc 로 닫으면 다음 국으로 넘어갈 방법이 없어지므로 막음
dialog.addEventListener('cancel', (e) => { if (!dialog.dataset.closable) e.preventDefault(); });
// 크롬은 Esc 를 거듭 누르면 막아도 닫는다. 버튼으로 닫은 게 아니면 다시 연다
dialog.addEventListener('close', () => { if (!dialog.dataset.closable) dialog.showModal(); });

function open(closable, ...nodes) {
  dialog.dataset.closable = closable ? '1' : '';
  dialog.replaceChildren(...nodes);
  if (!dialog.open) dialog.showModal();
}
export const closeDialog = () => { dialog.dataset.closable = '1'; dialog.close(); };
export { open as showDialog };

/** 하던 판을 버리고 새로 시작할지 */
export function confirmNew(go) {
  open(true, el('h2', '', '새로 시작할까요?'), el('p', '', '새 판을 시작하면 여기에서 하던 판을 이어갈 수 없습니다.'),
    el('div', 'row', button('', closeDialog, '취소'), button('primary', () => { closeDialog(); go(); }, '새로 시작')));
}

const signed = (d) => `${d > 0 ? '+' : ''}${d.toLocaleString()}`;
const tone = (d) => (d > 0 ? 'plus' : d < 0 ? 'minus' : '');

function handRow(hand, winTile) {
  const rest = hand.concealed.filter((t) => t !== winTile).sort((a, b) => a - b);
  const row = tileRow(rest);
  for (const m of hand.melds) row.append(el('span', 'gap'), tileRow(m.tiles));
  if (winTile !== undefined) row.append(el('span', 'gap'), tileImg(winTile));
  return row;
}

function winBox(w, names, doraIndicators, me, faces) {
  const face = el('img', 'portrait');
  face.src = faces[(w.winner - me + 4) % 4];
  face.alt = '';
  const yaku = w.yaku.map((y) => (y.yakuman ? y.name : `${y.name} ${y.han}판`));
  for (const [label, n] of [['도라', w.dora], ['적도라', w.aka], ['뒷도라', w.ura]]) if (n) yaku.push(`${label} ${n}`);
  const isYakuman = w.yaku.some((y) => y.yakuman);
  const box = el('div', 'win-box',
    el('div', 'winner', face, el('span', 'seal', w.from === null ? '自摸' : '榮'), el('b', '', names[w.winner]),
      w.from === null ? '쯔모' : `론 · ${names[w.from]} 방총`),
    handRow(w.hand, w.tile),
    el('div', 'yaku', yaku.join(' · ')),
    el('div', 'points', el('b', '', isYakuman ? w.limit : `${w.han}판 ${w.fu}부`),
      ...(!isYakuman && w.limit ? [el('small', '', w.limit)] : [])));
  const doraTiles = (ids) => el('span', 'tiles', ...ids.map((t) => kindImg(doraKind(t), 'is-dora')));
  const doraRow = el('div', 'row-left', '도라 ', doraTiles(doraIndicators));
  if (w.uraIndicators.length) doraRow.append('뒷도라 ', doraTiles(w.uraIndicators));
  box.append(doraRow);
  return box;
}

export function showRoundEnd(info, names, me, doraIndicators, faces, next) {
  const table = el('table', '', ...names.map((name, s) => {
    const d = info.deltas[s];
    return el('tr', s === me ? 'me' : '', el('td', '', name), el('td', tone(d), signed(d)),
      el('td', '', info.scoresAfter[s].toLocaleString()));
  }));
  open(false, el('h2', '', info.title), ...info.wins.map((w) => winBox(w, names, doraIndicators, me, faces)), ...(info.draw ? [el('p', '', info.draw)] : []),
    table, el('div', 'row', button('primary', () => { closeDialog(); next(); }, info.matchEnded ? '최종 결과' : '다음 국')));
}

export function showMatchEnd(ranking, home) {
  open(false, el('h2', '', '종국'),
    el('table', '', ...ranking.map((r, i) => el('tr', '', el('td', '', `${i + 1}위  ${r.name}`), el('td', '', r.score.toLocaleString())))),
    el('div', 'row', button('primary', home, '메인으로')));
}

export function positionCenter(x, y, width, hide = false) {
  const center = $('#centerScore');
  center.hidden = !!hide;
  if (!hide) center.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) scale(${Math.min(1.25, width / 116)})`;
}

export function preview(id) {
  const box = $('#preview');
  if (id === null) box.replaceChildren();
  else box.replaceChildren(tileImg(id), (isRed(id) ? '적' : '') + kindName(id >> 2));
}

export function winFlash(tsumo, yakuman) {
  const shade = $('#vignette');
  shade.getAnimations().forEach((a) => a.cancel());
  const color = yakuman ? '#ffca42' : tsumo ? '#70efff' : '#fa3218';
  shade.animate([{ boxShadow: `inset 0 0 14vw ${color}`, backdropFilter: tsumo ? 'none' : 'blur(2px)' },
    { boxShadow: 'inset 0 0 0 transparent', backdropFilter: 'none' }], { duration: yakuman ? 1300 : tsumo ? 680 : 360, easing: 'ease-out' });
  if (yakuman) shout('역만  役満');
}
