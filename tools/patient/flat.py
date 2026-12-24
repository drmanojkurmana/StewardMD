# straight-on orthographic render of the bare head in flat light. -- out
import bpy,os,sys
from mathutils import Vector
W=os.environ['W']; out=sys.argv[-1]; s=bpy.context.scene
for n in ('hair','brow','lash'): bpy.data.objects[n].hide_render=True
w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1); w.node_tree.nodes['Background'].inputs[1].default_value=.9
s.view_settings.view_transform='Standard'
c=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',c); s.collection.objects.link(co); s.camera=co; c.type='ORTHO'; c.ortho_scale=.32
e=bpy.data.objects['eyes']; z=sum((e.matrix_world@v.co).z for v in e.data.vertices)/len(e.data.vertices)
co.location=(0,-3,z-.02); co.rotation_euler=(1.5707963,0,0); s.render.resolution_x=s.render.resolution_y=1024
s.render.filepath=out; bpy.ops.render.render(write_still=True); print('EYEZ',z)
