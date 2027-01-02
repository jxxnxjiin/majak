/** 3D 화면은 기본 클라이언트와 다른 대국을 기억한다. */
const PROTOCOL_VERSION = 2;
const KEY = 'majak3d.v2.session';
export const sessionId = () => localStorage.getItem(KEY);

export function connect({ onMessage, onStatus }) {
  let socket;
  const send = (msg) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
  };
  function open() {
    socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    socket.addEventListener('message', ({ data }) => {
      const msg = JSON.parse(data);
      if (msg.type === 'welcome') {
        if (msg.protocolVersion !== PROTOCOL_VERSION) {
          onStatus(false, '서버와 3D 화면의 버전이 다릅니다.');
          return;
        }
        onStatus(true);
      }
      if (msg.type === 'session') localStorage.setItem(KEY, msg.id);
      if (msg.type === 'matchEnd' || (msg.type === 'error' && msg.message === 'no-session')) localStorage.removeItem(KEY);
      onMessage(msg);
    });
    socket.addEventListener('close', () => {
      onStatus(false);
      setTimeout(open, 1000);
    });
  }
  open();
  return {
    start: (length, level) => send({ type: 'new', protocolVersion: PROTOCOL_VERSION, length, bots: [level, level, level] }),
    resume: () => send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, sessionId: sessionId() }),
    act: (action) => send({ type: 'action', action }),
    next: () => send({ type: 'next' }),
  };
}
