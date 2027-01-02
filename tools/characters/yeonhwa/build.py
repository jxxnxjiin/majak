"""연화 만들기. README.md 의 순서대로 실행한다. Blender 는 쓰지 않는다."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from shared.anime import *

OUT = HERE.parents[2]/'public/3d/characters/figures/yeonhwa/yeonhwa.glb'
src, V = fit(HERE)
skin = src[0]
WIDE = 1.055
widen(src, V, WIDE)

# ---------- 도안 치수: 정면의 가운데와 턱, 옆모습의 몸 중심을 기준으로 픽셀을 m 로 바꾼다
S = .001844
Y = lambda py: 1.543+(179.6-np.asarray(py, float))*S
X = lambda dx: np.asarray(dx, float)*S
RED, BLACK, GOLD, JADE = 0x8e1f12, 0x352b2e, 0xe2a33f, 0x9fd0b0
TINT = lin(0xffe4d6)
skin[3][:, :3] *= TINT

two = np.pi*2

LOD.update(Lower=.85, Dress=.9, Hair=.92, Flowers=.9, Trim=.9)

# ---------- 원피스
D = np.array([(197,25,26,-6),(201,33,31,-6),(206,46,35,-6),(213,62,40,-6),(225,63.5,45,-5),(240,62,51,-4),(260,61,56,-1),(280,61,59,1),(300,58.5,56,1),
              (320,52,51,1),(345,47,48,0),(365,52,50,0),(400,65,55,0),(428,73,58,0),(441,72.5,57,0)], float)
row = lambda py: [np.interp(py, D[:,0], D[:,i]) for i in (1,2,3)]
def chest(px, py, o=0, back=False):
    w, h, c = row(py); z = h*np.sqrt(np.clip(1-(px/w)**2, 0, 1)); return X(px), Y(py)+0*px, X(c+(-z if back else z))+(-o if back else o)
front = lambda x: np.interp(x, [-63,-56,-48,-34,-21,0,19,36,49,57,62], [280,268,258,248,240,231.5,239,248,258,268,280])
rear = lambda x: 247+33*(np.abs(x)/61)**1.9
def dress(u, t):
    k = t*(len(D)-1); py = np.interp(k, np.arange(len(D)), D[:,0]); w, h, c = row(py); a = u*2*np.pi
    return X(w*np.sin(a)), Y(py), X(c+h*np.cos(a))
def dress_color(u, t):
    k = t*(len(D)-1); py = np.interp(k, np.arange(len(D)), D[:,0]); w, h, c = row(py); a = u*2*np.pi; x = w*np.sin(a); z = c+h*np.cos(a)
    yoke = np.where(np.cos(a) > 0, py < front(x), py < rear(x)); hole = ((py-248)/36.5)**2+((z+9)/21.5)**2 < 1
    col = np.where(yoke[:,None], lin(BLACK), lin(RED)*(1-.16*g(py-362, 10)[:,None]*(np.abs(np.sin(a*3))[:,None])))
    return np.where((hole & (np.abs(np.sin(a)) > .6))[:,None], lin(0xffd9c8), col)
grid('Dress', 86, 66, dress, dress_color, crisp=True)
def trim(pts, r=.0027, back=False, o=.0025, closed=False):
    p = np.array(pts, float); k = np.linspace(0, len(p)-1, len(p)*5); x = np.interp(k, np.arange(len(p)), p[:,0]); y = np.interp(k, np.arange(len(p)), p[:,1])
    tube('Trim', np.stack(chest(x, y, o, back), 1), r, GOLD, 5)
xs = np.linspace(-61, 61, 31)
trim(np.stack([xs, front(xs)], 1)); trim(np.stack([xs, rear(xs)], 1), back=True)
trim([(-26,249),(-34,258),(-39,266),(-42,280),(-41,300),(-37,320),(-34,340),(-36,360),(-43,380),(-52,400),(-60,420),(-65,440)], .0024)
b = np.linspace(0, 2*np.pi, 40)
for q in (-1, 1): # 민소매 둘레
    py, z = 248+36*np.cos(b), -9+21*np.sin(b); w, h, c = row(py); x = w*np.sqrt(np.clip(1-((z-c)/h)**2, .05, 1))
    tube('Trim', np.stack([q*(X(x)+.002), Y(py), X(z)], 1), .0044, GOLD, 7)
    ball('~Dress', (q*.098, 1.418, X(-9)), (.022, .060, .033), 0xffd9c8, 16, 12) # 진동 안쪽의 살
# 깃: 앞이 트인 세운 깃
neck = lambda a: 180+20*np.clip(1-np.abs(a)/.95, 0, 1)**1.3
def collar(u, t, o=0):
    a = (u-.5)*2*np.pi; py = neck(a)*(1-t)+203*t; r = 23.5+3.5*t**2; return X((r+o)*np.sin(a)), Y(py), X(-6+(r+1+o+2.5*(np.cos(a) < 0)*-np.cos(a))*np.cos(a))
grid('Dress', 48, 6, collar, BLACK)
grid('Dress', 48, 3, lambda u, t: collar(u, t*.6, -1.5), 0x241d20, ink=0)
tube('Trim', np.stack(collar(np.linspace(0, 1, 60), np.zeros(60), .3), 1), .0029, GOLD, 5)
# 옥 브로치와 매듭 단추
bx, by_, bz = (float(v) for v in chest(np.array(0.), 214., .004)); ball('Trim', (0, by_, bz), (.0185, .0195, .006), GOLD, 20, 10); ball('Trim', (0, by_, bz+.004), (.0135, .0155, .007), JADE, 20, 10); ball('Trim', (-.004, by_+.005, bz+.0100), (.0035, .004, .0018), 0xe9fff2, 8, 6)
for cx_, cy_, tilt in ((-26, 243.5, -.08), (-40, 274.5, -.02)):
    for q in (-1, 1):
        k = np.linspace(0, 2*np.pi, 22); lx = q*(8.5-8.0*np.cos(k)); ly = 4.4*np.sin(k)*(1-.25*np.cos(k))+lx*tilt
        tube('Trim', np.stack(chest(cx_+lx, cy_+ly, .0045), 1), .0022, GOLD, 5)
    p = chest(np.array(float(cx_)), cy_, .006); ball('Trim', tuple(float(v) for v in p), (.0062, .0062, .0045), GOLD, 12, 8)

# ---------- 앞뒤로 갈라진 치맛자락
def panel(u, t, o, rows, sign):
    py, hw, ze, zc = (np.interp(t, np.linspace(0, 1, len(rows)), [r[i] for r in rows]) for i in range(4)); b = (u-.5)*np.pi; c = np.abs(np.cos(b))**(1-.38*sm(t*3.2))
    return X(hw*np.sin(b)*(1+o/.12)), Y(py), X(ze+(zc-ze)*c)+sign*o*c
FRONT = [(430,74,0,59), (470,74,9,57.5), (540,70,13,55), (620,68,13,55), (700,66,13,56), (780,64,13,57), (848,62,13,58)]
BACK = [(430,74,0,-59), (470,83,7,-71), (540,89,1,-77), (620,92,-14,-82), (700,95,-28,-87), (780,98,-41,-92), (842,101,-51,-97)]
for rows, sign in ((FRONT, 1), (BACK, -1)):
    cloth('Lower', lambda u, t, o: panel(u, t, o, rows, sign), 40, 30, RED, 0x5a170e, ink=lambda u, t: np.clip((t-.10)/.08, 0, 1))
    for e in (0, 1):
        k = np.linspace(.09, 1, 40); tube('Lower', np.stack(panel(e+0*k, k, .001, rows, sign), 1), .0036, GOLD, 6)
    k = np.linspace(0, 1, 50); tube('Lower', np.stack(panel(k, 1+0*k, .001, rows, sign), 1), .0036, GOLD, 6)
def on_front(dx, py, o=.003): # 앞자락 위의 점
    t = (np.asarray(py, float)-430)/418; rows = FRONT; hw = np.interp(t, np.linspace(0, 1, 7), [r[1] for r in rows]); u = np.arcsin(np.clip(np.asarray(dx, float)/hw, -1, 1))/np.pi+.5; return panel(u, t, o, rows, 1)
for k in range(5): # 매화 한 송이
    an = k*2*np.pi/5+np.pi/2; grid('~Lower', 14, 3, lambda u, t, an=an: on_front(24+10*np.cos(an)+8.2*t*np.cos(u*two), 794-10*np.sin(an)-8.2*t*np.sin(u*two)), 0xf0b24a)
grid('~Lower', 12, 2, lambda u, t: on_front(24+4*t*np.cos(u*two), 794-4*t*np.sin(u*two), .0045), 0xd08a2a)
for line, r in (([(22,808),(14,819),(3,828)], .0030), ([(33,786),(41,778),(46,768)], .0018), ([(36,784),(44,782),(50,779)], .0018), ([(36,782),(38,776),(38,772)], .0015)):
    p = np.array(line, float); k = np.linspace(0, len(p)-1, 12); tube('~Lower', np.stack(on_front(np.interp(k, np.arange(len(p)), p[:,0]), np.interp(k, np.arange(len(p)), p[:,1]), .003), 1), r, 0xf0b24a, 6)
for dx, py, r in ((46,763,4.5), (52,778,3.8), (38,771,3.5)):
    grid('~Lower', 12, 2, lambda u, t: on_front(dx+r*t*np.cos(u*two), py-r*t*np.sin(u*two), .004), 0xf0b24a)
leg('Lower', X, Y, [(468,37,27,32,-2), (510,38,29,35,-3), (580,40,28,34,-9), (650,40,24,28,-17), (700,40,22,25,-24), (750,40,22.5,26,-31), (810,40,20,24,-36), (870,40,17,20,-38), (925,40,15,18,-38), (965,40,15,19,-34)], 0x5b4447)
shoe('Lower', X, Y, [(-65,40,14,950,997), (-57,40,20,943,997), (-38,40,22,950,997), (-16,40,23,963,997), (8,40,24,969,997), (30,40,25,972,997), (48,40,22,977,997), (60,40,13,986,997)], 0x8c2416, 0x40302f)
for q in (-1, 1):
    b = np.linspace(0, two, 40); tube('Lower', np.stack([X(q*40+20*np.sin(b)), Y(956-12*np.cos(b)*-1), X(-26+33*np.cos(b))], 1), .0026, GOLD, 6)
    for s_ in (-1, 1):
        k = np.linspace(0, two, 18); tube('Lower', np.stack([X(q*40+s_*(7-6.5*np.cos(k))), Y(967-3.5*np.sin(k)), X(13+0*k+2*np.cos(k))], 1), .0022, GOLD, 5)
    ball('Lower', (float(X(q*40)), float(Y(968)), float(X(14))), .0055, GOLD, 10, 8)

# ---------- 머리카락
DARK, MID, LITE = lin(0x831a13), lin(0xdc4229), lin(0xffa584)
cy, cz = 1.690, -.030; TOP = 1.823-cy
def tone(a, y, edge=1.): # 가르마에서 만두로 흐르는 결
    w = a+.05*np.sin(5.3*a+.7)+.022*np.sin(17*a+2); k = np.clip((.5+.28*np.sin(30*w)+.15*np.sin(67*w+1.3))*.75+.22, 0, 1)*edge
    c = DARK+(MID-DARK)*k[:,None]; z = .005*np.sin(19*a+1); s = sm((y-1.752-z)/.003)*sm((1.778+1.4*z-y)/.003)*(np.sin(11*a+.8*np.sin(23*a)) > -.3)
    return c+(LITE-c)*(.42*s*edge)[:,None]
def dome(a, y, o=0, low=True):
    up = np.maximum(y-cy, 0)/TOP; dn = np.maximum(cy-y, 0)/.147 if low else 0*y; k = np.sqrt(np.clip(1-up**2-dn**2, 0, 1)); rz = np.where(np.cos(a) > 0, .133, .143)
    return (.117+o)*k*np.sin(a), y, cz+(rz+o)*k*np.cos(a)
# 뒤통수를 감싸는 머리: 귀 위와 뒤를 지나 목덜미에서 뾰족하게 모인다
def hem(a): a = np.abs(a); return np.interp(a, [0,.75,1.15,1.45,1.75,2.1,2.7,np.pi], [1.765,1.735,1.682,1.660,1.622,1.576,1.568,1.566])
def cap(u, t):
    a = (2*u-1)*np.pi; y = hem(a)+(cy+TOP-hem(a))*np.cos(t*np.pi/2); flow = np.sin(92*(y+.10*np.abs(np.sin(a)))); o = .0022*flow*sm(t*5)*np.where(np.cos(a) < .2, 1, .3)
    return dome(a, y, o)
def cap_color(u, t):
    a = (2*u-1)*np.pi; x, y, z = cap(u, t); k = .5+.5*np.sin(92*(y+.10*np.abs(np.sin(a)))+.5); part = g(np.abs(np.pi-np.abs(a)), .035)
    return (DARK+(MID-DARK)*(.30+.62*k)[:,None])*(1-.45*part)[:,None]
grid('Hair', 96, 34, cap, cap_color, flip=True)
# 두피를 머리색으로 칠해 가닥 사이로 살이 비치지 않게 한다
P = skin[1]; a = np.arctan2(P[:,0], P[:,2]-cz); w = sm((P[:,1]-hem(a)-.040-.035*g(np.abs(a)-1.95, .3))/.008)*((np.abs(P[:,0]) < .084) | (P[:,1] > 1.672))
skin[3][:,:3] = skin[3][:,:3]*(1-w[:,None])+DARK*w[:,None]
def sweep(name, pts, width, off, thick, n=6, m=18, ph=0): # 도안의 정면 좌표로 그린 가닥을 머리 겉면에 얹는다
    p0, p1, p2 = (np.array(p, float) for p in pts)
    for top in (True, False):
        def f(u, t):
            q = .0+t; c = ((1-q)**2)[:,None]*p0+(2*q*(1-q))[:,None]*p1+(q*q)[:,None]*p2; d = (2*(1-q))[:,None]*(p1-p0)+(2*q)[:,None]*(p2-p1); d /= np.linalg.norm(d, axis=1, keepdims=True)+1e-9
            w = width*np.minimum(1, .35+1.6*q)*(1-np.clip((q-.40)/.60, 0, 1)**1.5); v = c+np.stack([-d[:,1], d[:,0]], 1)*((u-.5)*w)[:,None]; y = Y(v[:,1]); R = .123+off
            k = np.sqrt(np.clip(1-(np.maximum(y-cy, 0)/(TOP+off*.7))**2, 1e-4, 1)); s = np.clip(X(v[:,0])/(R*k), -.985, .985); o = off+(thick*np.sin(np.pi*u)**.7 if top else -.001)
            return (R+o-off)*k*s, y, cz+(.150+o-.020*sm((1.73-y)/.07))*k*np.sqrt(1-s*s)
        grid(name, n, m, f, lambda u, t: tone(ph+(u-.5)*.35, f(u, t)[1], (.5+.5*np.sin(np.pi*np.clip(u, .03, .97))**.5) if top else .5*np.ones_like(u)), flip=not top)
part = (9, 33)
for i, (c1, e1, wd, of) in enumerate((((-40,40),(-69,120),22,.000), ((-46,58),(-63,136),22,.003), ((-32,66),(-53,129),22,.005), ((-14,76),(-37,118),21,.008), ((1,86),(-22,119),19,.010), ((13,94),(-12,124),15,.013))):
    sweep('Hair', (part, c1, e1), wd, of*.7, .004, ph=-.3-.33*i)
for i, (c1, e1, wd, of) in enumerate((((48,44),(66,122),22,.000), ((38,52),(61,137),22,.004), ((26,62),(44,126),19,.008))):
    sweep('Hair', ((11, 33), c1, e1), wd, of*.7, .004, ph=.4+.33*i)
# 옆머리: 귀 앞에서 쇄골까지
def lock(pts, wid, thick, ph, n=12):
    p = np.array(pts, float); k = np.linspace(0, 1, len(p))
    for q in (-1, 1):
        def f(u, t, q=q):
            c = [np.interp(t, kk, smooth_path(p)[:,i]) for i in range(3)]; w = np.interp(t, k, wid)*.5; b = u*2*np.pi; e = np.cos(b)*w; h = np.sin(b)*w*thick
            return q*X(c[0]+.42*e+.9*h), Y(c[1]), X(c[2]-.9*e+.42*h) # 넓은 면이 옆을 본다. 앞에서는 얇고 옆에서는 틈이 없다
        grid('Lock', n, 26, f, lambda u, t: tone(ph+.10*np.cos(u*2*np.pi), Y(150+0*t), .55+.45*np.clip(np.sin(u*2*np.pi)+.4, 0, 1)), flip=q < 0)
kk = np.linspace(0, 1, 40)
def smooth_path(p):
    k = np.linspace(0, 1, len(p)); q = np.stack([np.interp(kk, k, p[:,i]) for i in range(3)], 1)
    for _ in range(6): q[1:-1] = .25*q[:-2]+.5*q[1:-1]+.25*q[2:]
    return q
lock([(-51,84,8),(-53,106,9),(-52,128,10),(-51,150,10),(-52,172,12),(-52,192,22),(-44,208,36),(-33,221,46)], [30,28,23,21,18,13,7,.4], .30, .5)
lock([(-52,86,-2),(-55,108,-1),(-54,130,1),(-54,152,3),(-55,172,6),(-55,190,15),(-50,203,27),(-43,212,37)], [14,15,15,14,12,9,5,.4], .30, 1.1)
# 만두머리
for q in (-1, 1):
    C0 = np.array([q*59*S, Y(49), X(-64)]); ax = np.array([q*.72, .42, -.30]); ax /= np.linalg.norm(ax); e1 = np.cross(ax, [0, 1, 0]); e1 /= np.linalg.norm(e1); e2 = np.cross(ax, e1)
    def bun(u, t, grow=1.):
        th = t*np.pi; ph = u*2*np.pi; r = .0510*grow*(1+.020*np.sin(4*ph+5.5*th)*np.sin(th)); n_ = (np.cos(th)*ax[:,None]+np.sin(th)*(np.cos(ph)*e1[:,None]+np.sin(ph)*e2[:,None])); return tuple(C0[:,None]+n_*r*np.array([1., 1.03, 1.08])[:,None])
    def bun_color(u, t):
        k = .5+.5*np.sin(2*np.pi*4*u+5.5*t*np.pi+.6); y = bun(u, t)[1]; c = DARK+(MID-DARK)*(.28+.66*k)[:,None]; s = sm((y-1.806)/.004)*sm((1.826-y)/.004)*(k > .45); return c+(LITE-c)*(.38*s)[:,None]
    grid('Hair', 40, 24, bun, bun_color, flip=q > 0)
    # 매화 장식과 술
    F = np.array([q*67.5*S, Y(80), X(-36)]); nz = np.array([q*.80, .05, .60]); nz /= np.linalg.norm(nz); nx = np.cross([0, 1, 0], nz); nx /= np.linalg.norm(nx); ny = np.cross(nz, nx); M_ = np.stack([nx, ny, nz], 1)
    def petal(u, t, k):
        ph = u*2*np.pi; r = t; an = k*2*np.pi/5+np.pi/2; lx = .0155+.0128*r*np.cos(ph); ly = .0135*r*np.sin(ph); lz = .0045*np.sqrt(np.clip(1-r*r, 0, 1))+.006*r*r*np.cos(ph)-.002; p = np.stack([lx*np.cos(an)-ly*np.sin(an), lx*np.sin(an)+ly*np.cos(an), lz]); return tuple(F[:,None]+M_@p)
    for k in range(5):
        grid('Flowers', 14, 4, lambda u, t, k=k: petal(u, t, k), lambda u, t: lin(0xfff3e6)*(1.0-.22*g(t-1, .22))[:,None])
    for r_, n_, s_ in ((0, 1, .0052), (.0088, 7, .0021)):
        for k in range(n_):
            p = F+M_@np.array([r_*np.cos(k*2*np.pi/max(n_,1)), r_*np.sin(k*2*np.pi/max(n_,1)), .0062]); ball('~Flowers', tuple(p), s_, 0xffcf5e, 10 if r_ == 0 else 6, 6 if r_ == 0 else 4)
    tx, tz = q*72*S, X(-40)
    ball('Flowers', (tx, float(Y(103)), tz), (.0055, .0060, .0055), GOLD, 10, 8)
    loft('Flowers', [(float(Y(105)), .004, .004, tx, tz), (float(Y(109)), .0078, .0078, tx, tz), (float(Y(125)), .0095, .0095, tx, tz), (float(Y(141)), .0125, .0125, tx, tz), (float(Y(141.5)), .001, .001, tx, tz)], lambda u, t: lin(0xe0a63e)*(.72+.36*(np.sin(u*2*np.pi*9) > 0))[:,None], 27, m=8)

# ---------- 게임 형식으로 내보내기
settle(('Hair', 'Lock', 'Flowers'), side=.92, back=.90, top=.88, low=1.60)
EYE = widen_eyes(src, V, (WIDE*25*S, float(Y(125.0))), .19, .010) # 요요와 같은 눈 길이
face_parts(src, V, 1., EYE, (0.0345, 0.0448), lambda P: (P[:,1] > 1.535) | ((P[:,1] > 1.455) & (np.abs(P[:,0]) < .050) & (P[:,2] > np.where(P[:,1] < 1.515, -.040, -.078))), .5, inner=1.)
mx, my = WIDE*32.2*S, float(Y(140.7)); near = (np.abs(P[:,0]-mx) < .02) & (np.abs(P[:,1]-my) < .02) & (P[:,2] > 0); mz = float(P[near][np.argmin(np.hypot(P[near,0]-mx, P[near,1]-my)), 2])
ball('~Mole', (mx, my, mz), (.0015, .0015, .0011), 0x3a1a18, 10, 6); q = parts['Mole'][0]
add('Face', (H(q[0]), None), q[1], q[2], None, {m: np.zeros_like(q[0]) for m in ('happy', 'sad')})
for nm in ('Hair', 'Lock', 'Flowers'):
    for p in parts[nm]: add(nm, (H(p[0]), None), p[1], p[2])
for nm in ('Dress', 'Trim'):
    for p in parts[nm]: add('Dress', (B(p[0]), None), p[1], p[2])
for p in parts['Lower']: add('Lower', (B(p[0]), None), p[1], p[2])
arm_skin(src, skin[3][:,:3], bare=True)
export(OUT)
