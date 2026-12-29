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
    return .612*f, .612*f, .101*smooth((-y-.065)/.46)


def depth(x,y,k='rest'):
    w,d,z = profile(y)
    cheek = g(abs(x)-.342,.177)*g(y+.237,.119)
    nose = g(x,.039)*g(y+.209,.032)
    return z+d*sqrt(max(0,1-(x/max(.001,w))**2))+.017*cheek+.026*nose+.009*(k=='happy')*cheek


def headpoint(u,t,k):
    a = (u-.5)*pi*1.22
    y = .045-.575*cos(pi*t)
    w,d,z = profile(y)
    x = w*sin(a)
    return x,y,depth(x,y,k) if cos(a)>0 else z+d*cos(a)


def skin(u,t):
    x,y,z = headpoint(u,t,'rest')
    a = abs(x)
    c = rgb(0xffded5)
    for hue,f in [(0xe79a93,.58*smooth((a-.37)/.21)+.25*smooth((y+.025)/.11)),
                  (0xff696f,.72*g(a-.355,.147)*g(y+.25,.083)),
                  (0xf78577,.46*g(x,.075)*g(y+.226,.036)),
                  (0xe48479,.38*g(a-.26,.17)*g(y+.045,.085)),
                  (0xff958e,.29*g(x,.14)*g(y+.31,.037))]:
        c = c.lerp(rgb(hue),f)
    return c


face.grid(80,44,headpoint,skin)
for s in (-1,1):
    for j in range(7):
        def blush(u,t,k):
            x = s*(.265+j*.026+(t-.5)*.013+(u-.5)*.004*sin(pi*t))
            y = -.257+(t-.5)*(.038+.022*sin(pi*j/6))+.01*(j-3)/4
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
oval(face,(0,-.22,depth(0,-.22)-.001),(.006,.006,.004),0xba554a)
oval(face,(-.008,-.199,depth(-.008,-.199)+.002),(.014,.007,.005),0xfff5e7)
face.finish(.88)


for s in (-1,1):
    def eye(u,t,k,dy=0,dz=0):
        x = .086+.337*u
        q = sin(pi*u)**.59
        line = -.186+.041*u
        lo, hi = line-.066*q, line+.149*q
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
            eyes.uv.append((.5+(x-s*.239)/.247,.5+(y+.149)/.274))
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
            return x+s*(.018+.008*j)*t,y+.045*t*t+.007*t,z+.008*t
        ink.grid(2,5,lash,0x391b1a,s<0)
    ink.grid(32,1,lambda u,t,k:eye(u,0,k,-.006*t*sin(pi*u)*u,.003),0x9e5551,s>0)
    ink.grid(32,1,lambda u,t,k:eye(u,1,k,(.039+.005*t)*sin(pi*u),.002),0xc88774,s<0)

    def brow(u,t,k):
        x = .112+.286*u
        y = .093+.045*sin(pi*u)-.043*u+(t-.5)*.019*sin(pi*u)**.5
        y += .017*(k=='happy')+(k=='sad')*(.05-.135*u)
        return s*x,y,depth(x,y)+.005

    ink.grid(24,2,brow,0x734036,s<0)

ink.finish(.85)
eyes.finish()


# 머리카락은 정수리에서 턱으로 감기는 다발마다 결, 반사 띠, 끝의 그늘을 따로 둔다.
hair, ears, flower, bell = Part('Hair'), Part('Ears'), Part('Flowers'), Part('Bell')
brown, cocoa, honey = 0x8a5848, 0x542f2b, 0xe9a881


def silk(u,t,seed=0):
    f = .52+.16*sin(28*u+seed)+.08*cos(57*u)+.18*sin(pi*u)
    c = rgb(cocoa).lerp(rgb(brown),f)
    shine = g(t-.394-.027*sin(6*u+seed),.058)
    return c.lerp(rgb(honey),shine*(.36+.29*f)+.17*g(t-.83,.12))*(.88+.12*sin(pi*u))


def bob(a,t):
    b = 1.61*t
    r = sin(b)*(1+.087*smooth((t-.4)/.37))-.54*smooth((t-.715)/.34)
    return Vector((.777*r*sin(a), .049+.699*cos(b)-.636*t**2.41+.092*smooth((t-.9)/.1), -.046+.7*r*cos(a)))


