# python3 compose.py <name> [gain] : cleans the baked light, multiplies it with the colour and saves the picture that the live shapes wear
import sys, os; N_ = sys.argv[1]; GAIN = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0; sys.argv = ['x']
import bpy, numpy as np
from PIL import Image
d = np.load(f'/home/user/r/bk_{N_}.npz'); C, L, E = (d[q].astype(np.float32) for q in 'CLE'); P, H = C.shape[0], L.shape[0]
def clean(L, A):
    S = bpy.data.scenes.new('dn'); bpy.context.window.scene = S if bpy.context.window else S; px = L.shape[0]
    def im(n, a): i = bpy.data.images.new(n, px, px, float_buffer=True, alpha=False); i.colorspace_settings.name = 'Non-Color' if 0 else i.colorspace_settings.name; i.pixels.foreach_set(np.dstack([a, np.ones(a.shape[:2], np.float32)]).astype(np.float32).ravel()); i.update(); return i
    g = bpy.data.node_groups.new('dn', 'CompositorNodeTree'); S.compositing_node_group = g; g.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    a = g.nodes.new('CompositorNodeImage'); a.image = im('L', L); b = g.nodes.new('CompositorNodeImage'); b.image = im('A', A); n = g.nodes.new('CompositorNodeDenoise'); o = g.nodes.new('NodeGroupOutput'); g.links.new(a.outputs[0], n.inputs['Image']); g.links.new(b.outputs[0], n.inputs['Albedo']); g.links.new(n.outputs[0], o.inputs[0])
    r = S.render; r.resolution_x = r.resolution_y = px; r.resolution_percentage = 100; r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_depth = '16'; r.filepath = f'/tmp/dn_{N_}.exr'; S.camera = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(S.camera); r.engine = 'CYCLES'; S.cycles.samples = 1; r.use_compositing = True; r.compositor_device = 'CPU'
    bpy.ops.render.render(write_still=True, scene=S.name); i = bpy.data.images.load(r.filepath); q = np.empty(px*px*4, np.float32); i.pixels.foreach_get(q); return q.reshape(px, px, 4)[..., :3]
A = C.reshape(H, 2, H, 2, 3).mean((1, 3)); L2 = clean(np.minimum(L, 12), A); print('light', L.mean(), L2.mean(), np.abs(L-L2).mean())
up = lambda a: np.dstack([np.asarray(Image.fromarray(a[..., i]).resize((P, P), Image.BICUBIC)) for i in range(3)])
X = np.maximum(0, C*np.maximum(up(L2), 0)+np.maximum(up(E), 0))*GAIN; print('percentiles', [round(float(v), 3) for v in np.percentile(X[X.max(-1) > 0], [5, 25, 50, 75, 95, 99, 99.9])])
# empty parts of the sheet take the nearest colour, so nothing dark creeps in at the edges when the ward is far away
def fill(a):
    m = (a.max(-1) > 0).astype(np.float32); lv = [(a*m[..., None], m)]
    while lv[-1][0].shape[0] > 2:
        q, w = lv[-1]; h = q.shape[0]//2; lv.append((q.reshape(h, 2, h, 2, 3).sum((1, 3)), w.reshape(h, 2, h, 2).sum((1, 3))))
    o = lv[-1][0]/np.maximum(lv[-1][1], 1e-6)[..., None]
    for q, w in lv[-2::-1]: u = o.repeat(2, 0).repeat(2, 1); o = np.where(w[..., None] > 0, q/np.maximum(w, 1e-6)[..., None], u)
    return o
X = fill(X)
np.save(f'/home/user/r/cx_{N_}.npy', X.astype(np.float16))
RNG = 2.0; Y = np.clip(X/RNG, 0, 1); s = np.where(Y <= .0031308, Y*12.92, 1.055*Y**(1/2.4)-.055); im = Image.fromarray((np.clip(s, 0, 1)*255+np.random.default_rng(1).random(s.shape)-.0).clip(0, 255).astype(np.uint8)[::-1]); im.save(f'/home/user/live/models/{N_}.webp', quality=90, method=5); print(im.size, os.path.getsize(f'/home/user/live/models/{N_}.webp')//1024, 'KB')
if N_ != 'x':   # chrome should look like chrome: the reflected room keeps its light but most of the blue of the night goes
    p = f'/home/user/live/models/{N_}_env.png'; im = Image.open(p).convert('RGB'); a = np.asarray(im).astype(np.float32); g = a@np.array([.3, .55, .15], np.float32); Image.fromarray(np.clip(g[..., None]*.72+a*.28, 0, 255).astype(np.uint8)).save(p.replace('_env', '_env2'))
