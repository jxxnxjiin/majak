import { CanvasTexture, SRGBColorSpace, Vector3, Quaternion, Matrix4, Euler, MathUtils } from 'three';
import { loadModel, modelHead, copyPart, seatedModel } from '../shared/model.js';
import { plumWeave, embroider, contactShadow } from './skirt.js';

const lower = ['Sash', 'Silk', 'Petticoat', 'Lace', 'Stockings', 'Shoes'];
const bodyParts = ['Jacket', 'Trim', 'Collar', 'Lap', 'Braid', ...lower];
let model;

export async function load() {
  model = await loadModel(new URL('./myomyo.glb', import.meta.url), ['Pins', 'Flowers', 'Ears', 'Ribbons', ...bodyParts]);
}

export function seatSize(seat, size) {
  // 왼쪽 위 국 정보판 아래로 귀까지 들어오게 한다.
  return seat === 3 ? Math.min(size, .96) : size;
}

// 짙은 테두리 안쪽에 빛을 받는 적갈색 띠를 둔다. 시선 신호도 같은 무늬를 쓴다.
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
  glow.addColorStop(.4, color === chestnut ? '#632930' : color);
  glow.addColorStop(.77, color);
  glow.addColorStop(1, color === chestnut ? '#52242a' : '#69231d');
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

const chestnut = '#a85646';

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

