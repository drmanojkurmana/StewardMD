# which standpoints light a whole room for someone who walks anywhere in it: python3 solve.py <place> <floor z> <walk x0 x1 y0 y1> <max standpoints>
import sys, json, math, time, bpy; sys.path.insert(0,'/home/user/roam'); from geo import *; from mathutils import Vector; from mathutils.bvhtree import BVHTree
name=sys.argv[1]; fz=float(sys.argv[2]); x0,x1,y0,y1=map(float,sys.argv[3:7]); MX=int(sys.argv[7]); HF=float(sys.argv[8]) if len(sys.argv)>8 else 80; EYE=1.62; t0=time.time()
P,T,I,H,_,_=load(f'/home/user/pl/{name}/geo.bin'); t=P[I]; big=(np.abs(t[...,:2]).max((1,2))<70); I=I[big]; V=[Vector(p) for p in P]; B=BVHTree.FromPolygons(V,[tuple(map(int,q)) for q in I],epsilon=0)
s=samples(P,I[(t[big][:,:,0].min(1)<x1+1)&(t[big][:,:,0].max(1)>x0-1)&(t[big][:,:,1].min(1)<y1+1)&(t[big][:,:,1].max(1)>y0-1)],.05)
C=.05; GH=name.startswith('gh'); q=s[(s[:,2]>fz+.12)&(s[:,2]<fz+1.75)];  nx,ny=int((x1-x0)/C)+1,int((y1-y0)/C)+1; occ=np.zeros((ny,nx),bool); a=((q[:,0]-x0)/C).round().astype(int); b=((q[:,1]-y0)/C).round().astype(int); k=(a>=0)&(a<nx)&(b>=0)&(b<ny); occ[b[k],a[k]]=1
HT=None
if GH:   # out of doors the ground has steps: the height of every spot, and no way up anything taller than a stair
    from scipy import ndimage as ni; z=P[I]; m=(z[:,:,2].min(1)<3)&(z[:,:,0].max(1)>x0-1)&(z[:,:,0].min(1)<x1+1)&(z[:,:,1].max(1)>y0-1)&(z[:,:,1].min(1)<y1+1); s=samples(P,I[m],.035); a=((s[:,0]-x0)/C).round().astype(int); b=((s[:,1]-y0)/C).round().astype(int); k=(a>=0)&(a<nx)&(b>=0)&(b<ny); s,a,b=s[k],a[k],b[k]; HT=np.full((ny,nx),-.05); lo=s[:,2]<1.12; np.maximum.at(HT,(b[lo],a[lo]),s[lo,2]); HT=ni.grey_closing(ni.median_filter(HT,3),7); occ=(ni.maximum_filter(HT,3)-ni.minimum_filter(HT,3))>.27; up=(s[:,2]>HT[b,a]+.30)&(s[:,2]<HT[b,a]+1.8); n_=np.zeros((ny,nx),int); np.add.at(n_,(b[up],a[up]),1); occ|=n_>0
R=int(.24/C); g=np.zeros_like(occ); 
for dy in range(-R,R+1):
    for dx in range(-R,R+1):
        if dx*dx+dy*dy<=R*R: g|=np.roll(np.roll(occ,dy,0),dx,1)
free=~g; free[:R]=free[-R:]=False; free[:,:R]=free[:,-R:]=False
from collections import deque
def flood(sx,sy):
    i,j=int((sy-y0)/C),int((sx-x0)/C); seen=np.zeros_like(free); D=deque([(i,j)]); seen[i,j]=1
    while D:
        a,b=D.popleft()
        for u,v in ((a+1,b),(a-1,b),(a,b+1),(a,b-1)):
            if 0<=u<ny and 0<=v<nx and free[u,v] and not seen[u,v]: seen[u,v]=1; D.append((u,v))
    return seen
SX_,SY_=(0,0) if GH else (1.7,-3.5) if 'wing' not in name else (0,4); W=flood(SX_,SY_); np.save(f'/home/user/roam/{name}_walk.npy',W); HT is not None and np.save(f'/home/user/roam/{name}_h.npy',HT); hz=lambda i,j: fz if HT is None else HT[i,j]
print('walkable m2',round(W.sum()*C*C,1),flush=True)
rng=np.random.default_rng(3); ij=np.argwhere(W); eyes=ij[rng.choice(len(ij),min(140,len(ij)),False)]; pts=[];
for i,j in eyes:
    e=Vector((x0+j*C,y0+i*C,hz(i,j)+EYE))
    for _ in range(60):
        th=rng.uniform(0,2*math.pi); ph=rng.uniform(-.62,.42); d=Vector((math.cos(th)*math.cos(ph),math.sin(th)*math.cos(ph),math.sin(ph))); h=B.ray_cast(e,d,60 if GH else 40)
        if h[0]: pts.append((*h[0],*h[1],*e))
Q=np.array(pts); print('points',len(Q),round(time.time()-t0),flush=True)
cand=[]; step=int((2.2 if GH else .55 if 'wing' not in name else .9)/C)
for i in range(0,ny,step):
    for j in range(0,nx,step):
        if W[i,j]: [cand.append((x0+j*C,y0+i*C,hz(i,j)+z)) for z in ((1.9,) if GH else (1.62,2.2) if 'wing' not in name else (1.7,))]
f=1/math.tan(math.radians(HF/2)); cover=[]; views=[]
for c in cand:
    c=np.array(c); d=Q[:,:3]-c; L=np.linalg.norm(d,axis=1); cosi=np.abs((d*Q[:,3:6]).sum(1))/L; vis=np.zeros(len(Q),bool); o=Vector(c)
    for n in np.where((cosi>.10)&(L>.35))[0]:
        h=B.ray_cast(o,Vector(d[n]/L[n]),L[n]+.1); vis[n]=h[0] is not None and h[3]>L[n]-.03
    near=np.linalg.norm(Q[:,6:9]-Q[:,:3],axis=1); qual=np.clip(near/L*1.6,0,1)*np.clip(cosi/.35,.2,1)   # how sharp it looks compared with standing there
    for yaw in range(0,360,30):
        for pit in ((-4,) if GH else (-16,)):
            y_,p_=math.radians(yaw),math.radians(pit); F=np.array([math.cos(y_)*math.cos(p_),math.sin(y_)*math.cos(p_),math.sin(p_)]); Rr=np.array([math.sin(y_),-math.cos(y_),0]); U=np.cross(Rr,F); zf=d@F; ok=(zf>.05)&(np.abs(d@Rr)*f<zf*.95)&(np.abs(d@U)*f<zf*.95); cover.append(np.where(ok&vis,qual,0)); views.append((tuple(c),tuple(c+F*3)))
cover=np.array(cover,np.float32); print('views',len(cover),round(time.time()-t0),flush=True)
best=np.zeros(len(Q),np.float32); out={}
for n in range(MX):
    gain=np.maximum(cover-best,0).sum(1)+.5*((cover>0)&(best==0)).sum(1); i=int(gain.argmax()); best=np.maximum(best,cover[i]); p,t_=views[i]; out[f'x{n}']=[[round(float(v),3) for v in p],[round(float(v),3) for v in t_]]; print(n,[round(float(v),2) for v in p],round(math.degrees(math.atan2(t_[1]-p[1],t_[0]-p[0]))),'seen',round(float((best>0).mean()),3),'sharp',round(float(best.mean()),3),flush=True)
json.dump(out,open(f'/home/user/roam/{name[:-2]}.json','w'))
