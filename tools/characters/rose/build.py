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
ivory, pink, berry, blue, gold = 0xfff7ed, 0xff95b2, 0xcd4068, 0x95beef, 0xf6b359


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
profile = [(-.51,.003,.004,.32),(-.497,.15,.18,.29),(-.462,.325,.332,.21),
           (-.406,.486,.46,.14),(-.336,.584,.533,.105),(-.25,.658,.605,.06),
           (-.16,.69,.637,.029),(-.05,.704,.665,0),(.11,.716,.687,-.012),
           (.33,.726,.712,-.025),(.55,.694,.68,-.035),(.76,.6,.59,-.04),
           (.97,.402,.407,-.06),(1.08,.002,.002,-.06)]


def section(y):
    i = next((j for j in range(len(profile)-1) if y<=profile[j+1][0]),len(profile)-2)
    a,b = profile[i:i+2]
    return [mix(a[j],b[j],(y-a[0])/(b[0]-a[0])) for j in (1,2,3)]


def depth(x,y):
    w,d,c = section(y)
    return c+d*max(0,1-(x/w)**2)**.36+.031*g(x,.048)*g(y+.119,.048)+.012*g(abs(x)-.38,.175)*g(y+.19,.083)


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
    c = rgb(0xffdfd6)
    for hue, strength in [(0xe59081,.42*smooth((abs(x)-.5)/.24)+.23*smooth((y-.14)/.44)),
                          (0xff6279,.64*g(abs(x)-.421,.177)*g(y+.191,.093)),
                          (0xd76e6c,.59*g(abs(x)-.364,.209)*g(y-.115,.099)),
                          (0xff7967,.58*g(x,.068)*g(y+.123,.05)),
                          (0xff978e,.38*g(x,.061)*g(y+.258,.04))]:
        c = c.lerp(rgb(hue),strength)
    return c


face.grid(56,32,cheek,makeup)
for s in (-1,1):
    oval(face,(s*.686,-.085,.087),(.117,.156,.09),0xffbfac,12,8)
    oval(face,(s*.726,-.085,.142),(.063,.094,.04),0xfa978b)
    for j in range(8):
        def blush(u,t,k):
            x,y = .306+j*.026+.024*t+.0035*u,-.167-.059*t+.009*cos(j)
            return s*x,y,depth(x,y)+.002
        face.grid(1,2,blush,0xff8d96,s>0)
    for x,y,r in [(.46,-.144,.009),(.484,-.152,.005)]:
        oval(face,(s*x,y,depth(x,y)+.003),(r,r*.65,r*.4),0xfff8de,6,3)

oval(face,(-.012,-.108,.696),(.012,.008,.005),0xfff5e8,8,4)
oval(face,(.005,-.135,.694),(.012,.007,.004),0xdd7470,8,4)


def pout(u,t,k):
    v = 2*u-1
    q = max(0,1-v*v)
    x = v*{'rest':.036,'happy':.089,'sad':.055}[k]
    y = {'rest':-.259+.025*q**1.52,'happy':-.221-.026*q,'sad':-.284+.036*q}[k]
    y += (t-.65)*q**.55*(.016 if k!='happy' else .075)
    return x,y,depth(x,y)+.006


face.grid(22,4,pout,lambda u,t:rgb(0xc3425a).lerp(rgb(0x520c27),smooth(t*1.5)))
face.finish(.83)


