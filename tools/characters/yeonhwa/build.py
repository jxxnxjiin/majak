import sys
from pathlib import Path
from math import sin, cos, pi, tau
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from shared.human import (
    BVHTree, Part, bed, export, g, hand_space, head, make_eyes, make_face, mix,
    rgb, rig_arm, sculpt, smooth,
)

out = Path(__file__).resolve().parents[3] / 'public/3d/characters/figures/yeonhwa/yeonhwa.glb'


def skin(x, y, z):
    a, h = abs(x), z-1534
    c = rgb(0xffd5b6)
    for color, amount in [
        (0xb56351, .3*smooth((a-48)/28)+.22*smooth((y+85)/48)),
        (0xae5250, .44*smooth((h-13)/38)),
        (0xff786e, .62*g(a-43, 24)*g(h+24, 13)),
        (0xaa4351, .51*g(a-39, 22)*g(h-4, 12)),
        (0xffefd3, .41*g(a-34, 14)*g(h+10, 4)),
        (0xf67c69, .41*g(a, 14)*g(h+35, 10)),
        (0x953c40, .52*g(a-10, 5)*g(h+41, 3)),
        (0xaf5250, .33*g(a, 13)*g(h+81, 4)),
        (0xea7e6b, .28*g(a, 23)*g(h+68, 11)),
    ]:
        c = c.lerp(rgb(color), amount)
    if y < -124:
        line = -67-.003*a*a+.75*g(a-8, 4)
        w = (6.8 if h > line else 8.7)*max(.1, 1-(a/27)**2)
        c = c.lerp(rgb(0xe35357), smooth((w+1-abs(h-line))/3)*smooth((21-a)/9))
        c = c.lerp(rgb(0x7c142b), .49*g(h-line, 1.64)*smooth((20-a)/9))
    return c


def shape(x, y, z, mood):
    return sculpt(x, y, z, mood, smile_scale=.53, curl=1.4+.65*smooth(x/22), cheek=1.25)


# 귀와 이마가 드러나므로 원본을 넓게 남긴다.
face = make_face(lambda x,y,z: 1413 < z < 1594 and y < -4, shape, skin, 0xffbc9f)
# 넓은 범위에서 볼과 턱의 음영을 고르게 한다.
neighbors = [set() for _ in face.points]
for polygon in face.faces:
    for i in polygon:
        neighbors[i].update(polygon)
weights = {}
for i,(x,y,z) in enumerate(face.points):
    a,h,d = abs(x)/.00606,z/.00603,52-y/.00555
    jaw = g(h+61,41)*smooth((a-14)/25)*smooth((d-51)/34)
    mouth = g(h+67,12)*smooth((a-8)/12)*smooth((d-114)/22)
    if neighbors[i] and max(jaw,mouth)>.025:
        weights[i] = min(.64, .58*jaw+.39*mouth)
for pts in [face.points,*face.shapes.values()]:
    for _ in range(7):
        old = list(map(Vector,pts))
        for i,w in weights.items():
            avg = sum((old[j] for j in neighbors[i]), Vector())/len(neighbors[i])
            pts[i] = old[i].lerp(avg,w)

surfaces = {key: BVHTree.FromPolygons(pts, face.faces)
            for key, pts in dict(rest=face.points, **face.shapes).items()}


def depth(x, h, k):
    p = surfaces[k].ray_cast((x*.00606, -1, h*.00603), (0,1,0))[0]
    return 52-p.y/.00555


# 볼을 따라가는 눈 밑 점
def mole(u, t, k):
    x, h = 45+1.42*t*sin(tau*u), -16+1.42*t*cos(tau*u)
    return head(x, h, depth(x,h,k)+.42)


face.grid(14, 1, mole, 0x37131e)


