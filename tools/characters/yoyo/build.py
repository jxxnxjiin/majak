"""요요 만들기. README.md 의 순서대로 실행한다. Blender 는 쓰지 않는다."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from shared.anime import *

OUT = HERE.parents[2]/'public/3d/characters/figures/yoyo/yoyo.glb'
src, V = fit(HERE)
flat_ears(src, V) # 머리카락이 얼굴에 붙어도 귀가 뚫고 나오지 않게

# ---------- 도안 치수 (도안 픽셀을 m 로)
S=.002143; CX=258.1
wx=lambda px:(np.asarray(px,float)-CX)*S
wy=lambda py:(867.5-np.asarray(py,float))*S
skin=src[0]
# 두피를 머리색으로 칠해 가닥 사이로 살이 비치지 않게 한다
_P=skin[1]; _w=np.maximum(sm((_P[:,1]-1.684)/.006),sm((-.050-_P[:,2])/.010)*sm((_P[:,1]-1.535)/.02)); _w=np.maximum(_w,sm((.012-_P[:,2])/.01)*sm((_P[:,1]-1.657)/.008))
skin[3][:,:3]=skin[3][:,:3]*(1-_w[:,None])+lin(0x1b1f38)*_w[:,None]
# ---------- 재킷
K_=0x211f28; GOLD=0xd6a64a; WHITE=0xe6e3ec; TEAL=0x1f7f80
J=np.array([(169,31,27),(172,42,31),(178,54,34),(187,67,38),(198,70,42),(216,65,45),(242,59,48),(292,54,43),(330,60,46),(380,72,52),(419,80,56)],float)
jy=wy(J[:,0]); jw=J[:,1]*S; jd=J[:,2]*S
at=lambda y,c:np.interp(-np.asarray(y),-jy,c)
def chest(px,py,o=0):
    x=wx(px);y=wy(py)*np.ones_like(x); w,h=at(y,jw),at(y,jd)
    return x,y,h*np.sqrt(np.clip(1-(x/w)**2,0,1))+o
fold=lambda a,t:.0018*np.sin(5*a+9*t)*g(t-.65,.2)
loft('Jacket',[(y,w,h) for y,w,h in zip(jy,jw,jd)],K_,48,fold,33)
def line(name,pts,r,col,o=.004,n=10):
    p=np.array(pts,float); q=np.concatenate([np.linspace(p[i],p[i+1],n,endpoint=False) for i in range(len(p)-1)]+[p[-1:]])
    tube(name,np.stack(chest(q[:,0],q[:,1],o),1),r,col)
# 셔츠와 깃
inn=lambda t:(CX+22-20*t**1.15,164+102*t)
grid('Shirt',20,24,lambda u,t:chest(CX+(2*u-1)*(inn(t)[0]-CX+3),inn(t)[1],.004),WHITE)
ok=np.array([(283,166),(300,176),(306,192),(291,203),(307,213),(301,228),(284,249),(262,267)],float); kt=np.linspace(0,1,len(ok))
for q in (-1,1):
    def lapel(u,t,q=q):
        ix,iy=inn(t); ox,oy=np.interp(t,kt,ok[:,0]),np.interp(t,kt,ok[:,1]); px=ix+(ox-ix)*u; py=iy+(oy-iy)*u
        x,y,z=chest(CX+q*(px-CX),py); return x,y,z+.006+.007*np.sin(np.pi*u)
    grid('Lapel',12,42,lapel,0x2a2832,flip=q<0)
    line('Gold',[(CX+q*(x-CX),y) for x,y in ok],.0022,GOLD,.010)
    line('Gold',[(CX+q*25,351),(CX+q*27,360),(CX+q*42,360),(CX+q*56,359),(CX+q*56,348)],.0022,GOLD)
    # 접힌 셔츠 깃
    tri=lambda u,t,q=q:(q*(.002+.034*u+.012*t*(1-u)+.004*t),1.522-.008*(1-u)-t*(.046-.012*u),.052+.030*t-.030*u**1.6+.004+.004*np.sin(np.pi*t))
    grid('Shirt',10,8,tri,0xffffff,flip=q>0)
loft('Shirt',[(1.492,.058,.054,0,.0),(1.508,.049,.048,0,-.002),(1.526,.043,.043,0,-.006)],WHITE,36)
line('Gold',[(260,267),(266,300),(267,370),(264,419)],.0022,GOLD)
a_=np.linspace(0,2*np.pi,80); tube('Gold',np.stack([(jw[-1]+.002)*np.sin(a_),np.full(80,jy[-1]+.004),(jd[-1]+.002)*np.cos(a_)],1),.0026,GOLD)
for py in (286,321,357):
    x,y,z=chest(CX-2,py,.003); ball('Gold',(float(x),float(y),float(z)),(.0108,.0108,.006),0xe3b45a)
# 리본
by=wy(190); bz=.117
for q in (-1,1):
    def wing(u,t,q=q):
        b=u*2*np.pi; h=.010+.030*sm(t*1.15); return q*(.006+.066*t),by+.003+.004*t+h*np.sin(b),bz-.022*t**1.5+(.005+.012*np.sin(np.pi*t))*np.cos(b)+.002*np.cos(3*b)*(1-t)
    grid('Ribbon',24,12,wing,lambda u,t:lin(TEAL)*(1-.45*g(t,.16))[:,None],flip=q<0)
    grid('Ribbon',1,1,lambda u,t,q=q:(q*.072,by+.007+.036*(2*t-1)*.1,bz-.022+0*u),TEAL)
    def tail(u,t,q=q):
        x=q*(.006+.034*t)+(u-.5)*(.018+.022*t); y=by-.01-.085*t-.012*np.abs(2*u-1)*t; return x,y,np.interp(-y,-jy,jd)*np.sqrt(np.clip(1-(x/np.interp(-y,-jy,jw))**2,0,1))+.015+.003*np.sin(np.pi*u)
    grid('Ribbon',8,10,tail,lambda u,t:lin(0x1a7072)*(1-.3*g(t,.2))[:,None])
ball('Ribbon',(0,by+.002,bz+.006),(.012,.014,.010),0x17686a)
# ---------- 머리카락
cy,cz=1.698,-.035; RX,RY,RZ=.126,.135,.148
DARK,MID,LITE=lin(0x1b1f38),lin(0x2c3357),lin(0x8b98d6)
def strand(a): # 굵기가 제각각인 결. 0(골) ~ 1(등)
    w=a+.05*np.sin(5.3*a+.7)+.022*np.sin(17*a+2); return .5+.28*np.sin(38*w)+.15*np.sin(83*w+1.3)+.07*np.sin(171*w)
def tone(a,y,edge=1.):
    k=np.clip(strand(a)*.75+.2,0,1)*edge; c=DARK+(MID-DARK)*k[:,None]
    z=.0045*np.sin(23*a+1)+.003*np.sin(61*a); on_=sm((y-1.752-z)/.0025)*sm((1.775+1.4*z-y)/.0025)*(.5+.5*np.sign(np.sin(14*a+.8*np.sin(31*a))+.45))
    return c+(LITE-c)*(.62*on_*edge)[:,None]
def dome(a,y,o=0):
    k=np.sqrt(np.clip(1-(np.maximum(y-cy,0)/RY)**2,0,1)); return (RX+o)*k*np.sin(a),y,cz+(RZ+o)*k*np.cos(a)
def drop(t,end,top=.25,start=.03): # 정수리에서 둥글게 내려와 end 까지
    return np.where(t<top,cy+RY*np.cos((start+(1-start)*t/top)*np.pi/2),cy+(end-cy)*np.clip((t-top)/(1-top),0,1))
def back(a,y,o=0): # 뒤로 떨어지는 면. a=-1..1
    x,_,z=dome(np.pi+a*np.radians(112),y,o); ys=[.74,1.10,1.43,1.56,1.70]
    rx=np.interp(y,ys,[.158,.150,.132,.126,RX])+o; zb=np.interp(y,ys,[-.172,-.166,-.160,-.166,cz-RZ])-o
    x2=-rx*np.sin(a*np.pi/2); z2=zb+np.interp(y,[.8,1.2,1.45],[.070,.080,.100])*(1-np.cos(a*np.pi/2)); c=np.cos(a*np.pi/2)**2; w=sm((1.66+.06*c-y)/(.34-.14*c)); return x+(x2-x)*w,y,z+(z2-z)*w
rng=np.random.RandomState(7)
# 뒷머리: 바탕 한 장과 그 위의 가닥
bk=lambda a,t,o,end:back(a,drop(t,end),o)
grid('Fall',72,24,lambda u,t:bk(2*u-1,t,-.002+.0022*strand(2*u-1)*sm(t*4),.875+.02*np.abs(2*u-1)),lambda u,t:tone(2*u-1,drop(t,.85),.8))
grid('Fall',36,14,lambda u,t:bk(2*u-1,.2+.8*t,-.014,.880),lambda u,t:np.tile(DARK*.75,(len(u),1)),flip=True)
for e in (-1,1): grid('Fall',1,20,lambda u,t,e=e:tuple(p*(1-u)+q*u for p,q in zip(bk(e+0*t,.2+.8*t,-.002,.865),bk(e+0*t,.2+.8*t,-.014,.855))),0x1b1f38)
e=np.concatenate([[-1],np.sort(np.linspace(-1,1,16)[1:-1]+rng.uniform(-.04,.04,14)),[1]])
for i,(a0,a1) in enumerate(zip(e,e[1:])):
    ov=.014; leaf('Fall',tone,bk,a0-ov,a1+ov,.775+.030*rng.rand()+.035*((a0+a1)/2)**2,6,24,.0030+.0015*rng.rand(),.97,.35+.3*rng.rand(),inner=False,ts=.80)
# 속머리
grid('Hair',48,10,lambda u,t:dome((2*u-1)*1.95,cy+RY*np.cos(t*1.56),-.007),0x1b1f38)
for s_ in (-1,1): grid('Hair',12,8,lambda u,t,s_=s_:dome(s_*(1.0+1.0*u),1.72-.085*t,-.013),0x1b1f38,ink=0)
# 앞머리: 안쪽 한 겹과 폭이 다른 가닥
def fr(a,t,o,end): y=drop(t,end,.6,.02);return dome(a,y,.002+.007*sm(t*1.2)+o-.021*sm((1.735-y)/.07))
BANG=1.668
grid('Hair',44,14,lambda u,t:fr((2*u-1)*1.13,t,-.0035,BANG+.0016),lambda u,t:tone((2*u-1)*1.13,drop(t,BANG,.6),.7))
w=np.array([.9,1.1,.8,1.2,.9,1.15,.85,1.1,.9,1.2,.8,1.05,.9]); ed=-1.13+2.26*np.concatenate([[0],np.cumsum(w)/w.sum()])
for i,(a0,a1) in enumerate(zip(ed,ed[1:])): leaf('Hair',tone,fr,a0-.012,a1+.012,BANG-.0012*(i%3==1),6,15,.0028,(.10,.20,.14)[i%3],ts=.80)
ball('~Hair',(0,cy+RY-.0012,cz),(.022,.0030,.026),0x252b4a,18,8) # 정수리 가운데
# 옆머리: 귀 앞을 지나 가슴까지 부드럽게 휘며 가늘어진다
def side(s_,x0,x1,dz,ph):
    def f(a,t,o,end):
        y=drop(t,end,.24,.10); u=(a-1.02)/.5; x,_,z=dome(a,y,.005+o); w=sm((1.775-y)/.20)
        x2=x0+(x1-x0)*u+.020*sm((1.56-y)/.28)+.0035*np.sin(9*(1.7-y)+ph)*sm((1.55-y)/.2); z2=.034+dz+.036*sm((1.54-y)/.17)-.006*sm((1.3-y)/.15)+o+.016*(.5-u)
        return s_*(x+(x2-x)*w),y,z+(z2-z)*w
    return f
for s_ in (-1,1):
    for (a0,a1,x0,x1,dz,en,th,ph) in ((1.00,1.62,.076,.128,-.016,1.26,.0045,.9),(1.02,1.34,.078,.118,.000,1.165,.0075,0),(1.20,1.46,.082,.128,-.007,1.235,.0065,1.1),(1.34,1.66,.086,.124,-.022,1.125,.0070,2.2),(1.02,1.16,.077,.110,.005,1.33,.0040,.6)):
        q=(a0,a1) if s_>0 else (a1,a0); leaf('Lock',tone,side(s_,x0,x1,dz,ph),q[0],q[1],en+.012*(s_>0),6,24,th,.94,.45,ts=.66)


# ---------- 치마, 다리, 구두
N=26
def skirt(u,t,o=0):
    a=u*2*np.pi;py=408+282*t;w=(74+39*t**.9)*S;h=(51+34*t**.9)*S;f=(a*N/(2*np.pi))%1;r=(.002+.012*t)*(f-.5)+o
    return (w+r)*np.sin(a),wy(py)+.002*np.cos(a*N),(h+r)*np.cos(a)
cloth('Lower',skirt,N*6,10,lambda u,t:lin(0x26242d)*(1-.62*np.maximum(g((u*N)%1,.10),g((u*N)%1-1,.05)))[:,None],0x15141a)
SX=lambda v:np.asarray(v,float)*S
TIGHT=lambda u,t:lin(0x2a2831)*(1-.12*g(t-.45,.1))[:,None]
leg('Lower',SX,wy,[(600,46,32,33,0),(690,48,24,27,-4),(740,49,21,25,-9),(790,50,16.5,20,-13),(822,50,14.5,17,-15),(845,50,15,18,-14)],TIGHT)
SHOE=[(-38,51,15,836,867),(-30,51,20,828,867),(-12,51,21,832,867),(6,51,22,843,867),(24,51,24,848,867),(42,51,24,851,867),(56,51,18,858,867),(61,51,10,863,867)]
shoe('Lower',SX,wy,SHOE,0x201e26,0x111015)
strap('Lower',SX,wy,SHOE,14,25,0x35323e,1.6)

# ---------- 게임 형식으로 내보내기
settle(('Hair','Fall','Lock'),low=1.50)
TINT=np.array([1.,.93,.90]) # 창백한 피부: 붉은 기를 조금 던다
EYE=widen_eyes(src,V,(.04745,1.6365),0.17,0.01)
face_parts(src,V,TINT,EYE,(.0365,.0445),lambda P:(P[:,1]>1.535)|((P[:,1]>1.47)&(np.abs(P[:,0])<.052)&(P[:,2]>-.075)),inner=1.)
for nm in('Hair','Fall','Lock'):
    for p in parts[nm]: add(nm,(H(p[0]),None),p[1],p[2])
for nm in('Jacket','Shirt','Lapel','Gold','Ribbon'):
    for p in parts[nm]: add('Jacket',(B(p[0]),None),p[1],p[2])
for p in parts['Lower']: add('Lower',(B(p[0]),None),p[1],p[2])
sleeve([(-.20,.01),(-.17,.10),(-.09,.165),(.06,.205),(.35,.207),(.75,.196),(1.1,.190),(1.3,.188),(1.7,.180),(2.1,.178),(WR-.08,.180),(WR-.03,.180),(WR-.03,.150)],K_)
sleeve([(WR-.10,.150),(WR+.035,.153),(WR+.045,.135),(WR-.05,.12)],WHITE)
arm_skin(src,skin[3][:,:3]*TINT)
export(OUT)
