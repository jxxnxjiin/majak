"""Blender 5.2, Human Base Meshes 1.4.1. 원본 파일은 저장하지 않는다."""
import bpy
from math import sin, cos, exp, pi, sqrt, tau, acos
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree

out = Path(__file__).resolve().parents[3] / 'public/3d/characters/figures/yoyo/yoyo.glb'
source = bpy.data.objects['GEO-body_female_realistic']
for obj in list(bpy.data.objects):
    if obj != source:
        bpy.data.objects.remove(obj, do_unlink=True)
source.location = (0, 0, 0)
source.hide_viewport = False
source.modifiers[0].levels = 1
for c in bpy.data.collections:
    c.hide_viewport = False
for c in bpy.context.view_layer.layer_collection.children:
    c.exclude = False
bpy.context.view_layer.update()
base = bpy.data.meshes.new_from_object(source.evaluated_get(bpy.context.evaluated_depsgraph_get()))
bpy.data.objects.remove(source, do_unlink=True)
scene = bpy.context.scene
moods = ['blink', 'happy', 'sad']


def smooth(t):
    t = max(0, min(1, t))
    return t*t*(3-2*t)


def g(x, w):
    return exp(-(x/w)**2)


def mix(a, b, t):
    return a + (b-a)*t


def rgb(color):
    return Vector(((color >> 16) / 255, (color >> 8 & 255) / 255, (color & 255) / 255))


def xyz(p):
    x, y, z = p
    return x, -z, y


class Part:
    def __init__(self, name, keys=()):
        self.name = name
        self.points = []
        self.faces = []
        self.colors = []
        self.shapes = {k: [] for k in keys}
        self.uv = []


    def add(self, fn, color):
        self.points.append(xyz(fn('rest')))
        self.colors.append(color if isinstance(color, Vector) else rgb(color))
        for k, ps in self.shapes.items():
            ps.append(xyz(fn(k)))

    def grid(self, n, m, fn, paint, reverse=False):
        for j in range(m+1):
            for i in range(n+1):
                a = len(self.points)
                u, t = i/n, j/m
                self.add(lambda k: fn(u, t, k), paint(u, t) if callable(paint) else paint)
                if self.name in ('Hair', 'Lock', 'Fall'):
                    self.uv.append((u*n*.12, t))
                if j < m and i < n:
                    f = [a, a+1, a+n+2, a+n+1]
                    self.faces.append(f[::-1] if reverse else f)

    def cut(self, keep, shape, paint):
        ids = {}
        for v in base.vertices:
            p = v.co * 1000
            if keep(*p):
                ids[v.index] = len(self.points)
                self.add(lambda k: shape(*p, k), paint(*p))
        for poly in base.polygons:
            if all(i in ids for i in poly.vertices):
                self.faces.append([ids[i] for i in poly.vertices])

    def shorten(self):
        # 눈 아래를 매끈하게 줄여 얼굴이 길어 보이지 않게 한다.
        for ps in [self.points, *self.shapes.values()]:
            ps[:] = [(x, y, z-.17*z*smooth(-z/.25)) for x, y, z in ps]

    def finish(self, rough=.65, metal=0):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.points, [], self.faces)
        obj = bpy.data.objects.new(self.name, mesh)
        scene.collection.objects.link(obj)
        mat = bpy.data.materials.new(self.name)
        mat.use_nodes = True
        shader = mat.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Roughness'].default_value = rough
        shader.inputs['Metallic'].default_value = metal
        mat.use_backface_culling = False
        mesh.materials.append(mat)
        layer = mesh.color_attributes.new(name='Tone', type='BYTE_COLOR', domain='POINT')
        for v, c in zip(layer.data, self.colors):
            v.color_srgb = (*c, 1)
        if self.uv:
            uv = mesh.uv_layers.new()
            for loop in mesh.loops:
                uv.data[loop.index].uv = self.uv[loop.vertex_index]
        for f in mesh.polygons:
            f.use_smooth = True
        if self.shapes:
            obj.shape_key_add(name='Basis')
            for key, pts in self.shapes.items():
                target = obj.shape_key_add(name=key, from_mix=False)
                for v, p in zip(target.data, pts):
                    v.co = p
        mesh.update()
        return obj


