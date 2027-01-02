"""만화풍 인물 공용: GLB 읽기와 쓰기, 도형, 머리카락 가닥, 얼굴과 팔 내보내기. numpy 와 Pillow 만 쓴다."""
import io, json, struct, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image

K = 4.4                          # 모델 1 m 를 게임 단위로
PIV = np.array([0, 1.62, -.02])  # 고개를 돌리는 중심
SH = np.array([0, 1.43, 0])      # 몸의 기준 높이
UP, WR = 1.18, 2.40              # 어깨에서 팔꿈치, 손목까지 (게임 단위)
H = lambda P: (P-PIV)*K
B = lambda P: (P-SH)*K+[0, 1.25, 0]


def fit(here):
    """face.json 의 얼굴 설정에서 평소, 깜빡임, 기쁨, 시무룩 메시를 만든다. 점의 순서가 같아 그대로 이어진다"""
    lab = Path(sys.argv[1]).resolve()/'Face_Lab'
    work = Path(tempfile.mkdtemp(prefix='figure-'))
    faces = json.loads((here/'face.json').read_text())
    def one(mood):
        q = {**faces['fit'], 'parameters': {**faces['fit']['parameters'], **faces['moods'].get(mood, {})}}
        (work/f'{mood}.json').write_text(json.dumps(q))
        subprocess.run(['node', 'Wrap/fit.cjs', work/f'{mood}.json', work/mood, 'final'], cwd=lab, check=True, stdout=subprocess.DEVNULL)
        return mood, load(work/mood/'Body_Fitted.glb')
    with ThreadPoolExecutor(4) as pool:
        V = dict(pool.map(one, ('rest', 'blink', 'happy', 'sad')))
    rest=V.pop('rest');step=faces['moods']['blink']['blink']
    while len(V['blink'][0][1])!=len(rest[0][1]): # 눈을 많이 감으면 눈 둘레에 면이 늘어 이어지지 않는다. 덜 감은 얼굴에서 이어 계산한다
        step*=.7;part=f'blink_{step:.3f}';faces['moods'][part]=dict(faces['moods']['blink'],blink=step);V['blink']=one(part)[1]
    k=faces['moods']['blink']['blink']/step
    if k>1:V['blink']=[(n,Q[1]+(P[1]-Q[1])*k if len(P[1])==len(Q[1]) else P[1],*P[2:]) for (n,*_),P,Q in zip(rest,V['blink'],rest)]
    return rest,V


# ---------- GLB 읽기와 도형
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}
N={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def load(p):
    b=open(p,'rb').read();n=struct.unpack('<I',b[12:16])[0];j=json.loads(b[20:20+n]);bin=b[28+n:]
    def acc(i):
        a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];t=np.dtype(CT[a['componentType']]);c=N[a['type']]
        o=v.get('byteOffset',0)+a.get('byteOffset',0);s=v.get('byteStride') or t.itemsize*c
        r=np.ndarray((a['count'],c),t,bin,o,(s,t.itemsize)).astype(float)
        return r/np.iinfo(t).max if a.get('normalized') else r
    def img(i):
        v=j['bufferViews'][j['images'][i]['bufferView']];o=v.get('byteOffset',0)
        return np.asarray(Image.open(io.BytesIO(bin[o:o+v['byteLength']])).convert('RGBA'))/255.
    out=[]
    def walk(k,M):
        d=j['nodes'][k];L=np.eye(4)
        if 'matrix' in d:L=np.array(d['matrix']).reshape(4,4).T
        else:
            x,y,z,w=d.get('rotation',[0,0,0,1]);R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
            L[:3,:3]=R*np.array(d.get('scale',[1,1,1]));L[:3,3]=d.get('translation',[0,0,0])
        M=M@L
        if 'mesh' in d:
            for q in j['meshes'][d['mesh']]['primitives']:
                A=q['attributes'];P=acc(A['POSITION'])@M[:3,:3].T+M[:3,3];I=acc(q['indices']).astype(int).reshape(-1,3) if 'indices' in q else np.arange(len(P)).reshape(-1,3)
                C=np.ones((len(P),4));tex=None;uv=None
                if 'COLOR_0' in A:c=acc(A['COLOR_0']);C[:,:c.shape[1]]=c
                if 'material' in q:
                    pb=j['materials'][q['material']].get('pbrMetallicRoughness',{});C=C*np.array(pb.get('baseColorFactor',[1,1,1,1]))
                    if 'baseColorTexture' in pb and 'TEXCOORD_0' in A:tex=img(j['textures'][pb['baseColorTexture']['index']]['source']);uv=acc(A['TEXCOORD_0'])
                out.append((d.get('name') or j['meshes'][d['mesh']].get('name'),P,I,C,uv,tex))
        for c in d.get('children',[]):walk(c,M)
    for k in j['scenes'][j.get('scene',0)]['nodes']:walk(k,np.eye(4))
    return out
def lin(h):
    c=np.array([h>>16&255,h>>8&255,h&255])/255.; return c**2.2
def sm(t): t=np.clip(t,0,1); return t*t*(3-2*t)
def g(x,w): return np.exp(-(x/w)**2)
parts={}
LOD={}   # 메시 이름별 촘촘함 (1 이 기본)
def put(name,P,I,C,uv=None,tex=None,ink=1.):
    """ink: 윤곽선 굵기(0~1). 이름 앞에 ~ 를 붙이면 무늬처럼 윤곽선 없이 얹는다"""
    if name[0]=='~':name,ink=name[1:],0.
    P,C=np.asarray(P,float),np.asarray(C,float)[:,:3];parts.setdefault(name,[]).append((P,np.asarray(I,int),np.c_[C,np.broadcast_to(ink,len(P))],uv,tex))
def outward(P,I,ref):
    """대부분의 면이 ref 에서 바깥을 보게 뒤집는다. 방향이 어긋나면 윤곽선이 안쪽에 뭉친다"""
    c=P[I].mean(1);n=np.cross(P[I[:,1]]-P[I[:,0]],P[I[:,2]]-P[I[:,0]]);return I if (n*(c-ref)).sum()>=0 else I[:,::-1]
def gridI(n,m,o=0):
    i,j=np.meshgrid(np.arange(n),np.arange(m)); a=(j*(n+1)+i).ravel()+o
    return np.concatenate([np.stack([a,a+1,a+n+2],1),np.stack([a,a+n+2,a+n+1],1)])
