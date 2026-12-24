import { T, batch, mat, group, grid, tube, oval, loft, sin, cos, tau, C, gauss, v } from '../shared/mesh.js';
import { shadows } from '../shared/seated.js';

// 탁자 턱 안쪽에 놓인 쇠공과 번갈아 맞물린 사슬
export function meteor(root) {
  const g=group(root,-2.644,.269,3.911);
  g.scale.x=-1;
  const steel=mat(0xb6c2e0,.26,.61), dark=mat(0x252941,.38,.46);
  const ball=group(g);
  ball.rotation.z=.49;
  grid(ball,mat(0xffffff,.26,.46),78,52,(u,t)=>{
    const a=u*tau, b=(t-.5)*Math.PI;
    return [.269*cos(b)*sin(a),.269*sin(b),.269*cos(b)*cos(a)];
  },(x,y,z)=>{
    const k=y-.38*x-.16*z;
    return C(0x292e47).lerp(C(0xacbbdb),.38*gauss(k-.138,.11)+.29*gauss(k+.19,.062))
      .lerp(C(0xf2f6ff),.48*gauss(k-.154,.024));
  });
  for (const y of [-.046,0,.046]) {
    const r=y ? .265 : .27;
    tube(ball,y ? steel : dark,t=>[r*sin(t*tau),y,r*cos(t*tau)],y ? .009 : .037,72,9);
  }
  for (let i=0;i<14;i++) {
    const a=i*tau/14;
    oval(ball,steel,[.305*sin(a),0,.305*cos(a)],.019);
  }
  loft(ball,dark,[[.246,.11,.11],[.27,.101,.101],[.285,.072,.072],[.308,.053,.053],[.314,.006,.006]],null,42,16);
  tube(ball,steel,t=>[.084*sin(t*tau),.281,.084*cos(t*tau)],.011,36);
  tube(ball,steel,t=>[.062*sin(t*tau),.352+.068*cos(t*tau),0],.019,35);
  const chain=new T.CatmullRomCurve3([
    v(-.18,.337,0),v(-.294,.235,-.02),v(-.368,.07,-.022),v(-.39,-.09,-.035),
    v(-.541,-.206,-.05),v(-.743,-.21,-.056),v(-.861,-.21,.091),
    v(-.856,-.079,.274),v(-.783,-.09,.50),v(-.757,-.174,.605),v(-.728,-.787,.656),
  ]);
  const count=Math.round(chain.getLength()/.115);
  for (let i=0;i<count;i++) {
    const u=(i+.5)/count, p=chain.getPointAt(u), along=chain.getTangentAt(u);
    const across=v().crossVectors(along,v(.21,.12,1)).normalize();
    across.applyAxisAngle(along,(i%2)*Math.PI/2+.27);
    tube(g,steel,t=>p.clone().addScaledVector(along,.079*cos(t*tau))
      .addScaledVector(across,.044*sin(t*tau)).toArray(),.0145,25,7);
  }
  batch(g);
  shadows(g);
}
