# Kit: materials, shapes, light and camera for the StewardMD pictures. Metres, Z up. Blender 5.3 as a module.
import bpy, bmesh, math, random, json, os, sys, time
from mathutils import Vector, Matrix, Euler, noise
from math import pi, sin, cos, sqrt, atan2, radians
A = '/home/user/assets/'; KH = '/home/claude/khronosgroup/glTF-Sample-Assets/Models/'
S = None; COL = None; _m = {}
def reset():
    global S, COL
    bpy.ops.wm.read_factory_settings(use_empty=True); _m.clear(); ASSETS.clear()
    S = bpy.context.scene; COL = S.collection; S.render.engine = 'CYCLES'; S.unit_settings.system = 'METRIC'
    return S
def srgb(h, a=1):
    if not isinstance(h, str): return (*h[:3], a)
    h = h.lstrip('#'); c = [int(h[i:i+2], 16)/255 for i in (0, 2, 4)]
    return tuple(x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4 for x in c) + (a,)

# ---------- node helper ----------
class N:
    def __init__(s, tree): s.t = tree; s.n = tree.nodes; s.l = tree.links
    def __call__(s, typ, _in=None, **kw):
        n = s.n.new(typ)
        for k, v in kw.items(): setattr(n, k, v)
        for k, v in (_in or {}).items(): s.set(n, k, v)
        return n
    def set(s, n, k, v):
        i = n.inputs[k]
        if isinstance(v, bpy.types.NodeSocket): s.l.new(v, i)
        elif isinstance(v, bpy.types.Node): s.l.new(v.outputs[0], i)
        elif isinstance(v, str): i.default_value = srgb(v)
        else: i.default_value = v
    def math(s, op, a, b=0, c=0, clamp=False): return s('ShaderNodeMath', {0: a, 1: b, 2: c}, operation=op, use_clamp=clamp).outputs[0]
    def ramp(s, f, *st, mode='LINEAR'):
        r = s('ShaderNodeValToRGB', {0: f}); e = r.color_ramp.elements; r.color_ramp.interpolation = mode
        while len(e) < len(st): e.new(.5)
        for x, (p, c) in zip(e, st): x.position = p; x.color = srgb(c) if isinstance(c, str) else ((c, c, c, 1) if not isinstance(c, tuple) else c)
        return r.outputs[0]
    def mix(s, f, a, b, mode='MIX'):
        m = s('ShaderNodeMix', data_type='RGBA', blend_type=mode, clamp_factor=True)
        s.set(m, 0, f); s.set(m, 6, a); s.set(m, 7, b); return m.outputs[2]
    def noise(s, scale=5, detail=4, rough=.55, vec=None, dist=0, dim='3D'):
        n = s('ShaderNodeTexNoise', {'Scale': scale, 'Detail': detail, 'Roughness': rough, 'Distortion': dist}, noise_dimensions=dim)
        if vec is not None: s.set(n, 'Vector', vec)
        return n.outputs[0]
    def obj(s): return s('ShaderNodeTexCoord').outputs['Object']
    def gen(s): return s('ShaderNodeTexCoord').outputs['Generated']
    def uv(s): return s('ShaderNodeTexCoord').outputs['UV']
    def pos(s): return s('ShaderNodeNewGeometry').outputs['Position']
    def map(s, v, scale=(1, 1, 1), rot=(0, 0, 0), loc=(0, 0, 0)): return s('ShaderNodeMapping', {'Vector': v, 'Scale': scale, 'Rotation': rot, 'Location': loc}).outputs[0]
    def bump(s, h, dist=.001, strength=1, normal=None):
        b = s('ShaderNodeBump', {'Height': h, 'Distance': dist, 'Strength': strength})
        if normal is not None: s.set(b, 'Normal', normal)
        return b.outputs[0]
    def edge(s, r=.003): return s('ShaderNodeBevel', {'Radius': r}, samples=3).outputs[0]
