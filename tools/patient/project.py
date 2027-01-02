# Wraps a painted straight-on face on to the head texture. -- painted.png flat.png out.png  (run on the *_l.blend)
import bpy,os,sys,numpy as np
painted,flat,out=sys.argv[-3:]; HAIR=.55; O=bpy.data.objects; dg=None
def img(p,n=1024):
    i=bpy.data.images.load(p); 
    if i.size[0]!=n: i.scale(n,n)
    a=np.empty(n*n*4,np.float32); i.pixels.foreach_get(a); return a.reshape(n,n,4)[:,:,:3]      # row 0 is the bottom
lin=lambda s: np.where(s<=.04045,s/12.92,((s+.055)/1.055)**2.4); srgb=lambda l: np.where(l<=.0031308,l*12.92,1.055*np.clip(l,0,None)**(1/2.4)-.055)
def dedark(a): # pixel values as stored for an sRGB file are display values
    return a
P=lin(img(painted)); F=lin(img(flat)); N=1024
eye=O['eyes']; ez=sum((eye.matrix_world@v.co).z for v in eye.data.vertices)/len(eye.data.vertices); cz=ez-.02; sc=.32
def verts(o):
    ks=o.data.shape_keys; n=len(o.data.vertices); a=np.empty(n*3)
    if ks:
        b=np.empty(n*3); ks.key_blocks[0].data.foreach_get('co',b); m=b.copy()
        for k in list(ks.key_blocks)[1:]:
            if k.value: d=np.empty(n*3); k.data.foreach_get('co',d); r=np.empty(n*3); k.relative_key.data.foreach_get('co',r); m+=(d-r)*k.value
        a=m
    else: o.data.vertices.foreach_get('co',a)
    M=np.array(o.matrix_world); return a.reshape(-1,3)@M[:3,:3].T+M[:3,3]
def tris(o): o.data.calc_loop_triangles(); return np.array([t.vertices[:] for t in o.data.loop_triangles]),np.array([t.loops[:] for t in o.data.loop_triangles])
def raster(T,h,w): # T: tri xy in pixels -> yields (tri index, ys, xs, bary)
    for i,t in enumerate(T):
        x0,y0=np.floor(t.min(0)).astype(int); x1,y1=np.ceil(t.max(0)).astype(int); x0,y0=max(x0,0),max(y0,0); x1,y1=min(x1,w-1),min(y1,h-1)
        if x1<x0 or y1<y0: continue
        d=(t[1,1]-t[2,1])*(t[0,0]-t[2,0])+(t[2,0]-t[1,0])*(t[0,1]-t[2,1])
        if abs(d)<1e-9: continue
        Y,X=np.mgrid[y0:y1+1,x0:x1+1]; a=((t[1,1]-t[2,1])*(X-t[2,0])+(t[2,0]-t[1,0])*(Y-t[2,1]))/d; b=((t[2,1]-t[0,1])*(X-t[2,0])+(t[0,0]-t[2,0])*(Y-t[2,1]))/d; c=1-a-b; m=(a>=-.02)&(b>=-.02)&(c>=-.02)
        if m.any(): yield i,Y[m],X[m],a[m],b[m],c[m]
B=O['body']; vb=verts(B); tb,lb=tris(B); vis={g.index for g in B.vertex_groups if g.name=='body'}; ok=np.array([any(g.group in vis for g in v.groups) for v in B.data.vertices]); keep=ok[tb].all(1); tb,lb=tb[keep],lb[keep]
fn=np.cross(vb[tb[:,1]]-vb[tb[:,0]],vb[tb[:,2]]-vb[tb[:,0]]); vn=np.zeros_like(vb); [np.add.at(vn,tb[:,i],fn) for i in range(3)]; vn/=np.linalg.norm(vn,axis=1,keepdims=True)+1e-12
px=lambda v: np.stack([(v[:,0]/sc+.5)*N,((v[:,2]-cz)/sc+.5)*N],1)
Z=np.full((N,N),9.); near=vb[:,2]>cz-.2
def depth(v,t,buf):
    p=px(v)
    for i,Y,X,a,b,c in raster(p[t],N,N):
        d=a*v[t[i,0],1]+b*v[t[i,1],1]+c*v[t[i,2],1]; buf[Y,X]=np.minimum(buf[Y,X],d)
