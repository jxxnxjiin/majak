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


# 턱에서 이마까지 폭, 얼굴 앞면과 뒤통수를 따로 정한다.
face, eyes, ink = Part('Face', moods[1:]), Part('Eyes', moods), Part('Lids', moods)
contour = [
    (-.648,.001,.331,.33),(-.636,.081,.38,.205),(-.598,.159,.418,.068),
    (-.524,.264,.456,-.085),(-.421,.372,.482,-.28),(-.314,.451,.504,-.411),
    (-.192,.496,.525,-.508),(-.063,.52,.532,-.56),(.084,.523,.543,-.569),
    (.233,.517,.533,-.546),(.387,.478,.469,-.485),(.542,.371,.349,-.379),
    (.643,.228,.204,-.24),(.696,.001,-.027,-.028)]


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
    q = max(0,1-(x/w)**2)
    cheek = (.009+.008*(k=='happy'))*g(a-.288,.136)*g(y+.218,.109)
    bridge = .05*g(x,.064)*g(y+.151,.151)+.049*g(x,.053)*g(y+.243,.045)
    lip = .018*g(x,.121)*g(y+.387,.061)
    socket = .017*g(a-.218,.145)*g(y+.057,.095)
    return z+d*q**.425+(bridge+lip+cheek-socket)*q


def headpoint(u,t,k):
    a = (u-.5)*pi
    y = .024-.672*cos(pi*t)
    w,d,z = profile(y)
    x = w*sin(a)
    return x,y,depth(x,y,k)


def makeup(u,t):
    x,y,z = headpoint(u,t,'rest')
    a = abs(x)
    c = rgb(0xffe5e0)
    for hue,f in [(0xd18c88,.42*smooth((a-.34)/.17)+.37*smooth((y-.038)/.119)+.22*smooth((-y-.46)/.19)),
                  (0xf58089,.215*g(a-.324,.133)*g(y+.224,.081)),
                  (0xdf8077,.34*g(x,.063)*g(y+.264,.044)),
                  (0xa95360,.47*g(a-.249,.164)*g(y-.012,.069)),
                  (0xf28c8b,.28*g(x,.132)*g(y+.39,.048))]:
        c = c.lerp(rgb(hue),f)
    return c.lerp(rgb(0xd8958a),smooth((.208-z)/.27))


def nape(u,t,k):
    a = (.5+u)*pi
    y = .024-.672*cos(pi*t)
    w,d,z = profile(y)
    return w*sin(a),y,z+d*cos(a)


face.grid(80,55,headpoint,makeup)
face.grid(16,55,nape,lambda u,t:makeup(0,t))
for s in (-1,1):
    oval(face,(s*.492,-.14,.066),(.071,.121,.067),0xffb9ae,12,8)
    oval(face,(s*.526,-.136,.123),(.034,.071,.029),0xd7827e)
    def nostril(u,t,k):
        x,y = s*(.015+.027*u),-.275+(.004+.004*t)*sin(pi*u)
        return x,y,depth(x,y,k)+.004
    face.grid(9,1,nostril,0xb66967,s<0)
oval(face,(-.007,-.232,depth(-.007,-.232)+.001),(.01,.004,.003),0xfff1e6,8,4)


# 입은 다문 채 입꼬리와 아랫입술만 살짝 움직인다.
def mouth(u,t,k):
    v = u*2-1
    q = 1-v*v
    x = v*{'rest':.097,'happy':.117,'sad':.087}[k]
    y = -.388+.003*g(v,.23)+{'rest':.004*v*v,'happy':.024*v*v+.005*v+.007,'sad':-.016*v*v-.006}[k]
    if section=='top':
        y += (.011+.005*g(abs(v)-.27,.19))*t*q**.69
    elif section=='bottom':
        y -= .021*t*q**.83
    else:
        y += .009*(t-.51)*smooth(q*9)
    return x,y,depth(x,y,k)+(.008 if section=='line' else .004)


for section,dye in [('top',lambda u,t:rgb(0xbf5261).lerp(rgb(0xef9d99),t)),
                    ('bottom',lambda u,t:rgb(0xe16a7d).lerp(rgb(0xffb8ae),t)),
                    ('line',0x701d33)]:
    face.grid(26,3,mouth,dye,section=='bottom')
