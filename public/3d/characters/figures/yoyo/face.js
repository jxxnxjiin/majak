import { T, grid, group, tube, mat, at, C, sin, cos, abs, max, min, mix, gauss, smooth, PI, tau } from '../shared/mesh.js';
import { irisMaps } from '../shared/iris.js';

// 턱에서 정수리까지의 폭, 깊이, 중심
const profile = [
  [-.536,.003,.006,.218], [-.524,.063,.11,.202], [-.49,.12,.191,.176],
  [-.43,.191,.26,.127], [-.35,.266,.334,.079], [-.255,.339,.399,.036],
  [-.153,.396,.444,.01], [-.078,.421,.459,.001], [.02,.432,.465,-.006],
  [.143,.446,.48,-.012], [.26,.447,.483,-.026], [.41,.419,.457,-.04],
  [.55,.346,.387,-.053], [.658,.181,.226,-.066], [.695,.002,.004,-.07],
];
const nose = [
  [-.247,0,.06], [-.211,.016,.062], [-.192,.06,.056], [-.164,.12,.054],
  [-.14,.127,.054], [-.09,.109,.052], [.002,.066,.058], [.1,.019,.08], [.205,0,.085],
];
const spot = (x,y,w,h) => gauss(x,w)*gauss(y,h);
function front(x,y,[w,d,c] = at(profile,y)) {
  const [rise,width] = at(nose,y), a = abs(x), u = a/w;
  return c + d*max(0,1-u*u)**.435 + smooth(4-4*u)*(
    rise*gauss(x,width) + .033*spot(a-.053,y+.169,.032,.027)
    - .033*spot(a-.185,y-.006,.13,.076) + .013*spot(a-.196,y-.091,.17,.055)
    + .024*spot(a-.22,y+.103,.128,.095) + .017*spot(x,y+.296,.157,.068)
    + .004*spot(a-.021,y+.244,.016,.034) - .008*spot(x,y+.371,.095,.029)
    + .025*spot(x,y+.445,.097,.058));
}
function tint(x,y,z) {
  const a = abs(x), color = C(0xffdcd9), f = smooth(z*4);
  const blend = (hex,k) => color.lerp(C(hex),f*k);
  blend(0xfff5ef,.46*spot(a,y-.08,.26,.39));
  blend(0xef8ea5,.32*spot(a-.254,y+.114,.115,.062));
  blend(0x8c526c,.31*spot(a-.223,y-.033,.155,.055));
  blend(0xc58397,.23*spot(a-.221,y+.048,.115,.023));
  blend(0xf7939b,.29*spot(a,y+.159,.079,.05));
  blend(0x9c5b67,.48*spot(a-.05,y+.192,.051,.018));
  blend(0xea9eac,.31*spot(a,y+.294,.137,.054));
  blend(0xab616e,.18*spot(a,y+.337,.075,.014));
  blend(0x784555,.36*smooth((y-.068)/.129));
  blend(0x7a4859,.34*smooth((a-.279)/.11));
  return color;
}
const soft = (roughness=.64) => mat(0xffffff,roughness,0,{emissive:0xffd9eb,emissiveIntensity:.14});

