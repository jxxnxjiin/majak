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


# 광대에서 턱끝까지 폭과 앞뒤 깊이를 따로 줄인다.
face, eyes, ink = Part('Face', moods[1:]), Part('Eyes', moods), Part('Lids', moods)
contour = [
    (-.625, .001, .002, .306), (-.611, .085, .097, .276),
    (-.57, .18, .205, .222), (-.503, .29, .301, .173),
    (-.424, .382, .388, .111), (-.331, .459, .463, .058),
    (-.207, .509, .511, .019), (-.061, .536, .543, .002),
    (.104, .551, .556, 0), (.28, .539, .531, -.006),
    (.447, .467, .459, -.012), (.603, .317, .312, -.022),
    (.699, .001, .001, -.027)
]


def profile(y):
    for i in range(len(contour)-1):
        a,b = contour[i][0],contour[i+1][0]
        if y<=b:
            f = (y-a)/(b-a)
            return spline(contour,(i+f)/(len(contour)-1))[1:]
    return contour[-1][1:]


def depth(x,y,k='rest'):
    w,d,z = profile(y)
    cheek = g(abs(x)-.294,.159)*g(y+.235,.105)
    bridge = .039*g(y+.16,.158)*g(x,.069)
    nose = .043*g(y+.265,.05)*g(x,.056)
    lip = .019*g(y+.387,.059)*g(x,.128)
    socket = .019*g(y+.079,.086)*g(abs(x)-.213,.135)
    return z+d*sqrt(max(0,1-(x/max(.001,w))**2))+bridge+nose+lip-socket+(.018+.009*(k=='happy'))*cheek


def headpoint(u,t,k):
    a = (u-.5)*pi*1.27
    y = -.625+1.324*(.5-.5*cos(pi*t))
    w,d,z = profile(y)
    x = w*sin(a)
    return x,y,depth(x,y,k) if cos(a)>0 else z+d*cos(a)


def skin(u,t):
    x,y,z = headpoint(u,t,'rest')
    a = abs(x)
    c = rgb(0xffd6c5)
    for hue,f in [(0xd68070,.52*smooth((a-.304)/.21)+.31*smooth((y-.037)/.12)),
                  (0xf67871,.54*g(a-.309,.141)*g(y+.231,.073)),
                  (0xf27660,.41*g(x,.061)*g(y+.29,.032)),
                  (0xb64d50,.4*g(a-.24,.15)*g(y-.008,.079)),
                  (0xff918a,.49*g(x,.112)*g(y+.391,.032)),
                  (0xc97765,.3*smooth((-y-.541)/.08))]:
        c = c.lerp(rgb(hue),f)
    return c


face.grid(80,48,headpoint,skin)
for s in (-1,1):
    for j in range(4):
        def blush(u,t,k):
            x = s*(.267+j*.025+(t-.5)*.013+(u-.5)*.004*sin(pi*t))
            y = -.238+(t-.5)*(.025+.014*sin(pi*j/4))+.003*j
            return x,y,depth(x,y,k)+.004
        face.grid(1,4,blush,0xe97b72,s<0)
    oval(face,(s*.348,-.216,depth(.348,-.216)+.004),(.009,.004,.004),0xffe5c9,6,4)


def mouth(u,t,k):
    v = 2*u-1
    q = abs(v)
    x = v*{'rest':.113,'happy':.142,'sad':.083}[k]
    y = -.382-.014*sin(pi*q)+.016*q**4+.009*v
    if k=='sad':
        y = -.392-.019*q*q+.004*cos(v*pi*2)
    if k=='happy':
        y += .014*q
    if section:
        y -= .088*(1-v*v)**.86*t*(k=='happy')
    else:
        y += .012*(t-.5)*(.86+.5*q**6)
    return x,y,depth(x,y,k)+(.006 if not section else .004)


for section in [0,1]:
    face.grid(40,5 if section else 1,mouth,
              (lambda u,t:rgb(0x60192b).lerp(rgb(0xff8486),smooth((t-.28)/.4))) if section else 0x691926, bool(section))
oval(face,(0,-.292,depth(0,-.292)+.002),(.011,.005,.003),0xc9715e)
oval(face,(-.008,-.253,depth(-.008,-.253)+.002),(.012,.006,.004),0xfff1d6)


