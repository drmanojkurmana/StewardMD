import os, sys
import numpy as np
V=[];g=None;G={}
for line in open(os.path.join(os.environ['DERM_ANNY'],'anny/data/mpfb2/3dobjs/base.obj')):
    if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
    elif line.startswith('g '): g=line.split()[1]
    elif line.startswith('f ') and g.startswith('joint'):
        for p in line.split()[1:]: G.setdefault(g,set()).add(int(p.split('/')[0])-1)
import sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import morph; V=morph.male(np.array(V))
J={k:V[list(v)].mean(0) for k,v in G.items()}
import json; json.dump({k:v.round(3).tolist() for k,v in J.items()},open(os.path.join(os.environ.get('DERM_WORK','/tmp/derm'),'joints.json'),'w'))
for k in sorted(J):
    if 'finger' in k or 'toe' in k or k.startswith('joint-r'): continue
    print(k, J[k].round(2))
