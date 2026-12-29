"""로제. 좌표는 오른쪽, 위쪽, 얼굴 앞쪽 순서다. 기본 메시에서는 손만 가져온다."""
import sys
from pathlib import Path
from math import sin, cos, pi, tau
import bpy
import numpy as np
from mathutils import Vector as V

sys.dont_write_bytecode = True
here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent))
from shared import human
from shared.human import Part, g, mix, smooth, rgb, scene, moods

root = here.parents[2]
out = root / 'public/3d/characters/figures/rose/rose.glb'
eye_level = 2.065
ivory, pink, berry, blue, gold = 0xfff7ed, 0xffa6bf, 0xcd4068, 0x95beef, 0xf6b359


def spline(points, t):
    q = t*(len(points)-1)
    i = min(int(q), len(points)-2)
    v = q-i
    a,b,c,d = [V(points[max(0,min(len(points)-1,j))]) for j in range(i-1,i+3)]
    return b+(c-b)*smooth(v)+.5*v*(1-v)*((1-v)*(c-a)-v*(d-b))


def oval(part, p, r, color, n=10, m=6):
    def point(u,t,k):
        a,b = tau*u, pi*t
        return V(p)+V((r[0]*sin(a)*sin(b),r[1]*cos(b),r[2]*cos(a)*sin(b)))
    part.grid(n,m,point,color,True)


def tube(part, path, radius, color, n=18, m=6):
    axis = V((0,0,1))
    for j in range(n+1):
        t = j/n
        p = V(path(t))
        tangent = (V(path(min(1,t+.001)))-V(path(max(0,t-.001)))).normalized()
        if abs(tangent.dot(axis))>.998:
            axis = V((0,1,0))
        side = tangent.cross(axis).normalized()
        axis = side.cross(tangent)
        r = radius(t) if callable(radius) else radius
        for i in range(m):
            a = tau*i/m
            h = len(part.points)
            part.add(lambda k:p+r*(axis*cos(a)+side*sin(a)), color)
            if j<n:
                b = h+1 if i<m-1 else h+1-m
                part.faces.append([h,b,b+m,h+m])


def pearl(part, p, r, color=ivory):
    # 극을 한 점으로 묶어 작은 진주에 쓰는 삼각형을 줄인다.
    i = len(part.points)
    for j in range(4):
        b = pi*j/3
        for l in range(1 if j in (0,3) else 6):
            a = l*tau/6
            part.add(lambda k:V(p)+r*V((sin(b)*sin(a),cos(b),sin(b)*cos(a))), color)
    for l in range(6):
        a,b = i+1+l,i+1+(l+1)%6
        part.faces.extend([[i,a,b],[a,a+6,b+6,b],[i+13,b+6,a+6]])


# 턱에서 정수리까지의 반폭, 깊이, 단면 중심. 볼은 넓고 코끝은 살짝만 앞으로 나온다.
profile = [(-.479,.003,.004,.303),(-.469,.155,.175,.277),(-.438,.336,.335,.201),
           (-.39,.495,.459,.143),(-.323,.61,.543,.102),(-.249,.685,.612,.066),
           (-.16,.72,.65,.035),(-.05,.722,.676,.004),(.11,.716,.687,-.012),
           (.33,.726,.712,-.025),(.55,.694,.68,-.035),(.76,.6,.59,-.04),
           (.97,.402,.407,-.06),(1.08,.002,.002,-.06)]


def section(y):
    i = next((j for j in range(len(profile)-1) if y<=profile[j+1][0]),len(profile)-2)
    a,b = profile[i:i+2]
    return [mix(a[j],b[j],(y-a[0])/(b[0]-a[0])) for j in (1,2,3)]


def depth(x,y):
    w,d,c = section(y)
    return c+d*max(0,1-(x/w)**2)**.36+.014*g(x,.041)*g(y+.133,.035)+.019*g(abs(x)-.39,.192)*g(y+.212,.103)


face = Part('Face', moods[1:])
ink, eyes = Part('Lids',moods), Part('Eyes',moods)


def cheek(u,t,k='rest'):
    a = pi*(u-.5)
    y = spline(profile,t).x
    w,d,c = section(y)
    x = sin(a)*w
    return x,y,depth(x,y)


