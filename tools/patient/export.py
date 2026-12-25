# Bakes the person into a small GLB: one body, separate eyes, ARKit face shapes, skeleton. -- out.glb [texsize] [skin.png] [clothes prefix] [hair: keep the hair mesh]
import bpy,bmesh,os,sys,numpy as np
a=sys.argv[sys.argv.index('--')+1:]; O=bpy.data.objects; out=a[0]; size=int(a[1]) if len(a)>1 else 1024
ctx=bpy.context
if len(a)>2: # painted skin: brows and cropped hair are in the texture, so their meshes go
    im=bpy.data.images.load(a[2]); im.name='skin2'; im.pack()
    for n in O['body'].active_material.node_tree.nodes:
        if n.type=='TEX_IMAGE': n.image=im
    for n in (('brow',) if len(a)>4 else ('hair','brow')): bpy.data.objects.remove(O[n],do_unlink=True) 
def cos(kb): n=np.empty(len(kb.data)*3); kb.data.foreach_get('co',n); return n
KEEP=[]
for n in ('teeth','tongue'):
    m=O[n].active_material; b=[x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED'][0]
    for l in list(m.node_tree.links):
        if l.to_node==b and l.to_socket.name=='Alpha': m.node_tree.links.remove(l)
    b.inputs['Alpha'].default_value=1; b.inputs['Roughness'].default_value=.35; m.surface_render_method='DITHERED'
for o in [x for x in O if x.type=='MESH']:
    sk=o.data.shape_keys
    if sk:
        ks=sk.key_blocks; b=cos(ks[0]); mix=b.copy(); face=[]
        for k in list(ks)[1:]:
            d=cos(k)-cos(k.relative_key)
            if k.name.startswith('$') or not k.name[0].islower(): mix+=d*k.value
            elif np.abs(d).max()>1e-5 and not (o.name=='eyes'): face.append((k.name,d))
        o.shape_key_clear(); o.data.vertices.foreach_set('co',mix); o.shape_key_add(name='Basis',from_mix=False)
        for n,d in face: q=o.shape_key_add(name=n,from_mix=False); q.data.foreach_set('co',mix+d); q.value=0
        if o.name=='tongue':
            c=mix.reshape(-1,3); y0,y1=c[:,1].min(),c[:,1].max(); f=np.clip((y1-c[:,1])/(y1-y0),0,1)[:,None]; f=f*f*(3-2*f); mid=c[:,0].mean()
            for n,dx in (('tongueOut',0),('tongueR',-.012),('tongueL',.012)):
                d=np.zeros_like(c)
                if n=='tongueOut': d[:,1:2]=-.030*f; d[:,2:3]=-.010*f**3
                else: d[:,0:1]=dx*f**2
                if n in o.data.shape_keys.key_blocks: q=o.data.shape_keys.key_blocks[n]
                else: q=o.shape_key_add(name=n,from_mix=False)
                q.data.foreach_set('co',(c+d).ravel()); q.value=0
        KEEP.append((o.name,len(face)))
    # vertices hidden by a mask (helpers, skin under clothes) go away for good
    masks=[(m.vertex_group,m.invert_vertex_group) for m in o.modifiers if m.type=='MASK']
    if masks:
        gi={g.name:g.index for g in o.vertex_groups}; drop=set()
        for n,inv in masks:
            i=gi[n]
            for v in o.data.vertices:
                w=any(g.group==i and g.weight>0 for g in v.groups)
                if w==inv: drop.add(v.index)
        bm=bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm,geom=[bm.verts[i] for i in drop],context='VERTS'); bm.to_mesh(o.data); bm.free()
        for m in [m for m in o.modifiers if m.type=='MASK']: o.modifiers.remove(m)
    bones={b.name for b in O['rig'].data.bones}
    for g in [g for g in o.vertex_groups if g.name not in bones]: o.vertex_groups.remove(g)
    if not o.data.shape_keys:
        ctx.view_layer.objects.active=o
        for m in [m for m in o.modifiers if m.type=='SUBSURF']: bpy.ops.object.modifier_apply(modifier=m.name)
    for p in o.data.polygons: p.use_smooth=True
