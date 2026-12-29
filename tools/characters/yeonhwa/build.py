"""연화. 기본 메시에서는 손만 가져오고 나머지는 곡면으로 만든다."""
import sys
from pathlib import Path
from math import sin, cos, pi, tau, sqrt
import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
root = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from shared import human
from shared.human import Part, rgb, mix, smooth, g, moods

out = root / 'public/3d/characters/figures/yeonhwa/yeonhwa.glb'
scene = bpy.context.scene


def spline(points, t):
    v = t*(len(points)-1)
    i = min(len(points)-2,int(v))
    v -= i
    a,b,c,d = [Vector(points[max(0,min(len(points)-1,j))]) for j in range(i-1,i+3)]
    return b+(c-b)*smooth(v)+.5*v*(1-v)*((1-v)*(c-a)-v*(d-b))


def oval(part, center, radii, color, n=10, m=6):
    def point(u,t,k):
        a, b = tau*u, pi*t
        return Vector(center)+Vector((radii[0]*sin(a)*sin(b), radii[1]*cos(b), radii[2]*cos(a)*sin(b)))
    part.grid(n, m, point, color, True)


def tube(part, path, r, color, n=16, m=5):
    axis = Vector((0,0,1))
    cross = p = None
    def point(u,t,k):
        nonlocal axis, cross, p
        if u == 0:
            p = Vector(path(t))
            tangent = (Vector(path(min(1,t+.001)))-Vector(path(max(0,t-.001)))).normalized()
            if abs(axis.dot(tangent)) > .999:
                axis = Vector((0,1,0))
            cross = tangent.cross(axis).normalized()
            axis = cross.cross(tangent)
        w = r(t) if callable(r) else r
        return p+w*(axis*cos(tau*u)+cross*sin(tau*u))
    part.grid(m, n, point, color)


def loft(part, rows, paint, n=32, center=(0,0)):
    def point(u,t,k):
        row = rows[round(t*(len(rows)-1))]
        h,w,d = row[:3]
        return center[0]+w*sin(tau*u),h,center[1]+d*cos(tau*u)+(row[3] if len(row)>3 else 0)
    part.grid(n,len(rows)-1,point,paint,rows[-1][0]<rows[0][0])


# 턱은 짧고 둥글게 모으고 코끝과 양 볼만 살짝 돋운다. 눈과 입도 이 곡면을 따른다.
face, eyes, ink = Part('Face', moods[1:]), Part('Eyes', moods), Part('Lids', moods)


def profile(y):
    f = max(0,1-abs((y-.045)/.584)**2.35)**.47
    width = .619*f*(1-.117*smooth((-y-.25)/.28))
    return width, .58*f, .122*smooth((-y-.05)/.475)


def depth(x,y,k='rest'):
    w,d,z = profile(y)
    cheek = g(abs(x)-.342,.177)*g(y+.237,.119)
    nose = g(x,.039)*g(y+.209,.032)
    return z+d*sqrt(max(0,1-(x/max(.001,w))**2))+.021*cheek+.011*nose+.007*(k=='happy')*cheek


def headpoint(u,t,k):
    a = (u-.5)*pi*1.24
    y = .045-.584*cos(pi*t)
    w,d,z = profile(y)
    x = w*sin(a)
    return x,y,depth(x,y,k) if cos(a)>0 else z+d*cos(a)


def skin(u,t):
    x,y,z = headpoint(u,t,'rest')
    a = abs(x)
    c = rgb(0xffdbd4)
    for hue,f in [(0xe79a93,.58*smooth((a-.37)/.21)+.22*smooth((y+.025)/.11)+.12*smooth((-y-.346)/.17)),
                  (0xff717d,.83*g(a-.355,.155)*g(y+.257,.092)),
                  (0xf78577,.28*g(x,.046)*g(y+.226,.036)),
                  (0xe48479,.38*g(a-.26,.17)*g(y+.045,.085)),
                  (0xff958e,.29*g(x,.14)*g(y+.31,.037))]:
        c = c.lerp(rgb(hue),f)
    if z < .15:
        c = c.lerp(rgb(0xf7aea9),smooth((.15-z)/.24))
    return c


face.grid(74,42,headpoint,skin)


def nape(u,t,k):
    a = (.62+.76*u)*pi
    y = .045-.584*cos(pi*t)
    w,d,z = profile(y)
    return w*sin(a),y,z+d*cos(a)


