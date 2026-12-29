/** 뒷골목 도박장: 방, 탁자, 조명, 연기 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TABLE = 4.15; // 탁자 반 폭
const FLOOR = -3.4;

function canvasTexture(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 새로고침해도 탁자와 벽의 무늬가 그대로 남는다.
let seed = 142;
function grain() {
  seed = seed * 16807 % 2147483647;
  return seed / 2147483647;
}

const brick = canvasTexture(256, 256, (g) => {
  g.fillStyle = '#17110e'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 8; y++) for (let x = -1; x < 4; x++) {
    g.fillStyle = `hsl(${12 + grain() * 8} 28% ${15 + grain() * 8}%)`;
    g.fillRect(x * 64 + (y % 2) * 32 + 2, y * 32 + 2, 60, 28);
  }
});
brick.wrapS = brick.wrapT = THREE.RepeatWrapping;
brick.repeat.set(5, 2.5);

const felt = canvasTexture(1024, 1024, (g) => {
  const fibers = canvasTexture(256, 256, (f) => {
    f.fillStyle = '#125049'; f.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 30000; i++) {
      f.fillStyle = grain() < 0.55 ? '#011b2244' : '#95c9ab1e';
      f.fillRect(grain() * 256, grain() * 256, 1 + grain() * 2, 1);
    }
  });
  g.fillStyle = g.createPattern(fibers.image, 'repeat');
  g.fillRect(0, 0, 1024, 1024);
  // 난간 안쪽의 접촉 그림자와 금실 테두리
  const edge = g.createLinearGradient(0, -512, 0, -488);
  edge.addColorStop(0, '#010a09ce'); edge.addColorStop(1, '#010a0900');
  g.strokeStyle = '#c7b27077'; g.lineWidth = 2;
  g.strokeRect(22, 22, 980, 980);
  g.translate(512, 512);
  for (let i = 0; i < 4; i++) {
    g.fillStyle = edge; g.fillRect(-512, -512, 1024, 24);
    g.rotate(Math.PI / 2);
  }
  // 네 자리에서 같은 모양으로 보이는 매화 문양. 리치봉 안쪽에만 찍는다.
  g.fillStyle = '#092c2a'; g.strokeStyle = '#bea566'; g.lineWidth = 3;
  g.beginPath(); g.arc(0, 0, 82, 0, Math.PI * 2); g.fill(); g.stroke();
  g.lineWidth = 1.5;
  g.beginPath(); g.arc(0, 0, 73, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#b8a36d';
  for (let i = 0; i < 4; i++) {
    g.beginPath(); g.moveTo(0, -68); g.lineTo(-6, -54); g.lineTo(6, -54); g.fill();
    g.beginPath(); g.ellipse(0, -28, 13, 20, 0, 0, Math.PI * 2); g.stroke();
    g.rotate(Math.PI / 2);
  }
  g.beginPath(); g.arc(0, 0, 6, 0, Math.PI * 2); g.fill();
});
felt.anisotropy = 4;

const walnut = canvasTexture(1024, 128, (g) => {
  g.fillStyle = '#6e3821'; g.fillRect(0, 0, 1024, 128);
  for (let i = 0; i < 260; i++) {
    const y = grain() * 128;
    g.strokeStyle = grain() < 0.6 ? '#220a0577' : '#e58e492f';
    g.lineWidth = 0.4 + grain() * 2;
    g.beginPath(); g.moveTo(0, y);
    g.bezierCurveTo(320, y + grain() * 15, 720, y - grain() * 18, 1024, y);
    g.stroke();
  }
});

const smokeTex = canvasTexture(128, 128, (g) => {
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgb(255 235 205 / .5)'); r.addColorStop(1, 'rgb(255 235 205 / 0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
});

/** 리치한 사람 앞에 놓이는 천점봉. set([rel 별 리치 여부]) */
export function createRiichiSticks(scene) {
  const white = new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 0.3 });
  const dot = new THREE.MeshBasicMaterial({ color: 0xc8201c });
  const sticks = [0, 1, 2, 3].map((rel) => {
    const g = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.11), white);
    bar.castShadow = true;
    const mark = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.06, 12), dot);
    g.add(bar, mark);
    g.position.set(0, 0.035, 0.86).applyAxisAngle(new THREE.Vector3(0, 1, 0), rel * Math.PI / 2);
    g.rotation.y = rel * Math.PI / 2;
    scene.add(g);
    return g;
  });
  return (riichi) => sticks.forEach((s, rel) => { s.visible = !!riichi[rel]; });
}