def mat(name, build=None, col=None, rough=.5, metal=0, **kw):
    if name in _m: return _m[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'); n = N(t)
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if col: b.inputs['Base Color'].default_value = srgb(col)
    for k, v in kw.items(): n.set(b, k.replace('_', ' '), v)
    if build: build(n, b)
    _m[name] = m; return m
IN = dict(coat='Coat Weight', coatr='Coat Roughness', trans='Transmission Weight', sss='Subsurface Weight', sheen='Sheen Weight')

# ---------- materials ----------
def paint(col, rough=.55, name=None, grain=.0004):   # rolled wall paint: faint orange peel, uneven tone
    def f(n, b):
        p = n.pos(); big = n.noise(.7, 5, .6, p); n.set(b, 'Base Color', n.mix(n.math('MULTIPLY', big, .16), col, '#8d8272', 'MULTIPLY'))
        n.set(b, 'Roughness', n.math('ADD', rough-.08, n.math('MULTIPLY', n.noise(3, 3, .5, p), .16))); n.set(b, 'Normal', n.bump(n.noise(260, 2, .5, p), grain, .6, n.bump(n.noise(1.6, 2, .5, p), .004, .35)))
    return mat(name or 'paint'+col+str(rough), f)
def plastic(col, rough=.38, name=None, coat=0, grain=.0002, scale=900):   # moulded plastic with a fine spark texture and rounded edges
    def f(n, b):
        o = n.obj(); n.set(b, 'Base Color', n.mix(n.math('MULTIPLY', n.noise(4, 4, .6, o), .1), col, '#777777', 'MULTIPLY')); n.set(b, 'Coat Weight', coat)
        n.set(b, 'Roughness', n.math('ADD', rough-.07, n.math('MULTIPLY', n.noise(9, 5, .65, o), .14))); n.set(b, 'Normal', n.bump(n.noise(scale, 1, .5, o), grain, .35, n.edge(.0025)))
        n.set(b, 'Subsurface Weight', .04); n.set(b, 'Subsurface Radius', (.01, .01, .01))
    return mat(name or 'plastic'+col+str(rough), f)
def metal(col='#c9cbcc', rough=.28, name=None, brush=0, coat=0):
    def f(n, b):
        o = n.obj(); v = n.map(o, (3, 3, 700) if brush == 1 else (700, 3, 3) if brush == 2 else (1, 1, 1)); g = n.noise(1 if brush else 14, 4, .6, v)
        n.set(b, 'Roughness', n.math('ADD', rough-.06, n.math('MULTIPLY', n.noise(11, 6, .7, o), .14))); n.set(b, 'Coat Weight', coat)
        n.set(b, 'Normal', n.bump(g, .00005 if brush else .0001, .4 if brush else .15, n.edge(.002)))
        if brush: n.set(b, 'Anisotropic', .5)
    return mat(name or f'metal{col}{rough}{brush}', f, col=col, metal=1)
def chrome(): return metal('#dfe2e4', .1, 'chrome')
def steel(): return metal('#b9bdbf', .3, 'steel', 1)
def blackmetal(): return metal('#2a2b2d', .42, 'blackmetal')
def brass(): return metal('#c69a4c', .24, 'brass')
def rubber(col='#1a1a1b'): return plastic(col, .72, 'rubber'+col, 0, .0004, 500)
def wood(c1='#7a4b2a', c2='#4d2c17', c3='#a06a3d', name=None, axis=0, rough=.42, scale=1, coat=.12, planks=None):
    def f(n, b):
        o = n.obj(); r = n('ShaderNodeObjectInfo').outputs['Random']; off = n('ShaderNodeVectorMath', {0: o, 1: n('ShaderNodeCombineXYZ', {0: n.math('MULTIPLY', r, 7), 1: n.math('MULTIPLY', r, 13), 2: n.math('MULTIPLY', r, 5)})}, operation='ADD').outputs[0]
        seam = None
        if planks:
            w, L = planks; br = n('ShaderNodeTexBrick', {'Vector': n.map(o, rot=(0, 0, pi/2) if axis == 1 else (0, 0, 0)), 'Scale': 1, 'Mortar Size': .0012, 'Mortar Smooth': .3, 'Brick Width': L, 'Row Height': w, 'Color1': (0, 0, 0, 1), 'Color2': (1, 1, 1, 1), 'Mortar': (.5, .5, .5, 1)}, offset=.37); seam = br.outputs['Fac']
            off = n('ShaderNodeVectorMath', {0: off, 1: n('ShaderNodeVectorMath', {0: br.outputs['Color'], 1: (9, 17, 5)}, operation='MULTIPLY').outputs[0]}, operation='ADD').outputs[0]
        st = [(.55, 9, 9), (9, .55, 9), (9, 9, .55)][axis]; v = n.map(off, tuple(x*scale for x in st))
        ring = n('ShaderNodeTexWave', {'Vector': v, 'Scale': .55, 'Distortion': 7, 'Detail': 4, 'Detail Scale': 1.1, 'Detail Roughness': .62}, bands_direction=['Y', 'X', 'X'][axis]).outputs[0]
        fine = n.noise(1, 3, .7, n.map(off, tuple((x*24 if x > 1 else 5)*scale for x in st))); big = n.noise(1.1, 3, .5, off)
        c = n.mix(ring, c1, c2); c = n.mix(n.ramp(big, (.35, 0), (.75, .8)), c, c3); c = n.mix(n.ramp(fine, (.42, .5), (.62, 0)), c, c2)
        if planks: c = n.mix(n.math('MULTIPLY', n('ShaderNodeSeparateColor', {0: br.outputs['Color']}).outputs[0], .35), c, c3); c = n.mix(seam, c, '#140b06')
        n.set(b, 'Base Color', c); n.set(b, 'Roughness', n.math('ADD', rough-.1, n.math('MULTIPLY', n.math('ADD', fine, n.noise(3, 4, .6, o)), .12))); n.set(b, 'Coat Weight', coat); n.set(b, 'Coat Roughness', .25)
        h = n.math('ADD', n.math('MULTIPLY', fine, .35), n.math('MULTIPLY', ring, .1)); 
        if planks: h = n.math('SUBTRACT', h, n.math('MULTIPLY', seam, 3))
        n.set(b, 'Normal', n.bump(h, .0006, .5, n.edge(.002)))
    return mat(name or 'wood'+c1+str(axis)+str(planks), f)
def fabric(col, name=None, scale=420, rough=.9, fold=0, col2=None, sheen=.35, stripes=None):   # woven cloth: threads seen up close, soft edge light
    def f(n, b):
        u = n.uv(); o = n.obj(); v = n.map(u, (scale, scale, scale)); w1 = n('ShaderNodeTexWave', {'Vector': v, 'Scale': .5, 'Distortion': .4, 'Detail': 1}, bands_direction='X').outputs[0]; w2 = n('ShaderNodeTexWave', {'Vector': v, 'Scale': .5, 'Distortion': .4, 'Detail': 1}, bands_direction='Y').outputs[0]
        h = n.math('MAXIMUM', w1, w2); tone = n.noise(5, 5, .65, o); c = n.mix(n.math('MULTIPLY', tone, .3), col, '#5a5148', 'MULTIPLY'); c = n.mix(n.math('MULTIPLY', n.math('SUBTRACT', 1, h), .35), c, col2 or '#3a342c', 'MULTIPLY')
        if stripes: sw = n('ShaderNodeTexWave', {'Vector': n.map(u, (stripes[1], 1, 1)), 'Scale': 1}, bands_direction='X').outputs[0]; c = n.mix(n.ramp(sw, (stripes[2], 0), (stripes[2]+.02, 1)), c, stripes[0])
        n.set(b, 'Base Color', c); n.set(b, 'Sheen Weight', sheen); n.set(b, 'Sheen Roughness', .5); n.set(b, 'Normal', n.bump(n.math('ADD', n.math('MULTIPLY', h, .6), n.math('MULTIPLY', n.noise(60, 3, .6, o), .5)), .0006, .6)); n.set(b, 'Specular IOR Level', .25)
    return mat(name or 'fabric'+col+str(scale), f, rough=rough)
def leather(col, name=None, rough=.45):
    def f(n, b):
        o = n.obj(); v = n('ShaderNodeTexVoronoi', {'Vector': o, 'Scale': 420, 'Randomness': 1}, feature='DISTANCE_TO_EDGE').outputs[0]; big = n.noise(7, 6, .65, o)
        n.set(b, 'Base Color', n.mix(n.math('MULTIPLY', big, .55), col, '#6d5a48', 'MULTIPLY')); n.set(b, 'Roughness', n.math('ADD', rough-.12, n.math('MULTIPLY', big, .28))); n.set(b, 'Normal', n.bump(n.ramp(v, (0, 0), (.12, 1)), .0006, .35, n.bump(n.noise(14, 4, .6, o), .002, .35))); n.set(b, 'Coat Weight', .08)
    return mat(name or 'leather'+col, f)
def glass(col='#ffffff', rough=0, name=None, ior=1.45, thin=False):
    def f(n, b):
        n.set(b, 'Transmission Weight', 1); n.set(b, 'IOR', ior)
        if thin:   # a window pane: light goes straight through, reflections stay
            out = next(x for x in n.n if x.type == 'OUTPUT_MATERIAL'); tr = n('ShaderNodeBsdfTransparent', {'Color': col}); gl = n('ShaderNodeBsdfGlossy', {'Roughness': max(rough, .01)}); fr = n('ShaderNodeFresnel', {'IOR': 1.5}); lp = n('ShaderNodeLightPath'); fac = n.math('MULTIPLY', n.math('MINIMUM', fr, .26), n.math('SUBTRACT', 1, lp.outputs['Is Shadow Ray'])); mx = n('ShaderNodeMixShader', {0: fac}); n.l.new(tr.outputs[0], mx.inputs[1]); n.l.new(gl.outputs[0], mx.inputs[2]); n.l.new(mx.outputs[0], out.inputs[0])
        else:   # solid glass bends what you see through it, but lets light through to what is inside and beneath, instead of a black shadow
            out = next(x for x in n.n if x.type == 'OUTPUT_MATERIAL'); tr = n('ShaderNodeBsdfTransparent', {'Color': col}); lp = n('ShaderNodeLightPath'); fac = n.math('MAXIMUM', lp.outputs['Is Shadow Ray'], n.math('MULTIPLY', lp.outputs['Is Diffuse Ray'], 1)); mx = n('ShaderNodeMixShader', {0: fac}); n.l.new(b.outputs[0], mx.inputs[1]); n.l.new(tr.outputs[0], mx.inputs[2]); n.l.new(mx.outputs[0], out.inputs[0])
    return mat(name or f'glass{col}{rough}{thin}', f, col=col, rough=rough)
def glow(col, power, name=None):
    def f(n, b): n.set(b, 'Emission Color', col); n.set(b, 'Emission Strength', power)
    return mat(name or f'glow{col}{power}', f, col='#000000' if power else col)
def img(path):
    i = bpy.data.images.get(os.path.basename(path)) or bpy.data.images.load(path); return i
def picture(path, rough=.5, emit=0, name=None, coat=0, bump=0):   # printed paper or a lit screen
    def f(n, b):
        t = n('ShaderNodeTexImage', {'Vector': n.uv()}, image=img(path), extension='EXTEND', interpolation='Cubic'); n.set(b, 'Coat Weight', coat)
        if emit: n.set(b, 'Emission Color', t.outputs[0]); n.set(b, 'Emission Strength', emit); b.inputs['Base Color'].default_value = (.01, .01, .012, 1)
        else: n.set(b, 'Base Color', t.outputs[0]); n.set(b, 'Normal', n.bump(n.noise(180, 3, .5, n.obj()), .0004, .3))
    return mat(name or 'pic'+path+str(emit)+str(rough), f, rough=rough)
def stone(col='#cfc7ba', col2='#a89f91', name=None, rough=.55, scale=1, pit=.001):
    def f(n, b):
        p = n.pos(); a = n.noise(1.4*scale, 8, .62, p, .6); g = n.noise(130*scale, 3, .7, p); c = n.mix(n.ramp(a, (.3, 0), (.72, 1)), col, col2); c = n.mix(n.ramp(g, (.38, .45), (.55, 0)), c, '#6f675b')
        n.set(b, 'Base Color', c); n.set(b, 'Roughness', n.math('ADD', rough-.1, n.math('MULTIPLY', a, .22))); n.set(b, 'Normal', n.bump(n.math('ADD', n.math('MULTIPLY', g, .4), a), pit, .5, n.edge(.004)))
    return mat(name or 'stone'+col, f)
def terrazzo(base='#d9d2c5', chips=('#8c8478', '#b9a88d', '#5e5a55', '#f1ece2'), name=None, rough=.22, tile=.6, joint='#a59d8e', size=70):
    def f(n, b):
        p = n.pos(); v = n('ShaderNodeTexVoronoi', {'Vector': p, 'Scale': size}); r = n('ShaderNodeSeparateColor', {0: v.outputs['Color']}); c = n.ramp(r.outputs[0], *[(i/len(chips), x) for i, x in enumerate(chips)], mode='CONSTANT')
        on = n.math('MULTIPLY', n.math('LESS_THAN', v.outputs['Distance'], n.math('MULTIPLY', r.outputs[1], .5)), n.math('GREATER_THAN', r.outputs[2], .35)); b1 = n.mix(n.math('MULTIPLY', n.noise(1.3, 6, .6, p), .25), base, '#8a7f70', 'MULTIPLY'); c = n.mix(on, b1, c)
        j = n('ShaderNodeTexBrick', {'Vector': p, 'Scale': 1, 'Mortar Size': .0016, 'Mortar Smooth': .2, 'Brick Width': tile, 'Row Height': tile}, offset=0).outputs['Fac'] if tile else 0
        n.set(b, 'Base Color', n.mix(j, c, joint) if tile else c); n.set(b, 'Roughness', n.math('ADD', rough-.05, n.math('MULTIPLY', n.noise(2.4, 7, .68, p), .16))); n.set(b, 'Normal', n.bump(n.math('SUBTRACT', n.math('MULTIPLY', n.noise(2, 3, .5, p), .35), j if tile else 0), .0008, .35))
    return mat(name or 'terrazzo'+base, f)
def tiles(col, size=(.15, .15), joint='#c9c5bb', name=None, rough=.14, vary=.1, axis='XZ', offset=0, bumpy=.0012):
    def f(n, b):
        p = n.pos(); s = n('ShaderNodeSeparateXYZ', {0: p}); q = n('ShaderNodeCombineXYZ', {0: s.outputs['XYZ'.index(axis[0])], 1: s.outputs['XYZ'.index(axis[1])]}); br = n('ShaderNodeTexBrick', {'Vector': q, 'Scale': 1, 'Mortar Size': .0018, 'Mortar Smooth': .5, 'Brick Width': size[0], 'Row Height': size[1], 'Color1': (0, 0, 0, 1), 'Color2': (1, 1, 1, 1)}, offset=offset); r = n('ShaderNodeSeparateColor', {0: br.outputs['Color']}).outputs[0]
        c = n.mix(n.math('MULTIPLY', r, vary), col, '#4b4438', 'MULTIPLY'); n.set(b, 'Base Color', n.mix(br.outputs['Fac'], c, joint)); n.set(b, 'Roughness', n.math('ADD', rough, n.math('MULTIPLY', br.outputs['Fac'], .5))); n.set(b, 'Coat Weight', .3)
        n.set(b, 'Normal', n.bump(n.math('SUBTRACT', n.math('ADD', n.math('MULTIPLY', n.noise(9, 2, .5, p), .5), n.math('MULTIPLY', r, .25)), br.outputs['Fac']), bumpy, .5))
    return mat(name or 'tiles'+col+axis+str(size), f)
def brick(c1='#9c4a30', c2='#7b3523', mortar='#b7a892', name=None, axis='XZ', size=(.23, .075), rough=.85):
    def f(n, b):
        p = n.pos(); s = n('ShaderNodeSeparateXYZ', {0: p}); q = n('ShaderNodeCombineXYZ', {0: s.outputs['XYZ'.index(axis[0])], 1: s.outputs['XYZ'.index(axis[1])]}); w = n('ShaderNodeVectorMath', {0: q, 1: n('ShaderNodeVectorMath', {0: n('ShaderNodeTexNoise', {'Vector': p, 'Scale': 14}).outputs[1], 'Scale': .006}, operation='SCALE').outputs[0]}, operation='ADD').outputs[0]
        br = n('ShaderNodeTexBrick', {'Vector': w, 'Scale': 1, 'Mortar Size': .006, 'Mortar Smooth': .35, 'Brick Width': size[0], 'Row Height': size[1], 'Color1': (0, 0, 0, 1), 'Color2': (1, 1, 1, 1)}); r = n('ShaderNodeSeparateColor', {0: br.outputs['Color']}).outputs[0]; g = n.noise(60, 5, .7, p); big = n.noise(.5, 6, .65, p)
        c = n.mix(r, c1, c2); c = n.mix(n.math('MULTIPLY', g, .4), c, '#3e1c12', 'MULTIPLY'); c = n.mix(br.outputs['Fac'], c, mortar); c = n.mix(n.ramp(big, (.45, 0), (.8, .45)), c, '#4a3c30', 'MULTIPLY')
        n.set(b, 'Base Color', c); n.set(b, 'Normal', n.bump(n.math('SUBTRACT', n.math('ADD', n.math('MULTIPLY', g, .4), n.math('MULTIPLY', r, .3)), br.outputs['Fac']), .008, .7))
    return mat(name or 'brick'+c1+axis, f, rough=rough)

# ---------- shapes ----------
def link(o, col=None): (col or COL).objects.link(o); return o
def mesh(name, v, f, m=None, uv=None, smooth=False, col=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(x) for x in v], [], f); me.validate(); o = bpy.data.objects.new(name, me); link(o, col)
    if m: me.materials.append(m)
    if uv is not None:
        l = me.uv_layers.new(name='UVMap'); 
        for p in me.polygons:
            for i in p.loop_indices: l.data[i].uv = uv[me.loops[i].vertex_index]
    if smooth: me.shade_smooth()
    return o
