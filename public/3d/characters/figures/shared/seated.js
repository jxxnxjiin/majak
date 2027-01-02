import { T as THREE, group, loft, oval, at } from './mesh.js';

export const UPPER=1.06, FORE=1.09;
export const SCALE = 1.36;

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