face.grid(20,42,nape,lambda u,t:skin(0,t))
for s in (-1,1):
    oval(face,(s*.574,-.16,.125),(.098,.133,.069),0xffb4a8,14,8)
    oval(face,(s*.609,-.159,.172),(.051,.077,.037),0xf18e83)

# 왼쪽 눈 아래의 점
def mole(u,t,k):
    x,y = .377+.0095*t*sin(tau*u),-.244+.009*t*cos(tau*u)
    return x,y,depth(x,y,k)+.005


face.grid(14,1,mole,0x371620,True)
for s in (-1,1):
    for j in range(7):
        def blush(u,t,k):
            x = s*(.265+j*.026+(t-.5)*.013+(u-.5)*.005*sin(pi*t))
            y = -.278+(t-.5)*(.038+.022*sin(pi*j/6))+.01*(j-3)/4
            return x,y,depth(x,y,k)+.003
        face.grid(1,4,blush,0xf5807e,s<0)
    oval(face,(s*.332,-.244,depth(.332,-.244)+.004),(.008,.004,.004),0xffebde,6,4)


def mouth(u,t,k):
    v = 2*u-1
    q = 1-v*v
    x = v*{'rest':.089,'happy':.099,'sad':.054}[k]
    y = {'rest':-.312+.023*v*v,'happy':-.292+.021*v*v,'sad':-.319-.016*v*v}[k]
    gap = .058*q**.8 if k=='happy' else 0
    if section=='lip':
        y -= gap+.021*t*q**.87
    elif section=='inside':
        y -= gap*t
    else:
        y += .009*(t-.49)*(.8+.6*v**6)*smooth(q*10)
    return x,y,depth(x,y,k)+(.006 if section=='line' else .004)


for section in ('lip','inside','line'):
    face.grid(30,4,mouth,{'line':0x8b2232,
              'lip':lambda u,t:rgb(0xee626b).lerp(rgb(0xffb3ab),t),
              'inside':lambda u,t:rgb(0x7d1732).lerp(rgb(0xff8690),smooth((t-.21)/.51))}[section],section!='line')
oval(face,(.003,-.218,depth(.003,-.218)+.003),(.005,.008,.003),0xcd5146)
oval(face,(-.006,-.199,depth(-.006,-.199)+.003),(.01,.006,.004),0xfff5e7)
# 아래턱만 살짝 올리고 입 주위는 둥글게 남긴다.
for points in [face.points,*face.shapes.values()]:
    points[:] = [(x,y,z+.034*smooth((-z-.342)/.197)) for x,y,z in points]
face.finish(.89)


for s in (-1,1):
    def eye(u,t,k,dy=0,dz=0):
        x = .105+.337*u
        q = sin(pi*u)**.45
        line = -.14+.022*u+.034*u**8
        lo, hi = line-.099*q-.046*u**6*q, line+.15*q
        if k=='blink':
            lo = hi = -.135-.04*q
        if k=='happy':
            lo = hi = -.137+.081*sin(pi*u)**.78+.009*u
        if k=='sad':
            lo -= .013*u
            hi -= .07*u*q
            hi += .012*(1-u)*q
        y = mix(lo,hi,t)+dy
        z = depth(x,y,k)+.006+.021*q*sin(t*pi)*(k not in ('blink','happy'))
        return s*x,y,z+dz

    def white(u,t,k):
        x,y,z = eye(u,t,k)
        if k=='rest':
            eyes.uv.append((.5+(x-s*.253)/.262,.5+(y+.116)/.265))
        return x,y,z

    eyes.grid(36,12,white,lambda u,t:rgb(0xffffff).lerp(rgb(0xaf7372),.56*t**6+.25*(2*u-1)**6),s<0)

    def line(u,t,k):
        v = min(.961,u*1.09)
        tail = u*1.09-v
        h = .012+.023*v**1.85
        dy = h*(t-.24)*smooth(u*9)*smooth((1-u)*8)
        x,y,z = eye(v,1,k,dy,.006)
        return x+s*.421*tail,y+tail*(.041+1.28*tail),z-tail*.324

    ink.grid(48,3,line,lambda u,t:rgb(0x2d151a).lerp(rgb(0x683528),.45*t*t),s<0)
    for j in range(4):
        def lash(u,t,k):
            x,y,z = eye(.49+.132*j+u*.082*(1-t)**1.74,1,k,.005,.008)
            return x+s*(.016+.012*j)*t**1.61,y+.055*t-.004*j*t,z+.008*t
        ink.grid(2,5,lash,0x391b1a,s<0)
    ink.grid(36,2,lambda u,t,k:eye(u,0,k,-.008*t*sin(pi*u)**.31*u,.005),
             lambda u,t:rgb(0x803136).lerp(rgb(0xff8b89),t*.74),s>0)
    ink.grid(32,1,lambda u,t,k:eye(u,1,k,(.041+.004*t)*sin(pi*u),.002),0xd67f75,s<0)

    for j in range(3):
        def lower(u,t,k):
            x,y,z = eye(.72+.07*j+.024*u*(1-t),0,k,0,.006)
            return x+s*.011*t,y-.015*t,z
        ink.grid(1,3,lower,0x823937,s>0)

    def brow(u,t,k):
        x = .135+.238*u
        y = .083+.034*sin(pi*u)-.009*u+(t-.5)*.017*sin(pi*u)**.65
        y += .017*(k=='happy')+(k=='sad')*(.05-.135*u)
        return s*x,y,depth(x,y)+.005

    ink.grid(24,2,brow,0x4b202d,s<0)

