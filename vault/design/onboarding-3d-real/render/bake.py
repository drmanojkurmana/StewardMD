# Turns a scene into live 3D for the page: python3 bake.py <module> <function> <name> [atlas px] [light samples]
# Colour is baked sharp, light is baked separately and cleaned, then both are multiplied. Metals, glass and lamps keep their own live materials.
import sys, importlib, time, json, re, os; sys.path.insert(0, '/home/user/r')
A = sys.argv[1:]; sys.argv = ['x', '1', '1']
import bpy, bmesh, numpy as np, k; from mathutils import Matrix, Vector
mod, fn, name = A[:3]; PX = int(A[3]) if len(A) > 3 else 4096; SPP = int(A[4]) if len(A) > 4 else 64; OUT = '/home/user/live/models'; os.makedirs(OUT, exist_ok=True); T0 = time.time()
def log(*a): print(f'[{time.time()-T0:6.1f}]', *a, flush=True)
M = importlib.import_module(mod); getattr(M, fn)(); sc = bpy.context.scene; ENV = getattr(M, 'ENV', (0, -2.2, 1.7)); KEEP = getattr(M, 'KEEP', 1.0); FLIP = getattr(M, 'HIDE', None)
def kind(m):
    if not m or not m.use_nodes: return 'dull'
    n = m.name.lower(); b = next((x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'), None); types = {x.type for x in m.node_tree.nodes}
    if 'BSDF_TRANSPARENT' in types and 'leaf' not in n and 'haze' not in n: return 'glass'
    if b is None: return 'glow' if 'EMISSION' in types else 'dull'
    if not b.inputs['Metallic'].is_linked and b.inputs['Metallic'].default_value > .5: return 'metal'
    if not b.inputs['Transmission Weight'].is_linked and b.inputs['Transmission Weight'].default_value > .6: return 'glass'
    if b.inputs['Emission Strength'].default_value > 1.7 and not b.inputs['Emission Color'].is_linked: return 'glow'
    return 'dull'
def val(m, k_, d):
    b = next((x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'), None)
    if b is None: 
        e = next((x for x in m.node_tree.nodes if x.type == 'EMISSION'), None); return e.inputs[k_].default_value if e and k_ in e.inputs else d
    if k_ not in b.inputs: return d
    i = b.inputs[k_]
    if i.is_linked:   # follow back to a plain colour if there is one
        s = i.links[0].from_node
        for q in s.inputs:
            if q.type == i.type and not q.is_linked: return q.default_value
        return d
    return i.default_value
# 1. every instance as its own plain mesh, thinned to what the view needs
dg = bpy.context.evaluated_depsgraph_get(); flips = 0; cache, parts = {}, []; light_objs = [o for o in sc.objects if o.type == 'LIGHT']
todo = [(i.object.original, i.matrix_world.copy()) for i in dg.object_instances if i.object.type in ('MESH', 'CURVE', 'FONT') and not i.object.hide_render]
raw = {}
for o, w in todo:
    if o.name not in raw:
        try: raw[o.name] = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=False, depsgraph=dg)
        except Exception: raw[o.name] = None
for o, w in todo:
    key = o.name
    if key not in cache:
        me = raw[key]
        if me and len(me.polygons):
            tmp = bpy.data.objects.new('tmp', me); sc.collection.objects.link(tmp); d = tmp.dimensions; tris = sum(len(p.vertices)-2 for p in me.polygons); size = max(d); want = int((220+1500*min(size, 3.2)**1.15)*KEEP)
            if size < .05: want = int(60*KEEP)
            if tris > want*1.15 and tris > 80:
                bpy.context.view_layer.objects.active = tmp; x = tmp.modifiers.new('d', 'DECIMATE'); x.ratio = max(.01, want/tris); me2 = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get())); 
                for mm in me.materials:
                    if mm and mm.name not in [q.name for q in me2.materials if q]: me2.materials.append(mm)
                me = me2
            bpy.data.objects.remove(tmp)
            bm = bmesh.new(); bm.from_mesh(me)   # closed shapes whose faces look inwards would bake black
            if all(len(e.link_faces) == 2 for e in bm.edges) and bm.calc_volume(signed=True) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.to_mesh(me); flips += 1
            bm.free()
        cache[key] = me
    if cache[key] and len(cache[key].polygons): parts.append((cache[key], w))
log('turned', flips, 'parts', len(parts), 'unique', len(cache))
objs = []; [objs.append(bpy.data.objects.new('p', m)) for m, w in parts]
for o in list(sc.objects):
    if o.type != 'LIGHT' and o.type != 'CAMERA': o.hide_render = True; o.hide_set(True)
col = bpy.data.collections.new('BAKE'); sc.collection.children.link(col)
for c in list(sc.collection.children):
    if c is not col: sc.collection.children.unlink(c)
for o in list(sc.collection.objects):
    if o.type not in ('LIGHT', 'CAMERA'): sc.collection.objects.unlink(o)
for o, (m, w) in zip(objs, parts): o.data = m.copy(); o.data.transform(w); w.determinant() < 0 and o.data.flip_normals(); col.objects.link(o)
bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in objs]; bpy.context.view_layer.objects.active = objs[0]
bpy.ops.object.join(); J = bpy.context.view_layer.objects.active; log('joined', len(J.data.polygons), 'faces')
kinds = [kind(s.material) for s in J.material_slots]
def split(want):
    bm = bmesh.new(); bm.from_mesh(J.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if kinds[f.material_index] != want], context='FACES'); me = bpy.data.meshes.new(want); bm.to_mesh(me); bm.free(); [me.materials.append(s.material) for s in J.material_slots]; o = bpy.data.objects.new(want, me); col.objects.link(o); return o
