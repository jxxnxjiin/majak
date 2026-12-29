"""요요. 기본 메시에서는 손만 가져오고 나머지는 곡면으로 만든다."""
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

out = root / 'public/3d/characters/figures/yoyo/yoyo.glb'
scene = bpy.context.scene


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


# 눈높이가 원점이다. 볼에서 턱까지는 두툼하게, 코끝만 살짝 올린다.
face, eyes, ink = Part('Face', moods[1:]), Part('Eyes', moods), Part('Lids', moods)


def profile(y):
    f = max(0,1-abs((y-.208)/.762)**2.77)**.339
    return .708*f*(1-.102*smooth((-y-.174)/.382)), .724*f, .157*smooth((-y-.055)/.494)-.016


def depth(x,y,k='rest'):
    w,d,z = profile(y)
    cheek = g(abs(x)-.415,.19)*g(y+.203,.136)
    return z+d*max(0,1-(x/max(.001,w))**2)**.325+(.024+.011*(k=='happy'))*cheek+.014*g(x,.041)*g(y+.126,.035)


def headpoint(u,t,k='rest'):
    a = (u-.5)*pi*1.31
    y = .208-.762*cos(pi*t)
    w,d,z = profile(y)
    x = w*sin(a)
    return x,y,depth(x,y,k) if cos(a)>0 else z+d*cos(a)


def makeup(u,t):
    x,y,z = headpoint(u,t)
    a = abs(x)
    c = rgb(0xffddd9)
    for hue,f in [(0xe6928c,.64*smooth((a-.45)/.275)+.48*smooth((y-.122)/.187)),
                  (0xff7482,.66*g(a-.41,.173)*g(y+.211,.098)),
                  (0xff8879,.36*g(x,.062)*g(y+.136,.038)),
                  (0xce6d68,.52*g(a-.337,.213)*g(y-.106,.086)),
                  (0xff9290,.33*g(x,.094)*g(y+.292,.042))]:
        c = c.lerp(rgb(hue),f)
    return c


face.grid(76,45,headpoint,makeup)
for s in (-1,1):
    oval(face,(s*.655,-.162,.206),(.091,.125,.084),0xffb8ab,12,8)
    oval(face,(s*.695,-.16,.267),(.045,.075,.041),0xf38e86)
    for j in range(9):
        def blush(u,t,k):
            x = .301+j*.026-.018*t+(u-.5)*.0045*sin(pi*t)
            y = -.227+(t-.5)*(.043+.03*sin(pi*j/8))+.004*j
            return s*x,y,depth(x,y,k)+.004
        face.grid(1,4,blush,0xff8086,s<0)
    for x,y,r in [(.503,-.174,.007),(.524,-.181,.004)]:
        oval(face,(s*x,y,depth(x,y)+.006),(r,r*.63,r*.68),0xfff5ed,6,4)
oval(face,(.002,-.141,depth(0,-.141)+.004),(.005,.008,.004),0xca5958)
oval(face,(-.008,-.119,depth(-.008,-.119)+.003),(.012,.006,.004),0xfff9ef)


def mouth(u,t,k):
    v = u*2-1
    q = 1-v*v
    x = v*{'rest':.033,'happy':.085,'sad':.053}[k]
    y = {'rest':-.292+.007*q,'happy':-.258-.027*q,'sad':-.314+.022*q+.004*cos(2*pi*v)}[k]
    y += (t-.57)*q**.53*(.019 if k=='happy' else .011)
    return x,y,depth(x,y,k)+.005


face.grid(24,4,mouth,lambda u,t:rgb(0xed6970).lerp(rgb(0x932336),smooth(t*1.28)))
face.finish(.86)


def eye(u,t,k,dy=0,pad=0):
    v = -cos(pi*u)
    x = .337+.214*v
    q = sin(pi*u)**.97
    line = -.044+.015*v
    lo,hi = line-.105*q*(1+.245*v),line+.138*q*(1-.155*v)
    if k=='blink':
        hi = lo = line-.058*q
    if k=='happy':
        hi = lo = -.062+.081*q+.008*v
    if k=='sad':
        hi -= .039*q+.043*v
        lo -= .039*v
    y = mix(lo,hi,t)+dy
    z = depth(x,y,k)+.007+q*(.008+.025*sin(t*pi)*(k not in ('happy','blink')))
    return s*x,y,z+pad