def makeup(u,t):
    x,y,z = cheek(u,t)
    c = rgb(0xffdad6)
    for hue, strength in [(0xe59081,.42*smooth((abs(x)-.5)/.24)+.23*smooth((y-.14)/.44)),
                          (0xff627f,.8*g(abs(x)-.431,.197)*g(y+.215,.106)),
                          (0xe7807b,.43*g(abs(x)-.364,.209)*g(y-.118,.094)),
                          (0xff8b82,.46*g(x,.058)*g(y+.136,.038)),
                          (0xff978e,.38*g(x,.061)*g(y+.258,.04))]:
        c = c.lerp(rgb(hue),strength)
    return c


face.grid(56,32,cheek,makeup)
for s in (-1,1):
    oval(face,(s*.686,-.085,.087),(.117,.156,.09),0xffbfac,12,8)
    oval(face,(s*.726,-.085,.142),(.063,.094,.04),0xfa978b)
    for j in range(8):
        def blush(u,t,k):
            x,y = .317+j*.026+.024*t+.0034*u,-.202-.065*t+.009*cos(j)
            return s*x,y,depth(x,y)+.005
        face.grid(1,2,blush,0xff93a3,s>0)
    for x,y,r in [(.46,-.18,.009),(.484,-.188,.005)]:
        oval(face,(s*x,y,depth(x,y)+.003),(r,r*.65,r*.4),0xfff8de,6,3)

oval(face,(-.008,-.126,depth(-.008,-.126)+.002),(.009,.005,.003),0xfff5e8,8,4)
oval(face,(.004,-.145,depth(.004,-.145)+.003),(.01,.007,.004),0xd95c63,8,4)


def pout(u,t,k):
    v = 2*u-1
    q = max(0,1-v*v)
    x = v*{'rest':.028,'happy':.076,'sad':.047}[k]
    y = {'rest':-.258+.013*q**1.3+.002*v,'happy':-.223-.021*q,'sad':-.271+.024*q}[k]
    y += (t-.65)*q**.55*(.012 if k!='happy' else .068)
    return x,y,depth(x,y)+.006


face.grid(22,4,pout,lambda u,t:rgb(0xf27279).lerp(rgb(0x971d31),smooth(t*1.5)))
face.finish(.83)


# 위쪽 속눈썹과 흰자가 같은 곡선을 따라가도록 눈꺼풀을 한 곳에서 계산한다.
def eye(s,u,t,k,dy=0,pad=0):
    v = -cos(pi*u)
    x = .336+.192*v
    arc = sin(pi*u)**.94
    mid = -.031+.009*v
    lo,hi = mid-.127*arc*(1+.12*v),mid+.157*arc*(1-.07*v)
    if k=='blink':
        hi = lo = mid-.072*arc
    if k=='happy':
        hi = lo = .004+.074*arc-.006*v
    if k=='sad':
        hi -= .045*v+.048*arc
        lo -= .043*v
    y = mix(lo,hi,t)+dy
    return s*x,y,depth(x,y)+.007+.03*arc*sin(pi*t)+.01*arc+pad


