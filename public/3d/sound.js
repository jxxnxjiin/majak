/** 소리. 음악까지 파일 없이 전부 그 자리에서 만든다 (저작권 걱정이 없고 내려받을 것도 없다) */
let audio, sfx, music;
const volume = { sound: 0.8, music: 0.4 };

/** 브라우저 정책상 첫 클릭/키 입력 때 불러야 소리가 난다. ctx 는 테스트용 */
export function unlockAudio(ctx) {
  if (audio) return;
  audio = ctx ?? new AudioContext();
  const out = new DynamicsCompressorNode(audio, { threshold: -14, ratio: 5 }); // 소리가 겹쳐도 찢어지지 않게
  out.connect(audio.destination);
  sfx = new GainNode(audio, { gain: volume.sound });
  music = new GainNode(audio, { gain: volume.music * 0.5 });
  sfx.connect(out);
  music.connect(out);
  if (ctx) return;
  playMusic();
  setInterval(playMusic, 500);
  // 다른 탭을 보는 동안에는 조용히
  document.addEventListener('visibilitychange', () => (document.hidden ? audio.suspend() : audio.resume()));
}

/** kind: 'sound' 효과음과 목소리 / 'music' 배경 음악. 0~1 */
export function setVolume(kind, value) {
  volume[kind] = value;
  if (!audio) return;
  if (kind === 'sound') sfx.gain.value = value;
  else music.gain.value = value * 0.5;
}

