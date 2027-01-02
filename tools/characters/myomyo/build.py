"""묘묘 만들기. README.md 의 순서대로 실행한다. Blender 는 쓰지 않는다."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from shared.anime import *

OUT = HERE.parents[2]/'public/3d/characters/figures/myomyo/myomyo.glb'
src, V = fit(HERE)
skin = src[0]
WIDE = 1.055
widen(src, V, WIDE)

# ---------- 도안 치수: 몸 가운데, 턱, 옆모습의 몸 중심을 기준으로 픽셀을 m 로 바꾼다
S = .00196
Y = lambda py: 1.543+(180-np.asarray(py, float))*S
X = lambda dx: np.asarray(dx, float)*S
CREAM, RED, PLUM, GOLD, BRANCH, LEAF = 0xfaeee2, 0xb0142a, 0x4a2432, 0xd9a036, 0x5a3a34, 0xc08a3a
skin[3][:, :3] *= lin(0xffeae0)
flat_ears(src, V)
flat_ears(src, V, .071, 1.612) # 눈꼬리 아래만 더 눌러 귓불이 볼 옆으로 나오지 않게 한다
two = np.pi*2

LOD.update(Jacket=.82, Lower=.64, Hair=.77, Lock=.9, Ears=.85, Trim=.66, Flowers=.85)

# ---------- 저고리: 앞이 아래로 갈라진 통
J = np.array([(198,23,23,-9),(203,36,31,-9),(209,57,38,-8),(226,56,43,-7),(250,50,46,-6),(285,46,44,-5),(315,47,44,-5),(345,57,52,-6),(370,66,61,-7),(396,74,69,-8)], float)
at = lambda py: [np.interp(py, J[:,0], J[:,i]) for i in (1, 2, 3)]
gap = lambda py: np.interp(py, [332,345,370,396], [0,5,15,26])
def coat(a, py, o=0):
    w, h, c = at(py); return X(w*np.sin(a))+o*np.sin(a), Y(py), X(c+h*np.cos(a))+o*np.cos(a)
slit = lambda py: np.arcsin(np.clip(gap(py)/at(py)[0], 0, .9))
pyj = lambda t: np.interp(t, np.linspace(0, 1, len(J)), J[:,0])
def jacket(u, t, o=0): py = pyj(t); s = slit(py); return coat(s+(two-2*s)*u, py, o)
cloth('Jacket', jacket, 76, 36, CREAM, 0xcdb7a8, .003)
def on(dx, py, o=.004, back=False): # 저고리 겉면의 점
    w, h, c = at(py); s = np.clip(np.asarray(dx, float)/w, -.98, .98); k = np.sqrt(1-s*s); d = -1 if back else 1; return X(w*s)+o*s, Y(py), X(c+d*h*k)+d*o*k
def line(pts, r, col, name='Trim', back=False, o=.002, n=8):
    p = np.array(pts, float); k = np.linspace(0, len(p)-1, (len(p)-1)*n+1); q = [np.interp(k, np.arange(len(p)), p[:,i]) for i in (0, 1)]; tube(name, np.stack(on(q[0], q[1], o, back), 1), r, col, 6)
line([(0,201),(0,225),(0,255),(0,290),(0,332)], .0034, GOLD)
hp = np.linspace(332, 396, 20); k = np.linspace(0, 1, 90)
for q in (-1, 1): tube('Trim', np.stack(coat(q*slit(hp), hp, .002), 1), .0036, GOLD, 6)
tube('Trim', np.stack(jacket(k, 1+0*k, .002), 1), .0036, GOLD, 6)
# 매듭 단추 넷
for py in (214, 249, 288, 327):
    for q in (-1, 1):
        for cx, rx, ry, dy in ((6.5,4.5,3.6,0), (13.5,3.6,2.6,-2.2), (13.5,3.6,2.6,2.2)):
            b = np.linspace(0, two, 16); tube('Trim', np.stack(on(q*(cx+rx*np.cos(b)), py+dy+ry*np.sin(b), .005), 1), .0021, GOLD, 5)
    ball('Trim', tuple(float(v) for v in on(0., float(py), .008)), (.0068, .0068, .005), GOLD, 12, 8)
# 세운 깃: 붉은 천에 금테, 앞이 벌어진다
neck = lambda a: 181+19*np.clip(1-np.abs(a)/.85, 0, 1)**1.2
def collar(u, t, o=0):
    a = (u-.5)*two; py = neck(a)*(1-t)+203*t; r = 21+2.5*t**2; return X((r+o)*np.sin(a)), Y(py), X(-9+(r+1.5+o+2.5*np.maximum(0, -np.cos(a)))*np.cos(a))
grid('Trim', 48, 6, collar, RED); grid('Trim', 48, 3, lambda u, t: collar(u, t*.6, -1.5), 0x6d0f1d, ink=0)
for h_, r in ((.02, .0026), (.97, .0026)): tube('Trim', np.stack(collar(np.linspace(0, 1, 60), np.full(60, h_), .4), 1), r, GOLD, 5)

# 매화 자수: put(dx, py, o) 로 놓을 면을 정한다
def blossom(name, put, cx, cy, r):
    for k_ in range(5):
        an = k_*two/5+np.pi/2
        for s, col, o in ((1.13, GOLD, .003), (1, 0xd01c33, .0042)):
            grid(name, 10, 2, lambda u, t, an=an, s=s, o=o: put(cx+r*.56*np.cos(an)+r*.47*s*t*np.cos(u*two), cy-r*.56*np.sin(an)-r*.47*s*t*np.sin(u*two), o), col)
    grid(name, 10, 2, lambda u, t: put(cx+r*.24*t*np.cos(u*two), cy-r*.24*t*np.sin(u*two), .0056), 0xf2c14e)
def leaf_(name, put, cx, cy, r, ang):
    grid(name, 10, 2, lambda u, t: put(cx+r*t*np.cos(u*two)*np.cos(ang)-r*.42*t*np.sin(u*two)*np.sin(ang), cy-r*t*np.cos(u*two)*np.sin(ang)-r*.42*t*np.sin(u*two)*np.cos(ang), .003), LEAF)
def twig(name, put, pts, r=.0017):
    p = np.array(pts, float); k = np.linspace(0, len(p)-1, len(p)*4); tube(name, np.stack(put(np.interp(k, np.arange(len(p)), p[:,0]), np.interp(k, np.arange(len(p)), p[:,1]), .002), 1), r, BRANCH, 5)
f_ = lambda x, y, o: on(x, y, o)
b_ = lambda x, y, o: on(-x, y, o, True) # 뒤에서 본 그대로
twig('~Trim', f_, [(27,275),(34,300),(37,330),(40,350),(52,372)]); twig('~Trim', f_, [(-30,385),(-36,366),(-38,350)])
for x, y, r in ((-32,231,10), (32,304,9), (40,341,7.5), (-38,342,8.5), (-41,371,6.5), (38,371,6.5)): blossom('~Trim', f_, x, y, r)
for x, y, r, an in ((-43,222,6,2.2), (-40,243,6,-2.2), (-24,221,5,.9), (28,278,5.5,1.5), (41,290,5,.6), (-25,345,5.5,.3), (50,357,5,.9), (55,378,4.5,-.6), (-51,378,4.5,2.6)): leaf_('~Trim', f_, x, y, r, an)
twig('~Trim', b_, [(-42,322),(-25,295),(-8,272),(8,250),(26,222)], .0022); twig('~Trim', b_, [(-38,385),(-30,365),(-22,352)])
for x, y, r in ((-18,275,11), (10,241,9.5), (30,217,9.5), (-22,355,13)): blossom('~Trim', b_, x, y, r)
for x, y, r, an in ((6,296,6,.4), (22,262,6,.8), (-36,300,5,2), (34,240,5,-.6), (45,216,5,.2), (-2,358,6,.2), (-36,372,6,-2), (-24,380,5,-1.2)): leaf_('~Trim', b_, x, y, r, an)

# ---------- 꽃잎 치마 두 겹과 레이스
G = np.array([(340,42,40,-5),(385,61,55,-7),(398,67,62,-8),(415,86,77,-8),(440,106,93,-9),(480,126,106,-10),(520,136,114,-10),(560,140,118,-10),(582,141,119,-10)], float)
def cone(a, py, o=0):
    w, h, c = (np.interp(py, G[:,0], G[:,i]) for i in (1, 2, 3)); return X(w*np.sin(a))+o*np.sin(a), Y(py), X(c+h*np.cos(a))+o*np.cos(a)
def petals(n, top, high, low, lift, col, shade, ph):
    for i in range(n):
        a0 = (i+ph)*two/n; wide = two/n*.66
        def f(u, t, o, a0=a0, i=i):
            v = 2*u-1; end = high+(low-high)*(1-np.abs(v)**1.9); py = top+(end-top)*t; lf = lift*sm((py-394)/20); nar = .52+.48*sm(t*1.5); return cone(a0+v*wide*nar, py, lf+(.004 if i % 2 else 0)*sm((py-394)/20)+.006*(1-v*v)*t+o)
        cloth('Lower', f, 14, 12, lambda u, t: lin(col)*(1-.14*np.abs(2*u-1)**3-.10*(1-t))[:,None], shade, .003)
        v = np.linspace(0, 1, 26); tube('Lower', np.stack(f(v, 1+0*v, .0006), 1), .0024, GOLD, 5)
        for e in (0., 1.):
            v = np.linspace(.45, 1, 10); tube('Lower', np.stack(f(e+0*v, v, .0006), 1), .0021, GOLD, 5)
grid('Lower', 56, 8, lambda u, t: cone(u*two, 342+190*t, -.006), 0x98101f, ink=0)
petals(8, 372, 462, 521, .006, RED, 0x98101f, 0)
petals(8, 430, 515, 559, -.001, PLUM, 0x2c1420, .5)
def lace_color(u, t, k=40): # 꽃무늬 구멍
    a = (u*k) % 1-.5; b = t*2.2 % 1-.5; hole = ((np.abs(np.hypot(a, b)-.27) < .07) | (np.hypot(a, b) < .08)); return np.where(hole[:,None], lin(0xd8c6bd), lin(0xfffaf5))
def lace(u, t, o=0): return cone(u*two, 520+(54+5*np.abs(np.sin(u*np.pi*26)))*t, -.005+.006*t*np.sin(u*two*26)+o)
cloth('Lower', lace, 130, 10, lace_color, 0xd9c9c0, .003, ink=.5)

# ---------- 다리와 구두
leg('Lower', X, Y, [(520,34,25,29,-10), (590,34,21.5,25,-19), (640,34,19,22,-29), (690,34,17,20,-39), (730,34,16.5,20.5,-44), (765,34,13.5,17,-44), (795,34,12.5,15.5,-43), (815,34,14,17,-40)], lambda u, t: lin(0xfbeee8)*(1-.08*g(t-.5, .08))[:,None])
SHOE = [(-62,34,17,797,855), (-54,34,22,790,855), (-34,34,23.5,796,855), (-14,34,24,812,855), (8,34,25,822,855), (28,34,25.5,824,855), (44,34,22,830,855), (54,34,13,840,855)]
shoe('Lower', X, Y, SHOE, 0xa81a2a, 0x4a2028, thick=8); strap('Lower', X, Y, SHOE, -13, -4, 0x8c1422, 1.8)
for q in (-1, 1): ball('Lower', (float(X(q*(34+25))), float(Y(832)), float(X(-8.5))), (.004, .008, .008), GOLD, 10, 8)

# ---------- 머리카락: 안으로 말리는 단발
DARK, MID, LITE = lin(0x33202a), lin(0x62444a), lin(0xa97f84)
cy, cz = 1.690, -.030; RX, RY = .123, 1.818-1.690
def tone(a, y, edge=1.):
    w = a+.05*np.sin(5.3*a+.7)+.022*np.sin(17*a+2); k = np.clip((.5+.28*np.sin(30*w)+.15*np.sin(67*w+1.3))*.75+.22, 0, 1)*edge
    c = DARK+(MID-DARK)*k[:,None]; z = .005*np.sin(19*a+1); s = sm((y-1.752-z)/.003)*sm((1.778+1.4*z-y)/.003)*(np.sin(11*a+.8*np.sin(23*a)) > -.3); return c+(LITE-c)*(.45*s*edge)[:,None]
def dome(a, y, o=0):
    k = np.sqrt(np.clip(1-(np.maximum(y-cy, 0)/RY)**2, 0, 1)); rz = np.where(np.cos(a) > 0, .147, .152); return (RX+o)*k*np.sin(a), y, cz+(rz+o)*k*np.cos(a)
def drop(t, end, top=.34, start=.04): return np.where(t < top, cy+RY*np.cos((start+(1-start)*t/top)*np.pi/2), cy+(end-cy)*np.clip((t-top)/(1-top), 0, 1))
P = skin[1]; w = np.maximum(sm((P[:,1]-1.690)/.006), sm((-P[:,2]-.048*sm((1.625-P[:,1])/.03))/.012)*sm((P[:,1]-1.598)/.014)); skin[3][:,:3] = skin[3][:,:3]*(1-w[:,None])+DARK*w[:,None]
def bob(a, t, o, end): # 아래로 갈수록 부풀었다가 끝에서 안으로 말린다
    y = drop(t, end); return dome(a, y, .003+o+(.014-.006*np.maximum(0, np.cos(a))-.011*np.sin(a)**2)*sm((1.72-y)/.13)-.018*sm((1.585-y)/.05))
under = lambda u: (2*u-1)*np.pi
grid('Hair', 72, 20, lambda u, t: bob(under(u), t, -.004, np.where(np.abs(under(u)) < 1.02, 1.690, 1.541+.002*np.sin(9*under(u)))), lambda u, t: tone(under(u), drop(t, 1.552), .7), ink=lambda u, t: (t < .8)*1.)
grid('Hair', 48, 10, lambda u, t: bob(1.02+(two-2.04)*u, .3+.7*t, -.016, 1.546), 0x25161e, ink=0)
rng = np.random.RandomState(5); n = 13; ed = np.linspace(.98, two-.98, n+1)+rng.uniform(-.045, .045, n+1)
for i in range(n): leaf('Hair', tone, bob, ed[i]-.10, ed[i+1]+.10, float(Y(182.5+3*rng.rand())), 8, 22, .0045, .62, .25+.5*rng.rand(), inner=False, ts=.84, tip=2.2)
def fr(a, t, o, end):
    y = drop(t, end, .55, .03); return dome(a, y, .003+.007*sm(t*1.2)+o-.021*sm((1.735-y)/.07))
for a0, a1, e, pt, of in ((-1.20,-.80,133,.08,0), (-1.00,-.56,117,.20,.002), (-.72,-.26,115,.35,.004), (.26,.72,115,.65,.004), (.56,1.00,117,.80,.002), (.80,1.20,133,.92,0), (-.36,.06,120,.62,.005), (-.10,.36,123,.40,.007)):
    leaf('Hair', tone, lambda a, t, o, end, of=of: fr(a, t, o+of, end), a0, a1, float(Y(e)), 8, 18, .0045, .92, pt, ts=.62, tip=2.3)
grid('Hair', 36, 12, lambda u, t: fr((2*u-1)*1.10, t, -.003, float(Y(109))), lambda u, t: tone((2*u-1)*1.1, drop(t, 1.69, .55), .6))
def side(s_, x0, dz):
    def f(a, t, o, end):
        y = drop(t, end, .30, .10); u = (a-1.0)/.42; x, _, z = dome(a, y, .005+o); w = sm((1.80-y)/.14); x2 = x0+.030*u-.003*sm((1.61-y)/.03)-.009*sm((1.585-y)/.055); z2 = .048+dz+o-.014*u; return s_*(x+(x2-x)*w), y, z+(z2-z)*w
    return f
for s_ in (-1, 1):
    for a0, a1, x0, dz, e in ((1.0,1.34,.0875,.004,181), (1.10,1.52,.090,-.006,190), (1.28,1.72,.093,-.018,188)):
        q = (a0, a1) if s_ > 0 else (a1, a0); leaf('Lock', tone, side(s_, x0, dz), q[0], q[1], float(Y(e)), 6, 22, .0045, .90, .12 if s_ > 0 else .88, ts=.72, tip=2.2)

ball('~Hair', (0, cy+RY+.0002, cz), (.024, .0034, .028), 0x553a42, 18, 8) # 정수리 가운데

# ---------- 귀: 한쪽은 쫑긋, 한쪽은 접힌 빨간 귀
def smooth_edge(E):
    E = np.array(E, float); q = np.stack([np.interp(np.linspace(0, 1, 40), np.linspace(0, 1, len(E)), E[:,i]) for i in (0, 1)], 1)
    for _ in range(8): q[1:-1] = .25*q[:-2]+.5*q[1:-1]+.25*q[2:]
    return q
on_ = lambda E, t: np.stack([np.interp(t, np.linspace(0, 1, len(E)), E[:,i]) for i in (0, 1)], 1)
E1, E2 = smooth_edge([(-14,50),(-24,38),(-37,25),(-50,15),(-59,10)]), smooth_edge([(-61,92),(-64,72),(-66,50),(-65,28),(-62,11)])
def ear(u, t, front):
    p = on_(E1, t)*(1-u)[:,None]+on_(E2, t)*u[:,None]; d = 24*(1-t**1.6)+1.5; z = -19+.22*d*(1-2*u)+(-.60*d*np.sin(np.pi*u)**.8 if front else -1.0*d*np.sin(np.pi*u)**.6); return X(p[:,0]), Y(p[:,1]), X(z)
def ear_color(u, t):
    rim = np.clip(sm((.24-u)/.03)+sm((u-.93)/.02)+sm((t-.95)/.015), 0, 1); return lin(0xf3b6a6)*(1-rim[:,None])+lin(0x5a3c44)*rim[:,None]
grid('Ears', 22, 22, lambda u, t: ear(u, t, True), ear_color); grid('Ears', 18, 18, lambda u, t: ear(u, t, False), 0x573a42, flip=True)
for bx, by, tx, ty, wd in ((-27,52,-50,34,12), (-33,60,-57,48,14), (-40,68,-61,62,14), (-46,78,-62,76,12)):
    b0, b1 = np.array([bx, by], float), np.array([tx, ty], float); d = (b1-b0)/np.linalg.norm(b1-b0); nn = np.array([-d[1], d[0]])
    def tuft(u, t):
        v = b0+(b1-b0)*t[:,None]+nn*((u-.5)*wd*1.7*(1-t**1.5))[:,None]; return X(v[:,0]), Y(v[:,1]), X(-22+5*np.sin(np.pi*u)*(1-t)+4*(1-t)-8*t)
    grid('~Ears', 6, 8, tuft, lambda u, t: lin(0xfff0e4)*(1-.10*(1-np.sin(np.pi*u)))[:,None])
def fold(u, t, front): # 접혀서 옆으로 늘어진 귀
    k = np.array([(24,46),(40,42),(56,45),(72,56),(84,74),(89,98)], float); q = np.array([(30,60),(38,72),(47,82),(58,90),(70,97),(88,101)], float); p = on_(smooth_edge(k), t)*(1-u)[:,None]+on_(smooth_edge(q), t)*u[:,None]
    th = 15*np.sin(np.pi*np.clip(t*.86+.12, 0, 1))**.6*np.sqrt(np.clip(1-(2*u-1)**2, 0, 1)); return X(p[:,0]), Y(p[:,1]), X(-6-.10*(p[:,0]-30)+(th if front else -th))
for front in (True, False): grid('Ears', 14, 22, lambda u, t: fold(u, t, front), lambda u, t: lin(0xa3122a)*(1-.20*g(u-1, .2))[:,None], flip=front)
# 꽃, 방울, 술
F = np.array([63*S, float(Y(91)), .058]); nz = np.array([.72, .05, .69]); nz /= np.linalg.norm(nz); nx = np.cross([0, 1, 0], nz); nx /= np.linalg.norm(nx); M_ = np.stack([nx, np.cross(nz, nx), nz], 1)
for k_ in range(5):
    an = k_*two/5+np.pi/2
    for s, col, lift in ((1.10, GOLD, -.0012), (1, 0xd01c33, .0)):
        def petal(u, t, an=an, s=s, lift=lift):
            ph = u*two; lx = .0160+.0135*s*t*np.cos(ph); ly = .0140*s*t*np.sin(ph); return tuple(F[:,None]+M_@np.stack([lx*np.cos(an)-ly*np.sin(an), lx*np.sin(an)+ly*np.cos(an), .004*np.sqrt(np.clip(1-t*t, 0, 1))+lift]))
        grid('Flowers', 14, 4, petal, lambda u, t, col=col: lin(col)*(1.08-.30*g(t-1, .25))[:,None])
ball('Flowers', tuple(F+M_@np.array([0, 0, .006])), .0062, 0xf2c14e, 10, 8)
bell = (float(X(76)), float(Y(119)), .046); ball('Flowers', bell, (.0205, .0205, .0205), 0xe0aa30, 22, 16)
b = np.linspace(0, two, 30); tube('Flowers', np.stack([bell[0]+.0208*np.cos(b), bell[1]+0*b, bell[2]+.0208*np.sin(b)], 1), .0016, 0x9a6c18, 5)
ball('Flowers', (bell[0], bell[1]-.008, bell[2]+.0185), (.0045, .0060, .0030), 0x3c2410, 10, 8); ball('Flowers', (bell[0]-.007, bell[1]+.010, bell[2]+.0160), (.0045, .0035, .002), 0xfff0c0, 8, 6)
tube('Flowers', np.array([[F[0]+.006, F[1]-.018, .060], [bell[0]-.006, bell[1]+.026, .052], [bell[0], bell[1]+.019, .047]]), .0016, 0xb07c20, 5)
tx = float(X(66)); loft('Flowers', [(float(Y(y)), w_, w_, tx, .064) for y, w_ in ((104,.0025), (122,.0028), (124,.0060), (128,.0062), (140,.0078), (154,.0092), (154.5,.001))], lambda u, t: lin(0xb81a2c)*(.74+.34*(np.sin(u*two*8) > 0))[:,None], 24, m=12)

# ---------- 게임 형식으로 내보내기
settle(('Hair', 'Lock', 'Ears', 'Flowers'), low=1.50)
face_parts(src, V, 1., (WIDE*105/198*.0793, 1.543+236/198*.0793), (0.0376, 0.0429), lambda P: (P[:,1] > 1.535) | ((P[:,1] > 1.465) & (np.abs(P[:,0]) < .046) & (P[:,2] > np.where(P[:,1] < 1.505, -.045, -.075))), .5, tufts=(('up',.78,.125,54,.075), ('up',.92,.190,62,.080)))
for nm in ('Hair', 'Lock', 'Ears', 'Flowers'):
    for p in parts[nm]: add(nm, (H(p[0]), None), p[1], p[2])
for nm in ('Jacket', 'Trim'):
    for p in parts[nm]: add('Jacket', (B(p[0]), None), p[1], p[2])
for p in parts['Lower']: add('Lower', (B(p[0]), None), p[1], p[2])
# 넓은 소매: 끝이 나팔처럼 벌어지고 금테와 레이스가 달린다
def tube_part(rows, col, n=40, m=None, wave=0, ink=1.):
    R = np.array(rows, float); k = np.linspace(0, 1, len(R)); m = m or (len(R)-1)*3; u, t = np.meshgrid(np.linspace(0, 1, n+1), np.linspace(0, 1, m+1)); u = u.ravel(); t = t.ravel(); l = np.interp(t, k, R[:,0]); r = np.interp(t, k, R[:,1]); a = u*two
    Q = np.stack([(r+wave*np.sin(a*14)*t)*np.sin(a), -l-wave*1.6*np.abs(np.sin(a*9))*t, (r+wave*np.sin(a*14)*t)*np.cos(a)], 1); C_ = col(u, t) if callable(col) else np.tile(lin(col), (len(Q), 1)); add('Sleeve', (Q, None), outward(Q, gridI(n, m), Q.mean(0)), np.c_[C_, np.full(len(Q), ink)], None, None, weights(Q[:,1]))
SL = [(-.20,.01), (-.16,.11), (-.07,.175), (.10,.195), (.5,.20), (.9,.22), (1.3,.255), (1.7,.30), (2.05,.345), (2.16,.36)]
tube_part(SL, CREAM, 34, 24); tube_part([(2.16,.352), (1.9,.315), (1.5,.26), (1.1,.20)], 0xcbb4a6, 32, 8, ink=0)
tube_part([(2.145,.362), (2.155,.371), (2.185,.371), (2.195,.362), (2.18,.352)], GOLD, 44, 8); tube_part([(2.11,.358), (2.112,.3625), (2.14,.3645), (2.143,.362)], RED, 44, 4)
tube_part([(2.10,.335), (2.25,.345), (2.36,.350)], lambda u, t: lace_color(u, t, 16), 60, 5, .012, .5)
def on_sleeve(dx, py, o): # 소매 바깥면 (+X 쪽): dx 는 둘레 방향, py 는 길이 방향
    l = np.asarray(py, float); r = np.interp(l, [q[0] for q in SL], [q[1] for q in SL]); a = np.pi/2+np.asarray(dx, float)/r; return (r+o*K)*np.sin(a), -l+0*a, (r+o*K)*np.cos(a)
parts.pop('Arm_', None); SC = .0086
put = lambda x, y, o: on_sleeve(x*SC, 1.55+(y-320)*SC, o)
twig('~Arm_', put, [(-46,350),(-22,336),(0,338),(30,346),(44,352)], .0075)
for x, y, r in ((-2,318,15), (28,345,10), (-28,344,10), (6,366,12)): blossom('~Arm_', put, x, y, r)
for x, y, r, an in ((18,312,8,.5), (-22,322,8,2.6), (20,360,7,-.5), (-12,372,7,-2.5), (44,340,6,.7)): leaf_('~Arm_', put, x, y, r, an)
for p in parts['Arm_']: add('Sleeve', (p[0], None), p[1], p[2], None, None, weights(p[0][:,1]))
arm_skin(src, skin[3][:,:3])
export(OUT)