for s in (-1,1):
    def white(u,t,k):
        x,y,z = eye(u,t,k)
        if k=='rest':
            eyes.uv.append((.5+(x-s*.32)/.286,.5+(y+.04)/.302))
        return x,y,z
    eyes.grid(38,12,white,lambda u,t:rgb(0xfffbfc).lerp(rgb(0x885569),.57*t**5+.22*cos(pi*u)**6),s<0)

    def liner(u,t,k):
        width = (.013+.025*sin(u*2.09)**1.7)*smooth(u*4)*smooth((1-u)*6)
        return eye(u,1,k,width*(t-.28),.006)
    ink.grid(38,4,liner,lambda u,t:rgb(0x21111e).lerp(rgb(0x773739),.66*t**5),s<0)

    # 눈꼬리의 넓은 먹선과 위로 휘어지는 가는 속눈썹.
    def wing(u,t,k):
        v = .606+.344*u
        x,y,z = eye(v,1,k,.009,.009)
        tail = Vector((s*.698,.052 if k=='rest' else -.013,.516))
        p = Vector((x,y,z)).lerp(tail,t)
        p.y -= (.031-.016*u)*sin(pi*t)
        p.z += .066*sin(pi*t)
        return p
    ink.grid(10,9,wing,0x241320,s<0)
    for j in range(5):
        def lash(u,t,k):
            v = .496+.083*j+.06*(u-.5)*(1-t)**1.7
            x,y,z = eye(v,1,k,.01,.011)
            return x+s*(.042+.018*j)*t,y+.011*t+(.056-.004*j)*t*t,z-.018*t
        ink.grid(2,6,lash,0x261320,s<0)
    ink.grid(36,2,lambda u,t,k:eye(u,0,k,-.01*t*u*sin(pi*u)**.45,.004),0xa8585b,s>0)
    ink.grid(32,1,lambda u,t,k:eye(u,1,k,(.048+.005*t)*sin(pi*u)**.9,.003),0xbf7774,s<0)
    for j in range(5):
        def lower(u,t,k):
            x,y,z = eye(.653+.057*j+.021*u*(1-t),0,k,-.001,.007)
            return x+s*.016*t,y-.019*t+.004*t*t,z
        ink.grid(1,3,lower,0x8e4b51,s>0)
    def brow(u,t,k):
        x = .183+.282*u
        y = .209+.032*sin(pi*u)-.004*u+(t-.5)*.021*sin(pi*u)**.77
        y += .019*(k=='happy')+(.044-.095*u)*(k=='sad')
        return s*x,y,depth(x,y)+.005
    ink.grid(28,3,brow,lambda u,t:rgb(0x674655).lerp(rgb(0x976265),.41*u),s<0)
ink.finish(.9)
eyes.finish()


# 정수리에서 시작해 같은 단면을 따라 앞머리, 옆머리와 뒷머리를 나눈다.
hair, locks, fall = Part('Hair'),Part('Lock'),Part('Fall')


def dome(a,b,r=0):
    f = sin(b)
    x = (.935+r)*f*sin(a)
    return Vector((x,.073+(1.202+r)*cos(b)-.025*g(x,.072)*g(b,.28),-.052+(.84+r)*f*cos(a)))


def silk(u,t,j=0):
    dye = .33+.21*sin(13*u+j*2.4)+.27*sin(pi*u)+.12*cos(27*u+j)
    return rgb(0x101022).lerp(rgb(0x363451),dye)


def strands(part,n,m,fn,j,reverse):
    start = len(part.uv)
    part.grid(n,m,fn,lambda u,t:silk(u,t,j),reverse)
    for i in range(start,len(part.points)):
        x,z,y = part.points[i]
        part.uv[i] = ((j+part.uv[i][0]/(n*.12))*.88,y)


# 앞머리 속단은 끝을 조금 짧게 잘라 작은 틈에서 이마가 비치도록 한다.
hair.grid(38,18,lambda u,t,k:dome((u-.5)*1.68,1.379*t,-.006),0x171627,True)
hair.uv = [(u,.28) for u,v in hair.uv]
cuts = [-.818,-.709,-.594,-.415,-.343,-.222,-.062,.011,.194,.316,.421,.588,.654,.77,.817]
for j,(a,b) in enumerate(zip(cuts,cuts[1:])):
    def bang(u,t,k):
        v = 2*u-1
        angle = mix(a-.008,b+.008,u)-.0087*v*t**12+.014*sin(3*t+j*.78)*t
        end = 1.399+.048*angle**2+.003*cos(j*4)-.002*v*v+.0014*sin(5*u+j)
        return dome(angle,t*end,(.012+.008*sin(pi*u)+.003*sin(12*u+j))*smooth(t*4))
    strands(hair,9,21,bang,j,True)


