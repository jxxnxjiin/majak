import { mat, batch, grid, loft, oval, tube, at, C, sin, cos, mix, gauss, smooth, PI, tau, abs } from '../shared/mesh.js';
import { bareHand, UPPER, FORE } from '../shared/seated.js';

const wool=mat(0x1f1e27,.72,0,{emissive:0x12121b,emissiveIntensity:.6}), facing=mat(0x33313f,.5,.1,{emissive:0x1a1924,emissiveIntensity:.5}), edge=mat(0xd9a548,.38,.55);
const white=mat(0xe8edff,.74,0,{emissive:0x869ed7,emissiveIntensity:.17}), pearl=mat(0xbfbcd1,.48,.22), piping=mat(0x100f20,.74);
const silver=mat(0xffd27a,.28,.6), silverDark=mat(0xa8752c,.34,.5); // 금단추
const satin=mat(0x159a92,.42,.08,{emissive:0x06403d,emissiveIntensity:.4}), satinDark=mat(0x0c625f,.45);

const coat=[
  [3.89,.53,.327],[4.18,.559,.353],[4.55,.485,.312],[4.91,.451,.295],
  [5.18,.465,.314],[5.5,.517,.36],[5.73,.559,.369],[5.95,.58,.314],
  [6.117,.603,.254],[6.213,.602,.206],[6.245,.538,.183],[6.256,.307,.16],[6.271,.165,.135],
];
function depth(x,y) {
  const [w,d]=at(coat,y);
  return d*Math.sqrt(Math.max(0,1-(x/w)**2));
}
function chest(x,y,d=0) {
  return [x,y,depth(x,y)+d];
}
function button(g,x,y,z,r) {
  oval(g,piping,[x,y,z],r*1.08,r*1.08,r*.36);
  oval(g,silver,[x,y,z+.009],r,r,r*.38);
  oval(g,silverDark,[x,y,z+.016],r*.74,r*.74,r*.3);
  oval(g,silver,[x,y,z+.021],r*.35,r*.35,r*.22);
}
function jacket(g) {
  loft(g,wool,coat,(x,y,z,a)=>{
    const fold=.008*gauss(y-5.13,.24)*sin(41*y+4*cos(a*5));
    return [x+fold*sin(a),y,z+fold*cos(a)];
  },86,100);
  loft(g,mat(0xffffff,.65,0,{emissive:0xffd9eb,emissiveIntensity:.085}),[
    [6.19,.209,.161],[6.29,.149,.142],[6.426,.129,.134],[6.57,.138,.144],[6.74,.194,.172],
  ],null,44,32,(x,y)=>C(0xffdcd9).lerp(C(0x99556c),.53*smooth((y-6.31)/.21)));

  const width=y=>.196*smooth((y-5.34)/.84)+.005-.066*smooth((y-6.16)/.11);
  grid(g,white,36,50,(u,t)=>{
    const y=mix(5.34,6.274,t);
    return chest((2*u-1)*width(y),y,.012);
  });
  // 세운 깃과 접어 내린 셔츠 깃
  const collar=(a,t)=>[(.155+.025*(1-t))*sin(a),6.237+.139*t-.025*cos(a),.009+(.173+.051*(1-t))*cos(a)];
  grid(g,white,72,14,(u,t)=>collar((u-.5)*tau,t));
  tube(g,pearl,t=>collar((t-.5)*tau,1),.0045,56);
  for (const s of [-1,1]) {
    // 재킷 깃의 접힌 선
    const lapel=(u,t)=>{
      const y=mix(5.34,6.072,t);
      const x=mix(width(y)-.004,.385*t**.85,u);
      return chest(s*x,y-.033*u*t,.052+.018*sin(PI*u)+.009*t);
    };
    grid(g,facing,22,48,lapel);
    tube(g,edge,t=>lapel(1,t),.006);
    tube(g,piping,t=>lapel(0,t),.006);
    tube(g,edge,t=>lapel(t,1),.005);
    const fold=(u,t)=>{
      const x=mix(.182-.048*t,.295+.064*t,u);
      const y=mix(6.054,6.247-.087*u,t);
      return chest(s*x,y,.049+.018*sin(PI*u)-.008*t);
    };
    grid(g,facing,26,20,fold);
    tube(g,edge,t=>fold(1,t),.006);
    tube(g,edge,t=>fold(t,1),.004);
    tube(g,piping,t=>fold(t,.067),.004);
    const point=(u,t)=>{
      const x=s*mix(.042+.132*u,.143,t);
      const y=mix(6.345-.067*u,6.039,t);
      const z=mix(.243-.049*u,.335,t)+.054*sin(PI*t);
      return [x,y,z];
    };
    grid(g,white,21,26,point);
    for (const u of [0,1]) tube(g,pearl,t=>point(u,t),.004,22);
    tube(g,piping,t=>chest(s*(.35-.06*sin(PI*t)),4.18+1.47*t,.004),.005,42);
    tube(g,edge,t=>chest(s*(.279+.122*t),4.967+.04*t,.014),.009,15);
  }
  tube(g,piping,t=>chest(.042,4.11+1.25*t,.01),.007,42);
  // 두 줄 단추
  for (const s of [-1,1]) for (const y of [4.493,4.857,5.221]) button(g,s*.135,y,depth(.135,y)+.019,.034);
}
/** 목에 맨 커다란 리본 */
function ribbon(g) {
  const y=6.17, z=.335;
  for (const s of [-1,1]) {
    // 고리: 가운데는 조이고 바깥은 부푼다
    grid(g,satin,34,20,(u,t)=>{
      const a=u*tau, w=.026+.062*smooth(t*1.25)-.03*smooth((t-.86)/.14);
      const crease=.007*cos(5*a)*(1-t); // 매듭 쪽으로 모이는 주름
      return [s*(.02+.2*t),y+.022*t+w*sin(a),z-.05*t+(.022*sin(PI*t)+crease)*cos(a)+.008];
    });
    // 늘어진 꼬리
    grid(g,satin,14,26,(u,t)=>{
      const x=s*(.02+.105*t+(u-.5)*(.05+.055*t)), h=y-.03-.4*t-.035*(s>0 ? u : 1-u)*t;
      return [x,h,depth(x,h)+.052+.012*sin(PI*u)+.008*sin(9*t)];
    });
  }
  oval(g,satinDark,[0,y,z+.028],.042,.05,.032);
}
/** 가슴의 장난감 요요 문장 */
function crest(g) {
  const at=(x,y,d)=>chest(.35+x,5.69+y,d);
  for (const [m,r,d] of [[edge,.072,.02],[facing,.06,.025],[edge,.026,.03]]) grid(g,m,36,3,(u,t)=>at(r*t*sin(u*tau),r*t*cos(u*tau),d));
  tube(g,edge,t=>at(.07*cos(t*2.6)+.012*t,.03+.11*t,.024),.005,24);
}
export function outfit(g) {
  jacket(g);
  ribbon(g);
  crest(g);
  batch(g);
}

