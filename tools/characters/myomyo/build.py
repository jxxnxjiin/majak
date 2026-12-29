"""묘묘. 기본 메시에서는 손만 가져오고 나머지는 곡면으로 만든다."""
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

out = root / 'public/3d/characters/figures/myomyo/myomyo.glb'
args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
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
    f = max(0,1-abs((y-.045)/.575)**2.35)**.47
    width = .631*f*(1-.095*smooth((-y-.25)/.28))
    return width, .598*f, .122*smooth((-y-.05)/.475)


def depth(x,y,k='rest'):
    w,d,z = profile(y)
    cheek = g(abs(x)-.342,.177)*g(y+.237,.119)
    nose = g(x,.039)*g(y+.209,.032)
    return z+d*sqrt(max(0,1-(x/max(.001,w))**2))+.024*cheek+.011*nose+.009*(k=='happy')*cheek


def headpoint(u,t,k):
    a = (u-.5)*pi*1.22
    y = .045-.575*cos(pi*t)
    w,d,z = profile(y)
    x = w*sin(a)
    return x,y,depth(x,y,k) if cos(a)>0 else z+d*cos(a)


def skin(u,t):
    x,y,z = headpoint(u,t,'rest')
    a = abs(x)
    c = rgb(0xffdbd4)
    for hue,f in [(0xe79a93,.58*smooth((a-.37)/.21)+.25*smooth((y+.025)/.11)),
                  (0xff8283,.69*g(a-.355,.147)*g(y+.25,.083)),
                  (0xf78577,.28*g(x,.046)*g(y+.226,.036)),
                  (0xe48479,.38*g(a-.26,.17)*g(y+.045,.085)),
                  (0xff958e,.29*g(x,.14)*g(y+.31,.037))]:
        c = c.lerp(rgb(hue),f)
    return c


face.grid(80,44,headpoint,skin)
for s in (-1,1):
    for j in range(7):
        def blush(u,t,k):
            x = s*(.265+j*.026+(t-.5)*.013+(u-.5)*.004*sin(pi*t))
            y = -.273+(t-.5)*(.038+.022*sin(pi*j/6))+.01*(j-3)/4
            return x,y,depth(x,y,k)+.003
        face.grid(1,4,blush,0xf87776,s<0)
    oval(face,(s*.391,-.23,depth(.391,-.23)+.004),(.008,.004,.004),0xffebde,6,4)


def mouth(u,t,k):
    v = 2*u-1
    q = abs(v)
    x = v*{'rest':.098,'happy':.116,'sad':.065}[k]
    y = -.299-.021*sin(pi*q)**.85+.005*q**7
    if k=='sad':
        y = -.315-.017*q*q+.004*cos(v*pi*2)
    if k=='happy':
        y += .018*q
    if section:
        y -= .095*(1-v*v)**.86*t*(k=='happy')
    else:
        y += .011*(t-.5)*(.86+.5*q**6)
    return x,y,depth(x,y)+(.005 if not section else .0035)


for section in [0,1]:
    face.grid(40,5 if section else 1,mouth,
              (lambda u,t:rgb(0x791e32).lerp(rgb(0xff8486),smooth((t-.28)/.4))) if section else 0x902f33, bool(section))
oval(face,(0,-.219,depth(0,-.219)+.002),(.006,.006,.004),0xba554a)
oval(face,(-.008,-.199,depth(-.008,-.199)+.002),(.010,.005,.003),0xfff5e7)
face.finish(.88)


