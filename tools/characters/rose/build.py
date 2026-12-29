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
eye_level = 2.425
ivory, pink, berry, blue, gold = 0xffefd9, 0xd0798c, 0x91354e, 0x83afd7, 0xedb050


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


# 눈높이를 원점으로 두고 이마, 광대, 턱의 앞뒤 윤곽을 따로 잡는다.
profile = [(-.594,.001,.313,.313),(-.58,.073,.369,.182),(-.542,.153,.404,.066),
           (-.476,.249,.441,-.082),(-.389,.343,.475,-.247),(-.275,.436,.509,-.406),
           (-.156,.486,.526,-.493),(-.057,.501,.532,-.529),(.089,.505,.545,-.546),
           (.216,.501,.524,-.551),(.374,.456,.451,-.5),(.501,.367,.356,-.425),
           (.607,.214,.186,-.287),(.657,.001,-.044,-.044)]


def section(y):
    i = next((i for i,row in enumerate(profile[1:]) if y<=row[0]),len(profile)-2)
    a,b,c,d = [profile[max(0,min(len(profile)-1,j))] for j in range(i-1,i+3)]
    h = c[0]-b[0]
    t = (y-b[0])/h
    def curve(j):
        left = (c[j]-a[j])/(c[0]-a[0])
        right = (d[j]-b[j])/(d[0]-b[0])
        return mix(b[j],c[j],smooth(t))+h*t*(1-t)*((1-t)*left-t*right)
    front,back = curve(2),curve(3)
    return curve(1),(front-back)/2,(front+back)/2


def depth(x,y,k='rest'):
    w,d,c = section(y)
    a = abs(x)
    q = max(0,1-(a/w)**2)
    bridge = .042*g(x,.056)*g(y+.131,.143)
    nose = .054*g(x,.049)*g(y+.216,.043)
    lip = .019*g(x,.124)*g(y+.346,.06)
    cheek = (.011+.008*(k=='happy'))*g(a-.293,.128)*g(y+.184,.111)
    socket = .019*g(a-.207,.129)*g(y+.029,.082)
    return c+d*q**.435+(bridge+nose+lip+cheek-socket)*q


face = Part('Face', moods[1:])
ink, eyes = Part('Lids',moods), Part('Eyes',moods)


def cheek(u,t,k='rest'):
    a = pi*(u-.5)
    y = .0315-.6255*cos(pi*t)
    w,d,c = section(y)
    x = sin(a)*w
    return x,y,depth(x,y,k)


def makeup(u,t):
    x,y,z = cheek(u,t)
    c = rgb(0xffdcd1)
    for hue, strength in [(0xc47b69,.46*smooth((abs(x)-.317)/.18)+.24*smooth((y-.033)/.21)),
                          (0xe86c76,.45*g(abs(x)-.304,.141)*g(y+.187,.089)),
                          (0xb45156,.42*g(abs(x)-.249,.147)*g(y-.025,.065)),
                          (0xff796e,.46*g(x,.058)*g(y+.228,.046)),
                          (0xe87a71,.44*g(x,.124)*g(y+.348,.04))]:
        c = c.lerp(rgb(hue),strength)
    return c.lerp(rgb(0xd38d78),.65*smooth((.198-z)/.28))


face.grid(66,40,cheek,makeup)


def back(u,t,k):
    y = .0315-.6255*cos(pi*t)
    w,d,c = section(y)
    a = (.5+u)*pi
    return w*sin(a),y,c+d*cos(a)


face.grid(14,40,back,lambda u,t:makeup(0,t))
for s in (-1,1):
    oval(face,(s*.482,-.121,.052),(.083,.13,.067),0xf6af98)
    oval(face,(s*.524,-.12,.101),(.039,.077,.032),0xc46965,8,5)
    def nostril(u,t,k):
        x = s*(.012+.026*u)
        y = -.246+.005*sin(pi*u)*(.6+t)
        return x,y,depth(x,y,k)+.003
    face.grid(8,1,nostril,0xb86458,s<0)
oval(face,(-.008,-.208,depth(-.008,-.208)+.002),(.009,.005,.003),0xfff4da,8,4)


