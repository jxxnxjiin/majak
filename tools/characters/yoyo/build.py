import sys
from pathlib import Path
from math import sin, cos, pi, tau, sqrt, acos

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from shared.human import (
    BVHTree, Part, bed, export, g, hand_space, head, make_eyes, make_face, mix,
    rgb, rig_arm, sculpt, smooth, upper,
)

out = Path(__file__).resolve().parents[3] / 'public/3d/characters/figures/yoyo/yoyo.glb'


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


face = make_face(lambda x,y,z: 1413 < z < 1579 and y < -9 and abs(x)<72, sculpt, skin)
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


def eyelid(s, u, t, k, offset=0, pad=0):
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


def brow(s, u,t,k):
    x = 13+41*u
    h = 13.8+4.2*sin(2.68*u)-3.7*u**4
    h += (t-.5)*(3.8-2.7*u)*smooth((1-u)*6)*smooth(.23+u*14)
    h += (k=='happy')*(3.4*sin(pi*u)-.4) + (k=='sad')*(8-13*u)
    h += s*1.65*(1-u)
    return head(s*x, h, 144-.007*x*x+.8)


make_eyes(eyelid, brow, 0xffe7e9)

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


def fingers(x,y,z):
    l, _, _ = hand_space(x,y,z)
    return rgb(0xffdbd5).lerp(rgb(0xd4778b),.39*smooth((l-122)/56)+.19*g(l-90,8))


rig_arm(arm, fingers)
export(out)
