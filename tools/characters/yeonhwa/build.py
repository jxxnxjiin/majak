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


# 아래턱, 광대, 이마의 폭과 앞뒤 윤곽을 따로 잡는다.
face, eyes, ink = Part('Face', moods[1:]), Part('Eyes', moods), Part('Lids', moods)
contour = [
    (-.665,.001,.32,.32),(-.648,.071,.375,.184),(-.612,.153,.408,.084),
    (-.538,.257,.448,-.079),(-.42,.374,.48,-.292),(-.296,.457,.51,-.417),
    (-.172,.505,.524,-.49),(-.04,.526,.529,-.542),(.104,.536,.551,-.565),
    (.255,.525,.529,-.544),(.4,.481,.461,-.481),(.53,.372,.355,-.401),
    (.626,.235,.207,-.265),(.672,.001,-.031,-.031)]


def profile(y):
    i = next((j for j in range(len(contour)-1) if y<=contour[j+1][0]),len(contour)-2)
    a,b,c,d = [contour[max(0,min(len(contour)-1,j))] for j in range(i-1,i+3)]
    h = c[0]-b[0]
    t = (y-b[0])/h
    def curve(n):
        left = (c[n]-a[n])/(c[0]-a[0])
        right = (d[n]-b[n])/(d[0]-b[0])
        return mix(b[n],c[n],smooth(t))+h*t*(1-t)*((1-t)*left-t*right)
    front,back = curve(2),curve(3)
    return curve(1),(front-back)/2,(front+back)/2


def depth(x,y,k='rest'):
    w,d,z = profile(y)
    a = abs(x)
    q = max(0,1-(a/w)**2)
    plane = q**.42
    cheek = g(a-.294,.136)*g(y+.212,.128)
    bridge = .047*g(x,.062)*g(y+.155,.149)
    tip = .051*g(x,.054)*g(y+.237,.047)
    lip = .024*g(x,.137)*g(y+.39,.065)
    socket = .015*g(a-.219,.146)*g(y+.033,.107)
    return z+d*plane+(bridge+tip+lip-socket+(.011+.009*(k=='happy'))*cheek)*q


def headpoint(u,t,k):
    a = (u-.5)*pi
    y = .0035-.6685*cos(pi*t)
    w,d,z = profile(y)
    x = w*sin(a)
    return x,y,depth(x,y,k)


def skin(u,t):
    x,y,z = headpoint(u,t,'rest')
    a = abs(x)
    c = rgb(0xffdfd6)
    for hue,f in [(0xcf7871,.5*smooth((a-.33)/.2)+.24*smooth((y-.02)/.18)+.18*smooth((-y-.45)/.19)),
                  (0xf36f73,.42*g(a-.312,.149)*g(y+.222,.092)),
                  (0xe17c77,.42*g(x,.063)*g(y+.258,.054)),
                  (0xb55860,.48*g(a-.261,.151)*g(y-.028,.078)),
                  (0xfd948d,.39*g(x,.155)*g(y+.396,.052))]:
        c = c.lerp(rgb(hue),f)
    return c.lerp(rgb(0xe29a89),smooth((.17-z)/.22))


face.grid(78,54,headpoint,skin)


def nape(u,t,k):
    a = (.5+u)*pi
    y = .0035-.6685*cos(pi*t)
    w,d,z = profile(y)
    return w*sin(a),y,z+d*cos(a)


face.grid(16,54,nape,lambda u,t:skin(0,t))
for s in (-1,1):
    oval(face,(s*.509,-.149,.079),(.077,.133,.063),0xffb6a4,14,8)
    oval(face,(s*.544,-.143,.125),(.039,.077,.031),0xd57c75)


def mole(u,t,k):
    x,y = .337+.0095*t*sin(tau*u),-.195+.009*t*cos(tau*u)
    return x,y,depth(x,y,k)+.004


face.grid(14,1,mole,0x3b1520,True)