# 얼굴은 눈높이를 기준으로 mm 단위로 다듬는다.
def head(x, h, d):
    return x*.00606, h*.00603, (d-52)*.00555


def bed(x, h):
    return 132 - .20*(x-32) - .012*(x-32)**2 + .004*h*h


def sculpt(x, y, z, mood):
    h, d, a = z-1534, -y, abs(x)
    f = smooth((d-65)/47)
    # 원본 윤곽을 살리고 이마에서 턱까지 아주 완만하게만 모은다. 좁은 구간에서 깎으면 각이 진다.
    width = 1-.2*smooth((30-h)/150)
    # 목 뒤를 줄여 회전할 때 셔츠 깃 안에 남긴다.
    neck = smooth((92-d)/57)*smooth((-h-54)/58)
    width *= 1-.42*neck
    d = mix(d, 42+(d-40)*.53, neck)
    nose = g(h+34, 23)*g(a, 23)*f
    lip = g(h+68, 18)*g(a, 34)*f
    width *= 1-.45*nose-.18*lip
    d += -2.6*nose - 7.8*g(h+64, 25)*g(a, 34)*f - 6*g(h+6, 22)*g(a, 12)*f
    rise = 7.7*nose
    rise += 1*lip - 1.3*g(h+67, 26)*g(a, 27)*f + 3.1*g(a-22, 10)*g(h+68, 14)*f
    rise -= .32*(h+67)*g(h+67, 17)*g(a, 26)*f
    smile, sad = mood == 'happy', mood == 'sad'
    # 웃음은 넓게 당겨 볼에 접힌 자국이 남지 않게 한다. 한쪽 입꼬리를 더 올린다.
    corner = g(a-26, 21 if smile else 15)*g(h+68, 24 if smile else 17)*f
    rise += ((8.6+1.6*smooth((x+20)/40))*smile - 9*sad)*corner - 1.6*smile*lip
    width += (.34*smile-.08*sad)*corner
    d -= 2*smile*corner
    rise += smile*3.5*g(a-42, 23)*g(h+25, 16)*f
    # 눈두덩 둘레는 넓게 섞고 눈꺼풀에 닿는 부분만 매끈하게 한다.
    eye = smooth((31-abs(a-33))/14)*smooth((22-abs(h))/14)*smooth((d-107)/15)
    d = mix(d, bed(a, h), eye)
    # 콧방울의 깊은 홈을 완만하게 하고 코끝의 높이는 남긴다.
    tip = g(h+41, 9)*g(a, 18)*smooth((d-123)/20)
    d = mix(d, 147+13.4*g(a, 9)*g(h+33,10)+4*g(a-13,6), .63*tip)
    rise -= 2.8*g(h+40, 6)*g(a-9, 8)*f
    # 턱 아래 경계는 옷깃 속 목에 포갠다.
    end = smooth((-h-99)/19)*smooth((112-d)/25)
    return head(x*width*(1-.58*end), h+rise, mix(d,49,end))


def skin(x, y, z):
    a, h = abs(x), z-1534
    col = rgb(0xffe7e9)
    def tone(color, w):
        nonlocal col
        col = col.lerp(rgb(color), min(1, w))
    tone(0xc98a94, .22*smooth((a-48)/24)+.2*smooth((y+90)/40))
    tone(0x8c4f65, .46*smooth((h-7)/24))
    tone(0xf586a0, .46*g(a-43, 19)*g(h+23, 12))
    tone(0xae6377, .34*g(a-36, 21)*g(h-3, 12))
    tone(0xee8394, .31*g(a, 12)*g(h+35, 10))
    tone(0x873d52, .49*g(a-11, 5)*g(h+41, 3))
    tone(0xa36070, .35*g(a, 12)*g(h+81, 4))
    if y < -124:
        line = -67-.003*a*a+.75*g(a-8, 4)
        q = max(.1, 1-(a/26)**2)
        w = (6.6+1.2*g(a-7, 4)-.7*g(a, 3) if h>line else 8.6)*q
        tone(0xe57a8b, .29*g(h-line, 12)*g(a, 24))
        tone(0xd26975 if h > line else 0xeb8093, smooth((w+1-abs(h-line))/3)*smooth((27-a)/4))
        tone(0x53142c, .66*g(h-line, 1.94)*smooth((28-a)/4))
        tone(0xffc0b9, .56*g(h+73, 1.6)*g(x+4, 6))
    return col


