/** 3D 화면 위에 얹는 글자와 버튼 (점수판, 행동 버튼, 국 결과) */
import { faceCanvas } from './tiles.js';

const $ = (sel) => document.querySelector(sel);
const WIND = ['東', '南', '西', '北'];
const SUIT = ['만', '통', '삭'];

function el(tag, cls, ...children) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...children);
  return e;
}
const button = (cls, onClick, ...children) => {
  const b = el('button', cls, ...children);
  b.addEventListener('click', onClick);
  return b;
};

export const kindName = (k) => (k >= 27 ? '東南西北白發中'[k - 27] : `${(k % 9) + 1}${SUIT[Math.floor(k / 9)]}`);

function tileImg(id, cls = '') {
  const c = faceCanvas(id);
  c.className = `t ${cls}`;
  c.title = kindName(id >> 2);
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', c.title);
  return c;
}
const kindImg = (k, cls) => tileImg(k * 4 + 1, cls); // copy 1 = 적도라가 아닌 것
const tileRow = (ids) => el('span', 'tiles', ...ids.map((id) => tileImg(id)));

export function showInfo(v, names) {
  const order = [0, 1, 2, 3].map((i) => (v.seat + i) % 4);
  const sticks = v.riichiSticks + v.riichi.filter(Boolean).length;
  $('#info').replaceChildren(
    el('h1', '', `${WIND[v.roundWind - 27]}${v.roundNumber}국 ${v.honba}본장`),
    el('div', 'sub', `남은 패 ${v.tilesLeft} · 리치봉 ${sticks}`),
    el('div', '', '도라 표시 ', tileRow(v.doraIndicators)),
    ...order.map((s) => {
      const row = el('div', v.phase.kind === 'turn' && v.phase.seat === s ? 'player turn' : 'player',
        el('span', '', WIND[(s - v.dealer + 4) % 4]), el('span', '', names[s]));
      if (v.riichi[s]) row.append(el('span', 'badge', '리치'));
      if (s === v.seat && v.furiten) row.append(el('span', 'badge', '후리텐'));
      row.append(el('b', '', v.scores[s].toLocaleString()));
      return row;
    }),
  );
}

/** ask 가 null 이면 비움. act(행동) 은 서버로 보냄 */
export function showActions(ask, v, names, { act, riichiMode, toggleRiichi }) {
  const out = [];
  if (ask) {
    const ph = v.phase;
    if (ph.kind === 'response') out.push(el('span', 'prompt', `${names[ph.from]}의 패 `, tileImg(ph.tile)));
    const add = (cls, a, ...label) => out.push(button(cls, () => act(a), ...label));
    for (const a of ask.legal) {
      switch (a.type) {
        case 'tsumo': add('win', a, '쯔모'); break;
        case 'ron': add('win', a, '론'); break;
        case 'chi': add('', a, '치 ', tileRow(a.tiles)); break;
        case 'pon': add('', a, '퐁 ', tileRow(a.tiles)); break;
        case 'minkan': add('', a, '깡'); break;
        case 'ankan': add('', a, '안깡 ', kindImg(a.kind)); break;
        case 'kakan': add('', a, '가깡 ', tileImg(a.tile)); break;
        case 'kyuushu': add('', a, '구종구패 (유국)'); break;
        case 'pass': add('', a, '넘기기'); break;
      }
    }
    if (ask.legal.some((a) => a.riichi)) {
      out.push(button(riichiMode ? 'on' : 'win', toggleRiichi, riichiMode ? '리치 취소' : '리치'));
      if (riichiMode) out.push(el('span', 'prompt', '올라온 패 중에서 버릴 패를 고르세요'));
    }
  }
  $('#actions').replaceChildren(...out);
}

