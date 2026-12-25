# Flat straight-on renders of the clothed body for painting: upper and lower half, front and back. (run on *_l.blend) -- outprefix [tex.png]
import bpy,os,sys
a=sys.argv[sys.argv.index('--')+1:]; O=bpy.data.objects; s=bpy.context.scene
if len(a)>1:
    im=bpy.data.images.load(a[1])
    for n in O['body'].active_material.node_tree.nodes:
        if n.type=='TEX_IMAGE': n.image=im
for n in ('brow',)+(() if 'woman' in a[0] else ('hair',)): O[n].hide_render=True
w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1); w.node_tree.nodes['Background'].inputs[1].default_value=.9; s.view_settings.view_transform='Standard'
c=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',c); s.collection.objects.link(co); s.camera=co; c.type='ORTHO'; c.ortho_scale=1.16; s.render.resolution_x=s.render.resolution_y=1536
top=max((O['body'].matrix_world@v.co).z for v in O['body'].data.vertices if v.index<13380)
for half,z in (('up',top-.52),('low',.50)):
    for side,y,r in (('front',-4,0),('back',4,3.14159265)):
        co.location=(0,y,z); co.rotation_euler=(1.5707963,0,r); s.render.filepath=f'{a[0]}-{half}-{side}.png'; bpy.ops.render.render(write_still=True)
print('TOP',top)