face = Part('Face', ['happy', 'sad'])
face.cut(lambda x,y,z: 1413 < z < 1579 and y < -9 and abs(x)<72, sculpt, skin)
# 콧방울만 주변 점에 섞어 각진 음영을 푼다.
neighbors = [set() for _ in face.points]
for poly in face.faces:
    for i in poly:
        neighbors[i].update(poly)
weights = {}
for i,(x,y,z) in enumerate(face.points):
    a,h,d = abs(x)/.00606,z/.00603,52-y/.00555
    w = .68*g(h+34,14)*g(a,17)*smooth((d-125)/20)
    if w>.04 and neighbors[i]:
        weights[i] = w
for ps in [face.points,*face.shapes.values()]:
    for step in range(5):
        prev = list(map(Vector,ps))
        for i,w in weights.items():
            avg = sum((prev[j] for j in neighbors[i]),Vector())/len(neighbors[i])
            ps[i] = prev[i].lerp(avg,w)


# 코 주변 깊이를 표본 추출해 어두운 홈을 얕게 만든다.
surface = BVHTree.FromPolygons(face.points, face.faces)
depths = {}
for x in range(-18,19):
    for h in range(-46,-12):
        p = surface.ray_cast((x*.00606,-1,h*.00603),(0,1,0))[0]
        d = 52-p.y/.00555
        blend = g(abs(x)-5.4,4)*g(h+33,4.8)
        depths[x,h] = mix(d, max(d,156.2-.95*(h+31)**2/6-.43*abs(x)),blend)
for step in range(8):
    previous = depths.copy()
    for (x,h),d in previous.items():
        depths[x,h] = .25*sum(previous.get((x+dx,h+dy),d) for dx,dy in ((1,0),(-1,0),(0,-1),(0,1)))


def nasal_depth(x,h):
    i, j = int(x), int(h)-1
    row = [mix(depths[i,q],depths[i+1,q],x-i) for q in (j,j+1)]
    return mix(row[0],row[1],h-j)


def inset(a,h):
    return smooth((17-a)/6)*smooth((h+46)/8)*smooth((-h-14)/9)


for ps in [face.points,*face.shapes.values()]:
    for i,(x,y,z) in enumerate(ps):
        a, h, d = abs(x)/.00606,z/.00603,52-y/.00555
        weight = inset(a,h)*smooth((d-126)/15)
        if not weight:
            continue
        target = nasal_depth(a,h)
        d = mix(d, target, weight) - .82*g(a-5.3,3.8)*g(h+32,3.9)
        ps[i] = xyz(head(x/.00606,h,d))

# 콧방울 아래에 가느다란 그림자를 넣는다.
for s in [-1,1]:
    def cover(u,t,k):
        x, h = .7+10*u, -38+11*t
        return head(s*x,h,nasal_depth(x,h)+.46*sin(pi*u)*sin(pi*t)-.31)

    face.grid(13,12,cover,lambda u,t: rgb(0xffd2d0).lerp(rgb(0xd4888b),.67*g(t-.17,.24)*sin(pi*u)),s<0)

    def nostril(u,t,k):
        x = 3.3+6.2*u
        h = -34.6+.8*sin(pi*u)+.97*(t-.5)*sin(pi*u)**.53
        return head(s*x,h,nasal_depth(x,h)+.49)
    face.grid(15,2,nostril,0x853945,s<0)