def lips(u, t, k):
    v = u*2-1
    q = 1-v*v
    x = v*{'rest': 22.5, 'happy': 26, 'sad': 18}[k]
    h = {'rest': -66.6+6.3*v*v+1.1*v, 'happy': -64.9+7.85*v*v+.83*v,
         'sad': -64.8-6.9*v*v}[k]+.78*g(abs(v)-.32,.17)*q
    gap = 3.85*q if k == 'happy' else 0
    if section == 'line':
        h += (.73-1.5*t)*q**.5-gap*t
        lift = .65
    elif section == 'teeth':
        h -= gap*(.04+.73*t)
        lift = .93 if gap else -6
    else:
        h += q**.75*(.48+t*(4.05+1.66*g(abs(v)-.31,.18)) if section == 'upper' else -.54-t*5.7)
        if section == 'lower':
            h -= gap
        lift = (1.12*sin(pi*t)-1.15*t*t)*q
    # 입꼬리도 볼의 깊이에 맞춘다.
    d = max(150-13.7*v*v, depth(x,h,k)+.83)
    return head(x, h, d+lift)


def rouge(u,t):
    if section == 'teeth':
        return rgb(0xfff7eb).lerp(rgb(0xbc7970),.65*(2*u-1)**4)
    if section == 'line':
        return 0x580e24
    if section == 'upper':
        return rgb(0x920b25).lerp(rgb(0xe33942), t)
    c = rgb(0xa60c28).lerp(rgb(0xff7967), sin(t*2.22))
    return c.lerp(rgb(0xffe6c4), .78*g(u-.42,.105)*g(t-.51,.15))


for section in ['upper', 'lower', 'line', 'teeth']:
    face.grid(40, 6 if section in ('upper','lower') else 2, lips, rouge, section!='upper')
face.shorten()
face.finish()


def lid(s, u, t, k, offset=0, pad=0):
    x = 14.4+37.6*u # 가늘고 길게
    q = sin(pi*u)**.82
    line = -2.6+5.1*u + (3.9-9*u if k == 'sad' else 0)
    low = line-q*{'happy': 2.2, 'sad': 3.4}.get(k, 3.95)
    high = line+q*{'happy': 4.6, 'sad': 4}.get(k, 4.9)*(1.1-.2*u)
    if k == 'blink':
        high = low = line-3.65*q
    h = mix(low, high, t)+offset
    return head(s*x, h, bed(x,h)+.7+q*(.65+1.72*sin(pi*t))+pad)


def brow(s, u, t, k):
    x = 13+42*u
    h = 15.3+1.5*(1-u)+6.4*sin(2.52*u)-6*u**5 + s*1.24*sin(pi*u)
    h += (t-.5)*(4.1-3*u)*smooth((1-u)*6)*smooth(.28+u*13)
    h += (k=='happy')*(2.6*sin(pi*u)+1)+(k=='sad')*(9-16*u)
    return head(s*x, h, max(144.8-.007*x*x, depth(s*x,h,'rest')+.62))


make_eyes(lid, brow, 0xffd5b6, wing=.237, lift=27, weight=4.05)

# 장식과 옷은 게임 좌표로 만든다.
hair, pins, flowers = Part('Hair'), Part('Pins'), Part('Flowers')
gold, pearl, jade = 0xffc259, 0xffe6a4, 0x31d6b2
red, wine, black = 0xd31833, 0x750e26, 0x25172c


def oval(part, center, radii, color, n=10, m=6):
    def point(u,t,k):
        a, b = tau*u, pi*t
        return Vector(center)+Vector((radii[0]*sin(a)*sin(b), radii[1]*cos(b), radii[2]*cos(a)*sin(b)))
    part.grid(n, m, point, color, True)


def tube(part, path, r, color, n=16, m=5):
    axis = Vector((0,0,1))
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
    cross = p = None
    part.grid(m, n, point, color)


def silk(u,t):
    grain = .46+.29*cos(71*u)+.16*sin(43*u)+.09*sin(113*u)
    shine = g(t-.46+.045*cos(9*u)+.02*sin(26*u),.114)
    return rgb(0x09081a).lerp(rgb(0x2a1c2d), grain).lerp(rgb(0x865161), shine*(.13+.36*grain))


def cap(u,t,k):
    a = tau*(u-.5)
    end = 1.132+.65*smooth((abs(a)-.32)/.92)+.79*smooth((abs(a)-1.48)/.88)+.044*sin(a*8)-.24*g(abs(a)-1.68,.21)
    b = end*t
    a += .19*sin(2*a)*sin(pi*t)
    r = sin(b)*(1+.008*cos(38*a))*(1-.06*smooth((b-1.46)/.31)*g(abs(a)-1.66,.34))
    return .508*r*sin(a), .074+.641*cos(b), -.046+.604*r*cos(a)+.112*smooth((b-2.17)/.5)