# 위쪽 속눈썹과 흰자가 같은 곡선을 따라가도록 눈꺼풀을 한 곳에서 계산한다.
def eye(s,u,t,k,dy=0,pad=0):
    v = -cos(pi*u)
    x = .332+.185*v
    arc = sin(pi*u)**.94
    mid = -.019+.021*v
    lo,hi = mid-.106*arc*(1+.18*v),mid+.135*arc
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
            eyes.uv.append((max(.001,min(.999,.5+(x-s*.316)/.258))/3,.5-(y-.013)/.288))
        return x,y,z
    eyes.grid(32,10,sclera,lambda u,t:rgb(0xfffafb).lerp(rgb(0x774064),.6*t**5+.27*cos(pi*u)**6),s<0)
    def liner(u,t,k):
        w = (.015+.034*u)*smooth(u*5)
        return eye(s,u,1,k,w*(t-.22),.008)
    ink.grid(30,3,liner,lambda u,t:rgb(0x27101e).lerp(rgb(0x78312f),t**5*.83),s<0)
    for j in range(5):
        def lash(u,t,k):
            v = [.43,.56,.68,.78,.89][j]+(u-.5)*.09*(1-t)**1.6
            x,y,z = eye(s,v,1,k,.008,.009)
            x += s*(.016+.015*j)*t**1.48
            y += (.074-.004*j)*t
            return x,y,z+depth(x,y)-depth(s*(.332-.185*cos(pi*v)),y)+.035*t
        ink.grid(2,5,lash,0x32101e,s<0)
    ink.grid(30,2,lambda u,t,k:eye(s,u,0,k,-.011*t*u*sin(pi*u)**.33,.005),0x823d42,s>0)
    ink.grid(26,1,lambda u,t,k:eye(s,u,1,k,(.054+.006*t)*sin(pi*u)**.62,.004),0xb96353,s<0)
    for j in range(3):
        def lower(u,t,k):
            v = .67+.074*j+.021*u*(1-t)
            x,y,z = eye(s,v,0,k,0,.009)
            return x+s*.012*t,y-.022*t,z
        ink.grid(1,2,lower,0x703139,s>0)
    def brow(u,t,k):
        x = .151+.362*u
        y = .245+.05*sin(pi*u)-.046*u+(t-.5)*.032*sin(pi*u)**.6
        y += (k=='sad')*(.073-.15*u)+(k=='happy')*.024
        return s*x,y,depth(x,y)+.009
    ink.grid(20,2,brow,0xc48055,s<0)

ink.finish(.74)
eye_obj = eyes.finish()


def iris():
    # 하나의 작은 그림에 평소, 돌아보는 중, 주시 중의 홍채를 나란히 둔다.
    y,x = np.mgrid[-1:1:256j,-1:1:256j]
    r = np.hypot(x,y)
    angle = np.arctan2(y,x)
    tiles = []
    for dark,mid,light in [(0x171b41,0x345899,0x8bc7ff),(0x652407,0xff7900,0xffda42),(0x62091d,0xf51620,0xff6861)]:
        def blend(hue,mask):
            color[:] += (np.array(rgb(hue))-color)*np.clip(mask,0,1)[:,:,None]
        color = np.ones((256,256,3))
        blend(dark,(.998-r)*110)
        blend(mid,(y+.53)*1.36*(r<.926))
        blend(light,np.exp(-((y-.58)/.4)**2)*(r<.854))
        blend(light,(.1+.1*np.cos(36*angle)+.08*np.sin(79*angle))*np.exp(-((r-.71)/.21)**2))
        blend(dark,(.415-np.hypot(x,(y+.136)*.85))*15)
        blend(0x080c26,.47*np.exp(-(x/.33)**2-((y+.25)/.42)**2))
        for a,b,w,h,c in [(-.5,-.19,.42,.145,.25),(.55,.19,.18,.33,.24),(-.3,.6,.24,.09,.5)]:
            blend(0xfffaff,c*np.exp(-((x-a)/w)**2-((y-b)/h)**2))
        for a,b,w in [(-.37,-.49,.198),(.28,-.26,.073),(.46,.39,.088),(-.37,.45,.052),(.12,.68,.04),(-.68,-.15,.047)]:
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

hair, rolls = Part('Hair'), Part('Fall')
bows, crown = Part('Bows'),Part('Crown')


def honey(u,t):
    stripe = .53+.18*cos(tau*3*u)+.18*sin(tau*5*u)+.09*sin(tau*7*u)
    color = rgb(0xd28d56).lerp(rgb(0xffe2b1),stripe)
    return color.lerp(rgb(0xfffbee),.92*g(t-.39+.031*cos(18*u),.047)*stripe)


def cap(u,t,k):
    a = (u-.5)*tau
    b = t*(1.018+.862*smooth((abs(a)-.35)/.96)+.78*smooth((abs(a)-1.22)/.99))
    r = sin(b)*(1+.009*cos(32*a+3*b))
    return .824*r*sin(a),.286+.895*cos(b),-.076+.84*r*cos(a)


