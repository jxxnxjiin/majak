"""Blender 5.2, Human Base Meshes 1.4.1. 원본 파일은 저장하지 않는다."""
import bpy
from math import sin, exp, pi
from mathutils import Vector
from mathutils.bvhtree import BVHTree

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


def sculpt(x, y, z, mood, smile_scale=1, curl=0, cheek=0):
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
    smile, sad = (mood == 'happy') * smile_scale, mood == 'sad'
    # 웃음은 넓게 당겨 볼에 접힌 자국이 남지 않게 한다. 한쪽 입꼬리를 더 올린다.
    corner = g(a-26, 21 if smile else 15)*g(h+68, 24 if smile else 17)*f
    rise += ((8.6+1.6*smooth((x+20)/40))*smile - 9*sad)*corner - 1.6*smile*lip
    rise += curl*corner
    d += cheek*g(a-42, 26)*g(h+27, 20)*f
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


def make_face(keep, shape, skin, nose_color=0xffd2d0):
    face = Part('Face', ['happy', 'sad'])
    face.cut(keep, shape, skin)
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

        face.grid(13,12,cover,lambda u,t: rgb(nose_color).lerp(rgb(0xd4888b),.67*g(t-.17,.24)*sin(pi*u)),s<0)

        def nostril(u,t,k):
            x = 3.3+6.2*u
            h = -34.6+.8*sin(pi*u)+.97*(t-.5)*sin(pi*u)**.53
            return head(s*x,h,nasal_depth(x,h)+.49)
        face.grid(15,2,nostril,0x853945,s<0)

    return face


def make_eyes(lid, eyebrow, skin, wing=.177, lift=24, weight=3.3):
    ink = Part('Lids', moods)
    eyes = Part('Eyes', moods)

    for s in (-1, 1):
        def eyelid(*args):
            return lid(s, *args)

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
            ink.grid(36, 7, rim, lambda u,t: rgb(0xc1818b if top else 0xe5969c).lerp(rgb(skin), t**.36), (s<0)==bool(top))

        def liner(u,t,k):
            v = u*1.175
            tail = max(0,v-1)
            x,h,d = eyelid(min(1,v),1,k,0,.52)
            w = (.94+weight*u**1.6)*smooth((1-u)*6)*smooth(u*9)
            return x+s*tail*wing, h+.0061*((t-.15)*w+tail*lift), d-.00555*tail*20
        ink.grid(48, 3, liner, 0x060310, s<0)
        for j in range(5):
            def lash(u,t,k):
                x,h,d = eyelid(.68+.062*j+.028*u*(1-t),1,k,0,.8)
                return x+s*.022*t, h+.006+.021*t*t, d+.018*t
            ink.grid(2,5,lash,0x190f1c,s<0)
        ink.grid(32, 2, lambda u,t,k: eyelid(u,0,k,-t*(.32+1.1*u)*sin(pi*u),.35), 0x512333, s>0)
        ink.grid(32, 2, lambda u,t,k: eyelid(u,1,k,(3.3+.53*t)*sin(pi*u),.72), 0xa55a6a, s<0)

        ink.grid(32, 4, lambda u,t,k: eyebrow(s,u,t,k), lambda u,t: rgb(0x2b1929).lerp(rgb(0x9b6064), .6*g(u,.12)), s<0)

    ink.shorten()
    eyes.shorten()
    ink.finish()
    eyes.finish()


upper, fore = 1.39, 1.435
wrist = upper+fore


# 원본 손의 손목 축을 소매 중심에 맞춘다.
def hand_space(x,y,z):
    x -= 339
    y += 27
    z -= 868
    length = .36*x-.32*y-.876*z
    across = -.124*x-.948*y+.296*z
    back = .927*x+.378*z
    return length, across, back


def hand(x,y,z,k,length=wrist,scale=1):
    l, a, b = hand_space(x,y,z)
    a *= 1-.32*smooth((abs(a)-28)/56)
    return -a*.00346*scale, -length-l*.00348*scale, -(b-19*smooth(l/144)-11*smooth((l-122)/86))*.0035*scale


def rig_arm(arm, fingers, *, shoulder_start=-.24, shoulder_span=.63,
            elbow_span=.265, elbow_weight=smooth, upper=upper, wrist=wrist, hand_scale=1):
    arm.cut(lambda x,y,z: x>256 and hand_space(x,y,z)[0]>-47,
            lambda x,y,z,k: hand(x,y,z,k,wrist,hand_scale),fingers)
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
        a = smooth((h-shoulder_start)/shoulder_span)
        b = elbow_weight((h-upper+elbow_span)/elbow_span)
        c = elbow_weight((h-upper)/elbow_span)
        d = smooth((h-wrist+.115)/.21)
        for group, w in zip(groups,[1-a,a-b,b-c,c-d,d]):
            if w>0:
                group.add([v.index],w,'REPLACE')
    sleeves.parent = rig
    sleeves.modifiers.new('Skin','ARMATURE').object = rig


def export(out):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in scene.objects:
        if obj.type in ('MESH','ARMATURE'):
            obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', use_selection=True,
        export_animations=False, export_morph=True, export_morph_normal=True,
        export_all_vertex_colors=True, export_vertex_color='ACTIVE', export_yup=True)
    print(out, out.stat().st_size)