def mouth(u,t,k):
    v = 2*u-1
    q = 1-v*v
    x = v*{'rest':.123,'happy':.133,'sad':.083}[k]
    y = {'rest':-.396+.022*v*v+.006*v,'happy':-.374+.029*v*v,'sad':-.404-.022*v*v}[k]
    y += .0025*g(v,.22)
    gap = .043*q**.76 if k=='happy' else 0
    if section=='upper':
        y += t*q**.88*(.012+.006*g(abs(v)-.27,.18))
    elif section=='lip':
        y -= gap+.025*t*q**.87
    elif section=='inside':
        y -= gap*t
    else:
        y += .008*(t-.49)*(.83+.71*v**6)*smooth(q*12)
    return x,y,depth(x,y,k)+(.009 if section=='line' else .005)


for section in ('upper','lip','inside','line'):
    face.grid(28,4,mouth,{'line':0x701529,
              'upper':lambda u,t:rgb(0xca4555).lerp(rgb(0xf49b90),t),
              'lip':lambda u,t:rgb(0xea4964).lerp(rgb(0xffb1a7),t),
              'inside':lambda u,t:rgb(0x771d31).lerp(rgb(0xff8a8e),smooth((t-.2)/.58))}[section],section in ('lip','inside'))
for s in (-1,1):
    def nostril(u,t,k):
        x = s*(.016+.027*u)
        y = -.274+.004*sin(pi*u)+.004*t*sin(pi*u)
        return x,y,depth(x,y,k)+.004
    face.grid(8,1,nostril,0xb96460,s<0)
oval(face,(-.008,-.229,depth(-.008,-.229)+.002),(.01,.004,.002),0xffeddb,8,4)
face.finish(.86)


for s in (-1,1):
    def eye(u,t,k,dy=0,dz=0):
        x = .092+.298*u
        q = sin(pi*u)**.73
        line = -.086+.038*u+.019*u**6
        lo, hi = line-(.079+.023*u)*q, line+(.081-.014*u)*q
        if k=='blink':
            lo = hi = line-.044*q
        if k=='happy':
            lo = hi = -.087+.054*sin(pi*u)**.83+.041*u
        if k=='sad':
            lo -= .029*u
            hi += (.023-.075*u)*q-.029*u
        y = mix(lo,hi,t)+dy
        z = depth(x,y,k)+.006+.018*q*sin(t*pi)*(k not in ('blink','happy'))
        return s*x,y,z+dz

    def white(u,t,k):
        x,y,z = eye(u,t,k)
        if k=='rest':
            eyes.uv.append((.5+(x-s*.222)/.19,.5+(y+.052)/.212))
        return x,y,z

    eyes.grid(40,10,white,lambda u,t:rgb(0xfff7f2).lerp(rgb(0x915564),.55*t**4+.32*(2*u-1)**6),s<0)

    def line(u,t,k):
        v = min(.95,u*1.104)
        tail = u*1.104-v
        h = .015+.024*v**1.65
        dy = h*(t-.24)*smooth(u*9)*smooth((1-u)*7)
        x,y,z = eye(v,1,k,dy,.006)
        return x+s*.385*tail,y+tail*(.051+1.09*tail),z-tail*.281

    ink.grid(48,3,line,lambda u,t:rgb(0x1c0b15).lerp(rgb(0x592131),.36*t*t),s<0)
    for j in range(4):
        def lash(u,t,k):
            x,y,z = eye(.616+.092*j+u*.074*(1-t)**1.7,1,k,.005,.008)
            return x+s*(.019+.008*j)*t**1.32,y+.031*t+.002*j*t,z-.004*t
        ink.grid(2,5,lash,0x260f19,s<0)
    ink.grid(38,2,lambda u,t,k:eye(u,0,k,-.009*t*sin(pi*u)**.4*u,.005),
             lambda u,t:rgb(0x5a1d2c).lerp(rgb(0xf08a81),t*.64),s>0)
    ink.grid(32,1,lambda u,t,k:eye(u,1,k,(.03+.004*t)*sin(pi*u)**.7,.003),0xb86164,s<0)
    for j in range(3):
        def lower(u,t,k):
            x,y,z = eye(.73+.077*j+.028*u*(1-t),0,k,0,.006)
            return x+s*.013*t,y-.012*t,z
        ink.grid(1,3,lower,0x672431,s>0)

    def brow(u,t,k):
        x = .104+.286*u
        y = .1+.037*sin(pi*u*.94)-.022*u+(t-.5)*.022*sin(pi*u)**.58*(1.38-.84*u)
        y += .008*s+.012*(k=='happy')+(k=='sad')*(.043-.116*u)
        return s*x,y,depth(x,y)+.005

    ink.grid(28,3,brow,0x421c27,s<0)

