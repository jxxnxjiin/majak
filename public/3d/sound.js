/** 패가 탁자에 닿는 소리 (소리 파일 없이 짧은 잡음으로) */
let audio;

/** 브라우저 정책상 첫 클릭/키 입력 때 불러야 소리가 난다 */
export const unlockAudio = () => { audio ??= new AudioContext(); };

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
