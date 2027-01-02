# Exports an exam-body GLB (skin NOT cut away, plain modest shorts, woman also gets a plain modest short top).
# Copies body MakeHuman UVs into TEXCOORD_1 (UVMap2) on clothing so derm.webp tints clothing too.
# Usage (run on *_l.blend):
#   blender -b out/man_l.blend --python-exit-code 3 --python tools/patient/exam.py -- man raw/man-exam.glb 2048 out/face-man-tex.png
#   blender -b out/woman_l.blend --python-exit-code 3 --python tools/patient/exam.py -- woman raw/woman-exam.glb 2048 out/face-woman-tex.png keephair
import bpy, bmesh, os, sys, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

a = sys.argv[sys.argv.index('--') + 1:]
who, out = a[0], a[1]
size = int(a[2]) if len(a) > 2 else 2048
tex = a[3] if len(a) > 3 else None
keep_hair = len(a) > 4
O = bpy.data.objects
ctx = bpy.context

# Swap painted face/skin texture (same as export.py).
if tex:
    im = bpy.data.images.load(tex)
    im.name = 'skin2'
    im.pack()
    for n in O['body'].active_material.node_tree.nodes:
        if n.type == 'TEX_IMAGE':
            n.image = im
    for n in (('brow',) if keep_hair else ('hair', 'brow')):
        if n in O:
            bpy.data.objects.remove(O[n], do_unlink=True)

def cos(kb):
    n = np.empty(len(kb.data) * 3)
    kb.data.foreach_get('co', n)
    return n

# Make teeth and tongue opaque.
for n in ('teeth', 'tongue'):
    m = O[n].active_material
    b = [x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'][0]
    for l in list(m.node_tree.links):
        if l.to_node == b and l.to_socket.name == 'Alpha':
            m.node_tree.links.remove(l)
    b.inputs['Alpha'].default_value = 1
    b.inputs['Roughness'].default_value = 0.35
    m.surface_render_method = 'DITHERED'

# Clean shape keys on meshes (same as export.py).
KEEP = []
for o in [x for x in O if x.type == 'MESH']:
    sk = o.data.shape_keys
    if sk:
        ks = sk.key_blocks
        b = cos(ks[0])
        mix = b.copy()
        face = []
        for k in list(ks)[1:]:
            d = cos(k) - cos(k.relative_key)
            if k.name.startswith('$') or not k.name[0].islower():
                mix += d * k.value
            elif np.abs(d).max() > 1e-5 and o.name != 'eyes':
                face.append((k.name, d))
        o.shape_key_clear()
        o.data.vertices.foreach_set('co', mix)
        o.shape_key_add(name='Basis', from_mix=False)
        for n, d in face:
            q = o.shape_key_add(name=n, from_mix=False)
            q.data.foreach_set('co', mix + d)
            q.value = 0
        if o.name == 'tongue':
            c = mix.reshape(-1, 3)
            y0, y1 = c[:, 1].min(), c[:, 1].max()
            f = np.clip((y1 - c[:, 1]) / (y1 - y0), 0, 1)[:, None]
            f = f * f * (3 - 2 * f)
            for n, dx in (('tongueOut', 0), ('tongueR', -0.012), ('tongueL', 0.012)):
                d = np.zeros_like(c)
                if n == 'tongueOut':
                    d[:, 1:2] = -0.030 * f
                    d[:, 2:3] = -0.010 * f ** 3
                else:
                    d[:, 0:1] = dx * f ** 2
                q = o.data.shape_keys.key_blocks[n] if n in o.data.shape_keys.key_blocks else o.shape_key_add(name=n, from_mix=False)
                q.data.foreach_set('co', (c + d).ravel())
                q.value = 0
        KEEP.append((o.name, len(face)))

# Exam body: keep ONLY the 'Hide helpers' mask (drop Delete.* clothes masks so NO skin is cut away).
body = O['body']
for m in [m for m in body.modifiers if m.type == 'MASK']:
    if m.vertex_group == 'body' and not m.invert_vertex_group:
        gi = {g.name: g.index for g in body.vertex_groups}
        i = gi['body']
        drop = [v.index for v in body.data.vertices if not any(g.group == i and g.weight > 0 for g in v.groups)]
        bm = bmesh.new()
        bm.from_mesh(body.data)
        bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[idx] for idx in drop], context='VERTS')
        bm.to_mesh(body.data)
        bm.free()
    body.modifiers.remove(m)