depth(vb,tb[near[tb].all(1)],Z); E=np.full((N,N),9.)
for n in ('eyes','teeth','tongue'): depth(verts(O[n]),tris(O[n])[0],E)
hole=E<Z-1e-4
for _ in range(3): hole=hole|np.roll(hole,1,0)|np.roll(hole,-1,0)|np.roll(hole,1,1)|np.roll(hole,-1,1)
bg=Z>8
for _ in range(7): bg=bg|np.roll(bg,1,0)|np.roll(bg,-1,0)|np.roll(bg,1,1)|np.roll(bg,-1,1)
hole=hole|bg
im=[n.image for n in B.active_material.node_tree.nodes if n.type=='TEX_IMAGE'][0]; S=im.size[0]; base=np.empty(S*S*4,np.float32); im.pixels.foreach_get(base); base=lin(base.reshape(S,S,4)[:,:,:3])
uv=np.empty(len(B.data.loops)*2,np.float32); B.data.uv_layers.active.data.foreach_get('uv',uv); uv=uv.reshape(-1,2)
W=np.zeros((S,S)); C=np.zeros((S,S,3)); R=np.zeros((S,S,3)); H=np.zeros((S,S)); pv=px(vb); top=vb[ok][:,2].max()
def samp(I,x,y): x=np.clip(x,0,N-1.01); y=np.clip(y,0,N-1.01); i,j=x.astype(int),y.astype(int); fx,fy=(x-i)[:,None],(y-j)[:,None]; return I[j,i]*(1-fx)*(1-fy)+I[j,i+1]*fx*(1-fy)+I[j+1,i]*(1-fx)*fy+I[j+1,i+1]*fx*fy
ss=lambda a,b,x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
hd=near[tb].all(1)
for i,Y,X,a,b,c in raster(uv[lb[hd]]*S-.5,S,S):
    t=tb[hd][i]; f=lambda q: a[:,None]*q[t[0]]+b[:,None]*q[t[1]]+c[:,None]*q[t[2]]; p=f(pv); n=f(vn); w3=f(vb); x,y=p[:,0]-.5,p[:,1]-.5; ix=np.clip(x.round().astype(int),0,N-1); iy=np.clip(y.round().astype(int),0,N-1)
    w=ss(.38,.72,-n[:,1])*(w3[:,1]<Z[iy,ix]+.004)*(~hole[iy,ix])*ss(cz-.125,cz-.085,w3[:,2]); C[Y,X]=samp(P,x,y); R[Y,X]=samp(F,x,y); W[Y,X]=w
    # scalp: above the ears and behind the hairline
    back=ss(-.075,-.045,w3[:,1]); H[Y,X]=np.maximum(ss(ez+.075,ez+.095,w3[:,2]),back*ss(ez-.055,ez-.03,w3[:,2]))*ss(.080,.074,np.abs(w3[:,0]))
m=W>.95; k=(base[m].mean(0)+1e-6)/R[m].mean(0); C*=k; gain=C[m].mean(0)/base[m].mean(0); print('GAIN light',k,'skin',gain,'covered',m.mean())
hy=int(px(vb)[ok][:,1].max()); lum=P.mean(2); band=P[hy-75:hy-25,430:594].reshape(-1,3); l=band.mean(1); scalp=band[l<np.percentile(l,35)].mean(0)*k*HAIR; print('scalp',scalp)
rng=np.random.default_rng(3); det=base.mean(2); mean=det[H>.9].mean() if (H>.9).any() else 1; tex=np.clip(det/mean,.55,1.6)[...,None]
fin=base*gain*(1-H[...,None])+H[...,None]*scalp*tex
fin=fin*(1-W[...,None])+C*W[...,None]; fin=srgb(np.clip(fin,0,1)); o=np.ones((S,S,4),np.float32); o[:,:,:3]=fin
n=bpy.data.images.new('skin2',S,S); n.pixels.foreach_set(o.ravel()); n.filepath_raw=out; n.file_format='PNG'; n.save(); print('SAVED')