def curtain(a,t,extra=0):
    b = min(pi/2,t*3.85)
    p = dome(a,b,extra*smooth(t*9))
    p.z -= .104*smooth((b-.64)/.898)*g(abs(a)-.8,.48)
    l = max(0,(t-pi/7.7)/(1-pi/7.7))
    front = smooth((1.99-abs(a))/1.17)
    turn = smooth((l-.098)/.515)
    width = .978+.09*smooth((l-.3)/.62)-.044*l**14
    h = 2.458+.009*cos(a*13)+.013*sin(a*36)-.089*front
    behind = Vector(((width+extra)*sin((pi-abs(a))*.665)*(1 if a>0 else -1),.073,
                      -.762-(.159+extra)*cos((pi-abs(a))*1.06)-.02*sin(pi*l)))
    p = p.lerp(behind,turn)
    p.x *= 1+.082*g(l-.437,.211)*g(abs(a)-1.53,.672)
    p.x *= 1-.026*front*g(l-.167,.142)
    p.y -= l*h
    p.x *= 1-.044*front*g(l-.317,.149)
    p.z -= .048*front*g(l-.186,.132)
    return p


fall.grid(88,31,lambda u,t,k:curtain(.76+u*(tau-1.52) if u<=.5 else -.76-(1-u)*(tau-1.52),t,-.012),0x131220,True)
fall.uv = [(u,-.55) for u,v in fall.uv]
for s in (-1,1):
    for j in range(15):
        part = locks if j<4 else fall
        def length(u,t,k):
            v = u*2-1
            a = .757+(j+u)*.159+v*(.016-.02*t**13)+.018*sin(5*t+j)*t
            p = curtain(s*a,t,.018+.014*sin(pi*u)+.004*cos(10*u+j))
            p.y += t**12*(.019*v*v+.011*sin(7*u+j))
            return p
        strands(part,8,35,length,j+15+s*17,s>0)
    for j in range(8):
        def wisp(u,t,k):
            a = .745+.109*j+.035*sin(5*t+j)+(.014+.023*(j%2))*(u-.5)*(1-t**6)
            p = curtain(s*a,t,.028+.026*sin(pi*t+j*.21)*sin(pi*t))
            p.y += (.045+.074*sin(j))*t**5
            return p
        strands(locks,2,32,wisp,j+52,s>0)
    # 뺨을 따라서 가늘어지는 안쪽 층
    for j in range(4):
        def fine(u,t,k):
            q = .092+t*(.885-.026*j)
            a = .769+.043*j+.067*(u-.5)*(1-t**4)-.02*sin(pi*t)
            p = curtain(s*a,q,.022+.019*sin(pi*u))
            p.x -= s*.032*g(t-.603,.14)
            p.z += .022*sin(pi*t)
            return p
        strands(locks,4,33,fine,j+61,s>0)
for part in (hair,locks,fall):
    part.finish(.52)


coat,trim,bow = Part('Jacket'),Part('Trim'),Part('Bow')
skirt,legs,shoes = Part('Skirt'),Part('Legs'),Part('Shoes')
black, lapel, edge, gold, ivory = 0x34313e,0x403b4a,0x171421,0xffc468,0xfff6f4
rows = [(-.412,.696,.463),(-.386,.698,.466),(-.21,.644,.425),(.14,.528,.353),(.31,.512,.339),
        (.53,.539,.382),(.824,.591,.408),(1.046,.595,.376),(1.171,.581,.318),
        (1.254,.517,.265),(1.317,.349,.223),(1.348,.193,.195)]


def chest(x,y,pad=0):
    i = next((i for i in range(len(rows)-1) if y<=rows[i+1][0]),len(rows)-2)
    h,w,d = rows[i]
    end,w1,d1 = rows[i+1]
    f = (y-h)/(end-h)
    return x,y,mix(d,d1,f)*sqrt(max(0,1-(x/mix(w,w1,f))**2))+pad


