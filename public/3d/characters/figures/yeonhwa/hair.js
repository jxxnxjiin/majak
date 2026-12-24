import {noShadow,T,group,grid,loft,arc,mat,ink,gold,bright,jade,red,ruby,coral,oval,tube,at,C,v,mix,clamp,smooth,gauss,sin,cos,sqrt,PI,tau,abs,pow,max,min,spline} from '../shared/mesh.js';
const hair=mat(0x191425,.34,.16),silk=mat(0x292034,.365,.21),sheen=mat(0x49364a,.4,.32),fine=mat(0x745164,.38,.37);
noShadow(silk,sheen,fine);
export function blossom(g,x,y,z,r,rot=0){
 const f=group(g,x,y,z);f.rotation.z=rot;
 for(let i=0;i<5;i++){
   let p=group(f);p.rotation.z=tau*i/5;
   oval(p,gold,[0,r*.53,0],.364*r,.53*r,.134*r,[.24,0,0]);
   oval(p,coral,[0,r*.53,.076*r],.316*r,.49*r,.125*r,[.24,0,0]);
   oval(p,ruby,[0,r*.32,.144*r],.16*r,.31*r,.066*r,[.24,0,0]);
   oval(p,bright,[0,r*.35,.22*r],.054*r)
 }
 oval(f,bright,[0,0,r*.18],r*.225);return f
}
function lock(g,pts,w,thick,m=hair,count=6){
 let path=spline(pts);
 function p(t,a,f=1){
  let q=v(...path(t)),D=v(...path(min(1,t+.001))).sub(v(...path(max(0,t-.001)))).normalize();
  let X=v().crossVectors(D,v(0,0,1)).normalize(),N=v().crossVectors(X,D).normalize();
  let k=pow(max(0,sin(PI*(.07+t*.93))),.68)*(.99-.21*t);
  return q.addScaledVector(X,w*k*sin(a)*f).addScaledVector(N,thick*k*cos(a)*f).toArray()
 }
 grid(g,m,16,40,(u,t)=>p(t,u*tau));
 for(let j=0;j<count;j++)tube(g,j%3===1?sheen:(m===hair?silk:ink),t=>p(t,2.36*(j/count-.46)+.12*sin(t*5),1.005),t=>(.0009+.0012*(j%3))*sin(PI*t),30,4)
}
export function hairdo(g){
 const cap=(a,t,bump=0)=>{
   let end=1.15+.083*cos(5*a)*gauss(a,.54)+.38*smooth((abs(a)-.54)/.74)+1.14*smooth((abs(a)-1.21)/1.03);
   let b=t*end,A=a+sin(PI*t)*.128*sin(a*2),w=.528+bump+.005*cos(a*28);
   return [w*sin(b)*sin(A),.105+(.637+bump)*cos(b),-.05+(.59+bump)*sin(b)*cos(A)]
 };
 grid(g,hair,144,52,(u,t)=>cap((u-.5)*tau,t));
 for(let i=0;i<108;i++){
  let a=i/108*tau-PI;
  tube(g,i%6===0?sheen:i%3?silk:ink,t=>cap(a,t,.002),t=>sin(PI*t)*(.0016+.0014*(i%4)),26,4)
 }
 for(let s of [-1,1]){
   const P=pts=>pts.map(([x,y,z])=>[s*x,y,z]);
   const wisps=group(g,s*.413,.22,.247);wisps.name='wisp';
   for(let i=0;i<4;i++)tube(wisps,i===2?silk:hair,t=>[
    s*((.052+i*.011)*sin(5.44*t+i*.32)+.01*t),-.69*t-.052*i*t,.053*t+.034*sin(t*5+.43*i)
   ],t=>(.003+.0014*i)*sin(PI*t),32,5);
   let bun=group(g,s*.486,.464,-.119);
   bun.rotation.z=-s*.69;
   oval(bun,hair,[0,.084,0],.258,.273,.256);
   for(let j=0;j<11;j++){
     let fn=(t,d=0)=>{let a=j*tau/11+2*t+.05*d,b=t*3.03,r=.239*sin(b)+.005;
       return [r*sin(a),.088+.246*cos(b),r*cos(a)]};
     tube(bun,j%3?hair:silk,t=>fn(t),t=>.056*pow(sin(PI*t),.39),26,9);
     for(let k=-1;k<2;k++)tube(bun,k===0?sheen:ink,t=>{
        let [x,y,z]=fn(t,k*2);return [x*1.226,(y-.088)*1.19+.088,z*1.226]
     },t=>sin(PI*t)*.0025,28,4)
   }
   for(let j=0;j<3;j++)arc(bun,j===1?red:gold,0,-.113+j*.03,0,.233+j*.013,.23+j*.013,j===1?.033:.013);
   tube(g,gold,P([[.38,.328,.088],[.752,.66,.089]]),.012);
   oval(g,bright,[s*.77,.675,.089],.042,.025,.024,[0,0,s*.72]);
   tube(g,bright,P([[.473,.337,.128],[.826,.535,.139]]),.009);
   oval(g,jade,[s*.819,.529,.14],.038,.022,.023,[0,0,s*.5]);
   blossom(g,s*.571,.402,.176,.132,s*.34);
   blossom(g,s*.706,.339,.136,.075,-s*.16);
   const tassel=group(g,s*.714,.293,.139);tassel.name='pendant';
   for(let j=0;j<2;j++){
    let d=.14+j*.107;
    tube(tassel,gold,[[0,0,0],[s*j*.027,-d,0]],.004,5);
    oval(tassel,gold,[s*j*.027,-d,0],.018);oval(tassel,jade,[s*j*.027,-d-.032,0],.019,.028,.019);
    oval(tassel,bright,[s*j*.027,-d-.064,0],.017);
    for(let k=-2;k<=2;k++)tube(tassel,k%2?red:coral,t=>[s*j*.027+k*(.004+t*.007),-d-.071-t*(.15-.01*abs(k)),.006*cos(k)],t=>.006*(1-t*.66),8,5)
   }
   lock(g,P([[.34,.46,.25],[.435,.277,.256],[.462,.03,.169],[.395,-.19,.224],[.439,-.383,.203],[.389,-.551,.26]]),.052,.04,hair);
   lock(g,P([[.38,.399,.307],[.44,.237,.242],[.46,.101,.192],[.49,-.223,.192],[.537,-.386,.156]]),.017,.015,silk);
   lock(g,P([[.298,.448,.344],[.396,.285,.337],[.415,.122,.289],[.387,-.045,.288],[.42,-.228,.304]]),.033,.024);
   lock(g,P([[.06,.564,.34],[.218,.548,.372],[.395,.427,.282],[.488,.24,.169],[.464,-.012,.143]]),.123,.054,hair,9)
 }
 lock(g,[[-.138,.427,.408],[-.056,.5,.448],[.119,.441,.493],[.274,.301,.441],[.394,.187,.303],[.436,.05,.219]],.123,.068,silk,11);
 lock(g,[[-.124,.456,.406],[-.115,.377,.492],[.005,.307,.531],[.182,.24,.485],[.297,.163,.407]],.067,.029,hair,8);
 lock(g,[[-.129,.393,.449],[-.1,.309,.513],[.009,.246,.534],[.125,.188,.5]],.015,.011,silk,2);
 lock(g,[[-.055,.545,.351],[-.221,.484,.415],[-.316,.328,.407],[-.408,.183,.28],[-.433,.045,.215]],.104,.048,hair,11);
 lock(g,[[-.09,.452,.416],[-.19,.361,.493],[-.237,.252,.46],[-.334,.132,.366]],.055,.021,silk);
 lock(g,[[-.094,.432,.438],[-.163,.341,.488],[-.187,.22,.488],[-.246,.131,.435]],.015,.008,hair,2);
}
