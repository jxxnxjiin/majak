import {batch,T,damask,group,grid,loft,arc,section,mat,ink,gold,bright,jade,red,ruby,coral,skin,shadow,cloth,dark,oval,tube,at,C,v,mix,clamp,smooth,gauss,sin,cos,sqrt,PI,tau,abs,pow,max,min,spline} from '../shared/mesh.js';
import {blossom} from './hair.js';
const leather=mat(0x21192b,.39,.17),trim=mat(0x4b2a39,.41,.28),thread=mat(0xe2984b,.5,.44),pants=mat(0x292337,.64),satin=damask(mat(0xaa1329,.51,.12)),lacquer=mat(0x560b22,.29,.24);
const torso=[
 [3.61,.393,.218,.01,.022],[3.88,.738,.458,.006,-.012],[4.08,.707,.421,.006,-.02],[4.35,.553,.352,.009,-.02],[4.58,.467,.302,.009,-.007],[4.77,.48,.317,.006,0],[5.02,.539,.36,0,0],[5.24,.599,.385,-.022,0],[5.49,.683,.456,-.028,.035],[5.66,.707,.468,-.024,.05],[5.86,.752,.38,-.015,.02],[5.994,.775,.32,-.012,0],[6.09,.8,.3,-.006,0],[6.145,.765,.275,0,0],[6.175,.55,.25,0,0],[6.2,.285,.215,0,0],[6.235,.225,.198,0,0]];