def frombm(name, bm, m=None, smooth=True, angle=40, col=None):
    me = bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); link(o, col)
    if m: 
        for x in (m if isinstance(m, (list, tuple)) else [m]): me.materials.append(x)
    if smooth: me.shade_smooth(); me.set_sharp_from_angle(angle=radians(angle))
    return o
def bevel(o, w=.006, seg=3, angle=35):
    b = o.modifiers.new('b', 'BEVEL'); b.width = w; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = radians(angle); b.harden_normals = True; b.use_clamp_overlap = True; return o
def sub(o, lv=2): x = o.modifiers.new('s', 'SUBSURF'); x.levels = x.render_levels = lv; return o
def solid(o, t=.002, off=-1): x = o.modifiers.new('t', 'SOLIDIFY'); x.thickness = t; x.offset = off; return o
def tf(o, loc=(0, 0, 0), rot=(0, 0, 0), sc=None):
    o.location = loc; o.rotation_euler = rot
    if sc: o.scale = sc if isinstance(sc, (tuple, list)) else (sc,)*3
    return o
def box(sx, sy, sz, loc=(0, 0, 0), m=None, r=.006, rot=(0, 0, 0), seg=3, base=True, name='box', uvs=1):   # loc: centre of the foot (base) or middle
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    if base: bmesh.ops.translate(bm, vec=(0, 0, sz/2), verts=bm.verts)
    uv = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        ax = max(range(3), key=lambda i: abs(f.normal[i])); a, b = [(1, 2), (0, 2), (0, 1)][ax]
        for l in f.loops: l[uv].uv = (l.vert.co[a]*uvs, l.vert.co[b]*uvs)
    o = frombm(name, bm, m, smooth=r > 0, angle=30); tf(o, loc, rot)
    if r: bevel(o, min(r, sx*.49, sy*.49, sz*.49), seg)
    return o