def hood(u,t,k):
    a = (u-.5)*tau
    return bob(a,t*(.55+.45*smooth((abs(a)-.605)/.365)))


hair.grid(80,24,hood,lambda u,t:silk(u,t)*.77,True)


def strand(points,w,d,seed=0,n=10,m=20):
    def point(u,t,k):
        a = tau*u
        tangent = (spline(points,min(1,t+.001))-spline(points,max(0,t-.001))).normalized()
        side = Vector((0,0,1)).cross(tangent).normalized()
        normal = tangent.cross(side)
        r = (sin(pi*t)**.53+.1)*(1-.97*smooth((t-.84)/.16))
        return spline(points,t)+r*(w*sin(a)*side+d*cos(a)*normal)
    hair.grid(n,m,point,lambda u,t:silk(u,t,seed))


for s in (-1,1):
    for j in range(4):
        strand([(s*x,y+.012*j,z+.014*j) for x,y,z in [
            (.303,.589,.283),(.538,.261,.454),(.568,-.098,.492),
            (.538,-.279,.486),(.463,-.341,.495),(.365,-.329,.501)]],
            .017-.004*j,.011-.002*j,3,5,18)
    for j in range(8):
        a = .089*j+.032
        def fine(t):
            b = t*(1.56-.135*(j/7)**2)
            return s*.679*sin(a+.011*sin(9*t+j))*sin(b),.044+.738*cos(b),.704*sin(b)*cos(a)
        tube(hair,fine,lambda t:.0022*sin(pi*t)**.48,0xbe8564 if j%3==2 else 0x683e35,16,3)
    for j in range(3):
        strand([(s*x,y+.025*j,z+.022*j) for x,y,z in [
            (.34,.57,.261),(.532,.277,.388),(.621,-.09,.352),
            (.564,-.302,.411),(.479,-.389,.456),(.362,-.345,.491)]],
            .026-.008*j,.024-.008*j,5,7,22)
    # 뒤쪽 바깥 다발은 목을 감싸며 안쪽으로 휜다.
    for j in range(9):
        def sweep(u,t,k):
            v = 2*u-1
            a = s*(.785+(j+.5)*.263+v*.174+.065*sin(t*5+j)*t)
            p = bob(a,t)
            r = .056*sin(pi*t)**.4*(1-v*v)+.045*smooth((t-.71)/.19)*(1-v*v)
            p += Vector((sin(a)*r, -.064*(1-v*v)*t+.027*sin(j*3.6)*t, cos(a)*r))
            return p
        hair.grid(8,24,sweep,lambda u,t:silk(u,t,j),s>0)
    for j in range(4):
        def bangs(u,t,k):
            v = 2*u-1
            a = s*((j+.46)*.179+v*.097+.021*sin(pi*t+j)*t)
            end = 1.567-.135*(j/3)**2+.014*sin(j*9+s)-.021*v*v
            r = sin(end*t)
            return (.662+.011*(1-v*v))*sin(a)*r,.044+.73*cos(end*t),(.687+.011*(1-v*v))*r*cos(a)
        hair.grid(10,22,bangs,lambda u,t:silk(u,t*.68,j+2),s>0)
    def mirror(points):
        return [(x*s,y,z) for x,y,z in points]
    strand(mirror([(.025,.76,0),(.308,.614,.28),(.495,.32,.406),(.54,-.026,.407),(.547,-.258,.407),(.453,-.378,.437),(.342,-.34,.483)]),.108,.099,s,14,26)
    strand(mirror([(.067,.747,0),(.355,.59,.235),(.57,.271,.304),(.688,-.156,.269),(.629,-.413,.234),(.529,-.518,.24),(.333,-.454,.28)]),.133,.114,2,14,28)
    strand(mirror([(.12,.729,.036),(.422,.531,.252),(.506,.201,.462),(.491,-.122,.472),(.445,-.24,.477),(.357,-.271,.536)]),.043,.043,4)
    strand(mirror([(.117,.732,.032),(.494,.503,.068),(.716,.106,.148),(.821,-.25,.125),(.723,-.447,.148),(.455,-.507,.19)]),.061,.084,6)
    for j in range(3):
        strand(mirror([(.04,.765,0),(.43,.559,.09),(.72,.125,.162),(.857+.03*j,-.182+.052*j,.15),(.8,-.402+.039*j,.18),(.61,-.48,.21)]),.008-j*.002,.008,1,5)