hair.grid(96, 20, cap, lambda u,t: silk(tau*u,t)*.89, True)


def spline(points,t):
    v = t*(len(points)-1)
    i = min(len(points)-2,int(v))
    v -= i
    a,b,c,d = [Vector(points[max(0,min(len(points)-1,j))]) for j in range(i-1,i+3)]
    return b+(c-b)*smooth(v)+.5*v*(1-v)*((1-v)*(c-a)-v*(d-b))


def lock(points, width, thickness, n=12):
    def point(u,t,k):
        a = tau*u
        tangent = (spline(points,min(1,t+.002))-spline(points,max(0,t-.002))).normalized()
        side = tangent.cross(Vector((0,0,1))).normalized()
        normal = side.cross(tangent)
        w = sin(pi*(.065+.935*t))**.64*(1-.25*t)
        return spline(points,t)+w*(width*sin(a)*side+thickness*cos(a)*normal)
    hair.grid(n, 22, point, lambda u,t: silk(u,t)*(.85+.17*cos(4*pi*u)))


# 가르마에서 이마를 가로질러 귀 뒤로 넘긴다.
lock([(-.17,.46,.357),(-.07,.519,.454),(.127,.423,.531),(.326,.29,.425),(.45,.16,.245),(.459,-.05,.114)],.156,.07,18)
lock([(-.145,.467,.413),(-.127,.355,.519),(.015,.278,.56),(.152,.214,.54),(.281,.162,.45)],.076,.035)
lock([(-.142,.416,.468),(-.118,.304,.566),(-.027,.212,.578),(.072,.158,.557)],.016,.01,6)
lock([(-.05,.567,.31),(-.223,.446,.443),(-.339,.304,.417),(-.445,.137,.288),(-.478,-.069,.14)],.129,.064,16)
lock([(-.128,.448,.437),(-.204,.326,.52),(-.266,.195,.496),(-.387,.089,.355)],.062,.028)
lock([(-.137,.412,.47),(-.178,.306,.547),(-.2,.218,.532),(-.282,.126,.467)],.016,.01,6)

lock([(-.124,.489,.453),(-.206,.346,.511),(-.223,.238,.539),(-.257,.162,.49),(-.315,.098,.44)],.009,.008,6)
lock([(-.119,.453,.487),(-.041,.341,.58),(.112,.29,.576),(.271,.247,.497),(.393,.141,.356)],.012,.009,6)

