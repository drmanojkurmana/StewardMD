import json, numpy as np
def load(p):
    b=open(p,'rb').read(); n=int.from_bytes(b[:4],'little'); H=json.loads(b[4:4+n]); o=4+n
    P=np.frombuffer(b,np.float32,H['nv']*3,o+H['pos']).reshape(-1,3).astype(float); T=np.frombuffer(b,np.uint8,H['nv'],o+H['tol']); I=np.frombuffer(b,np.uint32,H['ni'],o+H['idx']).reshape(-1,3)
    return P,T,I,H,b,o
def samples(P,I,step=.03,cap=400):
    t=P[I]; e1=t[:,1]-t[:,0]; e2=t[:,2]-t[:,0]; L=np.maximum(np.linalg.norm(e1,axis=1),np.maximum(np.linalg.norm(e2,axis=1),np.linalg.norm(e2-e1,axis=1))); out=[]
    n=np.clip(np.ceil(L/step),1,cap).astype(int)
    for k in np.unique(n):
        q=np.where(n==k)[0]; u=[(i/k,j/k) for i in range(k+1) for j in range(k+1-i)]; u=np.array(u)
        for c in range(0,len(q),max(1,2000000//len(u))):
            z=q[c:c+max(1,2000000//len(u))]; out.append((t[z,0][:,None]+u[None,:,:1]*e1[z][:,None]+u[None,:,1:]*e2[z][:,None]).reshape(-1,3))
    return np.concatenate(out)
