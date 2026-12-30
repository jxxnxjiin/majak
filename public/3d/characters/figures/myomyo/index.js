import { CanvasTexture, SRGBColorSpace, Vector3, MathUtils } from 'three';
import { loadModel, modelHead, copyPart, seatedModel } from '../shared/model.js';
import { damask } from '../shared/mesh.js';

const bodyParts = ['Jacket', 'Trim', 'Collar'];
let model;

export async function load() {
  model = await loadModel(new URL('./myomyo.glb', import.meta.url), ['Pins', 'Flowers', 'Ears', ...bodyParts]);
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

// 귀의 굽은 면을 따라 솜털을 겹친다. 멀어지면 가는 결부터 걷어 낸다.
function fur(shader) {
  shader.vertexShader = 'varying vec2 ear;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\near = uv;');
  shader.fragmentShader = 'varying vec2 ear;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    float h = 1. - ear.y;
    float x = ear.x - .5;
    float u = x * (1. + .68 * h) + .008 * sin(12. * h + 27. * x);
    float fade = 1. - smoothstep(.002, .009, fwidth(u));
    float grain = .45 * sin(778. * u + 1.7 * sin(345. * u)) + .24 * sin(1235. * u + h * 22.);
    float inner = (1. - smoothstep(.09, .15, abs(x))) * smoothstep(.16, .35, h);
    float tuft = .493 + .036 * sin(82. * u) - .58 * abs(u);
    float down = .48 * (1. - smoothstep(tuft - .14, tuft + .05, h));
    for (int i = 0; i < 3; ++i) {
      float layer = float(i);
      float strand = (u + .021 * sin(7. * h + layer * 3.4 + 14. * u)) * (192. + 65. * layer);
      float seed = fract(sin(floor(strand) + 83. * layer) * 4153.7);
      float tip = tuft + .185 * seed - .067 * layer;
      float width = .48 * smoothstep(0., .17, tip - h);
      float edge = clamp(fwidth(strand) * .44, .045, .49);
      float fiber = 1. - smoothstep(width - edge, width + edge, abs(fract(strand) - .5));
      down += .32 * fiber * fade * smoothstep(0., .06, tip - h);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .79, .59), min(.94, down) * inner);
    diffuseColor.rgb *= 1. + .112 * grain * fade;
  `);
}

export function createHead() {
  const face = modelHead(model, {
    makeIris, irisColor: green, skin: 0xffc2ae, hair: 0x402516, sheen: [.012, .007, .004], bodyParts, glow: .125,
  });
  face.head.getObjectByName('Ears').material.onBeforeCompile = fur;
  face.head.getObjectByName('Hair').material.roughness = .59;
  return face;
}

// 팔을 굽혀도 무늬가 옷감에 붙어 있도록 펴진 소매 좌표를 쓴다.
function weave(shader) {
  shader.vertexShader = 'varying vec3 sleeve;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nsleeve = position;');
  shader.fragmentShader = 'varying vec3 sleeve;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    float h = -sleeve.y;
    // 소매 안쪽 면이 굽힌 팔꿈치에 점선으로 비치지 않게 한다.
    if (!gl_FrontFacing && h < 2.29) discard;
    float cloth = 1. - smoothstep(2.28, 2.37, h);
    cloth *= smoothstep(.065, .09, abs(h - .458));
    float a = atan(sleeve.x, sleeve.z) * 8.;
    float b = h * 39.;
    float leaf = cos(b + sin(a) * 1.55) * cos(a + sin(b) * 1.35);
    float figure = smoothstep(.42, .65, leaf) - smoothstep(.7, .98, leaf);
    diffuseColor.rgb *= 1. + .139 * cloth * figure;
  `);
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
  root.traverse(mesh => {
    if (mesh.name === 'Sleeve') mesh.material.onBeforeCompile = weave;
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
