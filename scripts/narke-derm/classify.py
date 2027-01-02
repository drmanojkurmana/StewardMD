import os, sys
import numpy as np, json
J={k:np.array(v) for k,v in json.load(open(os.path.join(os.environ.get('DERM_WORK','/tmp/derm'),'joints.json'))).items()}
LV=['C2','C3','C4','C5','C6','C7','C8']+['T%d'%i for i in range(1,13)]+['L%d'%i for i in range(1,6)]+['S%d'%i for i in range(1,6)]
IX={l:i for i,l in enumerate(LV)}
# trunk bands: name, top at front midline, top at back midline (rest pose, y up)
TRUNK=[('C2',7.0,6.85),('C3',6.6,6.85),('C4',6.2,6.4),('T1',5.3,5.95),('T2',5.3,5.65),('T3',4.95,5.38),('T4',4.62,5.1),('T5',4.25,4.83),
       ('T6',3.93,4.56),('T7',3.63,4.29),('T8',3.34,4.02),('T9',3.05,3.75),('T10',2.78,3.48),('T11',2.45,3.2),('T12',2.05,2.92),
       ('L1',1.6,2.62),('L2',0.25,2.3),('L3',0.2,1.95),('S1',0.15,1.62),('S2',0.1,1.25)]
def seg_t(p,a,b):
    ab=b-a; return ((p-a)@ab)/(ab@ab)
def segdist(p,a,b):
    u=np.clip(seg_t(p,a,b),0,1); return np.linalg.norm(p-(a+u[:,None]*(b-a)),axis=1)
def classify(P):
    n=len(P); out=np.full(n,-1)
    x,y,z=P[:,0],P[:,1],P[:,2]; s=np.where(x>=0,1.0,-1.0); ax=np.abs(x)
    Pm=P*np.stack([s,np.ones(n),np.ones(n)],1)    # mirror everything to the left side
    # ---------- trunk ----------
    phi=np.arctan2(ax,z-0.3); w=(1-np.cos(phi))/2
    lab=np.full(n,-1)
    for name,f,b in TRUNK:
        top=f+(b-f)*w
        lab=np.where(y<top,IX[name],lab)
    head=(y>6.95)|((y>6.75)&(z<0.35))
    occ=head&(z<0.45-0.6*(y-7.0))
    lab=np.where(head,-1,lab); lab=np.where(occ,IX['C2'],lab)
    out=lab
    # ---------- arm ----------
    sh,el,hd=J['joint-l-shoulder'],J['joint-l-elbow'],J['joint-l-hand']
    t1=seg_t(Pm,sh,el); d_arm=np.minimum(segdist(Pm,sh,el),segdist(Pm,el,hd+(hd-el)*0.6))
    arm=(ax>1.25)&(y>0.6)&((d_arm<0.95)|((t1>1.2)&(d_arm<1.4)))&(t1>0.08)
    axis1=(el-sh)/np.linalg.norm(el-sh)
    lat=np.array([-axis1[1],axis1[0],0.0]);   # up-out perpendicular in the coronal plane
    if lat[1]<0: lat=-lat
    r=Pm-sh; r=r-(r@axis1)[:,None]*axis1; r/=np.maximum(np.linalg.norm(r,axis=1,keepdims=True),1e-9)
    upper=t1<0.97
    ua=np.where(r@lat>-0.62,IX['C5'],IX['T2'])
    # forearm and hand: radial direction from the thumb
    th,li=J['joint-l-finger-1-1'],J['joint-l-finger-5-1']; f31,f34=J['joint-l-finger-3-1'],J['joint-l-finger-3-4']
    axis2=(hd-el)/np.linalg.norm(hd-el)
    R=th-li; R=R-(R@axis2)*axis2; R/=np.linalg.norm(R)
    D=np.cross(axis2,R)
    q=Pm-el; t2=(q@(hd-el))/((hd-el)@(hd-el)); q=q-(q@axis2)[:,None]*axis2; q/=np.maximum(np.linalg.norm(q,axis=1,keepdims=True),1e-9)
    ur=q@R; ud=q@D
    fa=np.where(ur>0.3,IX['C6'],np.where(ur<-0.3,np.where(t2<0.4,IX['T1'],IX['C8']),
        np.where(ud>0,IX['C7'],np.where(ur>=0,IX['C6'],np.where(t2<0.45,IX['T1'],IX['C8'])))))
    fd=(f34-f31)/np.linalg.norm(f34-f31); RR=th-li; RR=RR-(RR@fd)*fd
    fh=((Pm-li)@RR)/(RR@RR)
    hand=t2>1.0
    hl=np.where(fh>0.55,IX['C6'],np.where(fh<0.18,IX['C8'],IX['C7']))
    armlab=np.where(upper,ua,np.where(hand,hl,fa))
    out=np.where(arm,armlab,out)
    # ---------- leg ----------
    hp,kn,an=J['joint-l-upper-leg'],J['joint-l-knee'],J['joint-l-ankle']
    zf=np.clip((z+0.3)/0.9,0,1)
    ing=0.55+(np.clip(ax,0,1.9)-0.3)*0.85
    legtop=-0.25+(ing+0.25)*zf
    leg=(y<legtop)&(ax>0.18)&(ax<2.9)&~arm
    # thigh
    u=(hp[1]-y)/(hp[1]-kn[1]); axx=hp[0]+(kn[0]-hp[0])*np.clip(u,0,1); axz=hp[2]+(kn[2]-hp[2])*np.clip(u,0,1)
    th_=np.degrees(np.arctan2(ax-axx,z-axz))     # 0 front, +90 lateral, -90 medial
    b=u+0.28*np.sin(np.radians(th_))
    thigh=np.where(np.abs(th_)>150,IX['S2'],
          np.where(b<0.1,IX['L1'],np.where(b<0.52,IX['L2'],np.where(b<0.98,IX['L3'],IX['L4']))))
    # lower leg
    u2=(kn[1]-y)/(kn[1]-an[1]); lx=kn[0]+(an[0]-kn[0])*np.clip(u2,0,1); lz=kn[2]+(an[2]-kn[2])*np.clip(u2,0,1)
    t3=np.degrees(np.arctan2(ax-lx,z-lz))
    shin=np.where(np.abs(t3)>150,np.where(u2<0.5,IX['S2'],IX['S1']),
         np.where(t3<5-25*np.clip(u2,0,1),IX['L4'],np.where((t3>95)&(u2+(t3-95)/150>0.6),IX['S1'],IX['L5'])))
    # foot
    foot=y<an[1]+0.15
    fm=(ax-1.62)/(2.55-1.62)           # 0 medial border, 1 lateral border
    heel=z<0.45
    fl=np.where(heel|(fm>0.78),IX['S1'],np.where(fm<0.15,IX['L4'],IX['L5']))
    fl=np.where((y<-8.05)&(fm>0.45),IX['S1'],fl)
    leglab=np.where(foot,fl,np.where(y>kn[1]+0.05+0.3*np.sin(np.radians(th_)),thigh,shin))
    out=np.where(leg,leglab,out)
    # ---------- saddle ----------
    A=np.array([0,0.05,-0.22]); dA=np.linalg.norm(P-A,axis=1)
    sad=(z<0.35)&(y<1.1)
    out=np.where(sad&(dA<0.95)&((~leg)|(dA<0.75)),IX['S3'],out)
    out=np.where(sad&(dA<0.55),IX['S4'],out)
    out=np.where(sad&(dA<0.28),IX['S5'],out)
    # front of the crotch: L1
    out=np.where((~leg)&(ax<0.6)&(y<0.75)&(z>0.35),IX['L1'],out)
    return out
