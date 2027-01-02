import * as THREE from 'three';
import { relOf } from './layout.js';
import { createTableView } from './tableView.js';
import { createEffects } from './effects.js';
import { createRiichiSticks, createRoom, stickPosition } from './room.js';
import { CAST, portraitOf, SEATED } from './characters/index.js';
import { createCharacter, EYE, prepareFigures } from './characters/rig.js';
import * as hud from './hud.js';

export async function createStage({ quality, theme, calmMotion, me, zoom }) {
  let watchUntil = 0;
  let view,
    turn = null,
    pulse = 0,
    cut = null;
  const high = quality === 'high';
  const renderer = new THREE.WebGLRenderer({ antialias: high });
  renderer.shadowMap.enabled = high;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // 그림자는 두 장에 한 번 이하로만 새로 그린다 (아래 매 프레임)
  renderer.debug.checkShaderErrors = new URLSearchParams(location.search).has('debug'); // 켜 두면 셰이더마다 멈춰서 확인한다
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '3D 마작 탁자');

  const scene = new THREE.Scene();
  /** 세로 시야각. 폭이 좁은 화면에서는 넓혀서 내 손패 14장이 항상 다 보이게 한다 */
  const homeFov = () => 2 * THREE.MathUtils.radToDeg(Math.atan(Math.max(0.61, 0.86 / (innerWidth / innerHeight))));
  const camera = new THREE.PerspectiveCamera(homeFov(), 1, 0.1, 60);
  camera.rotation.order = 'YXZ';
  const HOME = { yaw: 0, pitch: -0.44 };
  const PEEK = { yaw: 0, pitch: -1 }; // 탁자 위로 몸을 숙여 버림패를 내려다본다
  const look = { ...HOME }; // 바라보려는 방향
  const targetCamera = camera.clone();
  const lookNow = { ...HOME }; // 실제 방향 (부드럽게 따라감)

  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = homeFov();
    camera.updateProjectionMatrix();
    // 폭이 좁을 때 손패를 더 줄이지 않고 옆자리 얼굴이 보이도록 조금 뒤에 앉힌다.
    const setback = THREE.MathUtils.clamp((1.75 - camera.aspect) * 2.5, 0, 1.35);
    for (const b of bots) if (b.seat !== 2) b.root.position.z = -setback;
  }
  await prepareFigures(SEATED.map((id) => CAST[id]));

  const myFace = portraitOf(me.animal);

  renderer.setPixelRatio(Math.min(devicePixelRatio, high ? 2 : 1));

  const updateRoom = createRoom(scene, { theme, quality });
  const setRiichiSticks = createRiichiSticks(scene);
  setRiichiSticks([]);
  /** 사람은 동물보다 몸이 작아 크게 앉힌다. 맞은편은 멀어서 더 크게. 옆자리는 더 키우면 눈이 왼쪽 위 정보판에 가린다. 순서는 bots 와 같다 */
  const PERSON_SIZE = [1.15, 1.75, 1.15];
  const bots = SEATED.map((id, i) => createCharacter(CAST[id], i + 1, undefined, CAST[id].figure ? PERSON_SIZE[i] : 1)); // bots[rel - 1]
  bots.forEach((b) => scene.add(b.root));
  addEventListener('resize', resize);
  resize();
  const effects = createEffects(scene);
  const table = createTableView(scene, {
    quality,
    theme,
    onDraw(rel, point, pickup) {
      const bot = bots[rel - 1];
      bot?.reach(point, bot.id === 'myomyo' ? 2 * pickup : .42);
    },
    onMeld(rel, point, arrival) {
      const bot = bots[rel - 1];
      if (bot?.id === 'myomyo') bot.reach(point, 2 * arrival);
    },
    onDiscard(rel, point, riichi, arrival) {
      const bot = bots[rel - 1];
      if (bot?.id === 'myomyo') bot.reach(point, 2 * arrival, riichi && stickPosition(rel));
      else bot?.reach(point, .75);
      for (const b of bots) b.watch(point);
      watchUntil = performance.now() + 510;
    },
    onLand(spot, point) {
      if (spot.riichi && !calmMotion.matches && view?.phase.kind !== 'ended') {
        pulse = 1;
        effects.land(spot, point);
      }
    },
  });

  // 첫 화면에서 탁자와 패의 셰이더를 미리 준비한다.
  setRiichiSticks([true, true, true, true]);
  await renderer.compileAsync(scene, camera).catch(() => {});
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
  setRiichiSticks([]);

  const ray = new THREE.Raycaster();
  /** 마우스 아래에 있는 물체의 번호. 없으면 -1 */
  function hit(e, objects) {
    ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera);
    const found = ray.intersectObjects(objects, true)[0]?.object;
    return objects.findIndex((o) => {
      let p = found;
      while (p && p !== o) p = p.parent;
      return !!p;
    });
  }

  function observe(bot) {
    const d = bot.headPosition().sub(camera.position);
    Object.assign(look, { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) - 0.12 });
  }

  const platePoint = new THREE.Vector3();
  const helper = document.getElementById('helper');
  function placePlates() {
    if (!view) return;
    const panel = helper.getBoundingClientRect();
    for (const b of bots) {
      const plate = hud.plates[b.seat];
      platePoint.copy(b.headPosition());
      const aside = b.seat === 2;
      platePoint.y -= (aside ? 0.9 : 1.6) * b.size;
      if (aside) platePoint.x -= (camera.aspect < 1 ? 0.75 : 1.9) * b.size;
      platePoint.project(camera);
      const w = plate.offsetWidth / 2 + 8;
      let x = THREE.MathUtils.clamp(((platePoint.x + 1) / 2) * innerWidth - (aside ? w : 0), w, innerWidth - w);
      const h = plate.offsetHeight / 2 + 6;
      let y = Math.max(h, ((1 - platePoint.y) / 2) * innerHeight);
      if (panel.height && !aside && x - w < panel.right && y + h > panel.top) {
        y = panel.top - h;
        if (b.seat === 3) x = w;
      }
      plate.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      plate.style.visibility = platePoint.z < 1 && Math.abs(platePoint.x) < 1.25 ? '' : 'hidden';
    }
  }

  let shake = 0; // 탁자를 내리친 뒤 화면이 흔들리는 정도 (1 → 0)
  let last = performance.now(),
    frame = 0;

  /**
   * 느린 기기에서는 그림자를 덜 자주 그린다 (두 장에 한 번 → 네 장 → 여덟 장).
   * 해상도는 낮추지 않는다. 남이 버린 패를 알아볼 수 없게 된다. 1초 평균이 두 번 이어서 초당 40장을 밑돌 때만 바꾼다.
   */
  const pace = { sum: 0, count: 0, slow: 0, shadow: 2 };
  function keepPace(ms) {
    if (ms > 250) return; // 다른 탭에 다녀온 것
    pace.sum += ms;
    pace.count++;
    if (pace.sum < 1000) return;
    pace.slow = pace.sum / pace.count > 25 ? pace.slow + 1 : 0;
    pace.sum = pace.count = 0;
    if (pace.slow < 2 || pace.shadow >= 8) return;
    pace.slow = 0;
    pace.shadow *= 2;
  }
  renderer.setAnimationLoop((now) => {
    if (document.hidden || (!high && now - last < 32)) return;
    keepPace(now - last);
    const elapsed = Math.max(0, (now - last) / 1000),
      dt = Math.min(0.05, elapsed),
      t = now / 1000;
    last = now;
    table.update(elapsed);
    if (calmMotion.matches) effects.reset();
    else effects.update(Math.min(elapsed, 0.1));
    pulse = Math.max(0, pulse - elapsed * 1.35);
    updateRoom(calmMotion.matches ? 0 : t, { turn, riichi: pulse });
    if (watchUntil && now > watchUntil) {
      watchUntil = 0;
      for (const b of bots) b.watch(turn && b.seat !== turn ? bots[turn - 1].headPosition() : null);
    }
    // 묘묘가 패를 짚는 시각은 패 이동에 쓴 경과 시간과 맞춘다.
    bots.forEach((b) => b.update(calmMotion.matches ? 0 : t, dt, b.id === 'myomyo' ? elapsed : dt));
    const f = 1 - Math.exp(-dt * 11);
    lookNow.yaw += (look.yaw - lookNow.yaw) * f;
    lookNow.pitch += (look.pitch - lookNow.pitch) * f;
    camera.rotation.set(lookNow.pitch, lookNow.yaw, 0);
    shake = calmMotion.matches ? 0 : Math.max(0, shake - dt * 2.2);
    if (document.body.dataset.mode === 'lobby')
      camera.position.set(calmMotion.matches ? 0 : Math.sin(t * 0.16) * 1.6, 4.4, 9.6); // 문가에서 탁자를 바라본다
    else {
      // 낮은 자리에서는 버림패 윗면이 납작하게 보인다. 아래를 볼수록 몸을 탁자 위로 숙인다.
      const lean = THREE.MathUtils.smoothstep(-lookNow.pitch, 0.55, 0.95);
      camera.position.set(
        EYE.x + Math.sin(t * 71) * 0.06 * shake ** 2,
        EYE.y + 2.4 * lean + Math.sin(t * 1.3) * 0.012 + Math.sin(t * 97) * 0.09 * shake ** 2,
        EYE.z - 1.6 * lean,
      );
    }
    if (calmMotion.matches) cut = null;
    if (cut) {
      const u = (now - cut.start) / cut.duration;
      if (u >= 1) cut = null;
      else {
        const weight = Math.sin(Math.PI * Math.max(0, u)) ** 2;
        const head = bots[cut.rel - 1]?.headPosition();
        if (head) {
          targetCamera.position.copy(camera.position);
          targetCamera.lookAt(head);
          camera.quaternion.slerp(targetCamera.quaternion, weight);
        }
        camera.zoom = zoom * (1 + weight * (cut.yakuman ? 1.4 : 0.65));
      }
    }
    if (!cut) camera.zoom = zoom;
    camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = high && frame++ % pace.shadow === 0;
    renderer.render(scene, camera);
    placePlates();
    if (view) {
      platePoint.set(0, 0.04, 0).project(camera);
      hud.positionCenter(
        ((platePoint.x + 1) * innerWidth) / 2,
        ((1 - platePoint.y) * innerHeight) / 2,
        ((innerHeight * camera.zoom) / Math.tan((camera.fov * Math.PI) / 360)) * 0.085,
        cut || platePoint.z > 1,
      );
    }
  });

  return {
    canvas,
    myFace,
    look,
    home: HOME,
    peek: PEEK,
    zoom(value) {
      zoom = value;
    },
    observe,
    botAt: (e) =>
      bots[
        hit(
          e,
          bots.map((b) => b.root),
        )
      ],
    tileAt(e) {
      const hand = table.myHand();
      return hand[
        hit(
          e,
          hand.map((t) => t.mesh),
        )
      ]?.spot.id;
    },
    sync(placements, opts, next) {
      view = next;
      const active = view.phase.kind === 'turn' ? relOf(view.phase.seat, view.seat) : null;
      if (active !== turn) {
        turn = active;
        if (!watchUntil) watchUntil = 1;
      }
      const won = view.phase.kind === 'ended' && view.phase.result.type === 'win' ? view.phase.result.wins : [];
      for (const b of bots) {
        const isMe = (s) => s !== null && relOf(s, view.seat) === b.seat;
        b.mood(won.some((w) => isMe(w.winner)) ? 'happy' : won.some((w) => isMe(w.from)) ? 'sad' : null);
      }
      setRiichiSticks([0, 1, 2, 3].map((rel) => view.riichi[(view.seat + rel) % 4]));

      table.sync(placements, opts);
    },
    react(rel, kind) {
      bots[rel - 1]?.react(kind);
      if (kind === 'call' || kind === 'riichi') for (const b of bots) if (b.seat !== rel) b.react('surprise');
    },
    win(rel, tsumo, yakuman) {
      effects.win(rel, tsumo, yakuman);
      bots[rel - 1]?.react(tsumo ? 'tsumo' : 'ron');
      if (!tsumo) shake = 1;
      if (!cut || yakuman) cut = { rel, yakuman, start: performance.now(), duration: yakuman ? 1450 : 980 };
    },
    reset() {
      view = cut = turn = null;
      pulse = shake = watchUntil = 0;
      effects.reset();
      table.sync([], { snap: true });
      setRiichiSticks([]);
      for (const b of bots) {
        b.mood(null);
        b.watch(null);
        b.react(null);
      }
      Object.assign(look, HOME);
    },
  };
}