# 한쪽 입꼬리를 살짝 당기고 아래 입술에만 부드러운 하이라이트를 준다.
def smile(u,t,k):
    v = 2*u-1
    q = 1-v*v
    x = v*{'rest':.113,'happy':.136,'sad':.082}[k]
    y = {'rest':-.352+.019*v*v+.008*v,'happy':-.335+.034*v*v+.004*v,'sad':-.362-.024*v*v}[k]
    y += .0024*g(v,.18)
    gap = .056*q**.73 if k=='happy' else 0
    if layer=='upper':
        y += t*q**.7*(.012+.005*g(abs(v)-.29,.22))
    elif layer=='lip':
        y -= gap+.019*t*q**.82
    elif layer=='inside':
        y -= gap*t
    else:
        y += .01*(t-.5)*(.91+.49*v**6)*smooth(q*14)
    return x,y,depth(x,y,k)+(.009 if layer=='line' else .005)


for layer,paint in [('upper',lambda u,t:rgb(0xb94455).lerp(rgb(0xf49c92),t)),
                    ('lip',lambda u,t:rgb(0xe2576b).lerp(rgb(0xffb5a9),t)),
                    ('inside',lambda u,t:rgb(0x751b30).lerp(rgb(0xff9599),smooth((t-.19)/.57))),
                    ('line',0x661725)]:
    face.grid(22,3,smile,paint,layer in ('lip','inside'))
face.finish(.84)


# 흰자와 위아래 눈매를 같은 곡선에서 접어 눈웃음 때 틈이 나지 않는다.
for s in (-1,1):
    def eye(u,t,k,dy=0,dz=0):
        x = .089+.286*u
        q = sin(pi*u)**.77
        mid = -.051+.022*u+.018*u**5
        lo = mid-(.066+.023*u)*q
        hi = mid+(.086-.025*u)*q
        if k=='blink':
            lo = hi = mid-.04*q
        if k=='happy':
            lo = hi = -.062+.054*q+.034*u
        if k=='sad':
            hi += (.035-.079*u)*q-.041*u
            lo -= .041*u
        y = mix(lo,hi,t)+dy
        bulge = .017*q*sin(pi*t) if k not in ('blink','happy') else 0
        return s*x,y,depth(x,y,k)+.006+bulge+dz

    def sclera(u,t,k):
        x,y,z = eye(u,t,k)
        if k=='rest':
            eyes.uv.append(((.5+(x-s*.221+.01)/.361)/3,.5-(y+.027)/.393))
        return x,y,z
    eyes.grid(32,8,sclera,lambda u,t:rgb(0xfff8f5).lerp(rgb(0x81445c),.51*t**5+.29*(2*u-1)**6),s<0)

    def liner(u,t,k):
        v = min(.942,u*1.113)
        tail = u*1.113-v
        w = (.014+.022*v**1.38)*smooth(u*8)*smooth((1-u)*6)
        x,y,z = eye(v,1,k,w*(t-.22),.006)
        return x+s*.337*tail,y+tail*(.085+.85*tail),z-tail*.29
    ink.grid(40,3,liner,lambda u,t:rgb(0x1a0d1d).lerp(rgb(0x6a2b32),.47*t**4),s<0)
    for j in range(4):
        def lash(u,t,k):
            x,y,z = eye(.57+.104*j+u*.074*(1-t)**1.53,1,k,.005,.009)
            return x+s*(.011+.012*j)*t**1.42,y+(.041-.002*j)*t,z+.008*t
        ink.grid(2,4,lash,0x28101a,s<0)
    ink.grid(30,2,lambda u,t,k:eye(u,0,k,-.01*t*u*sin(pi*u)**.4,.005),0x863e42,s>0)
    ink.grid(26,1,lambda u,t,k:eye(u,1,k,(.029+.004*t)*sin(pi*u)**.8,.004),0xc37264,s<0)
    for j in range(3):
        def lower(u,t,k):
            x,y,z = eye(.687+.086*j+.024*u*(1-t),0,k,0,.006)
            return x+s*.014*t,y-.013*t,z
        ink.grid(1,2,lower,0x712f30,s>0)

    def brow(u,t,k):
        x = .105+.263*u
        y = .109+.033*sin(pi*u*.88)-.015*u+(t-.5)*.024*sin(pi*u)**.61*(1.42-.93*u)
        y += .009*s+(k=='sad')*(.037-.127*u)+(k=='happy')*.018
        return s*x,y,depth(x,y)+.006
    ink.grid(24,2,brow,0xa06443,s<0)