# 입꼬리를 올릴 때 아랫입술과 치아 사이가 벌어진다.
grin = BVHTree.FromPolygons(face.shapes['happy'], face.faces)


def lips(u,t,k):
    v = 2*u-1
    q = 1-v*v
    x = v*{'rest': 19, 'happy':32.5, 'sad':17.2}[k]
    h = {'rest':-57.8+2.15*v*v+.68*v, 'happy':-59+15*abs(v)**1.8+2.4*v, 'sad':-57-6.6*v*v}[k]
    h += .59*g(abs(v)-.34,.18)*q - 9
    gap = 7.6*q if k=='happy' else 0
    d = 149.1 - (12.4 if k=='happy' else 12.1)*v*v + .85*q
    if section == 'line':
        h += (.65-(1.24+gap)*t)*q**.43
        d += .4
    elif section == 'teeth':
        h -= gap*(.02+.71*t)
        d += .61 if k=='happy' else -4
    else:
        top = section=='upper'
        h += q**.77*((.48+t*(3.52+1.18*g(abs(v)-.31,.18))) if top else (-.54-gap-t*4.66))
        d += q*(1.3*sin(pi*t)-1.5*t*t)
    if k=='happy':
        # 넓어진 입이 볼 속으로 묻히지 않게 웃는 얼굴 표면에 맞춘다.
        p = grin.ray_cast((x*.00606,-1,h*.00603),(0,1,0))[0]
        if p:
            d = mix(d, max(d, 52-p.y/.00555+.9), smooth((abs(v)-.2)/.4))
    return head(x,h,d)


for section in ['upper','lower','line','teeth']:
    def paint_lips(u,t):
        if section == 'teeth':
            return rgb(0xfff5ef).lerp(rgb(0xae7473),.58*(2*u-1)**4)
        if section == 'line':
            return 0x471127
        top = section=='upper'
        color = rgb(0x9a2542 if top else 0xb72b4a).lerp(rgb(0xed8392 if top else 0xff949e),t)
        return color.lerp(rgb(0xffded3),0 if top else .68*g(u-.41,.135)*g(t-.5,.14))
    face.grid(42, 6 if section in ('upper','lower') else 2, lips, paint_lips, section!='upper')
face.shorten()
face.finish()
ink = Part('Lids', moods)
eyes = Part('Eyes', moods)


def eyelid(u, t, k, offset=0, pad=0):
    x = 14.9 + 36.1*u
    q = max(0, sin(pi*u))**.79
    line = -2.4 + 4.2*u
    if k == 'sad':
        line += 3.1-7*u
    low = line-q*{'happy': 1.74, 'sad': 4.4}.get(k, 5.27)
    high = line+q*{'happy': 5, 'sad': 5.4}.get(k, 6.41)
    if k == 'blink':
        high = low = line-3.2*q
    h = mix(low, high, t) + offset
    d = bed(x, h) + .68 + q*(.63+1.71*sin(t*pi)) + pad
    return head(s*x, h, d)