face.finish(.86)


for s in (-1,1):
    def eye(u,t,k,dy=0,pad=0):
        x = .09+.305*u
        q = sin(pi*u)**.625
        line = -.084+.012*u+.009*u**5
        lo,hi = line-(.07+.012*u)*q,line+(.068-.008*u)*q
        if k=='blink':
            hi = lo = line-.042*q
        if k=='happy':
            hi = lo = -.096+.047*q+.028*u
        if k=='sad':
            hi += (.024-.066*u)*q-.036*u
            lo -= .036*u
        y = mix(lo,hi,t)+dy
        z = depth(x,y,k)+.006+.018*q*sin(t*pi)*(k not in ('happy','blink'))
        return s*x,y,z+pad

    def white(u,t,k):
        x,y,z = eye(u,t,k)
        if k=='rest':
            eyes.uv.append((.5+(x-s*.231)/.178,.5+(y+.069)/.194))
        return x,y,z
    eyes.grid(40,12,white,lambda u,t:rgb(0xfffbfc).lerp(rgb(0x815162),.6*t**4+.28*(2*u-1)**6),s<0)

    def liner(u,t,k):
        v = min(.963,u*1.143)
        tail = u*1.143-v
        width = (.016+.025*v**1.48)*smooth(u*9)*smooth((1-u)*6)
        x,y,z = eye(v,1,k,width*(t-.28),.006)
        return x+s*.373*tail,y+tail*(.028+.58*tail),z-tail*.282
    ink.grid(48,4,liner,lambda u,t:rgb(0x140f1d).lerp(rgb(0x532439),.47*t**4),s<0)
    for j in range(4):
        def lash(u,t,k):
            v = .596+.092*j+.074*u*(1-t)**1.7
            x,y,z = eye(v,1,k,.008,.011)
            return x+s*(.019+.011*j)*t,y+.009*t+(.027-.002*j)*t*t,z-.005*t
        ink.grid(2,6,lash,0x1f1221,s<0)
    ink.grid(36,2,lambda u,t,k:eye(u,0,k,-.009*t*u*sin(pi*u)**.47,.004),0x8e4654,s>0)
    ink.grid(36,1,lambda u,t,k:eye(u,1,k,(.041+.0045*t)*sin(pi*u)**.8,.003),0xb5787c,s<0)
    for j in range(3):
        def lower(u,t,k):
            x,y,z = eye(.71+.076*j+.028*u*(1-t),0,k,-.002,.007)
            return x+s*.013*t,y-.014*t,z
        ink.grid(1,3,lower,0x703843,s>0)
    def brow(u,t,k):
        x = .112+.271*u
        y = .073+.019*sin(pi*u)-.008*u+(t-.5)*.021*sin(pi*u)**.61
        y += .012*(k=='happy')+(.039-.077*u)*(k=='sad')
        return s*x,y,depth(x,y)+.005
    ink.grid(28,3,brow,lambda u,t:rgb(0x443042).lerp(rgb(0x906168),.42*u),s<0)
ink.finish(.9)
eyes.finish()


# 둥근 정수리에서 일자 앞머리와 허리까지 내려오는 뒷머리를 나눈다.
hair, locks, fall = Part('Hair'),Part('Lock'),Part('Fall')


def dome(a,b,r=0):
    f = sin(b)
    x = (.633+r)*f*sin(a)
    return Vector((x,.019+(.749+r)*cos(b)-.008*g(x,.056)*g(b,.23),-.033+(.656+r)*f*cos(a)))


def silk(u,t,j=0):
    dye = .29+.147*sin(13*u+j*2.4)+.28*sin(pi*u)+.097*cos(27*u+j)
    return rgb(0x131324).lerp(rgb(0x393950),dye)


def strands(part,n,m,fn,j,reverse):
    start = len(part.uv)
    part.grid(n,m,fn,lambda u,t:silk(u,t,j),reverse)
    for i in range(start,len(part.points)):
        x,z,y = part.points[i]
        part.uv[i] = ((j+part.uv[i][0]/(n*.12))*.88,y)