ink.finish(.85)
eyes.finish()


hair = Part('Hair')
ink_black, plum, gloss = 0x140b18, 0x38212d, 0x986371


def silk(u,t,seed=0):
    f = .41+.145*sin(22*u+seed)+.081*cos(47*u-2*seed)+.078*sin(75*u)
    shine = g(t-.38-.036*sin(6*u+seed),.072)
    return rgb(ink_black).lerp(rgb(plum),f).lerp(rgb(gloss),(.19+.55*f)*shine)


# 모발을 뒤통수 한가운데에서 양쪽 위로 빗어 올린다.
def scalp(u,t):
    a = (u-.5)*tau
    b = t*(1.009+.99*smooth((abs(a)-.39)/.95)+.57*smooth((abs(a)-1.4)/.73)+.088*g(abs(a)-1.95,.38))
    x = sin(b)*sin(a)
    flow = b+.574*abs(x)**1.32
    return a,b,x,flow


def cap(u,t,k):
    a,b,x,flow = scalp(u,t)
    r = 1+(.017*cos(16*flow)+.006*sin(33*flow)-.024*g(x,.054))*sin(b)**2
    tuck = smooth((b-2.046)/.48)
    return .675*x*r*(1-.054*tuck),.067+.683*cos(b)*r-.018*tuck,-.036+.663*r*sin(b)*cos(a)+.042*tuck


hair.grid(88,36,cap,lambda u,t:silk(u*6,t)*(.88+.23*cos(16*scalp(u,t)[3])),True)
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
lock([(-.274,.564,.348),(-.189,.459,.548),(.004,.342,.61),(.205,.284,.564),
      (.434,.237,.421),(.576,.258,.305),(.648,.333,.11)],.098,.061,1,20,32)
lock([(-.238,.531,.391),(-.21,.407,.564),(-.096,.259,.625),(.089,.192,.615),(.28,.167,.523)],.047,.031,3)
lock([(-.238,.502,.439),(-.175,.346,.612),(-.022,.205,.64),(.131,.165,.603)],.016,.013,3,7)
lock([(-.249,.576,.377),(-.078,.503,.593),(.152,.371,.615),(.371,.271,.501),
      (.525,.267,.378),(.619,.295,.261)],.038,.027,5,8)
lock([(-.215,.588,.291),(-.355,.486,.395),(-.497,.314,.408),(-.601,.128,.291),
      (-.626,-.031,.199),(-.583,-.141,.176)],.143,.094,2,18)
