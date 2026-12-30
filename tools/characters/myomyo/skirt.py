"""묘묘의 허리 아래. 높이는 몸판 원점, 깊이는 앞쪽이 양수다."""
from math import cos, pi, sin, tau
from shared.human import Part, g, mix, rgb, smooth

plum, rose, gold, ivory = 0x9d2946, 0xe46879, 0xffce70, 0xfff7e7
floor = -3.395


def fit(piece):
    # 깃은 그대로 두고 허리와 허리띠를 함께 올린다.
    def resize(x,y,z):
        neck = smooth((z-1.19)/.16)
        waist = smooth((1.31-z)/1.04)
        return x*mix(.823,1,neck),y*mix(.91,1,neck),z+.115*waist
    piece.points = [resize(*p) for p in piece.points]


def peplum(cloth, seam, tube, oval):
    belt = Part('Sash')
    # 앞판 두 쪽과 뒤판은 옆트임으로 나누고 아래쪽 모서리를 둥글린다.
    for lo,hi,color in [(-pi/2,seam,0x93203e),(seam,pi/2,0xf8f3e9),(pi/2,pi,0xf8f3e9),(pi,1.5*pi,0xf8f3e9)]:
        def flap(u,t,k):
            a = mix(lo,hi,u)
            edge = min(u if lo!=pi else 1,1-u if hi!=pi else 1)*(hi-lo)
            lift = .119*g(edge,.19)+.044*sin(a)**2
            a += .095*(1-2*u)*t**3*g(edge,.24)
            y = .186-t*(.509-lift+.022*cos(3*a))
            spread = smooth((t-.26)/.94)
            x,_,z = cloth(a,.28-.24*t,-.012+.194*spread)
            x = mix(.591*sin(a),x,spread)
            z = mix(.39*cos(a),z,spread)
            return x,y,z
        n = round((hi-lo)*11)
        belt.grid(n,5,flap,color,True)
        tube(belt,lambda u:flap(u,1,None),.023,plum,n,4)
        def piping(u,t,k):
            x,y,z = flap(u,.89+.037*t,k)
            return 1.024*x,y,1.024*z
        belt.grid(n,1,piping,gold,True)
        for u in (0,1):
            if (lo,hi)[u] != pi:
                tube(belt,lambda t:flap(u,t,None),.018,plum,5,4)

    def sash(u,t,k):
        a = tau*u
        y = .218-.195*t+.014*cos(2*a+.51)+.013*sin(a)*sin(pi*t)
        pad = .042+.007*sin(10*t+1.75*sin(2*a))
        return (.587+pad)*sin(a),y,(.394+pad)*cos(a)

    belt.grid(44,6,sash,lambda u,t:rgb(plum).lerp(rgb(rose),.23+.16*sin(t*12+sin(tau*u))),True)
    for t in (0,1):
        def fold(u,v,k):
            x,y,z = sash(u,t,k)
            return x*(1-.135*v),y+.022*v*(2*t-1),z*(1-.178*v)
        belt.grid(44,1,fold,plum)
        tube(belt,lambda u:sash(u,t,None),.008,gold,44,3)

    # 공단을 접은 고리와 길이가 다른 두 꼬리
    for s in (-1,1):
        def loop(u,t,k):
            a = tau*u
            w = .067+.142*sin(pi*t*.72)**1.4
            x = .06+.468*t-.021*cos(a)*sin(pi*t)+.028*sin(a)*t
            y = .108+.068*t+w*sin(a)
            z = .495+.098*sin(pi*t)-.117*t*t+.113*cos(a)*sin(pi*t)**.56
            z += .041*cos(3*a+.8)*g(t,.59)
            return s*x,y,-z
        belt.grid(12,8,loop,lambda u,t:rgb(plum).lerp(rgb(rose),.21+.58*sin(pi*t)),s<0)
        def tail(u,t,k):
            x = .075+.264*t+.043*sin(5*t)+(.153+.103*t)*(u-.5)
            y = .117-(1.06+s*.072)*t+.13*(u-.5)*t**4
            z = .509+.359*t+.036*sin(7*t)+.016*sin(6*u+3*t)+.053*g(t-.73,.34)
            return s*x,y,-z
        belt.grid(5,10,tail,lambda u,t:rgb(plum).lerp(rgb(rose),.37+.22*sin(6*u+3*t)),s<0)
        for u in (0,1):
            tube(belt,lambda t:tail(u,t,None),.006,gold,10,3)
        tube(belt,lambda u:tail(u,1,None),.007,gold,5,3)
        # 뒤 리본 끝의 매화 한 송이
        for j in range(5):
            def stitch(u,t,k):
                a = j*tau/5+u-.5
                r = t*(1-.31*(2*u-1)**2)
                x,y,z = tail(.5+.295*r*sin(a),.852+.061*r*cos(a),k)
                return x,y,z-.011
            belt.grid(3,2,stitch,lambda u,t:rgb(rose).lerp(rgb(0xffddd0),t))
        x,y,z = tail(.5,.852,None)
        oval(belt,(x,y,z-.018),(.015,.015,.009),gold,6,3)
    oval(belt,(0,.115,-.546),(.121,.129,.107),plum,12,6)
    for s in (-1,1):
        tube(belt,lambda t:(s*(.058+.047*sin(pi*t)),.12+.089*cos(pi*t),-.61-.027*sin(pi*t)),.007,gold,9,4)
    fit(belt)
    belt.finish(.51,.11)