def lip_light(u,t,k):
    x = -.014+.024*cos(tau*u)*t
    y = (-.496 if k=='happy' else -.417)+.004*sin(tau*u)*t
    return x,y,depth(x,y,k)+.004


face.grid(12,2,lip_light,0xffe2d4)
face.finish(.88)


for s in (-1,1):
    def eye(u,t,k,dy=0,dz=0):
        x = .099+.292*u
        q = sin(pi*u)**.575
        line = -.119+.036*u
        lo, hi = line-.074*q, line+.091*q*(1.03-.11*u)
        if k=='blink':
            lo = hi = line-.039*q
        if k=='happy':
            lo = hi = line+.065*q
        if k=='sad':
            lo -= .032*u
            hi += .016*q-.095*u*q-.031*u
        y = mix(lo,hi,t)+dy
        z = depth(x,y,k)+.007+.018*q*sin(t*pi)*(k not in ('blink','happy'))
        return s*x,y,z+dz

    def white(u,t,k):
        x,y,z = eye(u,t,k)
        if k=='rest':
            eyes.uv.append((.5+(x-s*.231)/.179,.5+(y+.093)/.199))
        return x,y,z

    eyes.grid(36,12,white,lambda u,t:rgb(0xfff4ed).lerp(rgb(0x97585c),.67*t**4+.29*(2*u-1)**6),s<0)

    def line(u,t,k):
        v = min(1,u*1.172)
        tail = u*1.172-v
        h = .016+.026*v**1.8
        dy = h*(t-.21)*smooth(u*9)*smooth((1-u)*6)
        x,y,z = eye(v,1,k,dy,.005)
        return x+s*.302*tail,y+tail*.211,z-tail*.224

    ink.grid(48,3,line,lambda u,t:rgb(0x210e19).lerp(rgb(0x492222),.45*t*t),s<0)
    for j in range(3):
        def lash(u,t,k):
            x,y,z = eye(.73+.086*j+u*.061*(1-t),1,k,.007,.008)
            return x+s*(.021+.011*j)*t,y+.03*t*t+.01*t,z+.003*t
        ink.grid(2,5,lash,0x2d1118,s<0)
    ink.grid(32,1,lambda u,t,k:eye(u,0,k,-.009*t*sin(pi*u)*u,.003),0x6b3230,s>0)
    ink.grid(32,1,lambda u,t,k:eye(u,1,k,(.038+.006*t)*sin(pi*u),.003),0xb16b61,s<0)

    def brow(u,t,k):
        x = .112+.266*u
        y = .065+.038*sin(pi*u*.92)+.015*s*(1-u)-.008*u+(t-.5)*.022*sin(pi*u)**.5
        y += .017*(k=='happy')+(k=='sad')*(.053-.135*u)
        return s*x,y,depth(x,y)+.006

    ink.grid(24,2,brow,0x663329,s<0)

ink.finish(.85)
eyes.finish()


# 머리카락은 정수리에서 턱으로 감기는 다발마다 결, 반사 띠, 끝의 그늘을 따로 둔다.
hair, ears, flower, bell = Part('Hair'), Part('Ears'), Part('Flowers'), Part('Bell')
brown, cocoa, honey = 0xb4816a, 0x603933, 0xffc7a3


def silk(u,t,seed=0):
    f = .60+.118*sin(28*u+seed)+.06*cos(57*u)+.16*sin(pi*u)
    c = rgb(cocoa).lerp(rgb(brown),f)
    shine = g(t-.394-.027*sin(6*u+seed),.058)
    return c.lerp(rgb(honey),shine*(.27+.24*f)+.17*g(t-.83,.12))*(.88+.12*sin(pi*u))


def bob(a,t):
    # 정수리에서 갈라져 목덜미 쪽으로 모이는 안쪽 단발.
    b = 1.75*t
    r = sin(b)*(1+.052*smooth((t-.4)/.36))-.432*smooth((t-.76)/.266)
    y = .044+.714*cos(b)-.492*t**2.53+.082*smooth((t-.865)/.135)
    return Vector((.718*r*sin(a), y, -.026+.644*r*cos(a)))


def hood(u,t,k):
    a = (u-.5)*tau
    return bob(a,t*(.426+.574*smooth((abs(a)-.62)/.276)))