lock([(-.232,.553,.414),(-.293,.394,.516),(-.393,.228,.512),(-.517,.071,.433),(-.579,-.118,.309)],.085,.047,4)
lock([(-.228,.517,.444),(-.281,.343,.565),(-.368,.208,.533),(-.477,.096,.46)],.028,.019,4,8)
lock([(-.236,.53,.442),(-.263,.384,.551),(-.312,.265,.558),(-.396,.133,.507)],.013,.011,6,7)
# 큰 다발을 따라 결이 갈라지는 앞머리
lock([(-.218,.494,.488),(-.167,.379,.603),(-.054,.252,.661),(.092,.174,.637),(.176,.147,.572)],.012,.01,5,7,26)
lock([(-.264,.545,.392),(-.309,.392,.553),(-.41,.236,.547),(-.547,.084,.421),(-.597,-.086,.336)],.018,.015,2,8)
lock([(-.246,.56,.435),(-.157,.541,.551),(.068,.438,.634),(.334,.291,.55),(.531,.273,.396),(.63,.367,.22)],.025,.018,1,8)
lock([(-.212,.524,.487),(-.074,.376,.656),(.147,.252,.643),(.346,.188,.537),(.463,.212,.459)],.012,.012,7,7)
for s in (-1,1):
    # 옆머리는 귀 앞에서 한 번 안으로 모았다가 어깨 위에서 뾰족하게 푼다.
    for i,(w,d,dx) in enumerate([(.065,.04,0),(.023,.014,.064)]):
        path = [(.429,.328,.324),(.536,.131,.355),(.564,-.055,.321),
                (.506,-.214,.385),(.483,-.348,.349),(.548,-.506,.298),
                (.527,-.655,.32),(.433,-.778,.376),(.451,-.878,.391)]
        lock([(s*(x+dx*sin(j*.54+.36)*(1.1-.57*smooth((j-5)/3))),y+.04*i*(j/8)**2,z+.017*i) for j,(x,y,z) in enumerate(path)],w,d,i,12 if not i else 7,34)

    def bun(u,t,k):
        a = tau*u+2.45*t
        r = .255*sin(pi*t)*(1+.039*cos(9*tau*u)+.009*sin(17*tau*u))
        x,y = r*sin(a),.237*cos(pi*t)
        return s*(.513+.78*x+.626*y),.506+.78*y-.626*x,-.132+r*cos(a)
    hair.grid(48,22,bun,lambda u,t:silk(u*3,t,1)*(.94+.19*cos(9*tau*u)),s>0)

hair.uv = [(u*1.87,t) for u,t in hair.uv]
# 앞머리와 뒤통수에 같은 폭을 적용한다.
hair.points = [(.9*x,.95*y,z) for x,y,z in hair.points]
hair.finish(.5)

gold, pearl, jade = 0xffb855, 0xffdd90, 0x21af9c
red, wine, black = 0xc21330, 0x690f28, 0x361e31
pins, flowers, drops, fringe = [Part(name) for name in ('Pins','Flowers','Drops','Fringe')]

