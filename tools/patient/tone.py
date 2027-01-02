# The legs of the MakeHuman skins are redder than the arms: gives them the arms' tone. -- skin.png out.png (run on *_l.blend)
import bpy,sys,numpy as np
src,out=sys.argv[-2:]; o=bpy.data.objects['body']; im=bpy.data.images.load(src); S=im.size[0]; A=np.empty(S*S*4,np.float32); im.pixels.foreach_get(A); A=A.reshape(S,S,4)
dg=bpy.context.evaluated_depsgraph_get()
def mixed(o):
    ks=o.data.shape_keys.key_blocks if o.data.shape_keys else None; n=len(o.data.vertices); g=lambda k:(lambda a:(k.data.foreach_get('co',a),a)[1])(np.empty(n*3))
    if ks: m=g(ks[0]).copy(); [m.__iadd__((g(k)-g(k.relative_key))*k.value) for k in list(ks)[1:] if k.value]
    else: m=np.empty(n*3); o.data.vertices.foreach_get('co',m)
    M=np.array(o.matrix_world); return m.reshape(-1,3)@M[:3,:3].T+M[:3,3]
v=mixed(o); vis={g.index for g in o.vertex_groups if g.name=='body'}; ok=np.array([any(g.group in vis for g in q.groups) for q in o.data.vertices]); h=v[ok,2].max()
o.data.calc_loop_triangles(); uv=np.empty(len(o.data.loops)*2,np.float32); o.data.uv_layers.active.data.foreach_get('uv',uv); uv=uv.reshape(-1,2)
arm=np.zeros((S,S),bool); leg=np.zeros((S,S),np.float32); zz=np.zeros((S,S),np.float32); ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
for t in o.data.loop_triangles:
    q=v[list(t.vertices)]
    if not ok[list(t.vertices)].all(): continue
    low=q[:,2].min()<h*.62 and abs(q[:,0]).max()<h*.17; ar=abs(q[:,0]).min()>h*.17 and q[:,2].min()>h*.5
    if not (low or ar): continue
    T=uv[list(t.loops)]*S; x0,y0=np.floor(T.min(0)).astype(int)-1; x1,y1=np.ceil(T.max(0)).astype(int)+1; Y,X=np.mgrid[max(y0,0):min(y1+1,S),max(x0,0):min(x1+1,S)]
    d=(T[1,1]-T[2,1])*(T[0,0]-T[2,0])+(T[2,0]-T[1,0])*(T[0,1]-T[2,1])
    if abs(d)<1e-9: continue
    a=((T[1,1]-T[2,1])*(X+.5-T[2,0])+(T[2,0]-T[1,0])*(Y+.5-T[2,1]))/d; b=((T[2,1]-T[0,1])*(X+.5-T[2,0])+(T[0,0]-T[2,0])*(Y+.5-T[2,1]))/d; c=1-a-b; m=(a>-.15)&(b>-.15)&(c>-.15)
    if ar: arm[Y[m],X[m]]=True
    else: z=a*q[0,2]+b*q[1,2]+c*q[2,2]; leg[Y[m],X[m]]=1-ss(h*.50,h*.60,z[m]); zz[Y[m],X[m]]=z[m]
lin=lambda s:np.where(s<=.04045,s/12.92,((s+.055)/1.055)**2.4); srgb=lambda l:np.where(l<=.0031308,l*12.92,1.055*np.clip(l,0,None)**(1/2.4)-.055)
L=lin(A[:,:,:3]); goal=np.median(L[arm],0); on=leg>0; edges=np.array([0,.06,.12,.25,.37,.5,.61])*h; mid=(edges[1:]+edges[:-1])/2
K=np.array([goal/np.median(L[on&(zz>=a)&(zz<b)],0) for a,b in zip(edges[:-1],edges[1:])]); print('LEG GAIN',K.round(2).tolist()) # foot to thigh, band by band
G=np.stack([np.interp(zz,mid,K[:,c]) for c in range(3)],2); L=L*(1+(G-1)*leg[...,None]); A[:,:,:3]=srgb(np.clip(L,0,1))
n=bpy.data.images.new('t',S,S); n.pixels.foreach_set(A.ravel()); n.filepath_raw=out; n.file_format='PNG'; n.save()
