import { T, batch, mat, group, tube, oval, loft, sin, cos, tau, v } from '../shared/mesh.js';

/** 같은 요요에 탁자에 풀린 줄과 손가락에 걸린 줄을 바꿔 단다. */
export function toy(root) {
  const g=group(root);
  root.scale.setScalar(.62);
  const lacquer=mat(0x14aaa9,.24,.12), cream=mat(0xf6e3bd,.42), gold=mat(0xffc65c,.26,.62), cord=mat(0xf3ead6,.8);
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
  const table=group(root);
  table.name='TableCord';
  tube(table,cord,t=>line.getPointAt(t).toArray(),.0125,110,6);
  tube(table,cord,t=>[-1.13+.075*cos(t*tau),-.257,-.02+.06*sin(t*tau)],.0125,30,6);
  const hand=group(root);
  hand.name='HandCord';
  hand.visible=false;
  for (const s of [-1,1]) tube(hand,cord,t=>[s*.026*t,.879*t,-.02*t],.011,8,5);
  tube(hand,cord,t=>[.044*cos(t*tau),.886+.044*sin(t*tau),-.02],.009,14,5);
  batch(g);
  batch(table);
  batch(hand);
}