for s in (-1, 1):
    def white(u,t,k):
        p = eyelid(u,t,k)
        if k == 'rest':
            eyes.uv.append((.5+(p[0]/.00615-s*31.7)/17.9, .5+(p[1]/.0061-.86)/17.9))
        return p
    eyes.grid(40, 10, white, lambda u,t: rgb(0xfff9f5).lerp(rgb(0x915770), .63*t**4+.36*(2*u-1)**4), s<0)
    for top in (0, 1):
        def rim(u,t,k):
            q = sin(pi*u)
            span = (8.6 if top else -5) * q**.55
            return eyelid(u,top,k,span*t, .54*q*sin(pi*t)-2.89*t*t)
        ink.grid(36, 7, rim, lambda u,t: rgb(0xc1818b if top else 0xe5969c).lerp(rgb(0xffe7e9), t**.36), (s<0)==bool(top))

    def liner(u,t,k):
        v = u*1.175
        wing = max(0,v-1)
        x,h,d = eyelid(min(1,v),1,k,0,.52)
        w = (.94+3.3*u**1.6)*smooth((1-u)*6)*smooth(u*9)
        return x+s*wing*.177, h+.0061*((t-.15)*w+wing*24), d-.00555*wing*20
    ink.grid(48, 3, liner, 0x060310, s<0)
    for j in range(5):
        def lash(u,t,k):
            x,h,d = eyelid(.68+.062*j+.028*u*(1-t),1,k,0,.8)
            return x+s*.022*t, h+.006+.021*t*t, d+.018*t
        ink.grid(2,5,lash,0x190f1c,s<0)
    ink.grid(32, 2, lambda u,t,k: eyelid(u,0,k,-t*(.32+1.1*u)*sin(pi*u),.35), 0x512333, s>0)
    ink.grid(32, 2, lambda u,t,k: eyelid(u,1,k,(3.3+.53*t)*sin(pi*u),.72), 0xa55a6a, s<0)

    def brow(u,t,k):
        x = 13+41*u
        h = 13.8+4.2*sin(2.68*u)-3.7*u**4
        h += (t-.5)*(3.8-2.7*u)*smooth((1-u)*6)*smooth(.23+u*14)
        h += (k=='happy')*(3.4*sin(pi*u)-.4) + (k=='sad')*(8-13*u)
        h += s*1.65*(1-u)
        return head(s*x, h, 144-.007*x*x+.8)
    ink.grid(32, 4, brow, lambda u,t: rgb(0x2b1929).lerp(rgb(0x9b6064), .6*g(u,.12)), s<0)

ink.shorten()
eyes.shorten()
ink.finish()
eyes.finish()

# 정수리에서 시작하는 결, 일자 앞머리와 층이 진 옆머리
hair = Part('Hair')
fall = Part('Fall')
pin = Part('Star')


def silk(a,h):
    grain = .46+.26*sin(73*a)+.19*sin(157*a)+.09*cos(241*a)
    shine = g(h-51+6*sin(5*a)+3*sin(27*a), 13)*(.73+.27*cos(5*a))
    return rgb(0x090919).lerp(rgb(0x232742), grain).lerp(rgb(0x788acf), shine*(.22+.49*grain))


def dome(a,h,extra=0):
    r = sqrt(max(0,1-(max(0,h-9)/118)**2))
    return head((90+extra)*r*sin(a), h, 47+(110+extra)*r*cos(a))


def cap(u,t,k):
    a = tau*(u-.5)
    h = 9+118*cos(t*(1.395+.78*smooth((abs(a)-.68)/.94)))
    return dome(a,h,.52*cos(a*52)-14*smooth((48-h)/83)*smooth((abs(a)-.87)/.8))


hair.grid(104, 18, cap, lambda u,t: silk(tau*(u-.5),cap(u,t,None)[1]/.0061), True)
cuts = [-.85,-.68,-.58,-.39,-.30,-.11,.02,.095,.29,.46,.56,.71,.85]
for i,(a,b) in enumerate(zip(cuts,cuts[1:])):
    def fringe(u,t,k):
        angle = mix(a-.009,b+.009,u)+.021*sin(pi*t+i*.46)*t-(u-.5)*.018*t**14
        end = 24.8-2.0*abs(angle)+.85*cos(i*4)+.64*sin(4*u+2*i)
        h = 9+118*cos(mix(.19,acos((end-9)/118),t))
        return dome(angle,h,(2.3+.86*sin(pi*u)+.73*cos(i*2)+.55*cos(12*u))*t**.56)
    hair.grid(8,17,fringe,lambda u,t: silk(mix(a,b,u),fringe(u,t,None)[1]/.0061)*(.72+.32*sin(pi*u)),True)

