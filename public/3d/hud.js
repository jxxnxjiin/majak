/** 3D 화면 위에 얹는 글자와 버튼 (점수판, 행동 버튼, 국 결과) */
import { faceCanvas } from './tiles.js';
import { doraKind } from './layout.js';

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

export function showInfo(v, names, tenpai) {
  const order = [0, 1, 2, 3].map((i) => (v.seat + i) % 4);
  const sticks = v.riichiSticks + v.riichi.filter(Boolean).length;
  $('#info').replaceChildren(
    el('h1', '', `${WIND[v.roundWind - 27]}${v.roundNumber}국 ${v.honba}본장`),
    el('span', 'sub', `남은 패 ${v.tilesLeft} · 리치봉 ${sticks}`),
    el('span', 'dora', '표시패 ', tileRow(v.doraIndicators), ' → 도라 ', el('span', 'tiles', ...v.doraIndicators.map((t) => kindImg(doraKind(t), 'is-dora')))),
    ...order.map((s) => {
      const row = el('span', v.phase.kind === 'turn' && v.phase.seat === s ? 'player turn' : 'player',
        el('span', s === v.dealer ? 'dealer' : '', WIND[(s - v.dealer + 4) % 4]), el('span', '', names[s]));
      if (v.riichi[s]) row.append(el('span', 'badge riichi', '리치'));
      else if (s === v.seat && tenpai) row.append(el('span', 'badge tenpai', '텐파이'));
      if (s === v.seat && (v.furiten || tenpai?.furiten)) row.append(el('span', 'badge furiten', '후리텐'));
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
    if (ph.kind === 'response') out.push(el('span', 'prompt', `${names[ph.from]}의 `, tileImg(ph.tile)));
    const add = (cls, a, ...label) => out.push(button(cls, () => act(a), ...label));
    for (const a of ask.legal) {
      switch (a.type) {
        case 'tsumo': add('win', a, '쯔모'); break;
        case 'ron': add('win', a, '론'); break;
        case 'chi': add('chi', a, '치 ', tileRow(a.tiles)); break;
        case 'pon': add('pon', a, '퐁 ', tileRow(a.tiles)); break;
        case 'minkan': add('kan', a, '깡'); break;
        case 'ankan': add('kan', a, '안깡 ', kindImg(a.kind)); break;
        case 'kakan': add('kan', a, '가깡 ', tileImg(a.tile)); break;
        case 'kyuushu': add('', a, '구종구패 (유국)'); break;
        case 'pass': add('', a, '넘기기'); break;
      }
    }
    if (ask.legal.some((a) => a.riichi)) {
      if (riichiMode) out.push(el('span', 'prompt', '올라온 패 중에서 버릴 패를 고르세요'));
      out.push(button(riichiMode ? '' : 'riichi', toggleRiichi, riichiMode ? '리치 취소' : '리치'));
    }
  }
  $('#actions').replaceChildren(...out);
}

const LIMIT = { mangan: '만관', haneman: '하네만', baiman: '배만', sanbaiman: '삼배만', yakuman: '역만', kazoe: '헤아림 역만' };
const worth = (x) => `${x.limit ? LIMIT[x.limit] : `${x.han}판 ${x.fu}부`} ${x.points.toLocaleString()}점`;

/** 대기패 한 줄: 패, 남은 장수, 붙는 역, 점수 */
function waitRow(w, furiten, riichiMode) {
  const ron = riichiMode ? w.riichiRon : w.ron;
  const best = ron ?? w.tsumo;
  const yaku = best ? [...best.yaku, ...(best.dora ? [`도라 ${best.dora}`] : [])].join(' · ') : '역 없음';
  const row = el('div', w.remaining ? 'wait' : 'wait gone', kindImg(w.kind),
    el('span', 'left', `${w.remaining}장`),
    el('span', '', el('div', 'yaku', yaku), el('div', 'worth', best ? `${ron ? '론' : '쯔모'} ${worth(best)}` : '화료할 수 없음')));
  if (!ron && !furiten) row.append(el('span', 'badge furiten', w.riichiRon ? '론은 리치해야' : '론 불가'));
  return row;
}

function tenpaiNodes(title, t, riichiMode) {
  const total = t.waits.reduce((n, w) => n + w.remaining, 0);
  const nodes = [el('h2', '', title, el('span', 'badge tenpai', `텐파이 · ${t.waits.length}종 ${total}장`))];
  if (t.furiten) nodes.push(el('div', 'warn', '후리텐: 론은 안 되고 쯔모로만 날 수 있음'));
  return [...nodes, ...t.waits.map((w) => waitRow(w, t.furiten, riichiMode)), el('div', 'note', '일발·뒷도라 등은 뺀 최소 점수')];
}

/** 손 도움말: 고른 패를 버렸을 때, 또는 지금 손의 대기 */
export function showHelper({ ask, selected, tenpai, riichiMode }) {
  const hints = ask?.hints ?? [];
  const h = selected === null ? null : hints.find((x) => x.kind === selected >> 2);
  const ready = hints.filter((x) => x.tenpai);
  let nodes = [];
  if (h?.tenpai) nodes = tenpaiNodes(`${kindName(h.kind)} 버리면 `, h.tenpai, riichiMode);
  else if (h) {
    nodes = [el('h2', '', `${kindName(h.kind)} 버리면 ${h.shanten}샹텐`), el('div', 'note', `받으면 좋은 패 ${h.ukeire.length}종 ${h.ukeireCount}장`),
      el('span', 'tiles', ...h.ukeire.map((u) => kindImg(u.kind, u.remaining ? '' : 'gone')))];
  } else if (tenpai) nodes = tenpaiNodes('현재 ', tenpai, false);
  else if (ready.length) nodes = [el('h2', '', '버리면 텐파이'), el('span', 'tiles', ...ready.map((x) => kindImg(x.kind)))];
  $('#helper').replaceChildren(...nodes);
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

function winBox(w, names, doraIndicators) {
  const yaku = w.yaku.map((y) => (y.yakuman ? y.name : `${y.name} ${y.han}판`));
  for (const [label, n] of [['도라', w.dora], ['적도라', w.aka], ['뒷도라', w.ura]]) if (n) yaku.push(`${label} ${n}`);
  const isYakuman = w.yaku.some((y) => y.yakuman);
  const box = el('div', 'win-box',
    el('div', '', w.from === null ? `${names[w.winner]} 쯔모` : `${names[w.winner]} 론 (방총 ${names[w.from]})`),
    handRow(w.hand, w.tile),
    el('div', 'yaku', yaku.join(' · ')),
    el('div', 'points', `${isYakuman ? w.limit : `${w.han}판 ${w.fu}부${w.limit ? ` ${w.limit}` : ''}`} · ${w.points.toLocaleString()}점`));
  const doraTiles = (ids) => el('span', 'tiles', ...ids.map((t) => kindImg(doraKind(t), 'is-dora')));
  const doraRow = el('div', 'row-left', '도라 ', doraTiles(doraIndicators));
  if (w.uraIndicators.length) doraRow.append('뒷도라 ', doraTiles(w.uraIndicators));
  box.append(doraRow);
  return box;
}

export function showRoundEnd(info, names, doraIndicators, next) {
  const table = el('table', '', ...names.map((name, s) => {
    const d = info.deltas[s];
    return el('tr', '', el('td', '', name), el('td', d > 0 ? 'plus' : d < 0 ? 'minus' : '', d > 0 ? `+${d}` : `${d}`),
      el('td', '', info.scoresAfter[s].toLocaleString()));
  }));
  open(false, el('h2', '', info.title), ...info.wins.map((w) => winBox(w, names, doraIndicators)), ...(info.draw ? [el('p', '', info.draw)] : []),
    table, el('div', 'row', button('primary', () => { closeDialog(); next(); }, info.matchEnded ? '최종 결과' : '다음 국')));
}

export function showMatchEnd(ranking, again) {
  open(false, el('h2', '', '종국'),
    el('table', '', ...ranking.map((r, i) => el('tr', '', el('td', '', `${i + 1}위 ${r.name}`), el('td', '', r.score.toLocaleString())))),
    el('div', 'row', button('primary', again, '한 판 더')));
}
