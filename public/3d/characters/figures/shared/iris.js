import { T, clamp, gauss, smooth, sin, cos, mix } from './mesh.js';

const G=(x,y,a,b,w,h)=>gauss(x-a,w)*gauss(y-b,h);
/** 눈동자 그림. 평소 색만 인물마다 다르고 주황, 빨강 신호는 공통이다 */
const IRIS={
 away:[[20,12,16],[92,52,34],[50,30,18]],
 turning:[[120,50,0],[255,130,0],[120,60,0]],
 watching:[[130,8,0],[255,30,10],[120,10,0]]
};
const N=256,made=new Map();
/** 같은 색은 한 번만 그려 나눠 쓴다 */
function irisTexture(colors){
 const key=colors.join();
 if(!made.has(key))made.set(key,paintIris(colors));
 return made.get(key)
}
function paintIris([base,glow,rim]){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=N;
 let ctx=canvas.getContext('2d'),p=ctx.createImageData(N,N);
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){
   let x=(i-(N-1)/2)*2/N,y=(j-(N-1)/2)*2/N,r=Math.hypot(x,y),a=Math.atan2(y,x);
   let fib=sin(a*49+sin(r*12))*sin(a*27+r*7)*.12+.08*cos(a*94+r*4);
   let lit=(.49+.56*y+fib)*smooth((1-r)*5)*smooth((r-.38)*9);
   let edge=gauss(r-.61,.066)*(.6+.4*sin(a*17))*.22;
   let b=[0,1,2].map(k=>base[k]+lit*glow[k]+edge*rim[k]);
   if(r>.977)b=[251,231,220];
   let gl=smooth((.172-Math.hypot(x+.328,y+.243))*10)+1.22*G(x,y,.36,.42,.076,.069)+.146*G(x,y,0,-.56,.57,.177);
   for(let k=0;k<3;k++)p.data[(j*N+i)*4+k]=mix(b[k],255,clamp(gl*2.12));
   p.data[(j*N+i)*4+3]=255
 }
 ctx.putImageData(p,0,0);let map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.ClampToEdgeWrapping;return map
}

export function irisMaps(away = IRIS.away) {
  return Object.fromEntries(Object.entries({ ...IRIS, away }).map(([k, c]) => [k, irisTexture(c)]));
}
