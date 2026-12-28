# python3 pkeys.py <place> <out folder> <px wide> <samples> [which keys, comma] [geo] : the camera's stops on its way into the college, each a finished picture with its depth; geo also saves the shapes
import sys, os, json, time; sys.path.insert(0, '/home/user/r'); ARG = sys.argv[1:]; sys.argv = ['x', '1', '1']
from places import *; NAME = ARG.pop(0); FN, PATH_, ST, SD, EXP = SC[NAME]; import k, bpy, numpy as np
from mathutils import Matrix, Vector
OUT, PX, SPP = ARG[0], int(ARG[1]), int(ARG[2]); WH = ARG[3].split(',') if len(ARG) > 3 and ARG[3] not in ('all', 'none') else None; os.makedirs(OUT, exist_ok=True)
PATH = PATH_
def at(s, off=0):   # smooth road through the stops
    n = len(PATH)-1; i = min(int(s), n-1); u = s-i; r = []
    for q in (0, 1): p = [Vector(PATH[max(0, min(n, i+d))][q]) for d in (-1, 0, 1, 2)]; r.append(.5*(2*p[1]+(p[2]-p[0])*u+(2*p[0]-5*p[1]+4*p[2]-p[3])*u*u+(3*p[1]-p[0]-3*p[2]+p[3])*u**3))
    return r
ASP = 16/9
if isinstance(PATH, dict): POSE = PATH; PATH = [[list(p), list(t)] for p, t in PATH.values()]; ST, SD = [], []
else: POSE = None
KEYS = {f'k{i:02d}': (s, 0) for i, s in enumerate(ST)}; KEYS.update({'d0': (len(PATH)-1, .01, 0, -24), 'e0': (0, .01, 0, 0)} if len(PATH) == 4 else {}); KEYS.update({f'{a}{i}': (q, 0, y) for i, q in enumerate(SD) for a, y in (('a', 38), ('b', -38))})   # a, b: looking to the left and right
HF = 44
if POSE: KEYS = {k_: (0, 0) for k_ in POSE}; HF, ASP = 68, 1.25
XP = json.load(open(f'/home/user/roam/{NAME}_x.json')) if os.path.exists(f'/home/user/roam/{NAME}_x.json') else {}; KEYS = {**{k_: (0, 0) for k_ in XP}, **KEYS}   # x: standpoints for walking about freely
FN(); noglare(); S = bpy.context.scene; meta = {'path': PATH, 'hfov': HF, 'keys': {}}; t0 = time.time()
def place(nm):
    s, off, yw, pt = (*KEYS[nm], 0, 0)[:4]; p, t = [Vector(q) for q in (XP[nm] if nm in XP else POSE[nm])] if POSE or nm in XP else at(s); hf, asp = (86 if NAME[:2] == 'gh' else 80, 1.0) if nm in XP else (HF, ASP)
    if nm == 'e0': p = p+Vector((-.1, -1.25, .05)); t = Vector((p.x-.9, p.y+5, p.z-.75)); hf, asp = 82, 1.3
    p = p+Vector((off, 0, 0)); t = p+Matrix.Rotation(np.radians(yw), 3, 'Z')@(t-p); t.z += np.tan(np.radians(pt))*(t-p).to_2d().length; o = camera(tuple(p), tuple(t), hf, level=False); bpy.context.view_layer.update(); f = 1/np.tan(np.radians(hf/2)); meta['keys'][nm] = {**({'x': 1} if nm in XP else {}), 's': s, 'off': off, 'yaw': yw, 'cam': [list(r) for r in o.matrix_world], 'f': f, 'asp': asp}; return o