hair.grid(72,24,hood,lambda u,t:silk(u,t)*.8,True)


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
    for j in range(9):
        def sweep(u,t,k):
            v = 2*u-1
            curl = .084*sin(4*t+j)*t+(.158+.112*cos(j*4))*t**5
            a = s*(.758+(j+.5)*.266+v*.184+curl)
            p = bob(a,t)
            r = (.011+.014*sin(pi*t)+.036*t**4)*(1-v*v)*sin(pi*t*.86)
            tip = (.04*sin(3.6*j)+.088*v*v-.06+.051*v*cos(j))*t**5
            p += Vector((sin(a)*r, tip, cos(a)*r))
            return p
        hair.grid(8,23,sweep,lambda u,t:silk(u,t,j)*(.93+.07*sin(pi*u)),s>0)
    # 목덜미는 겉단의 끝을 비스듬히 포개고 잔머리 대신 넓은 층을 낸다.
    for j in range(5):
        def layer(u,t,k):
            v = 2*u-1
            h = .492+.508*t
            width = .255*(1-.98*smooth((t-.6)/.4))
            a = s*(1.2+.422*j+v*width+.147*sin(j+4*t)+.096*t*t)
            r = (.053+.014*cos(j*2))*(1-.69*v*v)*sin(pi*t)**.76
            p = bob(a,h)
            p += Vector((r*sin(a), -.092*t**4+.025*t*sin(j*2), r*cos(a)))
            return p
        hair.grid(6,12,layer,lambda u,t:silk(u,.5+.5*t,j+1)*(.92+.1*sin(pi*u)),s>0)
    # 이마 쪽 속단을 낮춰 뿌리 사이는 채우고 눈썹 위에서만 이마를 내보인다.
    def fringe(u,t,k):
        a = s*.756*u
        b = (1.332-.085*u*u)*t
        return .653*sin(a)*sin(b),.046+.711*cos(b),.65*sin(b)*cos(a)
    hair.grid(16,14,fringe,lambda u,t:silk(u,t*.68)*.91,s>0)
    # 2~3갈래씩 묶은 앞머리. 정수리에서 시작해 눈썹 위로 비스듬히 쓸어 내린다.
    edges = [0,.179,.241,.424,.56,.716,.825]
    for j,(left,right) in enumerate(zip(edges,edges[1:])):
        def bangs(u,t,k):
            v = 2*u-1
            a = s*(mix(left,right,u)+v*(.022-.014*t**7))
            a += .116*sin(3.72*t)*t+.038*t*t+.017*s*sin(j+4*t)*t
            end = 1.418-.128*a*a+.035*sin(j*4+s)+.036*v*sin(j+s)-.033*v*v
            b = end*t
            r = sin(b)*(.666+.006*(1-v*v)+.006*sin(j*1.6)-.017*t**6)
            return r*sin(a),.044+.716*cos(b),r*cos(a)
        hair.grid(9,21,bangs,lambda u,t:silk(u,t*.735,j+2).lerp(rgb(0xe7ae8e),.083*t**4),s>0)
    lock([(.025,.752,0),(.308,.611,.28),(.505,.32,.421),(.565,-.044,.394),(.54,-.242,.398),(.449,-.333,.444),(.382,-.325,.478)],.095,.057,s,12,28)
    lock([(.067,.749,0),(.355,.59,.235),(.598,.271,.31),(.691,-.128,.277),(.642,-.37,.294),(.476,-.489,.338),(.338,-.458,.403)],.132,.073,2,12,28)
    lock([(.114,.731,.034),(.425,.529,.25),(.518,.197,.466),(.521,-.091,.464),(.487,-.201,.475),(.406,-.252,.508)],.04,.033,4)
    lock([(.075,.746,.02),(.493,.491,.091),(.709,.125,.156),(.742,-.215,.123),(.704,-.409,.154),(.415,-.465,.205)],.089,.056,6)
    for j in range(3):
        q = j/2
        lock([(.025,.758,0),(.348+.086*q,.596,.278-.108*q),
              (.555+.129*q,.234,.433-.137*q),(.581+.169*q,-.123,.467-.19*q),
              (.535+.132*q,-.284-.12*q,.456-.17*q),(.443+.057*q,-.347-.118*q,.47-.184*q),
              (.357+.011*q,-.309-.09*q,.49-.18*q)],.03+.021*q,.013+.007*q,j,7,23)
# 관자놀이 쪽은 좁히고 옆머리 끝을 턱 아래로 내린다.
hair.points = [((.878-.066*smooth((-.18-z)/.32))*x,y*.93,z-.125*smooth((.2-z)/.65)) for x,y,z in hair.points]
hair.finish(.58)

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


