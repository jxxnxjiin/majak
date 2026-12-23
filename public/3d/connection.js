/**
 * 서버와의 WebSocket. 끊기면 다시 붙는다. 붙은 뒤 무엇을 할지는 onOpen 이 정한다.
 * 서버에 보내는 메시지의 모양과 내 신원(대국 id, 전적의 주인)은 이 파일만 안다.
 */
const KEY = 'majak3d.session'; // 2D 디버그 화면과는 다른 대국
const PLAYER = 'majak3d.player';
/** 전적의 주인. 첫 대국 때 서버가 정해 준다 */
export const playerId = () => localStorage.getItem(PLAYER) ?? undefined;

/** 하던 판의 id */
export const sessionId = () => localStorage.getItem(KEY) ?? undefined;
export const forgetSession = () => localStorage.removeItem(KEY);
/** 로그인: 이 회원의 전적과 하던 판으로 바꾼다. 로그아웃이면 null */
export function becomePlayer(account) {
  const set = (key, value) => (value ? localStorage.setItem(key, value) : localStorage.removeItem(key));
  set(PLAYER, account?.playerId);
  if (!account || account.sessionId !== sessionId()) localStorage.removeItem('majak3d.where');
  set(KEY, account?.sessionId);
}

export function connect({ onMessage, onStatus, onOpen }) {
  let ws, takenOver = false; // 다른 창에 넘긴 뒤에는 다시 붙지 않는다. 붙으면 그 창의 판을 도로 뺏는다
  const send = (msg) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg)); };
  const open = () => {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.addEventListener('open', () => {
      onStatus(true);
      onOpen();
    });
    ws.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === 'session') {
        localStorage.setItem(KEY, msg.id);
        localStorage.setItem(PLAYER, msg.playerId);
      }
      if (msg.type === 'error' && msg.message === 'taken-over') takenOver = true;
      if (msg.type === 'error' && msg.message === 'no-session') forgetSession();
      onMessage(msg);
    });
    ws.addEventListener('close', () => { if (takenOver) return; onStatus(false); setTimeout(open, 1000); });
  };
  open();
  return {
    /** 대국 중의 행동 (action, next, peek, peekStop, accuse). 첫판 연습도 같은 모양을 받는다 */
    turn: send,
    /** 하던 판에 다시 붙는다 */
    resume: () => send({ type: 'hello', sessionId: sessionId() }),
    /** options: length, skill, level, seed */
    start: (options) => send({ type: 'new', ...options, playerId: playerId(), sessionId: sessionId() }),
    leave: () => send({ type: 'leave' }),
    /** options: timeLimit, botDelayMs */
    config: (options) => send({ type: 'config', ...options }),
    tutorial: () => send({ type: 'tutorial' }),
    me: () => { if (playerId()) send({ type: 'me', playerId: playerId() }); },
    stats: () => send({ type: 'stats', playerId: playerId() }),
    watch: (matchId, round) => send({ type: 'replay', playerId: playerId(), matchId, round }),
    rename: (name) => send({ type: 'rename', playerId: playerId(), name }),
    /** type: login 또는 register */
    signIn: (type, loginId, password, name) => send({ type, loginId, password, name, playerId: playerId() }),
  };
}