for s in (-1,1):
    def sclera(u,t,k):
        x,y,z = eye(s,u,t,k)
        if k=='rest':
            eyes.uv.append(((.5+(x-s*.321)/.548)/3,.5-(y+.025)/.594))
        return x,y,z
    eyes.grid(32,10,sclera,lambda u,t:rgb(0xfffafb).lerp(rgb(0x774064),.49*t**8+.21*cos(pi*u)**6),s<0)
    def liner(u,t,k):
        w = (.015+.024*u)*smooth(u*3)*smooth((1-u)*12)
        return eye(s,u,1,k,w*(t-.22),.008)
    ink.grid(30,3,liner,lambda u,t:rgb(0x311420).lerp(rgb(0x78312f),t**5*.83),s<0)
    for j in range(5):
        def lash(u,t,k):
            v = [.43,.56,.68,.78,.89][j]+(u-.5)*.071*(1-t)**1.81
            x,y,z = eye(s,v,1,k,.008,.009)
            x += s*(.012+.014*j)*t**1.74
            y += (.07-.004*j)*t
            return x,y,z+depth(x,y)-depth(s*(.336-.192*cos(pi*v)),y)+.035*t
        ink.grid(2,5,lash,0x32101e,s<0)
    ink.grid(30,2,lambda u,t,k:eye(s,u,0,k,-.011*t*u*sin(pi*u)**.33,.005),0xbd7074,s>0)
    ink.grid(26,1,lambda u,t,k:eye(s,u,1,k,(.05+.005*t)*sin(pi*u)**.8,.004),0xda8e7a,s<0)
    for j in range(3):
        def lower(u,t,k):
            v = .67+.074*j+.021*u*(1-t)
            x,y,z = eye(s,v,0,k,0,.009)
            return x+s*.012*t,y-.022*t,z
        ink.grid(1,2,lower,0x9c5d55,s>0)
    def brow(u,t,k):
        x = .224+.241*u
        y = .249+.023*sin(pi*u)-.016*u+(t-.5)*.02*sin(pi*u)**.69
        y += (k=='sad')*(.073-.15*u)+(k=='happy')*.024
        return s*x,y,depth(x,y)+.009
    ink.grid(20,2,brow,0xedb995,s<0)

ink.finish(.74)
eye_obj = eyes.finish()


def iris():
    # 하나의 작은 그림에 평소, 돌아보는 중, 주시 중의 홍채를 나란히 둔다.
    y,x = np.mgrid[-2:2:256j,-2:2:256j]
    r = np.hypot(x,y)
    angle = np.arctan2(y,x)
    tiles = []
    for dark,mid,light in [(0x171932,0x406296,0x84c5fb),(0x652407,0xff7900,0xffda42),(0x62091d,0xf51620,0xff6861)]:
        def blend(hue,mask):
            color[:] += (np.array(rgb(hue))-color)*np.clip(mask,0,1)[:,:,None]
        color = np.ones((256,256,3))
        blend(dark,(.998-r)*110)
        blend(mid,(y+.53)*1.36*(r<.926))
        blend(light,np.exp(-((y-.58)/.4)**2)*(r<.854))
        blend(light,(.1+.1*np.cos(36*angle)+.08*np.sin(79*angle))*np.exp(-((r-.71)/.21)**2))
        blend(dark,(.399-np.hypot(x,(y+.136)*.85))*15)
        blend(0x080c26,.47*np.exp(-(x/.33)**2-((y+.25)/.42)**2))
        for a,b,w,h,c in [(-.5,-.19,.42,.145,.25),(.55,.19,.18,.33,.24),(-.3,.6,.24,.09,.5)]:
            blend(0xfffaff,c*np.exp(-((x-a)/w)**2-((y-b)/h)**2))
        for a,b,w in [(-.315,-.417,.232),(.285,-.24,.086),(.46,.39,.115),(-.37,.45,.052),(.12,.68,.04),(-.68,-.15,.047)]:
            blend(0xffffff,(w-np.hypot(x-a,y-b))*120)
        blend(0xffffff,(.14-np.sqrt(abs(x+.59)*.18)-np.sqrt(abs(y-.21)*.13))*80)
        tiles.append(color)
    image = bpy.data.images.new('Sapphire',width=768,height=256,alpha=False)
    rgba = np.ones((256,768,4),dtype=np.float32)
    rgba[:,:,:3] = np.concatenate(tiles,axis=1)
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    tree = eye_obj.active_material.node_tree
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.extension = 'EXTEND'
    tree.links.new(tex.outputs[0],tree.nodes.get('Principled BSDF').inputs['Base Color'])


iris()

hair, rolls, locks = Part('Hair'), Part('Fall'), Part('Lock')
bows, crown = Part('Bows'),Part('Crown')


def honey(u,t):
    stripe = .53+.18*cos(tau*3*u)+.18*sin(tau*5*u)+.09*sin(tau*7*u)
    color = rgb(0xd49d71).lerp(rgb(0xffefce),stripe)
    return color.lerp(rgb(0xfffbee),.92*g(t-.39+.031*cos(18*u),.047)*stripe)


