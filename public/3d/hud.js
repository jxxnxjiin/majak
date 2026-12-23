/** 3D 화면 위에 얹는 글자와 버튼 (점수판, 행동 버튼, 국 결과) */
import { faceCanvas } from './tiles.js';
import { doraKind, isRed } from './layout.js';
import { parseTiles, YAKU_GROUPS } from './yaku.js';
import { GUIDE } from './guide.js';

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

/** 좌석별 명패. [나, 오른쪽, 맞은편, 왼쪽]. 상대 것은 main.js 가 매 프레임 몸 앞으로 옮긴다 */
export const catchButtons = [0, 1, 2, 3].map(() => { const b = el('button', 'catch', el('b', '', '捕'), '잡기'); b.hidden = true; return b; });
/** 내용은 자주 새로 그리지만 잡기 버튼은 그대로 둔다. 누르는 도중에 바뀌면 클릭이 사라진다 */
const plateInfo = [0, 1, 2, 3].map(() => el('div', 'info'));
export const plates = [0, 1, 2, 3].map((rel) => el('div', `plate rel${rel}`, plateInfo[rel], catchButtons[rel]));
$('#plates').append(...plates);

export function showInfo(v, names, tenpai, peek) {
  const sticks = v.riichiSticks + v.riichi.filter(Boolean).length;
  $('#board').replaceChildren(
    el('div', 'round', el('b', '', WIND[v.roundWind - 27]), `${v.roundNumber}국`, el('small', '', `${v.honba}본장`)),
    el('div', 'dora', el('span', '', '도라'), el('span', 'tiles', ...v.doraIndicators.map((t) => kindImg(doraKind(t), 'is-dora')))),
    el('div', 'rest', el('span', '', '남은 패 ', el('b', '', v.tilesLeft)), el('span', '', '공탁 ', el('b', '', sticks))),
  );
  plates.forEach((plate, rel) => {
    const s = (v.seat + rel) % 4;
    plate.classList.toggle('turn', v.phase.kind === 'turn' && v.phase.seat === s);
    const badges = el('div', 'badges');
    if (v.riichi[s]) badges.append(el('span', 'badge riichi', '리치'));
    else if (rel === 0 && tenpai) badges.append(el('span', 'badge tenpai', '텐파이'));
    if (rel === 0 && (v.furiten || tenpai?.furiten)) badges.append(el('span', 'badge furiten', '후리텐'));
    const seen = peek?.seen.filter((x) => x.seat === s).map((x) => x.tile) ?? [];
    if (seen.length) badges.append(tileRow(seen));
    const wind = el('span', s === v.dealer ? 'wind dealer' : 'wind', WIND[(s - v.dealer + 4) % 4]);
    if (s === v.dealer) wind.title = '친';
    plateInfo[rel].replaceChildren(wind, el('span', 'name', names[s]), el('b', 'score', v.scores[s].toLocaleString()), badges);
  });
}

