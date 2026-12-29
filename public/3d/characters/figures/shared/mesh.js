import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
export {T};
export const {sin,cos,PI,exp,sqrt,abs,pow,max,min}=Math, tau=2*PI;
export const v=(...args)=>new T.Vector3(...args), C=c=>new T.Color(c);
export function group(parent,x=0,y=0,z=0){
 let g=new T.Group();parent.add(g);g.position.set(x,y,z);return g
}
export const mix=(a,b,t)=>a+(b-a)*t, clamp=x=>max(0,min(1,x)), smooth=x=>(x=clamp(x),x*x*(3-2*x)), gauss=(x,w)=>exp(-x*x/(w*w));
export const mat=(color,roughness=.58,metalness=0,opts={})=>new T.MeshStandardMaterial({color,metalness,roughness,side:T.DoubleSide,...opts});
export const ink=mat(0x160e1a),gold=mat(0xffbf56,.28,.77),bright=mat(0xffe3a2,.23,.62),jade=mat(0x36cabb,.19,.35),red=mat(0xc32632,.46,.1),ruby=mat(0x820e22,.36,.19),coral=mat(0xff4a38,.4,.1), skin=mat(0xffb18e,.65),shadow=mat(0xbe6653),cloth=mat(0x212039,.67,.1),dark=mat(0x101323,.46,.08);
/** 가는 장식이라 그림자를 그리지 않을 재질 (seated.js 가 본다) */
export const noShadow=(...list)=>list.forEach(m=>{m.userData.noShadow=true});
noShadow(ink,gold,bright,jade,coral);
export function mesh(parent,geo,m){
 let o=new T.Mesh(geo,m);parent.add(o);return o
}
const ball=new T.SphereGeometry(1,20,14),bead=new T.SphereGeometry(1,10,7);
export function oval(parent,m,p,x,y=x,z=x,r=[0,0,0]){
 let o=mesh(parent,max(x,y,z)<.052?bead:ball,m);o.position.set(...p);o.scale.set(x,y,z);o.rotation.set(...r);return o
}
// 게임에서는 탁자 건너편에 작게 보이므로 촘촘함을 줄인다
const thin=n=>n<=8?n:max(8,Math.round(n*.6));
export function grid(parent,m,n,k,fn,paint){
 n=thin(n);k=thin(k);
 const pts=[],col=[],idx=[];
 for(let j=0;j<=k;j++)for(let i=0;i<=n;i++){
   let u=i/n,t=j/k,a=fn(u,t);pts.push(...a);
   if(paint)col.push(...paint(...a,u,t).toArray());
   if(i<n&&j<k){let b=j*(n+1)+i;idx.push(b,b+1,b+n+1,b+1,b+n+2,b+n+1)}
 }
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));geo.setIndex(idx);geo.computeVertexNormals();
 if(paint){m.vertexColors=true;geo.setAttribute('color',new T.Float32BufferAttribute(col,3))}
 return mesh(parent,geo,m)
}
// 높이가 다른 단면 사이를 삼차 곡선으로 잇는다.
export function at(rows,h){
 let i=0;while(i<rows.length-2&&h>rows[i+1][0])i++;
 let a=rows[i],b=rows[i+1],l=rows[i-1]||a,r=rows[i+2]||b,d=b[0]-a[0],t=clamp((h-a[0])/d);
 return Array.from({length:max(a.length,b.length)-1},(_,k)=>{
   let j=k+1,x=a[j]??0,y=b[j]??0;
   let left=(y-(l[j]??0))/(b[0]-l[0]),right=((r[j]??0)-x)/(r[0]-a[0]);
   return mix(x,y,smooth(t))+t*(1-t)*d*((1-t)*left-t*right)
 })
}
export function section(rows,y,a){
 let [w,d,x=0,z=0]=at(rows,y);return [x+w*sin(a),y,z+d*cos(a)]
}
export function loft(g,m,rows,f,n=48,k=rows.length*4,paint){
 return grid(g,m,n,k,(u,t)=>{let a=tau*(u-.5),y=mix(rows[0][0],rows.at(-1)[0],t),p=section(rows,y,a);return f?f(...p,a,t):p},paint)
}
export function spline(pts){let curve=new T.CatmullRomCurve3(pts.map(p=>v(...p)));return t=>curve.getPoint(clamp(t)).toArray()}
export function tube(g,m,pts,r,n=24,k=8){
 if(typeof r==='number'&&r<=.011){
    k=min(k,5);
    if(n<45)n=max(5,Math.round(n*.78))
 }
 let path=typeof pts==='function'?pts:spline(pts),last,cent,ax,bx,rad;
 return grid(g,m,k,n,(u,t)=>{
   if(u===0){
     cent=v(...path(t));let d=v(...path(min(t+.0002,1))).sub(v(...path(max(t-.0002,0)))).normalize();
     if(!last)last=abs(d.z)<.95?v(0,0,1):v(1,0,0);
     ax=v().crossVectors(last,d).normalize();bx=v().crossVectors(d,ax).normalize();last=bx;
     rad=typeof r==='function'?r(t):r
   }
   return cent.clone().addScaledVector(ax,rad*cos(tau*u)).addScaledVector(bx,rad*sin(tau*u)).toArray()
 })
}
export const arc=(g,m,x,y,z,w,d,r,lo=-PI,hi=PI,dy=0)=>tube(g,m,t=>[x+w*sin(mix(lo,hi,t)),y+dy*cos(mix(lo,hi,t)),z+d*cos(mix(lo,hi,t))],r,56);
// 고정 부품만 재질별로 합친다.
export function batch(g){
 let maps=new Map();
 function collect(obj,parentMatrix){
   obj.updateMatrix();let matrix=parentMatrix.clone().multiply(obj.matrix);
   if(obj.isGroup){
     if(obj.userData.dynamic)return;
     if(obj.name){batch(obj);return}
     for(let child of obj.children.slice())collect(child,matrix);
   }else if(obj.isMesh){
     let arr=maps.get(obj.material)||[];maps.set(obj.material,arr);
     let geo=obj.geometry.clone().applyMatrix4(matrix);
     if(matrix.determinant()<0){
       const ids=geo.index.array;
       for(let i=0;i<ids.length;i+=3){const a=ids[i];ids[i]=ids[i+1];ids[i+1]=a}
     }
     geo.deleteAttribute('uv');arr.push(geo);obj.removeFromParent()
   }
 }
 for(let child of g.children.slice())collect(child,new T.Matrix4());
 for(let [m,arr] of maps){let geo=mergeGeometries(arr);mesh(g,geo,m);arr.forEach(x=>x.dispose())}
}

// 숨쉴 때 무늬가 따라가도록 옷의 좌표를 쓴다.
export function damask(m,amount=1){
 m.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 woven;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nwoven = position;');
  shader.fragmentShader='varying vec3 woven;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec2 p=vec2(woven.x+woven.z*.38,woven.y)*36.;
   float leaf=cos(p.y+sin(p.x*.8)*1.55)*cos(p.x+sin(p.y)*1.35);
   float figure=smoothstep(.5,.68,leaf)-smoothstep(.75,.97,leaf);
   float thread=sin(p.x*15.+p.y*18.)*sin(p.y*15.-p.x*18.);
   float fade=1.-smoothstep(.04,.35,length(fwidth(p)));
   diffuseColor.rgb *= 1.+${amount.toFixed(2)}*(.106*figure+.05*thread*fade);
  `);
 };
 m.customProgramCacheKey=()=> 'damask'+amount;
 return m
}
