import os, sys
import numpy as np
Z=np.load(os.path.join(os.environ['DERM_MH'],'makehuman/data/targets.npz'))
def tgt(name,n):
    d=np.zeros((n,3)); i=Z[f'targets/{name}.index'].astype(int); d[i]=Z[f'targets/{name}.vector']*1e-3; return d
def male(V):
    n=len(V); D=np.zeros_like(V)
    for e in ['african','asian','caucasian']: D+=tgt(f'macrodetails/{e}-male-young',n)/3
    D+=tgt('macrodetails/universal-male-young-averagemuscle-averageweight',n)
    return V+D
