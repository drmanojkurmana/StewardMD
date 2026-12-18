import os, sys
import sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from render import *
from classify import classify, LV
import numpy as np, json
SS=2
OUT=sys.argv[1]
SPEC={'front':(500,None),'back':(500,None),'side':(330,0.36)}
H=1200; scale=66.0; yTop=9.45
meta={'levels':LV,'views':{}}
def anchors(lab,W,Hh,view):
    res={}
    for i,l in enumerate(LV):
        m=lab==i
        if m.sum()<60: continue
        # peel the region to find its deepest pixels
        cur=m.copy(); last=cur; r=0
        while cur.any():
            last=cur; r+=1
            e=cur.copy(); e[1:,:]&=cur[:-1,:]; e[:-1,:]&=cur[1:,:]; e[:,1:]&=cur[:,:-1]; e[:,:-1]&=cur[:,1:]
            cur=e
        ys,xs=np.nonzero(last)
        # prefer the point nearest the body's midline for the trunk, else the first
        j=np.argmin(np.abs(xs-W/2)) if view!='side' else np.argmin(np.abs(xs-0.36*W)+0.2*np.abs(ys-np.median(ys)))
        res[l]={'x':round(float(xs[j])/W,4),'y':round(float(ys[j])/Hh,4),'r':r}
    return res
for view,(W,cxf) in SPEC.items():
    Ws,Hs=W*SS,H*SS
    mask,pos,nor,ax,tw=render(view,None,scale*SS,Ws,Hs,yTop,None if cxf is None else cxf*Ws)
    lab=np.full((Hs,Ws),-2); lab[mask]=classify(pos[mask])
    L=np.array([-0.45,0.55,0.75]); L/=np.linalg.norm(L)
    up=np.array([0,1,0]); Lw=L[0]*ax+L[1]*up+L[2]*tw
    hv=Lw+tw; hv/=np.linalg.norm(hv)
    diff=0.22+0.78*np.clip(nor@Lw,0,1)
    spec=np.clip(nor@hv,0,1)**30*0.35+(1-np.clip(np.abs(nor@tw),0,1))**3*0.22
    diff[~mask]=0; spec[~mask]=0
    # downsample: average shading and coverage, majority label among covered subpixels
    def ds(a): return a.reshape(H,SS,W,SS).mean((1,3))
    cov=ds(mask.astype(float)); dm=ds(diff); sm=ds(spec)
    with np.errstate(invalid='ignore',divide='ignore'):
        dm=np.where(cov>0,dm/cov,0); sm=np.where(cov>0,sm/cov,0)
    sub=lab.reshape(H,SS,W,SS).transpose(0,2,1,3).reshape(H,W,SS*SS)
    code=sub+1   # -1 bg, 0 plain skin, 1..29
    best=np.full((H,W),-1); bestn=np.zeros((H,W))
    for c in range(0,len(LV)+1):
        n=(code==c).sum(2); upd=n>bestn; best[upd]=c; bestn[upd]=n[upd]
    R=np.clip(dm*255,0,255); G=np.where(best>=0,best*8,0); B=np.clip(sm*255,0,255); A=np.clip(cov*255,0,255)
    img=np.stack([R,G,B,A],2).astype(np.uint8)
    img[A==0]=0
    Image.fromarray(img,'RGBA').save(f'{OUT}/derm-{view}.webp',lossless=True,quality=100,method=6)
    lab1=np.where(best>0,best-1,-1)
    meta['views'][view]={'w':W,'h':H,'anchors':anchors(lab1,W,H,view)}
    print(view,'done')
json.dump(meta,open(f'{OUT}/derm-meta.json','w'))