for s in [-1,1]:
    def mirror(path):
        return [(s*x,y,z) for x,y,z in path]
    lock(mirror([(.25,.51,.338),(.407,.33,.332),(.449,.139,.269),(.431,-.103,.258),(.381,-.289,.309),(.403,-.461,.271),(.339,-.61,.315)]),.053,.044)
    lock(mirror([(.34,.357,.364),(.393,.215,.361),(.42,.065,.333),(.384,-.116,.336),(.424,-.317,.331)]),.03,.023,8)
    lock(mirror([(.41,.302,.245),(.469,.122,.168),(.472,-.088,.216),(.428,-.236,.242),(.459,-.328,.185)]),.022,.017,8)
    lock(mirror([(.404,.241,.356),(.444,.107,.292),(.428,-.127,.277),(.397,-.296,.281),(.423,-.507,.279)]),.009,.008,5)

    lock(mirror([(.362,.336,.334),(.434,.169,.302),(.416,.019,.321),(.382,-.104,.341),(.39,-.249,.334)]),.01,.007,6)
    # 머릿결이 꼬여 들어가는 만두머리
    def bun(u,t,k):
        a = tau*u+2.8*t
        r = sin(pi*t)*(.26+.014*cos(10*tau*u))
        x, y = r*sin(a), .277*cos(pi*t)
        return s*(.546+.8*x+.6*y), .49+.8*y-.6*x, -.132+r*cos(a)
    hair.grid(60, 18, bun, lambda u,t: silk(u*2,t)*(.83+.21*cos(10*tau*u)), s>0)
    for i in range(3):
        def tie(t):
            x, y = (.242+i*.009)*sin(tau*t), -.158+.029*i
            return s*(.546+.8*x+.6*y), .49+.8*y-.6*x, -.132+(.242+.009*i)*cos(tau*t)
        tube(pins if i!=1 else flowers, tie, .011 if i!=1 else .027, gold if i!=1 else red, 26)
    for i in range(2):
        def stick(t):
            return s*(.409+(.402+i*.063)*t), .324+(.359-i*.164)*t, .084+.066*i
        tube(pins,stick,.012-i*.003, gold if i==0 else pearl, 3, 7)
        oval(pins,stick(1),(.036,.034,.032),pearl if i==0 else jade)
    # 꽃잎 가장자리를 금실로 두른다.
    for cx,cy,cz,r in [(.586,.394,.233,.14),(.736,.314,.172,.082)]:
        for i in range(5):
            def petal(u,t,k):
                a = tau*i/5+.29*s
                w = r*.376*sin(pi*t)**.55*(u*2-1)
                h = r*(.075+t*.94-.058*cos(pi*u*2)*t**4)
                return s*(cx+w*cos(a)+h*sin(a)),cy+h*cos(a)-w*sin(a),cz+r*(.32*t*t+.16*(2*u-1)**2-.18*t)
            def dye(u,t):
                c = rgb(wine).lerp(rgb(0xff3641),.78*sin(pi*t)+.2)
                return rgb(gold) if u in (0,1) or t==1 else c
            flowers.grid(6,6,petal,dye)
        oval(pins,(s*cx,cy,cz+.019),(r*.248,r*.248,r*.215), gold)
        oval(pins,(s*cx,cy,cz+.042),(r*.126,r*.126,r*.127), pearl, 8,4)
    for j in range(2):
        x, y = s*(.727+.04*j),.13-.117*j
        tube(pins,lambda t:(mix(s*.73,x,t),mix(.29,y,t),.17),.005,gold,3)
        for dy,c in [(0,gold),(-.037,jade),(-.077,pearl)]:
            oval(pins,(x,y+dy,.17),(.02,.03 if c==jade else .018,.02),c,8,4)
        for i in range(-2,3):
            tube(flowers,lambda t:(x+i*(.005+.008*t),y-.088-(.184-.01*abs(i))*t,.17+.005*cos(i)),lambda t:.007-.004*t,red if i%2 else 0xff4743,4,4)
    x = s*.475
    tube(pins,lambda t:(x,-.214-.158*t,.012),.005,pearl,4)
    for y,r,c in [(-.221,.031,gold),(-.334,.018,gold),(-.399,.03,jade),(-.459,.011,pearl)]:
        oval(pins,(x,y,.012),(r,r*1.97 if c==jade else r,r),c)
    oval(pins,(x,-.221,.035),(.021,.021,.018),jade)

# 가는 결을 촘촘하게 나눈다.
hair.uv = [(u*2.16,t) for u,t in hair.uv]
hair.finish(.43,.09)
pins.finish(.26,.48)
flowers.finish(.38,.12)