function chest(a,y,pad=0){
 let [x,_,z]=section(torso,y,a),q=gauss(y-5.579,.235)*smooth(cos(a));
 z+=q*(.049*gauss(abs(x)-.296,.205)-.021*gauss(x,.091));
 z-=gauss(y-6.033,.051)*gauss(x,.124)*.018;
 z+=.017*gauss(y-6.043-abs(x)*.048,.033)*gauss(abs(x)-.29,.254)*smooth(cos(a));
 let fold=.005*sin(39*y+4*sin(a*3)+3*a)*gauss(y-4.88,.25);
 return [x+(pad+fold)*sin(a),y,z+(pad+fold)*cos(a)]
}
function border(g,m,fn,w=.012,n=50){tube(g,m,fn,w,n,7)}
function band(g,m,fn,a,b,n=60){
 grid(g,m,n,6,(u,t)=>fn(u,mix(a,b,t)));
 for(let q of [a,b])border(g,gold,t=>fn(t,q),.012,n)
}
function frog(g,x,y,z,r){
 for(let s of [-1,1]){
  tube(g,gold,t=>[x+s*r*(.16+.89*sin(t*PI)),y+r*.19*sin(t*tau),z+.008*cos(t*tau)-.026*sin(t*PI)],.009,22);
  oval(g,bright,[x+s*r*.19,y,z],.02,.022,.018)
 }
 oval(g,jade,[x,y,z+.012],.025,.027,.018)
}
function jacket(g){
 damask(cloth,1.6);damask(red,.86);
 // Broad trapezius insertion, narrow shaft, gradual flare under the jaw.
 const neck=[
  [6.045,.365,.231,0,-.02],[6.125,.274,.209,0,-.011],
  [6.21,.207,.184,0,-.005],[6.315,.168,.165,0,.002],
  [6.426,.156,.163,0,.003],[6.513,.159,.172,0,.001],
  [6.61,.185,.193,0,-.002],[6.723,.228,.207,0,-.004],[6.83,.265,.224,0,.007]
 ];
 loft(g,mat(0xffffff,.65),neck,(x,y,z,a)=>{
   const tendon=.006*gauss(abs(a)-(.43+1.46*(y-6.21)),.19)*gauss(y-6.46,.215);
   return [x+tendon*sin(a),y,z+tendon*cos(a)]
 },64,48,(x,y,z)=>C(0xffbca0).lerp(C(0x994843),.58*smooth((y-6.314)/.302)));
 grid(g,mat(0xffffff,.54,.11),96,88,(u,t)=>chest((u-.5)*tau,mix(3.61,6.234,t)),(x,y,z,u)=>{
  let a=(u-.5)*tau;
  let q=cos(35*y+4*sin(a*14))*cos(a*24+8*y);
  return C(0x21192f).lerp(C(0x483149),.15+.12*q+.19*gauss(y-5.9,.52))
 });
 // Crossed facing, with a raised welt and three knotted fastenings
 const cut=y=>.037+1.34*smooth((6.136-y)/.875);
 grid(g,satin,64,60,(u,t)=>{
   let y=mix(4.64,6.198,t),a=mix(-1.65,cut(y),u);
   return chest(a,y,.012)
 });
 for(let s of [-1,1]){
  grid(g,ruby,18,48,(u,t)=>{
    let y=mix(4.65,6.045,t),a=s*mix(1.55,.8+.31*gauss(y-5.484,.33)+.36*smooth((y-5.86)/.185),u);
    return chest(a,y,.021*smooth((y-4.65)/.1))
  });
  border(g,thread,t=>{let y=mix(4.65,6.045,t);return chest(s*(.8+.31*gauss(y-5.484,.33)+.36*smooth((y-5.86)/.185)),y,.027*smooth((y-4.65)/.12))},.009)
 }
 for(let [m,x,r] of [[lacquer,0,.043],[gold,.058,.011],[thread,-.068,.007]]){
   border(g,m,t=>{
    const y=mix(4.65,6.198,t);
    return chest(cut(y)+x,y,.027-.067*(1-smooth((y-4.704)/.16)))
   },t=>r*(1-.54*smooth((t-.927)/.073)))
 }
 let collar=(a,t)=>{
   const q=abs(a)/PI,front=gauss(a,.52);
   const base=6.2-.03*gauss(a,.4),start=base+.016; // 수평에 가까운 어깨에 파묻히지 않게 띄운다
   const [x,,z]=chest(a,base,.021);
   const blend=1-(1-t)**2;
   return [mix(x,.193*sin(a),blend),mix(start,6.325-.052*front+.028*q,t),
           mix(z,.193*cos(a)+.004,blend)]
 };
 grid(g,red,64,16,(u,t)=>collar((u-.5)*tau,t));
 for(let t of [0,.86,1])border(g,t===.86?ruby:gold,u=>collar((u-.5)*tau,t),t===.86?.007:.012,64);
 for(let s of [-1,1])border(g,gold,t=>collar(s*(.016+.14*t*t),t),.008);
 frog(g,0,6.204,.265,.091);
 for(let y of [6.013,5.877,5.754]){
  let [x,_,z]=chest(cut(y),y,.057);frog(g,x,y,z,.084)
 }
 // Gold cloud and plum branch embroidery laid directly over the jacket.
 const stitch=(a,y)=>chest(a,y,.031);
 for(let i=0;i<4;i++)border(g,thread,t=>stitch(-1.25+.93*t,5.56+i*.056+.09*sin(PI*t)-.181*t),.004);
 for(let [a,y,r] of [[-.51,5.73,.119],[-.91,5.856,.08],[-.643,5.952,.05],[-.387,5.564,.053]]){
  for(let j=0;j<5;j++){
   let ang=tau*j/5;
   border(g,bright,t=>{
    let b=1.12*sin(t*tau)*.36,dist=r*sin(t*PI);
    return stitch(a+dist*1.7*sin(ang+b),y+dist*cos(ang+b))
   },.005,16)
  }
  oval(g,gold,stitch(a,y),.02)
 }
 border(g,thread,t=>stitch(-1.292+1.03*t,5.801+.106*sin(t*PI*1.5)-.21*t),.008);
}
function sash(g){
 const belt=(a,t,r=0)=>{
  let y=4.392+.397*t-.03*cos(a+.22);
  let [x,_,z]=chest(a,y,.043+r);
  return [x,y,z]
 };
 grid(g,leather,80,16,(u,t)=>belt(tau*(u-.5),t));
 for(let i of [0,.09,.935,1])border(g,i===.09||i===.935?thread:gold,t=>belt(t*tau-PI,i,.007),.012,80);
 for(let i=0;i<3;i++){
   let fn=(u,t)=>belt((u-.5)*tau,.225+.131*i+.14*sin(tau*u-.64+i*.51)+t,.018+i*.007);
   grid(g,i===1?red:ruby,80,6,(u,t)=>fn(u,t*.24));
   border(g,i===2?coral:trim,t=>fn(t,.24),.013,70)
 }
 let buckle=group(g,.011,4.557,.387);buckle.rotation.z=.005;buckle.scale.set(.952,.746,.96);
 for(let s of [-1,1]){
  for(let i=0;i<2;i++)border(buckle,gold,t=>[s*(.137+.185*sin(PI*t)),.08*sin(tau*t)+i*.054-.024,-.067*sin(t*PI)],.016,23);
 }
 oval(buckle,gold,[0,0,0],.192,.194,.055);oval(buckle,lacquer,[0,0,.027],.173,.177,.05);
 blossom(buckle,0,0,.075,.143);oval(buckle,jade,[0,0,.113],.044);
}
// 앉은 자세: 서 있을 때의 비틀림과 기울기를 뺀 몸통 (만든 높이, 맞춘 높이, 앞뒤, 폭, 두께)
const fit=[
 [3.61,3.907,-.03,.75,.764],[3.88,4.047,-.025,.771,.79],[4.08,4.223,-.017,.794,.804],
 [4.35,4.53,.003,.754,.804],[4.58,4.785,.014,.697,.782],[4.77,4.941,.011,.706,.777],
 [5.02,5.122,.005,.731,.784],[5.24,5.278,.007,.768,.795],[5.49,5.49,.012,.751,.807],
 [5.86,5.894,.009,.761,.803],[6.11,6.166,.003,.761,.799],[6.38,6.437,0,.775,.82],[6.83,6.833,0,.78,.84]
];
export function fitted(x,y,z){const [h,cz,w,d]=at(fit,y);return [x*w,h,cz+z*d]}
/** 저고리와 허리띠. 치마와 다리는 탁자에 가려 만들지 않는다 */
export function outfit(g){
 jacket(g);sash(g);batch(g);
 for(const o of g.children){
  if(!o.isMesh)continue; // 합치고 남은 빈 묶음
  const p=o.geometry.attributes.position;
  for(let i=0;i<p.count;i++)p.setXYZ(i,...fitted(p.getX(i),p.getY(i),p.getZ(i)));
  o.geometry.computeVertexNormals()
 }
}
