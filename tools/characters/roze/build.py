"""로제 만들기. README.md 의 순서대로 실행한다. Blender 는 쓰지 않는다."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from shared.anime import *

OUT = HERE.parents[2]/'public/3d/characters/figures/roze/roze.glb'
src, V = fit(HERE)
skin = src[0]
WIDE = 1.055
widen(src, V, WIDE)

# ---------- 도안 치수: 몸 가운데, 턱, 옆모습의 몸 중심을 기준으로 픽셀을 m 로 바꾼다
S = .00201
Y = lambda py: 1.543+(200-np.asarray(py, float))*S
X = lambda dx: np.asarray(dx, float)*S
PLUM, WINE, WINE_D, CREAM, GOLD = 0x4d3347, 0x9a3d5a, 0x632840, 0xfaeadb, 0xe3b660
skin[3][:, :3] *= lin(0xffebe0)
two = np.pi*2

LOD.update(Hair=.86, Lock=.9, Extra=.85, Dress=.85, Lower=.82)

# ---------- 몸통과 치마
def rows_at(R, py): return [np.interp(py, R[:,0], R[:,i]) for i in (1, 2, 3)]
D = np.array([(206,20,20,-8),(214,24,24,-9),(224,31,30,-9),(245,40,38,-7),(270,43,41,-5),(295,42,40,-3),(320,39,36,-2),(345,38,34,-2),(357,41,36,-2)], float)
G = np.array([(355,41,36,-2),(364,48,42,-3),(385,66,57,-5),(420,91,78,-8),(460,114,97,-11),(500,135,113,-13),(540,153,127,-15),(580,166,137,-16),(612,171,141,-16)], float)
loft('Dress', [(float(Y(r[0])), *(float(X(v)) for v in (r[1], r[2], 0, r[3]))) for r in D], PLUM, 52, m=24)
def skirt(u, t, o=0):
    a = u*two; py = np.interp(t, np.linspace(0, 1, len(G)), G[:,0]); w, h, c = rows_at(G, py); f = (u*8+.5) % 1; step = (f-.5)*9*t+5*np.cos(a*8)*t**2*0
    return X((w+step)*np.sin(a))+o*np.sin(a), Y(py+5*t*np.cos(a)*(np.cos(a) > 0)), X(c+(h+step)*np.cos(a))+o*np.cos(a)
SPLIT = float(np.interp(571, G[:,0], np.linspace(0, 1, len(G)))) # 여기부터 크림색 단
def skirt_color(u, t):
    f = (u*8+.5) % 1; return lin(PLUM)*(1-.30*np.maximum(g(f, .035), g(f-1, .02)))[:,None]
cloth('Lower', lambda u, t, o: skirt(u, t*SPLIT, o), 128, 26, skirt_color, 0x2f1d2c)
cloth('Lower', lambda u, t, o: skirt(u, SPLIT+(1-SPLIT)*t, o+.0006), 128, 5, lambda u, t: lin(CREAM)*(1-.22*np.maximum(g((u*8+.5) % 1, .03), g((u*8+.5) % 1-1, .02)))[:,None], 0xcdb9aa)
def on_skirt(dx, py, o): # 치마 앞면의 점
    w, h, c = rows_at(G, py); s = np.clip(np.asarray(dx, float)/w, -.98, .98); return X(w*s), Y(py), X(c+h*np.sqrt(1-s*s)+3.5*(1-s*s)+1.5)+o
def patch(name, cx, cy, fx, fy, col, o=.004, n=24, m=5): # 가운데에서 둘레까지 채운 무늬
    grid(name, n, m, lambda u, t: on_skirt(cx+t*fx(u*two), cy-t*fy(u*two), o), col)
# 초승달과 토끼
def moon(u, t):
    a = -1.95+3.9*u+.15; r0 = 58; w = 15*np.cos(np.clip(a-.15, -1.95, 1.95)*np.pi/3.9)**.8; r = r0-w*t; return on_skirt(58+r*np.cos(a), 492-r*np.sin(a), .004)
grid('~Lower', 44, 4, moon, CREAM)
E = lambda a, b, r=0: (lambda p: a*np.cos(p)*np.cos(r)-b*np.sin(p)*np.sin(r), lambda p: a*np.cos(p)*np.sin(r)+b*np.sin(p)*np.cos(r))
for cx, cy, a, b, r in ((62,509,17,22,.35), (52,486,15,12.5,.1), (53,466,4.6,15,-.02), (64,470,4.6,14,-.42), (52,527,8,5,0), (71,528,11,5,0), (79,521,5,5,0)):
    patch('~Lower', cx, cy, *E(a, b, r), CREAM, .0055)
patch('~Lower', 47, 484, *E(1.9, 2.1), 0x3b2636, .0075, 10, 2)
# 단추
for py in (318, 346):
    w, h, c = rows_at(D, py); ball('Dress', (0, float(Y(py)), float(X(c+h))+.001), (.016, .016, .006), CREAM, 18, 8)
    for q in (-1, 1): ball('Dress', (q*.005, float(Y(py)), float(X(c+h))+.0068), (.0016, .0016, .001), 0xb79d8c, 6, 4)

# ---------- 허리 뒤 리본: 고리 둘과 늘어진 꼬리 둘
def bow(name, origin, span, height, thick, zfn, col, dark, tilt=0): # 고리 한 쌍과 매듭
    ox, oy, oz = origin
    for q in (-1, 1):
        for front in (1, -1):
            def f(u, t, q=q, front=front):
                x = span*(.10+.90*t); hh = height*(.20+.80*sm(t*1.25)**.9-.10*sm((t-.8)/.2)); v = 2*u-1
                y = oy-tilt*x-hh*v*(1-.06*np.cos(np.pi*v)*t); th = thick*np.sin(np.pi*np.clip(t*.92+.05, 0, 1))**.6*np.sqrt(np.clip(1-v*v, 0, 1))*(1+.22*np.cos(5*v*np.pi)*(1-t)); return X(q*x)+ox, Y(y), X(zfn(x, y)+front*th)+oz
            grid(name, 14, 14, f, lambda u, t: (lin(col)*(1-.36*g(t, .14))[:,None]), flip=q*front < 0)
    kn = lambda u, t: (ox+X(8.5*np.sin(u*two)*(1+.08*np.cos(t*two))), Y(oy+(2*t-1)*height*.30), X(zfn(0, oy)+(thick*.75+2)*np.cos(u*two))+oz)
    grid(name, 18, 6, kn, lambda u, t: lin(col)*(1-.22*np.abs(2*t-1)**4)[:,None])
back_z = lambda x, y: -52-.10*x
bow('Lower', (0, 366, 0), 72, 31, 9, back_z, WINE, WINE_D)
for q in (-1, 1):
    def tail(u, t, o, q=q):
        py = 372+(140+16*(u-.5)*2*q*-1*-1)*t; w, h, c = rows_at(G, np.clip(py, 356, 611)); a = np.pi-(.12+.60*t+(u-.5)*(.16+.46*t)); r = 5+6*np.sin(np.pi*t)
        return X(q*(w+r)*np.sin(a))+0*o, Y(py), X(c+(h+r)*np.cos(a))-o
    cloth('Lower', lambda u, t, o, q=q: tail(u, t, o), 10, 16, WINE, WINE_D)

# ---------- 망토: 끝이 물결치는 짧은 어깨 망토
CP = np.array([(203,21,21,-8),(212,36,30,-9),(221,62,41,-10),(238,83,50,-11),(258,97,56,-12),(280,106,60,-12),(300,110,62,-12)], float)
def cape(u, t, o=0):
    a = u*two; end = 283+9*np.cos(2*a)+7*np.abs(np.sin(a*5)); py = 203+(end-203)*t; w, h, c = rows_at(CP, py); return X(w*np.sin(a))+o*np.sin(a), Y(py), X(c+h*np.cos(a))+o*np.cos(a)
cloth('Dress', cape, 100, 18, lambda u, t: lin(CREAM)*(1-.10*g(t-.93, .012))[:,None], 0xc9b3a6, .004)
# 셔츠 깃
loft('Dress', [(float(Y(y)), float(X(w)), float(X(w+1)), 0, float(X(-9))) for y, w in ((209,23),(203,20.5),(197,19.5),(195,18.5),(199,17.5),(206,17.5))], CREAM, 32, m=14)
for q in (-1, 1):
    grid('Dress', 8, 8, lambda u, t, q=q: (X(q*(1+15*u+5*t*(1-u))), Y(199-3*u+(17-9*u)*t), X(11-9*u**1.6+7*t+1.5*np.sin(np.pi*t))), 0xf3e0d2, flip=q > 0)
# 가슴 리본과 초승달 브로치
def chest_z(x, y): # 망토 겉면을 따라간다. 리본 끝이 천 속으로 들어가지 않게
    w, h, c = rows_at(CP, np.clip(y, 203, 292)); return c+h*np.sqrt(np.clip(1-(np.asarray(x, float)/w)**2, 0, 1))
bow('Dress', (0, 251, .0155), 47, 23, 7, chest_z, WINE, WINE_D, .04)
for q in (-1, 1):
    cloth('Dress', lambda u, t, o, q=q: (X(q*(4+20*t+(u-.5)*(12+18*t))), Y(262+(40+6*q*(u-.5)*2*-q)*t), X(47+3*np.sin(np.pi*t)+1.5*np.cos(np.pi*(u-.5)))+.012+o), 8, 10, WINE, WINE_D)
def crescent(u, t, o=0): # 초승달: 바깥 원과 안쪽으로 밀린 원 사이
    a = .55+(two-1.5)*u; r0 = np.array([0, 0]); p = np.stack([12.5*np.cos(a), 12.5*np.sin(a)], 1); b = .9+(two-2.2)*u; q = np.stack([5+8.6*np.cos(b), 3+8.6*np.sin(b)], 1); v = p*(1-t)[:,None]+q*t[:,None]; return X(v[:,0]-1), Y(250-v[:,1]), X(chest_z(0, 250)+12.8+2.*np.sin(np.pi*t))+.006+o
grid('Dress', 34, 6, crescent, GOLD, ink=.5)

# ---------- 다리와 구두
leg('Lower', X, Y, [(560,36,27,31,-8), (620,36,23,27,-17), (680,35.5,20,23,-26), (730,35,19,21,-32), (770,35,18,20,-35), (805,35,14.5,17,-37), (835,35,14,17,-37), (850,35,15,18,-35)], lambda u, t: lin(0xf6e7db)*(1-.08*g(t-.45, .08))[:,None])
SHOE = [(-65,35,18,832,903), (-57,35,24,824,903), (-36,35,25.5,829,903), (-14,35,26,842,903), (8,35,27,851,903), (30,35,27.5,853,903), (46,35,24,860,903), (56,35,14,871,903)]
shoe('Lower', X, Y, SHOE, PLUM, 0x3a2436, thick=22); strap('Lower', X, Y, SHOE, -12, -2, 0x3a2436, 2.)
for q in (-1, 1): ball('Lower', (float(X(q*(35+27.5))), float(Y(862)), float(X(-7))), (.004, .009, .009), GOLD, 10, 8)

# ---------- 머리카락
DARK, MID, LITE = lin(0xc08743), lin(0xf8d888), lin(0xfff7da)
cy, cz = 1.690, -.030; TOP = 1.820-cy; RX = .122
def tone(a, y, edge=1.):
    w = a+.05*np.sin(5.3*a+.7)+.022*np.sin(17*a+2); k = np.clip((.5+.28*np.sin(27*w)+.15*np.sin(63*w+1.3))*.5+.5, 0, 1)*edge
    c = DARK+(MID-DARK)*np.clip(k*1.2, 0, 1)[:,None]; z = .005*np.sin(19*a+1); s = sm((y-1.752-z)/.003)*sm((1.776+1.4*z-y)/.003)*(np.sin(13*a+.8*np.sin(27*a)) > -.2)
    return c+(LITE-c)*(.6*s*edge)[:,None]
def dome(a, y, o=0):
    up = np.maximum(y-cy, 0)/TOP; dn = np.maximum(cy-y, 0)/.150; k = np.sqrt(np.clip(1-up**2-dn**2, 0, 1)); rz = np.where(np.cos(a) > 0, .135, .145); return (.118+o)*k*np.sin(a), y, cz+(rz+o)*k*np.cos(a)
def hem(a): a = np.abs(a); return np.interp(a, [0,.75,1.15,1.45,1.75,2.1,2.7,np.pi], [1.765,1.735,1.690,1.668,1.625,1.584,1.574,1.572])
def cap(u, t):
    a = (2*u-1)*np.pi; y = hem(a)+(cy+TOP-hem(a))*np.cos(t*np.pi/2); return dome(a, y, .0016*np.sin(84*(y+.10*np.abs(np.sin(a))))*sm(t*5)*np.where(np.cos(a) < .2, 1, .3))
def cap_color(u, t):
    a = (2*u-1)*np.pi; y = cap(u, t)[1]; k = .5+.5*np.sin(84*(y+.10*np.abs(np.sin(a)))+.5); low = sm((1.63-y)/.05)*(np.cos(a) < .2); return (DARK+(MID-DARK)*(.55+.45*k)[:,None])*(1-.35*g(np.pi-np.abs(a), .03))[:,None]*(1-.16*low)[:,None]
grid('Hair', 84, 28, cap, cap_color, flip=True)
P = skin[1]; a = np.arctan2(P[:,0], P[:,2]-cz); w = sm((P[:,1]-hem(a)-.032-.035*g(np.abs(a)-1.95, .3))/.008)*((np.abs(P[:,0]) < .084) | (P[:,1] > 1.690))
skin[3][:,:3] = skin[3][:,:3]*(1-w[:,None])+DARK*w[:,None]
# 일자에 가까운 앞머리
def front_dome(a, y, o=0):
    k = np.sqrt(np.clip(1-(np.maximum(y-cy, 0)/TOP)**2, 0, 1)); return (RX+o)*k*np.sin(a), y, cz+(.148+o)*k*np.cos(a)
def drop(t, end, top=.55, start=.03): return np.where(t < top, cy+TOP*np.cos((start+(1-start)*t/top)*np.pi/2), cy+(end-cy)*np.clip((t-top)/(1-top), 0, 1))
def fr(a, t, o, end):
    y = drop(t, end); return front_dome(a, y, .002+.007*sm(t*1.2)+o-.021*sm((1.735-y)/.07))
grid('Hair', 40, 14, lambda u, t: fr((2*u-1)*1.12, t, -.0035, float(Y(132.5))), lambda u, t: tone((2*u-1)*1.12, drop(t, 1.68), .72))
for a0, a1, e, pt, tp in ((-1.15,-.80,137,.3,.50), (-.86,-.52,135.5,.25,.45), (-.60,-.30,134,.6,.30), (-.36,-.08,135,.4,.34), (-.14,.16,134,.5,.28), (.10,.38,135,.6,.34), (.32,.62,134,.4,.30), (.54,.86,135.5,.75,.45), (.80,1.15,137,.7,.50)):
    leaf('Hair', tone, fr, a0, a1, float(Y(e)), 6, 15, .0035, tp, pt, ts=.68)
# 귀 앞으로 곧게 내려온 옆머리
def side(s_, x0, dz):
    def f(a, t, o, end):
        y = drop(t, end, .24, .10); u = (a-1.0)/.42; x, _, z = front_dome(a, y, .005+o); w = sm((1.78-y)/.16); x2 = x0+.036*u-.014*sm((1.60-y)/.08); z2 = .034+dz+o-.016*u+.016*sm((1.58-y)/.07); return s_*(x+(x2-x)*w), y, z+(z2-z)*w
    return f
for s_ in (-1, 1):
    for a0, a1, x0, dz, e in ((1.0,1.38,.080,.005,207), (1.10,1.52,.086,-.001,201)):
        q = (a0, a1) if s_ > 0 else (a1, a0); leaf('Lock', tone, side(s_, x0, dz), q[0], q[1], float(Y(e)), 6, 22, .005, .97, .45, ts=.64)
# 롤 트윈테일: 넓은 꼬리 아래로 통 모양 고리가 셋
def strands(u, t, k=7, tw=0): return .5+.5*np.sin(two*(u*k+t*tw))
for q in (-1, 1):
    def main(u, t, q=q):
        y, cx, w, d, cz_ = smooth_rows([(66,34,6,8,-30), (80,45,15,17,-38), (105,55,22,26,-52), (140,67,27,32,-68), (175,79,31,36,-80), (205,86,32,37,-86), (226,88,28,33,-87)], t, 3); a = u*two; r = 1+.035*np.sin(a*7)*sm(t*3)
        return X(q*cx+w*r*np.sin(a)), Y(y-9*q*np.sin(a)*t**3), X(cz_+d*r*np.cos(a))
    grid('Hair', 42, 26, main, lambda u, t: (DARK+(MID-DARK)*(.42+.58*strands(u, t))[:,None])*(1-.10*sm((t-.93)/.07))[:,None])
    def drum(cx, cy_, cz_, rw, rd, hh, tilt, name='Hair'):
        def o_(u, t, q=q):
            a = u*two; r = .80+.20*np.sin(np.pi*np.clip(t*.86+.12, 0, 1))**.7; yy = cy_+hh*(2*t-1)-tilt*np.sin(a)*q; return X(q*cx+rw*r*np.sin(a)), Y(yy), X(cz_+rd*r*np.cos(a))
        def i_(u, t, q=q): # 안쪽 그늘
            a = u*two; r = (.83+0*t)*(1-.55*t); yy = cy_+hh*(1-.9*t)-tilt*np.sin(a)*q*(1-t); return X(q*cx+rw*r*np.sin(a)), Y(yy), X(cz_+rd*r*np.cos(a))
        def t_(u, t, q=q): # 윗면
            a = u*two; r = .865*t; return X(q*cx+rw*r*np.sin(a)), Y(cy_-hh-4*(1-t)-tilt*np.sin(a)*q*t), X(cz_+rd*r*np.cos(a))
        grid(name, 38, 10, o_, lambda u, t: (DARK+(MID-DARK)*(.50+.50*strands(u, t, 6, .5))[:,None])*(1-.14*sm((t-.86)/.14))[:,None]); grid(name, 32, 5, i_, lambda u, t: DARK*(.86-.25*t)[:,None], ink=0); grid(name, 30, 3, t_, lambda u, t: DARK*(1.05+0*t)[:,None])
    def inside(u, t, q=q): # 꼬리 아래 안쪽
        a = u*two; return X(q*88+28*(1-.6*t)*np.sin(a)), Y(226-22*t-9*q*np.sin(a)*(1-t)), X(-87+33*(1-.6*t)*np.cos(a))
    grid('Hair', 30, 4, inside, lambda u, t: DARK*(.86-.25*t)[:,None], ink=0)
    drum(100, 255, -94, 30, 36, 25, 8); drum(112, 295, -100, 18, 23, 16, 5)
    k = np.linspace(0, 1, 16); tube('Hair', np.stack([X(q*(113+5*np.sin(k*5)-4*k)), Y(306+30*k), X(-100+6*np.cos(k*5))], 1), .014*(1-k)**.8+.0006, 0xe6bd6c, 10)

# ---------- 머리 위 큰 리본과 토끼 장식
head_z = lambda x, y: -14+.80*(y-58)
bow('Extra', (0, 53, 0), 72, 27, 11, head_z, WINE, WINE_D, .02)
for q in (-1, 1):
    def flap(u, t, o, q=q):
        x = 20+(70+14*(u-.5)*-2*0)*t+(u-.5)*(-10-32*t); y = 66+(44*t+4*t*t)+(u-.5)*(12+30*t); return X(q*(x+2)), Y(y), X(-2-10*t+3*np.sin(np.pi*t))+o
    cloth('Extra', flap, 16, 16, lambda u, t: np.where(((np.abs(t-.88) < .022) | ((np.abs(np.abs(u-.5)-.40) < .025) & (t < .9) & (t > .3)))[:,None], lin(0xf6e2e0), lin(WINE)*(1-.25*g(t, .25))[:,None]), WINE_D, .004)
bx, by, bz = 42, 75, 20
def disc(cx, cy_, rx, ry, rot, dz, col, n=24, th=5):
    def f(u, t, s):
        a = u*two; px, qy = rx*t*np.cos(a), ry*t*np.sin(a); return X(bx+cx+px*np.cos(rot)-qy*np.sin(rot)), Y(by+cy_-(px*np.sin(rot)+qy*np.cos(rot))), X(bz+dz+s*th*np.sqrt(np.clip(1-t*t, 0, 1))-.12*(cx+px))
    grid('Extra', n, 6, lambda u, t: f(u, t, 1), col); grid('Extra', n, 3, lambda u, t: f(u, t, -.4), col, flip=True)
disc(0, 0, 17, 14.5, 0, 0, CREAM); disc(-1, -22, 5.2, 15, -.02, -1, CREAM); disc(13, -17, 5.2, 14, -.52, -1, CREAM)
for ex, ey in ((-8.5, 0), (5, 4)): disc(ex, ey, 1.9, 2.3, 0, 5.2, 0x3b2636, 10, .9)

# ---------- 게임 형식으로 내보내기
settle(('Hair', 'Lock', 'Extra'), side=.92, back=.90, top=.88, low=1.60)
EYE = widen_eyes(src, V, (WIDE*103/196*.0793, 1.543+244/196*.0793), .22, .010) # 요요와 같은 눈 길이
face_parts(src, V, 1., EYE, (0.0363, 0.0435), lambda P: (P[:,1] > 1.535) | ((P[:,1] > 1.475) & (np.abs(P[:,0]) < .046) & (P[:,2] > -.065)), .5)
for nm in ('Hair', 'Lock', 'Extra'):
    for p in parts[nm]: add(nm, (H(p[0]), None), p[1], p[2])
for nm in ('Dress', 'Lower'):
    for p in parts[nm]: add(nm, (B(p[0]), None), p[1], p[2])
sleeve([(-.10,.01),(-.08,.07),(-.02,.12),(.12,.155),(.45,.190),(.85,.215),(1.2,.245),(1.5,.285),(1.75,.30),(1.95,.27),(2.06,.20),(2.08,.17)], PLUM)
sleeve([(-.10,.02),(-.06,.11),(.02,.165),(.15,.200),(.34,.226),(.50,.240),(.505,.228),(.30,.20)], CREAM)
sleeve([(2.03,.17),(2.05,.205),(2.10,.212),(2.38,.232),(2.42,.232),(2.43,.215),(2.30,.17)], CREAM)
for l in (2.17, 2.29): # 소매 단추
    n, m = 12, 6; u, t = np.meshgrid(np.linspace(0, 1, n+1), np.linspace(0, 1, m+1)); u = u.ravel()*two; t = t.ravel()*np.pi; r = .036
    Q = np.stack([-.03+r*np.sin(t)*np.sin(u), -l+r*np.sin(t)*np.cos(u), -.222-.35*r*np.cos(t)], 1); add('Sleeve', (Q, None), gridI(n, m), np.tile(lin(PLUM), (len(Q), 1)), None, None, weights(Q[:,1]))
arm_skin(src, skin[3][:,:3])
export(OUT)