for s in (-1,1):
    def eye(u,t,k,dy=0,dz=0):
        x = .104+.34*u
        q = sin(pi*u)**.45
        line = -.161+.014*u
        lo, hi = line-.085*q, line+.157*q
        if k=='blink':
            lo = hi = line-.031*q
        if k=='happy':
            lo = hi = line+.073*q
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
            eyes.uv.append((.5+(x-s*.254)/.253,.5+(y+.139)/.279))
        return x,y,z

    eyes.grid(36,12,white,lambda u,t:rgb(0xffffff).lerp(rgb(0xaf7372),.56*t**6+.25*(2*u-1)**6),s<0)

    def line(u,t,k):
        v = min(1,u*1.115)
        tail = u*1.115-v
        h = .012+.019*v**1.8
        dy = h*(t-.24)*smooth(u*9)*smooth((1-u)*8)
        x,y,z = eye(v,1,k,dy,.006)
        return x+s*.44*tail,y+tail*.215,z-tail*.28

    ink.grid(48,3,line,lambda u,t:rgb(0x2d151a).lerp(rgb(0x683528),.45*t*t),s<0)
    for j in range(4):
        def lash(u,t,k):
            x,y,z = eye(.69+.077*j+u*.056*(1-t),1,k,.005,.008)
            return x+s*(.018+.008*j)*t,y+.03*t*t+.006*t,z+.008*t
        ink.grid(2,5,lash,0x391b1a,s<0)
    ink.grid(32,1,lambda u,t,k:eye(u,0,k,-.006*t*sin(pi*u)*u,.003),0x9e5551,s>0)
    ink.grid(32,1,lambda u,t,k:eye(u,1,k,(.039+.005*t)*sin(pi*u),.002),0xc88774,s<0)

    def brow(u,t,k):
        x = .173+.215*u
        y = .093+.029*sin(pi*u)-.024*u+(t-.5)*.014*sin(pi*u)**.5
        y += .017*(k=='happy')+(k=='sad')*(.05-.135*u)
        return s*x,y,depth(x,y)+.005

    ink.grid(24,2,brow,0xab7560,s<0)

ink.finish(.85)
eyes.finish()


# 머리카락은 정수리에서 턱으로 감기는 다발마다 결, 반사 띠, 끝의 그늘을 따로 둔다.
hair, ears, flower, bell = Part('Hair'), Part('Ears'), Part('Flowers'), Part('Bell')
brown, cocoa, honey = 0xaa7969, 0x603f38, 0xffc7a3


def silk(u,t,seed=0):
    f = .52+.16*sin(28*u+seed)+.08*cos(57*u)+.18*sin(pi*u)
    c = rgb(cocoa).lerp(rgb(brown),f)
    shine = g(t-.394-.027*sin(6*u+seed),.058)
    return c.lerp(rgb(honey),shine*(.36+.29*f)+.17*g(t-.83,.12))*(.88+.12*sin(pi*u))


def bob(a,t):
    # 바깥 다발 뒤에서 비치는 안쪽 단발. 목에 닿기 전에 둥글게 걷는다.
    b = 1.65*t
    r = sin(b)*(1+.092*smooth((t-.4)/.36))-.48*smooth((t-.72)/.32)
    return Vector((.712*r*sin(a), .039+.706*cos(b)-.52*t**2.47+.1*smooth((t-.873)/.127), -.041+.687*r*cos(a)))


def hood(u,t,k):
    a = (u-.5)*tau
    return bob(a,t*(.435+.565*smooth((abs(a)-.63)/.29)))


hair.grid(68,22,hood,lambda u,t:silk(u,t)*.76,True)
oval(hair,(0,.727,-.012),(.151,.033,.153),0x996c56,16,6)


# 이마와 뺨을 따라 흐르는 납작한 다발. 끝으로 갈수록 폭과 두께를 함께 줄인다.
def lock(points,w,d,seed,n=9,m=22):
    points = [(s*x,y,z) for x,y,z in points]
    def point(u,t,k):
        a = tau*u
        tangent = (spline(points,min(1,t+.001))-spline(points,max(0,t-.001))).normalized()
        side = Vector((0,0,1)).cross(tangent).normalized()
        normal = tangent.cross(side)
        r = (.08+.92*sin(pi*t)**.56)*(1-.998*smooth((t-.71)/.29))
        return spline(points,t)+r*(w*sin(a)*side+d*cos(a)*normal)
    hair.grid(n,m,point,lambda u,t:silk(u,t,seed))