hair.grid(42,20,lambda u,t,k:dome((u-.5)*1.836,1.364*t,-.003),0x19192b,True)
hair.uv = [(u,.194) for u,v in hair.uv]
cuts = [-.918,-.771,-.673,-.476,-.37,-.256,-.103,.014,.182,.299,.442,.574,.694,.826,.915]
for j,(a,b) in enumerate(zip(cuts,cuts[1:])):
    def bang(u,t,k):
        v = 2*u-1
        angle = mix(a-.008,b+.008,u)-.009*v*t**12+.016*sin(3*t+j*.78)*t
        end = 1.402+.036*angle**2+.006*cos(j*4)-.003*v*v+.002*sin(5*u+j)
        return dome(angle,t*end,(.007+.0025*sin(pi*u)+.0006*sin(12*u+j))*smooth(t*4))
    strands(hair,8,20,bang,j,True)


def curtain(a,t,extra=0):
    b = min(pi/2,t*pi*1.5)
    p = dome(a,b,extra*smooth(t*10))
    l = max(0,(3*t-1)/2)
    front = smooth((2.16-abs(a))/1.28)
    turn = smooth((l-.083)/.414)
    width = .665+.082*smooth((l-.28)/.58)-.021*l**9
    h = 2.353-.036*cos(a*3)+.008*sin(a*24)-.151*front
    behind = Vector(((width+extra)*sin((pi-abs(a))*.704)*(1 if a>0 else -1),.019,
                      -.562-(.166+extra)*cos((pi-abs(a))*.94)-.023*sin(pi*l)))
    p = p.lerp(behind,turn)
    p.x *= 1+.052*g(l-.472,.219)*g(abs(a)-1.53,.672)
    p.y -= l*h
    p.z -= .076*front*g(l-.181,.164)*smooth(t*4)
    return p


fall.grid(88,33,lambda u,t,k:curtain(.853+u*(tau-1.706) if u<=.5 else -.853-(1-u)*(tau-1.706),t,-.005),0x18172a,True)
fall.uv = [(u,-.56) for u,v in fall.uv]
for s in (-1,1):
    for j in range(15):
        part = locks if j<4 else fall
        def length(u,t,k):
            v = u*2-1
            a = .851+(j+u)*.153+v*(.009-.013*t**13)+.01*sin(5*t+j)*t
            p = curtain(s*a,t,.008+.0022*sin(pi*u)+.0005*cos(10*u+j))
            p.y += t**12*(.014*v*v+.005*sin(7*u+j))
            return p
        strands(part,8,36,length,j+15+s*17,s>0)
    # 귀 앞 옆머리는 어깨 앞에서 모인다. 옆에서 봐도 얇은 면이 되지 않게 닫는다.
    def side(u,t,k):
        v = tau*u
        l = max(0,t-.25)/.75
        w = .146*(1-.29*l**2-.71*l**8)*smooth(t*4)
        a = .975+w*cos(v)
        p = dome(s*a,min(pi/2,.2+5.48*t),.003+w*.264*sin(v))
        p.y -= l*(1.728-.038*cos(v)*w)
        p.x += s*(.011*sin(5*l)-.029*g(l-.43,.19)-.031*l**3)*smooth(5*l)
        p.z += (.014*smooth((l-.32)/.36)-.082*g(l-.35,.19))*smooth(7*l)
        return p
    strands(locks,28,42,side,61,s<0)
for part in (hair,locks,fall):
    part.finish(.52)


coat,trim,bow = Part('Jacket'),Part('Trim'),Part('Bow')
skirt,legs,shoes = Part('Skirt'),Part('Legs'),Part('Shoes')
black, lapel, edge, gold, ivory = 0x34313e,0x403b4a,0x171421,0xffc468,0xfff6f4
rows = [(-.534,.703,.476),(-.497,.704,.475),(-.294,.663,.448),(-.052,.586,.403),
        (.188,.533,.361),(.31,.525,.36),(.454,.54,.38),(.68,.584,.417),(.895,.621,.433),
        (1.081,.635,.415),(1.243,.65,.365),(1.374,.684,.295),(1.466,.645,.252),
        (1.521,.476,.222),(1.558,.195,.191)]


