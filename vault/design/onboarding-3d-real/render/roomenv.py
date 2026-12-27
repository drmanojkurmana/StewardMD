import sys; sys.argv = ['x', '1', '1']
from c2 import *; import bpy
from PIL import Image
college2(); S = bpy.context.scene; c = bpy.data.cameras.new('env'); o = bpy.data.objects.new('env', c); S.collection.objects.link(o); o.location = (4.4, 12.79, 2.25); o.rotation_euler = (1.5707963, 0, -1.5707963); c.type = 'PANO'
try: c.panorama_type = 'EQUIRECTANGULAR'
except Exception: c.cycles.panorama_type = 'EQUIRECTANGULAR'
S.camera = o; r = S.render; r.resolution_x, r.resolution_y = 512, 256; r.resolution_percentage = 100; S.cycles.samples = 32; S.cycles.use_denoising = True; S.view_settings.view_transform = 'Standard'; S.view_settings.look = 'None'; S.view_settings.exposure = -2; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGB'; r.filepath = '/tmp/renv.png'; bpy.ops.render.render(write_still=True)
Image.open('/tmp/renv.png').convert('RGB').save('/home/user/live/models/room_env.webp', quality=90); print('done')