def cyl(r, h, loc=(0, 0, 0), m=None, r2=None, seg=48, bev=.002, rot=(0, 0, 0), name='cyl', base=True):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h, calc_uvs=True)
    if base: bmesh.ops.translate(bm, vec=(0, 0, h/2), verts=bm.verts)
    o = frombm(name, bm, m); tf(o, loc, rot)
    if bev: bevel(o, min(bev, h*.45, r*.45), 3, 50)
    return o
def ball(r, loc=(0, 0, 0), m=None, sc=(1, 1, 1), seg=32, name='ball'):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg//2, radius=r, calc_uvs=True); o = frombm(name, bm, m, angle=180); return tf(o, loc, sc=sc)
def lathe(pts, loc=(0, 0, 0), m=None, seg=72, rot=(0, 0, 0), smooth=True, name='lathe', fine=0, arc=2*pi):   # pts: (radius, height); fine > 0 rounds the outline
    if fine: pts = spline([(a, b, 0) for a, b in pts], fine); pts = [(p[0], p[1]) for p in pts]
    full = arc >= 2*pi-1e-6; k = seg if full else seg+1; v = []; f = []; uv = []; L = [0]
    for i in range(1, len(pts)): L.append(L[-1]+math.dist(pts[i], pts[i-1]))
    for i, (r, z) in enumerate(pts):
        for j in range(k): a = arc*j/seg; v.append((max(r, 1e-5)*cos(a), max(r, 1e-5)*sin(a), z)); uv.append((j/seg, L[i]/(L[-1] or 1)))
    for i in range(len(pts)-1):
        for j in range(seg): a, b = i*k+j, i*k+(j+1) % k; f.append((a, b, b+k, a+k))
    o = mesh(name, v, f, m, uv, False); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    if smooth: o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=radians(42))
    return tf(o, loc, rot)