for s in (-1,1):
    for j in range(6):
        def lock(u,t,k):
            a = .756+.164*j+.186*u+.035*sin(4.5*t+.26*j)
            h = mix(100, -112-3*j-5*u+2*cos(u*4+j),t) # 턱보다 아래에서 끝나야 턱이 각져 보이지 않는다
            r = 3.1+.56*cos(8*u+j)-6*smooth((4-h)/85)
            x,y,z = dome(a,h,r*smooth(t*5))
            return s*(x+.007*sin(5*t+j)-.072*smooth(t/.86)),y,z-.028*t*t
        hair.grid(8,18,lock,lambda u,t:silk(s*(.78+.157*j+.18*u),lock(u,t,None)[1]/.0061),s>0)
    for j in range(5):
        def strand(u,t,k):
            return head(s*(61+1.6*j+1.45*u*sin(pi*t)**.47+1.6*sin(4*t)-13*smooth(t/.74)), 26-(128+3*j)*t, 127-j*2-10*t+4*sin(pi*t))
        hair.grid(1,16,strand,0x151426,s>0)
    hair.grid(14,10,lambda u,t,k:head(s*(70-9*t)*sin(1.01+u*1.9),12-126*t,44+76*cos(1.01+u*1.9)),0x10101d,s>0)


def curtain(u,t,k):
    a = (u-.5)*3.73
    h = mix(83, -442+31*a*a+8*sin(19*a)+5*cos(31*a), t)
    w = smooth((11-h)/119)
    x,y,z = dome(pi-a,h,(2.3+1.22*cos(37*a)+.51*sin(77*a))*smooth(t*9)-2*(1-smooth(t*10)))
    return (mix(x,(.627+.04*sin(4*t))*sin(a*.82),w), y,
            mix(z,-.41-.259*cos(.99*a)-.08*t+.016*cos(32*a+2*t),w))


fall.grid(120, 22, curtain, lambda u,t: silk(3.73*u+pi,62-510*t)*(.84+.21*sin(u*113)+.24*g(t-.59,.2)))
for s in (-1,1):
    for j in range(5):
        def edge(u,t,k):
            x,y,z = curtain((s+1)/2,t,k)
            return x+s*(.011*j+.016*sin(5*t+j)+.013*u)*sin(pi*t)**1.5,y+.06*t*j,z+.015*j*sin(pi*t)
        fall.grid(2, 24, edge, 0x1b1c32 if j%2 else 0x11101f)
# 별핀 쪽 한 묶음은 어깨 앞으로 내려온다.
front = Part('Lock')
for j in range(5):
    def length(u,t,k):
        y = mix(.31,-2.11+.11*j-.118*u,t)
        w = smooth((.04-y)/.68)
        band = (.09-.006*j)*(u-.48)
        x = mix(.434+.019*j+band,.402+.05*j+band*(1-.78*t**4)+.02*sin(5*t+j*.65),w)
        return -x,y,.126+.391*w-.024*j+.023*sin(pi*u)-.034*u+.015*sin(9*t+j)
    front.grid(7,21,length,lambda u,t:silk(1.47+.17*u+j*.1,48-387*t)*(.68+.45*sin(pi*u)+.32*g(t-.52,.12)))

for i in range(2):
    pin.grid(20, 3, lambda u,t,k: dome(-.916-.461*u,34+10*u+7*i+2*t,10+.6*sin(t*pi)),0xd1d6ee)
for i in range(8):
    def spike(u,t,k):
        a = (i+u)*pi/4
        r = mix(1 if i%2==0 else .26,.26 if i%2==0 else 1,u)*(1-t)
        return dome(-1.04+.099*r*sin(a),41+12*r*cos(a),13+4*t)
    pin.grid(1,1,spike,0xfff9df if i%2 else 0xa5b4de)
for part in [hair,fall,front]:
    part.finish(.42,.11)
pin.finish(.24,.55)