/** ask 가 null 이면 비움. act(행동) 은 서버로 보냄 */
export function showActions(ask, v, names, { act, riichiMode, toggleRiichi, swap, toggleSwap }) {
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
    if (swap !== null) {
      // 바꿔치기: 내줄 패 → 상대 순서로 고른다
      if (swap === 'pick') out.push(el('span', 'prompt', '상대에게 넘길 패를 고르세요'));
      else {
        out.push(el('span', 'prompt', tileImg(swap), ' 누구와 바꿀까요?'));
        for (const a of ask.legal) if (a.type === 'swap' && a.tile === swap) add('swap', a, '換', names[a.target]);
      }
      sign('pass', toggleSwap, '消', '취소');
      $('#actions').replaceChildren(...out);
      return;
    }
    if (ph.kind === 'turn' && !riichiMode) out.push(el('span', 'prompt', '내 차례 · 버릴 패를 고르세요'));
    if (ask.legal.some((a) => a.type === 'swap')) sign('swap', toggleSwap, '換', '바꿔치기');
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

const LIMIT = { mangan: '만관', haneman: '하네만', baiman: '배만', sanbaiman: '삼배만', yakuman: '역만', kazoe: '헤아림 역만' };
const worth = (x) => `${x.limit ? LIMIT[x.limit] : `${x.han}판 ${x.fu}부`} ${x.points.toLocaleString()}점`;

/** 대기패 한 줄: 패, 남은 장수, 붙는 역, 점수 */
function waitRow(w, furiten, riichiMode) {
  const ron = furiten ? null : riichiMode ? w.riichiRon : w.ron;
  const best = ron ?? (riichiMode ? w.riichiTsumo : w.tsumo);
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
  const red = selected !== null && isRed(selected);
  if (h?.tenpai) nodes = tenpaiNodes(`${red ? '적' : ''}${kindName(h.kind)} 버리면 `, (red && h.tenpaiRed) || h.tenpai, riichiMode);
  else if (h?.shanten === 0) nodes = [el('h2', '', `${kindName(h.kind)} 버리면 기다릴 패가 없음`), el('div', 'note', '기다리는 패 4장을 내가 다 써서 텐파이가 아닙니다')];
  else if (h) {
    nodes = [el('h2', '', `${kindName(h.kind)} 버리면 ${h.shanten}샹텐`), el('div', 'note', `텐파이까지 ${h.shanten}장 더 필요 · 받으면 좋은 패 ${h.ukeire.length}종 ${h.ukeireCount}장`),
      el('span', 'tiles', ...h.ukeire.map((u) => kindImg(u.kind, u.remaining ? '' : 'gone')))];
  } else if (tenpai) nodes = tenpaiNodes('현재 ', tenpai, false);
  else if (ready.length) nodes = [el('h2', '', '버리면 텐파이'), el('span', 'tiles', ...ready.map((x) => kindImg(x.kind)))];
  $('#helper').replaceChildren(...nodes);
}

/** 필살기 상태패. 훔쳐보기는 남은 횟수만큼 눈을 뜨고 있다. 알아낸 패는 명패에 붙는다 */
export function showSkill({ skill, open, peek, swapped }) {
  if (!peek) { $('#skill').replaceChildren(); return; }
  const caught = peek.caughtBy !== null;
  const left = skill === 'swap' ? Number(!swapped) : caught ? 0 : peek.peeksLeft;
  const eyes = Array.from({ length: skill === 'swap' ? 1 : 3 }, (_, i) => el('i', open && i < left ? 'eye' : 'eye shut'));
  const note = caught ? '들킴' : !open ? '후반 봉인' : left ? '' : '다 씀';
  $('#skill').className = open && left ? 'tag' : 'tag spent';
  $('#skill').title = '필살기는 12순까지만 쓸 수 있습니다';
  $('#skill').replaceChildren(...eyes, skill === 'swap' ? '바꿔치기' : '훔쳐보기', ...(note ? [el('span', '', `(${note})`)] : []));
  $('#peekBar').classList.toggle('on', peek.target !== null);
}

/** 남은 시간. clock: { at, base, bank } (ms) 또는 null. 보여 준 초가 바뀌었고 급하면 참 */
let clockText = '';
export function showClock(clock, now) {
  const box = $('#clock');
  box.hidden = !clock;
  if (!clock) { clockText = ''; return false; }
  const over = now - clock.at - clock.base;
  const base = Math.ceil(Math.max(0, -over) / 1000), bank = Math.ceil(Math.max(0, clock.bank - Math.max(0, over)) / 1000);
  const text = `${base}+${bank}`;
  if (text === clockText) return false;
  const first = clockText === '';
  clockText = text;
  const hurry = base + bank <= 5;
  box.classList.toggle('hurry', hurry);
  box.replaceChildren(...(base ? [String(base), el('small', '', ` +${bank}`)] : [String(bank)]));
  return hurry && !first;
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

function open(closable, ...nodes) {
  dialog.dataset.closable = closable ? '1' : '';
  dialog.dataset.view = '';
  dialog.replaceChildren(...nodes);
  if (!dialog.open) dialog.showModal();
}
export const closeDialog = () => dialog.close();

/** 역 목록. 판수는 멘젠 / 울었을 때 */
function yakuList() {
  const label = (y) => (typeof y.han === 'string' ? y.han : `${y.han}판`) + (y.open === 0 ? ' · 울면 안 됨' : y.open === y.han ? '' : ` · 울면 ${y.open}판`);
  const groups = YAKU_GROUPS.flatMap(([title, list]) => [el('h3', '', title), ...list.map((y) =>
    el('div', 'yaku-row', el('b', '', y.name), el('span', 'han', label(y)), el('div', '', y.text),
      ...(y.tiles ? [el('span', 'tiles', ...parseTiles(y.tiles).map((k) => kindImg(k)))] : [])))]);
  return [el('p', '', '화료하려면 역이 하나는 있어야 합니다. 도라는 점수만 올리고 역이 아닙니다.'), ...groups];
}

/** 게임 안내: 이 게임의 기능과 역을 한곳에 */
export function showGuide() {
  const pages = [...GUIDE.map(([title, rows]) => [title, () => rows.map(([name, text]) => el('div', 'guide-row', el('b', '', name), el('div', '', text)))]), ['역 목록', yakuList]];
  const body = el('div', 'guide-body'), tabs = el('div', 'tabs');
  tabs.setAttribute('role', 'tablist');
  const show = (i) => {
    [...tabs.children].forEach((t, k) => t.setAttribute('aria-selected', String(k === i)));
    body.replaceChildren(...pages[i][1]());
    dialog.scrollTop = 0;
  };
  tabs.append(...pages.map(([title], i) => { const t = button('', () => show(i), title); t.setAttribute('role', 'tab'); return t; }));
  open(true, el('h2', '', '게임 안내'), tabs, body, el('div', 'row', button('primary', closeDialog, '닫기')));
  show(0);
}

const percent = (x) => (x === null ? '-' : `${(x * 100).toFixed(1)}%`);
const LENGTH = { east: '동풍전', south: '반장전' };
export const LEVEL_NAMES = { easy: '쉬움', normal: '보통', hard: '어려움' };

/** 전적 창을 먼저 열고, 답이 오면 fillStats 가 채운다. watch(대국 id): 다시 보기 */
let watchMatch;
export function showStats(watch) {
  watchMatch = watch;
  open(true, el('h2', '', '전적'), el('div', 'stats', el('p', '', '불러오는 중…')),
    el('div', 'row', button('primary', closeDialog, '닫기')));
  dialog.dataset.view = 'stats';
}

export function fillStats(s) {
  if (!dialog.open || dialog.dataset.view !== 'stats') return; // 그 사이 국이 끝나 결과창이 떴다
  const box = $('#dialog .stats');
  if (!s) { box.replaceChildren(el('p', '', '전적을 불러올 수 없습니다. 서버에 저장소(DB)가 연결되어 있는지 확인해 주세요.')); return; }
  if (!s.matches) { box.replaceChildren(el('p', '', '아직 끝까지 친 대국이 없습니다.')); return; }
  const table = (rows) => el('table', '', ...rows.map((r) => el('tr', '', ...r.map((x) => el('td', '', x)))));
  box.replaceChildren(
    table([
      ['대국', `${s.matches}판 (${s.rounds}국)`], ['평균 순위', `${s.avgRank.toFixed(2)}위`],
      ['1 · 2 · 3 · 4위', s.ranks.map((n) => `${n}번`).join(' · ')],
      ['화료율', percent(s.winRate)], ['방총률', percent(s.dealInRate)], ['리치율', percent(s.riichiRate)], ['후로율', percent(s.callRate)],
      ['평균 화료 점수', s.avgWinPoints === null ? '-' : `${Math.round(s.avgWinPoints).toLocaleString()}점`],
    ]),
    el('h3', '', '최근 대국'),
    table(s.recent.map((m) => [new Date(m.endedAt).toLocaleDateString('ko-KR'), LENGTH[m.length], LEVEL_NAMES[m.level], `${m.rank}위`, m.score.toLocaleString(), button('small', () => watchMatch(m.id), '다시 보기')])),
  );
}

/** 처음 온 사람에게 */
export function showWelcome(learn) {
  open(true, el('h2', '', '어서 오세요'), el('p', '', '마작이 처음이라면 짧은 연습 세 판으로 시작해 보세요. 5분이면 됩니다. 나중에 메인 화면에서도 할 수 있습니다.'),
    el('div', 'row', button('primary', () => { closeDialog(); learn(); }, '연습하기'), button('', closeDialog, '마작을 할 줄 알아요')));
}

/** 연습을 다 마쳤을 때 */
export function showLearned() {
  open(true, el('h2', '', '연습을 마쳤습니다'),
    el('p', '', '마지막 판에서 4삭을 버렸다면 내가 7,700점을 잃을 뻔했습니다. 대신 냥봇이 7삭을 버려 쏘였습니다.'),
    el('p', '', '이제 난이도를 쉬움으로 두고 동풍전부터 해 보세요. 역의 종류는 게임 안내의 역 목록에 있습니다.'),
    el('div', 'row', button('primary', closeDialog, '좋아요')));
}

/** 하던 판을 버리고 새로 시작할지 */
export function confirmNew(go) {
  open(true, el('h2', '', '새로 시작할까요?'), el('p', '', '하던 판은 사라지고 전적에도 남지 않습니다.'),
    el('div', 'row', button('', closeDialog, '취소'), button('primary', () => { closeDialog(); go(); }, '새로 시작')));
}

/** 로그인 / 회원 가입 창. submit('login' | 'register', 아이디, 비밀번호) */
export function showLogin(submit) {
  const id = el('input'), password = el('input'), note = el('p', 'minus');
  Object.assign(id, { name: 'username', autocomplete: 'username', maxLength: 16, required: true, autocapitalize: 'none', spellcheck: false });
  Object.assign(password, { name: 'password', type: 'password', autocomplete: 'current-password', maxLength: 128, required: true });
  note.id = 'loginNote';
  note.setAttribute('role', 'alert');
  const join = button('', () => {}, '회원 가입'), enter = button('primary', () => {}, '로그인'), cancel = button('', closeDialog, '취소');
  cancel.type = 'button';
  // 엔터는 첫 번째 제출 버튼을 누른 것과 같다: 로그인이 먼저 오게 둔다
  const form = el('form', '', el('label', '', '아이디', id), el('label', '', '비밀번호', password), note, el('div', 'row', enter, join, cancel));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    note.textContent = '';
    submit(e.submitter === join ? 'register' : 'login', id.value, password.value);
  });
  open(true, el('h2', '', '로그인'), el('p', '', '가입하면 다른 기기에서도 전적과 하던 판이 이어집니다. 지금까지의 전적도 그대로 가져갑니다.'), form,
    el('p', 'fine', '아이디는 영어 소문자·숫자 4~16자, 비밀번호는 8자 이상'));
  dialog.dataset.view = 'login';
  id.focus();
}
export const loginOpen = () => dialog.open && dialog.dataset.view === 'login';
export const loginFailed = (text) => { document.getElementById('loginNote').textContent = text; };

