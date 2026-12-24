import { T, grid, tube, oval, mat, batch, C, mix, gauss, sin, cos, smooth, PI, tau, abs } from '../shared/mesh.js';

const black=mat(0x0c0c19,.43,.12), satin=mat(0x21253e,.45,.15), glint=mat(0x484761,.4,.21);
const silk=mat(0xffffff,.415,.13,{emissive:0x121737,emissiveIntensity:.5});

// 빛이 모이는 띠를 머릿결마다 조금씩 어긋나게 한다.
function gloss(a,y) {
  const grain=.5+.26*sin(61*a)+.24*cos(109*a);
  const band=gauss(y-.358+.057*sin(3*a)+.016*cos(53*a),.068);
  return C(0x0a0a17).lerp(C(0x262a49),.12+grain*.37)
    .lerp(C(0x8c97ed),band*(.122+.48*grain)*(.58+.42*cos(a*4-.49)));
}
function crown(g) {
  const cap=(a,t,bump=0)=>{
    const b=t*(1.436+.02*cos(a*15)+.72*smooth((abs(a)-.69)/.82));
    const w=.512+bump+.003*cos(32*a);
    return [w*sin(b)*sin(a),.107+(.635+bump)*cos(b),-.05+(.585+bump)*sin(b)*cos(a)];
  };
  grid(g,silk,188,52,(u,t)=>cap((u-.5)*tau,t),(x,y,z,u)=>gloss((u-.5)*tau,y));
  for (let i=0;i<86;i++) {
    const a=(i/86-.5)*tau;
    tube(g,i%5 ? black : satin,t=>cap(a,t,.002),t=>.002*sin(PI*t),25,4);
  }
  // 안쪽은 네온이 턱 옆으로 비치지 않게 막는다.
  const lining=mat(0x0d0c18,.96,0,{emissive:0x11132a,emissiveIntensity:.79});
  for (const s of [-1,1]) grid(g,lining,28,18,(u,t)=>{
    const a=mix(1.11,2.68,u);
    return [s*(.465-.061*t)*sin(a),.105-(.603-.091*u+.02*cos(29*u))*t,-.07+.446*cos(a)];
  });
  // 일자로 자른 앞머리 끝을 가닥별로 나눈다.
  const cut=[-.86,-.655,-.524,-.337,-.265,-.07,.073,.134,.326,.481,.57,.738,.86];
  for (let j=0;j<cut.length-1;j++) {
    const fringe=(u,t,bump=0)=>{
      const split=(u-.5)*.016*smooth((t-.76)/.24);
      const a=mix(cut[j]-.012,cut[j+1]+.012,u)-split+.033*sin(PI*t+j*.41)*t;
      const end=.166-.018*abs(a)+.003*cos(j*4)+.004*(u-.5)*sin(11*j)+.002*cos(u*PI);
      const b=mix(.37,Math.acos((end-.107)/.647),t);
      const d=.008*cos(7*u)+.004*sin(15*j)+bump;
      return [(.53+d)*sin(a)*sin(b),.107+.647*cos(b),-.05+(.609+d)*cos(a)*sin(b)];
    };
    grid(g,silk,18,38,(u,t)=>fringe(u,t),(x,y,z,u,t)=>gloss(mix(cut[j],cut[j+1],u),y)
      .multiplyScalar(.74+.28*sin(u*PI)+.12*sin(21*u+j)));
    for (let k=0;k<5;k++) tube(g,k===3 ? satin : black,t=>fringe((k+.21)/5,t,.001),
      t=>.0017*sin(PI*t)**.46,32,4);
  }
  for (const s of [-1,1]) {
    // 턱을 감싸는 옆머리
    for (let j=0;j<5;j++) {
      const lock=(u,t,d=0)=>{
        const a=.789+.172*j+.202*u+.02*sin(4*t+j);
        const y=mix(.586,[-.353,-.392,-.47,-.518,-.553][j]-.052*u+.014*cos(4*u+j),t);
        const r=Math.sqrt(1-Math.max(0,(y-.104)/.668)**2);
        const w=.54+.009*sin(7*u+j)+d-.022*smooth((.12-y)/.52)-.083*smooth((y-.29)/.29);
        return [s*(w*r*sin(a)+.012*sin(t*5+j*.23)),y,
          -.046+(.606+d+.008*sin(6*u)-.075*smooth((y-.28)/.3))*cos(a)*r-.04*t*t+.026*sin(4*t)];
      };
      grid(g,silk,17,37,(u,t)=>lock(u,t),(x,y,z,u)=>gloss(s*(.789+.172*j+.202*u),y));
      for (let k=0;k<5;k++) tube(g,k===1 ? satin : black,t=>lock(.04+k*.21,t,.002),
        t=>.0024*sin(PI*t)**.49,33,4);
    }
    for (let j=0;j<4;j++) tube(g,j===1 ? satin : black,t=>[
      s*(.38+.006*j+.016*sin(4*t+.2*j)-.049*t*t),.256-(.579+.021*j)*t,
      .358-.071*t-.012*j+.02*sin(PI*t)],
    t=>.004*(1-t**4),32,5);
  }
}