def drape(a,t,pad=0):
    # 허리에서 잡은 주름의 골을 아래로 풀고, 긴 주름 사이에는 비스듬한 잔주름을 둔다.
    p = a+.038*sin(4*a+2*t)+.087*t*t+.027*cos(6*a-4*t)
    fold = (.025+.048*t)*cos(13*p)+.032*t*sin(8*a+2.3*t)+.014*sin(22*p-3*t)
    fold += .021*sin(6*a+7*t)*g(t-.38,.27)
    gather = smooth((t-.095)/.365)
    fold *= (.16+.84*gather)*(1-.74*smooth((t-.79)/.24))
    pad *= .27+.73*gather
    w = .481+.63*t+.072*sin(pi*t)-.107*g(t-.247,.159)+pad+fold
    d = .287+.512*t+.047*sin(pi*t)-.11*g(t-.247,.164)+pad+fold
    y = .097-1.646*t+t*t*(.024*sin(5*a+.72)+.009*sin(9*a))
    return .823*w*sin(a),y+.115,.91*(d*cos(a)-.045*t)


def skirt():
    silk, lining, lace = Part('Silk'),Part('Petticoat'),Part('Lace')
    # 꽃잎 가장자리는 감아 넣고 위아래로 포개지는 자락의 간격을 둔다.
    for j in range(8):
        def petal(u,t,k):
            v = sin((2*u-1)*1.265)/sin(1.265)
            a = tau*j/8+.493*v+.067*sin(pi*t+j*.8)+.167*t-.08*t**4
            length = .99-.324*abs(v)**2.25+.015*sin(3*j)-.038*v
            pad = .063-.045*v+.019*sin(pi*u)+.016*sin(pi*t*2+j)-.016*t**12
            return drape(a,t*length,pad*(1-.57*smooth((t-.72)/.28)))
        n,m = 20,13
        def satin(u,t):
            c = rgb(0x881733).lerp(rgb(0xb43652),smooth(t*1.9))
            return c*(.80+.19*sin(pi*u)+.047*cos(4*pi*u+2*t))
        silk.grid(n,m,petal,satin,True)
        for r in range(m+1):
            for i in range(n+1):
                v = sin((2*i/n-1)*1.265)/sin(1.265)
                silk.uv.append(((j%2+.5+.5*v)/2,1-r/m))
    silk.finish(.55,.08)
    lining.grid(96,6,lambda u,t,k:drape(u*tau,.05+.955*t,-.061+.028*t**4),
                lambda u,t:rgb(0x701731).lerp(rgb(0xbe415a),t*t),True)
    # 안쪽을 막은 속치마 끝에는 좁은 주름단이 있다.
    def inside(u,t,k):
        x,y,z = drape(tau*u,1.005,-.033)
        return x*(1-t),y*(1-t)-1.42*t,z*(1-t)
    lining.grid(96,1,inside,0x53162d,True)
    lining.finish(.67)

    # 레이스 한 칸의 양쪽 끝 높이를 맞춘다.
    def frill(u,t,k):
        a = tau*u
        wave = .5-.5*cos(32*a)
        x,y,z = drape(a,1.014,-.031+.045*t)
        return x,y+.026-t*(.115+.047*wave),z

    # 물결 가운데의 작은 타원 둘레에서 바깥까지 잇는다.
    rim = [(0,0),(.25,0),(.5,0),(.75,0),(1,0),(1,.5),(1,1),
           (.875,1),(.75,1),(.625,1),(.5,1),(.375,1),(.25,1),(.125,1),(0,1),(0,.5)]
    for j in range(32):
        def ring(u,t,k):
            i = round(u*len(rim))%len(rim)
            a = tau*(i-2)/len(rim)
            x = mix(rim[i][0],.5+.144*sin(a),t)
            h = mix(rim[i][1],.47-.18*cos(a),t)
            return frill((j+x)/32,h,k)
        lace.grid(len(rim),1,ring,ivory)
    def seam(u,t,k):
        x,y,z = frill(u,.18+.068*t,k)
        return 1.011*x,y,1.011*z
    lace.grid(160,1,seam,0xf8d4ab,True)
    lace.finish(.72)