/** 고른 패를 버렸을 때의 샹텐과 유효패 (서버가 계산해 줌) */
export function showHint(h) {
  if (!h) { $('#hint').replaceChildren(); return; }
  const state = h.shanten < 0 ? '화료형' : h.shanten === 0 ? '텐파이, 대기' : `${h.shanten}샹텐, 유효패`;
  $('#hint').replaceChildren(`${kindName(h.kind)} 버리면 ${state} `,
    el('span', 'tiles', ...h.ukeire.map((u) => kindImg(u.kind, u.remaining ? '' : 'gone'))), ` ${h.ukeireCount}장`);
}

let shoutTimer;
export function shout(text) {
  const s = $('#shout');
  s.textContent = text;
  s.classList.add('show');
  clearTimeout(shoutTimer);
  shoutTimer = setTimeout(() => s.classList.remove('show'), 1300);
}

// ---------- 창 ----------

const dialog = $('#dialog');
// 국 결과를 Esc 로 닫으면 다음 국으로 넘어갈 방법이 없어지므로 막음
dialog.addEventListener('cancel', (e) => { if (!dialog.dataset.closable) e.preventDefault(); });

function open(closable, ...nodes) {
  dialog.dataset.closable = closable ? '1' : '';
  dialog.replaceChildren(...nodes);
  if (!dialog.open) dialog.showModal();
}
export const closeDialog = () => dialog.close();

export function showStart(start, closable) {
  const pick = (length) => () => { closeDialog(); start(length); };
  const row = el('div', 'row', button('', pick('east'), '동풍전 (짧게)'), button('primary', pick('south'), '반장전'));
  if (closable) row.prepend(button('', closeDialog, '취소'));
  open(closable, el('h2', '', '뒷골목 마작'), el('p', '', closable ? '진행 중인 대국은 사라집니다.' : '자리에 앉으시겠습니까?'), row);
}

function handRow(hand, winTile) {
  const rest = hand.concealed.filter((t) => t !== winTile).sort((a, b) => a - b);
  const row = tileRow(rest);
  for (const m of hand.melds) row.append(el('span', 'gap'), tileRow(m.tiles));
  if (winTile !== undefined) row.append(el('span', 'gap'), tileImg(winTile));
  return row;
}

function winBox(w, names) {
  const yaku = w.yaku.map((y) => (y.yakuman ? y.name : `${y.name} ${y.han}판`));
  for (const [label, n] of [['도라', w.dora], ['적도라', w.aka], ['우라도라', w.ura]]) if (n) yaku.push(`${label} ${n}`);
  const isYakuman = w.yaku.some((y) => y.yakuman);
  const box = el('div', 'win-box',
    el('div', '', w.from === null ? `${names[w.winner]} 쯔모` : `${names[w.winner]} 론 (방총 ${names[w.from]})`),
    handRow(w.hand, w.tile),
    el('div', 'yaku', yaku.join(' · ')),
    el('div', 'points', isYakuman ? w.limit : `${w.han}판 ${w.fu}부${w.limit ? ` ${w.limit}` : ''}`));
  if (w.uraIndicators.length) box.append('우라도라 표시 ', tileRow(w.uraIndicators));
  return box;
}

export function showRoundEnd(info, names, next) {
  const table = el('table', '', ...names.map((name, s) => {
    const d = info.deltas[s];
    return el('tr', '', el('td', '', name), el('td', d > 0 ? 'plus' : d < 0 ? 'minus' : '', d > 0 ? `+${d}` : `${d}`),
      el('td', '', info.scoresAfter[s].toLocaleString()));
  }));
  open(false, el('h2', '', info.title), ...info.wins.map((w) => winBox(w, names)), ...(info.draw ? [el('p', '', info.draw)] : []),
    table, el('div', 'row', button('primary', () => { closeDialog(); next(); }, info.matchEnded ? '최종 결과' : '다음 국')));
}

export function showMatchEnd(ranking, again) {
  open(false, el('h2', '', '종국'),
    el('table', '', ...ranking.map((r, i) => el('tr', '', el('td', '', `${i + 1}위 ${r.name}`), el('td', '', r.score.toLocaleString())))),
    el('div', 'row', button('primary', again, '한 판 더')));
}