ears.grid(24,21,lambda u,t,k:ear(u,ear_height(t),k),lambda u,t:fur(u,ear_height(t)),True)
ears.grid(24,21,lambda u,t,k:rear(u,ear_height(t),k),lambda u,t:silk(u,ear_height(t)*.72))
for j in range(19):
    def fluff(u,t,k):
        a = j*2.4
        v = .422+.195*t+.224*cos(a)*t+.089*(2*u-1)*(1-t)
        h = .324+.088*sin(a)+t*(.177+.084*sin(3*a))
        x,y,z = ear(v,h,k)
        return x,y,z+.097-.051*t+.024*cos(a)+.023*sin(pi*u)*(1-t)
    ears.grid(3,4,fluff,lambda u,t:rgb(0xffd0c6).lerp(rgb(0xfff8ef),.21+.55*t),True)


# 접힌 귀는 두툼한 귓바퀴가 아래로 내려오며 분홍색 안감 위를 덮는다.
def fold(u,t,k):
    a = tau*u
    r = (1-t)**.56*(1+.12*sin(pi*t))
    x = .312+.629*t
    y = .36+.113*sin(pi*t)-.043*t+.303*r*cos(a)
    z = .092+.15*t+.289*r*sin(a)+.102*r*g(cos(a)+.18,.27)
    return x,y,z


def fold_tone(u,t):
    v = cos(tau*u)
    c = silk(u,t*.65)*(.92+.085*cos(28*pi*u+3*t))
    return c.lerp(rgb(0xffb4b3),smooth((-.164-v)/.26)*smooth((t-.27)/.21))


ears.grid(30,20,fold,fold_tone)
ears.points = [(.79*x-.052 if x<0 else .81*x+.044, .85*y-.03, .719*z+.206) for x,y,z in ears.points]
ears.finish(.76)

pink, rose, pale, gold, cream = 0xf5899d, 0xbc405d, 0xffc7ca, 0xffbc50, 0xecd2ba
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
for part in (flower,bell):
    part.points = [(.89*x,y*.958,z+.049) for x,y,z in part.points]
flower.finish(.52)
bell.finish(.28,.48)

# 겹섶과 세운 깃
coat, trim = Part('Jacket'), Part('Trim')
rows = [(-.04,.67,.452),(.115,.62,.417),(.32,.557,.381),(.51,.543,.377),
        (.75,.558,.391),(.93,.584,.393),(1.11,.61,.366),(1.245,.651,.327),
        (1.338,.668,.273),(1.404,.633,.239),(1.459,.429,.219),(1.493,.203,.18)]


def chest(a,y,pad=0):
    i = next((i for i in range(len(rows)-1) if y<=rows[i+1][0]),len(rows)-2)
    h,w,d = rows[i]
    end,w1,d1 = rows[i+1]
    f = (y-h)/(end-h)
    fold = .016*g(y-.26,.37)*sin(9*a+2*y)+.011*g(y-1.03,.28)*sin(11*a-3*y)
    return (mix(w,w1,f)+pad+fold)*sin(a),y,(mix(d,d1,f)+pad+fold)*cos(a)


coat.grid(48,len(rows)-1,lambda u,t,k:chest(tau*u,rows[round(t*(len(rows)-1))][0]),
          lambda u,t:rgb(cream)*(.91+.07*t+.034*sin(9*tau*u+2*t)))
loft(coat,[(1.42,.192,.178),(1.73,.155,.154,.026),(1.95,.175,.173,.066),(2.114,.223,.201,.08)],
     lambda u,t:rgb(0xffc7aa).lerp(rgb(0xbc6c58),.5*t))
def stand(a,t):
    return (.259-.021*t)*sin(a),1.461+.165*t-.062*t*g(a,.38),(.248-.015*t)*cos(a)
coat.grid(48,5,lambda u,t,k:stand(tau*(u-.5),t),cream)
tube(coat,lambda t:stand(tau*(t-.5),1),.023,pink,52,8)
def edge(y):
    return -.73*smooth((1.53-y)/.84)
