"""묘묘의 얼굴, 옷과 전신."""
import json
import sys
from pathlib import Path
from math import sin, cos, pi, tau

import bpy
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from myomyo.skirt import outfit, fit
from shared.human import (
    base, BVHTree, Part, bed, export, g, hand_space, head, make_eyes, make_face, mix,
    rgb, rig_arm, sculpt, smooth, upper, wrist,
)

out = Path(__file__).resolve().parents[3] / 'public/3d/characters/figures/myomyo/myomyo.glb'


def skin(x, y, z):
    a, h = abs(x), z-1534
    c = rgb(0xffdfce)
    for color, weight in [
        (0xbe6d6b, .25*smooth((a-48)/27)+.19*smooth((y+88)/48)),
        (0x9d4854, .42*smooth((h-10)/35)),
        (0xb66166, .38*g(a-39, 22)*g(h-4, 12)),
        (0xffedcf, .38*g(a-34, 16)*g(h+10, 4)),
        (0xfc8882, .33*g(a, 11)*g(h+35, 10)),
        (0xab5053, .28*g(a-10, 5)*g(h+41, 3)),
        (0xc66a64, .1*g(a, 13)*g(h+81, 4)),
        (0xea7068, .26*g(a, 22)*g(h+68, 10)),
    ]:
        c = c.lerp(rgb(color), weight)
    return c


def shape(x,y,z,k):
    return sculpt(x,y,z,k,smile_scale=.44, curl=1.32, cheek=1.3)


def keep(x,y,z):
    return 1413 < z < 1592 and y < -5


face = make_face(keep, shape, skin, 0xffc6b6)


# 입술이 닫히는 자리의 곡면. 입술과 그 밑의 피부가 함께 따른다.
def muzzle(a,h):
    cheek = smooth((abs(a)-9)/23)
    roundness = .0036*(h+59-16*cheek)**2
    return 143.45-.0079*a*a-roundness+1.6*g(h+66,6)*g(a,15)


# 입술의 폭을 줄이고 광대 아래부터 턱까지 둥글게 잇는다.
neighbors = [set() for _ in face.points]
for polygon in face.faces:
    for i in polygon:
        neighbors[i].update(polygon)
weights = {}
for i,(x,y,z) in enumerate(face.points):
    a,h,d = abs(x)/.00606,z/.00603,52-y/.00555
    w = (.68*g(h+55,43)*smooth((a-8)/22)*smooth((d-49)/35)
         +.52*g(h+67,21)*smooth((d-113)/22))
    if w > .03 and neighbors[i]:
        weights[i] = min(.68,w)
for pts in [face.points,*face.shapes.values()]:
    for _ in range(10):
        old = list(map(Vector,pts))
        for i,w in weights.items():
            avg = sum((old[j] for j in neighbors[i]),Vector())/len(neighbors[i])
            pts[i] = old[i].lerp(avg,w)
    for i,(x,y,z) in enumerate(pts):
        a,h,d = abs(x)/.00606,z/.00603,52-y/.00555
        cheek = g(h+54,43)*smooth((a-7)/34)*smooth((d-28)/48)
        lip = g(h+68,20)*g(a,30)*smooth((d-114)/20)
        x *= 1+.136*cheek-.18*lip+.118*g(h+103,25)*smooth((d-52)/35)
        a = abs(x)/.00606
        # 볼 가운데를 채우고 입술 밑의 깊은 골을 턱 쪽으로 펴 준다.
        d += 1.9*g(h+48,29)*g(a-35,23)*smooth((d-75)/35)
        w = smooth((d-104)/21)*smooth((51-a)/30)*smooth((h+107)/37)
        w *= smooth((-h-35+18*smooth((a-9)/17))/19)
        d = mix(d,muzzle(a,h),w)
        pts[i] = x,-(d-52)*.00555,z

surface = BVHTree.FromPolygons(face.points, face.faces)


def depth(x,h):
    p = surface.ray_cast((x*.00606,-1,h*.00603),(0,1,0))[0]
    return 52-p.y/.00555


# 눈과 입 안쪽의 접힌 면을 덜고 주변 피부와 정점을 공유한다.
raw = [v.co*1000 for v in base.vertices if keep(*(v.co*1000))]
links = [set() for _ in face.points]
opposite = {}
for poly in face.faces:
    for i,j in zip(poly,poly[1:]+poly[:1]):
        for a,b in [(i,j),(j,i)]:
            links[a].add(b)
            opposite.setdefault((a,b),set()).update(poly)


def close_ring(center, span, rows, eye=False):
    # 원본 윗입술이나 눈꺼풀 중앙에서 시작해 사각 면의 가로 모서리를 따라간다.
    start = min(range(len(raw)),key=lambda i: (raw[i]-center).length)
    ring = [start, max(links[start],key=lambda i: raw[i].x)]
    while len(ring) <= 4*span:
        i,j = ring[-2:]
        nxt, = links[j]-opposite[i,j]
        if nxt == start:
            break
        ring.append(nxt)
    assert len(ring) == 4*span
    inside = set()
    stack = [min(links[start]-set(ring),key=lambda i: -raw[i].y if eye else raw[i].z)]
    while stack:
        i = stack.pop()
        if i not in inside and i not in ring:
            inside.add(i)
            stack.extend(links[i])
    assert 0 < len(inside) < len(raw)//3
    face.faces = [f for f in face.faces if not inside.intersection(f)]
    prev = ring[-span:]+ring[:span+1]
    for row in range(1,rows+1):
        t = row/rows
        line = [ring[-span]]
        for j in range(1-span,span):
            top, bottom = ring[j], ring[2*span-j]
            if row == rows:
                line.append(bottom)
                continue
            def fill(key):
                ps = face.points if key=='rest' else face.shapes[key]
                x,_,z = Vector(ps[top]).lerp(Vector(ps[bottom]),t)
                a,h = abs(x)/.00606,z/.00603
                return head(x/.00606,h,bed(a,h) if eye else muzzle(a,h))
            line.append(len(face.points))
            color = face.colors[top].lerp(face.colors[bottom],t)
            face.add(fill,color if eye else color.lerp(rgb(0xffd2c0),.58*sin(pi*t)))
        line.append(ring[span])
        for a,b,c,d in zip(prev,prev[1:],line[1:],line):
            face.faces.append(list(dict.fromkeys([d,c,b,a])))
        prev = line