def chest(x,y,pad=0):
    i = next((i for i in range(len(rows)-1) if y<=rows[i+1][0]),len(rows)-2)
    h,w,d = rows[i]
    end,w1,d1 = rows[i+1]
    f = (y-h)/(end-h)
    return x,y,mix(d,d1,f)*sqrt(max(0,1-(x/mix(w,w1,f))**2))+pad


# 허리 다트와 접힌 옆솔기로 재킷의 선을 잡는다.
def jacket(u,t,k):
    a = tau*u
    h,w,d = rows[round(t*(len(rows)-1))]
    r = .009*sin(26*h+3.2*cos(4*a))*g(h-.24,.28)*sin(a)**2
    r -= .009*g(abs(sin(a))-.54,.064)*g(h-.357,.621)
    return (w+r)*sin(a),h,(d+r)*cos(a)


coat.grid(72,len(rows)-1,jacket,lambda u,t:rgb(black)*(.89+.11*sin(pi*t)+.055*cos(8*tau*u)))
loft(coat,[(1.47,.184,.165),(1.625,.151,.155,.008),(1.82,.147,.151,.032),
           (1.955,.168,.176,.046),(2.139,.206,.195,.065)],
     lambda u,t:rgb(0xffd8cc).lerp(rgb(0xba736c),.56*smooth(t*1.22)))
loft(coat,[(1.487,.214,.216),(1.555,.211,.222),(1.695,.184,.195),(1.71,.161,.16)],ivory)
tube(coat,lambda t:chest(.113-.018*t,-.531+.891*t,.006),.007,edge)
tube(coat,lambda t:(.702*sin(tau*t),-.527,.476*cos(tau*t)),.009,edge,56)
for s in (-1,1):
    # 셔츠와 두 단으로 포갠 재킷 깃
    def panel(part,vertices,color,pad):
        def point(u,t,k):
            x,y = Vector(vertices[0]).lerp(Vector(vertices[1]),u).lerp(Vector(vertices[2]).lerp(Vector(vertices[3]),u),t)
            return chest(s*x,y,pad+.012*sin(pi*u))
        part.grid(10,13,point,color,s>0)
        return point
    panel(coat,[(0,1.558),(.188,1.525),(0,.381),(.006,.381)],ivory,.029)
    def collar(u,t,k):
        x = mix(.012+.118*t,.18+.112*t,u)
        y = mix(1.704-.053*u,1.274+.189*u,t)
        return s*x,y,.211-.123*u*u+.205*t+.032*t*(1-u)
    coat.grid(10,7,collar,ivory,s>0)
    for u in [0,1]:
        tube(coat,lambda t:collar(u,t,None),.006,0xcab9b8,10)
    tube(coat,lambda u:collar(u,0,None),.006,0xcab9b8,10)
    for quad in [[(.181,1.527),(.323,1.473),(.239,1.095),(.452,1.205)],
                 [(.239,1.095),(.451,1.012),(.002,.411),(.002,.317)]]:
        panel_fn = panel(coat,quad,lapel,.038)
        for line in [(1,0,1,1),(0,1,1,1)] if quad[0][1]>1.25 else [(0,0,1,0),(1,0,1,1)]:
            a,b,c,d = line
            tube(trim,lambda t:panel_fn(mix(a,c,t),mix(b,d,t),None),.011,gold,14,6)
    pocket = panel(coat,[(.274,.075),(.513,.138),(.31,-.072),(.55,-.01)],lapel,.021)
    for x in [0,1]:
        tube(coat,lambda t:pocket(x,t,None),.007,edge,6)
    tube(trim,lambda t:pocket(t,1,None),.009,gold,12)
    tube(coat,lambda t:pocket(t,0,None),.009,edge,12)
for y in [.216,-.028,-.268]:
    x,y,z = chest(.038,y,.016)
    oval(trim,(x,y,z),(.054,.054,.029),0x905430,16,8)
    oval(trim,(x,y,z+.016),(.045,.045,.03),gold,16,9)
    oval(trim,(x-.01,y+.016,z+.041),(.014,.01,.006),0xfff3c4,8,5)


def satin(u,t):
    return rgb(0x006072).lerp(rgb(0x13ccc9),.39+.16*sin(pi*u)+.17*cos(6*u)*cos(4*t)+.19*g(t-.81,.107))