# 뒤통수 한가운데에서 양쪽 묶음까지 결이 이어지는 한 장의 곡면.
def scalp(u,t):
    a = (u-.5)*tau
    b = t*(1.018+.862*smooth((abs(a)-.35)/.96)+.78*smooth((abs(a)-1.22)/.99))
    x = sin(b)*sin(a)
    back = smooth((abs(a)-1.19)/.75)
    flow = b+.355*abs(x)**.84+.08*sin(2*b)*x*x
    return a,b,x,back,flow


def cap(u,t,k):
    a,b,x,back,flow = scalp(u,t)
    seam = g(x,.039)
    ridge = .012*cos(22*flow)+.002*sin(39*flow)
    r = 1+back*smooth(b/.55)*(.52*ridge-.026*seam+.012*g(abs(x)-.125,.09))
    return .824*r*x,.286+.895*r*cos(b),-.076+.84*r*sin(b)*cos(a)


def brushed(u,t):
    a,b,x,back,flow = scalp(u,t)
    shade = .59+.25*cos(22*flow)+.086*sin(34*flow)-.42*g(x,.042)
    color = rgb(0xd1986a).lerp(rgb(0xffedc9),shade)
    return honey(u*6,t).lerp(color,back)


hair.grid(80,39,cap,brushed,True)
for i in range(len(hair.uv)):
    t,u = divmod(i,81)
    a,b,x,back,flow = scalp(u/80,t/39)
    hair.uv[i] = (mix(u*.12,flow*1.14,back),abs(x))


def lock(path,w,h,n=24,m=12,part=hair):
    def point(u,t,k):
        p = spline(path,t)
        axis = (spline(path,min(1,t+.002))-spline(path,max(0,t-.002))).normalized()
        side = axis.cross(V((0,0,1))).normalized()
        normal = side.cross(axis)
        f = w(t) if callable(w) else w*sin(pi*(.15+.85*t))**.66
        return p+f*(side*sin(tau*u)+normal*h*cos(tau*u))
    part.grid(m,n,point,honey)