def spline(P, n=8, closed=False):   # smooth curve through points
    P = [Vector(p) for p in P]; out = []; L = len(P)
    for i in range(L if closed else L-1):
        g = lambda j: P[j % L] if closed else P[max(0, min(L-1, j))]; a, b, c, d = g(i-1), g(i), g(i+1), g(i+2)
        for k in range(n): t = k/n; out.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    if not closed: out.append(P[-1])
    return out
def tube(P, r=.01, m=None, closed=False, fine=8, seg=12, name='tube', radii=None):
    q = spline(P, fine, closed) if fine else [Vector(p) for p in P]; cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = seg//4+1; cu.use_fill_caps = True; s = cu.splines.new('POLY'); s.points.add(len(q)-1)
    for i, p in enumerate(q): s.points[i].co = (*p, 1); s.points[i].radius = radii(i/(len(q)-1)) if radii else 1
    s.use_cyclic_u = closed; s.use_smooth = True; o = bpy.data.objects.new(name, cu); link(o)
    if m: cu.materials.append(m)
    return o
def extrude(P, h, loc=(0, 0, 0), m=None, r=.003, rot=(0, 0, 0), holes=(), name='ext', seg=3):   # flat outline pushed up by h
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    for ring in (P, *holes):
        s = cu.splines.new('POLY'); s.points.add(len(ring)-1); s.use_cyclic_u = True
        for i, p in enumerate(ring): s.points[i].co = (p[0], p[1], 0, 1)
    cu.extrude = max(h/2-r, 1e-4); cu.bevel_depth = r; cu.bevel_resolution = seg; cu.offset = -r; t = bpy.data.objects.new(name, cu); link(t); dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(t.evaluated_get(dg)); bpy.data.objects.remove(t); o = bpy.data.objects.new(name, me); link(o)
    for v in me.vertices: v.co.z += h/2
    me.materials.clear(); me.materials.append(m); me.shade_smooth(); me.set_sharp_from_angle(angle=radians(35)); return tf(o, loc, rot)