export function createRoom(scene) {
  scene.background = new THREE.Color(0x050404);
  scene.fog = new THREE.Fog(0x0a0706, 10, 26);

  const mesh = (geometry, mat, x, y, z) => {
    const m = new THREE.Mesh(geometry, mat);
    m.position.set(x, y, z);
    m.receiveShadow = m.castShadow = true;
    scene.add(m);
    return m;
  };
  const box = (w, h, d, ...args) => mesh(new THREE.BoxGeometry(w, h, d), ...args);
  const std = (color, roughness = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });

  const room = new THREE.Mesh(new THREE.BoxGeometry(24, 12, 24), new THREE.MeshStandardMaterial({ map: brick, roughness: 0.95, side: THREE.BackSide }));
  room.position.y = FLOOR + 6;
  scene.add(room);
  box(24, 0.1, 24, std(0x1a120d, 0.7), 0, FLOOR, 0);

  // 탁자
  const wood = std(0xffffff, 0.34, { map: walnut });
  const brass = std(0xd8a054, 0.32, { metalness: 0.48 });
  box(TABLE * 2, 0.3, TABLE * 2, std(0xffffff, 0.94, { map: felt }), 0, -0.15, 0);
  // 긴 축을 따라 결을 낸 뒤 돌려 붙여서 재질당 한 번만 그린다.
  const rails = [], trim = [];
  for (let i = 0; i < 4; i++) {
    const length = TABLE * 2 + (i % 2 ? 0 : 0.6);
    const angle = i * Math.PI / 2;
    rails.push(new RoundedBoxGeometry(length, 0.5, 0.3, 2, 0.045)
      .translate(0, -0.12, TABLE + 0.15).rotateY(angle));
    trim.push(new THREE.BoxGeometry(length, 0.013, 0.023)
      .translate(0, 0.128, TABLE + 0.08).rotateY(angle));
  }
  mesh(mergeGeometries(rails), wood, 0, 0, 0);
  mesh(mergeGeometries(trim), brass, 0, 0, 0);
  box(1.4, 3.2, 1.4, wood, 0, -1.9, 0);

  // 천장 등: 탁자 위만 환하게
  const lamp = new THREE.Group();
  lamp.position.y = 8.3;
  const shade = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.9, 32, 1, true), std(0x20352b, 0.5, { side: THREE.DoubleSide, metalness: 0.4 }));
  shade.position.y = -2.2;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffdf9e }));
  bulb.position.y = -2.55;
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2), std(0x111111));
  cord.position.y = -1;
  const spot = new THREE.SpotLight(0xffe1bb, 248, 24, 0.99, 0.58, 1.9);
  spot.position.y = -2.6;
  spot.target.position.y = -9;
  spot.castShadow = true;
  spot.shadow.mapSize.set(2048, 2048);
  spot.shadow.camera.near = 2;
  spot.shadow.camera.far = 14;
  spot.shadow.bias = -0.00015;
  spot.shadow.radius = 2.2;
  spot.shadow.normalBias = 0.009;
  lamp.add(shade, bulb, cord, spot, spot.target);
  scene.add(lamp);

  scene.add(new THREE.HemisphereLight(0x8898a3, 0x35241b, 1.55));

  // 천장 등은 내 패의 뒤를 비추므로, 내 쪽에서 앞면을 읽을 만큼만 비춤
  const fill = new THREE.PointLight(0xffedd2, 30, 9);
  fill.position.set(0, 2.4, 6.6);
  scene.add(fill);
  // 탁자에서 반사된 빛처럼 상대 얼굴을 아래에서 비춤 (모자 그늘 때문에 표정이 안 보임)
  const bounce = new THREE.PointLight(0xffc792, 27, 9);
  bounce.position.set(0, 2.45, 0);
  scene.add(bounce);

  // 벽의 목재 골조와 종이 등. 등살과 빛 번짐은 미리 그려 광원을 늘리지 않는다.
  const frame = [0, 2.8, 5.6].map(y => new THREE.BoxGeometry(24, 0.16, 0.18).translate(0, y, -11.85));
  for (let x = -10; x <= 10; x += 4) {
    frame.push(new THREE.BoxGeometry(0.22, 12, 0.28).translate(x, 2.6, -11.82));
  }
  mesh(mergeGeometries(frame), std(0x301811), 0, 0, 0).castShadow = false;
  const paper = canvasTexture(128, 256, (g) => {
    const glow = g.createLinearGradient(0, 0, 0, 256);
    glow.addColorStop(0, '#8e1909'); glow.addColorStop(0.5, '#ffd695'); glow.addColorStop(1, '#912209');
    g.fillStyle = glow; g.fillRect(0, 0, 128, 256);
    g.fillStyle = '#53100777';
    for (let y = 0; y < 256; y += 12) g.fillRect(0, y, 128, 2);
  });
  const lantern = new THREE.MeshBasicMaterial({ map: paper, fog: false });
  const halo = new THREE.SpriteMaterial({ map: smokeTex, color: 0xff7326, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const fittings = [];
  for (const [x, y] of [[-8.4, 3.1], [4.4, 3.5], [8.4, 2.8]]) {
    const body = mesh(new THREE.SphereGeometry(0.42, 20, 16), lantern, x, y, -9.2);
    body.scale.y = 1.65;
    body.castShadow = false;
    fittings.push(new THREE.CylinderGeometry(0.022, 0.022, 5).translate(x, y + 3, -9.2));
    for (const dy of [-0.59, 0.59]) {
      fittings.push(new THREE.CylinderGeometry(0.29, 0.29, 0.15).translate(x, y + dy, -9.2));
    }
    const glow = new THREE.Sprite(halo);
    glow.position.copy(body.position); glow.scale.setScalar(3.6);
    scene.add(glow);
  }
  mesh(mergeGeometries(fittings), std(0x18100c), 0, 0, 0).castShadow = false;

  // 네온 간판
  const neonTex = canvasTexture(512, 256, (g) => {
    g.font = 'bold 170px "Noto Serif CJK JP", serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#ff2a1a'; g.shadowBlur = 36;
    g.strokeStyle = '#ff6a55'; g.lineWidth = 6;
    g.strokeText('麻雀', 256, 128); g.strokeText('麻雀', 256, 128);
  });
  const neon = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.5), new THREE.MeshBasicMaterial({ map: neonTex, transparent: true, fog: false }));
  neon.position.set(-4, 4.2, -11.6);
  const neonLight = new THREE.PointLight(0xff3a22, 90, 18);
  neonLight.position.set(-3.6, 3.8, -9.8);
  scene.add(neon, neonLight);
  // 옆에서 새어 드는 차가운 빛
  const cold = new THREE.PointLight(0x3f78a8, 60, 18);
  cold.position.set(9.5, 3, 5);
  scene.add(cold);

  const smoke = Array.from({ length: 12 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0.045, depthWrite: false }));
    s.userData.phase = i * 2.4;
    s.scale.setScalar(3 + (i % 4));
    scene.add(s);
    return s;
  });

  return function update(t) {
    lamp.rotation.z = Math.sin(t * 0.7) * 0.018;
    lamp.rotation.x = Math.sin(t * 0.53) * 0.012;
    const flicker = Math.sin(t * 31) * Math.sin(t * 3.7) > 0.9 ? 0.8 : 1;
    neon.material.opacity = flicker;
    neonLight.intensity = 90 * flicker;
    for (const s of smoke) {
      const p = s.userData.phase + t * 0.06;
      s.position.set(Math.sin(p * 1.3) * 4.5, 3 + Math.sin(p * 2.1) * 1.1, Math.cos(p) * 4 - 1.5);
      s.material.rotation = p;
    }
  };
}