for s in (-1,1):
    for j in range(10):
        def sweep(u,t,k):
            v = 2*u-1
            a = s*(.773+(j+.5)*.239+v*.153+.123*sin(t*5+j)*t+.14*t**7)
            p = bob(a,t)
            r = (.069*sin(pi*t)**.45+.034*smooth((t-.66)/.2))*(1-v*v)
            p += Vector((sin(a)*r, -.061*(1-v*v)*t+.019*sin(j*3.6)*t+.067*t**7, cos(a)*r))
            return p
        hair.grid(7,22,sweep,lambda u,t:silk(u,t,j),s>0)
    # 이마 쪽 속단을 낮춰 뿌리 사이는 채우고 눈썹 위에서만 이마를 내보인다.
    def fringe(u,t,k):
        a = s*.729*u
        b = (1.491-.099*u*u)*t
        return .653*sin(a)*sin(b),.046+.711*cos(b),.65*sin(b)*cos(a)
    hair.grid(16,14,fringe,lambda u,t:silk(u,t*.68)*.91,s>0)
    for j in range(7):
        def bangs(u,t,k):
            v = 2*u-1
            # 앞머리 끝은 넓이가 다른 작은 갈래로 나눈다.
            a = s*((j+.46)*.103+v*(.067-.016*t**8)+.013*sin(pi*t+j)*t+.021*sin(3*t)*t*(j/6))
            end = 1.572-.135*(j/6)**2+.011*sin(j*5+s)-.014*v*v+.008*v*cos(j)
            r = sin(end*t)
            return (.668+.01*(1-v*v))*sin(a)*r,.047+.716*cos(end*t),(.666+.01*(1-v*v))*r*cos(a)
        hair.grid(7,19,bangs,lambda u,t:silk(u,t*.677,j+2).lerp(rgb(0xf2b69a),.14*t**4),s>0)
    lock([(.025,.752,0),(.308,.63,.28),(.501,.32,.426),(.57,-.044,.419),(.535,-.25,.434),(.438,-.328,.458),(.348,-.316,.509)],.089,.084,s,12,28)
    lock([(.067,.749,0),(.355,.59,.235),(.57,.271,.304),(.672,-.128,.283),(.603,-.37,.301),(.455,-.459,.323),(.328,-.41,.328)],.124,.102,2,12,28)
    lock([(.114,.731,.034),(.425,.529,.25),(.51,.197,.472),(.511,-.111,.481),(.466,-.235,.49),(.365,-.268,.54)],.043,.043,4)
    lock([(.075,.746,.02),(.493,.491,.091),(.709,.125,.156),(.787,-.215,.123),(.704,-.409,.154),(.415,-.465,.205)],.074,.078,6)
    for j in range(5):
        q = j/4
        lock([(.025,.758,0),(.348+.086*q,.596,.278-.108*q),
              (.553+.133*q,.234,.445-.124*q),(.571+.204*q,-.123,.491-.183*q),
              (.529+.153*q,-.29-.134*q,.49-.215*q),(.423+.059*q,-.353-.102*q,.474-.226*q),
              (.357+.011*q,-.309-.09*q,.49-.18*q)],.022+.016*q,.02+.009*q,j,7,23)
    # 겉 다발에서 갈라지는 끝만 한 번 더 말아 올린다.
    for j in range(4):
        q = j/3
        lock([(.55+.101*q,.266,.431-.132*q),(.619+.128*q,.014,.424-.123*q),
              (.652+.142*q,-.181,.419-.16*q),(.598+.117*q,-.349-.055*q,.411-.131*q),
              (.483+.11*q,-.377-.087*q,.422-.134*q),(.367+.113*q,-.334-.107*q,.447-.132*q)],
             .012+.009*q,.012+.007*q,j,6,18)
hair.finish(.54)

# 왼쪽 귀는 세우고 반대쪽은 연분홍 속털을 덮도록 앞으로 접는다.
def ear(u,t,k):
    v = 2*u-1
    w = .433*(1-t)**.603*(.63+.37*smooth(t/.34))
    x = .444+.143*t+w*v
    y = .218+.764*t-.112*v*(1-t)
    # 단면 양 끝을 앞으로 말아 안쪽에 털이 앉을 자리를 남긴다.
    z = .122+.132*t+.105*g(abs(v)-.8,.22)*(1-t)**.42
    return -x,y,z


def fur(u,t):
    v = abs(2*u-1)
    p = rgb(0xffb2af).lerp(rgb(0xd57476),.48*t+.42*v**2)
    p = p.lerp(rgb(0xfff2e9),.97*g(t-.42,.18)*(1-v**3))
    return p.lerp(rgb(0x97624d),max(smooth((v-.57)/.27),smooth((t-.83)/.14)))


def rear(u,t,k):
    x,y,z = ear(u,t,k)
    return x,y,z-.47*sin(pi*u)**.55*(1-t)**.55


# 귀 끝에 단면을 모아 윤곽이 각지지 않도록 한다.
def ear_height(t):
    return 1-(1-t)**1.65


