import os, sys
import numpy as np, sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
def load(path):
    V=[];F=[];g=None
    for line in open(path):
        if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('g '): g=line.split()[1]
        elif line.startswith('f ') and g=='body':
            idx=[int(p.split('/')[0])-1 for p in line.split()[1:]]
            for i in range(1,len(idx)-1): F.append([idx[0],idx[i],idx[i+1]])
    import morph
    return morph.male(np.array(V)),np.array(F)
if __name__=='__main__':
    V,F=load(os.path.join(os.environ['DERM_ANNY'],'anny/data/mpfb2/3dobjs/base.obj'))
    used=np.unique(F); P=V[used]
    print(len(F),P.min(0),P.max(0))
    # widest x at various heights
    for y in np.linspace(P[:,1].min(),P[:,1].max(),12):
        s=P[np.abs(P[:,1]-y)<0.2]; print(round(y,2), s[:,0].min().round(2) if len(s) else None, s[:,0].max().round(2) if len(s) else None)