const signed = (d) => `${d > 0 ? '+' : ''}${d.toLocaleString()}`;
const tone = (d) => (d > 0 ? 'plus' : d < 0 ? 'minus' : '');

/** 점수표: 이 대국에서 지난 국마다 점수가 어떻게 움직였나 */
export function showScores(rounds, names, me) {
  const cells = (cls, first, rest) => el('tr', cls, el('td', '', first), ...rest);
  const mine = (s) => (s === me ? 'mine' : '');
  const body = rounds.length ? [el('table', 'scores',
    cells('', '', names.map((n, s) => el('td', mine(s), n))),
    ...rounds.map((r) => cells('', r.title, r.deltas.map((d, s) => el('td', `${mine(s)} ${tone(d)}`, d ? signed(d) : '·')))),
    cells('total', '지금', rounds.at(-1).scoresAfter.map((x, s) => el('td', mine(s), x.toLocaleString()))))]
    : [el('p', '', '아직 끝난 국이 없습니다.')];
  open(true, el('h2', '', '점수표'), ...body, el('div', 'row', button('primary', closeDialog, '닫기')));
}

export function showServerFull(retry) {
  open(false, el('h2', '', '빈자리가 없습니다'), el('p', '', '지금은 손님이 가득 찼습니다. 잠시 뒤 다시 시도해 주세요.'),
    el('div', 'row', button('primary', retry, '다시 시도')));
}