def grid(name,n,m,fn,col,flip=False,ink=1.,crisp=False):
    """crisp: 색을 면마다 칠해 색 경계가 번지지 않게 한다"""
    k=LOD.get(name.strip('~'),1);n,m=(max(3,round(v*k)) if 3<v<90 else v for v in (n,m))
    u,t=np.meshgrid(np.linspace(0,1,n+1),np.linspace(0,1,m+1)); u=u.ravel();t=t.ravel()
    P=np.stack([np.broadcast_to(q,u.shape) for q in fn(u,t)],1).astype(float); I=outward(P,gridI(n,m),P.mean(0))
    if crisp:
        w=np.tile(ink(u,t) if callable(ink) else np.full(len(u),ink),1)[I].ravel();P=P[I].reshape(-1,3);C=np.repeat(col(u[I].mean(1),t[I].mean(1)),3,0);I=np.arange(len(P)).reshape(-1,3);return put(name,P,I,C,ink=w)
    C=col(u,t) if callable(col) else np.tile(lin(col),(len(u),1)); put(name,P,I,C,ink=ink(u,t) if callable(ink) else ink)
def loft(name,rows,col,n=40,wob=None,m=None,caps=False):
    """rows: y, half width, half depth, cx, cz"""
    R=np.array([list(r)+[0]*(5-len(r)) for r in rows],float); m=m or (len(R)-1)*4; k=np.linspace(0,1,len(R))
    def fn(u,t):
        q=[np.interp(t,k,R[:,i]) for i in range(5)]; a=u*2*np.pi; d=wob(a,t) if wob else 0
        return q[3]+(q[1]+d)*np.sin(a),q[0],q[4]+(q[2]+d)*np.cos(a)
    grid(name,n,m,fn,col,flip=R[0,0]<R[-1,0])
