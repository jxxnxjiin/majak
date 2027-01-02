"""비취 만들기. README.md 의 순서대로 실행한다. Blender 는 쓰지 않는다."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from shared.anime import *

OUT = HERE.parents[2]/'public/3d/characters/figures/bichwi/bichwi.glb'
src, V = fit(HERE)
WIDE = 1.065
widen(src, V, WIDE)
skin = src[0]
LOD.update(Hair=.78, Lower=.78, Shirt=.9)

# ---------- 도안 치수: 몸 가운데, 턱, 옆모습의 몸 중심을 기준으로 픽셀을 m 로 바꾼다
S = .00216
Y = lambda py: 1.543+(156.5-np.asarray(py, float))*S
X = lambda dx: np.asarray(dx, float)*S
CREAM, GREEN, DEEP, PALE, ORANGE = 0xf5efe3, 0x4d7f60, 0x2f5f49, 0xa3c4a4, 0xe89a62
skin[3][:, :3] *= lin(0xffe6d6)
two = np.pi*2

# 머리는 위의 치수로, 몸은 새 도안의 치수로 잰다
HX, HY = X, Y
U = .0020
Y = lambda py: 1.543+(180-np.asarray(py, float))*U
X = lambda dx: np.asarray(dx, float)*U
# ---------- 저고리: 허리띠 위로 살짝 부푼다
B_ = np.array([(196,26,29,-25),(203,42,33,-25),(211,55,38,-24),(222,61,41,-23),(240,61,46,-21),(262,58,51,-17),(285,55,49,-17),(315,55,49,-15),(330,57,50,-14),(339,55,48,-13),(346,49,43,-13)], float)
at = lambda R, py: [np.interp(py, R[:,0], R[:,i]) for i in (1, 2, 3)]
def shirt(u, t):
    py = np.interp(t, np.linspace(0, 1, len(B_)), B_[:,0]); a = u*two; py = np.maximum(py, 196+13*g(np.sin(a), .55)*(np.cos(a) > 0)); w, h, c = at(B_, py); f = 1.2*np.sin(a*9)*g(py-331, 10); return X((w+f)*np.sin(a)), Y(py), X(c+(h+f)*np.cos(a))
grid('Shirt', 60, 34, shirt, lambda u, t: lin(CREAM)*(1-.10*g(t-.97, .03))[:,None])
def on(dx, py, o=.003, back=False): # 저고리 겉면의 점
    w, h, c = at(B_, py); s = np.clip(np.asarray(dx, float)/w, -.985, .985); k = np.sqrt(1-s*s); d = -1 if back else 1; return X(w*s)+o*s, Y(py), X(c+d*h*k)+d*o*k
front = lambda x, y, o=.003: on(np.asarray(x)*.86, np.asarray(y)+10, o)
def line(pts, r, col, name='Shirt', put=front, n=8):
    p = np.array(pts, float); k = np.linspace(0, len(p)-1, (len(p)-1)*n+1); q = np.stack([np.interp(k, np.arange(len(p)), p[:,i]) for i in (0, 1)], 1)
    for _ in range(20): q[1:-1] = .25*q[:-2]+.5*q[1:-1]+.25*q[2:]
    tube(name, np.stack(put(q[:,0], q[:,1]), 1), r, col, 6)
def ribbon(name, put, pts, widths, col, o, n=5): # 부드러운 띠 무늬
    p = np.array(pts, float); kk = np.linspace(0, 1, 60); q = np.stack([np.interp(kk, np.linspace(0, 1, len(p)), p[:,i]) for i in (0, 1)], 1)
    for _ in range(14): q[1:-1] = .25*q[:-2]+.5*q[1:-1]+.25*q[2:]
    d = np.gradient(q, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True)+1e-9; nn = np.stack([-d[:,1], d[:,0]], 1)
    def f(u, t):
        i = t*59; c = np.stack([np.interp(i, np.arange(60), q[:,j]) for j in (0, 1)], 1); m = np.stack([np.interp(i, np.arange(60), nn[:,j]) for j in (0, 1)], 1); v = c+m*((2*u-1)*np.interp(t, np.linspace(0, 1, len(widths)), widths))[:,None]; return put(v[:,0], v[:,1], o)
    grid('~'+name, n, 40, f, col)
def spot(name, put, cx, cy, r, col, o): grid('~'+name, 22, 4, lambda u, t: put(cx+r*t*np.cos(u*two), cy-r*t*np.sin(u*two), o), col)
def cloud(name, put, puffs, curl, col, ground, o): # 몽글한 구름과 말린 눈
    for x, y, r in puffs: spot(name, put, x, y, r, col, o)
    x, y, r = curl; spot(name, put, x, y, r, ground, o+.0012); spot(name, put, x+r*.18, y+r*.22, r*.62, col, o+.0024); spot(name, put, x+r*.42, y+r*.02, r*.26, ground, o+.0036)
rear = lambda x, y, o=.003: on(-np.asarray(x)*.80, np.asarray(y)+10, o, True)
ribbon('Shirt', front, [(-32,324),(-24,310),(-8,300),(14,298),(36,297),(52,284),(58,262),(58,238),(61,214)], [1, 4, 5.5, 6, 7, 9, 11, 10, 3], PALE, .0026)
cloud('Shirt', front, [(20,256,13), (27,240,13), (41,231,13), (50,246,12), (38,257,11)], (34,257,11), PALE, CREAM, .0030)
ribbon('Shirt', rear, [(-66,222),(-42,222),(-12,224),(12,236),(16,256),(0,270),(-14,283),(-4,298),(24,302),(44,312),(42,329)], [2, 8, 9, 10, 10, 10, 9, 8, 8, 7, 1.5], PALE, .0026)
# 비스듬한 여밈과 매듭 단추 둘
line([(1,199),(-14,206),(-25,217),(-30,240),(-36,272),(-46,300),(-58,322),(-62,333)], .0030, DEEP)
for x, y in ((-20,211), (-25,235)):
    k = np.linspace(-15, 15, 12); tube('Shirt', np.stack(front(x+k, y+0*k, .005), 1), .0052, GREEN, 8)
    for e in (-15, 15): ball('Shirt', tuple(float(v) for v in front(float(x+e), float(y), .005)), (.0068, .0068, .0055), GREEN, 10, 8)
    ball('Shirt', tuple(float(v) for v in front(float(x), float(y), .008)), (.0070, .0078, .006), DEEP, 10, 8)
# 세운 깃: 초록 바탕에 크림색 단
neck = lambda a: 183+7*np.cos(a/2)**2+17*np.clip(1-np.abs(a)/.62, 0, 1)**1.1
def collar(u, t, o=0):
    a = (u-.5)*two; py = neck(a)*(1-t)+(204+8*np.cos(a/2)**6)*t; r = 24.5+3*t; return X((r+o)*np.sin(a)), Y(py), X(-25+(r+3.5+o)*np.cos(a)+4*(1-t)*np.cos(a/2)**2)
grid('Shirt', 52, 8, collar, lambda u, t: np.where((t < .16)[:,None], lin(CREAM), lin(GREEN)), crisp=True); grid('Shirt', 48, 3, lambda u, t: collar(u, t*.7, -1.6), 0xd9cfc0, ink=0)
tube('Shirt', np.stack(collar(np.linspace(0, 1, 60), np.zeros(60), .2), 1), .0030, CREAM, 6)

# ---------- 허리띠, 앞치마, 바지
loft('Lower', [(float(Y(y)), float(X(w)), float(X(h)), 0, float(X(-13))) for y, w, h in ((342,47,42),(345,51,46),(360,51.5,46.5),(362,50.5,45.5),(364,52.5,47.5),(378,53,48),(381,50,45))], DEEP, 48, m=14)
A_ = np.array([(376,51,46,-13),(390,55,49,-13),(420,64,55,-14),(480,80,65,-16),(560,96,77,-17),(612,105,83,-18)], float)
def wrap(a, py, o=0): w, h, c = at(A_, py); return X(w*np.sin(a))+o*np.sin(a), Y(py), X(c+h*np.cos(a))+o*np.cos(a)
def skirt(u, t, o): # 뒤로 갈수록 옅은 주름이 잡힌다
    a = u*two; return wrap(a, 376+236*t, o+.0045*t*np.cos(a*8)*np.clip(.3-np.cos(a), 0, 1))
green = lambda u, t: lin(GREEN)*(1.05-.06*g(t, .08))[:,None]
cloth('Lower', skirt, 84, 16, green, 0x33594a)
grid('~Lower', 84, 2, lambda u, t: skirt(u, .945+.018*t, .0016), CREAM)
def apron(u, t, o): a = -.66+1.62*u; return wrap(a, 376+238*t, .003+.005*t+o) # 앞으로 겹친 자락
cloth('Lower', apron, 34, 18, green, 0x33594a)
def on_apron(dx, py, o): w, h, c = at(A_, py); s = np.clip(np.asarray(dx, float)/w, -.97, .97); return wrap(np.arcsin(s), py, .003+.005*(np.asarray(py)-376)/238+o)
grid('~Lower', 3, 34, lambda u, t: apron(.030+.030*u, .10+.855*t, .0016), CREAM); grid('~Lower', 34, 2, lambda u, t: apron(.030+.97*u, .937+.018*t, .0016), CREAM)
low = lambda x, y, o: on_apron(x, np.asarray(y)+18, o)
ribbon('Lower', low, [(-9,573),(-2,562),(12,553),(28,552),(44,560),(58,556),(68,543)], [1.5, 4, 5, 5.5, 6, 7, 6], CREAM, .0026)
cloud('Lower', low, [(40,535,12), (48,521,12), (61,514,12), (67,528,11), (56,541,11)], (52,531,10.5), CREAM, GREEN, .0030)
# 주황 매듭
def pad(cx, cy_, rx, ry, rot, lift, col=ORANGE):
    def f(u, t):
        a = u*two; px, qy = rx*t*np.cos(a), ry*t*np.sin(a); x, y, z = on_apron(cx+px*np.cos(rot)-qy*np.sin(rot), cy_+px*np.sin(rot)+qy*np.cos(rot), 0); return x, y, z+lift+.014*np.sqrt(np.clip(1-t*t, 0, 1))
    grid('Lower', 22, 6, f, lambda u, t: lin(col)*(1-.14*g(np.sin(u*two), .35)*(1-t))[:,None])
for x0, y0, x1, y1, w0, w1 in ((-28,384,-36,478,6,13), (-22,384,-12,434,6,11)):
    def strip(u, t, o): x, y, z = on_apron(x0+(x1-x0)*t+(2*u-1)*(w0+(w1-w0)*t), y0+(y1-y0)*t+5*(u-.5)*t, .010+.004*np.sin(np.pi*t)); return x, y, z+o
    cloth('Lower', strip, 6, 10, ORANGE, 0xb9703f)
pad(-41, 397, 10, 22, .95, .012); pad(-9, 396, 10, 22, -.95, .012)
x, y, z = (float(v) for v in on_apron(-25., 384., .022)); ball('Lower', (x, y, z), (.018, .020, .014), 0xd98748, 16, 10)
# 다리, 무릎 양말, 끈 구두
ankle = skin[3][np.argmin(np.linalg.norm(skin[1]-[.1, .25, .03], axis=1)), :3]
leg('Lower', X, Y, [(560,41,25,30,-25), (620,42,23,27,-31), (660,43,21.5,25,-37), (700,44,20,24,-42)], lambda u, t: np.tile(ankle, (len(u), 1)), 24)
leg('Lower', X, Y, [(686,44,19,23,-41), (687,44,22.5,26,-41), (710,44,21.5,25,-43), (745,45,19,22,-46), (790,46,15.5,18.5,-47), (825,46,13.5,16,-47), (850,46,15,18,-44)], lambda u, t: lin(CREAM)*(1-.10*g(t-.05, .03))[:,None], 26, m=28, soft=1)
SHOE = [(-74,46,19,845,898), (-66,46,25,836,898), (-46,46,26,840,898), (-24,47,26.5,851,898), (-2,47,27.5,857,898), (18,48,27.5,860,898), (32,48,24,867,898), (41,48,14,876,898)]
shoe('Lower', X, Y, SHOE, GREEN, 0xf3ede2, 24, 30, 16, grow=1.2); strap('Lower', X, Y, SHOE, -24, -13, DEEP, 2.)
for q in (-1, 1): ball('Lower', (float(X(q*(47+27.5))), float(Y(869)), float(X(-18))), (.004, .010, .010), 0xd9a441, 10, 8)

# ---------- 머리카락: 결이 뻗치는 머리와 양갈래로 땋은 머리
BX, BY = X, Y; X, Y = HX, HY
DARK, MID, LITE = lin(0x2c5542), lin(0x5f9270), lin(0x9bcfa6)
cy, cz = 1.690, -.030; RX, RY = .128, 1.808-1.690
def tone(a, y, edge=1.):
    w = a+.05*np.sin(5.3*a+.7)+.022*np.sin(17*a+2); k = np.clip((.5+.28*np.sin(24*w)+.15*np.sin(57*w+1.3))*.65+.35, 0, 1)*edge
    c = DARK+(MID-DARK)*k[:,None]; z = .005*np.sin(19*a+1); s = sm((y-1.742-z)/.003)*sm((1.764+1.4*z-y)/.003)*(np.sin(12*a+.8*np.sin(25*a)) > -.1); c = c+(LITE-c)*(.45*s*edge)[:,None]
    return c*(1-.28*sm((1.590-y)/.03)*(np.cos(a) < .2))[:,None]
def dome(a, y, o=0):
    k = np.sqrt(np.clip(1-(np.maximum(y-cy, 0)/RY)**2, 0, 1)); rz = np.where(np.cos(a) > 0, .147, .150); return (RX+o)*k*np.sin(a), y, cz+(rz+o)*k*np.cos(a)
def drop(t, end, top=.40, start=.02):
    if np.ndim(end) == 0 and end > cy-.012: return cy+RY*np.cos((start+(1-start)*t)*np.arccos(np.clip((end-cy)/RY, -1, 1))) # 짧은 가닥은 머리 둘레까지 내려갔다 접히지 않게 그 자리에서 끝낸다
    return np.where(t < top, cy+RY*np.cos((start+(1-start)*t/top)*np.pi/2), cy+(end-cy)*np.clip((t-top)/(1-top), 0, 1))
P = skin[1]; a = np.abs(np.arctan2(P[:,0], P[:,2]-cz)); edge_ = np.interp(a, [0, .8, 1.1, 1.5, 1.9, 2.3, np.pi], [1.716, 1.700, 1.680, 1.668, 1.640, 1.590, 1.575]); w = sm((P[:,1]-edge_)/.010)*((np.abs(P[:,0]) < .084) | (P[:,1] > 1.68)); skin[3][:,:3] = skin[3][:,:3]*(1-w[:,None])+DARK*w[:,None]
def bob(a, t, o, end, flare=0, hug=.040):
    y = drop(t, end); e = np.clip((t-.60)/.40, 0, 1); return dome(a, y+.45*flare*e**3, .003+o-hug*sm((1.668-y)/.10)+flare*e**2.1)
under = lambda u: (2*u-1)*np.pi
base_end = lambda a: np.interp(np.abs(a), [0, 1.0, 1.05, 1.5, 1.9, 2.4, np.pi], [1.700, 1.700, 1.650, 1.630, 1.600, 1.575, 1.568])
grid('Hair', 64, 18, lambda u, t: bob(under(u), t, -.004, base_end(under(u))), lambda u, t: tone(under(u), drop(t, base_end(under(u))), .66))
rng = np.random.RandomState(4)
def layer(n, a, lo, hi, of, fl, bend, thick, wide, start=0): # 위로 갈수록 짧은 층. 끝은 뒤 가운데에서 바깥으로 휜다
    ed = np.linspace(a, two-a, n+1)+rng.uniform(-.06, .06, n+1)
    for i in range(n):
        c = (ed[i]+ed[i+1])/2; d = np.sign(c-np.pi+rng.uniform(-.5, .5)); b = bend*(.6+.8*rng.rand())*np.clip((min(c, two-c)-1.25)/.6, 0, 1); f = fl*(.5+rng.rand()); lift = of+.005*(i % 2)
        def path(a, t, o, end, d=d, b=b, f=f, lift=lift): return bob(a+d*b*np.clip((t-.45)/.55, 0, 1)**1.8, t, o+lift*sm(t*2), end, 0)if f == 0 else bob(a+d*b*np.clip((t-.45)/.55, 0, 1)**1.8, t, o+lift*sm(t*2)+f*np.clip((t-.6)/.4, 0, 1)**1.6, end)
        leaf('Hair', tone, path, ed[i]-wide, ed[i+1]+wide, float(Y(lo+(hi-lo)*rng.rand())), 6, 16, thick, .97, .5+.30*d, inner=True, ts=.44)
layer(9, 1.75, 141, 152, .001, .004, .08, .007, .07)
layer(13, 1.10, 116, 136, .005, .012, .16, .010, .08)
layer(11, 1.10, 92, 114, .012, .016, .20, .012, .10)
layer(9, 1.05, 70, 92, .016, .020, .22, .013, .11)
def fr(a, t, o, end, bend=0):
    y = drop(t, end, .56, .03); a = a+bend*np.clip((t-.35)/.65, 0, 1)**1.7; return dome(a, y, .004+.010*sm(t*1.2)+o-.022*sm((1.73-y)/.07))
for a0, a1, e, pt, of, b in ((-1.20,-.78,115,.3,.000,-.10), (-.98,-.52,105,.3,.009,-.16), (-.70,-.26,98,.35,.001,-.14), (-.40,-.04,113,.6,.011,.06), (-.16,.24,108,.5,.003,.08), (.10,.50,97,.7,.013,.20), (.38,.80,103,.7,.004,.16), (.66,1.04,107,.7,.011,.12), (.86,1.20,115,.7,.001,.08)):
    leaf('Hair', tone, lambda a, t, o, end, of=of, b=b: fr(a, t, o+of*sm(t*3), end, b), a0, a1, float(Y(e)), 8, 18, .012, .97, pt, ts=.40)
def side(s_, x0, dz):
    def f(a, t, o, end):
        y = drop(t, end, .34, .10); u = (a-1.0)/.4; x, _, z = dome(a, y, .006+o); w = sm((1.76-y)/.14); x2 = x0+.032*u; z2 = .046+dz+o-.012*u; return s_*(x+(x2-x)*w), y, z+(z2-z)*w
    return f
for s_ in (-1, 1):
    for a0, a1, x0, dz, e in ((.98,1.36,.083,.016,145), (1.12,1.60,.094,-.006,136)):
        q = (a0, a1) if s_ > 0 else (a1, a0); leaf('Lock', tone, side(s_, x0, dz), q[0], q[1], float(Y(e)), 6, 18, .008, .95, .35, ts=.45)
k = np.linspace(0, 1, 26) # 정수리의 둥근 잔머리
for c0 in ([(-3,42,-16),(-9,31,-14),(-3,24,-6),(9,24,2),(20,31,8)], [(2,42,-14),(7,33,-10),(16,31,-4),(24,37,2)]):
    c = np.array(c0, float); p = np.stack([np.interp(k, np.linspace(0, 1, len(c)), c[:,i]) for i in range(3)], 1)
    for _ in range(4): p[1:-1] = .25*p[:-2]+.5*p[1:-1]+.25*p[2:]
    tube('Hair', np.stack([X(p[:,0]), Y(p[:,1]), X(p[:,2])], 1), .0052*np.sin(np.pi*np.clip(.30+.70*k, 0, 1))**.8+.0003, 0x5f9270, 8)

# 땋은 머리: 세 가닥을 엮어 어깨 앞으로 늘어뜨린다
BP = np.array([(40,164,-38),(42,178,-27),(44,192,-6),(46,206,13),(48,224,23),(51,250,29),(53,285,30),(54,330,28)], float)
def braid_path(t):
    k = np.linspace(0, 1, 80); q = np.stack([np.interp(k, np.linspace(0, 1, len(BP)), BP[:,i]) for i in range(3)], 1)
    for _ in range(25): q[1:-1] = .25*q[:-2]+.5*q[1:-1]+.25*q[2:]
    return np.stack([np.interp(t, k, q[:,i]) for i in range(3)], 1)
for q in (-1, 1):
    k = np.linspace(0, 1, 64); c = braid_path(k); slim = 1.08-.30*k
    for j in range(3):
        th = two*(4.6*k+j/3); x = q*(c[:,0]+5.6*slim*np.sin(th)); z = c[:,2]+3.4*slim*np.sin(2*th)
        tube('Braid', np.stack([BX(x), BY(c[:,1]), BX(z)], 1), .0135*slim, [0x4f8262, 0x5a8d6c, 0x467858][j], 7)
    e = c[-1]; n_ = 14; k = np.linspace(0, 1, n_) # 끈 아래로 남은 머리 끝
    for dx, ln, wd in ((-4, 44, .0085), (3, 52, .0100), (8, 38, .0075)): tube('Braid', np.stack([BX(q*(e[0]+dx*(.4+.9*k))), BY(e[1]+ln*k), BX(e[2]+2+2*np.sin(3*k))], 1), wd*np.sin(np.pi*np.clip(.35+.65*k, 0, 1))**.8+.0003, 0x4f8262, 7)
    o_ = (float(BX(q*e[0])), float(BY(e[1]-1)), float(BX(e[2])))
    ball('Braid', o_, (.0165, .0105, .0165), 0xd98748, 14, 8)
    for d in (-1, 1): # 작은 주황 리본
        def loop_(u, t, d=d):
            a = u*two; px, qy = 12*t*np.cos(a)+11, 7.5*t*np.sin(a)*(.55+.45*np.clip((t*np.cos(a)+1)/1.4, 0, 1)); return o_[0]+d*BX(px), o_[1]-BX(qy-.25*px+1), o_[2]+.013+.008*np.sqrt(np.clip(1-t*t, 0, 1))
        grid('Braid', 18, 5, loop_, lambda u, t: lin(ORANGE)*(1-.10*t)[:,None])
        cloth('Braid', lambda u, t, o, d=d: (o_[0]+d*BX(2+9*t+(u-.5)*(5+7*t)), o_[1]-BX(3+34*t+4*(u-.5)*d*t), o_[2]+.016+.004*np.sin(np.pi*t)+o), 4, 6, ORANGE, 0xb9703f)
    ball('Braid', (o_[0], o_[1], o_[2]+.018), (.0085, .0085, .007), 0xd98748, 10, 8)

# ---------- 옥빛 뿔
for q in (-1, 1):
    k = np.linspace(0, 1, 22); c = np.array([(33,68,8),(36,60,10),(39,48,15),(39.5,38,18),(37,28,18),(34,21,16)], float); p = np.stack([np.interp(k, np.linspace(0, 1, 6), c[:,i]) for i in range(3)], 1)
    for _ in range(5): p[1:-1] = .25*p[:-2]+.5*p[1:-1]+.25*p[2:]
    r = X(np.interp(k, [0, .2, .45, .75, .93, 1], [9.5, 10, 8.6, 5, 1.8, .2])); C0 = np.stack([X(q*p[:,0]), Y(p[:,1]), X(p[:,2])], 1)
    def horn(u, t):
        i = t*21; c_ = np.stack([np.interp(i, np.arange(22), C0[:,j]) for j in range(3)], 1); rr = np.interp(i, np.arange(22), r); a = u*two; return c_[:,0]+rr*np.sin(a), c_[:,1]+.0*a, c_[:,2]+rr*np.cos(a)
    grid('Ears', 22, 24, horn, lambda u, t: (lin(0x9fd6a8)*(1-.22*(1-t)**2)[:,None])+(lin(0xeafbe8)-lin(0x9fd6a8))*(.75*g(((u-.06*q) % 1)-.5+.44*1, .035)*sm(t*6)*sm((.9-t)*5))[:,None])

# ---------- 게임 형식으로 내보내기
face_parts(src, V, 1., (WIDE*.0413, 1.6392), (.0345, .0420), lambda P: (P[:,1] > 1.535) | ((P[:,1] > 1.492) & (np.abs(P[:,0]) < np.clip(.004+(P[:,1]-1.495)*1.3, 0, .046)) & (P[:,2] > np.where(P[:,1] < 1.505, -.050, -.080))), liner=1.25, wing=.25, brow=0x2f5b47)
for nm in ('Hair', 'Lock', 'Braid', 'Ears'):
    for p in parts[nm]: add(nm, (H(p[0]), None), p[1], p[2])
for nm in ('Shirt', 'Lower'):
    for p in parts[nm]: add(nm, (B(p[0]), None), p[1], p[2])
def bell(rows, col, n=40, ink=1.): # 넓은 칠부 소매
    R = np.array(rows, float); k = np.linspace(0, 1, len(R)); m = (len(R)-1)*3; u, t = np.meshgrid(np.linspace(0, 1, n+1), np.linspace(0, 1, m+1)); u = u.ravel(); t = t.ravel(); l = np.interp(t, k, R[:,0]); r = np.interp(t, k, R[:,1]); a = u*two
    Q = np.stack([r*np.sin(a), -l, r*np.cos(a)*.92], 1); add('Sleeve', (Q, None), outward(Q, gridI(n, m), np.array([0, -l.mean(), 0])), np.c_[np.tile(lin(col), (len(Q), 1)), np.full(len(Q), ink)], None, None, weights(Q[:,1]))
bell([(-.17,0.009), (-.13,0.090), (-.04,0.158), (.12,0.184), (.40,0.194), (.75,0.211), (1.1,0.248), (1.40,0.293), (1.56,0.315)], CREAM)
bell([(1.55,0.317), (1.56,0.322), (1.68,0.340), (1.82,0.358), (1.84,0.353)], GREEN); bell([(1.84,0.351), (1.6,0.310), (1.2,0.243), (.8,0.180)], 0xcfc6b6, 30, 0)
arm_skin(src, skin[3][:,:3], bare=True, hand=.74, thick=.92, start=.9)
export(OUT)