G = {w: split(w) for w in ('dull', 'metal', 'glass', 'glow')}; col.objects.unlink(J); log({w: len(o.data.polygons) for w, o in G.items()})
# 2. unwrap
D = G['dull']; me = D.data
if FLIP:
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm, geom=[f for f in bm.faces if FLIP(f.calc_center_median(), f.normal)], context='FACES'); bm.to_mesh(me); bm.free()
UR = getattr(M, 'UNROLL', None); keepco = None
if UR:   # a curved wall is laid flat while it is cut for the texture, or it would get a sliver
    rw, names = UR; ids = {i for i, m in enumerate(me.materials) if m and m.name in names}; keepco = np.empty(len(me.vertices)*3, np.float32); me.vertices.foreach_get('co', keepco); w_ = keepco.reshape(-1, 3).copy(); vs = np.array(sorted({v for p in me.polygons if p.material_index in ids for v in p.vertices})); rr = np.hypot(w_[vs, 0], w_[vs, 1]); vs = vs[rr > rw-.3]; aa = np.arctan2(w_[vs, 0], w_[vs, 1]); rr = np.hypot(w_[vs, 0], w_[vs, 1]); w_[vs, 0] = aa*rw+40; w_[vs, 1] = rr; me.vertices.foreach_set('co', w_.ravel()); me.update(); log('laid flat', len(vs))