loft(coat,rows,lambda u,t:rgb(black)*(.87+.13*sin(pi*t)+.062*cos(8*tau*u)),56)
loft(coat,[(1.22,.146,.154),(1.61,.149,.161),(1.8,.201,.184)],0xffae98)
loft(coat,[(1.259,.214,.216),(1.34,.21,.229),(1.477,.188,.199),(1.49,.166,.17)],ivory)
tube(coat,lambda t:chest(.119-.017*t,-.406+.749*t,.006),.008,edge)
tube(coat,lambda t:(.695*sin(tau*t),-.407,.464*cos(tau*t)),.008,edge,56)
for s in (-1,1):
    # 셔츠와 두 단으로 포갠 재킷 깃
    def panel(part,vertices,color,pad):
        def point(u,t,k):
            x,y = Vector(vertices[0]).lerp(Vector(vertices[1]),u).lerp(Vector(vertices[2]).lerp(Vector(vertices[3]),u),t)
            return chest(s*x,y,pad+.012*sin(pi*u))
        part.grid(10,13,point,color,s>0)
        return point
    panel(coat,[(0,1.348),(.188,1.312),(0,.381),(.006,.381)],ivory,.029)
    def collar(u,t,k):
        x = mix(.022+.104*t,.18+.092*t,u)
        y = mix(1.472-.037*u,1.087+.152*u,t)
        return s*x,y,.221-.131*u*u+.216*t+.03*t*(1-u)
    coat.grid(10,7,collar,ivory,s>0)
    for u in [0,1]:
        tube(coat,lambda t:collar(u,t,None),.006,0xb7a2aa,10)
    tube(coat,lambda u:collar(u,0,None),.006,0xb7a2aa,10)
    for quad in [[(.181,1.312),(.312,1.276),(.228,.963),(.451,1.057)],
                 [(.228,.963),(.443,.889),(.002,.411),(.002,.317)]]:
        panel_fn = panel(coat,quad,lapel,.038)
        for line in [(1,0,1,1),(0,1,1,1)] if quad[0][1]>1 else [(0,0,1,0),(1,0,1,1)]:
            a,b,c,d = line
            tube(trim,lambda t:panel_fn(mix(a,c,t),mix(b,d,t),None),.011,gold,14,6)
    pocket = panel(coat,[(.277,.135),(.492,.185),(.315,-.01),(.527,.039)],lapel,.021)
    for x in [0,1]:
        tube(coat,lambda t:pocket(x,t,None),.007,edge,6)
    tube(trim,lambda t:pocket(t,1,None),.009,gold,12)
    tube(coat,lambda t:pocket(t,0,None),.009,edge,12)
for y in [.207,.015,-.18]:
    x,y,z = chest(.038,y,.016)
    oval(trim,(x,y,z),(.054,.054,.029),0x905430,16,8)
    oval(trim,(x,y,z+.016),(.045,.045,.03),gold,16,9)
    oval(trim,(x-.01,y+.016,z+.041),(.014,.01,.006),0xfff3c4,8,5)


def satin(u,t):
    return rgb(0x006072).lerp(rgb(0x13ccc9),.39+.16*sin(pi*u)+.17*cos(6*u)*cos(4*t)+.19*g(t-.81,.107))


for s in (-1,1):
    def loop(u,t,k):
        v = 2*u-1
        return s*(.038+.295*t-.021*t*v**4),1.137+v*(.052+.082*sin(1.88*t))+.013*t, .459+.057*sin(2.8*t)-.032*cos(5*v)*(1-t)-.039*v*v*t
    bow.grid(15,14,loop,satin,s<0)
    def fold(u,t,k):
        p = Vector(loop(u,1,None))
        p.z -= .116*t
        p.x += s*.017*sin(pi*t)
        p.y += .021*t
        return p
    bow.grid(15,6,fold,lambda u,t:satin(u,1)*(.93-.65*t),s>0)
    def ribbon(u,t,k):
        v = 2*u-1
        x = .042+.116*t+.026*sin(pi*t)+v*(.033+.036*t)
        return s*x,1.114-t*(.761-.073*u+.007*sin(2*pi*u)),.464+.048*sin(pi*t)-.054*t+.011*cos(5*u)
    bow.grid(10,18,ribbon,satin,s>0)
oval(trim,(0,1.131,.507),(.081,.083,.044),0x15323f,24,12)
oval(bow,(0,1.134,.527),(.065,.067,.046),lambda u,t:rgb(0x137b83).lerp(rgb(0x79fff3),.51*g(t-.23,.17)),24,14)
oval(bow,(-.016,1.162,.565),(.011,.009,.005),0xecfffa)
coat.finish(.72)
trim.finish(.31,.43)
bow.finish(.37,.16)