def rrect(w, h, r, n=8, cx=0, cy=0): return [(cx+sx*(w/2-r)+r*cos(a0+pi/2*i/n), cy+sy*(h/2-r)+r*sin(a0+pi/2*i/n)) for sx, sy, a0 in ((1, 1, 0), (-1, 1, pi/2), (-1, -1, pi), (1, -1, 3*pi/2)) for i in range(n+1)]
def circ(r, n=48, cx=0, cy=0): return [(cx+r*cos(2*pi*i/n), cy+r*sin(2*pi*i/n)) for i in range(n)]
def quad(w, h, loc=(0, 0, 0), m=None, rot=(pi/2, 0, 0), name='quad', curl=0, seg=1):   # a flat picture; stands facing -Y by default
    v, uv, f = [], [], []
    for j in range(seg+1):
        for i in range(seg+1): x, y = i/seg-.5, j/seg-.5; v.append((x*w, y*h, curl*(x*x*1.2+y*y*.6)+curl*.4*sin(x*5+y*3))); uv.append((i/seg, j/seg))
    for j in range(seg):
        for i in range(seg): a = j*(seg+1)+i; f.append((a, a+1, a+seg+2, a+seg+1))
    return tf(mesh(name, v, f, m, uv, seg > 1), loc, rot)
def grid(w, d, nx, ny, fz, m=None, loc=(0, 0, 0), rot=(0, 0, 0), name='grid', uvs=1):   # surface from a height function fz(x, y) or a point function returning (x, y, z)
    v, uv, f = [], [], []
    for j in range(ny+1):
        for i in range(nx+1): x, y = (i/nx-.5)*w, (j/ny-.5)*d; z = fz(x, y); v.append(z if isinstance(z, (tuple, Vector)) else (x, y, z)); uv.append((x*uvs, y*uvs))
    for j in range(ny):
        for i in range(nx): a = j*(nx+1)+i; f.append((a, a+1, a+nx+2, a+nx+1))
    return tf(mesh(name, v, f, m, uv, True), loc, rot)
def fbm(x, y, z=0, o=4): return noise.fractal(Vector((x, y, z)), .9, 2.1, o)
def cushion(w, d, h, loc=(0, 0, 0), m=None, rot=(0, 0, 0), seed=0, e=.32, wrinkle=.012, n=40, name='cushion', pinch=.08):   # a stuffed cushion: full middle, tight seams, creases that run to the corners
    v, uv, f = [], [], []
    for side in (1, -1):
        b = len(v)
        for j in range(n+1):
            for i in range(n+1):
                x, y = i/n*2-1, j/n*2-1; ed = max(0, (1-abs(x)**2.6))*max(0, (1-abs(y)**2.6)); z = ed**e*h/2; c = 1-pinch*(abs(x*y)**2) ; q = 1-.05*(1-abs(y))*(abs(x) > .9)
                wr = wrinkle*(fbm(x*2.2+seed, y*2.2, side*3, 4)+.6*sin((atan2(y, x)*9+seed)+fbm(x*3, y*3, seed)*4)*(abs(x)*abs(y))**.8)*min(1, ed*4)
                v.append((x*w/2*c, y*d/2*c, side*(z+wr))); uv.append((x*w/2, y*d/2))
        for j in range(n):
            for i in range(n): a = b+j*(n+1)+i; q = (a, a+1, a+n+2, a+n+1); f.append(q if side > 0 else q[::-1])
    o = mesh(name, v, f, m, uv, True); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bm.to_mesh(o.data); bm.free(); return tf(o, loc, rot)
def text(s, size=.05, loc=(0, 0, 0), m=None, rot=(pi/2, 0, 0), depth=.002, align='CENTER', font=None, bev=0):
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = s; cu.size = size; cu.extrude = depth; cu.bevel_depth = bev; cu.align_x = align; cu.align_y = 'CENTER'
    if font: cu.font = bpy.data.fonts.load(font, check_existing=True)
    o = bpy.data.objects.new('t', cu); link(o); cu.materials.append(m); return tf(o, loc, rot)
def group(objs, loc=(0, 0, 0), rot=(0, 0, 0), sc=1, name='g'):
    e = bpy.data.objects.new(name, None); link(e)
    for o in objs:
        if o.parent is None: o.parent = e
    return tf(e, loc, rot, sc)
class since:   # with since() as g: ... ; g.objs are the things made inside
    def __enter__(s): s.a = set(COL.objects); s.objs = []; return s
    def __exit__(s, *x): s.objs = [o for o in COL.objects if o not in s.a]
# ---------- things made once and set down many times ----------
ASSETS = {}
def asset(name, fn):
    global COL
    if name in ASSETS: return ASSETS[name]
    c = bpy.data.collections.new(name); old = COL; COL = c; bpy.context.scene.collection.children.link(c)
    try: fn()
    finally: COL = old
    bpy.context.scene.collection.children.unlink(c); ASSETS[name] = c; return c
def put(c, loc=(0, 0, 0), rot=0, sc=1, name=None):
    e = bpy.data.objects.new(name or c.name, None); e.instance_type = 'COLLECTION'; e.instance_collection = c; link(e); e.empty_display_size = .1
    return tf(e, loc, rot if isinstance(rot, (tuple, list)) else (0, 0, rot), sc)