ink.finish(.85)
eyes.finish()


hair = Part('Hair')
ink_black, plum, gloss = 0x160d19, 0x402631, 0xb37885


def silk(u,t,seed=0):
    f = .41+.145*sin(22*u+seed)+.081*cos(47*u-2*seed)+.078*sin(75*u)
    shine = g(t-.4-.024*sin(6*u+seed),.057)
    return rgb(ink_black).lerp(rgb(plum),f).lerp(rgb(gloss),(.18+.6*f)*shine)


# 모발을 뒤통수 한가운데에서 양쪽 위로 빗어 올린다.
def scalp(u,t):
    a = (u-.5)*tau
    b = t*(1.009+.911*smooth((abs(a)-.39)/.95)+.466*smooth((abs(a)-1.43)/.74)+.11*g(abs(a)-1.96,.33))
    x = sin(b)*sin(a)
    flow = b+.574*abs(x)**1.32
    return a,b,x,flow


def cap(u,t,k):
    a,b,x,flow = scalp(u,t)
    r = 1+(.012*cos(17*flow)+.004*sin(36*flow)-.019*g(x,.046))*sin(b)**2
    tuck = smooth((b-2.046)/.48)
    return .682*x*r*(1-.21*tuck),.067+.683*cos(b)*r+.036*tuck,-.036+.663*r*sin(b)*cos(a)+.14*tuck


hair.grid(88,36,cap,lambda u,t:silk(u*6,t)*(.86+.18*cos(17*scalp(u,t)[3])),True)
for i in range(len(hair.uv)):
    j,l = divmod(i,89)
    a,b,x,flow = scalp(l/88,j/36)
    hair.uv[i] = (flow*2.17,abs(x))


# 머리카락의 아래 끝을 목 뒤로 접어 뒷면에서도 속이 보이지 않게 한다.
def under(u,t,k):
    x,y,z = cap(u,1,k)
    return x*(1-.68*t),y+.067*t,z*(1-.74*t)


hair.grid(88,3,under,ink_black,True)


def lock(path,w,d,seed=0,n=14,m=28):
    def point(u,t,k):
        a = tau*u
        tangent = (spline(path,min(1,t+.001))-spline(path,max(0,t-.001))).normalized()
        side = Vector((0,0,1)).cross(tangent).normalized()
        normal = tangent.cross(side)
        r = sin(pi*(.038+.962*t))**.57*(1-.94*smooth((t-.71)/.29))
        return spline(path,t)+r*(w*sin(a)*side+d*cos(a)*normal)
    hair.grid(n,m,point,lambda u,t:silk(u,t,seed))


# 7:3 가르마의 넓은 겉단과 이마를 스치는 얇은 끝단
lock([(-.269,.564,.294),(-.126,.573,.417),(.113,.506,.502),(.333,.383,.461),
      (.512,.293,.345),(.632,.29,.103),(.617,.36,-.061)],.196,.118,0,24,32)
lock([(-.274,.564,.348),(-.189,.459,.548),(.004,.321,.61),(.205,.258,.564),
      (.434,.237,.421),(.576,.258,.305),(.648,.333,.11)],.098,.061,1,20,32)