# 어깨 윗선은 평평하게, 주름은 소매 끝에 모은다.
arm = Part('Sleeve')
skin_tone = 0xffc19f
rings = [
    (-.218,.001,red),(-.217,.125,red),(-.212,.175,red),(-.194,.209,red),
    (-.153,.238,red),(-.087,.27,red),(.02,.28,red),(.12,.277,red),
    (.24,.27,red),(.342,.267,red),(.406,.252,red),(.44,.218,wine),
    (.443,.232,gold),(.463,.23,gold),(.475,.224,black),(.551,.207,black),
    (.557,.21,gold),(.569,.21,gold),(.577,.204,black),(.61,.2,black),
    (.617,.202,gold),(.639,.2,gold),(.642,.155,wine),(.641,.146,skin_tone),
    (.72,.15,skin_tone),(.89,.146,skin_tone),(1.06,.137,skin_tone),
    (1.19,.135,skin_tone),(1.26,.14,skin_tone),(1.3,.142,skin_tone),(1.34,.143,skin_tone),
    (1.39,.144,skin_tone),(1.435,.145,skin_tone),(1.47,.146,skin_tone),(1.51,.147,skin_tone),
    (1.57,.15,skin_tone),(1.64,.154,skin_tone),(1.66,.149,skin_tone),
    (1.661,.158,wine),(1.67,.174,gold),(1.697,.174,gold),(1.702,.17,black),
    (1.758,.175,black),(1.764,.178,gold),(1.782,.178,gold),(1.787,.174,wine),
    (1.81,.175,red),(1.94,.172,red),(2.09,.162,wine),(2.26,.146,red),
    (2.44,.128,wine),(2.571,.122,red),(2.58,.127,gold),(2.596,.129,gold),
    (2.603,.126,black),(2.645,.125,black),(2.652,.13,red),(2.71,.132,red),
    (2.72,.126,black),(2.762,.127,black),(2.77,.13,gold),(2.795,.128,gold),
    (2.804,.116,black),(2.817,.077,black)
]


def sleeve(u,t,k):
    h,r,c = rings[round(t*(len(rings)-1))]
    a = tau*u
    r += .014*g(h-.298,.176)*sin(8*a+3*h)
    return r*sin(a)+.037*g(h-.067,.17),-h,r*cos(a)*(1+.16*g(h,.38))


def satin(u,t):
    h,r,c = rings[round(t*(len(rings)-1))]
    if h < .44:
        return rgb(c)*(.9+.105*sin(8*tau*u+3*h))
    if 1.8 < h < 2.58:
        return rgb(c)*(.92+.08*cos(6*tau*u))
    return c


arm.grid(32,len(rings)-1,sleeve,satin,True)
for i in range(8):
    def seam(t):
        h = mix(-.137,.434,t)
        a = (tau*i-3*h)/8
        j = next(j for j in range(11) if h<=rings[j+1][0])
        start,r,c = rings[j]
        end,other,c = rings[j+1]
        r = mix(r,other,(h-start)/(end-start))+.004
        return r*sin(a)+.037*g(h-.067,.17),-h,r*cos(a)*(1+.16*g(h,.38))
    tube(arm,seam,.006,gold if i%2 else wine,14,4)
for i in range(3):
    def cord(t):
        a = t*tau
        h = 1.81+.143*i+.143*t
        r = .177-.077*(h-1.92)
        return r*sin(a),-h,r*cos(a)
    tube(arm,cord,.017,black if i%2==0 else 0xff4537,24)
for i in range(6):
    def fillet(t):
        a = i*tau/6+.29*t
        h = mix(1.795,2.57,t)
        r = .177-.052*smooth(t)+.009*smooth((2.26-h)/.12)
        return r*sin(a),-h,r*cos(a)
    tube(arm,fillet,lambda t:.009*sin(pi*t)**.35,gold,10,4)


def fingers(x,y,z):
    l,_,_ = hand_space(x,y,z)
    return rgb(0xffcfaf).lerp(rgb(0xd56a62), .42*smooth((l-122)/56)+.15*g(l-90,8))


# 맨팔은 소매보다 좁게 섞어 팔꿈치 안쪽을 받친다.
rig_arm(arm, fingers, shoulder_start=-.32, shoulder_span=.585,
        elbow_span=.205, elbow_weight=lambda t: min(1, max(0, t)))

# 몸통과 세운 깃, 곡선 섶과 매듭
jacket, trim, collar = Part('Jacket'), Part('Trim'), Part('Collar')
rows = [
    (-1.42,.746,.45),(-.78,.676,.435),(-.24,.604,.395),
    (.12,.621,.411),(.39,.681,.463),(.68,.73,.508),(.9,.76,.48),
    (1.13,.782,.408),(1.32,.796,.348),(1.443,.801,.302),
    (1.516,.777,.265),(1.552,.675,.241),(1.565,.408,.216),(1.576,.215,.19)
]