close_ring(Vector((0,-155,1479.3)),20,10)
for s in [-1,1]:
    close_ring(Vector((32.9*s,-132.7,1539.9)),12,8,eye=True)


def lips(u,t,k):
    v = 2*u-1
    q = 1-v*v
    x = v*{'rest': 14.2, 'happy': 19.8, 'sad': 13.5}[k]
    h = {'rest': -66.1+3.65*abs(v)**3.3, 'happy': -65+6.45*v*v,
         'sad': -65-4.9*v*v}[k]+.78*g(abs(v)-.31,.21)*q
    if section == 'line':
        h += (.62-1.24*t)*q**.42
        lift = .48
    else:
        h += q**.7*(.36+t*(2.02+.72*g(abs(v)-.32,.22)) if section=='upper' else -.41-t*3.26)
        lift = (.48*sin(pi*t)-.32*t*t)*q
    return head(x,h,muzzle(x,h)+.89+lift)


def rouge(u,t):
    if section=='line':
        return 0x661c2e
    if section=='upper':
        return rgb(0xba4252).lerp(rgb(0xf58d89),t)
    c = rgb(0xc34752).lerp(rgb(0xff9d96),sin(t*2.2))
    return c.lerp(rgb(0xffdfcd),.67*g(u-.42,.115)*g(t-.51,.16))


for section in ['upper','lower','line']:
    face.grid(30,2 if section=='line' else 4,lips,rouge,section!='upper')

# 연결된 콧방울과 입술도 같은 비율로 올린다.
for pts in [face.points,*face.shapes.values()]:
    for i,(x,y,z) in enumerate(pts):
        a,h,d = abs(x)/.00606,z/.00603,52-y/.00555
        front = smooth((d-117)/23)
        nose = g(h+30,17)*g(a,15)*front
        x *= 1-.32*g(h+31,18)*g(a,18)*front
        d -= 4.45*nose+3.4*g(a,12)*g(h+12,18)*front
        d += (1.36*g(a,6)*g(h+30,7)+1.98*g(a,10)*g(h+39,7))*front
        rise = 11.8*smooth((-h-9)/54)+8.7*smooth((-h-77)/42)
        rise += 1.45*nose+.23*g(a,6)*g(h+29,8)*front
        pts[i] = x,-(d-52)*.00555,z+.00603*rise

face.shorten()
obj = face.finish()
# 눈 안쪽과 귓바퀴 등 촘촘한 곳만 정리하고 입술, 콧방울은 보존한다.
bpy.context.view_layer.objects.active = obj
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='DESELECT')
bpy.ops.object.mode_set(mode='OBJECT')
for v in obj.data.vertices:
    x,y,z = v.co
    v.select = abs(x)>.16 or z>-.075 or z<-.37
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.decimate(ratio=.87)
bpy.ops.object.mode_set(mode='OBJECT')


# 평상시 겉면에서 볼의 범위를 정해 모든 표정에 적용한다.
keys = obj.data.shape_keys.key_blocks
cheek_surface = BVHTree.FromPolygons([v.co for v in keys[0].data],
                                     [p.vertices[:] for p in obj.data.polygons])
for i,v in enumerate(keys[0].data):
    x,y,z = v.co
    a,h,d = abs(x)/.00606,-z/.00603,52-y/.00555
    jaw = 58+8*smooth((a-34)/10)
    weight = smooth((h-13)/11)*smooth((jaw-h)/19)*smooth((a-23)/16)
    # 귀 앞과 옆머리 안단에 닿기 전에 원래 윤곽으로 잇는다.
    weight *= smooth((d-a-14)/36)*smooth((d-84-24*smooth((h-30)/12))/21)
    if not weight:
        continue
    sign = 1 if x>0 else -1
    if cheek_surface.ray_cast((x+.001*sign,y-.001,z),(sign,-1,0))[0]:
        continue
    # 사선 단면에서 폭과 깊이의 차를 고정하고 합을 포물선에 맞춘다.
    for key in keys:
        co = key.data[i].co
        a,h,d = abs(co.x)/.00606,-co.z/.00603,52-co.y/.00555
        across = a-d+74+.51*(h-24)
        arc = 179.4-.019*(h-28)**2-.0088*across**2
        delta = .5*weight*(arc-a-d)
        co.x += .00606*delta*sign
        co.y -= .00555*delta
obj.data.update()


# 변형이 모두 끝난 다음 표정별로 같은 이웃을 써서 짧은 굴곡만 편다.
def soften(mesh):
    points = np.array([[v.co[:] for v in key.data] for key in keys])
    colors = mesh.color_attributes['Tone'].data
    tone = np.array([v.color_srgb[:] for v in colors])
    edges = np.array([e.vertices[:] for e in mesh.edges])
    i,j = np.concatenate((edges,edges[:,::-1])).T
    # 눈꺼풀과 입술, 콧구멍 등 따로 그린 면은 고정한다.
    adjacent = [set() for _ in tone]
    for a,b in edges:
        adjacent[a].add(b)
        adjacent[b].add(a)
    skin = set()
    stack = [int(points[0,:,2].argmin())]
    while stack:
        v = stack.pop()
        if v not in skin:
            skin.add(v)
            stack.extend(adjacent[v]-skin)
    assert len(skin)>3000
    weight = np.zeros(len(tone))
    for v in skin:
        x,y,z = points[0,v]
        a,h,d = abs(x)/.00606,-z/.00603,52-y/.00555
        nose = smooth((17-a)/10)*smooth((h-6)/10)*smooth((35-h)/9)
        eye = smooth((a-7)/10)*smooth((58-a)/10)*smooth((16-abs(h))/9)
        w = smooth((d-65)/32)*smooth((h+55)/15)*smooth((82-h)/14)
        weight[v] = w*(1-nose)*(1-.78*eye)
    dist = np.linalg.norm(points[0,i]-points[0,j],axis=1)
    w = 1/np.maximum(dist,.003)
    w /= np.bincount(i,w,minlength=len(tone))[i]

    def step(data,amount):
        change = np.zeros_like(data)
        np.add.at(change,i,(data[j]-data[i])*w[:,None])
        data += amount*weight[:,None]*change

    # 타우빈 이완의 두 번째 단계에서 볼과 턱이 줄어드는 것을 막는다.
    for ps,key in zip(points,keys):
        for _ in range(16):
            step(ps,.65)
            step(ps,-.635)
        for v in skin:
            key.data[v].co = ps[v]
    for _ in range(5):
        step(tone,.54)
    for v in skin:
        colors[v].color_srgb = tone[v]
    mesh.update()
    return sorted(skin), weight