# the clear shell over each eye would be drawn as solid: drop it, the shine comes from the material
o=O['eyes']; bm=bmesh.new(); bm.from_mesh(o.data); uv=bm.loops.layers.uv.active
bmesh.ops.delete(bm,geom=[v for v in bm.verts if all(l[uv].uv.x>.85 and l[uv].uv.y<.14 for l in v.link_loops)],context='VERTS'); bm.to_mesh(o.data); bm.free(); o.active_material.name='eyes'
DROP={'mouthRollLower','mouthRollUpper','mouthShrugLower','mouthShrugUpper','mouthPucker','mouthFunnel','mouthDimpleLeft','mouthDimpleRight','mouthPressLeft','mouthPressRight','jawForward','jawLeft','jawRight','cheekPuff','noseSneerLeft','noseSneerRight','eyeLookInLeft','eyeLookInRight','eyeLookOutLeft','eyeLookOutRight'}
def fine(h): # one round of real surface smoothing, keeping every face shape
    ks=h.data.shape_keys.key_blocks; names=[k.name for k in ks if k.name not in DROP]; pos=[cos(k) for k in ks if k.name not in DROP]; arm=[m for m in h.modifiers if m.type=='ARMATURE']; rig=arm[0].object
    for m in list(h.modifiers): h.modifiers.remove(m)
    h.shape_key_clear(); s=h.modifiers.new('s','SUBSURF'); s.levels=s.render_levels=1; s.boundary_smooth='PRESERVE_CORNERS'
    def ev(p):
        h.data.vertices.foreach_set('co',p); h.data.update(); dg=ctx.evaluated_depsgraph_get(); dg.update(); q=h.evaluated_get(dg); m=q.to_mesh(); a=np.empty(len(m.vertices)*3); m.vertices.foreach_get('co',a); q.to_mesh_clear(); return a
    res=[ev(p) for p in pos]; h.data.vertices.foreach_set('co',pos[0]); h.data.update(); ctx.view_layer.objects.active=h; bpy.ops.object.modifier_apply(modifier='s'); h.data.vertices.foreach_set('co',res[0])
    h.shape_key_add(name='Basis',from_mix=False)
    for k,p in list(zip(names,res))[1:]:
        q=h.shape_key_add(name=k,from_mix=False); q.data.foreach_set('co',p); q.value=0
    m=h.modifiers.new('Armature','ARMATURE'); m.object=rig
    for p in h.data.polygons: p.use_smooth=True
fine(O['body'])
if len(a)>3: # painted cotton
    for n in ('top','legs'):
        m=O[n].active_material; b=[x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED'][0]; i=m.node_tree.nodes.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(f'{a[3]}-{n}.png'); i.image.name='cloth_'+n; m.node_tree.links.new(i.outputs[0],b.inputs['Base Color'])
if len(a)==4: sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from crop import crop; crop(O['body'],O['eyes'])
for im in bpy.data.images:
    k=size if im.name=='skin2' else 1536 if im.name.startswith('cloth_') else 512
    if im.size[0]>k: im.scale(k,int(k*im.size[1]/im.size[0]))
for o in O: o.select_set(o.type in('MESH','ARMATURE'))
print('FACE',KEEP,[(o.name,len(o.data.vertices)) for o in O if o.type=='MESH'])
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',use_selection=True,export_image_format='WEBP',export_image_quality=82,export_skins=True,export_morph=True,export_morph_normal=False,export_try_sparse_sk=True,export_animations=False,export_def_bones=False,export_influence_nb=4,export_yup=True,export_extras=False,export_apply=False)
print('SIZE',os.path.getsize(out))