hair.finish(.54)


# 왼쪽 귀는 세우고 반대쪽은 연분홍 속털을 덮도록 앞으로 접는다.
for s in [-1]:
    def ear(u,t,k):
        v = 2*u-1
        w = .308*(1-t)**.76
        x = .45+.119*t+w*v+.094*sin(pi*t)
        y = .294+.781*t-.132*v*(1-t)
        z = .062+.033*(1-v*v)*(1-t)+.081*g(abs(v)-.83,.19)+.12*t
        return s*x,y,z

    def fur(u,t):
        v = abs(2*u-1)
        p = rgb(0xf79b96).lerp(rgb(0xffede1),.92*g(t-.34,.2)*(1-v))
        return p.lerp(rgb(brown),smooth((v-.66)/.23)+.5*smooth((t-.85)/.15)*(1-v))
    ears.grid(24,16,ear,fur,s<0)
    def rear(u,t,k):
        x,y,z = ear(u,t,k)
        return x,y,z-.342*sin(pi*u)**.59*(1-t)**.6
    ears.grid(16,12,rear,lambda u,t:silk(u,t),s>0)
    for j in range(9):
        def fluff(u,t,k):
            x,y,z = ear(.34+.048*j-.14*t+.091*(2*u-1)*(1-t),.29+.027*j+.09*t+.052*sin(j*7)*t,k)
            return x,y,z+.081
        ears.grid(2,4,fluff,lambda u,t:rgb(0xffe2d7).lerp(rgb(0xffc5b8),t),s<0)

# 접은 귀는 위쪽에서 속털까지 연결된 둥근 단면을 바깥으로 좁힌다.
def fold(u,t,k):
    a = tau*u
    r = (1-t)**.62*(1+.35*sin(pi*t))
    x = .328+.634*t
    y = .379+.155*sin(pi*t)+.019*t+.245*r*cos(a)
    z = .026+.136*t+.276*r*sin(a)
    return x,y,z

def fold_tone(u,t):
    v = cos(tau*u)
    return silk(u,t*.74).lerp(rgb(0xffb2a9),smooth((-.216-v)/.31)*smooth((t-.33)/.2))

ears.grid(36,20,fold,fold_tone)
for j in range(3):
    tube(ears,lambda t:fold(.095+.029*j+.025*sin(pi*t),t,'rest'),
        lambda t:.002*sin(pi*t),0xa96e53,16,4)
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
    # 두 겹의 부채꼴 레이스
    def hem(u,t,k):
        a = tau*repeats*u
        return fn(u,t*(.83-.17*cos(a)),.022*sin(2*a)+.019*cos(a))
    part.grid(repeats*8,4,hem,lambda u,t:rgb(ivory).lerp(rgb(0xe8bfae),.4*(1-t)+.24*cos(u*repeats*tau)))
    for j in range(repeats):
        def loop(t):
            a = tau*t
            return fn((j+.5+.29*sin(a))/repeats,.49+.34*cos(a),.018+.012*cos(a))
        tube(part,loop,.006,ivory,9,3)


def collar_lace(u,t,pad):
    a = tau*(u-.5)
    x,y,z = stand(a,1)
    return x*(1+pad),y+.095*t,z*(1+pad)
frill(lace,collar_lace,16)


def skirt_shape(a,t,pad=0):
    fold = .027*cos(16*a+.65*t)*t
    r = .432+.98*t**1.12+fold+pad
    return r*sin(a),.087-1.482*t,(.713*r+.022)*cos(a)


skirt.grid(96,10,lambda u,t,k:skirt_shape(tau*u,t),lambda u,t:rgb(0xd75c7e)*(.92+.076*cos(16*tau*u)),True)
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
    return skirt_shape(tau*u,.926+.166*t,pad-.054-.027*t)
frill(lace,petticoat,36)
loft(skirt,[(-1.346,1.34,.95),(-1.426,1.35,.961),(-1.438,.001,.001)],0xf4c5c1,60)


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
frill(arm,lambda u,t,p:cuff(tau*u,1.601+.135*t,-.049+p),12)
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