ink.finish(.8)
eye_obj = eyes.finish()


def iris():
    # 하나의 작은 그림에 평소, 돌아보는 중, 주시 중의 홍채를 나란히 둔다.
    y,x = np.mgrid[-2:2:256j,-2:2:256j]
    r = np.hypot(x,y)
    angle = np.arctan2(y,x)
    tiles = []
    for dark,mid,light in [(0x111937,0x2e5894,0x70b9ec),(0x802d06,0xff8100,0xffce36),(0x79091d,0xff131c,0xff5950)]:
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
        for a,b,w in [(-.315,-.417,.185),(.285,-.24,.086),(.46,.39,.115),(-.37,.45,.052),(.12,.68,.04),(-.68,-.15,.047)]:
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
    stripe = .614+.14*cos(tau*2*u)+.086*sin(tau*5*u)+.073*sin(tau*7*u)
    color = rgb(0xb8804c).lerp(rgb(0xffedc5),stripe)
    return color.lerp(rgb(0xfffbee),.62*g(t-.39+.031*cos(18*u),.047)*stripe)


# 뒤통수 한가운데에서 양쪽 묶음까지 결이 이어지는 한 장의 곡면.
def scalp(u,t):
    a = (u-.5)*tau
    b = t*(.928+.183*smooth(abs(a)/.39)+.856*smooth((abs(a)-.34)/.96)+.78*smooth((abs(a)-1.22)/.99))
    x = sin(b)*sin(a)
    back = smooth((abs(a)-1.19)/.75)
    flow = b+.355*abs(x)**.84+.08*sin(2*b)*x*x
    return a,b,x,back,flow


def cap(u,t,k):
    a,b,x,back,flow = scalp(u,t)
    seam = g(x,.039)
    ridge = .012*cos(22*flow)+.002*sin(39*flow)
    r = 1+back*smooth(b/.55)*(.52*ridge-.026*seam+.012*g(abs(x)-.125,.09))
    return .833*r*x,.231+.947*r*cos(b),-.04+.887*r*sin(b)*cos(a)


def brushed(u,t):
    a,b,x,back,flow = scalp(u,t)
    shade = .59+.25*cos(22*flow)+.086*sin(34*flow)-.42*g(x,.042)
    color = rgb(0xa5693b).lerp(rgb(0xffedc2),shade)
    return honey(u*6,t).lerp(color,back)


hair.grid(64,30,cap,brushed,True)
for i in range(len(hair.uv)):
    t,u = divmod(i,65)
    a,b,x,back,flow = scalp(u/64,t/30)
    hair.uv[i] = (mix(u*.12,flow*1.14,back),abs(x))