export function showLoadFailed(retry) {
  open(false, el('h2', '', '하던 판을 불러오지 못했습니다'), el('p', '', '판은 지워지지 않았습니다. 잠시 뒤 다시 시도해 주세요.'),
    el('div', 'row', button('primary', retry, '다시 시도')));
}

export function showTakenOver(resume) {
  open(false, el('h2', '', '다른 창에서 이어 하는 중'), el('p', '', '이 대국은 나중에 연 창으로 옮겨 갔습니다.'),
    el('div', 'row', button('primary', resume, '여기서 계속')));
}

function handRow(hand, winTile) {
  const rest = hand.concealed.filter((t) => t !== winTile).sort((a, b) => a - b);
  const row = tileRow(rest);
  for (const m of hand.melds) row.append(el('span', 'gap'), tileRow(m.tiles));
  if (winTile !== undefined) row.append(el('span', 'gap'), tileImg(winTile));
  return row;
}

/** 자리(나 기준)별 얼굴 그림. main.js 가 채운다 */
export const faces = [];

function winBox(w, names, doraIndicators, me) {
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
    el('div', 'points', el('b', '', w.points.toLocaleString()), '점',
      el('small', '', isYakuman ? w.limit : `${w.han}판 ${w.fu}부${w.limit ? ` ${w.limit}` : ''}`)));
  const doraTiles = (ids) => el('span', 'tiles', ...ids.map((t) => kindImg(doraKind(t), 'is-dora')));
  const doraRow = el('div', 'row-left', '도라 ', doraTiles(doraIndicators));
  if (w.uraIndicators.length) doraRow.append('뒷도라 ', doraTiles(w.uraIndicators));
  box.append(doraRow);
  return box;
}