ears.grid(26,22,lambda u,t,k:ear(u,ear_height(t),k),lambda u,t:fur(u,ear_height(t)),True)
ears.grid(26,22,lambda u,t,k:rear(u,ear_height(t),k),lambda u,t:silk(u,ear_height(t)*.72))
for j in range(25):
    def fluff(u,t,k):
        a = j*2.4
        v = .422+.195*t+.224*cos(a)*t+.089*(2*u-1)*(1-t)
        h = .315+.088*sin(a)+t*(.189+.075*sin(3*a))
        x,y,z = ear(v,h,k)
        return x,y,z+.131-.073*t+.018*cos(a)+.017*sin(pi*u)*(1-t)
    ears.grid(3,4,fluff,lambda u,t:rgb(0xffd0c6).lerp(rgb(0xfff8ef),.34+.64*t),True)


# 접힌 귀는 두툼한 귓바퀴가 아래로 내려오며 분홍색 안감 위를 덮는다.
def fold(u,t,k):
    a = tau*u
    r = (1-t)**.56*(1+.12*sin(pi*t))
    x = .312+.629*t
    y = .36+.098*sin(pi*t)-.018*t+.286*r*cos(a)
    z = .092+.15*t+.289*r*sin(a)+.102*r*g(cos(a)+.18,.27)
    return x,y,z


def fold_tone(u,t):
    v = cos(tau*u)
    c = silk(u,t*.65)*(.92+.085*cos(28*pi*u+3*t))
    return c.lerp(rgb(0xffb4b3),smooth((-.164-v)/.26)*smooth((t-.27)/.21))


ears.grid(32,22,fold,fold_tone)
ears.finish(.76)

pink, rose, pale, gold, cream = 0xf5899d, 0xbc405d, 0xffcfcb, 0xffbc50, 0xffe6ce
cx,cy,cz = .51,.259,.538
for j in range(5):
    def petal(u,t,k):
        a = j*tau/5+.12
        r = .018+.128*t-.012*g(u-.5,.14)*t**5
        w = (2*u-1)*.055*sin(pi*t)**.48
        return cx+r*sin(a)+w*cos(a),cy+r*cos(a)-w*sin(a),cz+.03*t*t+.014*cos(tau*u)+.014*sin(pi*t)
    flower.grid(10,8,petal,lambda u,t:rgb(rose).lerp(rgb(pale),.25+.52*t+.15*cos(tau*u)))
    a = j*tau/5
    tube(bell,lambda t:(cx+.042*t*sin(a),cy+.042*t*cos(a),cz+.031+.02*t),.004,gold,4)
    oval(bell,(cx+.042*sin(a),cy+.042*cos(a),cz+.05),(.009,)*3,0xffdc84,8,4)
oval(bell,(cx,cy,cz+.042),(.024,)*3,gold)
for j in (0,1):
    tube(flower,lambda t:(cx+.018+.072*cos(tau*t)+.079*j,cy-.108+.069*sin(tau*t)+.065*j,cz-.017-.019*j),.014,pink,24,7)
tube(bell,lambda t:(.594+.062*t,.223-.156*t,.509-.028*t),.008,gold,5)
oval(bell,(.656,.022,.481),(.064,)*3,gold,24,14)
tube(bell,lambda t:(.656+.064*sin(tau*t),.022+.011*sin(tau*t),.481+.064*cos(tau*t)),.006,0xffd775,24)
oval(flower,(.656,.009,.544),(.012,.012,.004),0x58261c)
tube(flower,lambda t:(.656,.011-.041*t,.543-.026*t*t),.004,0x5e321d,7)
flower.finish(.52)
bell.finish(.25,.63)

# 겹섶과 세운 깃
coat, trim = Part('Jacket'), Part('Trim')
rows = [(-.04,.632,.451),(.22,.559,.385),(.55,.488,.362),(.93,.502,.349),
        (1.133,.532,.309),(1.201,.505,.269),(1.25,.402,.235),(1.278,.226,.202)]


def chest(a,y,pad=0):
    i = next((i for i in range(len(rows)-1) if y<=rows[i+1][0]),len(rows)-2)
    h,w,d = rows[i]
    end,w1,d1 = rows[i+1]
    f = (y-h)/(end-h)
    return (mix(w,w1,f)+pad)*sin(a),y,(mix(d,d1,f)+pad)*cos(a)