lock([(-.238,.531,.391),(-.21,.407,.564),(-.096,.259,.625),(.089,.174,.615),(.28,.155,.523)],.047,.031,3)
lock([(-.238,.502,.439),(-.175,.346,.612),(-.022,.205,.64),(.131,.14,.603)],.016,.013,3,7)
lock([(-.249,.576,.377),(-.078,.503,.593),(.152,.371,.615),(.371,.271,.501),
      (.525,.267,.378),(.619,.295,.261)],.038,.027,5,8)
lock([(-.215,.588,.291),(-.355,.486,.395),(-.497,.314,.408),(-.601,.128,.291),
      (-.626,-.031,.199),(-.583,-.141,.176)],.143,.094,2,18)
lock([(-.232,.553,.414),(-.293,.394,.516),(-.393,.228,.512),(-.517,.071,.433),(-.579,-.118,.309)],.085,.047,4)
lock([(-.228,.517,.444),(-.281,.343,.565),(-.368,.208,.533),(-.477,.096,.46)],.028,.019,4,8)
lock([(-.236,.53,.442),(-.263,.384,.551),(-.312,.265,.558),(-.396,.133,.507)],.013,.011,6,7)
# 큰 다발을 따라 결이 갈라지는 앞머리
lock([(-.218,.494,.488),(-.167,.379,.603),(-.054,.252,.661),(.092,.162,.637),(.154,.124,.586)],.012,.01,5,7,26)
lock([(-.264,.545,.392),(-.309,.392,.553),(-.41,.236,.547),(-.547,.084,.421),(-.597,-.086,.336)],.018,.015,2,8)
lock([(-.246,.56,.435),(-.157,.541,.551),(.068,.438,.634),(.334,.291,.55),(.531,.273,.396),(.63,.367,.22)],.025,.018,1,8)
lock([(-.212,.524,.487),(-.074,.376,.656),(.147,.252,.643),(.346,.188,.537),(.463,.212,.459)],.012,.012,7,7)
for s in (-1,1):
    # 옆머리는 귀 앞에서 한 번 안으로 모았다가 어깨 위에서 뾰족하게 푼다.
    for i,(w,d,dx) in enumerate([(.063,.047,0),(.022,.018,.065),(.012,.011,-.052)]):
        path = [(.45,.324,.398),(.543,.131,.373),(.568,-.055,.325),
                (.506,-.214,.385),(.477,-.337,.377),(.527,-.49,.326),
                (.514,-.61,.319),(.437,-.706,.367),(.466,-.755,.389)]
        lock([(s*(x+dx*sin(j*.54+.36)*(.97-.72*smooth((j-5)/3))),y+.04*i*(j/8)**2,z+.017*i) for j,(x,y,z) in enumerate(path)],w,d,i,12 if not i else 7,34)

    def bun(u,t,k):
        a = tau*u+2.45*t
        r = .317*sin(pi*t)*(1+.039*cos(9*tau*u)+.009*sin(17*tau*u))
        x,y = r*sin(a),.33*cos(pi*t)
        return s*(.547+.78*x+.626*y),.554+.78*y-.626*x,-.109+r*cos(a)
    hair.grid(60,26,bun,lambda u,t:silk(u*3,t,1)*(.94+.19*cos(9*tau*u)),s>0)

hair.uv = [(u*1.87,t) for u,t in hair.uv]
hair.finish(.46)

gold, pearl, jade = 0xffb855, 0xffdd90, 0x21af9c
red, wine, black = 0xba1030, 0x690f28, 0x3a2031
pins, flowers, drops, fringe = [Part(name) for name in ('Pins','Flowers','Drops','Fringe')]