skin_ids, skin_weights = soften(obj.data)


def blend_normals(path, mesh):
    # 블렌더의 사용자 법선은 표정끼리 공유된다. 내보낸 각 표정의 법선을 따로 고른다.
    data = bytearray(path.read_bytes())
    end = 20+int.from_bytes(data[12:16],'little')
    gltf = json.loads(data[20:end])
    part = next(m for m in gltf['meshes'] if m['name']=='Face')['primitives'][0]

    def array(index):
        acc = gltf['accessors'][index]
        view = gltf['bufferViews'][acc['bufferView']]
        assert acc['componentType']==5126 and 'byteStride' not in view
        start = end+8+view.get('byteOffset',0)+acc.get('byteOffset',0)
        return np.frombuffer(data,'<f4',3*acc['count'],start).reshape(-1,3)

    pos = array(part['attributes']['POSITION'])
    normal = array(part['attributes']['NORMAL'])
    # 내보낼 때 정점 순서가 달라져도 같은 위치의 피부는 같은 법선을 쓴다.
    index = {tuple(keys[0].data[i].co): i for i in skin_ids if skin_weights[i]>0}
    source = np.array([index.get((x,-z,y),-1) for x,y,z in pos])
    selected = source>=0
    assert len(np.unique(source[selected])) == len(index)
    triangles = np.array([t.vertices[:] for t in mesh.loop_triangles])
    for key,attr in zip(keys,[part['attributes'],*part['targets']],strict=True):
        # 면적과 실제 거리를 써서 촘촘한 입가와 성긴 볼의 경계도 잇는다.
        ps = np.array([v.co[:] for v in key.data])
        a,b,c = ps[triangles].transpose(1,0,2)
        area = np.linalg.norm(np.cross(b-a,c-a),axis=1)
        areas = np.bincount(triangles.ravel(),weights=area.repeat(3),minlength=len(ps))
        normals = np.array(key.normals_vertex_get()).reshape(-1,3)
        tree = KDTree(len(skin_ids))
        for i in skin_ids:
            tree.insert(ps[i],i)
        tree.balance()
        result = normals.copy()
        for i in index.values():
            row = tree.find_range(ps[i],.115)
            idx = [j for _,j,_ in row]
            dist = np.array([r for _,_,r in row])
            avg = (areas[idx]*np.exp(-(dist/.046)**2)) @ normals[idx]
            w = skin_weights[i]
            n = normals[i]*(1-w)+avg*w/max(1e-12,np.linalg.norm(avg))
            result[i] = n/np.linalg.norm(n)
        # glTF는 기본 법선에서의 차이를 저장한다.
        target = result[source[selected]][:,[0,2,1]] * [1,1,-1]
        array(attr['NORMAL'])[selected] = target if key==keys[0] else target-normal[selected]
    path.write_bytes(data)


def lid(s,u,t,k,offset=0,pad=0):
    x = 15.1+35.15*u
    q = sin(pi*u)**.65
    line = -1.3+1.96*u+(2.1-4.7*u if k=='sad' else 0)
    low = line-q*{'happy':2.45,'sad':5.68}.get(k,6.45)
    high = line+q*{'happy':6.08,'sad':6.71}.get(k,7.84)*(1.04-.08*u)
    if k=='blink':
        high = low = line-3.65*q
    h = mix(low,high,t)+offset
    return head(s*x,h,bed(x,h)+.93+q*(.66+1.76*sin(pi*t))+pad)


def brow(s,u,t,k):
    x = 16.6+32.7*u
    h = 19.95+3.22*sin(pi*u)-2.86*u**2
    h += (t-.5)*(2.85-1.76*u)*smooth((1-u)*5)*smooth(.13+u*8)
    h += (k=='happy')*(2.6*sin(pi*u)+.9)+(k=='sad')*(6-10*u)
    return head(s*x,h,max(144.3-.007*x*x,depth(s*x,h)+.72))


make_eyes(lid,brow,0xffdfce,wing=.103,lift=15,weight=2.44)
# 눈썹은 눈꺼풀과 별도로 머리색을 따라간다.
lids = bpy.data.objects['Lids'].data
for v,c in zip(lids.vertices,lids.color_attributes['Tone'].data):
    if v.co.z > .00603*16:
        c.color_srgb = (*rgb(0x81503a).lerp(rgb(0xba825a),.4*g(abs(v.co.x)-.104,.03)),1)
# 홍채는 눈꺼풀보다 약간 넓게 가린다.
for loop in bpy.data.objects['Eyes'].data.uv_layers.active.data:
    loop.uv = tuple(.5+(v-.5)/1.158 for v in loop.uv)

hair, pins, petals = Part('Hair'), Part('Pins'), Part('Flowers')
gold, light, plum, rose = 0xf9bc58, 0xffdf92, 0x9d2946, 0xdb5b6c


def oval(part,center,radii,color,n=9,m=5):
    def point(u,t,k):
        a,b = tau*u,pi*t
        return Vector(center)+Vector((radii[0]*sin(a)*sin(b),radii[1]*cos(b),radii[2]*cos(a)*sin(b)))
    part.grid(n,m,point,color,True)


def tube(part,path,r,color,n=14,m=5):
    axis = Vector((0,0,1))
    p = side = None
    def point(u,t,k):
        nonlocal axis,p,side
        if u==0:
            p = Vector(path(t))
            tangent = (Vector(path(min(1,t+.001)))-Vector(path(max(0,t-.001)))).normalized()
            if abs(axis.dot(tangent))>.999:
                axis = Vector((0,1,0))
            side = tangent.cross(axis).normalized()
            axis = side.cross(tangent)
        return p+r*(axis*cos(tau*u)+side*sin(tau*u))
    part.grid(m,n,point,color)


