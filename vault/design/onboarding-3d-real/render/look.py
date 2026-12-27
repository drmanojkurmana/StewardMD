import bpy,sys,time,math
from mathutils import Vector
f,out=sys.argv[1:3]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=f)
s=bpy.context.scene
o=[x for x in s.objects if x.type=='MESH']
lo=Vector((1e9,)*3);hi=-lo
for x in o:
    for c in x.bound_box:
        w=x.matrix_world@Vector(c)
        lo=Vector(map(min,lo,w));hi=Vector(map(max,hi,w))
c=(lo+hi)/2;d=(hi-lo).length
print(f.split('/')[-1],'n',len(o),'size',[round(v,2) for v in hi-lo],[x.name for x in o][:40],[m.name for m in bpy.data.materials][:20],[ (i.name,i.size[:]) for i in bpy.data.images][:10])
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c'));s.collection.objects.link(cam);s.camera=cam
cam.location=c+Vector((.35,-1,.15)).normalized()*d*1.7;cam.rotation_euler=(c-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=60;cam.data.clip_end=1e5
s.world=bpy.data.worlds.new('w');s.world.use_nodes=True;s.world.node_tree.nodes['Background'].inputs[0].default_value=(.5,.55,.6,1)
l=bpy.data.objects.new('l',bpy.data.lights.new('l','SUN'));l.data.energy=3;l.data.angle=.1;l.rotation_euler=(.8,.3,.6);s.collection.objects.link(l)
s.render.engine='CYCLES';s.cycles.samples=24;s.cycles.use_denoising=True;s.render.resolution_x=s.render.resolution_y=480;s.render.filepath=out
t=time.time();bpy.ops.render.render(write_still=True);print('render',time.time()-t)
