import { mat, batch, grid, loft, oval, tube, at, C, sin, cos, mix, gauss, smooth, PI, tau, abs } from '../shared/mesh.js';
import { bareHand, UPPER, FORE } from '../shared/seated.js';

const wool=mat(0x202747,.73,0,{emissive:0x101937,emissiveIntensity:.67}), facing=mat(0x333e65,.53,.1,{emissive:0x1b2847,emissiveIntensity:.56}), edge=mat(0x696784,.55,.18);
const white=mat(0xe8edff,.74,0,{emissive:0x869ed7,emissiveIntensity:.17}), pearl=mat(0xbfbcd1,.48,.22), piping=mat(0x100f20,.74);
const silver=mat(0xd6dcf9,.3,.53), silverDark=mat(0x646a88,.31,.48);
const wine=mat(0x741d43,.48), stripe=mat(0xc17795,.46,.1), velvet=mat(0x411530,.46);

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
  for (const y of [4.493,4.857,5.221]) button(g,0,y,depth(0,y)+.019,.037);
}
function necktie(g) {
  const tie=(u,t)=>{
    const y=mix(5.34,6.191,t), x=(2*u-1)*(.081-.042*t)*smooth((t+.115)/.49);
    return chest(x,y,.026+.011*sin(PI*u)+.022*gauss(y-6.18,.087));
  };
  grid(g,wine,20,46,tie);
  for (let i=0;i<4;i++) {
    for (const [m,d,w] of [[velvet,0,.044],[stripe,.053,.009]]) {
      grid(g,m,16,4,(u,t)=>{
        const [x,y,z]=tie(u,.04+.223*i+.079*u+d+w*t);
        return [x,y,z+.002];
      });
    }
  }
  loft(g,wine,[[6.147,.036,.023,0,.304],[6.18,.044,.03,0,.307],
    [6.27,.062,.038,0,.252],[6.301,.051,.024,0,.236],[6.321,.032,.009,0,.221]],null,30,20);
  tube(g,silver,t=>chest(.138*t-.069,5.782+.01*t,.059),.009,12);
  oval(g,silver,[0,5.787,depth(0,5.787)+.064],.022,.022,.012);
  oval(g,velvet,[0,5.787,depth(0,5.787)+.073],.013,.013,.008);
}
function crest(g) {
  // 방패 문장과 궤도를 도는 별
  const badge=(a,r)=>chest(.362+.09*r*sin(a),5.677+.095*r*(cos(a)-.26*cos(2*a)),.018);
  grid(g,piping,44,10,(u,t)=>badge(u*tau,t));
  for (const r of [.84,1]) tube(g,r===1 ? silver : edge,t=>badge(t*tau,r),.004,36);
  tube(g,silver,t=>{
    const a=t*4.8+.56;
    return chest(.362+.038*sin(a),5.67+.042*cos(a),.026);
  },t=>.011*sin(PI*t),27,6);
  for (let j=0;j<4;j++) {
    const a=j*PI/2;
    tube(g,silver,t=>chest(.348+.03*sin(a)*t,5.69+.033*cos(a)*t,.028),t=>.009*(1-t),6,5);
  }
  tube(g,facing,t=>chest(.253+.223*t,5.789+.03*t,.015),.016,22);
  tube(g,edge,t=>chest(.253+.223*t,5.793+.03*t,.032),.004,22);
}
export function outfit(g) {
  jacket(g);
  necktie(g);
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
