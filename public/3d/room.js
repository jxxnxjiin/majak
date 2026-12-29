/** 뒷골목 도박장: 방, 탁자, 조명, 연기 */
import * as THREE from 'three';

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

const brick = canvasTexture(256, 256, (g) => {
  g.fillStyle = '#17110e'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 8; y++) for (let x = -1; x < 4; x++) {
    g.fillStyle = `hsl(${12 + Math.random() * 8} 28% ${15 + Math.random() * 8}%)`;
    g.fillRect(x * 64 + (y % 2) * 32 + 2, y * 32 + 2, 60, 28);
  }
});
brick.wrapS = brick.wrapT = THREE.RepeatWrapping;
brick.repeat.set(5, 2.5);

const felt = canvasTexture(512, 512, (g) => {
  g.fillStyle = '#1c4a35'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26000; i++) {
    g.fillStyle = `rgb(${Math.random() < 0.5 ? '0 0 0' : '150 200 160'} / .07)`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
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

  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.receiveShadow = m.castShadow = true;
    scene.add(m);
    return m;
  };
  const std = (color, roughness = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });

  const room = new THREE.Mesh(new THREE.BoxGeometry(24, 12, 24), new THREE.MeshStandardMaterial({ map: brick, roughness: 0.95, side: THREE.BackSide }));
  room.position.y = FLOOR + 6;
  scene.add(room);
  box(24, 0.1, 24, std(0x1a120d, 0.7), 0, FLOOR, 0);

  // 탁자
  const wood = std(0x3b2114, 0.45);
  box(TABLE * 2, 0.3, TABLE * 2, new THREE.MeshStandardMaterial({ map: felt, roughness: 1 }), 0, -0.15, 0);
  for (const s of [-1, 1]) {
    box(TABLE * 2 + 0.6, 0.5, 0.3, wood, 0, -0.12, s * (TABLE + 0.15));
    box(0.3, 0.5, TABLE * 2, wood, s * (TABLE + 0.15), -0.12, 0);
  }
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
  const spot = new THREE.SpotLight(0xffd49a, 330, 24, 1.05, 0.65, 1.9);
  spot.position.y = -2.6;
  spot.target.position.y = -9;
  spot.castShadow = true;
  spot.shadow.mapSize.set(2048, 2048);
  spot.shadow.bias = -0.0006;
  spot.shadow.normalBias = 0.02;
  lamp.add(shade, bulb, cord, spot, spot.target);
  scene.add(lamp);

  scene.add(new THREE.HemisphereLight(0x6a5a55, 0x20130c, 2));

  // 천장 등은 내 패의 뒤를 비추므로, 내 쪽에서 앞면을 읽을 만큼만 비춤
  const fill = new THREE.PointLight(0xffdcb0, 26, 9);
  fill.position.set(0, 2.4, 6.6);
  scene.add(fill);
  // 탁자에서 반사된 빛처럼 상대 얼굴을 아래에서 비춤 (모자 그늘 때문에 표정이 안 보임)
  const bounce = new THREE.PointLight(0xffb870, 38, 9);
  bounce.position.set(0, 1.7, 0);
  scene.add(bounce);

  // 네온 간판
  const neonTex = canvasTexture(512, 256, (g) => {
    g.font = 'bold 170px "Noto Serif CJK JP", serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#ff2a1a'; g.shadowBlur = 36;
    g.strokeStyle = '#ff6a55'; g.lineWidth = 6;
    g.strokeText('麻雀', 256, 128); g.strokeText('麻雀', 256, 128);
  });
  const neon = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.5), new THREE.MeshBasicMaterial({ map: neonTex, transparent: true, fog: false }));
  neon.position.set(-3.6, 4.4, -11.8);
  const neonLight = new THREE.PointLight(0xff3a22, 90, 18);
  neonLight.position.set(-3.6, 3.8, -9.8);
  scene.add(neon, neonLight);
  // 옆에서 새어 드는 차가운 빛
  const cold = new THREE.PointLight(0x3f78a8, 60, 18);
  cold.position.set(9.5, 3, 5);
  scene.add(cold);

  const smoke = Array.from({ length: 12 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0.07, depthWrite: false }));
    s.userData.phase = i * 2.4;
    s.scale.setScalar(3 + (i % 4));
    scene.add(s);
    return s;
  });

  return function update(t) {
    lamp.rotation.z = Math.sin(t * 0.7) * 0.018;
    lamp.rotation.x = Math.sin(t * 0.53) * 0.012;
    const flicker = Math.sin(t * 31) * Math.sin(t * 3.7) > 0.9 ? 0.35 : 1;
    neon.material.opacity = flicker;
    neonLight.intensity = 90 * flicker;
    for (const s of smoke) {
      const p = s.userData.phase + t * 0.06;
      s.position.set(Math.sin(p * 1.3) * 4.5, 3 + Math.sin(p * 2.1) * 1.1, Math.cos(p) * 4 - 1.5);
      s.material.rotation = p;
    }
  };
}