def shoes(tube,oval):
    legs, shoes = Part('Stockings'), Part('Shoes')
    for s in [-1,1]:
        angle = s*(.135+.058*s)
        def foot(x,h,z,leg=False):
            # 발에서 복사뼈까지 구두와 같은 배율로 줄이고 정강이부터 길게 잇는다.
            w = x*cos(angle)+z*sin(angle)
            d = z*cos(angle)-x*sin(angle)+.057*s
            sx = .91
            if leg:
                sx -= .098*g(h-.56,.27)+.105*g(h-1.31,.19)+.04*g(h-1.05,.3)
                w += s*(.016*g(h-1.04,.25)-.006*g(h-1.47,.13))
                d += .033*g(h-1.46,.129)
            height = .91*h+.442*smooth((h-.38)/1.15)
            return s*.194+w*sx,floor+height,.91*d
        # 무릎 뒤의 오목한 곳과 종아리에서 복사뼈로 이어지는 타원 단면.
        rows = [
            (.095,.117,.139,.019),(.143,.147,.262,.098),(.193,.142,.251,.098),
            (.257,.138,.228,.078),(.292,.132,.194,.05),(.339,.121,.157,.026),(.39,.124,.133,0),
            (.467,.119,.125,-.006),(.558,.124,.135,-.014),(.721,.145,.154,-.031),
            (.876,.174,.179,-.044),(.962,.19,.198,-.049),(1.04,.197,.201,-.049),(1.126,.197,.202,-.043),
            (1.234,.188,.19,-.019),(1.307,.177,.18,.012),(1.341,.178,.18,.02),(1.394,.184,.185,.038),(1.43,.187,.19,.045),
            (1.53,.195,.201,.06),(1.607,.207,.208,.062),(1.698,.225,.228,.049),
            (1.855,.248,.259,.013),(2.12,.263,.275,0),(2.69,.25,.274,0)]
        def sock(u,t,k):
            h,w,d,z = rows[round(t*(len(rows)-1))]
            a = u*tau+pi
            x = w*sin(a)+s*(.031*g(h-.97,.38)-.025*g(h-1.5,.25))
            return foot(x,h,z+d*cos(a)-s*.032*h,True)
        def shade(u,t):
            h = rows[round(t*(len(rows)-1))][0]
            return rgb(ivory).lerp(rgb(0xb07874),.14*g(h-.325,.17)+.48*smooth((h-1.36)/.36)+.119*g(h-1.324,.093))
        # 첫 열과 마지막 열을 이어 정강이의 법선이 끊기지 않게 한다.
        start = len(legs.points)
        legs.grid(20,len(rows)-1,sock,shade)
        for f in legs.faces:
            for i,v in enumerate(f):
                if v>=start and (v-start)%21==20:
                    f[i] -= 20
        # 앞코를 둥글게 빼고 발등을 드러낸 끈 구두.
        def outline(a):
            c = cos(a)
            return (.178+.018*c+.018*sin(a)**2)*sin(a),.199+.419*c
        def vamp(u,t,k):
            a = tau*u+pi
            x,z = outline(a)
            c = cos(a)
            lip = smooth((t-.56)/.44)
            r = 1+.046*sin(pi*t)-.103*t*t
            h = .096+.184*t+.062*t*smooth(-c)+.054*sin(pi*t)*smooth(c)
            h -= .05*g(c-.026,.53)*t
            return foot(x*r,h,z*r-.207*lip*smooth((c+.26)/1.26))
        shoes.grid(28,7,vamp,lambda u,t:rgb(0x7c1630).lerp(rgb(0xc03953),sin(2.51*t)),True)
        def inset(u,t,k):
            x,y,z = vamp(u,1,k)
            a = tau*u+pi
            p = foot(.118*sin(a),.218,.078+.18*cos(a))
            return (mix(x,p[0],t),mix(y,p[1],t),mix(z,p[2],t))
        shoes.grid(28,1,inset,0x632139)
        tube(shoes,lambda t:vamp(t,1,None),.012,rose,28,4)
        def sole(u,t,k):
            a = tau*u+pi
            x,z = outline(a)
            h,r = [(.135,.969),(.112,1.017),(.092,1.024),(.044,1.022),(.034,.96),(.018,0)][round(t*5)]
            return foot(x*r,h-.034*smooth((z-.155)/.172) if r else h,.199+(z-.199)*r)
        shoes.grid(28,5,sole,lambda u,t:gold if t==.2 else 0x4c2630,True)
        def heel(u,t,k):
            a = tau*u
            r = [1,.91,0][round(t*2)]
            return foot(.135*sin(a)*r,.067 if t==0 else 0,-.068+.142*r*cos(a))
        shoes.grid(20,2,heel,0x522531,True)
        def strap(u,t,k):
            a = (u-.5)*pi
            h = .202+.166*cos(a)-.037*t
            return foot(.17*sin(a),h,.179+.087*t-.025*cos(a)-s*.032*h)
        shoes.grid(16,3,strap,plum)
        tube(shoes,lambda t:strap(t,0,None),.006,rose,16,4)
        oval(shoes,foot(s*.17,.254,.192),(.023,.045,.045),gold,8,5)
        for j in range(5):
            a = j*tau/5
            oval(shoes,foot(s*.042+.033*sin(a),.29,.475+.033*cos(a)),(.023,.009,.025),0xffc4a1,6,3)
        oval(shoes,foot(s*.042,.301,.475),(.017,.014,.017),gold,6,4)
    legs.finish(.75)
    shoes.finish(.39,.17)


def outfit(cloth,seam,tube,oval):
    peplum(cloth,seam,tube,oval)
    skirt()
    shoes(tube,oval)