for s in (-1,1):
    def mirror(path):
        return [(s*x,y,z) for x,y,z in path]
    lock(mirror([(.066,.98,.421),(.268,.858,.538),(.447,.715,.54),(.561,.487,.495),
                 (.687,.258,.422),(.835,.216,.335),(.932,.324,.257)]),
         lambda t:.212*sin(pi*(.18+.82*t))**.94,.5,28,16)
    lock(mirror([(.115,.94,.482),(.267,.81,.622),(.375,.628,.642),(.409,.495,.611),
                 (.377,.41,.648),(.298,.37,.689),(.231,.417,.673)]),lambda t:.137*(1-t**1.16),.46)
    lock(mirror([(.18,.885,.491),(.48,.736,.567),(.637,.49,.522),(.757,.254,.419),
                 (.841,.203,.364),(.909,.28,.253)]),.076,.64,20,8)
    # 하트의 움푹한 부분에서 갈라져 이마 한가운데로 돌아오는 두 갈래.
    lock(mirror([(-.017,.699,.633),(.106,.814,.66),(.226,.786,.657),(.227,.62,.699),
                 (.175,.526,.718),(.074,.409,.746),(.028,.324,.757),(.073,.26,.757),
                 (.15,.283,.747),(.142,.345,.748),(.099,.328,.754)]),
         lambda t:.1*(1-t**1.18)*(.62+.49*smooth(t*6)),.48,54,14)
    lock(mirror([(.665,.398,.295),(.708,.155,.386),(.672,-.04,.441),(.59,-.174,.492),
                 (.573,-.245,.553),(.659,-.324,.558),(.666,-.389,.554),
                 (.592,-.45,.561),(.555,-.506,.564),(.623,-.563,.585),(.683,-.521,.58),(.646,-.493,.566)]),
         lambda t:.081*(1-t**1.56)*(.82+.18*cos(5*pi*t)),.61,52,10,locks)
    lock(mirror([(.253,.834,.621),(.425,.658,.659),(.515,.437,.601),(.623,.272,.529),
                 (.818,.244,.431),(.904,.331,.348)]),.038,.66,18,6)
    lock(mirror([(.713,.222,.4),(.676,.012,.468),(.559,-.139,.519),(.543,-.257,.55),
                 (.647,-.318,.58),(.64,-.409,.59),(.565,-.46,.582),(.555,-.52,.578)]),
         lambda t:.022*(1-t**1.32),.55,28,6,locks)
    # 목 뒤의 작은 롤은 끝을 바깥으로 풀고 어깨 뒤에 늘어뜨린다.
    def spiral(t):
        a = tau*(.06+2.73*t)
        r = .11+.024*sin(pi*t)-.064*t**5
        return s*(.357+.055*sin(t*pi)+r*cos(a)),-.29-.985*t,-.515+.07*t+r*sin(a)
    lock([spiral(i/32) for i in range(33)],lambda t:.099*(1-t**5),.83,54,10,rolls)
    start = len(rolls.points)
    lock(mirror([(.756,.48,-.138),(1.111,.591,-.181),(1.363,.49,-.169),(1.444,.19,-.124),
                 (1.415,-.137,-.105),(1.373,-.418,-.074)]),.395,.99,26,20,rolls)

    def drill(u,t,k):
        a = tau*(-.123+4.28*t+1.07*t*t)
        b = tau*u
        r = (.235+.173*cos(b))*(1-.284*t-.716*t**14)
        h = .257*(1-.46*t-.54*t**10)
        return (s*(1.276+.18*sin(t*pi*.8)+r*cos(a)),
                .262-2.492*t+.238*t*t+h*(sin(b)+.114*sin(3*b)),-.128+.16*t+r*sin(a))
    rolls.grid(16,128,drill,lambda u,t:honey(u,((4.28*t+1.07*t*t)+.02)%1),s<0)
    # 한 바퀴마다 바깥으로 조금 풀리는 가는 금발
    def wisp(u,t,k):
        x,y,z = drill(u*.026,t,k)
        a = tau*(-.123+4.28*t+1.07*t*t)
        r = (.005+.031*sin(pi*t)**2)*sin(pi*t)**.43
        return x+s*r*cos(a),y+.012*sin(tau*u)-.04,z+r*sin(a)
    rolls.grid(4,78,wisp,0xffe1ac,s<0)
    # 묶은 곳은 그대로 두고 어깨에 닿기 전부터 큰 롤을 등 뒤로 넘긴다.
    for i in range(start,len(rolls.points)):
        x,y,z = rolls.points[i]
        f = smooth((.08-z)/.89)
        rolls.points[i] = (x*(1+.052*f),y+.509*f,z)
    for j in range(2):
        for l in range(21):
            t = l/20
            a = 3.72*t-1.23
            pearl(bows,(s*(1.377+.429*sin(a)),.464-.21*t-(.202+.157*j)*sin(pi*t),-.123+.446*cos(a)),.038)
# 머리카락의 흐름을 따라가는 가느다란 광택
for part in [hair,rolls,locks]:
    part.uv = [(u*2.56,t) for u,t in part.uv]
hair.finish(.33)
rolls.finish(.32)
locks.finish(.36)


def rose(part,x,y,z,r,s=1):
    for i in range(10):
        def petal(u,t,k):
            a = i*2.4+(u-.5)*2.28
            l = r*(.16+.078*i)*(.55+.46*t+.23*t**5)
            return (x+l*cos(a),y+l*sin(a),z+s*r*((.96-.042*i)*sin(t*1.92)*(.63+.37*sin(pi*u))-.15))
        part.grid(6,3,petal,lambda u,t:rgb(0xc32451).lerp(rgb(0xffb4c0),t**1.18),s==1)
    for i in range(3):
        def leaf(u,t,k):
            a = 2.4*i-.67
            l,w = r*(.55+1.06*t),r*(2*u-1)*.359*sin(pi*t)
            return x+l*cos(a)-w*sin(a),y+l*sin(a)+w*cos(a),z+s*r*(.15*sin(pi*u)-.12*t)
        part.grid(2,4,leaf,lambda u,t:0x92a45a if u==.5 else 0x475e30,s==1)