loft(coat,rows,cream,48)
loft(coat,[(1.18,.159,.15),(1.58,.166,.163),(1.68,.214,.186)],0xffc1ad)
def stand(a,t):
    return (.259-.021*t)*sin(a),1.255+.149*t-.062*t*g(a,.38),(.248-.015*t)*cos(a)
coat.grid(48,5,lambda u,t,k:stand(tau*(u-.5),t),cream)
tube(coat,lambda t:stand(tau*(t-.5),1),.023,pink,52,8)
def edge(y):
    return -.73*smooth((1.32-y)/.84)
tube(coat,lambda t:chest(edge(t*1.27),t*1.27,.012),.027,pink,36,8)
for y in [1.203,.944,.656]:
    for s in (-1,1):
        for j in (-1,1):
            tube(trim,lambda t:chest(edge(y)+s*(.034+.253*sin(pi*t)),y+j*(.049*sin(pi*t)+.024*sin(tau*t)),.052),.012,gold,14,6)
    oval(trim,chest(edge(y),y,.058),(.041,.033,.037),gold)

# 마름모 안에 두 잎씩 엇갈려 짠 비단 무늬.
for row in range(5):
    for j in range(13):
        a = tau*(j+.5*(row%2))/13
        h = .118+.226*row
        for side in (-1,1):
            def leaf(u,t,k):
                v = sin(pi*t)
                return chest(a+side*(.128*sin(pi*t)+.022*(2*u-1)*v),h+.194*(t-.5),.004)
            coat.grid(1,6,leaf,0xfff1e0)
            def bud(u,t,k):
                return chest(a+side*(.071*t+.031*(2*u-1)*sin(pi*t)),h-.041+.083*t,.005)
            coat.grid(1,4,bud,0xfff6e9)
coat.finish(.74)
trim.finish(.32,.48)

# 자수는 몸통과 치마의 곡면 위에서 가지와 오판화를 한 올씩 잇는다.
emb = Part('Embroidery')
lace = Part('Lace')
skirt = Part('Skirt')
legs = Part('Legs')
bow = Part('Bow')
ivory = 0xfff6ef


def blossom(part, surface, x,y,r,c):
    def bloom(u,t,k):
        a = u*tau
        R = 1.19*r*(.815-.185*cos(a*5))*t
        return surface(x+R*sin(a),y+R*cos(a),.008+.014*(1-t))
    part.grid(20,2,bloom,lambda u,t:rgb(gold if t==0 else c).lerp(rgb(ivory),.33*t),False)


def branch(part,surface,x,y,scale=1,flip=1):
    def at(u,v,pad):
        return surface(x+flip*u*scale,y+v*scale,pad)
    for coords in [[(-.18,-.19),(-.07,-.08),(.04,-.04),(.1,.12),(.19,.21)],
                   [(.062,.011),(.004,.09),(-.07,.121),(-.15,.132)]]:
        def twig(t):
            a,b = spline(coords,t)
            return at(a,b,.01)
        tube(part,twig,lambda t:scale*(.011-.007*t),0x955538,10,4)
    for a,b,r,c in [(-.133,-.144,.055,pink),(-.024,-.069,.076,ivory),(.065,.018,.075,0xea5373),
                    (.132,.158,.058,ivory),(.19,.21,.032,rose),(-.067,.127,.056,pink),(-.151,.132,.027,rose)]:
        blossom(part,surface,x+flip*a*scale,y+b*scale,r*scale,c)


branch(emb,lambda x,y,p:chest(x*1.86,y,p+.006),.245,.572,1.16)
branch(emb,lambda x,y,p:chest(x*1.86,y,p+.006),.308,.868,.57,-1)
tube(emb,lambda t:chest(t*tau,-.032,.008),.025,pink,54,6)
tube(emb,lambda t:chest(t*tau,.002,.006),.006,0xffaf95,48,4)