# 정수리에서 목 중간까지 같은 곡면을 따라 결을 낸다.
def silk(a,y):
    grain = .5+.125*cos(79*a)+.088*sin(151*a)+.06*cos(293*a)+.061*sin(31*a)
    glint = g(y-.36+.051*sin(6*a)+.013*cos(21*a),.122)*(.72+.28*cos(7*a))
    base = rgb(0x492a1e).lerp(rgb(0x99603d),mix(grain,.48,smooth((y-.47)/.22)))
    return base.lerp(rgb(0xe9a875),glint*(.109+.228*grain))


def bob(a,v,lift=0):
    b = min(1,v)*pi/2
    curl = smooth((v-1.43)/.62)
    y = .052+.668*cos(b)-.553*max(0,v-1)-.137*smooth((v-1.22)/.78)
    r = sin(b)*(1+.068*g(v-1.48,.33)-.211*curl)
    x = (.512+lift)*r*sin(a)-.082*cos(b)**3
    z = -.027+(.603+lift)*r*cos(a)+.047*curl
    return x,y,z


def cap(u,t,k):
    a = tau*(u-.5)
    end = .752+1.13*smooth((abs(a)-.58)/.36)+.018*cos(12*a)+.008*sin(27*a)
    v = t*end
    return bob(a+.058*sin(2*a)*sin(pi*t),v,.0014*cos(39*a)-.03*smooth((v-.91)/.55))


hair.grid(84,19,cap,lambda u,t:silk(tau*(u-.5),cap(u,t,None)[1])*.9,True)
fringe_start = len(hair.points)
# 가르마에서 둥글게 내려오며 끝에서 가볍게 갈라지는 앞머리
cuts = [-.98,-.782,-.58,-.371,-.234,.04,.196,.46,.654,.81,.95]
ends = [1.21,1.022,.913,.876,.853,.836,.875,.905,1.04,1.18]
for i,(a,b) in enumerate(zip(cuts,cuts[1:])):
    sweep = [-.02,-.076,-.071,-.058,.052,.035,.088,.073,.074,.066][i]
    def fringe(u,t,k):
        along = u if sweep>0 else 1-u
        v = mix(.075,ends[i]+.042*(along-.42)-.04*along**6-.025*(1-along)**4,t)
        drift = -.141*sin(2.94*t)+.029*sin(5*t+i*.51)
        angle = (a+b)/2+drift+sweep*t**4
        angle += (b-a+.055)*(u-.5)*(1-.905*t**13)
        lift = (.013+.004*sin(pi*u)+.0006*cos(12*u+i)+.005*cos(i*4))*smooth(4*t)
        return bob(angle,v,lift+.026*g(t-.82,.24)-.026*t**12)
    hair.grid(8,17,fringe,lambda u,t:silk(mix(a,b,u),fringe(u,t,None)[1])*(.935+.065*sin(pi*u)),True)
    for j in range(2):
        def flyaway(u,t,k):
            v = mix(.46,ends[i]+.025+.026*sin(2*i+j*2),t)
            a2 = a-.124+.112*t**1.8+.046*sin(t*4+i*.44)+sweep*t**4+.053*j
            return bob(a2+(.017+.036*j+.006*sin(i))*(u-.5)*(1-t**3),v,.044*smooth(t*1.75)-.038*t**6)
        hair.grid(1,12,flyaway,lambda u,t:silk(a+.035*(j+u),flyaway(u,t,None)[1])*.91,True)

fringe_end = len(hair.points)
# 볼을 감싸는 겉단과 그 안으로 흩어지는 짧은 잔머리
for s in [-1,1]:
    for j in range(10):
        start = .705+.242*j+.033*sin(4.5*j)
        span = .302+.033*(sin(4.5*(j+1))-sin(4.5*j))
        def layer(u,t,k):
            v = mix(.035+.012*cos(j),1.985+.062*sin(j*4.13+s)-.095*(2*u-1)**2-.053*g(j,1.4),t)
            a = start+span*(u+(.47+.12*sin(j*5)-u)*.79*t**16)+.056*sin(6*t+j*.53)+.028*s*sin(3*t)
            a -= (.086+.068*u)*smooth((t-.69)/.32)*g(j,3)
            lift = (.017+.004*sin(pi*u)+.001*cos(12*u+j)+.004*sin(3*j)+.004*s*g(j-9,1.25))*smooth(3*t)
            x,y,z = bob(s*a,v,lift)
            tuck = smooth((t-.82)/.18)
            return x-s*(.065+.026*sin(j))*tuck*g(j,4),y,z+.023*g(j,2)*sin(pi*t)
        hair.grid(6,16,layer,lambda u,t:silk(s*(start+span*u),layer(u,t,None)[1])*(.925+.068*sin(pi*u)),s>0)

    # 뒷머리의 겉단 사이로 길이가 다른 잔가닥을 내린다.
    for j in range(8):
        def tail(u,t,k):
            a = 1.39+.224*j+.044*sin(4*t+2*j)+.046*(u-.5)*(1-t**4)
            v = mix(1.25,1.96+.056*sin(7.51*j+2*s),t)
            return bob(s*a,v,.009+.024*sin(2.8*t))
        hair.grid(1,9,tail,lambda u,t:silk(s*(1.39+.224*j+.035*u),-.3)*.91,s>0)

    # 볼 옆에서 끝이 안쪽으로 휘는 얇은 한 겹
    for j in range(3):
        def cheek_lock(u,t,k):
            a = .648+.083*j+.051*sin(t*5+j)+.112*(u-.5)*(1-t**4)
            x,y,z = bob(a,mix(.61,1.62+.137*j+.047*s,t),.027+.006*sin(pi*u))
            return s*(x-.077*t**5),y,z+.049*sin(pi*t)
        hair.grid(4,16,cheek_lock,lambda u,t:silk(.71+.117*j+.121*u,cheek_lock(u,t,None)[1])*(.83+.18*sin(pi*u)),s>0)
    for j in range(7):
        def wisp(u,t,k):
            v = mix(.66,1.53+.071*j+.042*s,t)
            a = .703+.125*j+.091*sin(5*t+.7*j)-.104*t**4
            a += (u-.5)*(.024+.032*(j%2))*sin(pi*t)**.63
            x,y,z = bob(a,v,.039+.027*sin(pi*t)**2)
            return s*(x-.038*t**4),y,z
        hair.grid(2,15,wisp,lambda u,t:silk(.88+j*.46,wisp(u,t,None)[1])*(.89+.17*u),s>0)

    # 안단을 안으로 말아 목을 돌려도 뒤가 비치지 않게 한다.
    def lining(u,t,k):
        a = .72+(pi-.72)*u
        x,y,z = bob(a,1.903+.035*sin(21*a)-.956*t,-.093-.104*t)
        return s*x,y,z-.074*(1-t)
    hair.grid(18,4,lining,0x362018,s<0)

