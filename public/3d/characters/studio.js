import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createRoom } from '../room.js';
import { defOf } from './index.js';
import { createCharacter, drawPortraits, EYE, prepareFigures } from './rig.js';

export { prepareFigures };

export function createStudio(quality) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.shadowMap.enabled = quality === 'high';
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene(),
    updateRoom = createRoom(scene, { quality });
  const lamp = new THREE.PointLight(0xfff0dd, 14, 8); // 꾸밀 때 얼굴이 잘 보이게
  lamp.position.set(-1.6, 3.2, -2.4);
  scene.add(lamp);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60),
    controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enablePan: false, minDistance: 2, maxDistance: 11 });
  function look(kind) {
    const far = Math.max(1, 0.95 / (innerWidth > 760 ? (innerWidth - 400) / innerHeight : innerWidth / (innerHeight * 0.44)));
    controls.target.set(0, kind === 'body' ? 1.5 : 2.05, -5.6);
    if (kind === 'game') camera.position.copy(EYE);
    else if (kind === 'back') camera.position.set(1.4, 2.8, -9.2);
    else camera.position.set(0, 2.5, -5.6 + (kind === 'body' ? 5.2 : 4.1) * far);
    controls.update();
  }
  function resize() {
    const wide = innerWidth > 760;
    renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 2 : 1));
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    // 고르는 판에 가려지지 않게 화면 중심을 옮긴다. 폰에서는 위쪽 44% 에 맞춰 그린다
    if (wide) camera.setViewOffset(innerWidth, innerHeight, 200, 0, innerWidth, innerHeight);
    else {
      const h = innerHeight * 0.44;
      camera.aspect = innerWidth / h;
      camera.setViewOffset(innerWidth, h, 0, 0, innerWidth, innerHeight);
    }
  }
  addEventListener('resize', resize);
  resize();
  look('face');

  let bot;
  const clock = new THREE.Clock();
  function seat(me) {
    if (bot) {
      scene.remove(bot.root);
      bot.dispose();
    }
    bot = createCharacter(defOf(me), 2, 0);
    scene.add(bot.root);
    bot.update(clock.elapsedTime, 1); // 고개를 바로 제자리로
  }
  const small = new THREE.WebGLRenderer({ antialias: true }); // 단추 그림용
  const actions = [
    ['얼굴', () => look('face')],
    ['전신', () => look('body')],
    ['뒤', () => look('back')],
    ['게임 시점', () => look('game')],
    [
      '보통',
      () => {
        bot.react(null);
        bot.mood(null);
        bot.gaze = 'away';
        bot.tell = false;
      },
    ],
    ['기쁨', () => bot.mood('happy')],
    ['시무룩', () => bot.mood('sad')],
    [
      '노려보기',
      () => {
        bot.mood(null);
        bot.gaze = 'watching';
      },
    ],
    ['리치', () => bot.react('riichi')],
    ['놀람', () => bot.react('surprise')],
    ['긴장', () => bot.react('call')],
    ['론', () => bot.react('ron')],
    ['쯔모', () => bot.react('tsumo')],
    [
      '버릇',
      () => {
        bot.tell = !bot.tell;
      },
    ],
    ['패 버리기', () => bot.reach(new THREE.Vector3(0, 0.1, 0), 0.75)],
    ['속임수', () => bot.move('cheat', 3)],
    ['딴짓', () => bot.move('fidget', 3)],
  ];
  return {
    seat,
    actions,
    portrait: (def) => drawPortraits(small, [def], 144)[def.id],
    start(next) {
      renderer.setAnimationLoop(() => {
        const dt = Math.min(clock.getDelta(), 0.1),
          t = clock.elapsedTime;
        updateRoom(t);
        bot.update(t, dt);
        renderer.render(scene, camera);
        next();
      });
    },
  };
}
