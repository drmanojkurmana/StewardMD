# Materials and fit fixes on the built person. -- name skin outname
import bpy,os,sys,math,numpy as np
from bl_ext.user_default.mpfb.services.locationservice import LocationService as LS
a=sys.argv[sys.argv.index('--')+1:]; W=os.environ['W']; D=LS.get_user_data(); O=bpy.data.objects
def tex(o): 
    for n in o.active_material.node_tree.nodes:
        if n.type=='TEX_IMAGE' and n.image and not any(k in n.image.name.lower() for k in ('normal','bump','spec','_n.')): return n.image
def flat(o,img,col=(1,1,1),rough=.6,alpha=False,mul=None,spec=.3):
    m=bpy.data.materials.new(o.name+'_m'); m.use_nodes=True; t=m.node_tree; b=t.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=rough; b.inputs['Specular IOR Level'].default_value=spec
    if img is None: b.inputs['Base Color'].default_value=(*col,1)
    else:
        i=t.nodes.new('ShaderNodeTexImage'); i.image=img; t.links.new(i.outputs[0],b.inputs['Base Color'])
        if alpha: t.links.new(i.outputs[1],b.inputs['Alpha']); m.surface_render_method='DITHERED'
    o.data.materials.clear(); o.data.materials.append(m); return m
def pix(img,fn):
    n=np.empty(len(img.pixels),dtype=np.float32); img.pixels.foreach_get(n); n=n.reshape(-1,4); n[:,:3]=np.clip(fn(n[:,:3]),0,1); f=os.path.join(W,'out',img.name+'.png'); q=bpy.data.images.new(img.name+'_x',img.size[0],img.size[1],alpha=True); q.pixels.foreach_set(n.ravel()); q.filepath_raw=f; q.file_format='PNG'; q.save(); r=bpy.data.images.load(f,check_existing=False); r.pack(); return r
import glob
s=[f for f in glob.glob(os.path.join(D,'skins',a[1],'*')) if f.lower().endswith(('.png','.jpg','.jpeg')) and not any(k in f.lower() for k in ('normal','bump','spec','sss','thumb','rough'))]; s.sort(key=lambda f:-os.path.getsize(f)); print('SKIN',[os.path.basename(x) for x in s])
img=bpy.data.images.load(s[0]).copy(); img.name='skin'; print('size',img.size[:])
body=O['body']; flat(body,img,rough=.55,spec=.35)
# hair: near black with grey strands; brows thick and dark
def grey(n): l=n.mean(1,keepdims=True); return l*np.array([.50,.47,.45])+np.clip((l-.32)*1.3,0,.5)*.5
h=tex(O['hair']).copy(); h.name='hair'; h=pix(h,grey); flat(O['hair'],h,rough=.5,alpha=True)
e=tex(O['eyes']).copy(); e.name='eyes_tex'
def iris(n):
    red=(np.clip((n[:,:1]-np.maximum(n[:,1:2],n[:,2:3])-.10)*6,0,1))*(n[:,2:3]<.30); v=n[:,:1]; b=np.concatenate([v*1.05,v*.60+n[:,1:2]*.5,v*.30],1); dark=(n.max(1,keepdims=True)<.12); return np.where(dark,n*.5,n*(1-red)+np.clip(b,0,1)*red)
e=pix(e,iris); flat(O['eyes'],e,rough=.25)
flat(O['top'],None,(.30,.47,.52),.9); flat(O['legs'],None,(.52,.60,.62),.9)
# shirt worn loose over the trousers: push the lower half out along the normals, then smooth
t=O['top']; me=t.data; zs=[ (t.matrix_world@v.co).z for v in me.vertices]; lo,hi=min(zs),max(zs)
nb=[v.normal.copy() for v in me.vertices]
for v,z,n in zip(me.vertices,zs,nb):
    k=max(0,1-(z-lo)/((hi-lo)*.55)); sc=t.matrix_world.to_scale()[0]; v.co+=n*(((.014 if a[0]=='woman' else .006)+.024*k)/sc); 
    if k>.72: v.co.z-=.05*(k-.72)/.28/sc
for o in (t,O['legs']): 
    m=o.modifiers.new('s','SUBSURF'); m.levels=m.render_levels=1
    for p in o.data.polygons: p.use_smooth=True
bpy.ops.wm.save_as_mainfile(filepath=f'{W}/out/{a[2]}.blend')