# 접히는 곳에서 단면을 얇게 한 뒤 끝을 앞쪽으로 떨어뜨린다.
ears = Part('Ears')
for s in [-1,1]:
    def ear(u,t,k):
        a = tau*(u-.5)
        fold = max(0,t-.5) if s>0 else 0
        bend = 2.68*min(1,fold/.235)
        drop = max(0,fold-.235)
        w = smooth((t+.115)/.44)*(1-t)**.655
        edge = .283*w*sin(a)
        rim = .071*g(abs(sin(a))-.804,.196)*max(0,cos(a))**.5
        depth = (.17*cos(a)+rim-.087*g(sin(a),.64)*max(0,cos(a)))*w
        depth *= 1-.63*smooth(fold/.15)
        x = .245+.217*t+.115*fold+edge
        y = .321+.57*(t-fold)+.066*sin(bend)-.635*drop-depth*sin(bend)-.155*edge
        z = .045+.113*t+.066*(1-cos(bend))+.19*drop+depth*cos(bend)-.174*edge
        return s*x,y,z

    def fur(u,t):
        a = tau*(u-.5)
        inner = smooth((cos(a)-.53)/.28)*smooth((.94-t)/.24)*smooth((t-.15)/.18)
        chestnut = silk(a,.23+t*.33)*(.95+.045*sin(a*11))
        blush = rgb(0xfac1ac).lerp(rgb(0xd67c7b),smooth((t-.22)/.49))
        return chestnut.lerp(blush,inner)

    ears.grid(32,20,ear,fur,s<0)
    ears.uv.extend((i/32,j/20) for j in range(21) for i in range(33))
    # 귀 안쪽 솜털은 낮게 깔고 끝만 귀에서 살짝 들어 올린다.
    for i in range(23):
        def fuzz(u,t,k):
            along = (i+.36*sin(2.3*i))/22
            v = .339+.027*cos(i*5.1)+(.199+.075*sin(i*7.4)+.032*cos(i*2.1))*t
            if s>0:
                v *= .84
            a = .41+.178*along+(.052-.109*along)*t+.009*sin(4*t+i)
            a += (u-.5)*(.0044+.0016*sin(i))*(1-t**1.5)
            ears.uv.append((a,v))
            x,y,z = ear(a,v,k)
            return x,y,z-.002+.012*sin(pi*.8*t)+.01*t
        ears.grid(1,5,fuzz,lambda u,t:rgb(0xf8cfac).lerp(rgb(0xffeed0),t*(.89+.11*sin(5*i))),s<0)

    # 귀 밑에서 단발에 섞이는 짧은 털
    for i in range(12):
        def root(u,t,k):
            a = 1.052+.031*i+.045*sin(i+3*t)+(.014+.018*g(i-7,4))*(u-.5)*(1-t*t)
            v = mix(.46+.033*sin(i),.304+.034*sin(i*8)+.097*i/11,t)
            return bob(s*a,v,.011+.038*sin(t*1.92))
        hair.grid(1,5,root,lambda u,t:silk(1.1+.041*i,.54)*(.94+.09*t),s<0)
ears.finish(.68)

# 목 쪽의 안단은 짧게 층을 내 고개를 숙여도 깃을 피한다.
for i,(x,y,z) in enumerate(hair.points):
    inside = smooth((.409-(x*x+y*y)**.5)/.178)
    tip = smooth((-z-.265)/.204)
    outward = .066*smooth((-y-.095)/.18)*smooth((.388-abs(x))/.149)
    # 고개를 기울일 때 깃에 가까워지는 옆머리의 안단을 살짝 벌린다.
    side = smooth((.32-abs(y))/.13)*smooth((.48-abs(x))/.12)*smooth((-z-.34)/.195)
    x *= 1+outward*tip*3.9+.24*side
    z += (.20*inside+1.47*outward+.035*side)*tip
    if not fringe_start <= i < fringe_end:
        # 볼 옆 앞단의 폭만 줄이고 관자놀이와 목에서는 원래 가닥으로 잇는다.
        w = smooth((.16-z)/.25)*smooth((z+.36)/.12)*smooth((-y-.10)/.24)
        x += (.030 if x>0 else -.030)*w*smooth((.51-abs(x))/.2)
        y += .011*w*smooth((.54-abs(x))/.18)
    hair.points[i] = x,y,z

# 짧은 겉가닥의 뿌리는 정수리와 법선을 공유한다.
hair.uv = [(2.16*u+.038*sin(9*u+3*t)+.012*sin(21*u+2*t),t) for u,t in hair.uv]
mesh = hair.finish(.53,.055).data
normals = []
for v in mesh.vertices:
    x,y,z = v.co
    crown = Vector(((x+.082*smooth((z-.38)/.34))/.512**2,(y-.027)/.603**2,(z-.052)/.668**2))
    w = .88*smooth((z-.375)/.28)
    normals.append(v.normal.lerp(crown.normalized(),w).normalized())
mesh.normals_split_custom_set_from_vertices(normals)

# 매화 머리꽂이와 꽃술, 매듭 아래의 금방울
tube(pins,lambda t:(.305+.216*t,.218+.17*t,.24+.168*t),.012,gold,6)
oval(pins,(.521,.388,.408),(.022,)*3,light)
for j in range(2):
    def knot(t):
        a = tau*t
        return .418+(.042+.027*j)*(1-cos(a))+.029*sin(a),.275-.046*(1-cos(a))+.047*sin(a)-.041*j,.379-.047*j+.016*sin(a)
    tube(petals,knot,.014,plum,18)
