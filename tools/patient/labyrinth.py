# Sculpts a right inner ear to the canal planes of otos-models/vertigo.js: x right, y front, z up; canal radius 1 (about 3.2 mm).
# -- out.glb preview.png
import bpy,bmesh,sys,math
from mathutils import Vector as V, noise
out,prev=sys.argv[-2:]; [bpy.data.objects.remove(o,do_unlink=True) for o in list(bpy.data.objects)]
R2=math.sqrt(.5); C30=math.cos(math.radians(30)); K=1.12
UP,WP=V((R2,-R2,0)),V((0,0,1)); UH,WH=V((1,0,0)),V((0,C30,.5)); UA,WA=V((R2,R2,0)),V((0,0,1))
CP,CH=UP*K,UH*K; CA=V((-.02,.12,1.18))
arc=lambda c,u,w,a:c+u*math.cos(math.radians(a))+w*math.sin(math.radians(a))
def tube(name,pts): # pts: (co, radius)
    cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='3D'; cu.bevel_depth=1; cu.bevel_resolution=7; cu.resolution_u=6; cu.use_fill_caps=True; s=cu.splines.new('NURBS'); s.points.add(len(pts)-1)
    for p,(c,r) in zip(s.points,pts): p.co=(*c,1); p.radius=r
    s.use_endpoint_u=True; s.order_u=4; o=bpy.data.objects.new(name,cu); bpy.context.scene.collection.objects.link(o); return o
r0=.135; O=V((0,0,0)); amp=lambda a,c,w:.135+.13*math.exp(-((a-c)/w)**2)
pa=[(arc(CP,UP,WP,a),amp(a,-114,15)) for a in range(-126,136,6)]; ha=[(arc(CH,UH,WH,a),amp(a,110,15)) for a in range(120,-142,-6)]
crus=V((.10,-.30,.62)); aa=[(arc(CA,UA*.98,WA,a),amp(a,-34,15)) for a in range(-44,214,6)]
parts=[tube('p',[(V((.12,.02,-.42)),.2)]+pa+[(crus+V((.05,-.05,.12)),.16),(crus,.18),(V((.02,-.12,.25)),.2)]),
 tube('h',[(V((.10,.30,.10)),.2)]+ha+[(V((.12,-.28,-.12)),.18),(V((0,-.1,0)),.18)]),
 tube('a',[(V((.16,.34,.22)),.2),(V((.42,.55,.40)),.2)]+aa+[(crus+V((-.06,-.02,.14)),.16),(crus,.18)])]
# vestibule: utricle behind and above, saccule in front and below
for c,s in ((V((0,-.05,.05)),(.40,.52,.40)),(V((.02,.36,-.30)),(.34,.34,.34)),(V((.0,.15,-.12)),(.36,.46,.38))):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=24,location=c); o=bpy.context.object; o.scale=s; parts.append(o)
# cochlea: two and a half turns, wide base, apex pointing forwards and to the side
ax=V((.62,.66,-.18)).normalized(); e1=ax.cross(V((0,0,1))).normalized(); e2=ax.cross(e1); c0=V((-.10,1.02,-.62)); co=[]
for i in range(0,91):
    t=i/90*2.5*2*math.pi; f=i/90; rad=.66*(1-f)**.95+.07; co.append((c0+(e1*math.cos(t+2.2)+e2*math.sin(t+2.2))*rad+ax*(.86*f),.205*(1-f)+.075))
parts.append(tube('c',[(V((.03,.40,-.38)),.27),(V((.02,.55,-.55)),.27)]+co))
for o in bpy.data.objects: o.select_set(True)
bpy.context.view_layer.objects.active=parts[0]; bpy.ops.object.convert(target='MESH'); bpy.ops.object.join(); o=bpy.context.object; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
m=o.modifiers.new('r','REMESH'); m.mode='VOXEL'; m.voxel_size=.028; s=o.modifiers.new('s','CORRECTIVE_SMOOTH' if False else 'SMOOTH'); s.factor=.6; s.iterations=9; d=o.modifiers.new('d','DECIMATE'); d.ratio=.28; bpy.ops.object.convert(target='MESH')
me=o.data; [setattr(p,'use_smooth',True) for p in me.polygons]
# which canal a point belongs to: red posterior, green horizontal, blue anterior
at=me.color_attributes.new('COLOR_0','FLOAT_COLOR','POINT'); L=[[p for p,_ in pa],[p for p,_ in ha],[p for p,_ in aa]]
for v in me.vertices:
    ds=[min((v.co-q).length for q in l) for l in L]; c=[max(0,min(1,(.36-x)/.10)) if x==min(ds) else 0 for x in ds]; at.data[v.index].color=(*c,1)
print('TRIS',len(me.polygons),'BOUNDS',[round(x,2) for x in o.dimensions])
o.name='labyrinth'; bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',use_selection=True,export_yup=False,export_materials='NONE',export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_active_vertex_color_when_no_material=True)
sc=bpy.context.scene; w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.8,.86,.88,1); w.node_tree.nodes['Background'].inputs[1].default_value=.6
mt=bpy.data.materials.new('m'); mt.use_nodes=True; b=mt.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(.93,.80,.66,1); b.inputs['Roughness'].default_value=.25; o.data.materials.append(mt)
l=bpy.data.lights.new('l','AREA'); l.energy=500; l.size=3; lo=bpy.data.objects.new('l',l); sc.collection.objects.link(lo); lo.location=(5,4,6); lo.rotation_euler=(-V((5,4,6))).to_track_quat('-Z','Y').to_euler()
c=bpy.data.cameras.new('c'); cm=bpy.data.objects.new('c',c); sc.collection.objects.link(cm); sc.camera=cm; c.lens=60; sc.render.resolution_x=700; sc.render.resolution_y=560
for i,p in enumerate(((9,1.2,2.4),(6,-7,3))): q=V((.4,.2,.1)); cm.location=q+V(p); cm.rotation_euler=(-V(p)).to_track_quat('-Z','Y').to_euler(); sc.render.filepath=prev.replace('.png',f'{i}.png'); bpy.ops.render.render(write_still=True)
