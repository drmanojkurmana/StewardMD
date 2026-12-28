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
bpy.context.view_layer.update()
for o in list(bpy.context.scene.objects):   # looking out through the front door: what the outside model keeps in its hall is taken away
    if o.type in ('MESH', 'CURVE'):
        c = [o.matrix_world@Vector(q) for q in o.bound_box]; lo = [min(q[i] for q in c) for i in range(3)]; hi = [max(q[i] for q in c) for i in range(3)]
        mn = o.data.materials[0].name if o.data.materials and o.data.materials[0] else ''
        if lo[0] > -2.2 and hi[0] < 2.2 and lo[1] > 1.55 and hi[2] < 4.7 and (lo[1] > 1.86 or 'pic' in mn or 'glow' in mn): print('HID', o.name, mn, [round(q, 2) for q in lo+hi]); o.hide_render = True
        elif lo[0] < 0 < hi[0] and lo[1] > 1.86: print('HID2', o.name, mn, [round(q, 2) for q in lo+hi]); o.hide_render = True
l = bpy.data.lights.new('in', 'AREA'); l.energy = 60; l.shape = 'RECTANGLE'; l.size = 2.4; l.size_y = 2.4; l.color = (1, .96, .9); q = bpy.data.objects.new('in', l); bpy.context.collection.objects.link(q); q.location = (0, 4.6, 3.6); q.rotation_euler = (np.radians(62), 0, np.radians(180)); q.visible_camera = False
ov = bpy.data.materials.new('zz'); ov.use_nodes = True; n = N(ov.node_tree); o_ = next(x for x in n.n if x.type == 'OUTPUT_MATERIAL'); z = n('ShaderNodeCameraData').outputs['View Z Depth']; e = n('ShaderNodeEmission', {0: n.math('DIVIDE', .5, z)}); n.l.new(e.outputs[0], o_.inputs[0])
def depth(out, px):
    vl = bpy.context.view_layer; c = S.cycles; r = S.render; v = S.view_settings; w = S.world; vis = [o for o in S.objects if o.type == 'LIGHT' or o.name.startswith(('fog', 'pane'))]; vl.material_override = ov; S.world = None; [setattr(o, 'hide_render', True) for o in vis]; keep = (v.view_transform, v.look, v.exposure); v.look = 'None'; v.view_transform = 'Raw'; v.exposure = 0; c.samples = 1; c.use_adaptive_sampling = False; c.use_denoising = False; fw = c.pixel_filter_type; c.pixel_filter_type = 'BOX'; c.filter_width = .01; r.resolution_x, r.resolution_y = px, round(px*meta['keys'][nm]['asp']); r.image_settings.color_mode = 'BW'; r.image_settings.color_depth = '16'; r.filepath = out; bpy.ops.render.render(write_still=True)
    c.pixel_filter_type = fw; c.filter_width = 1.5; vl.material_override = None; S.world = w; [setattr(o, 'hide_render', False) for o in vis]; v.view_transform, v.look, v.exposure = keep; r.image_settings.color_mode = 'RGB'; r.image_settings.color_depth = '8'