for cx,cy,cz,r in [(.397,.314,.417,.112),(.492,.238,.334,.063)]:
    for i in range(5):
        def petal(u,t,k):
            a = .19+tau*i/5
            w = .389*r*(2*u-1)*sin(pi*t)**.52
            h = r*(.07+.93*t-.055*g(u-.5,.14)*t**4)
            x = w*cos(a)+h*sin(a)
            return cx+x,cy+h*cos(a)-w*sin(a),cz+r*(.29*t*t+.12*(2*u-1)**2)-.32*x
        def dye(u,t):
            c = rgb(0x901837).lerp(rgb(0xf57685),.91*sin(t*1.94))
            return c.lerp(rgb(0xffc8a7),.39*((2*u-1)**4+t**8))
        petals.grid(6,6,petal,dye)
        a = tau*i/5
        p = cx+.265*r*sin(a),cy+.265*r*cos(a),cz+.29*r
        tube(pins,lambda t:Vector((cx,cy,cz)).lerp(Vector(p),t),.003,gold,2,4)
        oval(pins,p,(.007,.007,.007),light,6,3)
    oval(pins,(cx,cy,cz+.015),(r*.194,)*3,gold)
tube(pins,lambda t:(.5+.041*t,.222-.127*t,.362+.012*t),.007,gold,6)
oval(pins,(.541,.114,.374),(.018,.028,.018),light)
oval(pins,(.541,.043,.375),(.059,.058,.059),gold,18,10)
tube(pins,lambda t:(.541+.059*sin(t*tau),.048,.375+.059*cos(t*tau)),.006,light,22)
oval(petals,(.541,.024,.431),(.011,.011,.004),0x47171d)
tube(petals,lambda t:(.541,.024-.037*t,.432-.024*t*t),.003,0x47171d,6,4)

# 귀 바깥에 묶은 좁은 공단 끈. 접힌 귀에서는 끝을 바깥으로 흘린다.
ribbons = Part('Ribbons')
for s in [-1,1]:
    cx,cy,cz = (.457,.508,.225) if s<0 else (.486,.573,.341)

    def bow(x,y,z):
        return s*(cx+x),cy+y+.24*x,cz+z-.32*x+(.084*smooth(-x/.118) if s<0 else 0)

    for side in [-1,1]:
        def loop(u,t,k):
            a = tau*t
            w = .014*(2*u-1)
            x = side*(.063*(1-cos(a))-w*cos(a))
            y = (.045+w)*sin(a)+.32*abs(x)
            return bow(x,y,.026*sin(a)+.013*sin(pi*t)+.005*cos(2*a))
        def satin(u,t):
            return rgb(0xb70729).lerp(rgb(0xff3c43),.36+.56*sin(pi*u)+.08*sin(4*pi*t))
        ribbons.grid(2,14,loop,satin)
        def streamer(u,t,k):
            w = .015*(2*u-1)
            x = (.063 if s>0 else .027)*t+side*(.083*t+.013*sin(5*t))+w
            y = -(.15+.023*side)*t+.38*side*w+.011*abs(2*u-1)*t**6
            return bow(x,y,.006+.072*t+.015*sin(7*t+side))
        ribbons.grid(2,7,streamer,satin)
    oval(ribbons,bow(0,0,.012),(.029,.034,.021),0xf62237,8,5)
ribbons.finish(.38,.08)
pins.finish(.26,.52)
petals.finish(.41,.11)

# 앞섶과 등판은 같은 단면을 쓰고 매듭과 자수도 그 표면에 얹는다.
jacket, trim, collar = Part('Jacket'), Part('Trim'), Part('Collar')
ivory, lining, lace = 0xf8f3e9, 0x701731, 0xfff8ef
rows = [
    (-.78,.643,.397),(-.29,.6,.372),(.045,.587,.38),(.115,.598,.384),(.17,.589,.38),
    (.229,.58,.377),(.28,.589,.39),(.33,.578,.391),(.392,.58,.397),(.445,.59,.399),
    (.49,.594,.401),(.546,.588,.404),(.59,.595,.406),(.64,.598,.41),
    (.7,.598,.408),(.76,.594,.407),(.83,.577,.401),(.91,.55,.39),
    (1.008,.524,.366),(1.096,.532,.344),(1.16,.56,.326),(1.22,.59,.31),
    (1.27,.608,.293),(1.31,.622,.275),(1.346,.627,.26),(1.374,.594,.252),
    (1.402,.522,.24),(1.425,.413,.219),(1.445,.303,.201),(1.46,.19,.175)
]


def cloth(a,y,pad=0):
    i = next((j for j in range(len(rows)-1) if y<=rows[j+1][0]),len(rows)-2)
    h,w,d = rows[i]
    h1,w1,d1 = rows[i+1]
    t = (y-h)/(h1-h)
    sag = y+.17*cos(a)+.052*sin(3*a+.3)
    fold = (.008+.015*sin(a)**2)*g(y-.375,.38)*sin(27*sag+1.26*sin(9*y+a))
    fold += .009*sin(12*a+2*y)+.012*g(y-.52,.41)*cos(7*a-3*y)
    fold += .013*g(y-1.18,.19)*g(abs(sin(a))-.86,.21)*sin(44*y-12*abs(sin(a))+1.2*sin(5*a))
    y -= .1*g(y-1.35,.22)*smooth((abs(sin(a))-.44)/.56)*smooth((abs(mix(w,w1,t)*sin(a))-.28)/.26)
    return (mix(w,w1,t)+pad+fold)*sin(a),y,(mix(d,d1,t)+pad+fold)*cos(a)


def seam(y):
    return -.024-.813*smooth((1.444-y)/.936)


# 매화 자수를 놓은 앞판과 어두운 안섶을 비스듬히 맞댄다.
def panels(y):
    edge = -pi/2+.072*cos(3*y)
    return [(seam(y),edge,12,0x93203e),(edge,-pi,14,ivory),(seam(y),pi,32,ivory)]


for j in range(3):
    lo,hi,n,color = panels(0)[j]
    def panel(u,t,k):
        y = rows[round(t*(len(rows)-1))][0]
        return cloth(mix(*panels(y)[j][:2],u),y)
    def brocade(u,t):
        return rgb(color)*(.953+.047*cos(u*34+6*t))
    jacket.grid(n,len(rows)-1,panel,brocade,lo>hi)

for off,r,c in [(0,.032,plum),(-.055,.009,light),(.056,.01,gold)]:
    tube(trim,lambda t:cloth(seam(2.183*t-.74)+off,2.183*t-.74,.013),r,c,37,5)


