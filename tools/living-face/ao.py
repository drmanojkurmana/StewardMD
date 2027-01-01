import bpy,numpy as np,sys
Q=np.fromfile('quads.u32',np.uint32).reshape(-1,4); res={}
who=sys.argv[1]; eyes=np.load(who+'.npz')['eyes']
S=bpy.context.scene; S.render.engine='CYCLES'; S.cycles.samples=96; S.world=bpy.data.worlds.new('w'); S.world.light_settings.distance=4.0
for k in('open','shut'):
    for o in list(S.collection.objects): bpy.data.objects.remove(o)
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    P=np.fromfile(f'{who}-{k}.f32',np.float32).reshape(-1,3); m=bpy.data.meshes.new('h'); m.from_pydata(P.tolist(),[],Q.tolist()); m.shade_smooth(); o=bpy.data.objects.new('h',m); S.collection.objects.link(o)
    for e in eyes: bpy.ops.mesh.primitive_uv_sphere_add(radius=e[3]*.955,location=e[:3],segments=48,ring_count=24)
    m.color_attributes.new('ao','FLOAT_COLOR','POINT'); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
    bpy.ops.object.bake(type='AO',target='VERTEX_COLORS'); a=np.empty(len(P)*4,np.float32); m.color_attributes['ao'].data.foreach_get('color',a); res[k]=a.reshape(-1,4)[:,0]; print(k,res[k].min(),res[k].mean())
P=np.fromfile(f'{who}-open.f32',np.float32).reshape(-1,3); d=np.minimum(*[np.linalg.norm((P-e[:3])*[1,1.15,1],axis=1)/e[3] for e in eyes]); lid=np.clip((1.62-d)/.45,0,1); lid=lid*lid*(3-2*lid)
np.stack([res['open'],res['shut'],lid],1).clip(0,1).__mul__(255).round().astype(np.uint8).tofile(f'out/{who}-ao.bin')
