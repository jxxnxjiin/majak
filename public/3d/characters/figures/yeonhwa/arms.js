import {T,batch,damask,group,grid,loft,section,mat,gold,jade,red,ruby,skin,cloth,oval,tube,at,mix,gauss,sin,cos,PI,tau} from './mesh.js';
const leather=mat(0x21192b,.395,.18),trim=mat(0x633142,.41,.24),thread=mat(0xe2984b,.5,.44),pants=mat(0x2c2539,.63,.08),satin=damask(mat(0xab1727,.49,.14)),lacquer=mat(0x600e22,.33,.24),nail=mat(0xffcaba,.38);
function wrap(g,m,rows,h,w,r=.01){
 tube(g,m,t=>{let a=t*tau,[x,y,z]=section(rows,h,a);return[x+w*sin(a),y,z+w*cos(a)]},r,40)
}
export function hand(g,up=false){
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
 // Leather half glove with a scalloped edge and decorative hand guard
 grid(g,leather,32,16,(u,t)=>{
  let a=t*tau,h=mix(-.073,.225+.011*cos(3*a),u),[x,y,z]=section(palm,h,a);
  return [x+.012*sin(a),y,z+.012*cos(a)]
 });
 for(let h of [.189,.213])wrap(g,h===.213?gold:ruby,palm,h,.015,.007);
 oval(g,lacquer,[.014,.106,-.087],.095,.081,.017);
 oval(g,gold,[.014,.119,-.102],.049,.049,.009);
 oval(g,jade,[.014,.119,-.11],.032,.032,.013)
}
/** 어깨에서 팔꿈치 (+y 로 뻗는다) */
export const UPPER=1.06,FORE=1.09;
export function upperArm(g){
 loft(g,skin,[[.2,.12,.122],[.5,.122,.126],[.72,.111,.116],[.95,.105,.11],[UPPER,.106,.11]],null,32);
 oval(g,skin,[0,UPPER,0],.108,.108,.112);
 const slim=group(g);slim.scale.set(.72,1,.743);
 const cap=group(slim);cap.scale.set(.911,.813,.912);
 const sleeve=[[-.232,.003,.002],[-.185,.172,.169],[-.096,.256,.266],[.11,.313,.328],[.299,.321,.32],[.404,.287,.289],[.484,.217,.23],[.515,.212,.226]];
 const fluted=(x,y,z,a,t)=>{let d=.016*sin(12*a+3*t)*(.29+gauss(t-.776,.204));return[x+d*sin(a),y,z+d*cos(a)]};
 loft(cap,satin,sleeve,fluted,64);
 for(let i=0;i<12;i++)tube(cap,i%3?ruby:thread,t=>{
   let a=(i*tau-3*t)/12,y=mix(-.157,.446,t);return fluted(...section(sleeve,y,a),a,t)
 },.006,20);
 const hem=[[.443,.264,.271],[.471,.255,.26],[.518,.232,.24],[.617,.217,.224],[.641,.212,.217]];
 loft(cap,cloth,hem);
 for(let h of [.453,.581,.633])wrap(cap,gold,hem,h,.004,h===.581?.006:.014);
 batch(g)
}
/** 팔꿈치에서 손목 */
export function foreArm(g){
 loft(g,skin,[[0,.106,.11],[.14,.112,.117],[.3,.112,.118],[.5,.1,.107]],null,32);
 const fore=group(g),l=FORE;fore.scale.set(.702,1,.717);
 let shape=[[.256,.143,.145],[.296,.155,.158],[.551,.133,.147],[l-.121,.093,.103],[l-.02,.071,.06],[l+.012,.037,.032]];
 fore.scale.set(.702,1,.717);loft(fore,skin,shape);
 const guard=[[.21,.174,.187],[.255,.189,.198],[.373,.185,.186],[.526,.158,.168],[l-.189,.124,.134],[l-.12,.124,.122],[l-.059,.137,.129],[l-.009,.129,.12],[l+.014,.103,.106]];
 loft(fore,leather,guard);
 for(let h of [.237,.305,l-.164,l-.041])wrap(fore,gold,guard,h,.008,.013);
 for(let j=0;j<3;j++){
  tube(fore,j===1?red:lacquer,t=>{
   let a=t*tau+.12,y=.357+j*.12+.11*t,[x,_,z]=section(guard,y,a);return[x+.009*sin(a),y,z+.009*cos(a)]
  },.025,42)
 }
 for(let i=0;i<5;i++){
  let a=i*tau/5;
  tube(fore,gold,t=>{let [x,y,z]=section(guard,mix(.309,l-.163,t),a);return [x+.021*sin(a),y,z+.021*cos(a)]},t=>.015*sin(PI*t))
 }
 wrap(fore,ruby,guard,l-.1,.009,.035);
 batch(g)
}
