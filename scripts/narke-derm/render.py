import os, sys
import numpy as np, json, sys
from PIL import Image
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from load import load
V0,F=load(os.path.join(os.environ['DERM_ANNY'],'anny/data/mpfb2/3dobjs/base.obj'))
J={k:np.array(v) for k,v in json.load(open(os.path.join(os.environ.get('DERM_WORK','/tmp/derm'),'joints.json'))).items()}
used=np.unique(F)
# ---- pose: lower the arms toward the body ----
def smooth(e0,e1,x):
    t=np.clip((x-e0)/(e1-e0),0,1); return t*t*(3-2*t)
def lower_arms(V,deg=27):
    V=V.copy()
    for s in (1,-1):
        sh=J['joint-l-shoulder'].copy(); sh[0]*=s
        el=J['joint-l-elbow'].copy(); el[0]*=s
        d=(el-sh); d/=np.linalg.norm(d)
        rel=V-sh; t=rel@d
        hd=J['joint-l-hand'].copy(); hd[0]*=s
        def segd(a,b):
            ab=b-a; u=np.clip(((V-a)@ab)/(ab@ab),0,1); return np.linalg.norm(V-(a+u[:,None]*ab),axis=1)
        ft=J['joint-l-finger-3-4'].copy(); ft[0]*=s
        ft=hd+(ft-hd)*1.6
        dist=np.minimum(segd(sh,el),segd(el,ft))
        side=(V[:,0]*s)>0.9
        w=smooth(-0.25,0.45,t)*side*smooth(1.25,0.85,dist)*smooth(0.4,1.0,V[:,1])
        th=np.radians(deg)*s*-1
        c,si=np.cos(th),np.sin(th)
        x=rel[:,0];y=rel[:,1]
        nx=x*c-y*si; ny=x*si+y*c
        V[:,0]=sh[0]+x+(nx-x)*w; V[:,1]=sh[1]+y+(ny-y)*w
    return V
def normals(V,F):
    n=np.zeros_like(V); fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])
    for i in range(3): np.add.at(n,F[:,i],fn)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
def raster(P,F,attrs,W,H):
    # P: Nx3 screen (x px, y px, depth bigger=closer)
    zb=np.full((H,W),-1e9); out=[np.zeros((H,W,a.shape[1])) for a in attrs]
    tri=P[F]
    for k in range(len(F)):
        a,b,c=tri[k]
        x0=int(max(0,np.floor(min(a[0],b[0],c[0])))); x1=int(min(W-1,np.ceil(max(a[0],b[0],c[0]))))
        y0=int(max(0,np.floor(min(a[1],b[1],c[1])))); y1=int(min(H-1,np.ceil(max(a[1],b[1],c[1]))))
        if x1<x0 or y1<y0: continue
        xs,ys=np.meshgrid(np.arange(x0,x1+1)+0.5,np.arange(y0,y1+1)+0.5)
        den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
        if abs(den)<1e-12: continue
        l1=((b[1]-c[1])*(xs-c[0])+(c[0]-b[0])*(ys-c[1]))/den
        l2=((c[1]-a[1])*(xs-c[0])+(a[0]-c[0])*(ys-c[1]))/den
        l3=1-l1-l2
        m=(l1>=-1e-6)&(l2>=-1e-6)&(l3>=-1e-6)
        if not m.any(): continue
        z=l1*a[2]+l2*b[2]+l3*c[2]
        sub=zb[y0:y1+1,x0:x1+1]
        m&=z>sub
        if not m.any(): continue
        sub[m]=z[m]
        for at,o in zip(attrs,out):
            va=at[F[k]]
            val=l1[...,None]*va[0]+l2[...,None]*va[1]+l3[...,None]*va[2]
            o[y0:y1+1,x0:x1+1][m]=val[m]
    return zb>-1e8,out
VIEWS={'front':(np.array([1,0,0]),np.array([0,0,1])),   # screen-x axis, toward-viewer axis
       'back':(np.array([-1,0,0]),np.array([0,0,-1])),
       'side':(np.array([0,0,1]),np.array([1,0,0]))}     # left side of the body
def render(view,classify,scale,W,H,yTop,cx=None):
    V=lower_arms(V0); N=normals(V,F)
    ax,tw=VIEWS[view]
    sx=V@ax*scale+(W/2 if cx is None else cx); sy=(yTop-V[:,1])*scale; dz=V@tw
    P=np.stack([sx,sy,dz],1)
    mask,(pos,nor)=raster(P,F,[V0,N],W,H)
    return mask,pos,nor,ax,tw
