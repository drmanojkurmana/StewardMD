# pictures for the wall charts, from the real anatomy models: python3 charts.py
from s_t import *; from s_t import heartmodel, brainmodel; import k, bpy, re; from mathutils import Vector
from med import atlas, bonemat
def shot(name, fn, yaw=0, px=(520, 640)):
    k.reset(); before = set(bpy.data.objects); fn(); [bpy.data.objects.remove(o) for o in list(bpy.data.objects) if o not in before and o.type == 'MESH' and o.data.materials and o.data.materials[0] and re.search('wood|brass|#4d2c17|walnut|mahog', o.data.materials[0].name)]; bpy.context.view_layer.update(); P = [o.matrix_world @ Vector(c) for o in bpy.data.objects if o not in before and o.type == 'MESH' for c in o.bound_box]; lo, hi = [Vector([f(p[i] for p in P) for i in range(3)]) for f in (min, max)]; c = (lo+hi)/2; R = (hi-lo).length
    d = Vector((sin(yaw), -cos(yaw), .08)); area(c+Vector((-R*1.4, -R*1.6, R*1.4)), c, (R, R), 60*R*R, '#fff4e4'); area(c+Vector((R*1.8, -R, R*.2)), c, (R, R), 22*R*R, '#e6eeff'); area(c+Vector((0, R*1.5, R)), c, (R, R), 25*R*R)
    camera(c+d*R*4.2, c, 2*atan(max((hi.x-lo.x), (hi.z-lo.z)*px[0]/px[1])*.62/(R*4.2))*180/pi, level=False); render(f'ch_{name}.png', px, 24, alpha=True)
from math import atan, sin, cos, pi
shot('heart', heartmodel); shot('brain', brainmodel, .6); shot('skel', lambda: atlas('skel', bonemat(), skip='nail'))