def frill(part,fn,repeats):
    # 부채마다 가운데 물방울 모양의 구멍을 실제로 비워 둔다.
    for j in range(repeats):
        def scallop(u,t,k):
            a = tau*u
            across, down = sin(a), cos(a)
            outer = .5/max(abs(across),abs(down))
            x = across*mix(.197,outer,t)
            y = .51+down*mix(.217,outer,t)
            return fn((j+.5+x)/repeats,y*(.89+.11*cos(tau*x)),.018*cos(tau*x)+.014*sin(2*tau*x))
        part.grid(16,3,scallop,lambda u,t:rgb(ivory).lerp(rgb(0xe0af9f),.35*sin(pi*t)**2))
        def picot(u,t,k):
            x = u-.5
            return fn((j+u)/repeats,(.89+.11*cos(tau*x))*(.968+.104*t+.032*sin(5*pi*u)*t),.018*cos(tau*x)+.014*sin(2*tau*x))
        part.grid(12,1,picot,ivory)


def collar_lace(u,t,pad):
    a = tau*(u-.5)
    x,y,z = stand(a,1)
    return x*(1+pad+.14*t),y+.126*t,z*(1+pad+.14*t)
frill(lace,collar_lace,16)


def skirt_shape(a,t,pad=0):
    fold = .027*cos(16*a+.65*t)*t
    r = .432+.98*t**1.12+fold+pad
    return r*sin(a),.087-1.482*t,(.713*r+.022)*cos(a)


def lining(u,t,k):
    return skirt_shape(tau*u,t*(.977+.025*cos(10*tau*u)))


skirt.grid(100,10,lining,lambda u,t:rgb(0xe27a93)*(.92+.076*cos(16*tau*u)),True)
for j in range(10):
    def panel(u,t,k=None,pad=0):
        v = 2*u-1
        a = tau*j/10+v*(.349+.031*t)
        end = .99-.239*(1-sqrt(max(0,1-v*v)))-.053*(j%2)
        f = end*t
        return skirt_shape(a,f,pad+.016+.061*t*(1-.55*v*v)+.032*t*(1-j%2))
    def dye(u,t):
        return rgb(0xff9cae if j%2==0 else 0xef839e)*(.905+.07*sin(pi*u)+.04*cos(12*u+t))
    skirt.grid(16,9,panel,dye,True)
    tube(skirt,lambda t:panel(t,1,pad=.005),.017,0xffbebd,20,4)
    for q in [0,1]:
        tube(skirt,lambda t:panel(q,t,pad=.004),.012,0xffb4b6,9,4)
    branch(emb,lambda x,y,p:panel(.5+x*.95,.797-.71*y,pad=.022+p),0,0,1.04 if not j else .86,1 if j%4 else -1)


def petticoat(u,t,pad):
    return skirt_shape(tau*u,.945+.197*t,pad-.026-.127*t)
frill(lace,petticoat,36)
loft(skirt,[(-1.312,1.305,.92),(-1.35,1.324,.94),(-1.362,.001,.001)],0xf4c5c1,60)


# 등허리 매듭에서 길게 늘어지는 두 갈래 리본
for s in (-1,1):
    def loop(u,t,k):
        v = 2*u-1
        return s*(.042+.45*t-.048*v**4*t),.484+v*(.079+.11*sin(1.94*t)), -.362-.086*sin(pi*t)-.031*cos(6*v)*(.9-t)+.035*v*v
    bow.grid(12,9,loop,lambda u,t:rgb(pink)*(.91+.091*cos(12*u)),s<0)
    def sash(u,t,k=None,pad=0):
        v = 2*u-1
        x = .058+.24*t+v*(.071+.15*t)
        y = .427-1.323*t+.125*v*t**3
        z = -.414-.498*t**1.45-.025*sin(pi*t)-.027*cos(v*3)*sin(pi*t)-pad
        return s*x,y,z
    bow.grid(10,12,sash,0xf992a7,s<0)
    tube(bow,lambda u:sash(u,1),.013,pale,9,4)
    branch(emb,lambda x,y,p:sash(.5+x*2.25,.79-y*.76,pad=.015+p),0,0,.59)
oval(bow,(0,.475,-.426),(.107,.107,.09),0xf791a4,18,8)