let noise;
/** 짧은 잡음 하나 */
function hiss({ at = audio.currentTime, seconds, type = 'bandpass', frequency, Q = 1, gain, to = sfx }) {
  if (!noise) {
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const src = new AudioBufferSourceNode(audio, { buffer: noise }), amp = new GainNode(audio, { gain });
  amp.gain.setValueAtTime(gain, at);
  amp.gain.exponentialRampToValueAtTime(0.001, at + seconds);
  src.connect(new BiquadFilterNode(audio, { type, frequency, Q })).connect(amp).connect(to);
  src.start(at, Math.random() * 0.5, seconds);
}

/** 음 하나: 주파수가 pitches 를 차례로 지나며 seconds 동안 사라진다 */
function tone(pitches, seconds, gain, { type = 'sine', at = audio.currentTime, to = sfx, attack = 0.004 } = {}) {
  const osc = new OscillatorNode(audio, { type, frequency: pitches[0] }), amp = new GainNode(audio, { gain: 0 });
  osc.frequency.setValueAtTime(pitches[0], at);
  pitches.slice(1).forEach((f, i) => osc.frequency.exponentialRampToValueAtTime(f, at + (seconds * (i + 1)) / (pitches.length - 1)));
  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(gain, at + attack);
  amp.gain.exponentialRampToValueAtTime(0.001, at + seconds);
  osc.connect(amp).connect(to);
  osc.start(at);
  osc.stop(at + seconds);
}
/** 아직 소리를 켤 수 없으면 아무 일도 하지 않는다 */
const ready = (play) => (...args) => { if (audio) play(...args); };
const melody = (notes, gap, seconds, gain, type) => notes.forEach((f, i) => tone([f], seconds, gain, { type, at: audio.currentTime + i * gap }));

/** 패가 탁자에 닿는 소리 */
export const clack = ready(() => { hiss({ seconds: 0.05, frequency: 1700 + Math.random() * 600, gain: 3.2 }); tone([420, 260], 0.05, 0.45); });
/** 버튼 */
export const click = ready(() => tone([720, 520], 0.05, 0.4, { type: 'triangle' }));
/** 내 차례 */
export const chime = ready(() => melody([880, 1174.7], 0.09, 0.3, 0.13));
/** 울기: 북 한 번 */
export const drum = ready(() => tone([170, 48], 0.32, 0.9));
/** 탁자를 내리치는 소리: 론, 현장 잡기 */
export const slam = ready(() => { tone([120, 32], 0.5, 1); clack(); });
/** 화료: 징. 어긋난 배음이 겹쳐야 쇳소리가 난다 */
export const gong = ready(() => [1, 1.48, 2.09, 2.74, 3.76].forEach((m, i) => tone([98 * m, 96 * m], 2.6 - i * 0.35, 0.3 / (i + 1))));
/** 내가 화료했다 / 내가 쏘였다 */
export const cheer = ready(() => melody([523.3, 659.3, 784, 1046.5, 1318.5], 0.1, 0.5, 0.2, 'triangle'));
export const sigh = ready(() => melody([392, 349.2, 311.1, 233.1], 0.2, 0.45, 0.17, 'triangle'));
/** 시간이 얼마 안 남았을 때 */
export const tick = ready(() => tone([1150, 900], 0.05, 0.4, { type: 'square' }));

/** 외치기 전에 나는 소리: 야옹, 요요가 돌다가 손에 잡히는 소리, 연화의 현 퉁기는 소리 (나는 없음) */
const CRIES = [
  () => {},
  () => { tone([520, 980, 860, 430], 0.42, 0.2, { type: 'triangle', attack: 0.05 }); tone([1040, 1960, 1720, 860], 0.4, 0.05, { type: 'sawtooth', attack: 0.05 }); },
  () => { tone([300, 620, 340], 0.34, 0.13, { type: 'triangle', attack: 0.05 }); hiss({ seconds: 0.3, frequency: 2400, Q: 3, gain: 0.5 }); tone([1500, 900], 0.06, 0.3, { at: audio.currentTime + 0.32 }); },
  () => [587.3, 880].forEach((f, i) => { const at = audio.currentTime + i * 0.09; tone([f * 1.02, f], 0.5, 0.26, { type: 'triangle', at }); tone([f * 2], 0.22, 0.07, { type: 'sawtooth', at }); }),
];
export const cry = ready((rel) => CRIES[rel]());

/** 목소리 높이: 나, 냥봇, 요요, 연화 */
const PITCH = [1, 1.6, 1.35, 1.15];
/** 울음소리 다음에, 브라우저에 있는 한국어 목소리로 외친다. 목소리가 없으면 울음소리만 */
export function say(text, rel) {
  if (!audio || !volume.sound) return;
  cry(rel);
  const voice = globalThis.speechSynthesis?.getVoices().find((v) => v.lang.startsWith('ko'));
  if (!voice) return;
  const u = new SpeechSynthesisUtterance(text);
  Object.assign(u, { voice, lang: 'ko-KR', pitch: PITCH[rel], rate: 1.25, volume: volume.sound });
  speechSynthesis.cancel(); // 밀린 외침은 버린다
  setTimeout(() => speechSynthesis.speak(u), rel ? 260 : 0);
}

// ---------- 배경 음악: 뒷골목의 느린 재즈. 8마디를 되풀이한다 ----------

const EIGHTH = 0.34, AHEAD = 1.6;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
/** 마디마다 [베이스 네 음, 화음] */
const BARS = [
  [[45, 52, 57, 55], [60, 64, 67]], [[50, 57, 53, 52], [60, 65, 69]], [[43, 50, 47, 45], [59, 65, 69]], [[48, 55, 52, 47], [59, 64, 67]],
  [[41, 48, 45, 43], [57, 60, 64]], [[47, 53, 50, 47], [57, 62, 65]], [[40, 47, 44, 40], [56, 62, 65]], [[45, 52, 48, 44], [60, 64, 71]],
];
/** 가락: 8분음표마다 하나. 0 은 쉼 */
const TUNE = [
  76, 0, 0, 74, 72, 0, 69, 0, 0, 0, 74, 0, 77, 76, 74, 0, 71, 0, 0, 74, 0, 71, 67, 0, 72, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 69, 72, 76, 0, 79, 0, 77, 0, 74, 0, 71, 0, 0, 0, 68, 0, 71, 74, 0, 77, 76, 0, 72, 0, 69, 0, 0, 0, 0, 0,
];
let beat = 0, beatAt = 0;

/** until 까지 울릴 음을 미리 예약한다 */
export function playMusic(until = audio.currentTime + AHEAD) {
  if (audio.state === 'suspended' && !(audio instanceof OfflineAudioContext)) return;
  if (beatAt < audio.currentTime) beatAt = audio.currentTime + 0.1;
  for (; beatAt < until; beatAt += EIGHTH, beat = (beat + 1) % TUNE.length) {
    const [bass, chord] = BARS[beat >> 3], swing = beat % 2 ? EIGHTH * 0.3 : 0, at = beatAt + swing, to = music;
    if (beat % 2 === 0) tone([hz(bass[(beat % 8) / 2])], 0.6, 0.55, { type: 'triangle', at, to });
    if (beat % 8 === 0 || beat % 8 === 5) for (const n of chord) tone([hz(n)], beat % 8 ? 0.5 : 1.5, 0.1, { at, to, attack: 0.02 });
    if (TUNE[beat]) { tone([hz(TUNE[beat])], 0.9, 0.17, { type: 'triangle', at, to }); tone([hz(TUNE[beat] + 12)], 0.35, 0.05, { at, to }); }
    hiss({ at, seconds: beat % 4 === 2 ? 0.16 : 0.05, type: 'highpass', frequency: 6500, gain: beat % 4 === 2 ? 0.09 : 0.04, to });
  }
}
