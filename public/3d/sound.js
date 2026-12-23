/** 소리. 파일 없이 전부 그 자리에서 만든다 */
let audio;

/** 브라우저 정책상 첫 클릭/키 입력 때 불러야 소리가 난다 */
export const unlockAudio = () => { audio ??= new AudioContext(); };

/** 패가 탁자에 닿는 소리 */
export function clack() {
  if (!audio) return;
  const len = audio.sampleRate * 0.05;
  const buf = audio.createBuffer(1, len, audio.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 8;
  const src = new AudioBufferSourceNode(audio, { buffer: buf });
  const filter = new BiquadFilterNode(audio, { type: 'bandpass', frequency: 1700 + Math.random() * 600, Q: 1.2 });
  src.connect(filter).connect(new GainNode(audio, { gain: 1.4 })).connect(audio.destination);
  src.start();
}

/** 음 하나: 주파수가 from 에서 to 로 미끄러지며 seconds 동안 사라진다 */
function tone(from, to, seconds, gain, type = 'sine') {
  if (!audio) return;
  const t = audio.currentTime;
  const osc = new OscillatorNode(audio, { type, frequency: from }), amp = new GainNode(audio, { gain });
  osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
  amp.gain.exponentialRampToValueAtTime(0.001, t + seconds);
  osc.connect(amp).connect(audio.destination);
  osc.start(t);
  osc.stop(t + seconds);
}

/** 울기: 북 한 번 */
export const drum = () => tone(170, 48, 0.32, 0.9);
/** 탁자를 내리치는 소리: 론, 현장 잡기 */
export const slam = () => { tone(120, 32, 0.5, 1); clack(); };
/** 화료: 징. 어긋난 배음이 겹쳐야 쇳소리가 난다 */
export const gong = () => [1, 1.48, 2.09, 2.74, 3.76].forEach((m, i) => tone(98 * m, 96 * m, 2.6 - i * 0.35, 0.3 / (i + 1)));
/** 시간이 얼마 안 남았을 때 */
export const tick = () => tone(1150, 900, 0.05, 0.22, 'square');

/** 목소리 높이: 나, 냥봇, 멍봇, 삐봇 */
const PITCH = [1, 1.6, 0.6, 1.25];
/** 브라우저에 있는 한국어 목소리로 외친다. 없으면 조용히 지나간다 */
export function say(text, rel) {
  const voice = globalThis.speechSynthesis?.getVoices().find((v) => v.lang.startsWith('ko'));
  if (!voice || !audio) return;
  const u = new SpeechSynthesisUtterance(text);
  Object.assign(u, { voice, lang: 'ko-KR', pitch: PITCH[rel], rate: 1.25 });
  speechSynthesis.cancel(); // 밀린 외침은 버린다
  speechSynthesis.speak(u);
}