# 어두운 안섶 위에 물결 가장자리와 그 안의 고리를 따로 놓는다.
braid = Part('Braid')
for i in range(2):
    def edging(u,t,k):
        y = .057+1.38*u
        wave = sin(pi*(u*16%1))**.75
        off = .062+.021*t+.032*wave if i else .073+.022*t+.079*wave
        return cloth(seam(y)-off,y,.024+.006*wave)
    braid.grid(16,1,lambda u,t,k:edging(u/8,t,k),lace)
    collar.grid(112,1,lambda u,t,k:edging((1+7*u)/8,t,k),lace)


def stand(a,t):
    return ((.203+.086*(1-t)**2)*sin(a),1.437+.134*t-.062*g(a,.56)*t,
            .018+(.196+.073*(1-t)**2)*cos(a))


collar.grid(40,5,lambda u,t,k:stand(tau*(u-.5),t),plum)
for t,c in [(0,gold),(1,light)]:
    tube(trim,lambda u:stand(tau*(u-.5),t),.014,c,42)
for s in [-1,1]:
    tube(trim,lambda t:stand(s*(.019+.122*t*t),t),.008,gold,8)


def neck(u,t,k):
    r = .159+.084*t**3+.031*(1-t)**4
    return r*sin(tau*u),1.425+.604*t,r*cos(tau*u)+.036*t


collar.grid(28,9,neck,lambda u,t:rgb(0xffd1bb).lerp(rgb(0xa45150),.54*smooth((t-.23)/.54)))


# 깃에 살짝 세운 레이스
def frill(u,t,k):
    a = tau*(u-.5)
    x,y,z = stand(a,1)
    r = .009*cos(18*a)+.003+.017*t*t
    return x+r*sin(a),y+t*(.047+.018*cos(18*a)),z+r*cos(a)


collar.grid(108,3,frill,lambda u,t:rgb(lace)*(.94+.06*cos(tau*18*u)))
tube(collar,lambda t:frill(t,1,None),.006,lace,90,4)


# 깃 위쪽의 둥근 고리
def scallop(u,t,k):
    a = tau*(u-.5)
    return Vector(stand(a,.88-(.216+.081*t)*sin(pi*(u*18%1))**.74)) + Vector((.015*sin(a),0,.015*cos(a)))


collar.grid(108,1,scallop,lace)
for y in [1.454,1.235,1.002,.765]:
    def frog(off,dy,pad):
        if y>1.44:
            return off*.67,y+dy,.29+pad-.71*off**2
        return cloth(seam(y)+off,y+dy,.05+pad)
    for s in [-1,1]:
        def loop(t):
            return frog(s*(.022+.145*sin(pi*t)),.031*sin(tau*t),.008*cos(tau*t))
        tube(trim,loop,.012,light,12,5)
    oval(trim,frog(0,0,.018),(.037,.037,.033),gold)
    oval(trim,frog(0,0,.044),(.018,.018,.014),rose,7,4)

# 자수 가지와 꽃잎은 곡면을 따라 납작하게 놓는다.
for a,b,h,d in [(.92,-.88,1.323,-.89),(.64,-.38,1.064,.128),(.413,.25,.727,.039),(.286,-.21,.592,.157)]:
    tube(trim,lambda t:cloth(a+b*t,h+d*t+.043*sin(t*5),.009),.007,0x784033,15,4)
for a,y,r in [(.801,1.24,.109),(.614,1.104,.076),(.297,1.165,.105),(.383,.792,.123),
              (.656,.763,.053),(.119,.72,.048),(.221,.51,.08),(.075,.364,.055)]:
    for i in range(5):
        def stitch(u,t,k):
            b = i*tau/5+y+.54*(2*u-1)
            w = r*(.1+.9*t)*(.99-.38*(2*u-1)**2)
            return cloth(a+1.66*w*sin(b),y+w*cos(b),.014+.009*sin(pi*t))
        trim.grid(4,3,stitch,lambda u,t:rgb(plum).lerp(rgb(0xff929a),t*.75))
    oval(trim,cloth(a,y,.023),(.018,.018,.017),light,6,3)

for a,y,turn in [(.36,1.228,1.03),(.51,1.143,1.46),(.63,.91,.8),(.19,.716,2.3),(.491,.811,1.33)]:
    def leaf(u,t,k):
        w = .032*sin(pi*t)*(u*2-1)
        return cloth(a+.18*t*sin(turn)+w*cos(turn),y+.114*t*cos(turn)-w*sin(turn),.019)
    trim.grid(2,5,leaf,lambda u,t:rgb(0xc38343).lerp(rgb(light),t))

# 허리 아랫부분에서만 길이를 덜고 선 깃과 꽃의 비율은 유지한다.
for piece in (jacket,trim,collar,braid):
    piece.points = [(x,y,z-.095*smooth((z+.63)/.97)) for x,y,z in piece.points]
# 깊이 숙일 때 탁자 뒤로 보이는 안자락
for lo,hi,n,color in panels(-.78):
    def hem(u,t,k):
        x,y,z = cloth(mix(lo,hi,u),-.78)
        return x,y-1.22*(1-t),z
    jacket.grid(n,1,hem,color,lo>hi)

for piece in (jacket,trim,collar,braid):
    fit(piece)


# 앉았을 때 이어지는 천과 금선은 통째로 법선을 구한 뒤 허리띠 안에서 나눈다.
def divide(piece, lower, roughness, metal):
    whole = bpy.data.meshes.new('Whole')
    whole.from_pydata(piece.points, [], piece.faces)
    whole.update()
    top = Part(piece.name)
    indices = {top: {}, lower: {}}
    for face in piece.faces:
        part = lower if min(piece.points[i][2] for i in face)<.26 else top
        ids = indices[part]
        for i in face:
            if i not in ids:
                ids[i] = len(part.points)
                part.points.append(piece.points[i])
                part.colors.append(piece.colors[i])
        part.faces.append([ids[i] for i in face])
    join = indices[top].keys() & indices[lower].keys()
    for part,ids in indices.items():
        mesh = part.finish(roughness,metal).data
        normals = [(0,0,0)]*len(mesh.vertices)
        for i in join:
            normals[ids[i]] = whole.vertices[i].normal
        mesh.normals_split_custom_set_from_vertices(normals)
    bpy.data.meshes.remove(whole)


divide(jacket,Part('Lap'),.57,.08)
divide(trim,braid,.39,.26)
outfit(cloth,seam(.28),tube,oval)
collar.finish(.62)