for s in (-1,1):
    # 꽃받침 아래에서 머리 안쪽으로 박히는 비녀 뿌리
    tube(pins,lambda t:(s*(.462+.184*t),.331+.115*t,.065+.476*t),.013,0x441c27,5)
    tube(pins,lambda t:(s*(.638+.15*t),.45-.148*t,.52-.14*t),.012,0x9b1928,6)
    for j in (0,1):
        def stick(t):
            return s*(.537+(.255+.086*j)*t),.449+(.312-.197*j)*t,.393-.082*t
        tube(pins,stick,.014,gold,4,8)
        oval(pins,stick(1),(.042,)*3,jade if j else gold,16,10)
        oval(pins,stick(.85),(.021,)*3,pearl)
    for cx,cy,cz,r in [(.632,.444,.548,.146),(.763,.299,.391,.11)]:
        for i in range(5):
            def petal(u,t,k):
                a = i*tau/5+.31*s
                h = r*(.07+.94*t-.038*g(u-.5,.13)*t**6)
                w = (2*u-1)*r*.412*sin(pi*t)**.53
                return s*(cx+h*sin(a)+w*cos(a)),cy+h*cos(a)-w*sin(a),cz+r*(.22*t*t+.101*cos(tau*u)+.065*sin(pi*t))-.28*(h*sin(a)+w*cos(a))
            def dye(u,t):
                c = rgb(0x99122b).lerp(rgb(0xff2140),.24+.7*t)
                return c.lerp(rgb(0xff9892),.72*(max(abs(u*2-1),t)**9))
            flowers.grid(8,7,petal,dye,s<0)
        for j in range(9):
            a = tau*j/9
            def pollen(t):
                return s*(cx+.375*r*t*sin(a)),cy+.375*r*t*cos(a),cz+r*(.12+.158*t)
            tube(pins,pollen,r*.032,gold,3,4)
            oval(pins,pollen(1),(r*.064,)*3,pearl,6,4)
        oval(pins,(s*cx,cy,cz+.164*r),(.165*r,)*3,gold,12,7)

    for j in range(2):
        x,y = s*(.759+.049*j),-.025-.124*j
        tube(drops,lambda t:(mix(s*.756,x,t),mix(.292,y,t),.342-.04*smooth(t*3)),.008,gold,6)
        for dy,c,r in [(.09,gold,.015),(.044,gold,.019),(0,jade,.029),(-.048,gold,.024)]:
            oval(drops,(x,y+dy,.302),(r,r*1.16,r),c)
        for i in range(9):
            a = tau*i/9
            def tassel(t):
                radius = .012+.032*t**.67
                return x+radius*sin(a),y-.06-(.398+.016*sin(i*7))*t,.302+radius*cos(a)
            tube(fringe,tassel,lambda t:.01+.004*sin(pi*t),[red,0xf71939,0xd5102f][i%3],7,5)
    x = s*.606
    tube(drops,lambda t:(x,-.207-.193*t,.166),.008,gold,4)
    oval(drops,(x,-.289,.166),(.031,)*3,gold)
    oval(drops,(x,-.337,.166),(.017,)*3,pearl)
    def teardrop(u,t,k):
        r = .041*(.62+.76*t)*sin(pi*t)**.68
        return x+r*sin(tau*u),-.336-.166*t,.166+r*cos(tau*u)
    drops.grid(14,12,teardrop,lambda u,t:rgb(0x11675d).lerp(rgb(0x4be4c3),t**1.6),True)

for part in (pins,flowers,drops,fringe):
    part.points = [(.9*x,.88*y,z-.03) for x,y,z in part.points]
pins.finish(.29,.47)
flowers.finish(.57)
drops.finish(.22,.39)
fringe.finish(.55)

# 치맛단부터 어깨까지 한 벌로 잇고 금선을 따라 섶을 내린다.
dress, trim, legs = Part('Dress'), Part('Trim'), Part('Legs')
neck = Part('Neck')
rows = [(-2.21,1.01,.687),(-1.96,.983,.65),(-1.25,.898,.602),(-.62,.799,.53),
        (-.12,.681,.46),(.267,.554,.384),(.4,.536,.375),(.59,.565,.396),
        (.79,.612,.416),(1.03,.638,.363),(1.191,.662,.297),(1.259,.566,.251),(1.31,.222,.198)]


def cloth(a,y,pad=0):
    i = next((j for j in range(len(rows)-1) if y<=rows[j+1][0]),len(rows)-2)
    h,w,d = rows[i]
    h1,w1,d1 = rows[i+1]
    t = (y-h)/(h1-h)
    r = pad+(.039*cos(10*a+.27*y)+.021*cos(16*a-.29*y))*smooth((.4-y)/1.7)
    r += .019*sin(23*y+2.7*cos(3*a))*g(y-.36,.27)*sin(a)**2
    r -= .019*g(y-.54-.18*cos(3*a),.053)*g(cos(a)-.59,.33)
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
    dress.grid(88,11 if top else 42,panel,damask,not top)