hair.grid(72,18,cap,lambda u,t:honey(u*6,t),True)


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
    lock(mirror([(.066,.98,.421),(.268,.858,.538),(.447,.687,.54),(.561,.463,.495),
                 (.687,.218,.422),(.833,.184,.304),(.919,.28,.219)]),.218,.52,26,16)
    lock(mirror([(.115,.94,.482),(.267,.81,.622),(.375,.628,.642),(.393,.461,.611),
                 (.351,.355,.647),(.276,.331,.685),(.213,.391,.671)]),lambda t:.147*(1-t**1.3),.56)
    lock(mirror([(.18,.885,.491),(.48,.736,.567),(.637,.49,.522),(.757,.254,.419),
                 (.841,.203,.364),(.909,.28,.253)]),.076,.64,20,8)
    # 하트의 움푹한 부분에서 갈라져 이마 한가운데로 돌아오는 두 갈래.
    lock(mirror([(-.017,.699,.633),(.106,.814,.66),(.226,.786,.657),(.227,.62,.699),
                 (.173,.493,.718),(.062,.358,.753),(.025,.264,.76),(.078,.209,.761),
                 (.152,.248,.75),(.141,.298,.753),(.103,.289,.757)]),
         lambda t:.094*(1-t**1.27)*(.64+.47*smooth(t*6)),.63,45,14)
    lock(mirror([(.658,.391,.283),(.711,.151,.373),(.655,-.038,.435),(.573,-.175,.481),
                 (.568,-.281,.524),(.683,-.378,.499),(.668,-.481,.444),
                 (.592,-.579,.449),(.568,-.658,.469),(.66,-.714,.45),(.701,-.666,.42)]),.074,.86,42,10)
    lock(mirror([(.253,.834,.621),(.425,.658,.659),(.515,.437,.601),(.623,.272,.529),
                 (.818,.244,.431),(.904,.331,.348)]),.038,.66,18,6)
    lock(mirror([(.7,.221,.387),(.661,.019,.435),(.571,-.119,.476),(.555,-.249,.512),
                 (.644,-.317,.521),(.679,-.465,.493),(.573,-.568,.46)]),.025,.78,24,6)
    # 뒤통수에서 묶음으로 빗어 올린 결
    for j in range(5):
        b = .58+j*.412
        lock(mirror([(-.022,.28+.898*cos(b),-.077-.841*sin(b)),(.32,.316+.82*cos(b),-.052-.792*sin(b)),
                     (.594,.384+.603*cos(b),-.05-.583*sin(b)),(.856,.47+.277*cos(b),-.11-.324*sin(b)),(.989,.52,-.117)]),.169,.55,14,8)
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
    lock(mirror([(1.094,.635,-.34),(1.355,.501,-.469),(1.289,.046,-.428),
                 (1.135,-.3,-.443),(1.214,-.579,-.39),(1.38,-.84,-.29)]),.255,.9,20,10,rolls)
    for j in range(2):
        for l in range(21):
            t = l/20
            a = 3.72*t-1.23
            pearl(bows,(s*(1.377+.429*sin(a)),.464-.21*t-(.202+.157*j)*sin(pi*t),-.123+.446*cos(a)),.038)
# 머리카락의 흐름을 따라가는 가느다란 광택
for part in [hair,rolls]:
    part.uv = [(u*2.56,t) for u,t in part.uv]
hair.finish(.33)
rolls.finish(.32)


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


def bow(part,x,y,z,r,color,angle=0,back=1,tail=1):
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
            if back<0 and r>.6:
                return pos(a,b,.122+1.151*t-.146*t*t+.042*sin(9*t)+.04*cos(tau*u))
            return pos(a,b,-.041+.06*sin(5*t)+.029*cos(tau*u)+.148*t)
        part.grid(6,6,ribbon,lambda u,t:rgb(color)*(.93+.09*sin(tau*u)),s>0)
    oval(part,(x,y,z),(.181*r,.191*r,.21*r),color)


for s in (-1,1):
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


skirt.grid(128,12,lambda u,t,k:bell(u*tau,t),lambda u,t:rgb(0xff9ab2)*(.95+.05*cos(24*u*tau)),True)
lace(skirt,lambda u,t:bell(tau*u,1+.124*t),48,flip=True)
for j,c in enumerate([0xffa5bd,ivory,pink]):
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
bow(garland,0,.419,-.537,.731,pink,back=-1,tail=1.41)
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