ov = bpy.data.materials.new('zz'); ov.use_nodes = True; n = N(ov.node_tree); o_ = next(x for x in n.n if x.type == 'OUTPUT_MATERIAL'); z = n('ShaderNodeCameraData').outputs['View Z Depth']; e = n('ShaderNodeEmission', {0: n.math('DIVIDE', .5, z)}); n.l.new(e.outputs[0], o_.inputs[0])
def depth(out, px):
    vl = bpy.context.view_layer; c = S.cycles; r = S.render; v = S.view_settings; w = S.world; vis = [o for o in S.objects if o.type == 'LIGHT' or o.name.startswith(('fog', 'pane'))]; vl.material_override = ov; S.world = None; [setattr(o, 'hide_render', True) for o in vis]; keep = (v.view_transform, v.look, v.exposure); v.look = 'None'; v.view_transform = 'Raw'; v.exposure = 0; c.samples = 1; c.use_adaptive_sampling = False; c.use_denoising = False; fw = c.pixel_filter_type; c.pixel_filter_type = 'BOX'; c.filter_width = .01; r.resolution_x, r.resolution_y = px, round(px*meta['keys'][nm]['asp']); r.image_settings.color_mode = 'BW'; r.image_settings.color_depth = '16'; r.filepath = out; bpy.ops.render.render(write_still=True)
    c.pixel_filter_type = fw; c.filter_width = 1.5; vl.material_override = None; S.world = w; [setattr(o, 'hide_render', False) for o in vis]; v.view_transform, v.look, v.exposure = keep; r.image_settings.color_mode = 'RGB'; r.image_settings.color_depth = '8'
import numpy as _n
from PIL import Image
from bpy_extras.object_utils import world_to_camera_view as wc
B4 = [[Vector((sx*3.33+dx, y+dy, z)) for dx in (-.29, .29) for dy in (-.05, .05) for z in (1.98, 3.02)] for sx in (-1, 1) for y in (-9.3, -19.3)]
if NAME == 'wing': bx9 = lambda x, y, z: [Vector((p, q, r)) for p in x for q in y for r in z]; B4 = [bx9((-1.78, 1.78), (1.88, 2.06), (1.0, 4.36)), bx9((-.97, .97), (2.70, 3.80), (1.0, 1.03))]; WH = WH or list(KEYS)
for nm in WH:
    if not os.path.exists(f'{OUT}/{nm}.png'): continue
    o = place(nm); W = Image.open(f'{OUT}/{nm}.png').size[0]; HH = Image.open(f'{OUT}/{nm}.png').size[1]; R = []; f_ = f'{OUT}/{nm}.png'
    for b in B4:
        q = [wc(S, S.camera, p) for p in b]
        if min(a.z for a in q) < .15: q = [a for a in q if a.z > .15]
        if len(q) < 4: continue
        c = [max(0, min(a.x for a in q)-.006), max(0, min(a.y for a in q)-.006), min(1, max(a.x for a in q)+.006), min(1, max(a.y for a in q)+.006)]
        if c[2]-c[0] > .008 and c[3]-c[1] > .008: R.append(c)
    if R and sum((c[2]-c[0])*(c[3]-c[1]) for c in R) > .4*(max(c[2] for c in R)-min(c[0] for c in R))*(max(c[3] for c in R)-min(c[1] for c in R)): R = [[min(c[0] for c in R), min(c[1] for c in R), max(c[2] for c in R), max(c[3] for c in R)]]
    im = Image.open(f_).convert('RGB')
    for c in R:
        c = [round(c[0]*W)/W, round(c[1]*HH)/HH, round(c[2]*W)/W, round(c[3]*HH)/HH]; k.render('/tmp/bcrop.png', (W, HH), SPP, exposure=EXP, crop=c); p = Image.open('/tmp/bcrop.png').convert('RGB'); im.paste(p, (round(c[0]*W), HH-round(c[1]*HH)-p.size[1])); S.render.use_border = S.render.use_crop_to_border = False
    if R: im.save(f_); depth(f'{OUT}/{nm}_z.png', Image.open(f'{OUT}/{nm}_z.png').size[0])
    print('KEY', nm, len(R), round(time.time()-t0), flush=True)