# Handle masks on any other mesh (lashes, etc.) as in export.py.
for o in [x for x in O if x.type == 'MESH' and x != body]:
    masks = [(m.vertex_group, m.invert_vertex_group) for m in o.modifiers if m.type == 'MASK']
    if masks:
        gi = {g.name: g.index for g in o.vertex_groups}
        drop = set()
        for n, inv in masks:
            i = gi[n]
            for v in o.data.vertices:
                w = any(g.group == i and g.weight > 0 for g in v.groups)
                if w == inv:
                    drop.add(v.index)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[idx] for idx in drop], context='VERTS')
        bm.to_mesh(o.data)
        bm.free()
        for m in [m for m in o.modifiers if m.type == 'MASK']:
            o.modifiers.remove(m)

# Exam clothing: plain mid-thigh shorts for both; woman also keeps plain modest short top.
rig = O['rig']
knee_z = rig.data.bones['lowerleg01.R'].head_local.z
hip_z = rig.data.bones['upperleg01.R'].head_local.z

def set_plain_mat(o, name, col, rough=0.88, spec=0.22):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1.0)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = spec
    o.data.materials.clear()
    o.data.materials.append(m)

def bisect_keep_above(o, z_world):
    """Neatly trims a garment at horizontal world z_world (keeps z >= z_world)."""
    mw = o.matrix_world
    mwi = mw.inverted()
    bm = bmesh.new()
    bm.from_mesh(o.data)
    co = mwi @ Vector((0.0, 0.0, z_world))
    no = (mwi.to_3x3() @ Vector((0.0, 0.0, 1.0))).normalized()
    res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_inner=True, clear_outer=False)
    # Remove any isolated vertices/wire edges left over.
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()

def tighten_above_cut(o, z_world, band=0.10, max_in=0.012):
    """Gently brings the loose lower hem of wool pants slightly closer to the thigh."""
    mw = o.matrix_world
    sc = mw.to_scale()[0]
    for v in o.data.vertices:
        z = (mw @ v.co).z
        if z < z_world + band:
            k = 1.0 - max(0.0, z - z_world) / band
            k = k * k
            v.co -= v.normal * (max_in * k / sc)
    o.data.update()

def copy_body_uv_layer(garment, body_obj, layer_name='UVMap2'):
    """Builds a second UV layer (TEXCOORD_1) on garment by sampling nearest body UV so derm.webp aligns on clothes."""
    bm_b = bmesh.new()
    bm_b.from_mesh(body_obj.data)
    bm_b.transform(body_obj.matrix_world)
    bm_b.faces.ensure_lookup_table()
    uv_lay = bm_b.loops.layers.uv.active
    bvh = BVHTree.FromBMesh(bm_b)

    def uv_at(p):
        loc, _, fi, _ = bvh.find_nearest(p)
        if fi is None:
            return (0.0, 0.0)
        f = bm_b.faces[fi]
        ls = list(f.loops)
        # Fan triangulate polygon to interpolate UV accurately.
        v0 = ls[0].vert.co
        uv0 = ls[0][uv_lay].uv
        best_uv = uv0
        best_d = 1e9
        for i in range(1, len(ls) - 1):
            v1, v2 = ls[i].vert.co, ls[i + 1].vert.co
            uv1, uv2 = ls[i][uv_lay].uv, ls[i + 1][uv_lay].uv
            e0, e1 = v1 - v0, v2 - v0
            ep = loc - v0
            d00, d01, d11 = e0.dot(e0), e0.dot(e1), e1.dot(e1)
            d20, d21 = ep.dot(e0), ep.dot(e1)
            den = d00 * d11 - d01 * d01
            if abs(den) < 1e-12:
                continue
            v = (d11 * d20 - d01 * d21) / den
            w = (d00 * d21 - d01 * d20) / den
            u = 1.0 - v - w
            pen = max(0.0, -u) + max(0.0, -v) + max(0.0, -w)
            if pen < best_d:
                best_d = pen
                cu, cv, cw = max(0.0, u), max(0.0, v), max(0.0, w)
                s = cu + cv + cw
                if s > 1e-9:
                    cu, cv, cw = cu / s, cv / s, cw / s
                best_uv = (cu * uv0.x + cv * uv1.x + cw * uv2.x, cu * uv0.y + cv * uv1.y + cw * uv2.y)
        return best_uv

    if layer_name in garment.data.uv_layers:
        g_uv = garment.data.uv_layers[layer_name]
    else:
        g_uv = garment.data.uv_layers.new(name=layer_name)
    mw = garment.matrix_world
    me = garment.data
    # Compute per-vertex UV first, then fall back to polygon centroid UV if a face crosses a body UV seam.
    v_uv = [uv_at(mw @ v.co) for v in me.vertices]
    for p in me.polygons:
        uvs = [v_uv[me.loops[li].vertex_index] for li in p.loop_indices]
        us = [q[0] for q in uvs]
        vs = [q[1] for q in uvs]
        if (max(us) - min(us)) > 0.22 or (max(vs) - min(vs)) > 0.22:
            c = mw @ p.center
            cuv = uv_at(c)
            for li in p.loop_indices:
                g_uv.data[li].uv = cuv
        else:
            for li, uv in zip(p.loop_indices, uvs):
                g_uv.data[li].uv = uv
    bm_b.free()

