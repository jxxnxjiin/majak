/** 서버와의 WebSocket. 끊기면 다시 붙고, 저장해 둔 세션이 있으면 이어서 친다 */
const KEY = 'majak3d.session'; // 2D 디버그 화면과는 다른 대국

export function connect({ onMessage, onStatus, onNoSession }) {
  let ws, takenOver = false; // 다른 창에 넘긴 뒤에는 다시 붙지 않는다. 붙으면 그 창의 판을 도로 뺏는다
  const send = (msg) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg)); };
  const open = () => {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.addEventListener('open', () => {
      onStatus(true);
      const sessionId = localStorage.getItem(KEY);
      if (sessionId) send({ type: 'hello', sessionId });
      else onNoSession();
    });
    ws.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === 'session') localStorage.setItem(KEY, msg.id);
      if (msg.type === 'error' && msg.message === 'taken-over') takenOver = true;
      if (msg.type === 'error' && msg.message === 'no-session') {
        localStorage.removeItem(KEY);
        onNoSession();
      } else onMessage(msg);
    });
    ws.addEventListener('close', () => { if (takenOver) return; onStatus(false); setTimeout(open, 1000); });
  };
  open();
  return send;
}
