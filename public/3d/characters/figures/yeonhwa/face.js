import {batch,T,group,grid,mesh,loft,arc,mat,skin,shadow,ink,gold,bright,jade,ruby,coral,oval,tube,at,C,v,mix,clamp,smooth,gauss,sin,cos,sqrt,PI,tau,abs,pow,max,min} from './mesh.js';
const skull=[
 [-.553,.005,.01,.211],[-.543,.056,.098,.202],[-.514,.109,.188,.166],[-.47,.17,.251,.136],[-.405,.24,.32,.094],[-.34,.301,.37,.058],[-.26,.361,.415,.025],[-.16,.416,.451,.006],[-.08,.437,.467,-.004],[0,.444,.463,-.012],[.105,.451,.476,-.014],[.22,.46,.49,-.026],[.34,.448,.483,-.043],[.48,.395,.43,-.054],[.58,.308,.347,-.06],[.66,.17,.21,-.07],[.695,.004,.005,-.07]
];
const nose=[[-.26,0,.065],[-.222,.011,.07],[-.203,.053,.055],[-.175,.107,.057],[-.147,.118,.059],[-.11,.116,.06],[-.04,.081,.056],[.044,.046,.067],[.12,.015,.088],[.22,0,.08]];
const G=(x,y,a,b,w,h)=>gauss(x-a,w)*gauss(y-b,h);
export function front(x,y,shape=at(skull,y)){
 let [w,d,c]=shape,xx=abs(x),q=xx/w,[rise,sigma]=at(nose,y);
 let z=c+d*pow(max(0,1-q*q),.42);
 return z+smooth((1-q)*4)*(
  rise*gauss(x,sigma)+.036*G(xx,y,.059,-.175,.034,.03)
  -.035*G(xx,y,.197,.012,.139,.08)+.014*G(xx,y,.204,.105,.16,.055)
  +.022*G(xx,y,.24,-.108,.12,.088)+.016*G(xx,y,0,-.308,.18,.078)
  +.004*G(xx,y,.024,-.253,.016,.036)+.026*G(xx,y,0,-.459,.112,.058)
  -.009*G(xx,y,0,-.391,.116,.026))
}
function makeup(x,y,z){
 x=abs(x);let c=C(0xffc3a7),f=smooth(z*4);
 const tone=(hex,t)=>c.lerp(C(hex),min(1,t*f));
 tone(0xffecd0,.31*G(x,y,0,.153,.255,.38));tone(0xdf665f,.46*G(x,y,.269,-.113,.115,.068));
 tone(0xbc474c,.39*G(x,y,.231,.039,.136,.067));tone(0x8c3b46,.34*G(x,y,.293,.043,.074,.047));
 tone(0xf17c72,.44*G(x,y,.015,-.164,.085,.062));tone(0xad4846,.5*G(x,y,.052,-.203,.056,.019));
 tone(0xe06d64,.5*G(x,y,0,-.311,.147,.05));tone(0xffdbbd,.41*G(x,y,.216,-.073,.067,.021));
 tone(0x713237,.37*smooth((y-.12-.085*gauss(x-.12,.15))/.105));
 tone(0x793b40,.31*smooth((x-.303)/.108));
 tone(0xffd5bb,.5*G(x,y,.052,-.197,.096,.034));
 tone(0x9b4244,.24*G(x,y,0,-.359,.081,.013));
 tone(0xf08b7e,.18*G(x,y,.15,-.29,.034,.02));
 return c
}
/** 눈동자 그림. 평소에는 짙은 갈색이라 들킴 신호(주황, 빨강)와 헷갈리지 않는다 */
const IRIS={
 away:[[20,12,16],[92,52,34],[50,30,18]],
 turning:[[120,50,0],[255,130,0],[120,60,0]],
 watching:[[130,8,0],[255,30,10],[120,10,0]]
};
function irisTexture([base,glow,rim]){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
 let ctx=canvas.getContext('2d'),p=ctx.createImageData(512,512);
 for(let j=0;j<512;j++)for(let i=0;i<512;i++){
   let x=(i-255.5)/256,y=(j-255.5)/256,r=Math.hypot(x,y),a=Math.atan2(y,x);
   let fib=sin(a*49+sin(r*12))*sin(a*27+r*7)*.12+.08*cos(a*94+r*4);
   let lit=(.49+.56*y+fib)*smooth((1-r)*5)*smooth((r-.38)*9);
   let edge=gauss(r-.61,.066)*(.6+.4*sin(a*17))*.22;
   let b=[0,1,2].map(k=>base[k]+lit*glow[k]+edge*rim[k]);
   if(r>.977)b=[251,231,220];
   let gl=smooth((.172-Math.hypot(x+.328,y+.243))*10)+1.22*G(x,y,.36,.42,.076,.069)+.146*G(x,y,0,-.56,.57,.177);
   for(let k=0;k<3;k++)p.data[(j*512+i)*4+k]=mix(b[k],255,clamp(gl*2.12));
   p.data[(j*512+i)*4+3]=255
 }
 ctx.putImageData(p,0,0);let map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.ClampToEdgeWrapping;return map
}
// 표정: 보통, 웃음, 시무룩의 세 모양을 만들어 두고 섞는다
const feelings=[],browSkin=mat(0xffffff);
function feel(g,build){
 const [base,...more]=[0,1,2].map(k=>{const p=group(g);p.userData.dynamic=true;build(p,k);batch(p);return p});
 base.children.filter(o=>o.isMesh).forEach((o,i)=>{
  for(const attr of ['position','normal'])o.geometry.morphAttributes[attr]=more.map(p=>p.children.filter(c=>c.isMesh)[i].geometry.attributes[attr]);
  o.updateMorphTargets();feelings.push(o)
 });
 more.forEach(p=>p.removeFromParent())
}
function eyes(g){
 const maps=Object.fromEntries(Object.entries(IRIS).map(([k,c])=>[k,irisTexture(c)]));
 let eyemat=new T.MeshBasicMaterial({map:maps.away,side:T.DoubleSide,vertexColors:true}),lash=mat(0x230e1e,.62),fold=mat(0xbf766a),blinks=[];
 for(let s of [-1,1]){
  let eyelid=group(g);eyelid.userData.dynamic=true;
  const point=(u,t=1,b=0)=>{
    let x=.068+.271*u,q=pow(max(0,sin(PI*u)),.77),line=-.016+.018*u;
    let y=line+mix(-.039,.063,t*(1-b))*q;
    let z=front(x,y)+.004+q*(.012+.01*4*t*(1-t)*(1-b));
    return [s*x,y,z]
  };
  function morph(make){
    let o=make(0),to=make(1);eyelid.remove(to);
    for(let attr of ['position','normal'])o.geometry.morphAttributes[attr]=[to.geometry.attributes[attr]];
    o.updateMorphTargets();blinks.push(o)
  }
  morph(b=>{
    let uv=[];
    let o=grid(eyelid,eyemat,48,14,(u,t)=>{
     let p=point(u,t,b);uv.push(.5+(p[0]-s*.194)/.147,.5+(p[1]-.002)/.145);return p
    },(x,y,z,u,t)=>C(0xfff8f2).lerp(C(0x864051),.83*pow(t,3)+.45*pow(2*u-1,4)));
    o.geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));return o
  });
  // Rounded lower eyelid and upper fold blend into the face.
  for(let top of [0,1])morph(b=>grid(eyelid,mat(0xffffff,.58),44,8,(u,t)=>{
    let [x,y,z]=point(u,top,b),q=sin(PI*u);
    y+=(top?1:-1)*t*(top?.045+.061*b:.03)*q;
    return [x,y,mix(z,front(x,y)-.001,t)+.005*q*sin(PI*t)]
  },(x,y,z,u,t)=>C(top?0xc75b53:0xe78778).lerp(makeup(x,y,front(x,y)),sqrt(t))));
  morph(b=>grid(eyelid,lash,52,3,(u,t)=>{
    let d=u*1.12,p=point(min(1,d),1,b),a=max(0,d-1);
    p[0]+=s*a*.226;p[1]+=a*.19;
    p[1]+=(t-.22)*(.007+.026*pow(u,1.4))*smooth((1-u)*6)*smooth(u*9);
    p[2]=max(p[2]-a*.29,front(p[0],p[1]))+.005;return p
  }));
  for(let i=0;i<5;i++)morph(b=>tube(eyelid,lash,t=>{
    let p=point(.76+i*.048,1,b);p[0]+=s*(.019+i*.003)*t;p[1]+=.004+.021*t*t;p[2]+=.009+.019*t;return p
  },t=>.0048*(1-t),7,5));
  tube(g,fold,t=>{let p=point(t,0);p[2]+=.002;return p},t=>.0035*sin(PI*t),32);
  tube(g,lash,t=>{let p=point(.46+t*.54,0);p[2]+=.004;return p},t=>.0037*sin(PI*t),20);
  tube(g,fold,t=>{let [x,y]=point(.026+t*.937);y+=.022*sin(PI*t)+.006;return [x,y,front(x,y)+.004]},t=>.0021*sin(PI*t),32);
  const brow=(k,u,t)=>{
   let x=.083+.282*u,y=.121+.031*sin(2.53*u)-.025*pow(u,5)+.001*u+(t-.5)*(.027-.02*u)*smooth((1-u)*5)*smooth(.24+u*12);
   y+=(k===1?.014*sin(PI*u):k===2?mix(.03,-.016,u):0); // 웃으면 둥글게, 시무룩하면 안쪽이 올라간다
   return [s*x,y,front(x,y)+.005]
  };
  feel(g,(p,k)=>{
  grid(p,browSkin,38,4,(u,t)=>brow(k,u,t),(x,y,z,u,t)=>C(0x2c1522).lerp(C(0x824337),.62*gauss(u,.128)));
  for(let i=0;i<24;i++)tube(p,ink,t=>brow(k,(i+.9*t)/25,.04+t*.98),t=>.0012*sin(t*PI),5,4)
  });
 }
 return {
  blink:b=>blinks.forEach(obj=>obj.morphTargetInfluences[0]=b),
  gaze:name=>{eyemat.map=maps[name]},
  dispose:()=>Object.values(maps).forEach(m=>m.dispose())
 }
}
export function face(g){
 grid(g,mat(0xffffff,.62),224,168,(u,t)=>{
  let a=(u-.5)*tau,y=mix(-.553,.695,t),shape=at(skull,y),[w,d,c]=shape,x=w*sin(a);
  return [x,y,cos(a)>0?front(x,y,shape):c+d*cos(a)]
 },makeup);
 const look=eyes(g);
 for(let s of [-1,1]){
  tube(g,mat(0x702934),t=>{
    let x=.024+t*.046,y=-.196+.004*t+.005*sin(t*PI);return [s*x,y,front(x,y)+.001]
  },t=>.0038*pow(sin(PI*t),.65),16);
  let ear=group(g,s*.433,-.089,-.036);ear.rotation.y=s*.79;
  oval(ear,skin,[0,0,0],.082,.147,.051,[0,0,-s*.16]);oval(ear,shadow,[0,.013,.036],.049,.093,.018);
  tube(ear,skin,t=>[.06*s*sin(t*5.7),.016+.108*cos(t*5.7),.04],t=>.014+.005*sin(PI*t),32);
  tube(ear,skin,[[0,-.048,.054],[s*.019,.02,.057],[-s*.008,.065,.055]],.01);
  oval(ear,gold,[0,-.101,.05],.033,.034,.021);oval(ear,jade,[0,-.101,.066],.019);
  let drop=group(ear,0,-.108,.05);drop.name='pendant';
  tube(drop,bright,[[0,0,0],[0,-.095,0]],.005,4);
  oval(drop,gold,[0,-.09,0],.021);oval(drop,jade,[0,-.149,0],.025,.052,.025);
  oval(drop,bright,[0,-.2,0],.009)
 }
 const lipTop=mat(0xffffff,.52),lipLow=mat(0xffffff,.385),lipLine=mat(0x66182c);
 feel(g,(g,k)=>{
 const wide=[.14,.162,.122][k],curl=d=>[0,.036,-.03][k]*pow(abs(d),1.7)-[0,.012,-.008][k];
 const line=x=>-.306+.024*x*x+.004*x-.002*cos(x*PI*2);
 for(let top of [true,false]){
  grid(g,top?lipTop:lipLow,72,14,(u,t)=>{
    let d=u*2-1,q=1-d*d,x=d*wide,y=line(d)+curl(d)+q*(top?(t*(.023+.009*gauss(abs(d)-.28,.22))+.001):(-.005-.036*t));
    let z=front(x,y)+q*((top?.024:.022)*(1-t)+(top?.014:.021)*sin(PI*t))+.001;
    return [x,y,z]
  },(x,y,z,u,t)=>C(top?0x9d2e3e:0xb82942).lerp(C(top?0xec5760:0xff9380),sin(t*2.2)*sin(PI*u)).lerp(C(0xffd6ae),top?0:.59*G(x,t,-.027,.48,.039,.079)));
 }
 grid(g,lipLine,56,4,(u,t)=>{let d=2*u-1,x=d*wide,y=line(d)+curl(d)+(1-d*d)*mix(-.008,.002,t);return[x,y,front(x,y)+.002+.023*(1-d*d)]});
 });
 oval(g,ink,[.273,-.124,front(.273,-.124)],.0056,.0056,.004);
 const own=feelings.splice(0); // 머리마다 따로
 look.feel=(smile,sad)=>own.forEach(o=>{o.morphTargetInfluences[0]=smile;o.morphTargetInfluences[1]=sad});
 return look
}