# Trim pants into clean mid-thigh plain exam shorts (modest: ~16 cm above knee for man, ~14 cm for woman).
legs = O['legs']
if legs.data.shape_keys:
    legs.shape_key_clear()
cut_shorts = knee_z + (0.16 if who == 'man' else 0.14)
# Apply subsurf on legs first so the horizontal hem is dense and ultra-smooth.
ctx.view_layer.objects.active = legs
for m in [m for m in legs.modifiers if m.type == 'SUBSURF']:
    bpy.ops.object.modifier_apply(modifier=m.name)
bisect_keep_above(legs, cut_shorts)
# Nudge lower shorts outward slightly (never inward!) so bare thigh skin never pokes through.
mw = legs.matrix_world
sc = mw.to_scale()[0]
for v in legs.data.vertices:
    z = (mw @ v.co).z
    if z < cut_shorts + 0.16:
        k = 1.0 - max(0.0, z - cut_shorts) / 0.16
        v.co += v.normal * (0.004 * k / sc)
legs.data.update()
set_plain_mat(legs, 'shorts_m', (0.28, 0.37, 0.41), rough=0.90)

# Gently seat waistband slightly without cutting into bare skin on man.
zs = [(mw @ v.co).z for v in legs.data.vertices]
z_top = max(zs)
for v in legs.data.vertices:
    z = (mw @ v.co).z
    if z > z_top - 0.04:
        k = (z - (z_top - 0.04)) / 0.04
        v.co += v.normal * (0.002 * k / sc)
legs.data.update()

# Handle top: remove for man; keep plain modest short top for woman (trimmed cleanly just at waist/high-hip).
if who == 'man':
    if 'top' in O:
        bpy.data.objects.remove(O['top'], do_unlink=True)
else:
    top = O['top']
    if top.data.shape_keys:
        top.shape_key_clear()
    ctx.view_layer.objects.active = top
    for m in [m for m in top.modifiers if m.type == 'SUBSURF']:
        bpy.ops.object.modifier_apply(modifier=m.name)
    # Trim the loose bottom flare right around the waist/top of shorts so it is a neat modest short top.
    waist_z = z_top - 0.02
    bisect_keep_above(top, waist_z)
    # Push lower hem slightly outward so belly/back skin never pokes through the top.
    tmw = top.matrix_world
    tsc = tmw.to_scale()[0]
    tzs = [(tmw @ v.co).z for v in top.data.vertices]
    tlo, thi = min(tzs), max(tzs)
    for v, z in zip(top.data.vertices, tzs):
        k = max(0.0, 1.0 - (z - tlo) / max(0.01, (thi - tlo) * 0.45))
        v.co += v.normal * (0.008 * k / tsc)
    top.data.update()
    set_plain_mat(top, 'exam_top_m', (0.34, 0.50, 0.54), rough=0.90)

# Clean vertex groups and remaining modifiers on non-body meshes.
bones = {b.name for b in rig.data.bones}
for o in [x for x in O if x.type == 'MESH']:
    for g in [g for g in o.vertex_groups if g.name not in bones]:
        o.vertex_groups.remove(g)
    if not o.data.shape_keys and o != body:
        ctx.view_layer.objects.active = o
        for m in [m for m in o.modifiers if m.type == 'SUBSURF']:
            bpy.ops.object.modifier_apply(modifier=m.name)
    for p in o.data.polygons:
        p.use_smooth = True

