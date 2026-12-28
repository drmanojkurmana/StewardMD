# takes one lampless hook out of the garden pictures: the wall on both sides of it is joined
import json,numpy as np
from PIL import Image
B='/home/user/pl/gh-gold_x/'; b=json.load(open(B+'keys.json')); c=[(x,y,z) for x in (1.25,1.31) for y in (1.37,1.60) for z in (3.98,4.33)]
for n in ('x2','x6','x11','x14','x15','x16','x17','x0'):
    k=b['keys'][n]; M=np.linalg.inv(np.array(k['cam'])); P=np.array([M@np.array([*q,1]) for q in c])
    for e in ('.png','_z.png'):
        im=Image.open(B+n+e); a0=np.array(im); A=a0.astype(float); H,W=A.shape[:2]; u=(P[:,0]/-P[:,2]*k['f']*.5+.5)*W; v=(.5-P[:,1]/-P[:,2]*k['f']*.5)*H; m=3 if e=='.png' else 2
        x0,x1,y0,y1=int(u.min())-m,int(u.max())+m+1,int(v.min())-m,int(v.max())+m+1; x0=max(x0,1); x1=min(x1,W-2); w=x1-x0
        if w<=0: continue
        if e=='.png':
            t=np.linspace(0,1,w)[None,:,None]; L=A[y0:y1,x0-4 if x0>4 else 0:x0].mean(1,keepdims=True); R=A[y0:y1,x1:x1+4].mean(1,keepdims=True); A[y0:y1,x0:x1]=L*(1-t)+R*t
        else: A[y0:y1,x0:x1]=A[y0:y1,x0-1:x0]
        Image.fromarray(A.round().astype(a0.dtype)).save(B+n+e)