def gltf(path, name, height=None, width=None):   # a free-licence model, stood on its foot
    if name in ASSETS: return ASSETS[name]
    c = bpy.data.collections.new(name); before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=path); new = [o for o in bpy.data.objects if o not in before]
    if name == 'vase': [bpy.data.objects.remove(o) for o in new if o.name.startswith(('Flowers1', 'GlassAlpha'))]; new = [o for o in bpy.data.objects if o not in before]   # the file holds two vases side by side
    lo, hi = Vector((1e9,)*3), Vector((-1e9,)*3); bpy.context.view_layer.update()
    for o in new:
        if o.type == 'MESH' and o.name[:9] != 'Icosphere':
            for q in o.bound_box: w = o.matrix_world@Vector(q); lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    k = height/(hi.z-lo.z) if height else width/max(hi.x-lo.x, hi.y-lo.y) if width else 1; e = bpy.data.objects.new(name+'_root', None); c.objects.link(e); e.scale = (k,)*3; e.location = (-(lo.x+hi.x)/2*k, -(lo.y+hi.y)/2*k, -lo.z*k)
    for o in new:
        for q in list(o.users_collection): q.objects.unlink(o)
        if o.name[:9] == 'Icosphere': bpy.data.objects.remove(o); continue
        c.objects.link(o)
        if o.parent is None: o.parent = e
    ASSETS[name] = c; return c
def khr(n): return f'{KH}{n}/glTF-Binary/{n}.glb'
def scatter(c, pts, name='sc'):   # pts: (loc, rotation euler, scale) ; light on memory
    for i, (l, r, s) in enumerate(pts): put(c, l, r, s, name)

# ---------- light, sky, camera ----------
def world(col=(.5, .55, .6), power=1, hdri=None, rot=0, cam=None):   # cam: what the camera sees instead, a colour
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; n = N(w.node_tree); bg = next(x for x in n.n if x.type == 'BACKGROUND')
    if hdri: t = n('ShaderNodeTexEnvironment', {'Vector': n.map(n('ShaderNodeTexCoord').outputs['Generated'], rot=(0, 0, rot))}, image=img(hdri)); n.set(bg, 0, t)
    else: n.set(bg, 0, col if isinstance(col, str) else (*col[:3], 1))
    n.set(bg, 1, power); return n, bg
def sky(elev=20, rot=0, power=.12, air=1, dust=1.5, ozone=1, disc=False, size=.545, ground=None):   # physical sky
    n, bg = world(); t = n('ShaderNodeTexSky'); types = [x.identifier for x in t.bl_rna.properties['sky_type'].enum_items]
    t.sky_type = 'MULTIPLE_SCATTERING' if 'MULTIPLE_SCATTERING' in types else 'NISHITA'; t.sun_elevation = radians(elev); t.sun_rotation = radians(rot); t.sun_disc = disc; t.sun_size = radians(size); t.air_density = air; t.ozone_density = ozone
    for a in ('aerosol_density', 'dust_density'):
        if hasattr(t, a): setattr(t, a, dust); break
    n.set(bg, 0, t); n.set(bg, 1, power); return n, bg, t
def sun(elev=20, rot=0, power=4, col='#ffe2b8', size=1.2):   # rot: compass direction the light comes from, 0 = +Y, 90 = +X
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = power; l.color = srgb(col)[:3]; l.angle = radians(size); o = bpy.data.objects.new('sun', l); link(o); d = Vector((sin(radians(rot))*cos(radians(elev)), cos(radians(rot))*cos(radians(elev)), sin(radians(elev)))); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); return o
def area(loc, to, size=(1, 1), power=100, col='#fff1de', shape='RECTANGLE', spread=180, cam=False):
    l = bpy.data.lights.new('area', 'AREA'); l.shape = shape; l.size = size[0]; l.size_y = size[1] if len(size) > 1 else size[0]; l.energy = power; l.color = srgb(col)[:3]; l.spread = radians(spread); o = bpy.data.objects.new('area', l); link(o); o.location = loc; o.rotation_euler = (Vector(to)-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); o.visible_camera = cam; return o
def point(loc, power=20, col='#ffd6a0', r=.03):
    l = bpy.data.lights.new('pt', 'POINT'); l.energy = power; l.color = srgb(col)[:3]; l.shadow_soft_size = r; o = bpy.data.objects.new('pt', l); link(o); o.location = loc; o.visible_camera = False; return o
def spot(loc, to, power=60, col='#ffd9ab', angle=70, blend=.6, r=.03):
    l = bpy.data.lights.new('sp', 'SPOT'); l.energy = power; l.color = srgb(col)[:3]; l.spot_size = radians(angle); l.spot_blend = blend; l.shadow_soft_size = r; o = bpy.data.objects.new('sp', l); link(o); o.location = loc; o.rotation_euler = (Vector(to)-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); o.visible_camera = False; return o
def camera(loc, to, fov=60, fstop=0, focus=None, level=True, shift=(0, 0)):   # level: uprights stay upright, the view is moved with lens shift like an architecture photo
    c = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', c); link(o); S.camera = o; loc, to = Vector(loc), Vector(to); c.sensor_fit = 'HORIZONTAL'; c.angle = radians(fov); d = to-loc; o.location = loc
    if level: h = Vector((d.x, d.y, 0)); o.rotation_euler = h.to_track_quat('-Z', 'Y').to_euler(); c.shift_y = d.z/h.length*c.lens/c.sensor_width+shift[1]; c.shift_x = shift[0]
    else: o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); c.shift_x, c.shift_y = shift
    c.clip_start = .02; c.clip_end = 20000
    if fstop: c.dof.use_dof = True; c.dof.aperture_fstop = fstop; c.dof.focus_distance = (Vector(focus)-loc).length if focus else d.length; c.dof.aperture_blades = 7
    return o
