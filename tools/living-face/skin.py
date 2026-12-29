"""Paints the skin of each made-up person from rules (no photographs): colour, relief and a mask, laid out on the ICT face and head sheets."""
import numpy as np, sys, os, cv2, math, time
from numba import njit, prange
from scipy.interpolate import LinearNDInterpolator
OUT='out'; d=np.load('ict.npz'); V=d['V'];F=d['F'];FT=d['FT'];T=d['T']
def sheet(a,b,n,off):
    c=f'cache_{a}_{n}.npy'
    if os.path.exists(c): return np.load(c)
    uv={}; 
    for f,t in zip(F[a:b],FT[a:b]):
        for i,j in zip(f,t): uv[(int(i),int(j))]=1
    k=np.array(list(uv)); U=T[k[:,1]]-[off,0]; P=V[k[:,0]]
    g=(np.arange(n)+.5)/n; X,Y=np.meshgrid(g,g); L=LinearNDInterpolator(U,P)(X,Y); m=np.isnan(L[...,0])
    from scipy.ndimage import distance_transform_edt as dt
    ix=dt(m,return_distances=False,return_indices=True); L=L[tuple(ix)].astype(np.float32); np.save(c,L); return L
sm=lambda a,b,x: (lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
ga=lambda x,s: np.exp(-(x/s)**2/2)
@njit(parallel=True,fastmath=True)
def noise(X,Y,Z,f,seed):
    out=np.empty(X.shape,np.float32)
    def h(i,j,k): 
        n=(i*374761393+j*668265263+k*2147483647+seed*1274126177)&0xffffffff; n=((n^(n>>13))*1274126177)&0xffffffff; return ((n^(n>>16))&0xffff)/65535.
    for r in prange(X.shape[0]):
        for c in range(X.shape[1]):
            x=X[r,c]*f+91.;y=Y[r,c]*f+57.;z=Z[r,c]*f+33.; i=int(math.floor(x));j=int(math.floor(y));k=int(math.floor(z)); a=x-i;b=y-j;e=z-k; a=a*a*(3-2*a);b=b*b*(3-2*b);e=e*e*(3-2*e); s=0.
            for q in range(8):
                u=q&1;v=(q>>1)&1;w=q>>2; s+=h(i+u,j+v,k+w)*(a if u else 1-a)*(b if v else 1-b)*(e if w else 1-e)
            out[r,c]=s*2-1
    return out
def fbm(P,f,seed,o=4,g=.5):
    s=0;a=1;t=0
    for i in range(o): s=s+a*noise(P[...,0],P[...,1],P[...,2],f*2**i,seed+i); t+=a; a*=g
    return s/t
@njit(parallel=True,fastmath=True)
def cells(n,G,cx,cy,ax,ay,ratio,seed): # furrows between small plates of skin, drawn out along (ax,ay): returns F1, F2-F1, plate id
    o=np.empty((n,n,3),np.float32)
    def h(i,j,k):
        m=(i*374761393+j*668265263+k*362437+seed*1274126177)&0xffffffff; m=((m^(m>>13))*1274126177)&0xffffffff; return ((m^(m>>16))&0xffff)/65535.
    for r in prange(n):
        for c in range(n):
            x=(c+.5)/n*G;y=(r+.5)/n*G; x+=cx[r,c];y+=cy[r,c]; i=int(x);j=int(y);a=9e9;b=9e9;w=0.; ux=ax[r,c];uy=ay[r,c];q=ratio[r,c]
            for dj in range(-2,3):
                for di in range(-2,3):
                    px=i+di+.1+.8*h(i+di,j+dj,1)-x;py=j+dj+.1+.8*h(i+di,j+dj,2)-y; l=(px*ux+py*uy)/q; t=(-px*uy+py*ux); e=l*l+t*t
                    if e<a: b=a;a=e;w=h(i+di,j+dj,3)
                    elif e<b: b=e
            o[r,c,0]=math.sqrt(a);o[r,c,1]=math.sqrt(b)-math.sqrt(a);o[r,c,2]=w
    return o
@njit(fastmath=True)
def dabs(img,xs,ys,rs,am,el,an,hard): # soft round marks
    n=img.shape[0]
    for k in range(len(xs)):
        x=xs[k]*n;y=ys[k]*n;R=rs[k]*n;s=int(R*3)+2;c=math.cos(an[k]);q=math.sin(an[k])
        for j in range(max(0,int(y)-s),min(n,int(y)+s+1)):
            for i in range(max(0,int(x)-s),min(n,int(x)+s+1)):
                dx=i+.5-x;dy=j+.5-y;u=(dx*c+dy*q)/(R*el[k]);v=(-dx*q+dy*c)/R; e=u*u+v*v
                if e<9: 
                    w=math.exp(-e*1.2) if hard==0 else 1/(1+math.exp((math.sqrt(e)-1)*6)); img[j,i]=max(img[j,i],am[k]*w)
def stroke(H,pts,w0,dep,n,wob,rs,tap=1.): # one crease: a wandering line that thins at its ends. pts in sheet units
    pts=np.array(pts,float); t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(pts,axis=0),axis=1))]; m=max(24,int(t[-1]*n/3)); s=np.linspace(0,t[-1],m); from_=np.c_[np.interp(s,t,pts[:,0]),np.interp(s,t,pts[:,1])]
    k=np.ones(max(3,m//6)); k/=k.sum(); pad=len(k); q=np.stack([np.convolve(np.pad(from_[:,i],pad,'edge'),k,'same')[pad:-pad] for i in(0,1)],1)
    nn=np.convolve(rs.normal(size=m+40),np.ones(20)/20,'same')[20:-20]*4.5; g=np.gradient(q,axis=0); g/=np.linalg.norm(g,axis=1)[:,None]+1e-9; q=q+np.c_[-g[:,1],g[:,0]]*nn[:,None]*wob
    e=np.minimum(1,np.minimum(np.linspace(0,1,m),np.linspace(1,0,m))*3.2)**.7; e*=1+.25*np.convolve(rs.normal(size=m+10),np.ones(10)/10,'same')[5:-5]*3
    one(H,q*n,np.full(m,w0*n)*(.6+.4*e),dep*e)
@njit(fastmath=True)
def one(H,q,w,d):
    n=H.shape[0]
    for k in range(len(q)):
        R=w[k];s=int(R*3.2)+1
        for j in range(max(0,int(q[k,1])-s),min(n,int(q[k,1])+s+1)):
            for i in range(max(0,int(q[k,0])-s),min(n,int(q[k,0])+s+1)):
                e=((i+.5-q[k,0])**2+(j+.5-q[k,1])**2)/(R*R); v=d[k]*(math.exp(-e)-.22*math.exp(-e*.22))
                if v>0: 
                    if v>H[j,i]: H[j,i]=v
                elif H[j,i]<=0 and v<H[j,i]: H[j,i]=v
WHO={ # tone (sRGB), age 0..1, sex, seed
 'arjun':dict(tone=(176,120,92),age=.35,f=0,seed=3,beard=1.,freck=.9),
 'meera':dict(tone=(190,137,106),age=.25,f=1,seed=11,beard=0.,freck=.6),
 'raghav':dict(tone=(164,111,84),age=.95,f=0,seed=23,beard=.55,freck=1.2)}
lin=lambda c: np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4); enc=lambda c: np.where(c<=.0031308,c*12.92,1.055*np.clip(c,1e-6,None)**(1/2.4)-.055)
def regions(P): # soft masks in the model's own frame, both sides at once
    x=np.abs(P[...,0]);y=P[...,1];z=P[...,2]; R={}
    ell=lambda cx,cy,rx,ry,a=0: np.exp(-((((x-cx)*np.cos(a)+(y-cy)*np.sin(a))/rx)**2+((-(x-cx)*np.sin(a)+(y-cy)*np.cos(a))/ry)**2))
    fr=sm(3,6,z)
    R['cheek']=ell(4.3,.6,2.3,2.2,-.4)*fr; R['nose']=ell(0,.6,1.5,1.9)*sm(10.2,11.4,z); R['tip']=ell(0,.35,1.1,1.0)*sm(11,12.2,z); R['ala']=ell(1.65,-.35,.6,.75)*sm(9.5,10.4,z)
    R['fore']=sm(5.9,7.5,y)*(1-sm(10.5,12.5,y))*sm(2,6,z)*(1-sm(5.,7.2,x)); R['orb']=ell(3.0,3.35,2.1,1.5)*fr; R['bag']=ell(2.9,2.1,1.7,.75,-.05)*fr; R['inner']=ell(1.75,3.5,.9,1.3)*fr; R['ulid']=ell(3.1,4.6,1.9,.75)*fr
    R['ear']=sm(7.35,8.0,x)*sm(-2.4,-.8,y)*(1-sm(5.5,7,y)); R['neck']=1-sm(-9.5,-7,y)
    # beard: jaw, chin, lip
    jaw=sm(-1.2,-3.4,y-(x-4.6)*.62)*(1-sm(-8.3,-6.6,-y-0*x)); jaw=np.clip(sm(-.9,-3.2,y-np.clip(x-3.2,0,9)*.75),0,1)*sm(-9.4,-7.6,y)*sm(1.5,3.2,z)*(1-sm(6.9,7.35,x)*sm(-1,1,y)); R['beard']=np.maximum(jaw,ell(1.0,-1.85,1.9,.55)*fr*1.2).clip(0,1)
    return R
def lips(P,uvx,uvy): # lip outline on the sheet: from the landmarks of the model
    up=np.array([[.388,.442],[.424,.493],[.469,.5085],[.5,.504],[.531,.5085],[.576,.493],[.612,.442]]);lo=np.array([[.612,.442],[.594,.385],[.556,.363],[.5,.359],[.444,.363],[.406,.385],[.388,.442]])
    poly=np.concatenate([up,lo[1:-1]]); n=len(uvx); m=np.zeros((n,n),np.uint8)
    from scipy.interpolate import splprep,splev
    pts=[]
    for a in(up,lo):
        tck,_=splprep(a.T,s=0,k=3); pts.append(np.array(splev(np.linspace(0,1,80),tck)).T)
    cv2.fillPoly(m,[(np.concatenate(pts)*n*16).astype(np.int32)],255,cv2.LINE_AA,4); return m.astype(np.float32)/255
def person(who,n=2048,nh=1024):
    c=WHO[who]; rs=np.random.RandomState(c['seed']); age=c['age'];fe=c['f']; t0=time.time()
    lowP=sheet(0,9230,1024,0); lowH=sheet(9230,11144,512,1)
    res={}
    for part,LP,N in(('face',lowP,n),('head',lowH,nh)):
        P=cv2.resize(LP,(N,N),interpolation=cv2.INTER_CUBIC); R=regions(P); g=(np.arange(N)+.5)/N; X,Y=np.meshgrid(g.astype(np.float32),g.astype(np.float32)); face=part=='face'; S=c['seed']*10
        lip=lips(P,X,Y) if face else np.zeros((N,N),np.float32); lip=cv2.GaussianBlur(lip,(0,0),N/2048*4.5); wob=fbm(P,2.2,S+90,3); lipm=sm(.32,.68,lip+.10*wob)
        # ---------- way of the lines ----------
        x=P[...,0];y=P[...,1];ex=np.abs(x)-3.05;ey=y-3.5; sgn=np.sign(x); cc=np.zeros((N,N));ss=np.zeros((N,N))
        def way(w,a): 
            nonlocal cc,ss; cc=cc+w*np.cos(2*a);ss=ss+w*np.sin(2*a)
        way(.25,sgn*.9); way(R['fore']*1.5,np.zeros_like(x)); r=np.hypot(ex,ey*1.25); th=np.arctan2(ey,ex); way(2.2*np.exp(-(r/2.6)**2),sgn*(th+np.pi/2)); way(1.2*R['cheek'],-sgn*(np.pi/2-.55)); way(1.1*R['nose'],np.full_like(x,np.pi/2)*0+.3*sgn); way(1.6*ga(np.abs(x),1.8)*ga(y+2,.8),np.full_like(x,np.pi/2)); way(1.2*R['neck'],np.zeros_like(x)); way(3*lipm,np.full_like(x,np.pi/2))
        an=.5*np.arctan2(ss,cc)+.35*fbm(P,1.1,S+5,2); ax=np.cos(an).astype(np.float32);ay=np.sin(an).astype(np.float32)
        wx=(.9*noise(P[...,0],P[...,1],P[...,2],6.,S+1)).astype(np.float32);wy=(.9*noise(P[...,0],P[...,1],P[...,2],6.,S+2)).astype(np.float32)
        G=300 if face else 150
        big=cells(N,G,wx,wy,ax,ay,np.full((N,N),1.7,np.float32),S+1); small=cells(N,G*2.1,wx*1.7,wy*1.7,ax,ay,np.full((N,N),1.45,np.float32),S+2)
        fur=(1-sm(0,.30,big[...,1])); fur2=(1-sm(0,.34,small[...,1]))
        # ---------- pores ----------
        pd=np.clip(.25+.9*R['cheek']+1.2*R['nose']+.9*R['tip']+.8*R['ala']+.35*R['fore']+.35*R['beard']-.9*R['orb']-.6*R['neck'],.04,1.4)*(1-lipm)
        m=int(150000*(1 if face else .18)); px=rs.rand(m);py=rs.rand(m); keep=rs.rand(m)*1.4<pd[(py*N).astype(int),(px*N).astype(int)]; px=px[keep];py=py[keep]; pw=pd[(py*N).astype(int),(px*N).astype(int)]
        pore=np.zeros((N,N),np.float32); dabs(pore,px,py,(.00042+.00034*rs.rand(len(px))**2)*(.7+.5*pw)*(1 if face else 1.6),.35+.65*rs.rand(len(px)),1+.7*rs.rand(len(px)),an[(py*N).astype(int),(px*N).astype(int)].astype(np.float64),0)
        # ---------- creases ----------
        W=np.zeros((N,N),np.float32); X2=np.zeros((N,N),np.float32)
        if face:
            k=.35+1.1*age
            for i,yy in enumerate([.853,.876,.899,.921]): 
                dep=[.55,.8,.7,.45][i]*k*rs.uniform(.7,1.1); a=.335+rs.rand()*.04;b=.665-rs.rand()*.04; q=np.linspace(a,b,14); stroke(W,np.c_[q,yy+.010*np.cos((q-.5)*9)+.0015*rs.normal(size=14)],.0021,dep*.7,N,.0010,rs)
                if rs.rand()<.8: q=np.linspace(.36+rs.rand()*.1,.5+rs.rand()*.12,9); stroke(W,np.c_[q,yy+.0115+.008*np.cos((q-.5)*9)],.0014,dep*.35,N,.0010,rs)
            for s in(-1,1):
                for i in range(2): x0=.5+s*(.0185+.008*i+.003*rs.rand()); stroke(W,[(x0,.775),(x0+s*.001,.79),(x0+s*.004,.806)],.0016,(.55-.25*i)*k,N,.0006,rs)
                for i in range(6): # crow's feet
                    a0=(i-2.4)*.24+rs.normal()*.04; x0=.5+s*(.191+rs.rand()*.007);y0=.718+(i-2.4)*.0085; L=.030+.022*rs.rand(); stroke(W,[(x0,y0),(x0+s*L*.5*np.cos(a0),y0+L*.5*np.sin(a0)),(x0+s*L*np.cos(a0*1.25),y0+L*np.sin(a0*1.25))],.0011,.62*k*rs.uniform(.5,1),N,.0005,rs)
                for i in range(4): # under the eye
                    yy=.7035-.0068*i; q=np.linspace(0,1,12); xs=.5+s*(.104+.082*q+.004*i); stroke(W,np.c_[xs,yy-(.010+.0015*i)*np.sin(np.pi*q)**.8+.006*q],.0011+.0002*i,(.42-.07*i)*(.6+.6*age),N,.0006,rs)
                for i in range(9): # fine crossing lines of the lower lid
                    x0=.5+s*(.115+.07*rs.rand());y0=.703-.012*rs.rand(); L=.012+.012*rs.rand(); stroke(W,[(x0,y0),(x0+s*L,y0-.35*L)],.0007,.22*k,N,.0004,rs)
                stroke(W,[(.5+s*.097,.7265),(.5+s*.108,.7335),(.5+s*.130,.7385),(.5+s*.155,.7372),(.5+s*.176,.7305),(.5+s*.187,.7225)],.0017,1.0,N,.0004,rs)
                stroke(W,[(.5+s*.104,.7385),(.5+s*.130,.7440),(.5+s*.158,.7420),(.5+s*.180,.7345)],.0011,.35*(.4+age),N,.0004,rs)
                stroke(W,[(.5+s*.075,.553),(.5+s*.092,.527),(.5+s*.112,.492),(.5+s*.128,.452)],.0032,.55*(.25+.95*age),N,.0008,rs)
                stroke(W,[(.5+s*.122,.425),(.5+s*.128,.398),(.5+s*.126,.372)],.0026,.5*(.1+.9*age),N,.0007,rs)
            # creases that come with movement: forehead, frown, crow's feet, beside the mouth. Kept on a sheet of their own.
            for i,yy in enumerate([.838,.8555,.873,.891,.909]):
                q=np.linspace(.325+.012*abs(i-2),.675-.012*abs(i-2),18); arch=yy+.011*np.cos((q-.5)*19)+.0022*rs.normal(size=18); stroke(X2,np.c_[q,arch],.0030,[.8,1,1,.85,.6][i],N,.0011,rs)
            for s in(-1,1):
                for i in range(2): x0=.5+s*(.017+.010*i); stroke(X2,[(x0-s*.002,.768),(x0,.785),(x0+s*.006,.806)],.0030,.9-.3*i,N,.0006,rs)
                for i in range(5): a0=(i-2)*.27; x0=.5+s*.198;y0=.718+(i-2)*.0095; stroke(X2,[(x0,y0),(x0+s*.022*np.cos(a0),y0+.022*np.sin(a0)),(x0+s*.046*np.cos(a0*1.3),y0+.046*np.sin(a0*1.3))],.0021,.9,N,.0005,rs)
                stroke(X2,[(.5+s*.078,.560),(.5+s*.094,.532),(.5+s*.115,.495),(.5+s*.132,.452),(.5+s*.138,.415)],.0062,.62,N,.0006,rs); stroke(X2,[(.5+s*.150,.500),(.5+s*.160,.455),(.5+s*.156,.41)],.0034,.45,N,.0006,rs)
            hx=(np.clip(.72-.62*cv2.GaussianBlur(X2,(0,0),1.2),0,1)*255).astype(np.uint8); cv2.imwrite(f'{OUT}/{who}-crease.png',cv2.resize(hx,(1024,1024),interpolation=cv2.INTER_AREA)[::-1])
            stroke(W,[(.45,.338),(.475,.330),(.5,.328),(.525,.330),(.55,.338)],.0028,.35,N,.0008,rs)
        lipg=0
        if face:
            q=np.zeros((N,N),np.float32)
            for i in range(230):
                x0=.392+.216*rs.rand(); top=rs.rand()<.45; y0=(.497 if top else .366)+rs.normal()*.003; y1=(.468 if top else .398)+rs.normal()*.004; b=(x0-.5)*.10; stroke(q,[(x0+b*(1 if top else 1.3),y0),(x0+b*.4+rs.normal()*.0008,(y0+y1)/2),(x0,y1)],.0006+.0006*rs.rand(),.25+.5*rs.rand(),N,.0005,rs)
            lipg=q*lipm
        soft=fbm(P,3.4,S+20,3); mid=fbm(P,9,S+24,3)
        fa=(1-.55*R['nose'])*(1-.35*fe)*(.8+.4*age)
        # height, in twentieths of a millimetre above and below 0.5
        H=.5+.085*soft+.060*mid-(.066*fur+.045*fur2)*(.75+.5*fbm(P,2.4,S+70,2))*fa*(1-lipm)*(.75+.55*R['orb']+.35*R['fore'])-.17*pore*(1-.45*fe)-.30*W-.20*lipg+.02*(big[...,2]-.5)*(1-lipm)
        # ---------- colour ----------
        blood=.55*fbm(P,1.0,S+30,4)+.45*fbm(P,4.5,S+36,3); mel=.55*fbm(P,.8,S+40,4)+.42*fbm(P,5.5,S+46,3)+.25*fbm(P,16,S+48,2)
        blood=blood+.62*R['cheek']+.55*R['tip']+.62*R['ala']+.32*R['nose']+.85*R['ear']+.30*R['ulid']+.28*R['inner']-.12*R['fore']
        mel=mel+.30*R['fore']+.55*R['orb']*(.8+.5*age)+.35*R['inner']+.35*R['ulid']+.45*R['bag']*(.5+age)-.18*R['cheek']-.2*R['nose']+.12*R['neck']+.22*ga(np.abs(x),2.8)*ga(y+3.6,1.4)
        fk=np.zeros((N,N),np.float32); m=int((900 if face else 160)*c['freck']*1.7); fx=rs.rand(m);fy=rs.rand(m); fr=(.0008+.0024*rs.rand(m)**2.2)*(1 if face else 1.7); dabs(fk,fx,fy,fr,.18+.62*rs.rand(m)**1.8,1+.5*rs.rand(m),rs.rand(m)*3,0); fk*=.6+.5*fbm(P,20,S+50,2)+.4*R['cheek']+.2*R['nose']
        mo=np.zeros((N,N),np.float32); m=9 if face else 4; dabs(mo,.22+.56*rs.rand(m),.30+.56*rs.rand(m),(.0016+.0016*rs.rand(m))*(1 if face else 1.6),.6+.4*rs.rand(m),1+.25*rs.rand(m),rs.rand(m)*3,1)
        sp=np.zeros((N,N),np.float32); m=70 if face else 10; dabs(sp,rs.rand(m),rs.rand(m),.0012+.0022*rs.rand(m),.3+.5*rs.rand(m),1+.4*rs.rand(m),rs.rand(m)*3,0)
        mel=mel+3.0*fk+.20*(small[...,2]-.5)+.34*(big[...,2]-.5)+.18*fur+.10*fur2+.42*pore*(1-.4*fe); blood=blood+1.3*sp+.16*pore+.45*(small[...,2]-.5)+.4*(big[...,1]-.5)
        br=R['beard']*c['beard']; fol=cells(N,(520 if face else 260),wx*0,wy*0,ax,ay,np.ones((N,N),np.float32),S+7); dots=(1-sm(.12,.34,fol[...,0]))
        base=lin(np.array(c['tone'])/255.); k=np.stack([base[0]*np.exp(-.20*mel-.030*blood),base[1]*np.exp(-.30*mel-.190*blood),base[2]*np.exp(-.42*mel-.165*blood)],-1)
        k*=(1-br*.06)[...,None]*np.array([1,1.0,1.03])**br[...,None]; k*=(1-.12*br*dots)[...,None]
        k=k*(1-.8*mo[...,None])+.8*mo[...,None]*lin(np.array([84,46,28])/255.)
        if face: # lips: darker rim, pinker middle
            lt=np.array([150,86,76] if not fe else [158,86,78])/255.; lv=lin(lt)*np.exp(.10*fbm(P,5,S+60,3)-.30*lipg)[...,None]*np.array([1,1,1]); rim=np.exp(-((lip-.5)/.22)**2)*(1-abs(2*lipm-1)*.3); lower=sm(.445,.415,Y)[...,None]; lv=lv*(1+.13*lower); k=k*(1-lipm[...,None]*.9)+lv*lipm[...,None]*.9; k*=(1-.10*rim)[...,None]
            # wet pink edge of the lids and the inner corner
            for cxu in(.368,.632):
                sl=np.exp(-(((X-cxu)/.040)**2+((Y-.7168)/.0045)**2)); k=k*(1-.55*sl[...,None])+lin(np.array([196,120,108])/255.)*.55*sl[...,None]
        res[part]=(H,k,R,lipm,pore,fur,P)
        img=(np.clip(enc(k),0,1)*255+.5).astype(np.uint8); cv2.imwrite(f'{OUT}/{who}-{part}.png',img[::-1,:,::-1]); hh=(np.clip(H,0,1)*255+.5).astype(np.uint8); cv2.imwrite(f'{OUT}/{who}-{part}-h.png',hh[::-1])
        if face:
            rough=np.clip(.55-.38*R['nose']-.25*R['fore']-.22*R['tip']+.18*R['cheek']+.05*mid+.15*R['beard']-.25*R['ulid']*0,0,1); thin=np.clip(.1+.8*R['ala']+R['ear']+.35*R['ulid']+.3*R['tip'],0,1); mk=np.stack([lipm,thin,rough],-1); mk=cv2.resize(mk.astype(np.float32),(512,512),interpolation=cv2.INTER_AREA); cv2.imwrite(f'{OUT}/{who}-mask.png',(mk*255).astype(np.uint8)[::-1])
        print(who,part,H.min().round(2),H.max().round(2),round(time.time()-t0,1),'s')
def micro(n=512): # a tile of the finest relief
    P=np.zeros((n,n),np.float32); rs=np.random.RandomState(5); g=np.arange(n)
    def tile(G,seed):
        h=np.random.RandomState(seed).rand(G,G,2); X,Y=np.meshgrid((g+.5)/n*G,(g+.5)/n*G); a=np.full((n,n),9.);b=a.copy(); i=X.astype(int);j=Y.astype(int)
        for dj in(-1,0,1):
            for di in(-1,0,1):
                q=h[(j+dj)%G,(i+di)%G]; e=np.hypot(i+di+q[...,0]-X,j+dj+q[...,1]-Y); b=np.where(e<a,a,np.minimum(b,e)); a=np.minimum(a,e)
        return a,b-a
    a,e=tile(34,1); a2,e2=tile(74,2); H=.55-.30*(1-sm(0,.28,e))-.18*(1-sm(0,.3,e2))-.25*(1-sm(.05,.35,a))*(np.random.RandomState(3).rand()>0)+.08*(cv2.GaussianBlur(rs.rand(n,n).astype(np.float32),(0,0),1.2)-.5)*4
    cv2.imwrite(OUT+'/micro.png',(np.clip(H,0,1)*255).astype(np.uint8))
if __name__=='__main__':
    micro()
    for w in(sys.argv[1:] or WHO): person(w)
