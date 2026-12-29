import numpy as np, os, json, re, sys
R='/home/claude/ict-vgl/ict-facekit/FaceXModel/'
def obj(p,faces=False):
    V=[];T=[];F=[];FT=[]
    for l in open(p):
        if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
        elif faces and l.startswith('vt '): T.append([float(x) for x in l.split()[1:3]])
        elif faces and l.startswith('f '):
            a=[x.split('/') for x in l.split()[1:]]; F.append([int(x[0])-1 for x in a]); FT.append([int(x[1])-1 for x in a])
    V=np.array(V,np.float32)
    return (V,np.array(T,np.float32),F,FT) if faces else V
if __name__=='__main__':
    V,T,F,FT=obj(R+'generic_neutral_mesh.obj',True)
    js=json.load(open(R+'vertex_indices.json')); 
    ex=sorted(f[:-4] for f in os.listdir(R) if f.endswith('.obj') and not f.startswith('identity') and f!='generic_neutral_mesh.obj')
    ids=sorted(f[:-4] for f in os.listdir(R) if f.startswith('identity'))
    from multiprocessing import Pool
    with Pool(4) as p: E=p.map(obj,[R+x+'.obj' for x in ex]); I=p.map(obj,[R+x+'.obj' for x in ids])
    np.savez('ict.npz',V=V,T=T,E=np.array(E)-V,I=np.array(I)-V,ex=ex,ids=ids,F=np.array([f+[-1]*(4-len(f)) for f in F]),FT=np.array([f+[-1]*(4-len(f)) for f in FT]))
    print(V.shape,T.shape,len(F),len(ids),set(len(f) for f in F),{k:(len(v) if hasattr(v,'__len__') else v) for k,v in js.items()})
    for n,a,b in [('face',0,9409),('head',9409,11248),('mouth',11248,13294),('sockL',13294,13678),('gums',14062,17039),('teeth',17039,21451),('eyeL',21451,23021),('eyeR',23021,24591),('scleraL',21451,22221),('irisL',22221,23021),('lash',25351,26035)]:
        print(n,V[a:b].min(0).round(2),V[a:b].max(0).round(2))
    for k,e in zip(ex,E): d=np.abs(e-V).max(1); print(k,(d>1e-4).sum(),(d[:9409]>1e-4).sum(),round(float(d.max()),2),end='; ')
