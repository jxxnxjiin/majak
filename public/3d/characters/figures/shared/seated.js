import { T as THREE, batch, group, loft, oval, at } from './mesh.js';

export const UPPER=1.06, FORE=1.09;
export const SCALE = 1.36;
const WAIST = 4.7, DROP = -0.55; // 허리(만든 높이 4.7)를 탁자 조금 아래에 둔다
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), DOWN = V(0, -1, 0);
const height = (y) => (y - WAIST) * SCALE + DROP;

export function shadows(root) {
  root.traverse((m) => { if (m.isMesh) { m.receiveShadow = true; m.castShadow = !m.material.userData.noShadow; m.raycast = () => {}; } }); // 누르는 판정은 단순한 몸통(proxy)이 대신한다
}
export const proxy = (parent, y, r, h) => {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, h, 4, 10), new THREE.MeshBasicMaterial());
  m.position.y = y;
  m.visible = false; // 안 보여도 Raycaster 에는 걸린다
  parent.add(m);
};

export function bareHand(g, skin, nail, up=false){
 const palm=[[-.042,.068,.057],[.008,.105,.081],[.086,.127,.087],[.186,.145,.079],[.251,.148,.063],[.29,.128,.051],[.316,.083,.032],[.32,.002,.003]];
 loft(g,skin,palm,null,32);
 for(let j=0;j<4;j++){
   let x=(j-1.5)*.072,L=[.29,.324,.309,.247][j],y=[.254,.272,.266,.238][j];
   let bend=up?[.044,.069,.106,.132][j]:[.018,.029,.03,.042][j],width=[.037,.038,.035,.031][j];
   let pts=[[0,.97],[.16,1.02],[.4,.91],[.48,.99],[.58,.868],[.754,.77],[.83,.795],[.929,.703],[.981,.46],[1,.032]];
   let r=pts.map(([u,w])=>[u*L,width*w,width*w*.93,x*(1+u*(up?.3:.21))+(up?.018:.013)*u*u,bend*u*u+.006]);
   let f=group(g,0,y);loft(f,skin,r,null,16,26);
   let [,,fx,fz]=at(r,L*.903);oval(f,nail,[fx,L*.903,fz-width*.621],width*.57,.026,.005,[Math.atan(1.75*bend/L),0,.16]);
 }
 let thumb=group(g,-.072,.09,.022);thumb.rotation.z=.661;
 loft(thumb,skin,[[0,.063,.057],[.068,.065,.065,0,.022],[.132,.054,.054,0,.051],[.196,.047,.046,.023,.071],[.246,.04,.041,.048,.084],[.276,.025,.024,.066,.09],[.281,.003,.004,.074,.094]],null,18,24);
 return palm
}

/** 몸통과 두 팔. place(손 위치, 몸 위치)를 부르면 어깨에서 손까지 팔꿈치를 굽혀 잇는다 */
export function seated(root, body, { outfit, hand, upperArm, foreArm, joint, headHeight = 6.9 }) {
  const torso = new THREE.Group();
  torso.rotation.y = Math.PI;
  torso.scale.setScalar(SCALE);
  torso.position.y = height(0);
  outfit(torso);
  body.add(torso);
  shadows(torso);
  proxy(body, 0, 0.6, 1.2);

  const arms = [-1, 1].map((side) => {
    const make = (build) => { const g = new THREE.Group(); build(g); g.scale.setScalar(SCALE); root.add(g); shadows(g); return g; };
    const palm = make((g) => { const h = new THREE.Group(); h.scale.set(-side * 0.724, 0.851, 0.753); g.add(h); hand(h); batch(g); });
    const [x, y, z] = joint;
    return { side, at: V(side * x * SCALE, height(y), -z * SCALE), upper: make(upperArm), fore: make(foreArm), palm };
  });

  const a = UPPER * SCALE, b = FORE * SCALE;
  const shoulder = V(), wrist = V(), along = V(), pole = V(), elbow = V(), dir = V(), flat = V(), inward = V(), x = V(), basis = new THREE.Matrix4();
  function place(i, target) {
    const { side, at, upper, fore, palm } = arms[i];
    shoulder.copy(at).add(body.position);
    // 손 위치는 손바닥 가운데이므로 손목은 조금 뒤에 둔다
    dir.subVectors(target, shoulder).setY(0).normalize();
    wrist.copy(target).addScaledVector(dir, -0.24);
    along.subVectors(wrist, shoulder);
    const d = Math.min(along.length(), (a + b) * 0.995); // 팔보다 먼 곳은 닿는 데까지만
    along.normalize();
    wrist.copy(shoulder).addScaledVector(along, d);
    // 팔꿈치는 바깥쪽 아래로
    pole.set(side, -0.75, 0.45);
    pole.addScaledVector(along, -pole.dot(along)).normalize();
    const k = (a * a - b * b + d * d) / (2 * d);
    elbow.copy(shoulder).addScaledVector(along, k).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - k * k)));
    upper.position.copy(shoulder);
    upper.quaternion.setFromUnitVectors(UP, dir.subVectors(elbow, shoulder).normalize());
    fore.position.copy(elbow);
    fore.quaternion.setFromUnitVectors(UP, dir.subVectors(wrist, elbow).normalize());
    // 탁자 가까이에서는 손바닥이 바닥을, 들어 올리면 몸 안쪽을 본다
    const lift = THREE.MathUtils.smoothstep(target.y, 0.5, 1.5);
    dir.y *= 0.25 + 0.75 * lift;
    dir.normalize();
    flat.copy(DOWN).lerp(inward.set(-side, 0, 0.3), lift);
    flat.addScaledVector(dir, -flat.dot(dir)).normalize();
    x.crossVectors(dir, flat);
    palm.position.copy(wrist);
    palm.quaternion.setFromRotationMatrix(basis.makeBasis(x, dir, flat));
  }
  return { rest: [1.3, 0.15, 4.0], headAt: [0, height(headHeight), -0.055 * SCALE], place };
}