for s in (-1,1):
    def loop(u,t,k):
        v = 2*u-1
        return s*(.038+.295*t-.021*t*v**4),1.362+v*(.05+.072*sin(1.88*t))+.013*t, .459+.057*sin(2.8*t)-.032*cos(5*v)*(1-t)-.039*v*v*t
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
        return s*x,1.342-t*(.881-.078*u+.007*sin(2*pi*u)),.465+.062*sin(pi*t)-.01*t+.009*cos(5*u)
    bow.grid(10,18,ribbon,satin,s>0)
oval(trim,(0,1.356,.507),(.081,.083,.044),0x15323f,24,12)
oval(bow,(0,1.359,.527),(.065,.067,.046),lambda u,t:rgb(0x137b83).lerp(rgb(0x79fff3),.51*g(t-.23,.17)),24,14)
oval(bow,(-.016,1.387,.565),(.011,.009,.005),0xecfffa)
coat.finish(.72)
trim.finish(.31,.43)
bow.finish(.37,.16)


# 넓은 맞주름은 접힌 안쪽을 어둡게 칠하고 밑단에서 넓게 벌린다.
def pleat(u,t,k):
    a = tau*(u-.5)
    f = cos(14*a)
    groove = ((1-f)*.5)**8
    r = .615+.544*t**1.23+(.016*f-.091*groove)*(.53+.47*t)
    return r*sin(a),-.38-3.263*t+.025*groove*t+.009*t*sin(5*a), (.671*r+.018)*cos(a)


skirt.grid(168,14,pleat,lambda u,t:rgb(black)*(.89+.05*cos(14*tau*u)-.33*(.5-.5*cos(14*tau*u))**6+.085*t),True)
loft(skirt,[(-3.596,1.069,.729),(-3.595,.001,.001)],edge,56)
skirt.finish(.78)

for s in (-1,1):
    c = .232*s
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
legs.points = [(x,y,z-1.323+.39*max(0,z+2.92)) for x,y,z in legs.points]
shoes.points = [(x,y*1.08,z-1.323) for x,y,z in shoes.points]
legs.finish(.76)
shoes.finish(.34,.13)


# 둥근 소매산과 팔꿈치의 잔주름, 흰 셔츠 커프스를 한 장으로 잇는다.
arm = Part('Sleeve')
human.upper,human.fore = 1.083,1.107
human.wrist = human.upper+human.fore
base_hand = human.hand


def fitted_hand(*args):
    x,y,z = base_hand(*args)
    return .887*x-.063*smooth((-y-human.wrist)/.31),(y+human.wrist)*.87-human.wrist,.899*z


human.hand = fitted_hand
rings = [(-.145,.006),(-.134,.108),(-.101,.164),(-.048,.195),(.022,.201),(.19,.192),(.442,.183),
         (.741,.176),(.887,.16),(.948,.165),(1.016,.163),(1.079,.164),(1.145,.161),(1.285,.161),
         (1.532,.168),(1.792,.173),(1.952,.18),(1.954,.183),(1.999,.183),(2.001,.183),(2.013,.165),
         (2.016,.156),(2.159,.156),(2.172,.151),(2.172,.098),(2.115,.092)]


def sleeve(u,t,k):
    h,r = rings[round(t*(len(rings)-1))]
    r += .003*sin(7*tau*u+h*2)*g(h-.32,.5)+.009*cos(h*32+1.7*sin(tau*u*3))*g(h-1.08,.18)
    return r*sin(tau*u),-h,r*cos(tau*u)*(1+.203*g(h,.329))


def wool(u,t):
    i = round(t*(len(rings)-1))
    if i>19:
        return ivory if i>20 else edge
    if i>=17:
        return gold
    return rgb(black)*(.91+.08*cos(6*tau*u+3*t))


arm.grid(24,len(rings)-1,sleeve,wool,True)
human.rig_arm(arm,lambda x,y,z:rgb(0xffd8d0).lerp(rgb(0xf48e84),.51*smooth((human.hand_space(x,y,z)[0]-104)/86)),
              shoulder_start=-.144,shoulder_span=.348,elbow_span=.285)

for obj in scene.objects:
    if obj.type=='MESH' and obj.data.shape_keys:
        for key in obj.data.shape_keys.key_blocks:
            key.value = 0
human.export(out)