def tube(name,pts,r,col,k=6,closed=False):
    P=np.asarray(pts,float); T=np.gradient(P,axis=0); T/=np.linalg.norm(T,axis=1,keepdims=True)+1e-9
    ref=np.array([.13,.2,.97]); A=np.cross(T,ref);A/=np.linalg.norm(A,axis=1,keepdims=True)+1e-9;B=np.cross(T,A)
    r=np.broadcast_to(r,len(P)); a=np.linspace(0,2*np.pi,k+1)
    Q=(P[:,None]+r[:,None,None]*(np.cos(a)[None,:,None]*A[:,None]+np.sin(a)[None,:,None]*B[:,None])).reshape(-1,3)
    I=gridI(k,len(P)-1);mid=P[I.min(1)//(k+1)];f=np.cross(Q[I[:,1]]-Q[I[:,0]],Q[I[:,2]]-Q[I[:,0]]);I=I if (f*(Q[I].mean(1)-mid)).sum()>=0 else I[:,::-1]
    put(name,Q,I,np.tile(lin(col),(len(Q),1)),ink=np.clip(np.repeat(r,k+1)/.007,.12,1))
def ball(name,c,r,col,n=16,m=10):
    r=np.broadcast_to(r,3)
    grid(name,n,m,lambda u,t:(c[0]+r[0]*np.sin(np.pi*t)*np.sin(2*np.pi*u),c[1]+r[1]*np.cos(np.pi*t),c[2]+r[2]*np.sin(np.pi*t)*np.cos(2*np.pi*u)),col)
def normals(P,I):
    key=np.round(P,6); _,inv=np.unique(key,axis=0,return_inverse=True); inv=inv.ravel()
    f=np.cross(P[I[:,1]]-P[I[:,0]],P[I[:,2]]-P[I[:,0]]); N=np.zeros((inv.max()+1,3))
    for k in range(3):np.add.at(N,inv[I[:,k]],f)
    N=N[inv];return N/(np.linalg.norm(N,axis=1,keepdims=True)+1e-12)

def leaf(name,tone,path,a0,a1,end,n,m,thick,taper,pt=.5,t0=0,inner=True,ts=.55,tip=1.35):
    """한 가닥. 끝으로 갈수록 좁아지고 pt 쪽으로 모인다. tip 이 클수록 끝이 둥글다. path(a,t,o,end)"""
    mid=a0+(a1-a0)*pt
    def at_(u,t,top):
        q=t0+(1-t0)*t; w=1-taper*np.clip((q-ts)/(1-ts),0,1)**tip; a=mid+(a0+(a1-a0)*u-mid)*w
        o=(thick*np.sin(np.pi*u)**.7 if top else -.0015)*np.minimum(1,.35+2*q)*(1-.75*np.clip((q-.8)/.2,0,1)**2)
        return a,path(a,q,o,end)
    for top in ((True,False) if inner else (True,)):
        def col(u,t):
            a,p=at_(u,t,top); return tone(a,p[1],(.45+.55*np.sin(np.pi*np.clip(u,.03,.97))**.45) if top else .5*np.ones_like(u))
        grid(name,n,m,lambda u,t:at_(u,t,top)[1],col,ink=(lambda u,t:1-.9*np.clip((t-.55)/.45,0,1)) if top else 0)

def settle(names,side=.90,front=.92,back=.84,top=.85,c=(1.69,-.03),low=1.54):
    """부푼 머리카락을 두피 쪽으로 가라앉힌다. 귀와 장식도 names 에 넣으면 크기는 그대로 두고 붙은 자리만 같이 옮긴다. low 아래로 늘어진 머리는 움직이지 않는다"""
    for nm in names:
        for i,(P,*rest) in enumerate(parts[nm]):
            x,y,z=P.T;f=sm((y-low)/.10);d=z-c[1];k=back+(front-back)*sm((d+.06)/.12)
            Q=np.stack([x+(side-1)*f*np.clip(x,-.13,.13),y+(top-1)*np.clip(y-c[0],0,.14),z+(k-1)*f*np.clip(d,-.16,.16)],1);parts[nm][i]=(Q,*rest)

# ---------- 전신: 다리, 신발, 천
def smooth_rows(R,t,soft=5):
    """단면 표(첫 칸이 진행 값)를 모서리 없이 잇는다"""
    R=np.array(R,float);k=np.linspace(0,1,160);q=np.stack([np.interp(k,np.linspace(0,1,len(R)),R[:,i]) for i in range(R.shape[1])],1)
    for _ in range(soft*6):q[1:-1]=.25*q[:-2]+.5*q[1:-1]+.25*q[2:]
    return [np.interp(t,k,q[:,i]) for i in range(R.shape[1])]
def leg(name,X,Y,rows,col,n=22,m=None,sides=(-1,1),soft=3,cz0=0):
    """rows: 높이, 가운데에서 떨어진 거리, 반폭, 반깊이, 앞뒤 위치 (모두 도안 픽셀)"""
    for q in sides:
        def f(u,t,q=q):
            y,cx,w,d,cz=smooth_rows(rows,t,soft);a=u*2*np.pi;return X(q*cx+w*np.sin(a)),Y(y),X(cz+cz0+d*np.cos(a))
        grid(name,n,m or len(rows)*4,f,(lambda u,t:col(u,t)) if callable(col) else col)
def shoe(name,X,Y,rows,col,sole,n=22,m=30,thick=7,sides=(-1,1),grow=1.5):
    """rows: 앞뒤 위치, 가운데에서 떨어진 거리, 반폭, 윗면 높이, 바닥 높이. 뒤꿈치에서 앞코 순서"""
    def body_(q,part):
        def f(u,t):
            z,cx,w,top,bot=smooth_rows(rows,t,2);e=np.clip(1-np.abs(2*t-1)**9,0,1)**.5;a=u*2*np.pi;s,c=np.sin(a),np.cos(a);sx=np.sign(s)*np.abs(s)**.75
            if part=='sole':
                return X(q*cx+(w+grow)*e*sx),Y(bot-np.where(c>0,thick,0)),X(z*(1+.02*e)+0*a)
            hi=bot-thick+1;return X(q*cx+w*e*sx),Y(np.where(c>0,hi-(hi-top)*np.abs(c)**.55*np.minimum(1,e*1.1),hi)),X(z)
        return f
    for q in sides:
        grid(name,n,m,body_(q,'top'),col);grid(name,n,m,body_(q,'sole'),sole)
def strap(name,X,Y,rows,z0,z1,col,lift=2.,drop=.55,n=22,sides=(-1,1),ink=.5):
    """신발 등에 딱 붙는 끈. rows 는 shoe 와 같은 표"""
    R=np.array(rows,float)
    for q in sides:
        def f(u,t,q=q):
            a=(u-.5)*np.pi*.98;z=z0+(z1-z0)*t;cx,w,top,bot=(np.interp(z,R[:,0],R[:,i]) for i in (1,2,3,4));e=lift*np.minimum(1,7*np.minimum(t,1-t));s,c=np.sin(a),np.cos(a);hi=bot-7
            return X(q*cx+(w+e)*np.sign(s)*np.abs(s)**.75),Y(hi-(hi-top+e)*np.clip(c,0,1)**drop),X(z)
        grid(name,n,6,f,col,ink=ink)
def cloth(name,fn,n,m,col,inside=None,gap=.0025,ink=1.,crisp=False):
    """얇은 천. 안감을 조금 안쪽에 한 장 더 댄다. fn(u,t,o) 의 o 는 바깥으로 띄우는 거리"""
    grid(name,n,m,lambda u,t:fn(u,t,0),col,ink=ink,crisp=crisp)
    if inside is not None:grid(name,max(8,n//2),max(4,m//2),lambda u,t:fn(u,t,-gap),inside,ink=0)

out={}
def add(name,P,I,C,uv=None,T=None,skin=None):
    out.setdefault(name,[]).append((P,I,C,uv,T or {},skin))
def flat_ears(src,V,x=.080,high=1.70):
    """동물 귀가 있는 인물은 사람 귀를 머리에 붙여 머리카락 밖으로 나오지 않게 한다. high 는 누르는 높이의 위쪽 끝"""
    P=src[0][1];k=(np.abs(P[:,0])>x)&(P[:,1]>1.545)&(P[:,1]<high)&(P[:,2]<.02)
    for Q in (P,*(v[0][1] for v in V.values())):Q[k,0]=np.sign(Q[k,0])*(x+.04*(np.abs(Q[k,0])-x))
def widen_eyes(src,V,iris,k,pivot):
    """눈 둘레만 가로로 k 만큼 늘린다. pivot 은 눈동자에서 바깥쪽으로 떨어진 기준점이라, 클수록 앞머리 쪽으로 더 길어진다. 늘린 뒤의 눈동자 자리를 돌려준다.
    콧등과 귀는 움직이지 않는다"""
    c=iris[0]+pivot
    for S_ in (src,*V.values()):
        for i,part in enumerate(S_):
            P=part[1].copy();x=np.abs(P[:,0]);f=sm((.066-np.hypot(x-iris[0],(P[:,1]-iris[1])*1.1))/.040)*sm((x-.003)/.021)*sm((P[:,2]-.005)/.025);P[:,0]+=np.sign(P[:,0])*(x-c)*k*f;S_[i]=(part[0],P,*part[2:])
    return iris[0]-pivot*k,iris[1]
def widen(src,V,k):
    """얼굴을 가로로 k 배 넓힌다. 목으로 내려가며 원래 너비로 돌아온다"""
    for parts_ in (src,*V.values()):
        for p in parts_:
            P=p[1];f=(P[:,1]>1.48)&(np.abs(P[:,0])<.14);P[:,0]*=1+(k-1)*f*sm((P[:,1]-1.515)/.035)
def nose(P,C,depth=.56):
    """기본 피부색에 이미 있는 코끝의 발그레한 색만, 가장 진한 곳이 depth 가 되게 진하게 한다. 음영이나 그림자는 더하지 않는다"""
    f=(np.abs(P[:,0])<.006)&(P[:,2]>0)&(P[:,1]>1.565)&(P[:,1]<1.625);tip=P[f][np.argmax(P[f][:,2])]
    d=np.hypot(P[:,0],P[:,1]-tip[1]);front=P[:,2]>0;base=np.median(C[front&(d>.018)&(d<.030)&(P[:,1]>tip[1]-.004)&(P[:,1]<tip[1]+.012)],0)
    w=(front*sm((.017-d)/.008))[:,None];ratio=np.clip(C/base,.05,1);power=np.log(depth)/np.log(ratio[front&(d<.005)].min())
    C[:]=C*(1-w)+C*ratio**((power-1)*np.array([.10,1.,.86]))*w
def moods(src,V,iris,smile=1.,frown=1.):
    """표정의 움직임을 다듬는다. 눈 감기는 눈 둘레만 움직이고, 입은 부드러운 힘으로 입꼬리를 올리고 내린다.
    입 모양을 표정마다 새로 맞추면 입꼬리의 촘촘한 면이 접혀 주름이 생긴다. 여기서는 이웃한 점의 이동량이 늘 비슷해 접히지 않는다"""
    P,C=src[0][1],src[0][3][:,:3];ax,y=np.abs(P[:,0]),P[:,1];near=(ax<.030)&(P[:,2]>.03)&(y>1.555)&(y<1.600);lum=C.sum(1);mid=near&(ax<.005)
    dark=near&(lum<np.median(lum[near])*.72);ym=np.median(y[dark&(ax<.008)]) if (dark&(ax<.008)).any() else y[mid][np.argmin(lum[mid])];xc=np.percentile(ax[dark&(np.abs(y-ym)<.006)],97)
    I=src[0][2];_,weld=np.unique(np.round(P,6),axis=0,return_inverse=True);weld=weld.ravel();E=np.unique(np.sort(weld[np.concatenate([I[:,[0,1]],I[:,[1,2]],I[:,[2,0]]])],1),axis=0);E=E[E[:,0]!=E[:,1]]
    G=np.zeros((weld.max()+1,6));G[weld]=np.c_[P,C];deg=np.bincount(E.ravel(),minlength=len(G))[:,None].clip(1);w=(G[:,2]>.02)*sm((.0062-np.hypot(np.abs(G[:,0])-xc*.97,(G[:,1]-ym)*1.1))/.0035)
    move={m:V[m][0][1]-P for m in V}
    for _ in range(40):
        A=np.zeros_like(G);np.add.at(A,E[:,0],G[E[:,1]]);np.add.at(A,E[:,1],G[E[:,0]]);G+=.6*w[:,None]*(A/deg-G)
    P[:]=G[weld,:3];C[:]=G[weld,3:];ax,y=np.abs(P[:,0]),P[:,1]
    for m in V:v=list(V[m][0]);v[1]=P+move[m];V[m][0]=tuple(v)
    eye=sm((.052-np.hypot((ax-iris[0])*.9,y-iris[1]))/.014);keep=sm((y-1.592)/.016);k=ax/xc
    side=np.where(k<1,sm(k/1.05),1-sm((k-1)/1.9));tall=np.exp(-((y-ym)/.0165)**2)*(P[:,2]>0);center=np.exp(-(k/.75)**2)
    for m,a,wide in (('blink',0,0),('happy',.0052*smile,.0016),('sad',-.0058*frown,-.0004)):
        v=list(V[m][0]);d=v[1]-P
        if m=='blink':d=d*eye[:,None]
        else:
            soft=np.zeros_like(P);soft[:,1]=tall*(a*side-.28*a*center);soft[:,0]=np.sign(P[:,0])*tall*wide*side;soft[:,2]=-tall*side*wide*.6;d=d*keep[:,None]+soft
        v[1]=P+d;V[m][0]=tuple(v)
    print('입: 높이 %.4f 반폭 %.4f'%(ym,xc))
def eye_hole(P,I,q,cx,cy,res=.0003):
    """정면에서 본 눈의 구멍: 세로줄마다 위아래 끝. q 는 좌우(-1, 1)"""
    nx,ny=270,330;x0,y0=cx-nx*res/2,cy-ny*res/2;S_=P[:,:2]*[q,1];f=I[((np.abs(S_[I]-[cx,cy])<.06).all(2)).any(1)&(P[I][:,:,2].min(1)>0)];cov=np.zeros((ny,nx),bool)
    for a,b,c in S_[f]:
        lo=np.floor((np.minimum(np.minimum(a,b),c)-[x0,y0])/res).astype(int).clip(0);hi=np.ceil((np.maximum(np.maximum(a,b),c)-[x0,y0])/res).astype(int)+1;hi=np.minimum(hi,[nx,ny])
        if (hi<=lo).any():continue
        X_,Y_=np.meshgrid(x0+(np.arange(lo[0],hi[0])+.5)*res,y0+(np.arange(lo[1],hi[1])+.5)*res);d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
        if abs(d)<1e-14:continue
        u=((b[1]-c[1])*(X_-c[0])+(c[0]-b[0])*(Y_-c[1]))/d;v=((c[1]-a[1])*(X_-c[0])+(a[0]-c[0])*(Y_-c[1]))/d;cov[lo[1]:hi[1],lo[0]:hi[0]]|=(u>=-.01)&(v>=-.01)&(u+v<=1.01)
    out={}
    for step in (1,-1):
        i,lo,hi=nx//2,ny//2,ny//2
        while 0<=i<nx:
            free=np.where(~cov[max(lo,0):hi+1,i])[0]
            if not len(free):break
            k=max(lo,0)+free[len(free)//2];lo=k
            while lo>0 and not cov[lo-1,i]:lo-=1
            hi=k
            while hi<ny-1 and not cov[hi+1,i]:hi+=1
            out[i]=(x0+(i+.5)*res,y0+hi*res,y0+lo*res);i+=step
    return np.array([out[i] for i in sorted(out)])
def arc(u): # 타원에 가까운 매끈한 눈꺼풀 선
    w=np.sqrt((4*u*(1-u)).clip(0));return np.stack([1+0*u,u,w,w*u],1)
def smooth_lids(src,V,iris,rounds=3):
    """눈꺼풀 가장자리를 매끈한 곡선에 맞춰 편다. 아이라인으로 가리기만 하면 선 밖으로 눈동자와 흰자가 샌다"""
    sets={'rest':src,**V};worst=[]
    for q in (-1,1):
        for it in range(rounds):
            P,I=src[0][1],src[0][2];O=eye_hole(P,I,q,iris[0],iris[1])[1:-1];xi,xo=O[0,0],O[-1,0];k=np.linspace(0,len(O)-1,44).round().astype(int);u=(O[k,0]-xi)/(xo-xi)
            F=np.where((np.abs(P[:,0]*q-iris[0])<.07)&(np.abs(P[:,1]-iris[1])<.06)&(P[:,2]>0))[0];XY=P[F][:,:2]*[q,1]
            plan={}
            for side,col in (('up',1),('lo',2)):
                pts=np.c_[O[k,0],O[k,col]];d=((XY[None]-pts[:,None])**2).sum(2);n=np.argsort(d,1)[:,:4];w=1/(np.take_along_axis(d,n,1)+1e-8);w/=w.sum(1,keepdims=True)
                for m,S_ in sets.items():
                    mv=((S_[0][1][F][n]-P[F][n])*w[...,None]).sum(1);X_,Y_=pts[:,0]+mv[:,0]*q,pts[:,1]+mv[:,1];wt=np.where((u<.04)|(u>.96),.4,1.)[:,None];c=np.linalg.lstsq(arc(u)*wt,Y_*wt[:,0],rcond=None)[0];plan[m,side]=(X_,Y_,arc(u)@c)
            if it==rounds-1:worst.append(max(np.abs(plan['rest',h][2]-plan['rest',h][1])[3:-3].max() for h in ('up','lo')))
            for m,S_ in sets.items():
                (xu,yu,fu),(xl,yl,fl)=plan[m,'up'],plan[m,'lo']
                if m=='blink':fu=fl=(fu+fl)/2 # 감은 눈은 위아래가 한 줄에서 만난다
                for part in S_:
                    if part[0]!='Connected_skin' and not part[0].startswith('Sclera'):continue
                    Q=part[1];a=np.where((Q[:,0]*q>xu.min()-.006)&(Q[:,0]*q<xu.max()+.006)&(np.abs(Q[:,1]-iris[1])<.05)&(Q[:,2]>0))[0];x,y=Q[a,0]*q,Q[a,1]
                    ru,rl,gu,gl=(np.interp(x,X__,v) for X__,v in ((xu,yu),(xl,yl),(xu,fu-yu),(xl,fl-yl)));e=sm((x-xu.min()+.006)/.006)*sm((xu.max()+.006-x)/.006);h=np.maximum(ru-rl,1e-5);t=((y-rl)/h)
                    # 눈 안쪽은 위아래를 이어서, 바깥 피부는 멀어질수록 덜 움직인다
                    dy=np.where(t>=1,gu*np.exp(-((y-ru)/.0085)**2),np.where(t<=0,gl*np.exp(-((y-rl)/.0085)**2),gl+(gu-gl)*t.clip(0,1)));Q[a,1]+=dy*e
    print('눈꺼풀 남은 흔들림 %.2f mm'%(1000*max(worst)))
def eyeliner(src,V,iris,weight=1.,wing=.27,inner=0.,lift=.050,ink=0x0b0812,tufts=()):
    """눈 모양에 맞춘 매끈한 아이라인. 눈꺼풀 선을 낮은 차수의 곡선으로 맞춰 도안에서 딴 점의 흔들림을 없앤다.
    inner: 눈 앞꼬리의 윗선을 살갗 위로 띄워 또렷하게 하는 정도.
    tufts: 속눈썹 갈래 (위 'up' 아래 'lo', 눈머리에서 눈꼬리까지의 자리 0~1, 눈 길이에 대한 길이, 바깥으로 기운 각도, 뿌리 반폭)"""
    P,I=src[0][1],src[0][2];M={'rest':P,**{m:V[m][0][1] for m in V}};remap={}
    for q in (-1,1):
        O=eye_hole(P,I,q,iris[0],iris[1]);O=O[2:-2];xs=O[:,0];xi,xo=xs[0],xs[-1];u=(xs-xi)/(xo-xi);pick=np.linspace(0,len(xs)-1,30).round().astype(int);u=u[pick]
        front=np.where((np.abs(P[:,0]*q-iris[0])<.07)&(np.abs(P[:,1]-iris[1])<.06)&(P[:,2]>.0))[0]
        def follow(pts): # 눈꺼풀 선의 점을 표정마다 옮긴다
            d=((P[front][:,:2]*[q,1])[None]-pts[:,None])**2;k=np.argsort(d.sum(2),1)[:,:4];w=1/(np.take_along_axis(d.sum(2),k,1)+1e-8);w/=w.sum(1,keepdims=True)
            return {m:np.c_[pts,np.zeros(len(pts))]*0+np.stack([((M[m][front][k]*[q,1,1])*w[...,None]).sum(1)[:,0]-((P[front][k]*[q,1,1])*w[...,None]).sum(1)[:,0]+pts[:,0],((M[m][front][k]-P[front][k])*w[...,None]).sum(1)[:,1]+pts[:,1],M[m][front][k][...,2].max(1)],1) for m in M}
        up,lo=follow(np.c_[O[pick,0],O[pick,1]]),follow(np.c_[O[pick,0],O[pick,2]])
        base=arc;cub=lambda u:np.stack([1+0*u,u,u*u,u**3],1)
        shape={}
        for m in M:
            f={}
            for name,C in (('up',up[m]),('lo',lo[m])):
                cy_=np.linalg.lstsq(base(u),C[:,1],rcond=None)[0];err=base(u)@cy_-C[:,1];cy_[0]-=.0+(np.percentile(err,85) if name=='up' else np.percentile(err,15)) # 살이 비치지 않게 눈 쪽으로 조금 덮는다
                f[name]=(np.linalg.lstsq(cub(u)[:,:2],C[:,0],rcond=None)[0],cy_,np.linalg.lstsq(cub(u),C[:,2],rcond=None)[0])
            shape[m]=f
        mid=(up['blink'][:,1]+lo['blink'][:,1])/2;inner_=(u>.06)&(u<.94);bow=np.linalg.lstsq(np.stack([1+0*u,u,u*u],1)[inner_],mid[inner_],rcond=None)[0]
        depth_=np.linalg.lstsq(np.stack([1+0*u,u,u*u],1)[inner_],np.maximum(up['blink'],lo['blink'])[inner_,2],rcond=None)[0];xb=shape['blink']['up'][0]
        def move(m,x,y,z,back,u=u,up=up,lo=lo,xi=xi,xo=xo,dep=depth_): # 뜬 눈의 한 점이 표정 m 에서 가는 곳. 위아래 눈꺼풀 사이의 비율을 지킨다
            k=((x-xi)/(xo-xi)).clip(0,1);a0,b0=np.interp(k,u,up['rest'][:,1]),np.interp(k,u,lo['rest'][:,1]);a1,b1=np.interp(k,u,up[m][:,1]),np.interp(k,u,lo[m][:,1]);f=((y-b0)/np.maximum(a0-b0,.005)).clip(-.25,1.25)
            zz=np.stack([1+0*k,k,k*k],1)@dep-back if m=='blink' else z-.0004;return np.c_[x,b1+f*(a1-b1),zz]
        remap[q]=move
        def ribbon(m,v,t,which):
            cx,cy_,cz=shape[m][which];w=v.clip(0,1);ext=(v-1).clip(0);L=xo-xi
            x=cub(w)[:,:2]@cx;y=base(w)@cy_;z=cub(w)@cz
            if m=='blink':
                x=cub(w)[:,:2]@xb;q_=np.stack([1+0*w,w,w*w],1);y=q_@bow;z=q_@depth_+.0016
                if which=='lo':th=weight*.0012*np.sin(np.pi*w);return np.c_[q*x,y-t*th,z-.0006]
            if which=='up':
                th=weight*np.interp(w,[0,.12,.35,.65,.9,1],[.0010,.0028,.0046,.0055,.0054,.0048])*(1-ext/wing).clip(0,1)**1.15+.00008;k=np.where(ext>0,ext/wing,0)
                x=x+ext*L*1.0;y=y+lift*L*k**1.15*1.9+(t*1.0-.16)*th;z=z-ext*L*.62-.0006+.0022*np.sin(np.pi*t.clip(0,1))**.5-.12*t*th
                x=x-np.where(w<.06,(.06-w)*L*.35,0) # 눈머리를 살짝 늘인다
            else:
                th=weight*np.interp(w,[0,.25,.5,.75,.92,1],[.0,.0007,.0011,.0016,.0026,.0032])*(sm((w-.15)/.16) if inner else 1);top=base(w)@shape[m]['up'][1]
                y=np.where(w>.90,y+(top-y)*sm((w-.90)/.10)*.85,y)+(.25-t)*th;z=z+.0004+.0012*np.sin(np.pi*t)**.5
            if inner: # 앞꼬리는 닫지 않고 열어 둔다. 윗선만 살갗에 묻히지 않게 띄우고 끝으로 갈수록 가늘어지고, 아랫선은 조금 떨어진 곳에서 시작한다
                if which=='up':e=sm(1-w/.16);z=z+.0022*e;x=x-e*inner*.0011*t*sm(w/.05)
            return np.c_[q*x,y,z]
        for which,n,mm,end in (('up',46,5,1+wing),('lo',34,3,1.)):
            skip=.15 if inner else 0.
            g_u,g_t=np.meshgrid(skip+(1-skip)*np.linspace(0,1,n+1)**(1.35 if inner else .9)*end if which=='lo' else np.linspace(0,1,n+1)**(1.35 if inner else .9)*end,np.linspace(0,1,mm+1));g_u=g_u.ravel();g_t=g_t.ravel();R=ribbon('rest',g_u,g_t,which);J=gridI(n,mm);nz=np.cross(R[J[:,1]]-R[J[:,0]],R[J[:,2]]-R[J[:,0]])[:,2].sum();J=J if nz>0 else J[:,::-1]
            add('Lids',(H(R),normals(R,J)),J,np.tile(lin(ink),(len(R),1)),None,{m:H(ribbon(m,g_u,g_t,which))-H(R) for m in V})
        for which,v,size,turn,half in tufts: # 아이라인에서 자라는 속눈썹 갈래
            J=gridI(2,7);g_u,g_t=(k.ravel() for k in np.meshgrid(np.linspace(-1,1,3),np.linspace(0,1,8)));L=xo-xi;up_=which=='up';a_=np.radians(turn)
            def tuft(m):
                E=ribbon(m,v+half*g_u,np.full(len(g_u),.62 if up_ else .5),which)*[q,1,1];mid=ribbon(m,np.full(len(g_u),float(v)),np.full(len(g_u),.62 if up_ else .5),which)*[q,1,1]
                y_=np.cos(a_)*(1 if up_ and m!='blink' else -1);d=size*L*np.array([np.sin(a_),y_*(.75 if m=='blink' else 1),.30]);c=mid+d*[.62,.34,.75]+(E-mid)*.50;s=g_t[:,None] # 눈을 감으면 윗속눈썹이 아래를 본다
                R=(1-s)**2*E+2*s*(1-s)*c+s*s*(mid+d);R[:,2]+=.0006+.0007*(1-g_u**2)*(1-g_t);return R*[q,1,1]
            R=tuft('rest');J=J if np.cross(R[J[:,1]]-R[J[:,0]],R[J[:,2]]-R[J[:,0]])[:,2].sum()>0 else J[:,::-1]
            add('Lids',(H(R),normals(R,J)),J,np.tile(lin(ink),(len(R),1)),None,{m:H(tuft(m))-H(R) for m in V})
    return remap
def face_parts(src,V,tint,iris,iris_size,keep,lash=.55,flat=True,liner=1.3,wing=.27,brow=None,inner=0.,tufts=()):
    """얼굴, 눈꺼풀, 눈. 눈동자는 게임에서 그리므로 흰자에 그 자리(uv)만 적는다"""
    P,I,C=src[0][1],src[0][2],src[0][3][:,:3]*tint; N=normals(P,I); hf=keep(P)[I].all(1)
    nose(P,C)
    moods(src,V,iris);smooth_lids(src,V,iris);lf=hf&(np.linalg.norm(V['blink'][0][1]-P,axis=1)>1e-7)[I].any(1)&(P[I][:,:,2].min(1)>0)
    def sub(f,ms,name):
        u,inv=np.unique(I[f],return_inverse=True);Q=H(P[u]);lip=(P[u][:,2]>.03)*sm((.040-np.abs(P[u][:,0]))/.012)*sm((.0165-np.abs(P[u][:,1]-1.5745))/.006);add(name,(Q,N[u]),inv.reshape(-1,3),np.c_[C[u],1-lip],None,{m:H(V[m][0][1][u])-Q for m in ms})
    sub(hf&~lf,('happy','sad'),'Face');sub(lf,('blink','happy','sad'),'Lids')
    O=eye_hole(P,I,1,iris[0],iris[1]);o=O[np.abs(O[:,0]-iris[0])<iris_size[0]*.25];top_,low_=o[:,1].mean()-.0009,o[:,2].mean();remap=eyeliner(src,V,iris,liner,wing,inner,tufts=tufts)
    iris=(iris[0],(top_+low_)/2+.015*(top_-low_));iris_size=(iris_size[0],max(1.05*(top_-low_),1.12*iris_size[0])) # 눈을 낮추면 동공도 따라 내려와야 졸려 보이지 않는다
    print('눈 길이 %.4f 높이 %.4f 눈동자 %.4f x %.4f, 가운데 %.4f'%(np.ptp(O[:,0]),top_-low_,*iris_size,iris[1]))
    for k,(n,Q,J,D,_,tex) in enumerate(src[1:],1):
        T={m:H(V[m][k][1])-H(Q) for m in V}
        if n.startswith('Brows'):add('Lids',(H(Q),normals(Q,J)),J,D[:,:3]*.8 if brow is None else np.tile(lin(brow),(len(D),1)),None,T)
        if n.startswith('Sclera'):
            q=-1 if n.endswith('R') else 1;uv=np.stack([.5+(Q[:,0]-q*iris[0])/iris_size[0],.5+(Q[:,1]-iris[1])/iris_size[1]],1);top=sm((Q[:,1]-iris[1]-.004)/.009)
            # 눈동자 자리를 원래 눈동자 판이 있던 깊이까지 내밀어, 비스듬히 봐도 눈동자가 보이게 한다. flat 이면 눈동자가 놓이는 곳을 평평하게 펴 옆에서 휘어 보이지 않게 한다
            d=next(p[1] for p in src if p[0]=='Iris'+n[6:]);f_=np.linalg.lstsq(np.c_[d[:,:2],np.ones(len(d))],d[:,2],rcond=None)[0];e=np.hypot(uv[:,0]-.5,uv[:,1]-.5)*2
            gap=np.c_[Q[:,:2],np.ones(len(Q))]@f_-Q[:,2];Q0=Q;white=np.ones((len(Q),3))*(1-.34*top)[:,None]*np.array([1,.985,.99])
            out_=(.40 if flat else .85)*np.maximum(0,gap)*(sm((1.25-e)/.45) if flat else sm((1.25-e)/.4));Q=Q.copy();Q[:,2]+=out_
            to=lambda X_,back:{m:(H(remap[q](m,q*X_[:,0],X_[:,1],X_[:,2],back)*[q,1,1])-H(X_)) for m in V}
            if flat:T=to(Q,.0062)
            add('Eyes',(H(Q),normals(Q,J)),J,white,np.full((len(Q),2),.02) if flat else uv,T)
            if flat:iris_disc(Q0,J,lambda X_:to(X_,.0050),f_,(q*iris[0],iris[1]),iris_size)
def iris_disc(Q,J,to,plane,c,size):
    """눈동자를 반듯한 원판으로 따로 놓고 눈이 뜬 모양대로 자른다. 휘어진 흰자에 그리면 옆에서 눈동자가 휘어 보인다"""
    n,m,R=32,9,1.05;u,t=np.meshgrid(np.linspace(0,1,n+1),np.linspace(0,1,m+1));a=u.ravel()*2*np.pi;r=t.ravel()*R
    D=np.stack([c[0]+size[0]/2*r*np.cos(a),c[1]+size[1]/2*r*np.sin(a)],1);I=gridI(n,m)
    A,B_,C_=(Q[J[:,v],:2] for v in (0,1,2));den=(B_[:,1]-C_[:,1])*(A[:,0]-C_[:,0])+(C_[:,0]-B_[:,0])*(A[:,1]-C_[:,1]);ok=np.abs(den)>1e-12;A,B_,C_,den=A[ok],B_[ok],C_[ok],den[ok]
    d=D[:,None]-C_[None];w0=((B_[:,1]-C_[:,1])*d[...,0]+(C_[:,0]-B_[:,0])*d[...,1])/den;w1=((C_[:,1]-A[:,1])*d[...,0]+(A[:,0]-C_[:,0])*d[...,1])/den
    inside=((w0>-.02)&(w1>-.02)&(w0+w1<1.02)).any(1);I=I[inside[I].any(1)]
    P=np.c_[D,np.c_[D,np.ones(len(D))]@plane+.0006];T=to(P)
    shade=(1-.34*sm((D[:,1]-c[1]-.004)/.009))[:,None]*np.array([1,.985,.99]);uv=np.c_[.5+r*np.cos(a)/2,.5+r*np.sin(a)/2];N=np.tile([0,0,1.],(len(P),1))
    used,inv=np.unique(I,return_inverse=True);add('Eyes',(H(P[used]),N[used]),inv.reshape(-1,3),np.ones((len(used),3))*shade[used],uv[used],{h:v[used] for h,v in T.items()})
def arm_out(Q,I): # 팔의 축에서 바깥으로
    c=Q[I].mean(1);f=np.cross(Q[I[:,1]]-Q[I[:,0]],Q[I[:,2]]-Q[I[:,0]]);return I if (f*(c*[1,0,1])).sum()>=0 else I[:,::-1]
def weights(y):
    h=-y;e=.26;a=sm((h+.24)/.5);b=sm((h-UP+e)/e);c=sm((h-UP)/e);d=sm((h-WR+.115)/.21);return np.stack([1-a,a-b,b-c,c-d,d],1)
def sleeve(rows,col,n=24):
    R=np.array(rows,float);k=np.linspace(0,1,len(R));m=(len(R)-1)*3
    u,t=np.meshgrid(np.linspace(0,1,n+1),np.linspace(0,1,m+1));u=u.ravel();t=t.ravel();l=np.interp(t,k,R[:,0]);r=np.interp(t,k,R[:,1]);b=u*2*np.pi
    r=r+.010*(np.sin(l*19+2*np.sin(b))*g(l-UP,.24)+.5*np.sin(l*27+b)*g(l-WR+.25,.2))*(r>.14)
    Q=np.stack([r*np.sin(b),-l,r*np.cos(b)*1.05],1);add('Sleeve',(Q,None),arm_out(Q,gridI(n,m)),np.tile(lin(col),(len(Q),1)),None,None,weights(Q[:,1]))
def arm_skin(src,C,bare=False,hand=.74,thick=.92,start=None):
    """기본 몸의 왼손(bare 면 팔 전체)을 아래로 곧게 편다. 엄지는 -X, 손바닥은 +Z. start: 소매에 가려지는 위쪽을 이 길이부터만 남긴다"""
    P,I=src[0][1],src[0][2]
    c1=P[(P[:,0]>.36)&(P[:,0]<.44)&(P[:,1]>.7)].mean(0);c0=P[(P[:,0]>.30)&(P[:,0]<.34)&(P[:,1]>.8)].mean(0)
    a=(c1-c0)/np.linalg.norm(c1-c0);ac=np.array([0,0,1.])-a*a[2];ac/=np.linalg.norm(ac);bk=np.cross(ac,a);bk*=np.sign(bk[0])
    s=(P-c0)@a;wrist=s[(P[:,0]>.3)&(P[:,1]>.6)].max()-.178
    k=(P[:,0]>.3)&(P[:,1]>.6)&(s>=wrist-.035)
    if bare: # 손끝에서 면을 따라 번져 팔만 고른다 (골반은 이어져 있지 않다)
        E=I[(P[:,0]>.150)[I].all(1)];k=np.zeros(len(P),bool);k[np.argmax(P[:,0])]=True
        while True:
            hit=E[k[E].any(1)];n=k.sum();k[hit]=True
            if k.sum()==n:break
        top=s[k].min()
    u,inv=np.unique(I[k[I].all(1)],return_inverse=True);rel=P[u]-c0;t=s[u];x=rel@ac;z=rel@bk
    if bare: # 팔의 휘어진 중심선을 편다
        e=np.linspace(top,wrist,13);mid=(e[1:]+e[:-1])/2;q=[[np.ptp(v[(t>=p)&(t<=r)])/2+v[(t>=p)&(t<=r)].min() for p,r in zip(e,e[1:])] for v in (x,z)]
        x=x-np.interp(t,mid,q[0]);z=z-np.interp(t,mid,q[1]);f=sm((t-wrist+.16)/.16);r=K*(thick*(1-f)+hand*f)
        y=np.where(t<wrist,-.05+(t-top)*(WR+.05)/(wrist-top),WR+(t-wrist)*K*hand)
        z=z*(1+.55*sm((1.15-y)/1.1));x=x*(1+.10*sm((1.15-y)/1.1));top_=np.sqrt(np.clip(1-((.15-y)/.215)**2,.0,1));top_=np.where(y<.15,top_,1);x=x*top_;z=z*top_
        cap=np.percentile(np.hypot(x,z)[(y>.02)&(y<.16)],60)*K*thick*.97;n,m=18,10;U,V_=np.meshgrid(np.linspace(0,1,n+1),np.linspace(0,1,m+1));U=U.ravel()*2*np.pi;V_=V_.ravel()*np.pi
        q_=np.stack([cap*np.sin(V_)*np.sin(U),cap*np.cos(V_)-.07,cap*np.sin(V_)*np.cos(U)],1)
        if start is None:add('Sleeve',(q_,None),gridI(n,m),np.c_[np.tile(C[u[np.argmin(np.abs(y-.1))]],(len(q_),1)),np.zeros(len(q_))],None,None,weights(q_[:,1])) # 어깨
    else: r=K*hand;y=WR+(t-wrist)*K*hand
    J=inv.reshape(-1,3);J=J if start is None else J[(y[J]>start).all(1)]
    Q=np.stack([-x*r,-y,-z*r],1);add('Sleeve',(Q,None),arm_out(Q,J),C[u],None,None,weights(Q[:,1]))
def export(out_path):
    buf=bytearray();Vw=[];Ac=[];M=[];nodes=[];mats=[]
    def view(b,t=None):
        while len(buf)%4:buf.append(0)
        Vw.append({'buffer':0,'byteOffset':len(buf),'byteLength':len(b),**({'target':t} if t else {})});buf.extend(b);return len(Vw)-1
    def acc(x,ct,ty,t=None,norm=False):
        d={'bufferView':view(x.tobytes(),t),'componentType':ct,'count':len(x),'type':ty}
        if norm:d['normalized']=True
        if ct==5126 and ty=='VEC3':d['min']=x.min(0).tolist();d['max']=x.max(0).tolist()
        Ac.append(d);return len(Ac)-1
    tot=0;scene=[]
    for nm,L in out.items():
        o=np.cumsum([0]+[len(p[0][0]) for p in L]);P_=np.concatenate([p[0][0] for p in L]);I_=np.concatenate([p[1]+o[i] for i,p in enumerate(L)]);C_=np.concatenate([p[2] if p[2].shape[1]==4 else np.c_[p[2],np.ones(len(p[2]))] for p in L])
        ar=np.linalg.norm(np.cross(P_[I_[:,1]]-P_[I_[:,0]],P_[I_[:,2]]-P_[I_[:,0]]),axis=1);I_=I_[ar>1e-9]
        N_=np.concatenate([p[0][1] if p[0][1] is not None else normals(p[0][0],p[1]) for p in L]); tot+=len(I_)*(2 if nm=='Sleeve' else 1)
        N_[np.linalg.norm(N_,axis=1)<.5]=[0,0,1]
        at={'POSITION':acc(P_.astype('<f4'),5126,'VEC3',34962),'NORMAL':acc(N_.astype('<f4'),5126,'VEC3',34962),'COLOR_0':acc(np.clip(C_,0,1).__mul__(65535).round().astype('<u2'),5123,'VEC4',34962,True)}
        if L[0][3] is not None:at['TEXCOORD_0']=acc(np.concatenate([p[3] for p in L]).astype('<f4'),5126,'VEC2',34962)
        if L[0][5] is not None:
            w_=np.concatenate([p[5] for p in L]);top=np.sort(np.argsort(-w_,1)[:,:4],1);ww=np.take_along_axis(w_,top,1);ww/=ww.sum(1,keepdims=True)
            at['JOINTS_0']=acc(top.astype('u1'),5121,'VEC4',34962);at['WEIGHTS_0']=acc(ww.astype('<f4'),5126,'VEC4',34962)
        pr={'attributes':at,'indices':acc(I_.astype('<u2' if len(P_)<65536 else '<u4').ravel(),5123 if len(P_)<65536 else 5125,'SCALAR',34963),'material':len(mats)}
        me={'name':nm,'primitives':[pr]}
        if L[0][4]:
            ks=list(L[0][4]);pr['targets']=[{'POSITION':acc(np.concatenate([p[4][k] for p in L]).astype('<f4'),5126,'VEC3',34962)} for k in ks];me['extras']={'targetNames':ks};me['weights']=[0]*len(ks)
        mats.append({'name':nm,'doubleSided':True,'pbrMetallicRoughness':{'metallicFactor':0,'roughnessFactor':.8}})
        M.append(me);nodes.append({'name':nm,'mesh':len(M)-1});i_=len(nodes)-1
        if nm!='Sleeve':scene.append(i_)
        else:
            b0=len(nodes);ys=[0,0,UP,UP,WR];names=['Shoulder','Upper','Elbow','Fore','Palm']
            nodes.append({'name':'Shoulder','children':[b0+1,b0+2,b0+3,b0+4]})
            for n,y in zip(names[1:],ys[1:]):nodes.append({'name':n,'translation':[0,-y,0]})
            ib=np.tile(np.eye(4),(5,1,1));ib[:,1,3]=ys
            skins=[{'joints':list(range(b0,b0+5)),'skeleton':b0,'inverseBindMatrices':acc(ib.transpose(0,2,1).reshape(5,16).astype('<f4'),5126,'MAT4')}]
            nodes[i_]['skin']=0;nodes.append({'name':'Arm','children':[i_,b0]});scene.append(len(nodes)-1)
    j={'asset':{'version':'2.0','copyright':'Base mesh: Anime Character AI Guide by toyxyz, CC BY 4.0, fitted and modified'},'scene':0,'scenes':[{'nodes':scene}],'nodes':nodes,'meshes':M,'skins':skins,'materials':mats,'accessors':Ac,'bufferViews':Vw,'buffers':[{'byteLength':len(buf)}]}
    while len(buf)%4:buf.append(0)
    j['buffers'][0]['byteLength']=len(buf);js=json.dumps(j,separators=(',',':')).encode();js+=b' '*(-len(js)%4)
    dst=Path(out_path);open(dst,'wb').write(struct.pack('<4sIIII',b'glTF',2,28+len(js)+len(buf),len(js),0x4E4F534A)+js+struct.pack('<II',len(buf),0x004E4942)+buf)
    print(dst,dst.stat().st_size,'triangles',tot,{k:sum(len(p[1]) for p in L) for k,L in out.items()})
