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
    return V.pop('rest'), V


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
def put(name,P,I,C,uv=None,tex=None):
    parts.setdefault(name,[]).append((np.asarray(P,float),np.asarray(I,int),np.asarray(C,float)[:,:3],uv,tex))
def gridI(n,m,o=0):
    i,j=np.meshgrid(np.arange(n),np.arange(m)); a=(j*(n+1)+i).ravel()+o
    return np.concatenate([np.stack([a,a+1,a+n+2],1),np.stack([a,a+n+2,a+n+1],1)])
def grid(name,n,m,fn,col,flip=False):
    u,t=np.meshgrid(np.linspace(0,1,n+1),np.linspace(0,1,m+1)); u=u.ravel();t=t.ravel()
    P=np.stack([np.broadcast_to(q,u.shape) for q in fn(u,t)],1); I=gridI(n,m)
    if flip:I=I[:,::-1]
    C=col(u,t) if callable(col) else np.tile(lin(col),(len(u),1)); put(name,P,I,C)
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
    put(name,Q,gridI(k,len(P)-1),np.tile(lin(col),(len(Q),1)))
def ball(name,c,r,col,n=16,m=10):
    r=np.broadcast_to(r,3)
    grid(name,n,m,lambda u,t:(c[0]+r[0]*np.sin(np.pi*t)*np.sin(2*np.pi*u),c[1]+r[1]*np.cos(np.pi*t),c[2]+r[2]*np.sin(np.pi*t)*np.cos(2*np.pi*u)),col)
def normals(P,I):
    key=np.round(P,6); _,inv=np.unique(key,axis=0,return_inverse=True); inv=inv.ravel()
    f=np.cross(P[I[:,1]]-P[I[:,0]],P[I[:,2]]-P[I[:,0]]); N=np.zeros((inv.max()+1,3))
    for k in range(3):np.add.at(N,inv[I[:,k]],f)
    N=N[inv];return N/(np.linalg.norm(N,axis=1,keepdims=True)+1e-12)

def leaf(name,tone,path,a0,a1,end,n,m,thick,taper,pt=.5,t0=0,inner=True,ts=.55):
    """한 가닥. 끝으로 갈수록 좁아지고 pt 쪽으로 모인다. path(a,t,o,end)"""
    mid=a0+(a1-a0)*pt
    def at_(u,t,top):
        q=t0+(1-t0)*t; w=1-taper*np.clip((q-ts)/(1-ts),0,1)**2.0; a=mid+(a0+(a1-a0)*u-mid)*w
        o=(thick*np.sin(np.pi*u)**.7 if top else -.0015)*np.minimum(1,.35+2*q)*(1-.75*np.clip((q-.8)/.2,0,1)**2)
        return a,path(a,q,o,end)
    for top in ((True,False) if inner else (True,)):
        def col(u,t):
            a,p=at_(u,t,top); return tone(a,p[1],(.45+.55*np.sin(np.pi*np.clip(u,.03,.97))**.45) if top else .5*np.ones_like(u))
        grid(name,n,m,lambda u,t:at_(u,t,top)[1],col,flip=not top)

out={}
def add(name,P,I,C,uv=None,T=None,skin=None):
    out.setdefault(name,[]).append((P,I,C,uv,T or {},skin))
def face_parts(src,V,tint,iris,iris_size,keep,lash=.55):
    """얼굴, 눈꺼풀, 눈. 눈동자는 게임에서 그리므로 흰자에 그 자리(uv)만 적는다"""
    P,I,C=src[0][1],src[0][2],src[0][3][:,:3]*tint; N=normals(P,I); hf=keep(P)[I].all(1)
    lf=hf&(np.linalg.norm(V['blink'][0][1]-P,axis=1)>2e-5)[I].any(1)&(P[I][:,:,2].min(1)>0)
    def sub(f,ms,name):
        u,inv=np.unique(I[f],return_inverse=True);Q=H(P[u]);add(name,(Q,N[u]),inv.reshape(-1,3),C[u],None,{m:H(V[m][0][1][u])-Q for m in ms})
    sub(hf&~lf,('happy','sad'),'Face');sub(lf,('blink','happy','sad'),'Lids')
    for k,(n,Q,J,D,_,tex) in enumerate(src[1:],1):
        T={m:H(V[m][k][1])-H(Q) for m in V}
        if n.startswith(('Lashes','Brows')):add('Lids',(H(Q),normals(Q,J)),J,D[:,:3]*(lash if n[0]=='L' else .8),None,T)
        if n.startswith('Sclera'):
            q=-1 if n.endswith('R') else 1;uv=np.stack([.5+(Q[:,0]-q*iris[0])/iris_size[0],.5+(Q[:,1]-iris[1])/iris_size[1]],1);top=sm((Q[:,1]-iris[1]-.004)/.009)
            # 눈동자 자리를 원래 눈동자 판이 있던 깊이까지 내밀어, 비스듬히 봐도 눈동자가 보이게 한다
            d=next(p[1] for p in src if p[0]=='Iris'+n[6:]);f_=np.linalg.lstsq(np.c_[d[:,:2],np.ones(len(d))],d[:,2],rcond=None)[0];e=np.hypot(uv[:,0]-.5,uv[:,1]-.5)*2
            Q=Q.copy();Q[:,2]+=.85*np.maximum(0,np.c_[Q[:,:2],np.ones(len(Q))]@f_-Q[:,2])*sm((1.7-e)/.7)
            add('Eyes',(H(Q),normals(Q,J)),J,np.ones((len(Q),3))*(1-.34*top)[:,None]*np.array([1,.985,.99]),uv,T)
