#!/usr/bin/env python3
"""Fit one tissue colour per region to the real endoscopy frames in assets/endolab, for TISSUE in endolab-gl.js.

The 3D view shows light as 1 - exp(-colour * light), then the display gamma. Undoing both on real pixels of five brightness
bands gives the colour that explains all of them. Prints red, green and blue with red set to 1.
Usage, from the repository root:  python3 scripts/endolab-tissue-fit.py
"""
import glob

import numpy as np
from PIL import Image

A="assets/endolab/";np.seterr(all="ignore")
def fit(files):
    P=[]
    for f in files:
        im=np.asarray(Image.open(f).convert("RGB").resize((160,160),3)).astype(float)/255
        yy,xx=np.mgrid[0:160,0:160];P.append(im[(abs(xx-79.5)+abs(yy-79.5)<120)])
    q=np.concatenate(P);L=(q*[.299,.587,.114]).sum(1);r=[]
    for a in (.25,.35,.45,.55,.65):
        k=q[(L>a)&(L<a+.1)&(q.max(1)<.985)]
        if len(k)<300: continue
        x=-np.log(1-np.clip(np.median(k,0),0,.985)**2.2);r.append(x/x[0])
    m=np.mean(r,0)**(1/2.2);return m
r=lambda p,a,b,s=2:[A+"%s-%03d.jpg"%(p,i) for i in range(a,b+1,s)]
g=lambda p,s=1:sorted(glob.glob(A+p))[::s]
for n,f in {"rectum":r("rc",220,262),"sigmoid":r("rc",135,219),"descending":r("rc",101,134),"splenic":r("rc",98,100,1),"transverse":r("rc",56,97),"hepatic":r("rc",41,55),"ascending":r("rc",20,40),"caecum ph":g("ph-caecum-*"),"oesoph":r("og",0,112),"zline ph":g("atlas-z-line-*"),"stomach":r("og",160,238),"antrum/pyl":g("atlas-pylorus-*"),"bulb":r("og",317,332),"d2":r("og",239,272),"retro":g("atlas-retroflex-stomach-*"),"polyps":g("atlas-polyps-*",2),"throat AI":r("og",273,290)}.items():
    print("%-12s"%n,fit(f).round(3))