for s in (-1,1):
    # 꽃받침 아래에서 머리 안쪽으로 박히는 비녀 뿌리
    tube(pins,lambda t:(s*(.462+.184*t),.331+.115*t,.065+.443*t),.013,0x441c27,5)
    tube(pins,lambda t:(s*(.638+.15*t),.45-.148*t,.47-.093*t),.012,0x9b1928,6)
    for j in (0,1):
        def stick(t):
            return s*(.537+(.335+.073*j)*t),.449+(.367-.201*j)*t,.429-.063*t
        tube(pins,stick,.014,gold,4,8)
        oval(pins,stick(1),(.052,)*3,jade if j else gold,16,10)
        oval(pins,stick(.85),(.021,)*3,pearl)
    for cx,cy,cz,r in [(.646,.446,.515,.164),(.793,.299,.394,.126)]:
        for i in range(5):
            def petal(u,t,k):
                a = i*tau/5+.31*s
                h = r*(.07+.94*t-.038*g(u-.5,.13)*t**6)
                w = (2*u-1)*r*.412*sin(pi*t)**.53
                return s*(cx+h*sin(a)+w*cos(a)),cy+h*cos(a)-w*sin(a),cz+r*(.22*t*t+.101*cos(tau*u)+.065*sin(pi*t))
            def dye(u,t):
                c = rgb(0x99122b).lerp(rgb(0xff2140),.24+.7*t)
                return c.lerp(rgb(0xff9892),.72*(max(abs(u*2-1),t)**9))
            flowers.grid(9,9,petal,dye,s<0)
        for j in range(9):
            a = tau*j/9
            def pollen(t):
                return s*(cx+.375*r*t*sin(a)),cy+.375*r*t*cos(a),cz+r*(.12+.158*t)
            tube(pins,pollen,r*.032,gold,3,4)
            oval(pins,pollen(1),(r*.064,)*3,pearl,6,4)
        oval(pins,(s*cx,cy,cz+.164*r),(.165*r,)*3,gold,12,7)

    for j in range(2):
        x,y = s*(.795+.049*j),-.025-.124*j
        tube(drops,lambda t:(mix(s*.787,x,t),mix(.292,y,t),.4-.098*smooth(t*3)),.008,gold,6)
        for dy,c,r in [(.09,gold,.015),(.044,gold,.019),(0,jade,.029),(-.048,gold,.024)]:
            oval(drops,(x,y+dy,.302),(r,r*1.16,r),c)
        for i in range(9):
            a = tau*i/9
            def tassel(t):
                radius = .012+.032*t**.67
                return x+radius*sin(a),y-.06-(.326+.016*sin(i*7))*t,.302+radius*cos(a)
            tube(fringe,tassel,lambda t:.01+.004*sin(pi*t),[red,0xf71939,0xd5102f][i%3],7,5)
    x = s*.594
    tube(drops,lambda t:(x,-.24-.16*t,.166),.008,gold,4)
    oval(drops,(x,-.289,.166),(.031,)*3,gold)
    oval(drops,(x,-.337,.166),(.017,)*3,pearl)
    def teardrop(u,t,k):
        r = .041*(.62+.76*t)*sin(pi*t)**.68
        return x+r*sin(tau*u),-.336-.166*t,.166+r*cos(tau*u)
    drops.grid(14,12,teardrop,lambda u,t:rgb(0x11675d).lerp(rgb(0x4be4c3),t**1.6),True)

pins.finish(.24,.52)
flowers.finish(.57)
drops.finish(.22,.39)
fringe.finish(.55)

# 치맛단부터 어깨까지 한 벌로 잇고 금선을 따라 섶을 내린다.
dress, trim, legs = Part('Dress'), Part('Trim'), Part('Legs')
rows = [(-2.21,1.116,.811),(-1.96,1.069,.79),(-1.25,.913,.665),(-.62,.765,.566),
        (-.12,.62,.46),(.267,.466,.348),(.4,.433,.327),(.59,.468,.357),
        (.79,.512,.385),(1.03,.523,.337),(1.191,.543,.279),(1.259,.458,.248),(1.31,.222,.198)]


def cloth(a,y,pad=0):
    i = next((j for j in range(len(rows)-1) if y<=rows[j+1][0]),len(rows)-2)
    h,w,d = rows[i]
    h1,w1,d1 = rows[i+1]
    t = (y-h)/(h1-h)
    r = pad+(.039*cos(10*a+.17*y)+.016*cos(16*a-.29*y))*smooth((.4-y)/1.7)
    return (mix(w,w1,t)+r)*sin(a),y,(mix(d,d1,t)+r)*cos(a)


def line(a):
    return .786+.125*sin(a)**2-.021*cos(5*a)*cos(a)


def panel(u,t,k):
    a = u*tau
    return cloth(a,mix(line(a),1.31 if top else -2.21,t))