const skin=mat(0xffd8d3,.63), nails=mat(0xe6a3b2,.4);
export function hand(g) {
  bareHand(g,skin,nails);
  loft(g,skin,[[-.107,.073,.061],[-.03,.084,.064],[.014,.091,.069]],null,24);
}
function sleeve(g,rows,elbow) {
  loft(g,wool,rows,(x,y,z,a)=>{
    const dist=y-elbow;
    const r=.009*sin(41*dist+2.4*sin(a*2))*gauss(abs(dist)-.19,.15)+.002*cos(7*a+3*y);
    return [x+r*sin(a),y,z+r*cos(a)];
  },50,60);
}
export function upperArm(g) {
  sleeve(g,[[-.166,.004,.003],[-.137,.112,.114],[-.08,.161,.169],[.012,.186,.197],
    [.146,.189,.195],[.35,.167,.175],[.68,.146,.156],[.85,.158,.158],[1,.146,.144],[UPPER,.144,.144]],UPPER);
  oval(g,wool,[0,UPPER,0],.145);
  batch(g);
}
export function foreArm(g) {
  sleeve(g,[[0,.143,.143],[.147,.158,.155],[.28,.149,.153],[.49,.146,.148],
    [.78,.134,.136],[.92,.132,.13],[.966,.132,.129]],0);
  const cuff=FORE-.136;
  loft(g,white,[[cuff-.04,.116,.115],[cuff,.117,.116],[FORE-.015,.111,.109],[FORE,.106,.105],[FORE+.004,.064,.061]],null,40);
  for (const [m,y,r,w] of [[edge,cuff-.038,.133,.005],[piping,cuff+.006,.132,.011],[pearl,FORE-.022,.111,.004]]) {
    tube(g,m,t=>[r*sin(t*tau),y,r*cos(t*tau)],w,40);
  }
  for (const y of [.758,.828,.898]) button(g,0,y,.136,.022);
  batch(g);
}