def bow(part,x,y,z,r,color,angle=0,back=1,tail=1,trim=False):
    for s in (-1,1):
        def pos(a,b,d):
            return x+r*(s*a*cos(angle)-b*sin(angle)),y+r*(s*a*sin(angle)+b*cos(angle)),z+back*r*d
        def loop(u,t,k):
            a = tau*u
            w = .112+.288*sin(pi*t*.675)
            return pos(.069+.9*t+.048*cos(2*a)*t,w*sin(a)+.067*t,
                       (.098+.16*sin(pi*t))*(1+.37*cos(4*a))*cos(a)-.072*t*t+.063*sin(a)*sin(4*t))
        part.grid(14,7,loop,lambda u,t:rgb(color)*(.91+.082*cos(tau*4*u)+.141*sin(pi*t)),s<0)
        def ribbon(u,t,k):
            a = .095+.412*t+(.098+.105*t)*(u*2-1)
            b = -tail*(.05+t*(1.13-.179*sin(pi*u)**3))
            if trim:
                # 치맛단의 곡률을 따라 뒤 리본을 펼치고 끝에 구멍 레이스를 잇는다.
                a += .094*t+(u-.5)*.195*t
                b = -tail*(.05+t*(1.05+.123*u-.038*sin(pi*u)))
                return pos(a,b,.14+1.34*t-.328*t*t+.095*sin(pi*t)+.039*cos(tau*u))
            return pos(a,b,-.041+.06*sin(5*t)+.029*cos(tau*u)+.148*t)
        part.grid(12 if trim else 6,6,ribbon,lambda u,t:rgb(color)*(.93+.09*sin(tau*u)),s>0)
        if trim:
            lace(part,lambda u,t:ribbon(u,.996+.094*t,None),6,flip=s>0)
    oval(part,(x,y,z),(.181*r,.191*r,.21*r),color)


for s in (-1,1):
    bow(bows,s*.936,.557,-.493,.426,pink,-s*1.141,back=-1)
    bow(bows,s*.958,.546,.322,.477,pink,-s*1.111)
    rose(bows,s*.983,.557,.448,.169)
    for path in [[(0,1.201,.322),(.108,1.306,.286),(.153,1.416,.257),(.091,1.482,.243),
                  (.032,1.467,.247),(0,1.404,.257)],
                 [(.006,1.21,.327),(.251,1.297,.263),(.393,1.264,.246),(.431,1.181,.251),
                  (.367,1.135,.279),(.348,1.189,.284)]]:
        tube(crown,lambda t:spline(mirror(path),t),.024,gold,23,8)
    tube(crown,lambda t:(s*.44*t,1.228-.087*t*t,.34-.098*t*t),.028,gold)
    pearl(crown,(s*.438,1.144,.245),.041)
for y in [1.22,1.402,1.515]:
    pearl(crown,(0,y,.343 if y<1.3 else .252),.039,gold)
crown.finish(.22,.65)
bows.finish(.39)


# 레이스 한 조각의 외곽과 작은 구멍을 이어 붙인다.
def lace(part, fn, count, color=ivory, flip=False):
    for j in range(count):
        def p(u,t):
            return fn((j+u)/count,t*(.649+.351*sin(pi*u)**.6))
        for h in range(3):
            i = len(part.points)
            for outer in (True,False):
                for a,b in [(0,0),(.5,0),(1,0),(1,.5),(1,1),(.5,1),(0,1),(0,.5)]:
                    if not outer:
                        a,b = .5+(a-.5)*.473,.596+(b-.5)*.181
                    part.add(lambda k:p((a+h)/3,b),color if outer else rgb(color)*.84)
            for l in range(8):
                a,b = i+l,i+(l+1)%8
                f = [a,b,b+8,a+8]
                part.faces.append(f[::-1] if flip else f)


band = Part('Band')
for j in (0,1):
    def bonnet(u,t):
        a = (u-.5)*2.996
        r = 1+.136*t+.032*sin(22*a)*t-.084*j
        return .823*r*sin(a),.202+.903*r*cos(a),.335+.219*j+(.102+.052*sin(24*a))*t-.056*t*t*j
    lace(band,bonnet,21,flip=False)
band.finish(.7)

dress, lacework = Part('Dress'), Part('Lace')
jewels = Part('Jewels')


