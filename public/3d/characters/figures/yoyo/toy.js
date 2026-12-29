import { T, batch, mat, group, tube, oval, loft, sin, cos, tau, v } from '../shared/mesh.js';
import { shadows } from '../shared/seated.js';

/** 탁자 위에 세워 둔 나무 요요. 줄은 탁자에 풀려 있고 끝에 손가락 고리가 있다 */
export function toy(root) {
  const g=group(root,-2.644,.269,3.911);
  g.scale.x=-1;
  const lacquer=mat(0x14968f,.24,.12), cream=mat(0xf6e3bd,.42), gold=mat(0xffc65c,.26,.62), cord=mat(0xf3ead6,.8);
  const toy=group(g);
  toy.rotation.set(0,.62,Math.PI/2-.12); // 굴러온 듯 비스듬히 선 모습
  for (const s of [-1,1]) {
    const half=group(toy);
    half.scale.y=s;
    loft(half,lacquer,[[.028,.05,.05],[.034,.2,.2],[.05,.275,.275],[.1,.297,.297],[.15,.275,.275],[.182,.215,.215],[.192,.16,.16],[.194,.004,.004]],null,56,30);
    for (const [m,r,y,w] of [[gold,.297,.1,.011],[cream,.222,.18,.013],[gold,.15,.194,.009]]) tube(half,m,t=>[r*sin(t*tau),y,r*cos(t*tau)],w,60);
    // 가운데 꽃잎 다섯 장
    for (let i=0;i<5;i++) oval(half,cream,[.082*sin(i*tau/5),.194,.082*cos(i*tau/5)],.036,.012,.036);
    oval(half,gold,[0,.196,0],.036,.018,.036);
  }
  oval(toy,cord,[0,0,0],.12,.03,.12); // 축에 감긴 줄
  const line=new T.CatmullRomCurve3([
    v(-.02,-.1,.02),v(-.12,-.235,.1),v(-.3,-.257,.2),v(-.52,-.257,.12),v(-.68,-.257,-.04),
    v(-.86,-.257,.02),v(-.9,-.257,.2),v(-.76,-.257,.3),v(-.64,-.257,.22),v(-.7,-.25,.08),v(-.92,-.257,-.06),v(-1.06,-.257,-.02),
  ]);
  tube(g,cord,t=>line.getPointAt(t).toArray(),.0125,110,6);
  tube(g,cord,t=>[-1.13+.075*cos(t*tau),-.257,-.02+.06*sin(t*tau)],.0125,30,6);
  batch(g);
  shadows(g);
}