tube(trim,lambda t:cloth(t*tau,line(t*tau),.006),.017,gold,90,6)
tube(trim,lambda t:cloth(t*tau,-2.21,.001),.031,gold,96,7)
loft(dress,[(-2.2,.967,.62),(-2.198,.001,.001)],wine,60)
loft(neck,[(1.18,.178,.169),(1.49,.166,.16),(1.605,.168,.167,.019),(1.784,.24,.226,.052)],
     lambda u,t:rgb(0xffcbb4).lerp(rgb(0xb46958),.64*t**2))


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


# 어깨 아래로 길게 떨어지는 자락과 깃을 잇는다.
for part in (dress,trim,neck):
    part.points = [(x,y,z*(1.19 if z>0 else 1.46)) for x,y,z in part.points]
neck.finish(.86)
dress.finish(.72)
trim.finish(.32,.45)
for s in (-1,1):
    c = .244*s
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
legs.points = [(x,y,z-1.281+.45*max(0,z+2.92)) for x,y,z in legs.points]
legs.finish(.49)

# 양팔은 한쪽만 저장하고 게임에서 좌우로 복제한다.
arm = Part('Sleeve')
human.upper,human.fore = 1.087,1.111
human.wrist = human.upper+human.fore
base_hand = human.hand


def fitted_hand(*args):
    x,y,z = base_hand(*args)
    return .89*x,(y+human.wrist)*.9-human.wrist,.92*z


human.hand = fitted_hand
rings = [(-.139,.001,red),(-.122,.097,red),(-.078,.161,red),(-.015,.211,red),(.063,.228,red),(.167,.239,red),
         (.24,.257,red),(.309,.268,red),(.375,.263,red),(.413,.247,red),(.457,.22,red),(.482,.197,red),(.503,.178,wine),(.517,.166,gold),(.559,.168,gold),
         (.569,.146,black),(.694,.139,black),(.748,.136,black),(.775,.139,black),(.79,.14,black),(.812,.14,black),(.855,.138,black),
         (1.023,.143,black),(1.223,.136,black),(1.463,.122,black),(1.552,.123,black),
         (1.562,.133,gold),(1.609,.133,gold),(1.62,.134,black),(1.649,.123,black),(1.65,.068,black)]


def sleeve(u,t,k):
    h,r,c = rings[round(t*(len(rings)-1))]
    a = tau*u
    r *= 1-.186*g(h-.28,.24)
    r += (.013*sin(7*a+2*h)+.005*cos(11*a-3*h))*g(h-.261,.224)
    return r*sin(a),-h,r*cos(a)


def satin(u,t):
    h,r,c = rings[round(t*(len(rings)-1))]
    return rgb(c)*(.91+.107*sin(7*tau*u+2*h)*g(h-.261,.24))


arm.grid(32,len(rings)-1,sleeve,satin,True)
for s in (-1,1):
    def cord(t):
        a = 2.78+s*tau*2.08*t
        r = .148-.022*t**1.6
        return r*sin(a),-.857-.658*t,r*cos(a)
    tube(arm,cord,.015,0xf32138,52,6)
for h in (.858,1.177):
    for s in (-1,1):
        tube(arm,lambda t:(.045+s*.056*sin(pi*t),-h+.036*sin(tau*t),-.142+s*.018*sin(pi*t)),.012,0xe92139,12,5)
    oval(arm,(.04,-h,-.15),(.034,)*3,0xff3540)
# 팔꿈치와 손목을 기준으로 끈도 소매와 함께 옮긴다.
arm.points = [(x,y,z*(human.upper/.79) if z>-.79 else -human.upper+(z+.79)*human.fore/.863)
              for x,y,z in arm.points]
human.rig_arm(arm,lambda x,y,z:rgb(0xffd9c8).lerp(rgb(0xf48b85),.49*smooth((human.hand_space(x,y,z)[0]-104)/86)),
              shoulder_start=-.175,shoulder_span=.248,elbow_span=.298)

for obj in scene.objects:
    if obj.type=='MESH' and obj.data.shape_keys:
        for key in obj.data.shape_keys.key_blocks:
            key.value=0

human.export(out)