function hairpin(g) {
  const silver=mat(0xe0e4ff,.25,.52), onyx=mat(0x24213c,.25,.42);
  const pin=(a,y,d=0)=>{
    const r=Math.sqrt(1-((y-.104)/.668)**2);
    return [-(.564+d)*r*sin(a),y,-.043+(.639+d)*r*cos(a)];
  };
  for (const i of [0,1]) tube(g,silver,t=>pin(.915+.427*t,.199+.061*t+.043*i),.0065,24);
  const a=1.04, y=.234;
  oval(g,onyx,pin(a,y,.004),.026);
  for (let j=0;j<4;j++) {
    const b=j*PI/2;
    tube(g,silver,t=>pin(a+.07*sin(b)*t,y+.05*cos(b)*t,.034),t=>.014*(1-t),9,5);
  }
}

// 어깨 앞으로 내린 긴 가닥
function sidelocks(g) {
  for (let j=0;j<4;j++) {
    const strand=(u,t,d=0)=>{
      const y=mix(.285,-1.83+.078*j-.126*u+.021*cos(5*u+j),t);
      const f=smooth((.04-y)/.74), width=.104-.008*j;
      const base=.402+.031*j+width*(u-.48);
      const end=.384+.06*j+width*(u-.48)*(1-.85*t**4)+.022*sin(5*t+j*.71)-.031*t**5;
      const x=mix(base,end,f)-.038*smooth((y-.06)/.22);
      const z=.098+.355*f-.031*j+.032*sin(PI*u)-.029*u+.013*sin(8*t+j)+d;
      return [-x,y,z];
    };
    grid(g,silk,18,45,(u,t)=>strand(u,t),(x,y,z,u)=>gloss(1.4+u*.14,y)
      .multiplyScalar(.62+.68*sin(PI*u)+.27*gauss(y+.81,.17)));
    for (let k=0;k<6;k++) tube(g,k===1 ? glint : k%2 ? satin : black,t=>strand((k+.1)/6,t,.002),
      t=>.0024*sin(PI*t)**.5,36,4);
  }
}

// 뿌리는 머리, 끝은 몸통에 고정한다. 두 뼈 사이에서만 휜다.
export function hairdo(inner) {
  crown(inner);
  hairpin(inner);
  const back=new T.Group();
  function strand(u,t,d=0) {
    const a=(u-.5)*3.69;
    const y=mix(.353,-2.53+.196*a*a+.057*sin(17*a)+.024*cos(49*a),t);
    const r=Math.sqrt(1-Math.max(0,(y-.11)/.64)**2), f=smooth((.22-y)/.944);
    const ripple=.011*sin(24*a+.64*t)+.006*cos(47*a)+d;
    const x=mix((.482+.046*smooth((.353-y)/.34))*sin(a)*r,(.61+.033*sin(4*t))*sin(.83*a),f);
    const z=mix(-.052-(.539+.073*smooth((.353-y)/.34))*cos(a)*r,-.463-.229*cos(.99*a)-.085*t,f);
    return [x+ripple*sin(a),y,z-ripple*cos(a)];
  }
  grid(back,silk,218,74,(u,t)=>strand(u,t),(x,y,z,u)=>gloss((u-.5)*3.72+PI,y)
    .multiplyScalar(.79+.27*sin(117*u)+.21*cos(304*u)+.2*gauss(y+1.38,.36)));
  for (let j=0;j<92;j++) {
    const u=(j+.4)/92;
    tube(back,j%8===0 ? glint : j%3 ? black : satin,t=>strand(u,t,.003),
      t=>(.0016+.001*(j%3))*sin(t*PI)**.44,45,4);
  }
  for (const s of [0,1]) {
    // 귀 뒤에서 벌어지는 두 겹을 속머리로 잇는다.
    grid(back,silk,25,28,(u,t)=>{
      const [x,y,z]=strand(s,.09+.31*t);
      const reach=u*(1-smooth((t-.48)/.52));
      return [x*(1-.45*reach),y,z+.24*reach];
    },(x,y,z,u)=>gloss(1.6+u*.26,y));
    for (let j=0;j<5;j++) tube(back,j%2 ? black : satin,t=>{
      const [x,y,z]=strand(s,t);
      return [x+(2*s-1)*(.014*j+.025*sin(5*t+j*.3))*sin(PI*t),y+.08*j*t,z+.015*j*sin(PI*t)];
    },t=>.009*sin(PI*t)**.43,42,5);
  }
  const front=new T.Group();
  sidelocks(front);
  batch(front);
  batch(back);
  inner.updateMatrix();
  const head=inner.parent;
  const meshes=[...back.children,...front.children].map(o=>{
    const geo=o.geometry.applyMatrix4(inner.matrix), pos=geo.attributes.position;
    const idx=[], weights=[];
    for (let i=0;i<pos.count;i++) {
      const w=o.parent===front ? smooth((.18-pos.getY(i))/.87) : smooth((.407-pos.getY(i))/1.174);
      idx.push(0,1,0,0);
      weights.push(1-w,w,0,0);
    }
    geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(idx,4));
    geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
    const mesh=new T.SkinnedMesh(geo,o.material);
    mesh.frustumCulled=false;
    head.add(mesh);
    return mesh;
  });
  const skeleton=new T.Skeleton([head,head]);
  for (const mesh of meshes) mesh.bind(skeleton,new T.Matrix4());
  return {
    attach(body) {
      skeleton.bones[1]=body;
      skeleton.boneInverses[1].makeTranslation(head.position);
    },
    dispose() { skeleton.dispose(); },
  };
}
