# true soft shadows of the tools on the table, seen from straight above: tN_sh.webp (white = no shadow)
import sys; NM = sys.argv[1:] or ['prep', 'clinix', 'kardiox']; sys.argv = ['x', '1', '1']
from tb import *; import json; import tb, bpy, numpy as np
from PIL import Image
for n in NM:
    getattr(tb, n)(); S = bpy.context.scene; ob = [o for o in S.objects if o.type in ('MESH', 'CURVE', 'FONT') and o.dimensions.x < 2]; pl = next(o for o in S.objects if o.type == 'MESH' and o.dimensions.x > 2); pl.data.materials.clear(); pl.data.materials.append(plastic('#cccccc', 1, 'flat', 0))
    for q in S.objects: 
        if q.instance_type == 'COLLECTION': ob.append(q)
    for q in S.objects:
        if q.type == 'LIGHT' and (q.location.y < 0 or abs(q.location.x) < .01): q.data.energy *= .12   # the window side makes the shadow, the rest only fills it
    c = bpy.data.cameras.new('t'); o = bpy.data.objects.new('t', c); S.collection.objects.link(o); c.type = 'ORTHO'; c.ortho_scale = 1.0; o.location = (0, 0, 2); S.camera = o; r = S.render; r.resolution_x = r.resolution_y = 256; r.resolution_percentage = 100; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGB'; S.view_settings.view_transform = 'Raw'; S.view_settings.look = 'None'; S.view_settings.exposure = -1; S.cycles.samples = 64; S.cycles.use_denoising = True; A = []
    for hide in (0, 1):
        for q in ob: q.visible_camera = False; q.hide_render = bool(hide)
        r.filepath = f'/tmp/sh{hide}.png'; bpy.ops.render.render(write_still=True); A.append(np.asarray(Image.open(r.filepath).convert('L')).astype(np.float32)+1)
    q = np.clip(A[0]/A[1], 0, 1); P = [o.matrix_world@Vector(v) for o in ob if o.type != 'EMPTY' for v in o.bound_box]; json.dump([round(f(p[i] for p in P), 3) for f in (min, max) for i in range(3)], open(f'/home/user/live/models/t-{n}.json', 'w')); print(n, 'darkest', q.min(), 'edge', q[0].mean(), q[:, 0].mean()); Image.fromarray((q*255).astype(np.uint8)).convert('RGB').save(f'/home/user/live/models/t-{n}_sh.webp', quality=90)
