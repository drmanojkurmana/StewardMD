"""Makes the shared shapes (morphs-1.bin) and each person's head (<who>-1.bin) from ICT-FaceKit Light (MIT)."""
import numpy as np, json, sys, os
d=np.load('ict.npz'); V=d['V'];I=d['I'];E=d['E'];F=d['F'];FT=d['FT'];T=d['T'];ex=list(d['ex'])
OUT=sys.argv[1] if len(sys.argv)>1 else 'out'; os.makedirs(OUT,exist_ok=True)
NS=14062
def w(s,sc=.9):
    r=np.random.RandomState(s).normal(size=100)*sc; r[40:]*=.6; return r
PEOPLE={ # made-up people: mixes of random points in the model's space, nobody's scan
 'arjun': .72*w(12)+.55*w(5)+.12*w(9), 'meera': .62*w(7)+.32*w(8)+.38*w(5), 'raghav': .95*w(5)+.25*w(13)}
parts={'skin':(0,14034),'gums':(14034,17006),'teeth':(17006,21496),'lac':(24692,25018),'occ':(25048,25304)}
keep=np.r_[0:NS,14062:21451,24591:24999,25047:25351]; remap=np.full(len(V),-1); remap[keep]=np.arange(len(keep))
def pack(path,head,arrs):
    off=0; blobs=[]; idx={}
    for k,a in arrs.items():
        b=a.tobytes(); pad=(-len(b))%4; idx[k]=[a.dtype.str[1:],off,a.size]; blobs+= [b,b'\0'*pad]; off+=len(b)+pad
    head=dict(head,a=idx); h=json.dumps(head,separators=(',',':')).encode(); h+=b' '*((-len(h))%4)
    open(path,'wb').write(np.array([0x4c464331,len(h)],np.uint32).tobytes()+h+b''.join(blobs)); print(path,os.path.getsize(path))
use=[e for e in ex if not e.startswith('Pupil') and e not in('mouthRollLower','mouthRollUpper','jawForward','cheekRaiser_L','cheekRaiser_R')]
A={};pi=[];pu=[];pr={}
n=0
for k,(a,b) in parts.items():
    f=F[a:b]; t=FT[a:b]; g=np.where(f>=0,remap[f],0xffff).astype(np.uint16); u=np.where(t[...,None]>=0,T[t],0)
    if k=='skin': u=u.copy(); 
    pi.append(g.ravel()); pu.append((np.clip(u%1.0000001 if k!='skin' else u*[.5,1],0,1)*65535).round().astype(np.uint16).reshape(-1)); pr[k]=[n,b-a]; n+=b-a
A['face']=np.concatenate(pi); A['uv']=np.concatenate(pu)
M=[];mi=[];md=[];o=0
for e in use:
    D=E[ex.index(e)][keep]; m=np.abs(D).max(1); s=np.nonzero(m>.0025)[0]; sc=float(np.abs(D).max())/32767
    M.append([e,o,len(s),sc]); mi.append(s.astype(np.uint16)); md.append((D[s]/sc).round().astype(np.int16)); o+=len(s)
A['mi']=np.concatenate(mi); A['md']=np.concatenate(md).reshape(-1)
# lid edges: the wet inner ring and the ring the lashes grow from, each as an upper and a lower line from the inner to the outer corner
from collections import defaultdict
def lids():
    va=defaultdict(set)
    for f in F[:11144]:
        for i in range(4): va[int(f[i])].add(int(f[(i+1)%4])); va[int(f[(i+1)%4])].add(int(f[i]))
    out={}
    for nm,(a,b) in {'L':(13226,13630),'R':(13630,14034)}.items():
        sock={int(x) for x in F[a:b].ravel()}; cur=[v for v in va if v in sock]; seen=set(cur); rings=[cur]
        for r in range(5):
            n=[]
            for v in cur:
                for k in va[v]:
                    if k not in seen: seen.add(k); n.append(k)
            rings.append(n); cur=n
        o=[]
        for r in rings:
            Q=V[r]; ax=np.abs(Q[:,0]); i=r[int(ax.argmin())]; e=r[int(ax.argmax())]; X=np.abs(V[:,0]); line=lambda v:(V[i][1]+(V[e][1]-V[i][1])*(X[v]-X[i])/(X[e]-X[i]))
            up=sorted([v for v in r if v in(i,e) or V[v][1]>line(v)],key=lambda v:X[v]); lo=sorted([v for v in r if v in(i,e) or V[v][1]<=line(v)],key=lambda v:X[v]); o.append([up,lo])
        out[nm]=o
    return out
LID=lids()
def sphere(P):
    B=np.c_[2*P,np.ones(len(P))]; x=np.linalg.lstsq(B,(P**2).sum(1),rcond=None)[0]; return x[:3],float(np.sqrt(x[3]+(x[:3]**2).sum()))
pack(OUT+'/morphs-1.bin',{'lids':LID,'nv':len(keep),'ns':NS,'parts':pr,'morphs':M,'ranges':{'gums':[int(remap[14062]),int(remap[17038])+1],'teeth':[int(remap[17039]),int(remap[21450])+1],'lac':[int(remap[24591]),int(remap[24998])+1],'occ':[int(remap[25047]),int(remap[25350])+1]}},A)
for who,ww in PEOPLE.items():
    P=V+np.tensordot(ww,I,1); eyes={}
    for s,(a,b) in {'L':(21451,22221),'R':(23021,23791)}.items():
        c,r=sphere(P[a:b]); res=np.linalg.norm(P[a:b]-c,axis=1); G=V[a:b]; q0=P[a:b]-c; an=np.degrees(np.arccos(np.clip(q0[:,2]/np.linalg.norm(q0,axis=1),-1,1))); rf=float(np.median(np.linalg.norm(q0,axis=1)[(an>30)&(an<60)])); eyes[s]=[*map(float,c),rf,float(np.linalg.norm(q0,axis=1)[an<4].mean())]; print('front',eyes[s]); 
        ir=P[a+770:b+800]; print(who,s,np.round(c,2),round(r,3),'resid',res.min().round(2),res.max().round(2),'front z',P[a:b][:,2].max().round(2))
    q=20/32767; assert np.abs(P[keep]).max()<20
    pack(f'{OUT}/{who}-1.bin',{'who':who,'eyes':eyes,'q':q},{'pos':(P[keep]/q).round().astype(np.int16).reshape(-1)})
    np.savez(f'{who}.npz',P=P,eyes=np.array([eyes['R'],eyes['L']]))