def rings(part, rows, n=32, pleats=0, amplitude=0, x=0, z=0):
    def point(u,t,k):
        y,w,d,c = rows[round(t*(len(rows)-1))]
        a = tau*u
        f = amplitude*sin(pleats*a+.64*y)
        return x+(w+f)*sin(a),y,z+(d+f)*cos(a)
    part.grid(n,len(rows)-1,point,lambda u,t:rgb(rows[round(t*(len(rows)-1))][3])*(1+.044*sin(pleats*tau*u) if pleats else 1),True)


rings(dress,[(1.85,.159,.16,0xffc3a9),(1.516,.183,.18,0xffd5c5),(1.474,.499,.257,pink),
             (1.402,.706,.321,pink),(1.25,.717,.38,pink),(.93,.587,.402,pink),
             (.675,.491,.357,berry),(.523,.541,.39,pink)],40,14,.009)
lace(lacework,lambda u,t:((.237+.131*t)*sin(tau*u),1.352+.242*t,(.342+.084*t)*cos(tau*u)),12)
def bib(u,t,k=None):
    a = (u-.5)*pi
    return .473*sin(a)*t,1.45-.59*t*cos(a),.39+.094*t*cos(a)-.099*(t*sin(a))**2


dress.grid(36,7,bib,ivory,True)
lace(lacework,lambda u,t:bib(u,.98+.26*t),16)
bow(jewels,0,1.316,.454,.316,blue)
oval(jewels,(0,1.314,.546),(.086,.108,.047),gold)
oval(jewels,(0,1.314,.578),(.062,.083,.044),ivory)
for y in [1.084,.971,.858]:
    pearl(jewels,(0,y,.49),.034,gold)
bow(jewels,0,.567,.443,.392,blue)
rose(jewels,0,.567,.516,.146)
for s in (-1,1):
    rose(jewels,s*.4,1.088,.403,.071)
    for j in range(10):
        t = j/10
        pearl(jewels,(s*.394*t,.815+.262*t*t,.496-.09*t*t),.022)
# 허리띠의 접힌 모서리
rings(dress,[(.676,.519,.381,berry),(.652,.536,.39,pink),(.584,.537,.392,0xffbace),
             (.484,.543,.406,pink),(.467,.55,.414,berry)])
dress.finish()
lacework.finish()
jewels.finish(.37)


# 종 모양 치마를 세 겹 주름 위에 덮는다. 진주와 작은 장미를 같은 곡면에 붙인다.
skirt, garland = Part('Skirt'),Part('Garland')
def bell(a,t):
    f = sin(1.24*t)
    r = .531+1.024*f+.027*t*cos(24*a+.31*t)
    y = .489-1.214*t-.144*(.5+.5*cos(8*a))*t**2
    return V((r*sin(a),y,r*.784*cos(a)))


skirt.grid(128,12,lambda u,t,k:bell(u*tau,t),lambda u,t:rgb(0xffb2c8)*(.95+.05*cos(24*u*tau)),True)
lace(skirt,lambda u,t:bell(tau*u,1+.124*t),48,flip=True)
for j,c in enumerate([0xffb6cc,ivory,pink]):
    def tier(u,t):
        a = tau*u
        fold = sin(32*a+.51*j+.6*t)
        r = 1.255+.116*j+.33*t+.066*fold*t
        y = -.634-.255*j-.544*t+.035*t*cos(32*a+j*.71)
        return r*sin(a),y,r*.777*cos(a)
    skirt.grid(160,5,lambda u,t,k:tier(u,t),
               lambda u,t:rgb(c)*(.762+.174*t+.075*sin(32*tau*u+.51*j+.6*t)),True)
    lace(skirt,lambda u,t:tier(u,1+.202*t),40,c,True)

for i in range(8):
    a = tau*i/8
    for j in range(1,16):
        t = j/16
        p = bell(a+tau*t/8,.656+.258*sin(pi*t))
        pearl(garland,p+V((.032*sin(a+tau*t/8),0,.032*cos(a+tau*t/8))),.032)
    p = bell(a,.725)
    if i%2==0:
        if i in (0,4):
            rose(garland,p.x,p.y,p.z+(.05 if i==0 else -.05),.139,1 if i==0 else -1)
    else:
        bow(garland,p.x,p.y,p.z+(.073 if p.z>0 else -.073),.182,blue,back=1 if p.z>0 else -1)