# 한쪽 팔을 아래로 편 자세로 만든 뒤 게임에서 좌우로 복제한다.
upper, fore = 1.39, 1.435
wrist = upper+fore
arm = Part('Sleeve')
rings = [
    (-.216, .0001), (-.213, .104), (-.2, .169), (-.178, .186),
    (-.137, .213), (-.07, .23), (0, .236), (.09, .23), (.18, .22),
    (.28, .20), (.4, .19), (.62, .18), (.87, .17), (1, .174),
    (1.1, .18), (1.18, .172), (1.235, .18), (1.31, .176),
    (1.36, .18), (1.39, .181), (1.42, .178), (1.47, .177),
    (1.54, .18), (1.61, .182), (1.68, .179), (1.79, .18),
    (1.93, .177), (2.08, .172), (2.25, .161), (2.44, .16),
    (2.58, .157), (2.635,.158), (2.654,.156), (2.66,.134),
    (2.66,.13), (2.69,.132), (2.77,.129), (2.788,.128),
    (2.8,.127), (2.814,.126), (2.82,.104), (2.813,.056)
]


def sleeve(u,t,k):
    h, r = rings[round(t*(len(rings)-1))]
    a = u*tau
    crease = g(abs(h-upper)-.18,.17)*sin(h*45+2.1*sin(a*2))*.011
    r += crease+.003*cos(7*a+3*h)
    return r*sin(a)+.03*g(h-.03,.17), -h-.59*crease, r*cos(a)*(1+.19*g(h,.39))


def wool(u,t):
    i = round(t*(len(rings)-1))
    if i >= 34:
        return 0xb8b8d6 if i == 37 else 0xeef3ff
    if i == 32:
        return 0x0f1022
    if i == 31:
        return 0x5a5b7f
    return rgb(0x22294a)*(1+.085*cos(u*tau*8+3*t))


arm.grid(24,len(rings)-1,sleeve,wool,True)
# 원본 손의 손목 축을 소매 중심에 맞춘다.
def hand_space(x,y,z):
    x -= 339
    y += 27
    z -= 868
    length = .36*x-.32*y-.876*z
    across = -.124*x-.948*y+.296*z
    back = .927*x+.378*z
    return length, across, back


def hand(x,y,z,k):
    l, a, b = hand_space(x,y,z)
    a *= 1-.32*smooth((abs(a)-28)/56)
    return -a*.00346, -wrist-l*.00348, -(b-19*smooth(l/144)-11*smooth((l-122)/86))*.0035


def fingers(x,y,z):
    l, _, _ = hand_space(x,y,z)
    return rgb(0xffdbd5).lerp(rgb(0xd4778b),.39*smooth((l-122)/56)+.19*g(l-90,8))


arm.cut(lambda x,y,z: x>256 and hand_space(x,y,z)[0]>-47,hand,fingers)
sleeves = arm.finish(.67)
rig = bpy.data.objects.new('Arm',bpy.data.armatures.new('Armature'))
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
joints = [('Shoulder',0),('Upper',0),('Elbow',upper),('Fore',upper),('Palm',wrist)]
for name, h in joints:
    bone = rig.data.edit_bones.new(name)
    bone.head = (0,0,-h)
    bone.tail = (0,.1,-h)
    if name != 'Shoulder':
        bone.parent = rig.data.edit_bones['Shoulder']
bpy.ops.object.mode_set(mode='OBJECT')
groups = [sleeves.vertex_groups.new(name=n) for n, h in joints]
for v in sleeves.data.vertices:
    h = -v.co.z
    a = smooth((h+.24)/.63)
    b = smooth((h-upper+.265)/.265)
    c = smooth((h-upper)/.265)
    d = smooth((h-wrist+.115)/.21)
    for group, w in zip(groups,[1-a,a-b,b-c,c-d,d]):
        if w>0:
            group.add([v.index],w,'REPLACE')
sleeves.parent = rig
sleeves.modifiers.new('Skin','ARMATURE').object = rig


bpy.ops.object.select_all(action='DESELECT')
for obj in scene.objects:
    if obj.type in ('MESH','ARMATURE'):
        obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', use_selection=True,
    export_animations=False, export_morph=True, export_morph_normal=True,
    export_all_vertex_colors=True, export_vertex_color='ACTIVE', export_yup=True)
print(out, out.stat().st_size)