# 넓은 맞주름은 접힌 안쪽을 어둡게 칠하고 밑단에서 넓게 벌린다.
def pleat(u,t,k):
    a = tau*(u-.5)
    f = cos(14*a)
    groove = ((1-f)*.5)**8
    r = .524+.573*t**.96+(.011*f-.082*groove)*(.42+.58*t)
    return r*sin(a),-.215-2.29*t+.019*groove*t, (.703*r+.012)*cos(a)


skirt.grid(168,14,pleat,lambda u,t:rgb(black)*(.89+.05*cos(14*tau*u)-.33*(.5-.5*cos(14*tau*u))**6+.085*t),True)
loft(skirt,[(-2.456,1.012,.734),(-2.452,.001,.001)],edge,56)
skirt.finish(.78)

for s in (-1,1):
    c = .21*s
    loft(legs,[(-3.069,.142,.146),(-2.899,.14,.14),(-2.776,.147,.146),(-2.521,.182,.18),
               (-2.333,.197,.2),(-2.01,.186,.19),(-1.43,.19,.208)],0x4b3f49,26,(c,0))
    loft(shoes,[(-3.202,.001,.001,.087),(-3.2,.186,.309,.087),(-3.181,.198,.327,.085),
                (-3.139,.198,.33,.088),(-3.122,.19,.323,.088)],edge,32,(c,0))
    loft(shoes,[(-3.132,.19,.323,.086),(-3.1,.197,.333,.086),(-3.032,.192,.319,.082),
                (-2.991,.175,.272,.047),(-2.956,.161,.222,.026),(-2.93,.153,.184,.009),(-2.923,.131,.137)],0x2c2332,32,(c,0))
    for y,w,d,z in [(-3.132,.199,.332,.088),(-2.94,.16,.194,.016)]:
        tube(shoes,lambda t:(c+w*sin(tau*t),y,z+d*cos(tau*t)),.009,0x443644,36)
    def strap(u,t,k):
        a = pi*(u-.5)
        return c+.188*sin(a),-3.008+.111*cos(a)-.036*t,.144+.105*t
    shoes.grid(20,3,strap,0x483845)
    for t in (0,1):
        tube(shoes,lambda u:strap(u,t,None),.007,edge,18)
legs.finish(.76)
shoes.finish(.34,.13)


# 손목부터 손가락까지 줄이고 위팔과 아래팔은 같은 소매로 잇는다.
arm = Part('Sleeve')
human.upper,human.fore = .828,.872
human.wrist = human.upper+human.fore
base_hand = human.hand


def small_hand(*args):
    x,y,z = base_hand(*args)
    return .753*x-.077*smooth((-y-human.wrist)/.28),(y+human.wrist)*.69-human.wrist,.76*z


human.hand = small_hand
rings = [(-.149,.004),(-.137,.084),(-.102,.141),(-.053,.171),(.02,.18),(.19,.176),(.41,.158),
         (.621,.15),(.724,.144),(.81,.154),(.885,.153),(.975,.147),(1.17,.153),(1.395,.165),
         (1.489,.172),(1.491,.175),(1.545,.175),(1.55,.174),(1.556,.163),(1.56,.159),
         (1.682,.156),(1.696,.15),(1.696,.092),(1.625,.086)]


def sleeve(u,t,k):
    h,r = rings[round(t*(len(rings)-1))]
    r += .003*sin(7*tau*u+h*2)*g(h-.32,.5)+.009*cos(h*45+sin(tau*u*3))*g(h-.85,.179)
    return r*sin(tau*u),-h,r*cos(tau*u)*(1+.156*g(h,.329))


def wool(u,t):
    i = round(t*(len(rings)-1))
    if i>17:
        return ivory if i>18 else edge
    if i>=15:
        return gold
    return rgb(black)*(.91+.08*cos(6*tau*u+3*t))


arm.grid(24,len(rings)-1,sleeve,wool,True)
human.rig_arm(arm,lambda x,y,z:rgb(0xffd8d0).lerp(rgb(0xf48e84),.51*smooth((human.hand_space(x,y,z)[0]-104)/86)),
              shoulder_start=-.15,shoulder_span=.38,elbow_span=.21)

for obj in scene.objects:
    if obj.type=='MESH' and obj.data.shape_keys:
        for key in obj.data.shape_keys.key_blocks:
            key.value = 0
human.export(out)
