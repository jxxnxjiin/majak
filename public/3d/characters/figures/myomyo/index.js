import { CanvasTexture, SRGBColorSpace, Vector3, MathUtils } from 'three';
import { loadModel, modelHead, copyPart, seatedModel } from '../shared/model.js';
import { damask } from '../shared/mesh.js';

const bodyParts = ['Jacket', 'Trim', 'Collar'];
let model;

export async function load() {
  model = await loadModel(new URL('./myomyo.glb', import.meta.url), ['Pins', 'Flowers', ...bodyParts]);
}

export function seatSize(seat, size) {
  // 왼쪽 위 국 정보판 아래로 귀까지 들어오게 한다.
  return seat === 3 ? Math.min(size, .99) : size;
}

// 짙은 테두리 안쪽에 빛을 받는 초록색 띠를 둔다. 시선 신호도 같은 무늬를 쓴다.
function makeIris(color) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const circle = (x, y, r, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
  };
  ctx.fillStyle = '#fff8f6';
  ctx.fillRect(0, 0, 256, 256);
  const glow = ctx.createLinearGradient(0, 16, 0, 237);
  glow.addColorStop(0, '#101222');
  glow.addColorStop(.4, color === green ? '#155344' : color);
  glow.addColorStop(.77, color);
  glow.addColorStop(1, color === green ? '#164538' : '#69231d');
  circle(128, 128, 124, '#150f20');
  circle(128, 128, 108, glow);
  circle(128, 124, 60, '#100b19');
  circle(83, 91, 22, '#fffdf8');
  circle(110, 72, 8, '#fff4e4');
  circle(174, 174, 11, '#fff4d9');
  const map = new CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = SRGBColorSpace;
  return map;
}

const green = '#60bb82';

export function createHead() {
  return modelHead(model, {
    makeIris, irisColor: green, skin: 0xffc2ae, hair: 0x402516, sheen: [.023, .014, .007], bodyParts, glow: .125,
  });
}

export function createBody(root, body) {
  for (const name of bodyParts) {
    const mesh = copyPart(model.getObjectByName(name));
    mesh.rotation.y = Math.PI;
    if (name === 'Jacket') damask(mesh.material, 1.85);
    body.add(mesh);
  }
  const seated = seatedModel(model, root, body, 0x291420, {
    shoulder: [.65, 1.214], elbowPole: [.92, -1.05, .12],
  });
  const wrist = new Vector3();
  return {
    ...seated,
    // 팔짱을 낄 때 넓은 소맷부리를 위아래로 엇갈리게 놓는다.
    place(i, target, ...args) {
      const across = i ? -target.x : target.x;
      const cross = MathUtils.smoothstep(across, -.75, -.2)
        * (1 - MathUtils.smoothstep(across, .7, 1.01))
        * MathUtils.smoothstep(target.z, 3.96, 4.09)
        * (1 - MathUtils.smoothstep(target.z, 4.43, 4.55));
      wrist.copy(target);
      wrist.y += cross * (i ? -.135 : .20);
      wrist.z -= cross * (i ? .61 : .047);
      seated.place(i, wrist, ...args);
    },
    headAt: [0, 2.13, -.075],
    sleeve: [-1.03, .62, 4.03],
    temple: [.98, -.13, 4.61],
    chin: [.29, -.755, 4.55],
  };
}