tube(coat,lambda t:chest(edge(t*1.49),t*1.49,.012),.027,pink,36,8)
for y in [1.405,1.109,.801]:
    for s in (-1,1):
        for j in (-1,1):
            tube(trim,lambda t:chest(edge(y)+s*(.034+.253*sin(pi*t)),y+j*(.045*sin(pi*t)+.022*sin(tau*t)),.052),.012,gold,14,6)
    oval(trim,chest(edge(y),y,.058),(.041,.033,.037),gold)

# 마름모 안에 두 잎씩 엇갈려 짠 비단 무늬.
for row in range(5):
    for j in range(11):
        a = tau*(j+.5*(row%2))/11
        h = .131+.263*row
        for side in (-1,1):
            def leaf(u,t,k):
                v = sin(pi*t)
                return chest(a+side*(.128*sin(pi*t)+.022*(2*u-1)*v),h+.194*(t-.5),.004)
            coat.grid(1,6,leaf,0xf4d8c3)
            def bud(u,t,k):
                return chest(a+side*(.071*t+.031*(2*u-1)*sin(pi*t)),h-.041+.083*t,.005)
            coat.grid(1,4,bud,0xfadecc)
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


branch(emb,lambda x,y,p:chest(x*1.86,y,p+.006),.253,.652,1.21)
branch(emb,lambda x,y,p:chest(x*1.86,y,p+.006),.315,.971,.65,-1)
tube(emb,lambda t:chest(t*tau,-.032,.008),.025,pink,54,6)
tube(emb,lambda t:chest(t*tau,.002,.006),.006,0xffaf95,48,4)


def frill(part,fn,repeats):
    # 부채마다 가운데 물방울 모양의 구멍을 실제로 비워 둔다.
    for j in range(repeats):
        def scallop(u,t,k):
            a = tau*u
            across, down = sin(a), cos(a)
            outer = .5/max(abs(across),abs(down))
            x = across*mix(.145,outer,t)
            y = .51+down*mix(.166,outer,t)
            return fn((j+.5+x)/repeats,y*(.89+.11*cos(tau*x)),.018*cos(tau*x)+.014*sin(2*tau*x))
        part.grid(16,3,scallop,lambda u,t:rgb(ivory).lerp(rgb(0xe0af9f),.35*sin(pi*t)**2))
        def picot(u,t,k):
            x = u-.5
            return fn((j+u)/repeats,(.89+.11*cos(tau*x))*(.968+.104*t+.032*sin(5*pi*u)*t),.018*cos(tau*x)+.014*sin(2*tau*x))
        part.grid(12,1,picot,ivory)


def collar_lace(u,t,pad):
    a = tau*(u-.5)
    x,y,z = stand(a,1)
    return x*(1+pad+.14*t),y+.078*t,z*(1+pad+.14*t)
frill(lace,collar_lace,16)


def skirt_shape(a,t,pad=0):
    fold = .052*cos(12*a+.65*t)*t+.014*sin(22*a-2*t)*t
    r = .507+.739*t**1.26+fold+pad
    return r*sin(a),.087-1.95*t,(.732*r+.017)*cos(a)


def lining(u,t,k):
    return skirt_shape(tau*u,t*(.977+.025*cos(10*tau*u)))


skirt.grid(100,10,lining,lambda u,t:rgb(0xc8637b)*(.92+.076*cos(12*tau*u)),True)
for j in range(10):
    def panel(u,t,k=None,pad=0):
        v = 2*u-1
        a = tau*j/10+v*(.349+.031*t)
        end = .99-.239*(1-sqrt(max(0,1-v*v)))-.053*(j%2)
        f = end*t
        return skirt_shape(a,f,pad+.016+.061*t*(1-.55*v*v)+.032*t*(1-j%2))
    def dye(u,t):
        return rgb(0xf196a3 if j%2==0 else 0xda778b)*(.82+.09*sin(pi*u)+.085*cos(12*(tau*j/10+(2*u-1)*.37)+.65*t))
    skirt.grid(16,9,panel,dye,True)
    tube(skirt,lambda t:panel(t,1,pad=.005),.017,0xffbebd,20,4)
    for q in [0,1]:
        tube(skirt,lambda t:panel(q,t,pad=.004),.012,0xffb4b6,9,4)
    branch(emb,lambda x,y,p:panel(.5+x*.95,.797-.71*y,pad=.022+p),0,0,1.04 if not j else .86,1 if j%4 else -1)


def petticoat(u,t,pad):
    return skirt_shape(tau*u,.95+.152*t,pad-.026-.118*t)