def lock(path,w,h,n=20,m=10,part=hair):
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
         lambda t:.212*sin(pi*(.18+.82*t))**.94,.5,24,12)
    lock(mirror([(.115,.94,.482),(.267,.81,.622),(.375,.628,.642),(.409,.495,.611),
                 (.377,.41,.648),(.298,.37,.689),(.231,.417,.673)]),lambda t:.137*(1-t**1.16),.46)
    lock(mirror([(.18,.885,.491),(.48,.736,.567),(.637,.49,.522),(.757,.254,.419),
                 (.841,.203,.364),(.909,.28,.253)]),.076,.64,20,8)
    # 가르마의 넓은 면에서 가느다란 끝으로 감아 내린다.
    lock(mirror([(.002,.936,.561),(.186,.887,.62),(.306,.754,.656),(.303,.596,.709),
                 (.212,.444,.726),(.098,.375,.742)]),lambda t:.101*(1-t*t),.54,28,10)
    # 하트의 움푹한 부분에서 갈라져 이마 한가운데로 돌아오는 두 갈래.
    lock(mirror([(-.017,.721,.693),(.098,.841,.696),(.212,.798,.695),(.21,.62,.738),
                 (.153,.526,.753),(.07,.409,.769),(.031,.32,.769),(.073,.284,.774),
                 (.15,.283,.747),(.142,.345,.748),(.099,.328,.754)]),
         lambda t:.117*(1-t**1.03)*(.53+.64*smooth(t*7)),.5,46,14)
    lock(mirror([(.665,.398,.295),(.708,.155,.386),(.672,-.04,.441),(.59,-.174,.492),
                 (.544,-.245,.553),(.626,-.324,.558),(.65,-.389,.554),
                 (.592,-.45,.561),(.555,-.506,.564),(.623,-.563,.585),(.683,-.521,.58),(.646,-.493,.566)]),
         lambda t:.085*(1-t**1.59)*(.9+.1*cos(4*pi*t)),.61,40,9,locks)
    lock(mirror([(.253,.834,.621),(.425,.658,.659),(.515,.437,.601),(.623,.272,.529),
                 (.818,.244,.431),(.904,.331,.348)]),.038,.66,18,6)
    # 목 뒤의 작은 롤은 끝을 바깥으로 풀고 어깨 뒤에 늘어뜨린다.
    def spiral(t):
        a = tau*(.06+1.96*t)
        r = .078+.037*sin(pi*t)-.064*t**5
        return s*(.36+.177*sin(t*pi*.73)+r*cos(a)),-.225-1.32*t,-.487+.032*t+r*sin(a)
    lock([spiral(i/32) for i in range(33)],lambda t:.139*(1-t**3),.83,38,8,rolls)
    start = len(rolls.points)
    lock(mirror([(.756,.48,-.138),(1.063,.594,-.155),(1.276,.508,-.14),(1.386,.19,-.124),
                 (1.351,-.162,-.105),(1.243,-.431,-.084)]),.352,.99,22,14,rolls)

    def drill(u,t,k):
        a = tau*(-.123+2.62*t+1.14*t*t)
        b = tau*u
        r = (.196+.168*cos(b)+.009*sin(5*b+4*t))*(1-.276*t-.724*t**12)
        h = .382*(1-.41*t-.59*t**7)
        return (s*(1.259+.126*sin(t*pi*1.56)-.151*t+.052*sin(14*t)+r*cos(a)),
                .265-2.875*t+.254*t*t+h*(sin(b)+.069*sin(3*b)+.035*cos(5*b)),-.131-.087*t+r*sin(a)+.081*sin(8*t))
    rolls.grid(20,106,drill,lambda u,t:honey(u,((2.62*t+1.14*t*t)+.02)%1),s<0)
    # 큰 롤의 겉면을 따라 폭이 다른 작은 머리 다발을 포갠다.
    def curl(u,t,k):
        a = tau*(-.123+2.62*t+1.14*t*t)
        v = .054+.061*sin(12*t)+.053*cos(tau*u)
        x,y,z = drill(v,t,k)
        d = (.022+.014*sin(7*t))*(1-t**6)*(.59+.69*sin(tau*u))
        return x+s*d*cos(a),y+.039*(1-t),z+d*sin(a)
    rolls.grid(8,96,curl,lambda u,t:honey(.53*u,t),s<0)
    # 묶은 곳은 그대로 두고 어깨에 닿기 전부터 큰 롤을 등 뒤로 넘긴다.
    for i in range(start,len(rolls.points)):
        x,y,z = rolls.points[i]
        f = smooth((.08-z)/.89)
        rolls.points[i] = (x*(1-.053*f),y+.371*f+.306*smooth((-.96-z)/.52),z)
    for j in range(2):
        for l in range(20):
            t = l/19
            a = 3.32*t-1.14
            pearl(bows,(s*(1.313+.375*sin(a)),.5-.134*t-(.163+.112*j)*sin(pi*t),-.116+.407*cos(a)),.038)
# 머리카락의 흐름을 따라가는 가느다란 광택
for part in [hair,rolls,locks]:
    part.uv = [(u*3.31,t) for u,t in part.uv]