# 흰 타이츠와 무릎 위 블루머. 앞코, 굽과 발등 띠는 별도 단면으로 만든다.
for s in (-1,1):
    c = .243*s
    loft(legs,[(-2.992,.136,.116),(-2.746,.132,.134),(-2.615,.139,.151),
               (-2.34,.182,.189),(-2.095,.207,.209),(-1.943,.201,.202),(-1.73,.183,.176),
               (-1.584,.188,.19),(-1.02,.219,.225),(-.69,.223,.23)],ivory,24,(c,0))
    loft(legs,[(-1.251,.222,.238),(-1.22,.227,.236),(-1.15,.21,.21),
               (-1.06,.266,.253),(-.65,.28,.264),(-.42,.214,.232)],ivory,20,(c,0))
    loft(legs,[(-3.139,.001,.001,.094),(-3.138,.213,.314,.094),(-3.117,.221,.329,.092),
               (-3.078,.218,.327,.093),(-3.072,.209,.319,.095)],0x824236,32,(c,0))
    loft(legs,[(-3.076,.21,.322,.095),(-3.042,.222,.335,.095),(-2.981,.219,.318,.088),
               (-2.926,.201,.266,.055),(-2.903,.184,.213,.035),(-2.902,.132,.16,.041)],pink,32,(c,0))
    oval(legs,(c,-2.932,.082),(.17,.11,.229),ivory,22,10)
    def strap(u,t,k):
        a = (u-.5)*pi
        return c+.183*sin(a),-2.944+.151*cos(a),.088+.084*t
    legs.grid(16,2,strap,rose)
    oval(legs,(c+s*.183,-2.908,.118),(.03,.049,.046),gold)
    blossom(legs,lambda x,y,p:(c+x,-2.94+y,.375-y*1.4+p),.074*s,-.035,.044,gold)

# 치마 안쪽에서 무릎과 발목 사이만 줄여 신발은 원래 모양으로 둔다.
legs.points = [(x,y,z+.265*smooth((-z-1.44)/1.31)) for x,y,z in legs.points]
for part in [skirt,legs,bow,lace,emb]:
    part.finish(.61)

# 양쪽 소매는 같은 스킨을 쓴다. 작은 손에 맞춰 손목에서부터 원본 손만 줄인다.
arm = Part('Sleeve')
human.upper,human.fore = .867,.935
human.wrist = human.upper+human.fore
base_hand = human.hand


def small_hand(*args):
    x,y,z = base_hand(*args)
    bend = smooth((-y-human.wrist)/.31)
    return .74*x-.09*bend,(y+human.wrist)*.68-human.wrist,.76*z


human.hand = small_hand
rings = [(-.161,.006),(-.152,.091),(-.118,.152),(-.071,.185),(.04,.197),(.21,.195),
         (.445,.201),(.687,.214),(.787,.223),(.864,.226),(.94,.227),(1.063,.228),
         (1.267,.252),(1.45,.286),(1.553,.311),(1.565,.316),(1.609,.321),(1.625,.319),
         (1.624,.291),(1.488,.261),(1.486,.119),(1.813,.103)]


def cuff(a,h,pad=0):
    i = next((j for j in range(17) if h<=rings[j+1][0]),16)
    a0,r0 = rings[i]
    a1,r1 = rings[i+1]
    r = mix(r0,r1,(h-a0)/(a1-a0))+pad
    return r*sin(a),-h,r*cos(a)


def sleeve(u,t,k):
    h,r = rings[round(t*(len(rings)-1))]
    r += .009*sin(7*tau*u+h*2)*g(h-.32,.5)
    return r*sin(tau*u),-h,r*cos(tau*u)


def sleeve_dye(u,t):
    j = round(t*(len(rings)-1))
    if j>=18:
        return 0xffd5be if j>19 else 0xbf8071
    return pink if j in (15,16,17) else cream


arm.grid(28,len(rings)-1,sleeve,sleeve_dye,True)
branch(arm,lambda x,y,p:cuff(x*3.3,1.357-y,p),0,0,.94)
frill(arm,lambda u,t,p:cuff(tau*u,1.599+.186*t,-.059+p),12)
human.rig_arm(arm,lambda x,y,z:rgb(0xffdbca).lerp(rgb(0xf48e84),.49*smooth((human.hand_space(x,y,z)[0]-104)/86)),
              shoulder_start=-.17,shoulder_span=.431,elbow_span=.234)

# 새 모프의 기본 가중치가 1인 Blender에서도 기본 표정을 유지한다.
for obj in scene.objects:
    if obj.type=='MESH' and obj.data.shape_keys:
        for key in obj.data.shape_keys.key_blocks:
            key.value=0

if args:
    from myomyo.beauty import render
    render(root, args)
else:
    human.export(out)
