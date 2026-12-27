import sys; sys.path.insert(0,'/home/user/r'); sys.argv=['x','1','1']
import k,bpy,tex
from k import *
from mathutils import Vector, Matrix
from PIL import Image, ImageDraw, ImageFont
k.reset(); bpy.ops.import_scene.gltf(filepath='/home/user/assets/app/labyrinth-1.glb')
o=[x for x in bpy.context.scene.objects if x.name.startswith('labyrinth')][0]; o.data.materials.clear(); o.data.materials.append(mat('laby', lambda n, b: n.set(b, 'Base Color', n.mix(n.noise(6, 4, .6, n.obj()), '#f0d2a4', '#d8a86c')), rough=.35, Coat_Weight=.4)); mw=o.matrix_world.copy(); o.parent=None; bpy.context.view_layer.update()
bb=[mw@Vector(c) for c in o.bound_box]; c=sum(bb,Vector())/8; s=1/max(o.dimensions); o.matrix_world=Matrix.Scale(s,4)@Matrix.Translation(-c)@mw
quad(9,9,(-1.2,0,0),mat('bg',col='#5d7468',rough=1),(pi/2,0,pi/2)); area((2.5,-2,3),(0,0,0),(1.4,1.4),70,'#fff4e2'); area((3,2.5,0),(0,0,0),(2.5,2.5),22,'#ffffff'); world((.6,.58,.54),1)
camera((3.4,.0,-.02),(0,-.10,-.02),29); k.render('/tmp/ep.png',(1000,700),24,exposure=0)
im=Image.open('/tmp/ep.png').convert('RGB'); d=ImageDraw.Draw(im); d.text((44,38),'THE INNER EAR',fill='#f7efdf',font=ImageFont.truetype(tex.F % 700,36)); im.save(tex.D+'earposter.png')