def fit_hair(part):
    part.points = [(.693*x,.726*y-.012,.628*z-.061) for x,y,z in part.points]


for part in (hair,rolls,locks):
    fit_hair(part)
hair.finish(.39)
rolls.finish(.32)
locks.finish(.36)


def rose(part,x,y,z,r,s=1):
    for i in range(10):
        def petal(u,t,k):
            a = i*2.4+(u-.5)*2.28
            l = r*(.16+.078*i)*(.55+.46*t+.23*t**5)
            return (x+l*cos(a),y+l*sin(a),z+s*r*((.96-.042*i)*sin(t*1.92)*(.63+.37*sin(pi*u))-.15))
        part.grid(5,3,petal,lambda u,t:rgb(0x9d173b).lerp(rgb(0xf89cac),t**1.18),s==1)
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
        part.grid(12,6,loop,lambda u,t:rgb(color)*(.91+.082*cos(tau*4*u)+.141*sin(pi*t)),s<0)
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
        tube(crown,lambda t:spline(mirror(path),t),.024,gold,20,6)
    tube(crown,lambda t:(s*.44*t,1.228-.087*t*t,.34-.098*t*t),.028,gold)
    pearl(crown,(s*.438,1.144,.245),.041)
for y in [1.22,1.402,1.515]:
    pearl(crown,(0,y,.343 if y<1.3 else .252),.039,gold)
fit_hair(crown)
fit_hair(bows)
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
        r = 1.032+.14*t+.028*sin(22*a)*t-.096*j
        return .823*r*sin(a),.202+.903*r*cos(a),.335+.219*j+(.102+.052*sin(24*a))*t-.056*t*t*j
    lace(band,bonnet,21,flip=False)
fit_hair(band)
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


rings(dress,[(2.126,.196,.21,0xc27764),(1.79,.145,.149,0xffc1ae),(1.53,.166,.166,0xffd1bf)])
rings(dress,[(1.59,.193,.205,ivory),(1.47,.205,.222,ivory),(1.462,.499,.257,ivory),
             (1.402,.621,.294,pink),(1.25,.609,.354,pink),(.93,.544,.374,pink),
             (.675,.475,.334,berry),(.523,.541,.39,pink)],40,14,.009)
lace(lacework,lambda u,t:((.197+.058*t)*sin(tau*u),1.431+.253*t,(.213+.049*t)*cos(tau*u)),12)


def yoke(u,t,k=None):
    a = tau*u
    return (.181+.32*t)*sin(a),1.545-.11*t-.09*t*cos(a),(.19+.206*t)*cos(a)


dress.grid(40,5,yoke,ivory)
lace(lacework,lambda u,t:yoke(u,.98+.181*t),24)


def bib(u,t,k=None):
    a = (u-.5)*pi
    x = .437*sin(a)*t
    fall = t*cos(a)
    return x,1.527-.671*fall-.179*abs(x),.293+.156*smooth(fall/.41)-.29*x*x+.008*cos(x*81)*smooth(fall/.3)


dress.grid(36,7,bib,ivory,True)
lace(lacework,lambda u,t:bib(u,.98+.26*t),16)
bow(jewels,0,1.341,.498,.317,blue)
oval(jewels,(0,1.339,.572),(.086,.108,.047),gold)
oval(jewels,(0,1.339,.606),(.062,.083,.044),ivory)
for y in [1.084,.971,.858]:
    pearl(jewels,(0,y,.501),.034,gold)
bow(jewels,0,.567,.443,.392,blue)
rose(jewels,0,.567,.516,.146)
for s in (-1,1):
    rose(jewels,s*.376,1.088,.435,.071)
    for j in range(10):
        t = j/10
        pearl(jewels,(s*.366*t,.805+.262*t*t,.485-.052*t*t),.022)
# 허리띠의 접힌 모서리
rings(dress,[(.676,.519,.381,berry),(.652,.536,.39,pink),(.584,.537,.392,0xe18e9d),
             (.484,.543,.406,pink),(.467,.55,.414,berry)])
