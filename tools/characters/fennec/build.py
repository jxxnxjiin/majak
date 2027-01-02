"""사막여우 만들기. README.md 의 순서대로 실행한다. Blender 는 쓰지 않는다."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from shared.anime import *

OUT = HERE.parents[2]/'public/3d/characters/figures/fennec/fennec.glb'
src, V = fit(HERE)
skin = src[0]
WIDE = 1.055
widen(src, V, WIDE)

# ---------- 도안 치수: 몸 가운데, 턱, 옆모습의 몸 중심을 기준으로 픽셀을 m 로 바꾼다
S = .00191
Y = lambda py: 1.543+(225.5-np.asarray(py, float))*S
X = lambda dx: np.asarray(dx, float)*S
CREAM, YELLOW, BROWN, WHITE = 0xfffdfb, 0xf5ab1c, 0x4a383f, 0xffffff
skin[3][:, :3] *= lin(0xffe8dd)
flat_ears(src, V)
TINT = np.array([.84,.60,.46])
two = np.pi*2

LOD.update(Lower=.66, Coat=.84, Top=.72, Ears=.8, Hair=.9, Lock=.9)

# ---------- 니트, 허리, 반바지
def shell(name, rows, col, n=56):
    R = np.array(rows, float); k = np.linspace(0, 1, len(R))
    def f(u, t):
        q = [np.interp(t, k, R[:,i]) for i in range(4)]; a = u*two
        return X(q[1]*np.sin(a)), Y(q[0]), X(q[3]+q[2]*np.cos(a))
    grid(name, n, (len(R)-1)*3, f, col)
rib = lambda u, t: lin(WHITE)*(1-.07*g(t-.34, .05))[:,None] # 골 없는 민무늬. 접힌 목깃 아래만 살짝 어둡다
belly = skin[3][np.argmin(np.linalg.norm(skin[1]-[0, 1.2, .1], axis=1)), :3]*TINT
shell('Top', [(226,21.5,22,-9),(229,23,24,-9),(236,22.5,23.5,-9),(243,23,24,-9),(246,24.5,25.5,-9),(252,34,30,-8),(262,46,36,-6),(280,47,42,-3),(300,45,45,0),(320,41,43,0),(333,39,41,0),(336,38.5,40.5,0),(335,36,38,0)], rib, 60)
shell('Top', [(226,21.5,22,-9),(230,19.5,20,-9),(240,19,20,-9)], rib, 40)
shell('Top', [(325,34,33,0),(345,33.5,32,0),(366,35,33,0)], lambda u, t: np.tile(belly, (len(u), 1)), 36)
shell('Top', [(361,36,34.5,0),(375,38,36,0),(400,41,40,0),(440,46,46,0),(490,52,50,0)], BROWN, 40)
shell('Top', [(374,39,37,0),(375,40,38.5,0),(396,42.5,41.5,0),(397,41,40,0)], WHITE, 40)
for a0, a1, b0, b1 in ((-17,-13,369,400), (13,17,369,400), (-17,17,369,373), (-17,17,396,400)): # 버클
    grid('Top', 4, 4, lambda u, t: (X(a0+(a1-a0)*u), Y(b0+(b1-b0)*t), X(42.5+0*u)), YELLOW)

leg('Lower', X, Y, [(452,23,27,46,-4), (480,33,36,50,-8), (500,41,42,52,-11), (501,41,41,51,-11)], BROWN, 30)
leg('Lower', X, Y, [(497,41,43,53,-11), (499,41,44,54,-11), (516,42,44.5,54,-11), (518,42,43,53,-11), (512,42,38,47,-11)], WHITE, 30, soft=1)
skin_leg = lambda u, t: np.tile(belly, (len(u), 1))*(1-.10*g(t-.42, .035)*np.maximum(0, np.cos(u*two)))[:,None]
leg('Lower', X, Y, [(480,38,33,38,-5), (520,38,31,35,-7), (560,39,28,32,-10), (600,41,25,29,-14), (640,46,23,26.5,-23), (680,55,24,27,-32), (710,61,24,26.5,-36), (740,64,21,24,-37), (770,65,18.5,21,-38)], skin_leg, 26)
sock = lambda u, t: np.where((np.abs(t-.28) < .085)[:,None], lin(YELLOW), lin(WHITE)*(1-.10*(np.cos(u*two*18) > .6))[:,None])
leg('Lower', X, Y, [(757,65,18.5,21,-38), (758,65,20.5,23,-38), (775,65,20.3,22.7,-38), (800,66,18.8,21,-39), (825,67,18,21,-38), (850,68,18,22,-36)], sock, 36, m=34, soft=1)
shoe('Lower', X, Y, [(-71,69,20,850,918), (-62,69,27,838,918), (-44,69,30,838,918), (-22,69,31,840,918), (0,69,32,850,918), (22,69,33,864,918), (44,69,33,872,918), (62,69,28,882,918), (71,69,16,896,918)], 0xf5eee6, 0x57464c, 26, 34, 15, grow=1.5)
for q in (-1, 1): # 발목 덧단, 찍찍이 끈, 옆 줄
    def ankle(u, t, q=q):
        b = t*two; r = 5.5; a = u*two; return X(q*68+(22+r*np.cos(b))*np.sin(a)), Y(834+5*np.cos(a)+(r+5)*np.sin(b)), X(-36+(25+r*np.cos(b))*np.cos(a))
    grid('Lower', 26, 10, ankle, YELLOW, flip=True)
    for z0, z1, y0, lift, col in ((-4,20,849,2.2,0xffffff), (27,38,866,1.0,YELLOW)):
        def strap(u, t, q=q):
            a = (u-.5)*2.7; z = z0+(z1-z0)*t; w, top = np.interp(z, [-22,0,22,44], [31,32,33,33]), np.interp(z, [-22,0,22,44], [840,850,864,872]); e = lift*np.minimum(1, 8*np.minimum(t, 1-t))
            return X(q*69+(w+e)*np.sign(np.sin(a))*np.abs(np.sin(a))**.75), Y(904-(904-top+e)*np.clip(np.cos(a), 0, 1)**.55), X(z)
        grid('Lower', 22, 6, strap, col)
def tail(u, t):
    y, cx, w, d, cz = smooth_rows([(478,0,3,3,-78), (495,2,20,20,-92), (530,8,45,42,-112), (570,15,60,56,-122), (610,22,62,60,-124), (650,27,48,48,-119), (685,29,27,27,-113), (708,28,12,12,-109), (722,25,1,1,-106)], t, 3); a = u*two
    k = 1+.035*np.sin(a*9+6*t)*sm(t*4); return X(cx+w*k*np.sin(a)), Y(y+4*np.sin(a*5)*np.sin(np.pi*t)), X(cz+d*k*np.cos(a))
def tail_color(u, t):
    edge_ = .60+.045*np.abs(((u*11) % 1)*2-1)+.02*np.sin(u*two*3); return np.where((t > edge_)[:,None], lin(0x5d4848), lin(0xfbe6cc)*np.ones((len(u), 1)))
grid('Lower', 66, 66, tail, tail_color, crisp=True)

# ---------- 점퍼: 앞이 열린 통
J = np.array([(258,50,38,-10),(266,62,42,-10),(285,65,47,-9),(310,66,52,-9),(345,70,58,-11),(400,90,72,-18),(440,107,84,-24),(464,111,87,-26),(468,113,89,-26),(482,114,90,-26),(496,110,87,-26)], float)
at = lambda py: [np.interp(py, J[:,0], J[:,i]) for i in (1, 2, 3)]
edge = lambda py: np.interp(py, [258,285,310,340,370,400,440,480,496], [30,41,37,34,35,39,48,59,62])
def coat(a, py, o=0): # a 는 앞에서 잰 각도
    w, h, c = at(py); return X((w+o)*np.sin(a)), Y(py), X(c+(h+o)*np.cos(a))
start = lambda py: np.arcsin(np.clip(edge(py)/at(py)[0], 0, .98))
pyj = lambda t: np.interp(t, np.linspace(0, 1, len(J)), J[:,0])
def wrap(u, t, o=0):
    py = pyj(t); s = start(py); return coat(s+(two-2*s)*u, py, o)
def coat_color(u, t):
    py = pyj(t); return np.where((py > 466)[:,None], lin(YELLOW), lin(CREAM))*(1-.10*g(py-462, 5))[:,None]
grid('Coat', 72, 34, wrap, coat_color, crisp=True)
grid('Coat', 48, 14, lambda u, t: wrap(u, t, -3), 0xd9b074, ink=0)
zip_y = np.linspace(272, 496, 40)
lining = lambda t: 258+80*t
for q in (-1, 1):
    tube('Coat', np.stack(coat(q*start(zip_y), zip_y, .5), 1), 2.9*S, BROWN, 8) # 지퍼 테두리
    grid('Coat', 5, 16, lambda u, t, q=q: coat(q*(start(lining(t))-.02-.25*(1-u)*(1-.62*t)), lining(t), 1.2), YELLOW, flip=q < 0)
    def pocket(u, t, q=q):
        e = np.sqrt(np.clip(1-np.abs(2*t-1)**8, 0, 1)); py = 384+66*t+(u-.5)*12*e; w, h, c = at(py); x = np.minimum(63+31*t+(u-.5)*17*e, w*.97)
        return X(q*x), Y(py), X(c+h*np.sqrt(np.clip(1-(x/w)**2, 0, 1))+2+2.5*np.sin(np.pi*u)**.5)
    grid('Coat', 6, 14, pocket, YELLOW, flip=q < 0)
# 등에 늘어진 모자: 목둘레에서 솟았다가 뒤로 처진다
def hood(u, t):
    a = .40+(two-.80)*u; b = np.clip((1-np.cos(a))/2, 0, 1)**1.5; e = sm(np.minimum(u, 1-u)/.10)
    pr = np.stack([24+3*b, 31+8*b, 50+20*e*(1-b)+6*b, 58+19*e*(1-b)+27*b, 56+12*e*(1-b)+28*b, 50+10*b])
    ph = np.stack([243-3*b, 232+3*b, 236+2*b, 255+10*b, 274+32*b, 288+50*b])
    i = np.clip((t*5).astype(int), 0, 4); f = t*5-i; n = np.arange(len(t))
    def curve(p):
        p0, p1, p2, p3 = p[np.maximum(i-1, 0), n], p[i, n], p[i+1, n], p[np.minimum(i+2, 5), n]
        return .5*(2*p1+(p2-p0)*f+(2*p0-5*p1+4*p2-p3)*f*f+(3*p1-p0-3*p2+p3)*f**3)
    r, y = curve(pr), curve(ph); side = np.where(u < .5, 1, -1); k = sm(np.minimum(u, 1-u)/.17); w = t-.5 # 끝은 깃처럼 좁아져 지퍼에 닿는다
    x0, y0, z0 = r*np.sin(a)*1.02, y+3*np.sin(a*6)*b*t, -9+r*np.cos(a)*(.80+.18*b); x1, y1, z1 = side*(33+7*w), 296+10*w, 42+4*np.sin(np.pi*t)-6*w
    bow_ = np.sin(np.pi*k)*(1-k); return X(x0*k+x1*(1-k)), Y(y0*k+y1*(1-k)), X(z0*k+z1*(1-k)+14*bow_)
grid('Coat', 64, 20, hood, lambda u, t: lin(YELLOW)*(1-.20*g(t-1, .22)-.18*g(t, .07))[:,None])

# ---------- 머리카락
DARK, MID, LITE = lin(0xd9b48e), lin(0xfff3e2), lin(0xffffff)
cy, cz = 1.690, -.028; RX, RY, RZ = .124, 1.822-1.690, .146
def tone(a, y, edge=1.):
    w = a+.05*np.sin(5.3*a+.7)+.022*np.sin(17*a+2); k = np.clip((.5+.28*np.sin(26*w)+.15*np.sin(61*w+1.3))*.55+.45, 0, 1)*edge
    c = DARK+(MID-DARK)*np.clip(k*1.25, 0, 1)[:,None]; z = .005*np.sin(19*a+1); s = sm((y-1.752-z)/.003)*sm((1.776+1.4*z-y)/.003)*(np.sin(13*a+.8*np.sin(27*a)) > -.2)
    c = c+(LITE-c)*(.55*s*edge)[:,None]; w = sm((1.612-y-.010*np.sin(23*a))/.030)[:,None] # 꼬리와 같은 갈색으로 물든 머리끝
    return c+(lin(0x8a5a3c)-c)*.85*w
def dome(a, y, o=0):
    k = np.sqrt(np.clip(1-(np.maximum(y-cy, 0)/RY)**2, 0, 1)); return (RX+o)*k*np.sin(a), y, cz+(RZ+o)*k*np.cos(a)
def drop(t, end, top=.34, start=.05):
    return np.where(t < top, cy+RY*np.cos((start+(1-start)*t/top)*np.pi/2), cy+(end-cy)*np.clip((t-top)/(1-top), 0, 1))
# 두피를 머리색으로
P = skin[1]; w = np.maximum(sm((P[:,1]-1.700)/.006), sm((-P[:,2]-.048*sm((1.625-P[:,1])/.03))/.012)*sm((P[:,1]-1.598)/.014)); skin[3][:,:3] = skin[3][:,:3]*(1-w[:,None])+DARK*w[:,None]
def bob(a, t, o, end, flare=0): # 목 쪽으로 오므라들었다가 끝이 밖으로 뻗친다
    y = drop(t, end); e = np.clip((t-.62)/.38, 0, 1); return dome(a, y+.36*flare*e**3, .003+o-.030*sm((1.66-y)/.12)+flare*e**2.2)
under = lambda u: (2*u-1)*np.pi
grid('Hair', 64, 16, lambda u, t: bob(under(u), t, -.004, np.where(np.abs(under(u)) < 1.0, 1.685, 1.592+.010*np.sin(31*under(u)))), lambda u, t: tone(under(u), drop(t, 1.59), .62))
rng = np.random.RandomState(11)
for ring, (n, lo, hi, of) in enumerate(((21, 210, 228, .002), (17, 188, 212, .006))): # 안쪽은 길고 바깥쪽은 짧고 더 뻗친다
    ed = np.linspace(1.0, two-1.0, n+1)+rng.uniform(-.05, .05, n+1)
    for i in range(n):
        c = (ed[i]+ed[i+1])/2; fl = (.006+.018*rng.rand()+.014*np.abs(np.sin(c))*ring)*(1 if rng.rand() > .2 else .2)
        leaf('Hair', tone, lambda a, t, o, end, fl=fl, of=of: bob(a, t, o+of*sm(t*2), end, fl), ed[i]-.05, ed[i+1]+.05, float(Y(lo+(hi-lo)*rng.rand())), 5, 16, .0045, .98, .5+.35*np.sign(np.sin(c)), inner=ring == 1, ts=.50)
# 앞머리: 이마가 조금 보이게 뾰족한 덩어리 몇 개
def fr(a, t, o, end):
    y = drop(t, end, .55, .03); return dome(a, y, .003+.008*sm(t*1.2)+o-.022*sm((1.735-y)/.07))
for a0, a1, e, pt, of in ((-1.12,-.66,178,.20,0), (-.80,-.36,151,.20,.003), (-.50,-.06,161,.85,.005), (-.16,.20,166,.55,.007), (.08,.44,160,.30,.004), (.36,.76,149,.80,.003), (.66,1.12,178,.80,0)):
    leaf('Hair', tone, lambda a, t, o, end, of=of: fr(a, t, o+of, end), a0, a1, float(Y(e)), 7, 16, .005, .97, pt, ts=.42)
# 얼굴 옆으로 내려오는 머리
def sidehair(s_, x0, dz, bend):
    def f(a, t, o, end):
        y = drop(t, end, .34, .10); u = (a-1.0)/.4; x, _, z = dome(a, y, .006+o); w = sm((1.76-y)/.16)
        x2 = x0+.034*u+bend*sm((1.60-y)/.07); z2 = .050+dz+o-.012*u; return s_*(x+(x2-x)*w), y, z+(z2-z)*w
    return f
for s_ in (-1, 1):
    for a0, a1, x0, dz, e, bend in ((1.0,1.34,.079,.010,199,-.010), (1.08,1.50,.086,.000,227,-.006), (1.25,1.70,.098,-.014,221,.014)):
        q = (a0, a1) if s_ > 0 else (a1, a0); leaf('Lock', tone, sidehair(s_, x0, dz, bend), q[0], q[1], float(Y(e)), 6, 20, .005, .98, .4, ts=.45)
# 더듬이 머리
k = np.linspace(0, 1, 30); c = np.array([(-7,90,26),(-20,76,33),(-25,59,36),(-16,46,33),(0,42,26),(14,47,17),(20,61,11)], float); p = np.stack([np.interp(k, np.linspace(0, 1, 7), c[:,i]) for i in range(3)], 1)
for _ in range(5): p[1:-1] = .25*p[:-2]+.5*p[1:-1]+.25*p[2:]
tube('Hair', np.stack([X(p[:,0]), Y(p[:,1]), X(p[:,2])], 1), .0078*np.sin(np.pi*np.clip(.16+.84*k, 0, 1))**.8+.0004, 0xfff3e2, 8)
# 노란 X 머리핀
def bar(p0, p1, wd, o):
    p0, p1 = np.array(p0, float), np.array(p1, float); d = (p1-p0)/np.linalg.norm(p1-p0); nn = np.array([-d[1], d[0]])
    def f(u, t):
        q = p0+(p1-p0)*t[:,None]+nn*((u-.5)*wd)[:,None]; y = Y(q[:,1]); R = RX+.020; kk = np.sqrt(np.clip(1-(np.maximum(y-cy, 0)/(RY+.014))**2, .01, 1)); s = np.clip(X(q[:,0])/(R*kk), -.97, .97)
        rise = o+.007*np.minimum(1, 8*np.minimum(u, 1-u))*np.minimum(1, 12*np.minimum(t, 1-t)); return (R+rise)*kk*s, y, cz+(RZ+.020+rise)*kk*np.sqrt(1-s*s)
    grid('Ears', 8, 14, f, lambda u, t: lin(YELLOW)*(1.08-.30*((np.abs(u-.5) > .43) | (np.abs(t-.5) > .47)))[:,None])
bar((17,117), (66,153), 11, 0); bar((49,115), (28,143), 11, .003)

# ---------- 큰 귀: 안쪽 변과 바깥쪽 변 사이를 오목하게 잇는다
def smooth_edge(E):
    E = np.array(E, float); q = np.stack([np.interp(np.linspace(0, 1, 40), np.linspace(0, 1, len(E)), E[:,i]) for i in (0, 1)], 1)
    for _ in range(10): q[1:-1] = .25*q[:-2]+.5*q[1:-1]+.25*q[2:]
    return q
E1 = smooth_edge([(-22,90),(-40,72),(-60,54),(-82,37),(-104,20),(-119,12)]); E2 = smooth_edge([(-84,152),(-103,128),(-118,98),(-127,62),(-128,34),(-122,13)])
on = lambda E, t: np.stack([np.interp(t, np.linspace(0, 1, len(E)), E[:,i]) for i in (0, 1)], 1)
def ear_color(u, t):
    rim = np.clip(sm((.30-u)/.03)+sm((u-.955)/.02)+sm((t-.965)/.01), 0, 1); pink = lin(0xf5bda6)*(1-.18*g(u-.34, .05))[:,None]; return pink*(1-rim[:,None])+(lin(0xfbe8d0)+(lin(0x8a5a3c)-lin(0xfbe8d0))*sm((t-.72-.05*np.sin(u*9))/.10)[:,None])*rim[:,None]
for q in (-1, 1):
    def ear(u, t, front, q=q):
        p = on(E1, t)*(1-u)[:,None]+on(E2, t)*u[:,None]; d = 27*(1-t**1.7)+1.5
        z = -20+.25*d*(1-2*u)+(-.62*d*np.sin(np.pi*u)**.8 if front else -1.05*d*np.sin(np.pi*u)**.6); return X(-q*p[:,0]), Y(p[:,1]), X(z)
    grid('Ears', 24, 26, lambda u, t: ear(u, t, True), ear_color, flip=q < 0)
    grid('Ears', 18, 22, lambda u, t: ear(u, t, False), lambda u, t: (lin(0xfbe8d0)+(lin(0x8a5a3c)-lin(0xfbe8d0))*sm((t-.72-.05*np.sin(u*9))/.10)[:,None])*(1-.10*g(t, .2))[:,None], flip=q > 0)
    def fluff(u, t, q=q): # 귀 안쪽 털: 뿌리에서 한 덩어리로 부풀고 끝만 몇 번 갈라진다
        f = (u*3) % 1; tip = (1-np.abs(2*f-1)**2.1)*(.62+.38*np.sin(np.pi*u)); reach = (17*np.sin(np.pi*np.clip(u, 0, 1))**.8+17*tip)*t
        return X(-q*(-42-38*u-.88*reach)), Y(82+64*u-(.42+.25*(1-2*u))*reach), X(-25+6*np.sin(np.pi*np.clip(t, 0, 1))**.8-6*t)
    grid('~Ears', 75, 8, fluff, lambda u, t: lin(0xfff6ec)*(.90+.10*t)[:,None], flip=q > 0)

# ---------- 게임 형식으로 내보내기
settle(('Hair', 'Lock', 'Ears'))
EYE = widen_eyes(src, V, (WIDE*.0413, 1.6392), .12, .038) # 눈머리를 안쪽으로 당겨 두 눈 사이를 좁힌다
EYE = (EYE[0]+.0032, EYE[1]) # 눈동자가 눈머리에 몰리지 않게 가운데로
face_parts(src, V, TINT, EYE, (0.0355, 0.0432), lambda P: (P[:,1] > 1.535) | ((P[:,1] > 1.475) & (np.abs(P[:,0]) < .046) & (P[:,2] > -.065)), .5, tufts=(('up',.70,.140,44,.090), ('up',.88,.185,54,.095)))
for nm in ('Hair', 'Lock', 'Ears'):
    for p in parts[nm]: add(nm, (H(p[0]), None), p[1], p[2])
for nm in ('Top', 'Coat'):
    for p in parts[nm]: add('Coat', (B(p[0]), None), p[1], p[2])
for p in parts['Lower']: add('Lower', (B(p[0]), None), p[1], p[2])
sleeve([(-.22,.01),(-.18,.12),(-.08,.20),(.10,.235),(.40,.24),(.70,.245),(.74,.246)], CREAM)
sleeve([(.72,.250),(.74,.256),(1.02,.270),(1.05,.262)], YELLOW)
sleeve([(1.02,.262),(1.2,.275),(1.5,.290),(1.8,.285),(2.0,.25),(2.10,.185),(2.12,.165)], CREAM)
sleeve([(2.08,.165),(2.12,.180),(2.36,.172),(2.42,.165),(2.43,.140),(2.34,.12)], WHITE)
arm_skin(src, skin[3][:,:3]*TINT)
export(OUT)