# 소맷부리는 손목보다 뒤에서 벌어지고 레이스 안에 속소매가 보인다.
arm = Part('Sleeve')
rings = [
    (-.184,.001),(-.18,.082),(-.164,.137),(-.128,.177),(-.07,.199),
    (0,.205),(.08,.206),(.16,.197),(.229,.193),(.313,.183),(.393,.185,gold),
    (.409,.186,gold),(.425,.181,plum),(.49,.179,plum),(.504,.18,light),(.52,.175,gold),
    (.536,.163),(.612,.17),(.71,.169),(.81,.173),(.93,.178),(1,.175),
    (1.11,.19),(1.18,.186),(1.25,.192),(1.31,.178),(1.36,.18),
    (1.39,.184),(1.43,.181),(1.48,.186),(1.54,.183),(1.59,.193),
    (1.68,.196),(1.81,.195),(2.02,.207),(2.21,.226),(2.41,.248),
    (2.51,.257),(2.523,.262,gold),(2.54,.263,gold),(2.55,.265,plum),
    (2.606,.27,plum),(2.62,.272,rose),(2.63,.264,lining),(2.622,.228,lining),
    (2.581,.212,lining),(2.579,.15,lining),(2.6,.135,ivory),(2.78,.127,plum),
    (2.796,.124,gold),(2.811,.111,lining),(2.812,.071,lining)
]


def pleat(a,h):
    shoulder = g(h-.032,.195)*(.014*sin(9*a+5*h)+.008*sin(6*a-12*h))
    elbow = g(abs(h-upper)-.19,.21)*sin(33*h+2.3*sin(a+.8)+.7*sin(3*a))
    return shoulder+.016*elbow+.009*g(h-.86,.29)*sin(23*h+2.7*sin(2*a))


def sleeve(u,t,k):
    h,r,*_ = rings[round(t*(len(rings)-1))]
    a = u*tau
    crease = pleat(a,h)*smooth((h+.184)/.08)
    r += crease+.007*sin(7*a+2*h)*smooth((h+.184)/.084)+.008*g(h-1.97,.23)*cos(5*a-3*h)
    # 위팔 안쪽을 파서 몸판과는 어깨 봉제선에서만 만나게 한다.
    inset = .069*g(h-.263,.196)*smooth((-sin(a)+.2)/.92)
    return r*sin(a)+.018*g(h,.17)+inset,-h-.5*crease,r*cos(a)*(1+.2*g(h,.37))


def fabric(u,t):
    h,r,*c = rings[round(t*(len(rings)-1))]
    return rgb(c[0] if c else ivory)*(.942+.035*sin(7*u*tau+2*h)+3.0*pleat(u*tau,h))


arm.grid(32,len(rings)-1,sleeve,fabric,True)


def ruffle(u,t,k):
    a = tau*u
    wave = (.5-.5*cos(12*a))**.73
    r = .263+.006*sin(7*a+5.2)+.009*t-.009*t*t
    h = 2.612+t*(.077+.037*wave)
    # 중앙의 구멍은 네 귀퉁이를 좁혀 둥글게 잇는다.
    center = (u*96)%8-4
    if abs(center)<=2 and 0<t<1:
        a += .019*center*(1-6*abs(t-.5))
        h += .021*(t-.5)*(1-abs(center))
    return r*sin(a),-h,r*cos(a)


# 물결 한 칸마다 안쪽을 비워 고리를 남긴다.
start = len(arm.faces)
arm.grid(96,4,ruffle,lace,True)
arm.faces[start:] = [f for i,f in enumerate(arm.faces[start:]) if i//96 not in (1,2) or i%8 not in (3,4)]


def cuff(u,t,k):
    a = tau*u
    r = .275+.006*sin(7*a+5.2)
    return r*sin(a),-2.557-.042*sin(pi*(15*u%1))**.75-.013*t,r*cos(a)


arm.grid(90,1,cuff,lace,True)


# 소매 끝의 매화 자수
for j in range(5):
    for i in range(5):
        def blossom(u,t,k):
            a = tau*j/5+.31*t*sin(i*tau/5+.55*(2*u-1))
            h = 2.409+.072*t*cos(i*tau/5+.55*(2*u-1))
            r = .259+.091*(h-2.41)+.006*sin(7*a+2*h)
            return r*sin(a),-h,r*cos(a)
        arm.grid(3,3,blossom,lambda u,t:rgb(plum).lerp(rgb(0xffaaa0),t*.75))


def fingers(x,y,z):
    l,_,_ = hand_space(x,y,z)
    return rgb(0xffd8c4).lerp(rgb(0xd87576),.42*smooth((l-122)/56)+.16*g(l-90,8))


# 소매의 길이를 두 뼈에 맞춘다. 소맷단은 레이스와 함께 축소한다.
scale = .705
for i,(x,y,z) in enumerate(arm.points):
    cap = smooth((z+.29)/.44)
    width = .835-.075*cap
    x = width*x-.049*cap
    arm.points[i] = x,width*y,scale*z+.013*cap-.32*x*cap

hand_start = len(arm.points)
rig_arm(arm,fingers,upper=upper*scale,wrist=wrist*scale,hand_scale=.806,
        shoulder_start=-.13,shoulder_span=.41,
        elbow_span=.297,elbow_weight=lambda t: mix(min(1,max(0,t)),smooth(t),.32))

# 손바닥 폭은 남기고 마디부터 길이를 줄여 손끝을 둥글린다.
sleeve_mesh = bpy.data.objects['Sleeve'].data
for v in sleeve_mesh.vertices[hand_start:]:
    length = -v.co.z-wrist*scale
    if length > .17:
        v.co.z += .24*max(0,length-.303)
        v.co.y *= 1+.09*smooth((length-.17)/.15)
        # 4개 손가락의 중심 간격만 모아 끝이 뾰족해지지 않게 한다.
        x = v.co.x
        center = -.108 if x<-.067 else -.027 if x<.012 else .047 if x<.089 else .119
        v.co.x -= (center*.25-.21*(x-center))*smooth((length-.322)/.16)
        v.co.x += .035*smooth((-x-.105)/.056)*g(length-.27,.088)
        v.co -= v.normal*(.003*smooth((length-.275)/.12))
sleeve_mesh.update()
export(out)
blend_normals(out, obj.data)