def fog(size=(40, 40, 10), loc=(0, 0, 0), density=.01, col='#ffffff', aniso=.4, fade=None):
    o = box(*size, loc, None, r=0, name='fog'); m = bpy.data.materials.new('fog'); m.use_nodes = True; n = N(m.node_tree)
    for x in list(n.n):
        if x.type == 'BSDF_PRINCIPLED': n.n.remove(x)
    out = next(x for x in n.n if x.type == 'OUTPUT_MATERIAL'); d = density
    if fade: z = n('ShaderNodeSeparateXYZ', {0: n.pos()}).outputs[2]; d = n.math('MULTIPLY', density, n('ShaderNodeMapRange', {0: z, 1: fade[0], 2: fade[1], 3: 1, 4: 0}).outputs[0])
    v = n('ShaderNodeVolumePrincipled', {'Density': d, 'Color': col, 'Anisotropy': aniso}); n.l.new(v.outputs[0], out.inputs['Volume']); o.data.materials.append(m); return o
def render(out, px=(900, 900), spp=48, exposure=0, look='AgX - Medium High Contrast', data=False, clamp=8, crop=None, alpha=False, bounces=8, glare=.12, depth=(1, 12)):
    r = S.render; r.resolution_x, r.resolution_y = px; r.resolution_percentage = 100; c = S.cycles; c.samples = spp; c.use_adaptive_sampling = True; c.adaptive_threshold = .015; c.adaptive_min_samples = min(16, spp); c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'; c.denoising_prefilter = 'ACCURATE'
    c.max_bounces = bounces; c.diffuse_bounces = min(5, bounces); c.glossy_bounces = 5; c.transmission_bounces = max(8, bounces); c.transparent_max_bounces = 24; c.sample_clamp_indirect = clamp; c.sample_clamp_direct = 0; c.caustics_reflective = c.caustics_refractive = False; c.blur_glossy = 1; r.film_transparent = alpha; c.use_light_tree = True; c.volume_bounces = 1
    c.texture_limit_render = 'OFF' if hasattr(c, 'texture_limit_render') else c.device; r.use_persistent_data = False; r.threads_mode = 'AUTO'
    v = S.view_settings; v.view_transform = 'AgX'; v.look = look; v.exposure = exposure
    if crop: r.use_border = r.use_crop_to_border = True; r.border_min_x, r.border_min_y, r.border_max_x, r.border_max_y = crop
    r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA' if alpha else 'RGB'; r.image_settings.color_depth = '8'; r.filepath = out; t = time.time(); bpy.ops.render.render(write_still=True); print('RENDER', os.path.basename(out), px, spp, round(time.time()-t, 1), 's', flush=True)
def depthpass(out, px=(600, 600), near=1, far=20, masks=None):   # R: nearness (parallax), G: water, B: leaves and cloth that move
    o0 = S.view_settings.view_transform; ov = bpy.data.materials.new('dp'); ov.use_nodes = True; n = N(ov.node_tree); out_ = next(x for x in n.n if x.type == 'OUTPUT_MATERIAL'); z = n('ShaderNodeCameraData').outputs['View Z Depth']; f = n.math('DIVIDE', n.math('SUBTRACT', n.math('DIVIDE', 1, z), 1/far), 1/near-1/far, clamp=True); idx = n('ShaderNodeObjectInfo').outputs['Object Index']
    e = n('ShaderNodeEmission', {0: n('ShaderNodeCombineColor', {0: f, 1: n.math('COMPARE', idx, 7, .1), 2: n.math('COMPARE', idx, 8, .1)})}); n.l.new(e.outputs[0], out_.inputs[0]); vl = bpy.context.view_layer; vl.material_override = ov; w = S.world; S.world = None; c = S.cycles
    keep = (c.samples, c.use_denoising); c.samples = 16; c.use_denoising = False; r = S.render; S.view_settings.view_transform = 'Raw'; r.resolution_x, r.resolution_y = px; r.image_settings.color_mode = 'RGB'; r.filepath = out; d = S.camera.data.dof.use_dof; S.camera.data.dof.use_dof = False
    vis = [o for o in S.objects if o.type == 'LIGHT' or o.name.startswith('fog') or o.name.startswith('pane')]; 
    for o in vis: o.hide_render = True
    bpy.ops.render.render(write_still=True)
    for o in vis: o.hide_render = False
    vl.material_override = None; S.world = w; S.view_settings.view_transform = o0; S.camera.data.dof.use_dof = d; c.samples, c.use_denoising = keep
def haze(y, col, a=.2, top=30, base=-8, w=600, soft=.6):   # a thin sheet of lit air standing at distance y; thicker near the ground. Much cheaper than real fog
    m = bpy.data.materials.new('haze'); m.use_nodes = True; n = N(m.node_tree); out = next(x for x in n.n if x.type == 'OUTPUT_MATERIAL'); z = n('ShaderNodeSeparateXYZ', {0: n.pos()}).outputs[2]
    f = n.math('MULTIPLY', n('ShaderNodeMapRange', {0: z, 1: base, 2: top, 3: 1, 4: 0}, interpolation_type='SMOOTHSTEP').outputs[0], a); lp = n('ShaderNodeLightPath'); f = n.math('MULTIPLY', f, n.math('MAXIMUM', lp.outputs['Is Camera Ray'], n.math('MAXIMUM', lp.outputs['Is Transmission Ray'], lp.outputs['Is Glossy Ray'])))
    e = n('ShaderNodeEmission', {0: col, 1: 1}); mx = n('ShaderNodeMixShader', {0: f}); t = n('ShaderNodeBsdfTransparent'); n.l.new(t.outputs[0], mx.inputs[1]); n.l.new(e.outputs[0], mx.inputs[2]); n.l.new(mx.outputs[0], out.inputs[0])
    o = quad(w, top-base+2, (0, y, (top+base)/2), m); o.name = 'fogplane'; o.visible_shadow = o.visible_diffuse = False; return o
def portal(loc, to, size):   # tells the renderer where daylight comes in, so rooms come out clean sooner
    o = area(loc, to, size, 1); o.data.cycles.is_portal = True; return o