def damask(u,t):
    a = u*tau
    return rgb(black if top else red)*(.87+.069*cos(10*a+.4*t)+.043*cos(16*a+.8*t)+.067*sin(pi*t))


for top in (True,False):
    dress.grid(96,10 if top else 27,panel,damask,not top)
tube(trim,lambda t:cloth(t*tau,line(t*tau),.006),.017,gold,90,6)
tube(trim,lambda t:cloth(t*tau,-2.21,.001),.031,gold,96,7)
loft(dress,[(-2.2,1.053,.747),(-2.198,.001,.001)],wine,60)
loft(dress,[(1.18,.154,.156),(1.57,.161,.16),(1.79,.226,.209)],0xffc3ad)


def stand(a,t):
    return (.25-.023*t)*sin(a),1.285+.216*t-.147*t*g(a,.28),(.249-.02*t)*cos(a)


dress.grid(60,6,lambda u,t,k:stand(tau*(u-.5),t),red)
for q in (0,1):
    tube(trim,lambda t:stand(tau*(t-.5),q),.017,gold,60,7)


def edge(y):
    return -.755*smooth((1.323-y)/.825)-.156*smooth((.21-y)/2.47)


tube(trim,lambda t:cloth(edge(1.28-3.49*t),1.28-3.49*t,.011),.017,gold,64,7)
for y in (1.069,.795):
    for s in (-1,1):
        for j in (-1,1):
            tube(trim,lambda t:cloth(edge(y)+s*(.018+.268*sin(pi*t)),y+j*(.05*sin(pi*t)+.021*sin(tau*t)),.048),.012,gold,16,6)
    oval(trim,cloth(edge(y),y,.05),(.041,.036,.042),pearl)
for s in (-1,1):
    tube(trim,lambda t:(s*(.04+.111*sin(pi*t)),1.31+.036*sin(tau*t),.269-.038*sin(pi*t)),.014,gold)
oval(trim,(0,1.315,.288),(.087,.111,.051),gold,20,10)
oval(trim,(0,1.315,.32),(.064,.086,.046),jade,18,10)

# 금빛 가지와 매화를 치맛자락의 굴곡에 맞춘다.
for path in [[(-.026,-1.965),(.273,-1.84),(.536,-1.696),(.625,-1.431),(.715,-1.081),(.754,-1.004)],
             [(.334,-1.811),(.601,-1.79),(.844,-1.846)],[(.61,-1.55),(.526,-1.336),(.474,-1.26)],
             [(.267,-1.853),(.167,-1.783),(.064,-1.742)],[(.332,-1.81),(.276,-1.974),(.183,-2.028)]]:
    tube(trim,lambda t:cloth(*spline(path,t),.014),lambda t:.015-.009*t,0xe99444,16,5)
for a,y,r in [(-.026,-1.965,.037),(.354,-1.79,.159),(.62,-1.468,.134),(.507,-1.316,.086),
              (.754,-1.004,.066),(.156,-1.781,.065),(.84,-1.841,.054),(.213,-1.998,.048),(.711,-1.142,.042)]:
    for j in range(5):
        def petal(u,t,k):
            b = tau*j/5+.27
            w = .392*r*(2*u-1)*sin(pi*t)**.54
            return cloth(a+(r*t*sin(b)+w*cos(b))/(1.08+.226*(y+2)),y+r*t*cos(b)-w*sin(b),.026+.03*sin(pi*t)*sin(pi*u))
        trim.grid(5,6,petal,lambda u,t:rgb(0xe9913e).lerp(rgb(0xffedaa),.84*t+.11*sin(pi*u)))
    oval(trim,cloth(a,y,.056),(r*.236,)*3,pearl,8,5)

for a,y,angle in [(.094,-1.9,.9),(.236,-1.9,-.7),(.694,-1.805,.92),(.65,-1.257,-.91),(.73,-1.124,.71)]:
    def leaf(u,t,k):
        w = (u-.5)*.045*sin(pi*t)**.76
        return cloth(a+.098*t*sin(angle)+w*cos(angle),y+.088*t*cos(angle)-w*sin(angle),.02+.014*sin(pi*u))
    trim.grid(4,6,leaf,lambda u,t:rgb(0xe29640).lerp(rgb(0xffedab),.79*sin(pi*u)))