for s in (-1,1):
    for h in range(15):
        t = h/14
        a = s*(.083+.798*t*t)
        p = bell(a,.042+.65*t)
        pearl(garland,p+V((.03*sin(a),0,.039*cos(a))),.031)
    rose(garland,s*.632,-.006,.755,.104)
bow(garland,0,.419,-.537,.748,0xff98b5,back=-1,tail=1.63,trim=True)
rose(garland,0,.424,-.729,.162,-1)
skirt.finish(.68)
garland.finish(.36)

# 흰 블루머와 타이츠를 이어 신기고 발등에는 구두끈을 두른다.
legs = Part('Legs')
for s in (-1,1):
    x = s*.243
    rings(legs,[(.15,.254,.278,ivory),(-.422,.381,.395,ivory),(-1.076,.39,.374,ivory),
                (-1.235,.295,.274,ivory),(-1.3,.3,.323,ivory),(-1.31,.19,.199,ivory),
                (-1.64,.192,.204,0xfff6fa),(-1.858,.194,.197,0xfff6fa),(-2.101,.199,.211,0xfff6fa),
                (-2.618,.143,.146,0xfff9fa),(-2.944,.148,.143,0xfff8fc),(-3.064,.14,.144,ivory)],20,x=x)
    rings(legs,[(-2.752,.154,.162,berry),(-2.768,.161,.168,pink),(-2.841,.161,.168,pink),
                (-2.854,.152,.163,berry)],18,x=x)
    oval(legs,(x,-3.02,.085),(.228,.202,.382),pink,24,12)
    rings(legs,[(-3.106,.207,.361,berry),(-3.146,.231,.384,0xe36484),
                (-3.196,.224,.37,0xa83855),(-3.203,.002,.002,0xa83855)],24,x=x,z=.093)
    bow(legs,x,-2.924,.367,.186,blue,tail=.28)
    pearl(legs,(x,-2.924,.402),.048,gold)
    pearl(legs,(x+s*.156,-2.803,0),.047,gold)
legs.finish(.45)

# 팔 한쪽만 내보내고 반대쪽은 게임에서 뒤집어 쓴다.
arm = Part('Sleeve')
human.upper,human.fore = .916,.966
human.wrist = human.upper+human.fore
rings(arm,[(.177,.001,.001,pink),(.158,.142,.157,pink),(.101,.214,.227,pink),
           (-.104,.313,.337,pink),(-.29,.319,.338,pink),(-.422,.295,.311,pink),
           (-.501,.191,.194,berry),(-.56,.223,.216,pink),(-.613,.165,.172,ivory)],32,8,.018)
rings(arm,[(-.494,.18,.184,ivory),(-.671,.167,.17,ivory),(-.842,.15,.156,ivory),
           (-.907,.145,.146,ivory),(-.984,.143,.146,ivory),(-1.182,.151,.154,ivory),
           (-1.576,.123,.124,ivory),(-1.693,.124,.127,ivory),(-1.741,.141,.141,blue),
           (-1.81,.138,.14,blue),(-1.87,.115,.111,ivory)],20)
for y,r,n in [(-.558,.208,12),(-1.797,.129,8)]:
    def frill(u,t):
        a = tau*u
        w = r*(1+.46*t+.078*sin(n*a)*t)
        return w*sin(a),y-r*t,w*cos(a)
    lace(arm,frill,n,flip=True)
rose(arm,.118,-.494,-.196,.096,-1)
bow(arm,.076,-1.746,-.121,.145,blue,back=-1,tail=.46)
hand_start = len(arm.points)
human.rig_arm(arm,lambda x,y,z:0xffcfb9,shoulder_start=-.21,shoulder_span=.398,elbow_span=.177)
sleeve = bpy.data.objects['Sleeve']
for v in list(sleeve.data.vertices)[hand_start:]:
    v.co.x *= .774
    v.co.y *= .774
    v.co.z = -human.wrist+(v.co.z+human.wrist)*.721

for name in ('Face','Lids','Eyes'):
    for key in bpy.data.objects[name].data.shape_keys.key_blocks[1:]:
        key.value = 0

args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
if not args:
    human.export(out)
if args:
    sys.path.insert(0,str(here))
    import beauty
    beauty.render(root,eye_level,args)