frill(lace,petticoat,34)
loft(skirt,[(-1.73,1.118,.808),(-1.79,1.127,.821),(-1.81,.001,.001)],0xf4c5c1,60)


# 등허리 매듭에서 길게 늘어지는 두 갈래 리본
for s in (-1,1):
    def loop(u,t,k):
        v = 2*u-1
        return s*(.042+.45*t-.048*v**4*t),.484+v*(.079+.11*sin(1.94*t)), -.39-.086*sin(pi*t)-.031*cos(6*v)*(.9-t)+.035*v*v
    bow.grid(12,9,loop,lambda u,t:rgb(pink)*(.91+.091*cos(12*u)),s<0)
    def sash(u,t,k=None,pad=0):
        v = 2*u-1
        x = .058+.24*t+v*(.071+.15*t)
        y = .427-1.523*t+.125*v*t**3
        z = -.442-.341*t**1.45-.025*sin(pi*t)-.027*cos(v*3)*sin(pi*t)-pad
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

# 허벅지와 종아리만 늘려 발목과 구두의 단면을 지킨다.
legs.points = [(x,y,z-.392*smooth((-z-.89)/1.94)) for x,y,z in legs.points]
for part in [skirt,legs,bow,lace,emb]:
    part.finish(.61)

# 양쪽 소매는 같은 스킨을 쓴다. 작은 손에 맞춰 손목에서부터 원본 손만 줄인다.
arm = Part('Sleeve')
human.upper,human.fore = 1.035,1.102
human.wrist = human.upper+human.fore
base_hand = human.hand


def small_hand(*args):
    x,y,z = base_hand(*args)
    bend = smooth((-y-human.wrist)/.31)
    return .862*x-.092*bend,(y+human.wrist)*.813-human.wrist,.852*z


human.hand = small_hand
rings = [(-.161,.006),(-.152,.091),(-.118,.152),(-.071,.185),(.04,.197),(.21,.195),
         (.445,.201),(.687,.214),(.787,.223),(.864,.226),(.94,.227),(1.063,.228),
         (1.267,.252),(1.45,.286),(1.553,.311),(1.565,.316),(1.609,.321),(1.625,.319),
         (1.624,.291),(1.488,.261),(1.486,.119),(1.813,.103)]


rings = [(h*human.wrist/1.802,r*(1.08-.31*smooth((h-.16)/1.32))) for h,r in rings]


def cuff(a,h,pad=0):
    i = next((j for j in range(17) if h<=rings[j+1][0]),16)
    a0,r0 = rings[i]
    a1,r1 = rings[i+1]
    r = mix(r0,r1,(h-a0)/(a1-a0))+pad
    return r*sin(a),-h,r*cos(a)


def sleeve(u,t,k):
    h,r = rings[round(t*(len(rings)-1))]
    r += .009*sin(7*tau*u+h*2)*g(h-.45,.62)+.009*sin(6*tau*u-3*h)*g(h-1.46,.55)
    r += .019*cos(21*h+3*sin(tau*u))*g(h-1.04,.257)
    return r*sin(tau*u),-h,r*cos(tau*u)


def sleeve_dye(u,t):
    j = round(t*(len(rings)-1))
    if j>=18:
        return 0xffd5be if j>19 else 0xbf8071
    if j in (15,16,17):
        return pink
    return rgb(cream)*(.955+.04*cos(6*tau*u-3*rings[j][0]))


arm.grid(28,len(rings)-1,sleeve,sleeve_dye,True)
branch(arm,lambda x,y,p:cuff(x*4.2,1.573-y,p+.01),0,0,.86)
tube(arm,lambda t:cuff(t*tau,1.823,.008),.009,0xd48b57,30,5)
frill(arm,lambda u,t,p:cuff(tau*u,1.884+.178*t,-.044+p),12)
human.rig_arm(arm,lambda x,y,z:rgb(0xffdbca).lerp(rgb(0xf48e84),.49*smooth((human.hand_space(x,y,z)[0]-104)/86)),
              shoulder_start=-.123,shoulder_span=.414,elbow_span=.298)

# 어깨와 깃은 목 쪽으로 당기고 옷단은 허리에 고정한다.
for name in ('Jacket','Trim','Lace','Embroidery'):
    for v in scene.objects[name].data.vertices:
        v.co.z += .114*smooth(v.co.z/1.22)*(1-smooth((v.co.z-1.72)/.39))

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