def weights(y):
    h=-y;e=.26;a=sm((h+.24)/.5);b=sm((h-UP+e)/e);c=sm((h-UP)/e);d=sm((h-WR+.115)/.21);return np.stack([1-a,a-b,b-c,c-d,d],1)
def sleeve(rows,col,n=24):
    R=np.array(rows,float);k=np.linspace(0,1,len(R));m=(len(R)-1)*3
    u,t=np.meshgrid(np.linspace(0,1,n+1),np.linspace(0,1,m+1));u=u.ravel();t=t.ravel();l=np.interp(t,k,R[:,0]);r=np.interp(t,k,R[:,1]);b=u*2*np.pi
    r=r+.010*(np.sin(l*19+2*np.sin(b))*g(l-UP,.24)+.5*np.sin(l*27+b)*g(l-WR+.25,.2))*(r>.14)
    Q=np.stack([r*np.sin(b),-l,r*np.cos(b)*1.05],1);add('Sleeve',(Q,None),gridI(n,m),np.tile(lin(col),(len(Q),1)),None,None,weights(Q[:,1]))
def arm_skin(src,C,bare=False,hand=.74,thick=.92):
    """기본 몸의 왼손(bare 면 팔 전체)을 아래로 곧게 편다. 엄지는 -X, 손바닥은 +Z"""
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
        cap=np.percentile(np.hypot(x,z)[(y>.02)&(y<.16)],60)*K*thick*.97;n,m=18,10;U,V_=np.meshgrid(np.linspace(0,1,n+1),np.linspace(0,1,m+1));U=U.ravel()*2*np.pi;V_=V_.ravel()*np.pi
        q_=np.stack([cap*np.sin(V_)*np.sin(U),cap*np.cos(V_)-.07,cap*np.sin(V_)*np.cos(U)],1);add('Sleeve',(q_,None),gridI(n,m),np.tile(C[u[np.argmin(np.abs(y-.1))]],(len(q_),1)),None,None,weights(q_[:,1])) # 어깨
    else: r=K*hand;y=WR+(t-wrist)*K*hand
    Q=np.stack([-x*r,-y,-z*r],1);add('Sleeve',(Q,None),inv.reshape(-1,3),C[u],None,None,weights(Q[:,1]))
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
        o=np.cumsum([0]+[len(p[0][0]) for p in L]);P_=np.concatenate([p[0][0] for p in L]);I_=np.concatenate([p[1]+o[i] for i,p in enumerate(L)]);C_=np.concatenate([p[2] for p in L])
        ar=np.linalg.norm(np.cross(P_[I_[:,1]]-P_[I_[:,0]],P_[I_[:,2]]-P_[I_[:,0]]),axis=1);I_=I_[ar>1e-9]
        N_=np.concatenate([p[0][1] if p[0][1] is not None else normals(p[0][0],p[1]) for p in L]); tot+=len(I_)*(2 if nm=='Sleeve' else 1)
        N_[np.linalg.norm(N_,axis=1)<.5]=[0,0,1]
        at={'POSITION':acc(P_.astype('<f4'),5126,'VEC3',34962),'NORMAL':acc(N_.astype('<f4'),5126,'VEC3',34962),'COLOR_0':acc(np.concatenate([np.clip(C_,0,1),np.ones((len(C_),1))],1).__mul__(65535).round().astype('<u2'),5123,'VEC4',34962,True)}
        if L[0][3] is not None:at['TEXCOORD_0']=acc(np.concatenate([p[3] for p in L]).astype('<f4'),5126,'VEC2',34962)
        if L[0][5] is not None:
            w_=np.concatenate([p[5] for p in L]);top=np.sort(np.argsort(-w_,1)[:,:4],1);ww=np.take_along_axis(w_,top,1);ww/=ww.sum(1,keepdims=True)
            at['JOINTS_0']=acc(top.astype('u1'),5121,'VEC4',34962);at['WEIGHTS_0']=acc(ww.astype('<f4'),5126,'VEC4',34962)
        pr={'attributes':at,'indices':acc(I_.astype('<u4').ravel(),5125,'SCALAR',34963),'material':len(mats)}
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