# Copy body UV coordinates onto clothing as TEXCOORD_1 (UVMap2) BEFORE body subsurf (faster, identical UVs).
for gname in ('legs', 'top'):
    if gname in O:
        copy_body_uv_layer(O[gname], body, 'UVMap2')

# Drop clear cornea shell over eye (same as export.py).
o = O['eyes']
bm = bmesh.new()
bm.from_mesh(o.data)
uv = bm.loops.layers.uv.active
bmesh.ops.delete(bm, geom=[v for v in bm.verts if all(l[uv].uv.x > 0.85 and l[uv].uv.y < 0.14 for l in v.link_loops)], context='VERTS')
bm.to_mesh(o.data)
bm.free()
o.active_material.name = 'eyes'

DROP = {'mouthRollLower', 'mouthRollUpper', 'mouthShrugLower', 'mouthShrugUpper', 'mouthPucker', 'mouthFunnel',
        'mouthDimpleLeft', 'mouthDimpleRight', 'mouthPressLeft', 'mouthPressRight', 'jawForward', 'jawLeft',
        'jawRight', 'cheekPuff', 'noseSneerLeft', 'noseSneerRight', 'eyeLookInLeft', 'eyeLookInRight',
        'eyeLookOutLeft', 'eyeLookOutRight'}

def fine(h):
    ks = h.data.shape_keys.key_blocks
    names = [k.name for k in ks if k.name not in DROP]
    pos = [cos(k) for k in ks if k.name not in DROP]
    arm = [m for m in h.modifiers if m.type == 'ARMATURE']
    rg = arm[0].object
    for m in list(h.modifiers):
        h.modifiers.remove(m)
    h.shape_key_clear()
    s = h.modifiers.new('s', 'SUBSURF')
    s.levels = s.render_levels = 1
    s.boundary_smooth = 'PRESERVE_CORNERS'
    def ev(p):
        h.data.vertices.foreach_set('co', p)
        h.data.update()
        dg = ctx.evaluated_depsgraph_get()
        dg.update()
        q = h.evaluated_get(dg)
        m = q.to_mesh()
        arr = np.empty(len(m.vertices) * 3)
        m.vertices.foreach_get('co', arr)
        q.to_mesh_clear()
        return arr
    res = [ev(p) for p in pos]
    h.data.vertices.foreach_set('co', pos[0])
    h.data.update()
    ctx.view_layer.objects.active = h
    bpy.ops.object.modifier_apply(modifier='s')
    h.data.vertices.foreach_set('co', res[0])
    h.shape_key_add(name='Basis', from_mix=False)
    for k, p in list(zip(names, res))[1:]:
        q = h.shape_key_add(name=k, from_mix=False)
        q.data.foreach_set('co', p)
        q.value = 0
    m = h.modifiers.new('Armature', 'ARMATURE')
    m.object = rg
    for p in h.data.polygons:
        p.use_smooth = True

# Skin well inside the shorts is never seen, and would poke through them at the bent hip.
lw = [(O['legs'].matrix_world @ v.co) for v in O['legs'].data.vertices]
lo, hi = min(p.z for p in lw) + 0.045, max(p.z for p in lw) - 0.035
bm = bmesh.new()
bm.from_mesh(body.data)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if lo < (body.matrix_world @ v.co).z < hi and abs((body.matrix_world @ v.co).x) < 0.2], context='VERTS')
bm.to_mesh(body.data)
bm.free()

fine(body)
if not keep_hair:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from crop import crop
    crop(body, O['eyes'])

# Scale images to keep final meshopt GLB comfortably under 2.6 MB.
for im in bpy.data.images:
    lim = size if im.name == 'skin2' else 512
    if im.size[0] > lim:
        im.scale(lim, int(lim * im.size[1] / im.size[0]))

for o in O:
    o.select_set(o.type in ('MESH', 'ARMATURE'))

print('EXAM_FACE', KEEP, [(o.name, len(o.data.vertices), [u.name for u in o.data.uv_layers]) for o in O if o.type == 'MESH'])
os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=out, export_format='GLB', use_selection=True,
    export_image_format='WEBP', export_image_quality=80,
    export_skins=True, export_morph=True, export_morph_normal=False,
    export_try_sparse_sk=True, export_animations=False,
    export_def_bones=False, export_influence_nb=4, export_yup=True,
    export_extras=False, export_apply=False,
)
print('EXAM_SIZE', os.path.getsize(out))