UV = me.uv_layers.new(name='BAKEUV'); me.uv_layers.active = UV; bpy.ops.object.select_all(action='DESELECT'); D.select_set(True); bpy.context.view_layer.objects.active = D; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.0006, area_weight=0, correct_aspect=False, scale_to_bounds=False); log('cut'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=.0005, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
if UR: me.vertices.foreach_set('co', keepco); me.update()
log('unwrapped', len(me.polygons))
used = {p.material_index for p in me.polygons}; image = lambda n, px: bpy.data.images.new(n, px, px, alpha=False, float_buffer=True); LP = PX//2
imc, iml, ime = image('c', PX), image('l', LP), image('e', LP); nodes = []
for i in used:
    m = me.materials[i]; n = m.node_tree.nodes.new('ShaderNodeTexImage'); nodes.append(n); m.node_tree.nodes.active = n
c = sc.cycles; sc.render.engine = 'CYCLES'; c.device = 'CPU'; c.max_bounces = 5; c.diffuse_bounces = 4; c.use_adaptive_sampling = False; c.sample_clamp_indirect = 6; c.caustics_reflective = c.caustics_refractive = False; bk = sc.render.bake; bk.margin = 6; bk.use_clear = True; bk.target = 'IMAGE_TEXTURES'
def bake(img, typ, spp, **kw):
    for n in nodes: n.image = img
    c.samples = spp
    for a, b in kw.items(): setattr(bk, a, b)
    bpy.ops.object.bake(type=typ); log('baked', typ, spp); a = np.empty(img.size[0]*img.size[1]*4, np.float32); img.pixels.foreach_get(a); return a.reshape(img.size[1], img.size[0], 4)[..., :3]
C = bake(imc, 'DIFFUSE', 4, use_pass_direct=False, use_pass_indirect=False, use_pass_color=True)
L = bake(iml, 'DIFFUSE', SPP, use_pass_direct=True, use_pass_indirect=True, use_pass_color=False)
E = bake(ime, 'EMIT', 2)
np.savez('/home/user/r/bk_%s.npz' % name, C=C.astype(np.float16), L=L.astype(np.float16), E=E.astype(np.float16))
# 3. what surrounds it, for reflections
cam = bpy.data.cameras.new('env'); co = bpy.data.objects.new('env', cam); sc.collection.objects.link(co); co.location = ENV; co.rotation_euler = (1.5707963, 0, 0); cam.type = 'PANO'
try: cam.panorama_type = 'EQUIRECTANGULAR'
except Exception: cam.cycles.panorama_type = 'EQUIRECTANGULAR'
sc.camera = co; r = sc.render; r.resolution_x, r.resolution_y = 1024, 512; r.resolution_percentage = 100; c.samples = 48; c.use_denoising = True; sc.view_settings.view_transform = 'Raw' if False else 'Standard'; sc.view_settings.exposure = -2; sc.view_settings.look = 'None'; r.use_compositing = False; r.image_settings.file_format = 'PNG'; r.filepath = f'{OUT}/{name}_env.png'; bpy.ops.render.render(write_still=True); log('surroundings')
# 4. the shapes, small numbers only
def pack(o, uv=False):
    m = o.data; m.calc_loop_triangles(); nt = len(m.loop_triangles); li = np.empty(nt*3, np.int32); m.loop_triangles.foreach_get('loops', li); mi = np.empty(nt, np.int32); m.loop_triangles.foreach_get('material_index', mi); vi = np.empty(len(m.loops), np.int32); m.loops.foreach_get('vertex_index', vi); co_ = np.empty(len(m.vertices)*3, np.float32); m.vertices.foreach_get('co', co_); co_ = co_.reshape(-1, 3); nr = np.empty(len(m.loops)*3, np.float32); m.corner_normals.foreach_get('vector', nr); nr = nr.reshape(-1, 3)
    P = co_[vi[li]]; N = nr[li]; R = np.repeat(mi, 3); cols = [P, N]; 
    if uv: u = np.empty(len(m.loops)*2, np.float32); m.uv_layers['BAKEUV'].data.foreach_get('uv', u); u = u.reshape(-1, 2)[li]
    else: u = np.zeros((len(li), 2), np.float32)
    lo, hi = P.min(0) if len(P) else np.zeros(3), P.max(0) if len(P) else np.ones(3); q = np.round((P-lo)/np.maximum(hi-lo, 1e-6)*65535).astype(np.uint16); nq = np.clip(np.round(N*127), -127, 127).astype(np.int8); uq = np.clip(np.round(u*65535), 0, 65535).astype(np.uint16)
    row = np.zeros(len(li), dtype=[('p', '<u2', 3), ('m', '<u2'), ('n', 'i1', 3), ('x', 'i1'), ('u', '<u2', 2)]); row['p'], row['m'], row['n'], row['u'] = q, R, nq, uq; uniq, idx = np.unique(row, return_inverse=True); return uniq, idx.astype(np.uint32).ravel(), lo, hi
head, blob = {'env': ENV, 'groups': {}}, b''
for w, o in G.items():
    if not len(o.data.polygons): continue
    v, i, lo, hi = pack(o, w == 'dull'); ms = o.data.materials; tab = {}
    for q in np.unique(v['m']):
        m = ms[int(q)]; col_ = list(val(m, 'Base Color', (.8, .8, .8, 1)))[:3] if w != 'glow' else list(val(m, 'Emission Color', None) or val(m, 'Color', (1, 1, 1, 1)))[:3]; tab[int(q)] = [round(float(x), 4) for x in col_]+[round(float(val(m, 'Roughness', .5)), 3), round(float(val(m, 'Emission Strength', None) or val(m, 'Strength', 1) or 0), 2), m.name]
    head['groups'][w] = {'nv': len(v), 'ni': len(i), 'lo': [float(x) for x in lo], 'hi': [float(x) for x in hi], 'mats': tab, 'at': len(blob)}; blob += v.tobytes(); blob += b'\0'*(-len(blob) % 4); blob += i.tobytes()
j = json.dumps(head).encode(); j += b' '*(-len(j) % 4); open(f'{OUT}/{name}.bin', 'wb').write(len(j).to_bytes(4, 'little')+j+blob); log('shapes', {w: (g['nv'], g['ni']//3) for w, g in head['groups'].items()}, 'KB', (len(blob)+len(j))//1024)