export function showRoundEnd(info, names, me, doraIndicators, next, nextLabel = info.matchEnded ? '최종 결과' : '다음 국') {
  const table = el('table', '', ...names.map((name, s) => {
    const d = info.deltas[s];
    return el('tr', s === me ? 'me' : '', el('td', '', name), el('td', tone(d), signed(d)),
      el('td', '', info.scoresAfter[s].toLocaleString()));
  }));
  open(false, el('h2', '', info.title), ...info.wins.map((w) => winBox(w, names, doraIndicators, me)), ...(info.draw ? [el('p', '', info.draw)] : []),
    ...(info.caughtBy === null ? [] : [el('p', 'minus', `훔쳐보다 ${names[info.caughtBy]}에게 들켜 벌점 1000점 (아래 점수에 포함)`)]),
    ...info.accused.map((a) => el('p', a.right ? 'plus' : 'minus', a.right ? `${names[a.seat]}의 속임수를 잡아 1000점 (아래 점수에 포함)` : `${names[a.seat]}을 잘못 지목해 벌점 1000점 (아래 점수에 포함)`)),
    ...(info.missed.length ? [el('p', '', `놓친 속임수: ${info.missed.map((s) => names[s]).join(', ')}이 몰래 패를 바꿔치기했다`)] : []),
    table, el('div', 'row', button('primary', () => { closeDialog(); next(); }, nextLabel)));
}

export function showMatchEnd(ranking, home) {
  open(false, el('h2', '', '종국'),
    el('table', '', ...ranking.map((r, i) => el('tr', '', el('td', '', `${i + 1}위  ${r.name}`), el('td', '', r.score.toLocaleString())))),
    el('div', 'row', button('primary', home, '메인으로')));
}