dress.finish(.72)
trim.finish(.32,.45)
for s in (-1,1):
    c = .225*s
    loft(legs,[(-3.044,.136,.116),(-2.92,.128,.14),(-2.724,.139,.151),
               (-2.34,.18,.189),(-2.095,.202,.209),(-1.73,.186,.176),(-.65,.221,.223)],0x492731,24,(c,0))
    loft(legs,[(-3.223,.001,.001,.094),(-3.222,.21,.314,.094),(-3.199,.213,.329,.092),
               (-3.161,.211,.321,.093),(-3.152,.204,.319,.095)],0x431523,32,(c,0))
    loft(legs,[(-3.168,.21,.322,.095),(-3.121,.219,.335,.095),(-3.06,.214,.31,.088),
               (-2.99,.194,.261,.055),(-2.95,.178,.212,.035),(-2.92,.132,.16,.041)],red,32,(c,0))
    # 구두 뒤의 금색 테와 굽
    tube(legs,lambda t:(c+.163*sin(pi*(t+.5)),-2.947+.024*sin(pi*t),.019+.201*cos(pi*(t+.5))),.011,gold,16)
    loft(legs,[(-3.22,.143,.133,-.114),(-3.251,.139,.125,-.114),(-3.252,.001,.001,-.114)],0x401225,18,(c,0))
    tube(legs,lambda t:(c,-3.148+.185*t,-.232+.056*t*t),.007,0x780c27,9,4)
    oval(legs,(c,-2.982,.131),(.167,.129,.209),red,22,10)
    for j in (-1,1):
        tube(legs,lambda t:(c+j*(.02+.154*sin(pi*t)),-3.003+.039*sin(tau*t),.357-.079*sin(pi*t)),.016,gold)
    oval(legs,(c,-3.003,.362),(.045,.042,.037),gold)
legs.finish(.49)

# 양팔은 한쪽만 저장하고 게임에서 좌우로 복제한다.
arm = Part('Sleeve')
human.upper,human.fore = .79,.863
human.wrist = human.upper+human.fore
base_hand = human.hand


def small_hand(*args):
    x,y,z = base_hand(*args)
    return .716*x,(y+human.wrist)*.71-human.wrist,.755*z


human.hand = small_hand
rings = [(-.168,.001,red),(-.157,.101,red),(-.097,.172,red),(.03,.216,red),(.104,.234,red),(.167,.244,red),
         (.24,.257,red),(.309,.268,red),(.375,.263,red),(.413,.247,red),(.457,.22,red),(.482,.197,red),(.503,.178,wine),(.517,.166,gold),(.559,.168,gold),
         (.569,.146,black),(.694,.139,black),(.784,.135,black),(.875,.136,black),
         (1.023,.143,black),(1.223,.136,black),(1.463,.122,black),(1.552,.123,black),
         (1.562,.133,gold),(1.609,.133,gold),(1.62,.134,black),(1.649,.123,black),(1.65,.068,black)]


def sleeve(u,t,k):
    h,r,c = rings[round(t*(len(rings)-1))]
    a = tau*u
    r += .024*sin(7*a+2*h)*g(h-.261,.224)
    return r*sin(a),-h,r*cos(a)


def satin(u,t):
    h,r,c = rings[round(t*(len(rings)-1))]
    return rgb(c)*(.91+.107*sin(7*tau*u+2*h)*g(h-.261,.24))


arm.grid(36,len(rings)-1,sleeve,satin,True)
for s in (-1,1):
    def cord(t):
        a = 2.78+s*tau*1.75*t
        r = .149-.022*t**2
        return r*sin(a),-.788-.718*t,r*cos(a)
    tube(arm,cord,.015,0xf32138,52,6)
for h in (.79,1.194):
    for s in (-1,1):
        tube(arm,lambda t:(.045+s*.056*sin(pi*t),-h+.036*sin(tau*t),-.147+s*.018*sin(pi*t)),.012,0xe92139,12,5)
    oval(arm,(.04,-h,-.155),(.034,)*3,0xff3540)
human.rig_arm(arm,lambda x,y,z:rgb(0xffd9c8).lerp(rgb(0xf48b85),.49*smooth((human.hand_space(x,y,z)[0]-104)/86)),
              shoulder_start=-.17,shoulder_span=.431,elbow_span=.208)

for obj in scene.objects:
    if obj.type=='MESH' and obj.data.shape_keys:
        for key in obj.data.shape_keys.key_blocks:
            key.value=0

human.export(out)