export function face(g) {
  grid(g,soft(),224,168,(u,t) => {
    const a=(u-.5)*tau, y=mix(-.536,.695,t), row=at(profile,y), [w,d,c]=row, x=w*sin(a);
    return [x,y,cos(a)>0 ? front(x,y,row) : c+d*cos(a)];
  },tint);
  const maps=irisMaps([[11,10,20],[61,67,92],[74,77,111]]);
  const iris=new T.MeshBasicMaterial({map:maps.away,side:T.DoubleSide,vertexColors:true});
  const ink=mat(0x100c1a,.67), crease=mat(0x96586c), brow=mat(0x2b1c2c);
  const lids=[soft(),soft()], lip=[soft(.44),soft(.33)], seam=mat(0x582037);
  const moving=group(g), shapes=[];
  moving.userData.dynamic=true;

  // 표정은 같은 정점끼리 섞고, 눈을 감을 때는 눈매만 덮어쓴다.
  function morph(build, blink=false) {
    const m=build(0), targets=(blink ? [1,2,3] : [1,2]).map(build);
    for (const key of ['position','normal']) {
      m.geometry.morphAttributes[key]=targets.map(o=>o.geometry.attributes[key]);
    }
    targets.forEach(o=>o.removeFromParent());
    m.updateMorphTargets();
    shapes.push(m);
    return m;
  }
  for (const s of [-1,1]) {
    tube(g,crease,t=>{
      const x=.024+.04*t, y=-.19+.005*sin(PI*t)+.003*t;
      return [s*x,y,front(x,y)+.001];
    },t=>.0032*sin(PI*t)**.64,18,5);
    const point=(u,t,k)=>{
      const x=.074+.252*u, q=max(0,sin(PI*u))**.8;
      const line=-.015+[.026,.032,-.009,.024][k]*u;
      const bottom=[-.035,-.015,-.03,-.028][k], top=[.054,.038,.043,-.028][k];
      const y=line+q*mix(bottom,top,t);
      return [s*x,y,front(x,y)+.004+q*(.011+(k===3 ? 0 : .04*t*(1-t)))];
    };
    morph(k=>{
      const uv=[];
      const eye=grid(moving,iris,52,17,(u,t)=>{
        const p=point(u,t,k);
        uv.push(.5+(p[0]-s*.19)/.132,.5+(p[1]-.001)/.135);
        return p;
      },(x,y,z,u,t)=>C(0xfffaff).lerp(C(0x785364),.74*t**3+.45*(2*u-1)**4));
      eye.geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      return eye;
    },true);
    for (const top of [0,1]) morph(k=>grid(moving,lids[top],46,9,(u,t)=>{
      const [x,y,z]=point(u,top,k), q=sin(PI*u);
      const h=y+t*q*(top ? (k===3 ? .108 : .041) : -.027);
      return [x,h,mix(z,front(x,h)-.001,t)+.004*q*sin(PI*t)];
    },(x,y,z,u,t)=>C(top ? 0xa06978 : 0xe399a8).lerp(tint(x,y,z),Math.sqrt(t))),true);
    morph(k=>grid(moving,ink,58,4,(u,t)=>{
      const d=u*1.124, tip=max(0,d-1), p=point(min(1,d),1,k);
      p[0]+=s*tip*.209;
      p[1]+=tip*.168+(t-.23)*(.006+.023*u**1.5)*smooth(7-7*u)*smooth(10*u);
      p[2]=max(p[2]-.285*tip,front(p[0],p[1]))+.005;
      return p;
    }),true);
    for (let j=0;j<4;j++) morph(k=>tube(moving,ink,t=>{
      const p=point(.793+j*.054,1,k);
      p[0]+=s*(.016+j*.003)*t;
      p[1]+=.005+.018*t*t;
      p[2]+=.008+.009*t;
      return p;
    },t=>.004*(1-t),7,4),true);
    morph(k=>tube(moving,ink,t=>{
      const p=point(.42+.58*t,0,k);
      p[2]+=.003;
      return p;
    },t=>.003*sin(t*PI),25,5),true);
    morph(k=>tube(moving,crease,t=>{
      const [x,y]=point(.05+.9*t,1,k), h=y+.007+.018*sin(t*PI);
      return [x,h,front(x,h)+.004];
    },t=>.0019*sin(PI*t),30,5));
    morph(k=>grid(moving,brow,42,5,(u,t)=>{
      const x=.081+.262*u;
      const y=[.099,.079,.147][k]+[.017,.034,-.075][k]*u+.011*sin(PI*u)-.02*u**5
        +(t-.5)*(.023-.016*u)*smooth(6-6*u)*smooth(.15+u*11);
      return [s*x,y,front(x,y)+.004];
    }));
  }

  // 웃을 때 한쪽 입꼬리를 더 올린다.
  const mouth=(d,k)=>{
    const q=1-d*d, x=d*[.123,.171,.115][k];
    const y=-.296+[.006,.063,-.039][k]*abs(d)**1.8+[.004,.01,-.003][k]*d
      - .002*cos(d*tau) - [0,.018,-.012][k];
    const gap=q*[.005,.029,.008][k];
    return {x,y,q,gap};
  };
  for (const top of [0,1]) morph(k=>grid(moving,lip[top],68,14,(u,t)=>{
    const {x,y,q,gap}=mouth(2*u-1,k);
    const h=y+(top ? t*q*(.017+.007*gauss(abs(2*u-1)-.27,.21)) : -gap-t*q*.028);
    return [x,h,front(x,h)+.001+q*(.019*(1-t)+(top ? .011 : .015)*sin(t*PI))];
  },(x,y,z,u,t)=>C(top ? 0x922f50 : 0xb53f62).lerp(C(top ? 0xec8492 : 0xffa6af),sin(PI*u)*sin(t*2.17))
    .lerp(C(0xffded6),top ? 0 : .67*spot(x+.029,t-.47,.034,.08))));
  morph(k=>grid(moving,seam,64,6,(u,t)=>{
    const {x,y,q,gap}=mouth(2*u-1,k), h=y-gap*t+.002*q*(1-2*t);
    return [x,h,front(x,h)+.002+.019*q];
  }));
  const teeth=mat(0xfff1f4,.53,0,{emissive:0xdedbff,emissiveIntensity:.42});
  morph(k=>grid(moving,teeth,48,5,(u,t)=>{
    const d=(2*u-1)*.85, {x,y,q,gap}=mouth(d,k);
    const h=y-gap*(.07+.65*t)*(1-d**6);
    return [x,h,front(x,h)+.019*q+(k===1 ? .004 : -.01)];
  }));
  return {
    gaze(name) { iris.map=maps[name]; },
    feel(smile,sad,blink) {
      for (const o of shapes) {
        const w=o.morphTargetInfluences, closed=w.length===3 ? blink : 0;
        w[0]=smile*(1-closed);
        w[1]=sad*(1-closed);
        if (w.length===3) w[2]=closed;
      }
    },
    dispose() { Object.values(maps).forEach(m=>m.dispose()); },
  };
}