def chest(a,y,pad=0):
    i = next((j for j in range(len(rows)-1) if y<=rows[j+1][0]),len(rows)-2)
    h,w,d = rows[i]
    h1,w1,d1 = rows[i+1]
    t = (y-h)/(h1-h)
    fold = .006*g(y-.14,.26)*sin(38*y+4*sin(a*4))
    return (mix(w,w1,t)+pad+fold)*sin(a),y,(mix(d,d1,t)+pad+fold)*cos(a)


def edge(y):
    return .04+1.31*smooth((1.527-y)/1.077)


for i in range(2):
    def panel(u,t,k):
        f = t*(len(rows)-1)
        j = min(len(rows)-2,int(f))
        y = mix(rows[j][0],rows[j+1][0],f-j)
        a = mix(edge(y),tau-1.65,u) if i else mix(-1.65,edge(y),u)
        return chest(a,y)
    jacket.grid(36,26,panel,lambda u,t: rgb(black if i else 0xb1112b)*(.96+.04*cos(27*u+11*t)))


for off,r,c in [(0,.043,wine),(-.057,.01,pearl),(.061,.012,gold)]:
    def welt(t):
        y = mix(-.77,1.565,t)
        return chest(edge(y)+off,y,.016)
    tube(trim,welt,r,c,42,6)
for s in (-1,1):
    tube(trim,lambda t: chest(s*(1.22-.39*g(t-.32,.37)),mix(-.88,1.31,t),.008),.009,gold,32)


def stand(a,t):
    front = g(a,.49)
    return (.202+.107*(1-t)**2)*sin(a), 1.563+.186*t-.058*front*t, .014+(.202+.058*(1-t)**2)*cos(a)


collar.grid(48,6,lambda u,t,k:stand((u-.5)*tau,t),red)
collar.grid(48,2,lambda u,t,k:Vector(stand((u-.5)*tau,0)).lerp(
    Vector(chest((u-.5)*tau,1.526)), .24*t), wine)
for q in [0,1]:
    tube(trim,lambda t:stand((t-.5)*tau,q),.013,gold,48)
for s in [-1,1]:
    tube(trim,lambda t:stand(s*(.01+.19*t*t),t),.008,pearl,8)


def neck(u,t,k):
    a = tau*u
    r = .161+.101*t**3+.032*(1-t)**4
    return r*sin(a),1.54+.593*t,r*cos(a)+.024*t


collar.grid(36,12,neck,lambda u,t:rgb(0xffc8a5).lerp(rgb(0xad5a4d),.48*smooth((t-.24)/.59)))
for y in [1.575,1.343,1.134,.927]:
    a = 0 if y>1.56 else edge(y)
    def frog(offset,dy,pad):
        if y>1.56:
            return offset*.68,y+.013+dy,.277+pad-.94*offset**2
        return chest(a+offset,y+dy,.058+pad)
    for s in [-1,1]:
        def loop(t):
            return frog(s*(.02+.148*sin(pi*t)),.026*sin(tau*t),.009*cos(tau*t))
        tube(trim,loop,.01,pearl,14)
    p = Vector(frog(0,0,.011))
    oval(trim,p,(.042,.042,.034),gold)
    oval(trim,p+Vector((0,0,.027)),(.031,.036,.026),jade)

# 꽃가지와 금사 자수
def stitch(a,y):
    return chest(a,y,.011)


for j in range(3):
    tube(trim,lambda t:stitch(-1.26+.961*t,.699+.059*j+.118*sin(pi*t)-.385*t),.005,gold,23,4)
tube(trim,lambda t:stitch(-1.26+1.1*t,1.188-.728*t+.116*sin(5*t)),.008,gold,28)
for a,y,r in [(-.49,.86,.146),(-.914,1.071,.108),(-.622,1.206,.065),(-.354,.569,.073)]:
    for i in range(5):
        def petal(t):
            b = tau*i/5+.42*sin(tau*t)+.17
            return stitch(a+1.48*r*sin(b)*sin(pi*t),y+r*cos(b)*sin(pi*t))
        tube(trim,petal,.006,pearl,10,4)
    oval(trim,stitch(a,y),(.026,.026,.022),gold,8,4)

jacket.finish(.52,.11)
trim.finish(.32,.45)
collar.finish(.62)
export(out)