for nm in (WH or KEYS):
    place(nm)
    if (len(ARG) > 3 and ARG[3] == 'none'): continue
    if os.path.exists(f'{OUT}/{nm}.png') and os.path.exists(f'{OUT}/{nm}_z.png'): continue
    s = KEYS[nm][0]; ex = EXP; meta['keys'][nm]['exp'] = ex; k.render(f'{OUT}/{nm}.png', (wx := PX*2 if nm in XP else PX if len(KEYS[nm]) < 3 else PX*3//4, round(wx*meta['keys'][nm]['asp'])), SPP, exposure=ex); depth(f'{OUT}/{nm}_z.png', max(360, wx//2 if nm in XP else wx*2//3)); json.dump(meta, open(f'{OUT}/keys.json', 'w')); print('KEY', nm, round(time.time()-t0), flush=True)
[place(nm) for nm in KEYS]; json.dump(meta, open(f'{OUT}/keys.json', 'w'))
if 'geo' in ARG:
    import bmesh, re
    dg = bpy.context.evaluated_depsgraph_get(); raw, items = {}, []
    for i in dg.object_instances:
        o = i.object.original
        if i.object.type not in ('MESH', 'CURVE', 'FONT') or i.object.hide_render or o.name.startswith(('fog', 'pane')) or o.get('bg') or (i.parent and i.parent.original.get('bg')): continue
        items.append((o, i.matrix_world.copy()))
    for o, w in items:
        if o.name not in raw:
            try: raw[o.name] = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
            except Exception: raw[o.name] = None
    from collections import Counter
    cnt = Counter(); mt = lambda m: (m.materials[0].name if m and m.materials and m.materials[0] else '')
    LEAF = re.compile('mango|neem|leaf|hedge$|clgleaf|potleaf'); SKIP = re.compile('signw|poolbed|grass|dryleaf|stem|petal|feye'); 
    solid, leaves, tw = [], {}, {}
    for o, w in items:
        m = raw[o.name]
        if not m or not len(m.polygons): continue
        nm = mt(m)
        if SKIP.search(nm): continue
        if LEAF.search(nm) and nm != 'palmleaf':   # a spray of leaves is one small card at its true place; the picture gives it its leaves
            if o.name not in tw: co = np.empty(len(m.vertices)*3, np.float32); m.vertices.foreach_get('co', co); co = co.reshape(-1, 3); lo, hi = np.percentile(co, 4, 0), np.percentile(co, 96, 0); zc = float(np.median(co[:, 2])); tw[o.name] = np.array([[lo[0], lo[1], zc], [hi[0], lo[1], zc], [hi[0], hi[1], zc*1.6], [lo[0], hi[1], zc*1.6]], np.float32)
            far = w.translation.y > 18 or abs(w.translation.x) > 30; h_ = abs(hash((round(w.translation.x, 3), round(w.translation.y, 3), round(w.translation.z, 3)))) % 100
            if h_ < (14 if far else 38 if 'hedge' not in nm and 'pot' not in nm else 100): leaves.setdefault(o.name, []).append(w@Matrix.Scale(2.3 if far else 1.5 if 'hedge' not in nm and 'pot' not in nm else 1.1, 4))
        else: solid.append((o.name, w, nm))
    print('leaf kinds', {k_: (len(v), len(tw[k_])) for k_, v in leaves.items()}, flush=True)
    S2 = bpy.data.scenes.new('two'); V2 = S2.view_layers[0]; dec = {}; P, T, I, base = [], [], [], 0
    for on, w, nm in solid:
        if on not in dec:
            me = raw[on]; nb = on.split('.')[0]; tris = sum(len(p.vertices)-2 for p in me.polygons); d = np.array([v.co[:] for v in me.vertices]); size = float((d.max(0)-d.min(0)).max()) if len(d) else 0; want = int(36+430*min(size, 6)**1.2)
            if nm in ('palmleaf',) or nm.startswith('bark'): want = 2600 if nm != 'palmleaf' else 9000
            if re.search('myo|veinm|corm|pulm|aorm|cortex|brain|gyr|cereb', nm): want = max(want, 1500)
            elif re.search('bone|cartil', nm): want = max(want, 160)
            if nb != 'box' and tris > want*1.15 and tris > 40:
                tmp = bpy.data.objects.new('tmp', me); S2.collection.objects.link(tmp); x = tmp.modifiers.new('d', 'DECIMATE'); x.ratio = max(.01, want/tris); V2.update(); me = bpy.data.meshes.new_from_object(tmp.evaluated_get(V2.depsgraph)); bpy.data.objects.remove(tmp)
            if nb == 'box' and tris > 12: lo, hi = d.min(0), d.max(0); me = bpy.data.meshes.new('bb'); me.from_pydata([(x, y, z_) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z_ in (lo[2], hi[2])], [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
            me.calc_loop_triangles(); v = np.empty(len(me.vertices)*3, np.float32); me.vertices.foreach_get('co', v); f = np.empty(len(me.loop_triangles)*3, np.int32); me.loop_triangles.foreach_get('vertices', f); dec[on] = (v.reshape(-1, 3), f)
        v, f = dec[on]; M = np.array(w); q = v@M[:3, :3].T+M[:3, 3]; P.append(q); T.append(np.full(len(q), 4 if nm == 'water' else 2 if re.search('lawn|paving', nm) else 1 if nm == 'palmleaf' else 0, np.uint8)); I.append(f+base); base += len(q)
        cnt[nm] += len(f)//3
    if NAME[:2] == 'gh': q = [(-95, -46.5, -.4), (95, -46.5, -.4), (95, -46.5, 17), (-95, -46.5, 17)]; P.append(np.array(q, float)); T.append(np.full(4, 5, np.uint8)); I.append(np.array([0, 1, 2, 0, 2, 3])+base); base += 4   # 5: the far view
    P, T, I = np.concatenate(P), np.concatenate(T), np.concatenate(I); print('solid', len(P), len(I)//3, cnt.most_common(14), flush=True)
    LB, LI = [], {}
    blob = b''; head = {'nv': len(P), 'ni': len(I), 'leaves': {}}
    def put_(a): global blob; blob += b'\0'*(-len(blob) % 4); o = len(blob); blob += a.tobytes(); return o
    head['pos'] = put_(P.astype(np.float32)); head['tol'] = put_(T); head['idx'] = put_(I.astype(np.uint32))
    for on, ws in leaves.items(): head['leaves'][on] = {'n': len(ws), 'q': len(tw[on]), 'mesh': put_(tw[on].astype(np.float32)), 'mat': put_(np.array([np.array(w)[:3].ravel() for w in ws], np.float32))}
    j = json.dumps(head).encode(); j += b' '*(-len(j) % 4); open(f'{OUT}/geo.bin', 'wb').write(len(j).to_bytes(4, 'little')+j+blob); print('GEO', len(blob)//1024, 'KB', round(time.time()-t0), flush=True)