// 얼굴을 다듬은 뒤의 좌표로 볼마다 원을 그린다. 표정이 바뀌면 피부와 함께 움직인다.
function blush(shader) {
  shader.vertexShader = 'varying vec3 cheek;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncheek = position;');
  shader.fragmentShader = 'varying vec3 cheek;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    vec2 offset = vec2(abs(cheek.x) - .227, cheek.y + .198);
    float pink = 1. - smoothstep(.0, .108, length(offset));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .184, .198), .72 * pink * smoothstep(.23, .35, cheek.z));
  `);
}

export function createHead() {
  const face = modelHead(model, {
    makeIris, irisColor: chestnut, skin: 0xffc2ae, hair: 0x402516, sheen: [.012, .007, .004], bodyParts, glow: .125,
  });
  face.head.getObjectByName('Face').material.onBeforeCompile = blush;
  const ribbon = face.head.getObjectByName('Ribbons').material;
  ribbon.emissive.setHex(0xa60616);
  ribbon.emissiveIntensity = .34;
  face.head.getObjectByName('Ears').material.onBeforeCompile = fur;
  face.head.getObjectByName('Hair').material.roughness = .59;
  return face;
}

export function createBody(root, body) {
  let standing = false;
  const outfit = [];
  for (const name of bodyParts) {
    if (lower.includes(name)) continue;
    const mesh = copyPart(model.getObjectByName(name));
    mesh.rotation.y = Math.PI;
    if (name === 'Jacket' || name === 'Lap') plumWeave(mesh.material);
    body.add(mesh);
  }
  // 앉아서 깊이 숙일 때는 저고리 끝부터 안자락과 여밈을 함께 내린다.
  const lap = ['Lap', 'Braid'].map(name => body.getObjectByName(name));
  const maxBend = .3;
  const hemY = -.29;
  for (const mesh of lap) {
    const hem = mesh.geometry.attributes.position.clone();
    for (let i = 0; i < hem.count; i++) {
      const drop = hemY - hem.getY(i);
      if (drop <= 0) continue;
      hem.setY(i, hemY - drop * Math.cos(maxBend));
      hem.setZ(i, hem.getZ(i) + drop * Math.sin(maxBend));
    }
    mesh.geometry.morphAttributes.position = [hem];
    mesh.updateMorphTargets();
  }

  const shoulder = [.506, 1.119];
  const elbowPole = [.307, -1.05, .1];
  const seated = seatedModel(model, root, body, 0x291420, { shoulder, elbowPole });
  const arms = [];
  root.traverse(mesh => {
    if (mesh.name !== 'Sleeve') return;
    plumWeave(mesh.material, true);
    const [upper, elbow, fore, palm] = ['Upper', 'Elbow', 'Fore', 'Palm'].map(name => mesh.skeleton.getBoneByName(name));
    arms.push({ upper, elbow, fore, palm, length: palm.position.length() - elbow.position.length() });
  });
  const wrist = new Vector3(), direction = new Vector3(), delta = new Vector3();
  const hand = new Quaternion();
  const reach = model.getObjectByName('Palm').position.length() * .986;
  const resting = new Quaternion().setFromEuler(new Euler(.98, .1, 0, 'YXZ'));
  const folded = [-.39, -.69].map((angle, i) =>
    new Quaternion().setFromEuler(new Euler(angle, 0, i ? -1.27 : -1.39, 'ZXY')));
  const back = 5.115;
  body.position.z = back;
  let extension = 0, cross = 0, chin = 0, temple = 0, joy = 0, head;
  const pose = new Quaternion(), turn = new Quaternion(), basis = new Matrix4();
  const across = new Vector3(), up = new Vector3(), inside = new Vector3(), point = new Vector3();

  // 고개가 돌아가면 손목과 손끝도 같은 각도로 옮긴다.
  function followHead(i, weight, x, y, z, dx, dy, dz) {
    const side = i ? 1 : -1;
    point.set(side * x, y, z).applyQuaternion(head.quaternion).add(head.position).add(body.position);
    direction.set(point.x - side * shoulder[0], 0, point.z - back).normalize();
    wrist.lerp(point.addScaledVector(direction, .24), weight);
    up.set(-dx, -dy, -dz).normalize();
    inside.set(-.75, 0, 1);
    across.crossVectors(up, inside).normalize();
    inside.crossVectors(across, up);
    turn.copy(head.quaternion);
    turn.y *= side;
    turn.z *= side;
    pose.setFromRotationMatrix(basis.makeBasis(across, up, inside)).premultiply(turn);
  }
  return {
    ...seated,
    gesture(idle, kind, victory, node) {
      head = node;
      cross = kind === 2 ? idle : 0;
      chin = kind === 1 ? idle : 0;
      temple = kind === 0 ? idle : 0;
      joy = victory;
    },
    stand(on) {
      standing = on;
      if (on && !outfit.length) {
        const shadow = contactShadow();
        outfit.push(shadow);
        body.add(shadow);
        for (const name of lower) {
          const mesh = copyPart(model.getObjectByName(name));
          mesh.rotation.y = Math.PI;
          if (name === 'Silk') embroider(mesh.material);
          if (name === 'Sash') plumWeave(mesh.material);
          outfit.push(mesh);
          body.add(mesh);
        }
      }
      for (const mesh of outfit) mesh.visible = on;
      for (const mesh of lap) mesh.visible = !on;
    },
    dispose() {
      for (const mesh of outfit) mesh.material.map?.dispose();
      seated.dispose();
    },
    // 기쁠 때도 왼쪽 국 정보판 밑으로 귀가 보이는 범위에서 들썩인다.
    seatLift(y, seat) {
      if (standing) return 0;
      return seat === 3 ? y - .066 - .82 * Math.max(0, y) : y;
    },
    // 손끝으로 윗면에 닿도록 손목에서 손가락까지의 수평 거리와 높이를 뺀다.
    aim(point) {
      const height = point.y * root.scale.y;
      // 천점봉, 넘겨받는 패, 세운 손패, 누운 패 순이다.
      const top = height < .08 ? .025 : height > .5 ? .169 : height > .2 ? .22 : .133;
      point.y += top / root.scale.y + .334;
      direction.set(point.x - shoulder[0], 0, point.z - back).normalize();
      hand.setFromEuler(new Euler(1.06, Math.atan2(-direction.x, -direction.z), 0, 'YXZ'));
      return point.addScaledVector(direction, -.105);
    },
    // 손을 멀리 뻗을 때만 허리를 숙이고 몸을 조금 따라 보낸다. 얼굴이 가려지지 않게, 그래도 모자란 거리는 던져 놓는다.
    lean(target, weight) {
      extension = weight;
      body.position.z = standing ? 5.5 : back;
      body.rotation.set(0, 0, 0);
      for (const mesh of lap) mesh.morphTargetInfluences[0] = 0;
      if (standing || !weight) return;
      const distance = () => {
        delta.set(...shoulder, 0).applyQuaternion(body.quaternion).add(body.position).sub(target);
        return Math.hypot(Math.hypot(delta.x, delta.z) - .24, delta.y);
      };
      const extra = Math.max(0, distance() - reach);
      const bend = Math.min(maxBend, .56 * extra);
      for (const mesh of lap) mesh.morphTargetInfluences[0] = bend / maxBend;
      body.rotation.set(-bend, .54 * bend, 0, 'YXZ');
      body.position.y += 1.05 * bend + .24 * MathUtils.smoothstep(extra, 1.62, 2.05);
      const shift = Math.min(.4, Math.max(0, distance() - reach));
      delta.y = 0;
      body.position.addScaledVector(delta.normalize(), -shift * 1.08);
    },
    place(i, target, grip, dt) {
      if (standing) {
        // 팔꿈치를 살짝 뒤로 두고 손바닥을 치마 쪽으로 돌린다.
        seated.place(i, target, .29, dt, { arm: i ? .307 : .304, hand: -1.27 });
        const { upper, elbow, fore, palm, length } = arms[i];
        upper.rotateX(i ? -.477 : -.459);
        elbow.position.set(0, -elbow.position.length(), 0).applyQuaternion(upper.quaternion);
        fore.position.copy(elbow.position);
        fore.rotation.set(i ? .884 : .871, 0, .19, 'ZXY');
        elbow.quaternion.slerpQuaternions(upper.quaternion, fore.quaternion, .5);
        palm.position.set(0, -length, 0).applyQuaternion(fore.quaternion).add(elbow.position);
        palm.rotation.set(i ? 1.092 : 1.075, -.73, -.7, 'ZXY');
        return;
      }
      // 팔짱을 낄 때 넓은 소맷부리를 위아래로 엇갈리게 놓는다.
      wrist.copy(target);
      if (!i) {
        wrist.x += body.rotation.x * .42;
        wrist.z += body.rotation.x * MathUtils.smoothstep(target.y, .31, .65);
      }
      wrist.y += cross * (i ? -.102 : .104);
      wrist.z -= cross * (i ? .535 : .123);
      wrist.x += cross * (i ? .156 : -.136);
      const touch = i && !extension ? MathUtils.smoothstep(target.y - body.position.y, 1.54, 2.15) : 0;
      if (joy) followHead(i, joy, .574, -.569, -.649, -.275, .41, .078);
      if (!i && chin) followHead(i, chin, .238, -.756, -.491, -.375, .331, .046);
      if (!i && temple) followHead(i, temple, .805, target.y - head.position.y - body.position.y, -.5, -.205, .337, .177);
      if (touch) followHead(i, touch, .693, .211, -.488, -.265, .341, .19);
      // 멀리 놓을 때만 패산 위로 팔꿈치를 들어 올린다.
      const lift = i ? MathUtils.smoothstep(extension, .12, .87) : 0;
      elbowPole[1] = -1.05 + lift * (1.08 + 1.1 * MathUtils.smoothstep(4 - target.z, .64, 1.56));
      elbowPole[0] = .324 + (i ? 0 : .12 * chin) + .051 * joy;
      const palm = seated.place(i, wrist, grip, dt);
      const rest = MathUtils.smoothstep(Math.abs(target.x), .54, .76) * (1 - cross) * (1 - lift) * (1 - MathUtils.smoothstep(target.y, .62, .74));
      palm.quaternion.slerp(resting, rest);
      const nearHead = Math.max(joy, touch, i ? 0 : chin + temple);
      if (nearHead) palm.quaternion.slerp(pose, nearHead);
      if (cross) palm.quaternion.slerp(folded[i], cross);
      if (i && extension) palm.quaternion.slerp(hand, MathUtils.smoothstep(extension, .52, .98));
    },
    // 탁자 나무 테두리 높이만 월드 좌표로 맞추고 그 위를 두드린다.
    rest: [.772, .3443 + .13 / root.scale.y, 4.326],
    headAt: [0, 2.035, -.075],
    sleeve: [-.51, .662, 4.29],
    temple: [.841, -.115, 4.445],
    chin: [.158, -.867, 4.342],
  };
}
