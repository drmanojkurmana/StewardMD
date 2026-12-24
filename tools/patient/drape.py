# Turns the tight clothes into loose cotton ones: lengthens the shirt, lets both garments fall on the body as cloth, and gives them
# flat front and back UVs so a painted picture can be laid straight on. (run on *_l.blend) -- out.blend
import bpy,bmesh,sys,os,math
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree
out=sys.argv[-1]; O=bpy.data.objects; C=bpy.context; S=C.scene; body,rig,top,legs=O['body'],O['rig'],O['top'],O['legs']
def act(o): [x.select_set(False) for x in O]; o.select_set(True); C.view_layer.objects.active=o
# the clothes carry the body's proportions as shape keys: keep the look, drop the keys
for o in (top,legs):
    if o.data.shape_keys:
        act(o); o.shape_key_add(name='mix',from_mix=True); ks=o.data.shape_keys.key_blocks; co=[k.co.copy() for k in ks['mix'].data]; o.shape_key_clear()
        for v,q in zip(o.data.vertices,co): v.co=q
# work in metres at rest: bake object transforms of the clothes
for o in (top,legs):
    act(o); M=o.matrix_world.copy(); me=o.data; me.transform(M); o.matrix_world.identity() if o.parent is None else setattr(o,'matrix_world',type(M)()); 
    for m in [m for m in o.modifiers if m.type=='SUBSURF']: o.modifiers.remove(m)
dg=C.evaluated_depsgraph_get()
def snapshot(o,mods=()): # a still copy as it looks now, as a collision body
    st=[(m,m.show_viewport) for m in o.modifiers]
    for m in o.modifiers: m.show_viewport=not (m.type=='ARMATURE' or m.name.startswith('Delete'))
    C.view_layer.update(); d=C.evaluated_depsgraph_get(); me=bpy.data.meshes.new_from_object(o.evaluated_get(d)); me.transform(o.matrix_world)
    for m,v in st: m.show_viewport=v
    c=bpy.data.objects.new(o.name+'_col',me); S.collection.objects.link(c); return c
def solid(c,t=.004): m=c.modifiers.new('Collision','COLLISION'); c.collision.thickness_outer=t; c.collision.cloth_friction=8; return c
col=solid(snapshot(body))
def bvh(o): b=bmesh.new(); b.from_mesh(o.data); t=BVHTree.FromBMesh(b); b.free(); return t
def hemdown(o,dz,rings,flare): # lengthen the lowest open edge
    bm=bmesh.new(); bm.from_mesh(o.data); dl=bm.verts.layers.deform.active; bd=[e for e in bm.edges if e.is_boundary]; seen=set(); loops=[]
    for e in bd:
        if e in seen: continue
        st=[e]; lp=set()
        while st:
            x=st.pop()
            if x in lp: continue
            lp.add(x)
            for v in x.verts: st+= [y for y in v.link_edges if y.is_boundary and y not in lp]
        seen|=lp; loops.append(list(lp))
    low=min(loops,key=lambda l:sum((e.verts[0].co.z+e.verts[1].co.z) for e in l)/len(l)); cx=V((0,sum(e.verts[0].co.y for e in low)/len(low),0))
    for _ in range(rings):
        r=bmesh.ops.extrude_edge_only(bm,edges=low); vs=[g for g in r['geom'] if isinstance(g,bmesh.types.BMVert)]; low=[g for g in r['geom'] if isinstance(g,bmesh.types.BMEdge)]
        z=sum(v.co.z for v in vs)/len(vs)
        for v in vs: d=V((v.co.x,v.co.y-cx.y,0)).normalized(); v.co.z=v.co.z*.4+z*.6-dz/rings; v.co+=d*flare/rings
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(o.data); bm.free()
def rim(o): # how far a point is from the neckline (or waist): the highest open edge
    from mathutils.kdtree import KDTree
    bm=bmesh.new(); bm.from_mesh(o.data); left={e for e in bm.edges if e.is_boundary}; best=None
    while left:
        st=[left.pop()]; vs=set()
        while st:
            e=st.pop()
            for v in e.verts:
                vs.add(v)
                for y in v.link_edges:
                    if y in left: left.discard(y); st.append(y)
        z=sum(v.co.z for v in vs)/len(vs)
        if len(vs)>12 and (best is None or z>best[0]): best=(z,[v.co.copy() for v in vs])
    bm.free(); kd=KDTree(len(best[1])); [kd.insert(c,i) for i,c in enumerate(best[1])]; kd.balance(); return lambda co: kd.find(co)[2]
def loosen(o,trees,gap,ease,hold): # every point at least gap outside what lies under it
    me=o.data; me.update(); far=rim(o); fs=[far(v.co) for v in me.vertices]
    for v in me.vertices:
        k=min(1,max(0,(fs[v.index]-hold)/.10)); p=v.co+v.normal*(ease*k)
        for _ in range(3):
            for t,g in zip(trees,gap):
                q,n,_,d=t.find_nearest(p)
                if q is not None and d<.12 and (p-q).dot(n)<.004+(g-.004)*k: p=q+n*(.004+(g-.004)*k)
        v.co=p