# 허리선은 낮추고 앞가슴 장식은 몸판을 따라 감싼다.
for part in (dress,lacework,jewels):
    part.points = [(.926*x,.923*y,z-.185*smooth((1.37-z)/.86)) for x,y,z in part.points]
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


skirt.grid(100,10,lambda u,t,k:bell(u*tau,t),lambda u,t:rgb(0xd98294)*(.95+.05*cos(24*u*tau)),True)
lace(skirt,lambda u,t:bell(tau*u,1+.124*t),36,flip=True)
for j,c in enumerate([0xc97186,ivory,pink]):
    def tier(u,t):
        a = tau*u
        fold = sin(24*a+.51*j+.6*t)
        r = 1.255+.116*j+.33*t+.066*fold*t
        y = -.634-.255*j-.544*t+.035*t*cos(24*a+j*.71)
        return r*sin(a),y,r*.777*cos(a)
    skirt.grid(116,5,lambda u,t,k:tier(u,t),
               lambda u,t:rgb(c)*(.762+.174*t+.075*sin(24*tau*u+.51*j+.6*t)),True)
    lace(skirt,lambda u,t:tier(u,1+.202*t),32,c,True)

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
bow(garland,0,.419,-.537,.748,0xba536b,back=-1,tail=1.63,trim=True)
rose(garland,0,.424,-.729,.162,-1)
# 허리에서부터 주름을 길게 떨어뜨려 무릎 아래까지 덮는다.
for part in (skirt,garland):
    part.points = [(x*(.925-.152*smooth((.5-z)/1.51)),y*(.925-.172*smooth((.5-z)/1.51)),.304+(z-.489)*1.318)
                   for x,y,z in part.points]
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
legs.points = [(.936*x,.94*y,z-.935*smooth((.04-z)/2.72)) for x,y,z in legs.points]
legs.finish(.45)

# 팔 한쪽만 내보내고 반대쪽은 게임에서 뒤집어 쓴다.
arm = Part('Sleeve')
human.upper,human.fore = 1.046,1.084
human.wrist = human.upper+human.fore
rings(arm,[(.177,.001,.001,pink),(.158,.142,.157,pink),(.101,.214,.227,pink),
           (-.104,.313,.337,pink),(-.29,.319,.338,pink),(-.422,.295,.311,pink),
           (-.501,.191,.194,berry),(-.56,.223,.216,pink),(-.613,.165,.172,ivory)],32,8,.018)
rings(arm,[(-.494,.18,.184,ivory),(-.671,.167,.17,ivory),(-.781,.151,.154,ivory),(-.849,.146,.15,ivory),(-.884,.146,.149,ivory),
           (-.907,.145,.146,ivory),(-.941,.143,.146,ivory),(-.999,.145,.145,ivory),(-1.069,.148,.15,ivory),(-1.182,.151,.154,ivory),
           (-1.576,.123,.124,ivory),(-1.693,.124,.127,ivory),(-1.741,.141,.141,blue),
           (-1.81,.138,.14,blue),(-1.87,.115,.111,ivory)],20)
for y,r,n in [(-.558,.208,12),(-1.797,.129,8)]:
    def frill(u,t):
        a = tau*u
        w = r*(1+.46*t+.078*sin(n*a)*t)
        return w*sin(a),y-r*t,w*cos(a)
    lace(arm,frill,n,flip=True)
rose(arm,.143,-.481,-.162,.082,-1)
bow(arm,.076,-1.746,-.121,.145,blue,back=-1,tail=.46)
arm.points = [(x*.835,y*.835,z*human.wrist/1.882) for x,y,z in arm.points]
base_hand = human.hand


def fitted_hand(*args):
    x,y,z = base_hand(*args)
    tip = smooth((-y-human.wrist-.203)/.442)
    return (.892-.174*tip)*x,(y+human.wrist)*.89-human.wrist,.898*z+.021*tip


human.hand = fitted_hand
human.rig_arm(arm,lambda x,y,z:rgb(0xffd5bf).lerp(rgb(0xe98983),.47*smooth((human.hand_space(x,y,z)[0]-94)/91)),
              shoulder_start=-.17,shoulder_span=.294,elbow_span=.271)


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