def cloth(o,pin_top,shrink,frames,mass=.25,bend=.35):
    act(o); m=o.modifiers.new('sub','SUBSURF'); m.levels=2; m.render_levels=2; ar=[x for x in o.modifiers if x.type=='ARMATURE']
    for x in ar: x.show_viewport=False
    bpy.ops.object.modifier_move_to_index(modifier='sub',index=0); bpy.ops.object.modifier_apply(modifier='sub')
    g=o.vertex_groups.new(name='pin_tmp'); far=rim(o)
    for v in o.data.vertices:
        w=max(0,min(1,1-(far(v.co)-pin_top)/.03))
        if w>0: g.add([v.index],w,'REPLACE')
    c=o.modifiers.new('cloth','CLOTH'); s=c.settings; s.quality=8; s.mass=mass; s.tension_stiffness=18; s.compression_stiffness=12; s.shear_stiffness=6; s.bending_stiffness=bend; s.air_damping=2; s.vertex_group_mass='pin_tmp'; s.shrink_min=shrink; c.collision_settings.distance_min=.004; c.collision_settings.collision_quality=4; c.collision_settings.use_self_collision=False; c.point_cache.frame_start=1; c.point_cache.frame_end=frames
    for f in range(1,frames+1): S.frame_set(f)
    d=C.evaluated_depsgraph_get(); ev=o.evaluated_get(d).to_mesh(); cs=[v.co.copy() for v in ev.vertices]; o.evaluated_get(d).to_mesh_clear(); o.modifiers.remove(c); S.frame_set(1)
    for v,q in zip(o.data.vertices,cs): v.co=q
    o.vertex_groups.remove(o.vertex_groups['pin_tmp'])
    for x in ar: x.show_viewport=True
tb=bvh(col); hz=max(v.co.z for v in legs.data.vertices)
for v in legs.data.vertices: v.co.z=hz-(hz-v.co.z)*.965          # the hem ends above the heel
loosen(legs,[tb],[.010],.016,.03); cloth(legs,.02,-.025,38)
# the belt, buckle and pockets under the shirt would press through it: the trousers start just above its hem
tz=max(v.co.z for v in top.data.vertices); bm=bmesh.new(); bm.from_mesh(legs.data); bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,0,tz-.60),plane_no=(0,0,1),clear_outer=True); bm.to_mesh(legs.data); bm.free()
lc=solid(snapshot(legs),.006); col.collision.thickness_outer=.008
# the shirt's waist has sewn-in tucks: cut it off under the chest and grow a clean, straight lower half
tz=max(v.co.z for v in top.data.vertices); bm=bmesh.new(); bm.from_mesh(top.data)
bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,0,tz-.27),plane_no=(0,0,-1),clear_outer=True); bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=.002); bm.to_mesh(top.data); bm.free()
hemdown(top,.39,16,.035)
loosen(top,[tb,bvh(lc)],[.012,.012],.008,.01); cloth(top,.025,-.03,46)
lt=bvh(lc)
for _ in range(5): # nothing of the trousers may show through
    for v in top.data.vertices:
        q,n,_i,d=lt.find_nearest(v.co)
        if q is not None and d<.05 and (v.co-q).dot(n)<.006: v.co=q+n*.006
    act(top); m=top.modifiers.new('sm','SMOOTH'); m.factor=.5; m.iterations=2; bpy.ops.object.modifier_move_to_index(modifier='sm',index=0); bpy.ops.object.modifier_apply(modifier='sm')
for v in top.data.vertices:
    q,n,_i,d=lt.find_nearest(v.co)
    if q is not None and d<.05 and (v.co-q).dot(n)<.004: v.co=q+n*.004
# the new cloth moves with the body under it
[x.select_set(False) for x in O]; top.select_set(True); col.select_set(True); C.view_layer.objects.active=col
bpy.ops.object.data_transfer(data_type='VGROUP_WEIGHTS',use_create=True,vert_mapping='POLYINTERP_NEAREST',layers_select_src='ALL',layers_select_dst='NAME')
bpy.data.objects.remove(col,do_unlink=True); bpy.data.objects.remove(lc,do_unlink=True)
for o in (top,legs):
    act(o); n=len(o.data.vertices); r=min(1,7500/n); m=o.modifiers.new('dec','DECIMATE'); m.ratio=r; bpy.ops.object.modifier_move_to_index(modifier='dec',index=0); bpy.ops.object.modifier_apply(modifier='dec'); me=o.data
    for p in me.polygons: p.use_smooth=True
    # flat UVs: front in the left half, back in the right half; 1.16 m square pictures, upper picture above the lower
    uv=me.uv_layers.active or me.uv_layers.new()
    for p in me.polygons:
        b=p.normal.y>0
        for li in p.loop_indices: q=me.vertices[me.loops[li].vertex_index].co; x=(-q.x if b else q.x)/1.16+.5; uv.data[li].uv=(x*.5+(.5 if b else 0),q.z/1.75)
    print(o.name,n,'->',len(me.vertices),'z',round(min(v.co.z for v in me.vertices),3),round(max(v.co.z for v in me.vertices),3))
bpy.ops.wm.save_as_mainfile(filepath=out)
