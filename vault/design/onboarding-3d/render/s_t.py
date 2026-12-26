import sys, re; sys.path.insert(0, '/home/user/r')
from s_d import *; import k, tex
from PIL import Image, ImageDraw
RP = '/home/user/work/StewardMD/'
TONE = dict(college='#8fa393', ward='#51708a', duty='#b57d62', hosp='#90a3ab', phc='#cda768', clinic='#8b6f80', onco='#cc9d99')
def studio(tone, plinth=True, fov=27, cam=(1.25, -3.1, 1.25), at=(0, 0, .36), focus=None, fstop=9, key=95):
    k.reset(); c = TONE[tone]; m = paint(c, .9, 'cyc'+c, .0001); P = [(0, -6), (0, 1.5)]+[(.0+1.6*(1-cos(a)), 1.5+1.6*sin(a)) for a in [i*pi/2/16 for i in range(1, 17)]]+[(8, 3.1)]
    V = [(x, y, z-.12*plinth) for z, y in P for x in (-9, 9)]; mesh('cyc', V, [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(len(P)-1)], m, None, True)
    if plinth: st = stone('#ddd3c0', '#bdb09a', 'plinthst', .45, 2.2, .002); lathe([(0, -.12), (.62, -.12), (.635, -.11), (.635, -.012), (.62, 0), (0, 0)], m=st, seg=160)
    area((-2.6, -1.5, 3.0), (0, 0, .3), (1.8, 1.8), key, '#fff0dc'); area((2.8, .6, 1.9), (0, 0, .35), (.6, 1.8), key*.35, '#dfeaff'); area((.4, 2.2, 2.9), (0, 0, .5), (2.2, .5), key*.35, '#ffe9cf'); area((0, -4, 1.2), (0, 0, .3), (3, 2), key*.10, '#fff6ea'); world(hdri='/home/user/assets/hdri/studio.exr', power=.22, rot=1.2)
    camera(cam, at, fov, fstop=fstop, focus=focus or at, level=False)
def S(tone, **kw):
    def d(f):
        def g(): studio(tone, **kw); f()
        T3[f.__name__[2:]] = g; return f
    return d
T3 = {}
def scaled(fn, sc, loc=(0, 0, 0), rot=0, off=(0, 0, 0)):   # build something full size, then set it on the plinth smaller
    with since() as g: fn()
    objs = [o for o in g.objs if o.type != 'LIGHT']; [bpy.data.objects.remove(o) for o in g.objs if o.type == 'LIGHT']; e = group(objs, (0, 0, 0)); [setattr(o, 'location', o.location+Vector(off)) for o in objs if o.parent == e]; return tf(e, loc, (0, 0, rot), sc)
def fnt(s, b=1): return tex.ft(s, b)
def ui(name, draw, w=720, h=1480, bg='#faf6ec'):
    im = Image.new('RGB', (w, h), bg); d = ImageDraw.Draw(im); draw(im, d); return tex.save(im, 'ui_'+name+'.png')
def appbar(im, d, t, col='#0f3b38'):
    d.rectangle((0, 0, 720, 190), fill=col); m = Image.open(RP+'mark-white.png').convert('RGBA'); m.thumbnail((78, 78)); im.paste(m, (44, 88), m); d.text((140, 127), t, font=fnt(46), fill='#fff', anchor='lm')
def para(d, x, y, w, n, col='#8d8674', h=16, gap=34, seed=0): r = random.Random(seed); [d.rounded_rectangle((x, y+i*gap, x+w*(r.uniform(.72, 1) if i < n-1 else .5), y+i*gap+h), h//2, fill=col) for i in range(n)]
def phone(loc, rot=(0, 0, 0), path=None, sc=1, emit=1.15):   # a slab phone: metal band, glass face, camera pill; stands on its foot
    with since() as g:
        w, h = .0742, .1605; al = metal('#8a8178', .28, 'phoneband'); extrude(rrect(w, h, .0128, 12), .0078, (0, .0039, h/2), al, r=.0016, rot=(pi/2, 0, 0)); extrude(rrect(w-.0022, h-.0022, .0118, 12), .0004, (0, -.0038, h/2), plastic('#050607', .03, 'phoneglass', 1), r=.0001, rot=(pi/2, 0, 0)); P = rrect(w-.0062, h-.0062, .0098, 12); me = mesh('scr', [(x, -.00435, h/2+y) for x, y in P], [tuple(range(len(P)))], picture(path, .04, emit, None, 1), [((x/(w-.0062))+.5, y/(h-.0062)+.5) for x, y in P]); extrude(rrect(.021, .0062, .0031), .0002, (0, -.0044, h-.0105), plastic('#000000', .1, 'pill'), r=.00005, rot=(pi/2, 0, 0)); [box(.0012, .003, .014, (s*(w/2+.0003), 0, h*.68+i*.02), al, r=.0004) for s, i in ((1, 0), (-1, 0), (-1, -1))]
    e = group(g.objs, loc, rot, sc); return e
def bottle(loc, h=.12, r=.032, col='#8a4b1c', cap='#f1efe8', lab=None, rot=0, glassy=True):
    with since() as g:
        m = mat('amber'+col, col=col, rough=.03, Transmission_Weight=.92, IOR=1.5) if glassy else plastic(col, .3); lathe([(0, 0), (r*.92, 0), (r, .004), (r, h*.70), (r*.96, h*.77), (r*.55, h*.84), (r*.55, h*.95), (0, h*.95)], m=m); glassy and lathe([(0, .003), (r*.86, .003), (r*.9, h*.55), (0, h*.55)], m=mat('pills'+col, lambda n, b: n.set(b, 'Base Color', n.mix(n('ShaderNodeTexVoronoi', {'Vector': n.obj(), 'Scale': 90}).outputs[0], '#f4ecdc', '#b49a74')), rough=.6)); c = plastic(cap, .35); lathe([(r*.60, h*.85), (r*.68, h*.855), (r*.68, h*1.0), (r*.63, h*1.02), (0, h*1.02)], m=c); [box(.0011, .0014, h*.13, (r*.68*cos(a), r*.68*sin(a), h*.865), c, r=0, rot=(0, 0, a)) for a in [i*pi/24 for i in range(48)]]
        if lab: n = 40; V = [(r*1.006*cos(a), r*1.006*sin(a), z) for z in (h*.12, h*.62) for a in [-pi/2-1.35+2.7*i/n for i in range(n+1)]]; UV = [(i/n, z) for z in (0, 1) for i in range(n+1)]; mesh('lab', V, [(i, i+1, i+n+2, i+n+1) for i in range(n)], picture(lab, .55), UV, True)
    return group(g.objs, loc, (0, 0, rot))
def strip(loc, rot=0, col='#e8553d', n=5, seed=0, cap=None):   # a blister strip
    with since() as g:
        al = metal('#d3d6d8', .3, 'foil'); box(.048, .105, .0008, (0, 0, 0), al, r=.0003); pl = glass('#f4f8f8', .06, 'blist', thin=True)
        for i in range(2):
            for j in range(n): x, y = -.0115+i*.023, -.042+j*.021; (lathe([(0, 0), (.0066, 0), (.0066, .0025), (.0045, .004), (0, .0042)], (x, y, .0009), plastic(col, .4)) if not cap else (tube([(x-.005, y, .0042), (x+.0, y, .0042)], .0032, plastic(col, .2, None, .5), fine=0), tube([(x, y, .0042), (x+.005, y, .0042)], .0031, plastic(cap, .2, None, .5), fine=0))); lathe([(.0088, .0), (.0086, .0045), (.0065, .0062), (0, .0064)], (x, y, .0008), pl, seg=32)
    return group(g.objs, loc, rot if isinstance(rot, tuple) else (0, 0, rot))
def pen(a, b, col='#14233a', trim='brass'):
    a, b = Vector(a), Vector(b); d = (b-a); m = plastic(col, .12, None, .9); t = M(trim); q = lambda s: a+d*s; tube([q(0), q(.06), q(.12)], .0048, t, fine=0, seg=20, radii=lambda s: .15+.85*s); tube([q(.12), q(.58)], .0055, m, fine=0, seg=20); tube([q(.58), q(.60)], .006, t, fine=0, seg=20); tube([q(.60), q(1)], .0060, m, fine=0, seg=20); up = d.cross(Vector((0, 0, 1))).cross(d).normalized()*.0074; tube([q(.97)+up*.7, q(.95)+up, q(.72)+up], .0012, t, fine=0)
def sheetof(path, w, h, loc, rot=0, curl=.004, n=16): return quad(w, h, loc, picture(path, .75), (0, 0, rot), curl=curl, seg=n)
def paperstack(w, h, loc, rot, n=12): 
    for i in range(n): box(w, h, .0006, (loc[0]+R_.uniform(-.0012, .0012), loc[1]+R_.uniform(-.0012, .0012), loc[2]+i*.0009), plastic('#f4f0e4', .85, 'ppr'), r=0, rot=(0, 0, rot+R_.uniform(-.008, .008)))
SM = dict(cam=(.42, -1.02, .52), at=(0, 0, .085), fov=27, fstop=11, key=16)   # hand-sized things: a nearer camera, smaller lights
def small(tone, **kw):
    a = {**SM, **kw}
    def d(f):
        def g():
            studio(tone, False, a['fov'], a['cam'], a['at'], a.get('focus'), a['fstop'], a['key'])
            for o in list(S_().objects):
                if o.type == 'LIGHT': o.location *= .36; o.data.size *= .36; o.data.size_y *= .36
            st = stone('#ddd3c0', '#bdb09a', 'plinthst', .45, 7, .0008); lathe([(0, -.045), (.215, -.045), (.22, -.041), (.22, -.004), (.215, 0), (0, 0)], m=st, seg=160)
            for o in S_().objects:
                if o.name.startswith('cyc'): o.scale = (.375,)*3; o.location.z = -.045
            f()
        T3[f.__name__[2:]] = g; return f
    return d
S_ = lambda: bpy.context.scene
def stethoc(loc, rot=0, sc=1, col='#16181b'):   # stethoscope laid in a loose loop
    with since() as g:
        t = plastic(col, .42, 'tubing'+col, .15); ch = chrome(); P = [(-.05, -.085, .012), (0, -.105, .007), (.075, -.10, .006), (.125, -.045, .006), (.12, .03, .006), (.065, .07, .007), (.02, .072, .012)]; tube(P, .0048, t, fine=14, seg=20); j = Vector(P[-1])
        for s in (1, -1): tube([j, j+Vector((-.03, .012*s, .002)), j+Vector((-.075, .038*s, .003)), j+Vector((-.105, .048*s, .004))], .0040, t, fine=10, seg=16); q = j+Vector((-.105, .048*s, .004)); tube([q, q+Vector((-.045, .010*s, .001)), q+Vector((-.085, -.004*s, .0)), q+Vector((-.112, -.026*s, .002))], .0026, ch, fine=10); ball(.0055, q+Vector((-.112, -.026*s, .002)), plastic('#26282b', .3, 'eartip', .3), (1.2, .9, .9), 20)
        with since() as h:
            lathe([(0, .0), (.021, 0), (.0225, .0015), (.0225, .004), (.0195, .0065), (.012, .011), (.0075, .013), (.0075, .021), (.0135, .024), (.0165, .029), (.0165, .031), (.0145, .0315), (.0135, .0285), (0, .0265)], m=ch, seg=64); lathe([(.0222, .0008), (.0242, .001), (.0242, .0048), (.0222, .005)], m=plastic(col, .4, 'tubing'+col, .15)); cyl(.0036, .03, (.004, 0, .017), ch, rot=(0, pi/2, 0), bev=.0005)
        group(h.objs, (-.077, -.075, .001), (0, 0, -.35))
    return group(g.objs, loc, (0, 0, rot), sc)
# ---------------- medical college ----------------
@small('college')
def t_clinix(): stethoc((.0, .0, 0), .10, 1.0, '#173f5c'); ophth((-.03, .165, 0), .10); c = chrome(); tube([(-.085, .0, .006), (-.03, .0, .006)], .005, c, fine=0); [tube([(-.03, .0, .006), (-.012, s*.009, .006), (.095, s*.009, .006)], .0033, c) for s in (-1, 1)]
def omr(im, d):
    d.text((360, 70), 'PRACTICE TEST', font=fnt(44), fill='#7a2d1e', anchor='mm'); r = random.Random(3)
    for i in range(30):
        x, y = 70+(i // 15)*330, 150+(i % 15)*50; d.text((x, y), str(i+1), font=fnt(26), fill='#7a2d1e', anchor='mm')
        a = r.randrange(4)
        for j in range(4): d.ellipse((x+34+j*58, y-16, x+66+j*58, y+16), outline='#c98370', width=3, fill='#20242c' if j == a and i < 19 else None)
@small('college')
def t_prep(): [put(book(i, w, .215, .155), (.075, .07, .0+z), (pi/2, pi/2, .25+a)) for i, w, z, a in ((2, .042, .021, 0), (13, .034, .059, .1), (7, .030, .091, -.08))]; sheetof(ui('omr', omr, 720, 950, '#fbeee6'), .148, .21, (-.075, -.045, .003), .18, .003); pen((-.10, -.11, .010), (.01, -.01, .010), '#d9a021', 'steel'); clk((.09, .055, .107), .035); put(gltf(A+'app/none.glb', 'x'), (0, 0, 0)) if False else None
def clk(loc, r): # small brass alarm clock
    with since() as g:
        b = brass(); lathe([(0, 0), (r, 0), (r*1.03, .004), (r*1.03, r*.75), (r*.95, r*.8), (r*.93, r*.7), (0, r*.7)], (0, 0, 0), b); cyl(r*.93, .001, (0, 0, r*.705), mat('dial', col='#efe6d2', rough=.5), bev=0); ik = blackmetal(); [box(r*.05, r*.18, .001, (r*.75*sin(a), r*.75*cos(a), r*.71), ik, r=0, rot=(0, 0, -a)) for a in [i*pi/6 for i in range(12)]]; [group([box(r*.06, L, .001, (0, L/2-r*.1, 0), ik, r=0)], (0, 0, r*.725+i*.001), (0, 0, -a)) for i, (a, L) in enumerate(((-.9, r*.6), (.7, r*.85)))]; lathe([(0, r*.80), (r*.95, r*.79)], m=glass(name='clockglass', thin=True))
    e = group(g.objs, (loc[0], loc[1]+r*.4, loc[2]+r*1.18), (pi/2, 0, -.35)); [tube([(loc[0]+s*r*.45, loc[1], loc[2]+r*.3), (loc[0]+s*r*.6, loc[1], loc[2])], r*.09, brass(), fine=0) for s in (-1, 1)]; return e
def cutmesh(ob, co, no):
    for o in ob:
        bm = bmesh.new(); bm.from_mesh(o.data); r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=co, plane_no=no, clear_outer=True); e = [x for x in r['geom_cut'] if isinstance(x, bmesh.types.BMEdge)]; e and bmesh.ops.contextual_create(bm, geom=e); bm.to_mesh(o.data); bm.free()
    out = []
    for o in ob:
        if len(o.data.polygons): out.append(o)
        else: bpy.data.objects.remove(o)
    return out
def ctslice(): return RP+'atlas/'
@small('college', at=(0, 0, .13), cam=(.46, -1.05, .45))
def t_atlas():   # the real skull and neck, lifted from a sheet of CT slices on a light box
    B_ = bonemat(); ob = atlas('skel', B_, only='(?i)skull|cranium|mandib|frontal|parietal|occipital|temporal|sphenoid|ethmoid|maxilla|zygom|nasal|lacrimal|palatine|vomer|tooth|incisor|canine|molar|cervical|atlas|axis|hyoid|concha', skip='(?i)rib'); ob = cutmesh(ob, (0, 0, 1.47), (0, 0, -1)); e = group(ob, (0, .02, -1.44*.72+.028), (0, 0, -.42), .72); box(.36, .27, .022, (0, -.01, 0), steel(), r=.004); quad(.335, .245, (0, -.01, .0226), picture(ctsheet(), .25, 1.5), (0, 0, 0)); cyl(.010, .05, (.0, .045, .02), chrome())
def ctsheet():
    import glob; im = Image.new('RGB', (1000, 740), '#07090b'); L = sorted(glob.glob(RP+'atlas/ct-*head*axial/*.webp')+glob.glob(RP+'atlas/ct-*neck*axial/*.webp')+glob.glob(RP+'atlas/ct-*/*.webp')); L = L[::max(1, len(L)//40)] or []
    for i in range(12):
        if i < len(L): t = Image.open(L[i]).convert('RGB').resize((235, 235)); im.paste(t, (15+(i % 4)*245, 10+(i//4)*243))
    return tex.save(im, 'ctsheet.png')
def musclemat():
    def f(n, b): o = n.obj(); w = n.noise(1, 5, .7, n.map(o, (260, 260, 14))); g = n.noise(30, 4, .6, o); c = n.mix(n.ramp(w, (.35, 0), (.7, 1)), '#7d2320', '#b4473a'); c = n.mix(n.ramp(g, (.62, 0), (.8, .5)), c, '#e0b8a0'); n.set(b, 'Base Color', c); n.set(b, 'Subsurface Weight', .12); n.set(b, 'Subsurface Radius', (.006, .002, .001)); n.set(b, 'Coat Weight', .35); n.set(b, 'Coat Roughness', .25); n.set(b, 'Normal', n.bump(w, .0008, .6))
    return mat('muscle', f, rough=.42)
@small('college', at=(0, 0, .19), cam=(.2, -1.18, .42), fov=26)
def t_anatomotion():
    ob = atlas('armb', bonemat(), skip='foot|toe')+atlas('arm', musclemat(), skip='(?i)hallucis|foot|dorsal inteross.*foot|plantae|accessorius|digitorum brevis|digitorum longus|subscap'); keep = []
    for o in ob:
        zs = [v.co.z for v in o.data.vertices]
        if min(zs) < .62: bpy.data.objects.remove(o)
        else: keep.append(o)
    c = [v.co for o in keep for v in o.data.vertices]; x = sum(v.x for v in c)/len(c); y = sum(v.y for v in c)/len(c); z0 = min(v.z for v in c); s = .36/(max(v.z for v in c)-z0); [setattr(o, 'location', (-x, -y, -z0)) for o in keep]; group(keep, (0, 0, .035), (0, .0, .35), s); lathe([(0, 0), (.05, 0), (.052, .004), (.05, .012), (0, .014)], m=wood('#74451f', '#432411', '#9a632f', 'deskwood', 0, .32, 1, .3)); tube([(.0, .02, .012), (.0, .03, .22)], .003, chrome(), fine=0)
@S('college', cam=(1.5, -3.2, 1.7), at=(0, 0, .52), fov=26)
def t_tokos(): scaled(lambda: ctg((0, 0, 0)), .92, (0, 0, 0), .15)
@small('college', at=(0, 0, .13), cam=(.35, -1.08, .32))
def t_ophthalmos(): eyemodel((0, 0, 0), .55)
def irisf(q, b):   # hazel iris: fibres run out from the pupil, a dark ring at its rim
    x, y, z = [q('ShaderNodeSeparateXYZ', {0: q.obj()}).outputs[i] for i in range(3)]; dx, dz = q.math('SUBTRACT', x, .0295), q.math('SUBTRACT', z, 1.596)
    r = q.math('SQRT', q.math('ADD', q.math('MULTIPLY', dx, dx), q.math('MULTIPLY', dz, dz))); a = q.math('ARCTAN2', dz, dx); f = q.noise(1, 4, .75, q('ShaderNodeCombineXYZ', {0: q.math('MULTIPLY', a, 22), 1: q.math('MULTIPLY', r, 420), 2: 0}).outputs[0])
    c = q.mix(q.ramp(f, (.32, 0), (.68, 1)), '#8a5526', '#ecb468'); c = q.mix(q.ramp(q.math("MULTIPLY", r, 100), (.49, 0), (.60, 1)), c, '#3a2112'); c = q.mix(q.ramp(q.math("MULTIPLY", r, 100), (.21, 1), (.32, 0)), c, '#5a3418'); q.set(b, 'Base Color', c); q.set(b, 'Normal', q.bump(f, .0003, 1))
def eyemodel(loc, rot=0, H=.24):   # the atlas eye, opened to the side, enlarged as a teaching model
    with since() as g:
        def m(n):
            if 'sclera' in n: return mat('sclera', lambda q, b: (q.set(b, 'Base Color', q.mix(q.ramp(q.noise(260, 5, .7, q.obj()), (.60, 0), (.70, .55)), '#f1ebe0', '#b5483c')), q.set(b, 'Coat Weight', .8)), rough=.3, Subsurface_Weight=.2)
            if 'cornea' in n: return glass('#f8fcff', .0, 'corneag', thin=True)
            if 'iris' in n: return mat('iris', irisf, rough=.4)
            if 'lens' in n and 'ligament' not in n: return glass('#fff6da', .02, 'lensn', 1.2)
            if 'retina' in n: return mat('retinam', lambda q, b: q.set(b, 'Base Color', q.mix(q.noise(220, 5, .7, q.obj()), '#c7502f', '#e08a55')), rough=.45)
            return mat('ciliary', col='#d9b48e', rough=.5)
        ob = atlas('eye', m, skip='Anterior chamber'); c = Vector((.0295, -.0525, 1.596)); ob2 = []
        for o in ob:
            if re.search('sclera|retina', o['part']): ob2 += cutmesh([o], c+Vector((.0035, 0, .002)), (.80, -.10, .60))
            else: ob2.append(o)
        ob2 += [o for o in atlas('eyemus', musclemat(), skip='nerve')]+[o for o in atlas('eyemus', mat('nervem', col='#e8d9a8', rough=.45, Subsurface_Weight=.2), only='nerve')]; ob2 = cutmesh(ob2, (0, -.012, 1.596), (0, 1, 0)); s = H/.030*.62; [setattr(o, 'location', -c) for o in ob2]; e = group(ob2, (0, 0, .145), (0, 0, 0), s); q_ = (Vector((.0297, -.0621, 1.5958))-c)*s; lathe([(0, 0), (.0029*s, 0)], tuple(q_+Vector((0, 0, .145))), mat('pupilk', col='#050404', rough=.6), rot=(pi/2, 0, 0)); tube([(0, .03, .0), (0, .03, .06)], .006, brass(), fine=0); lathe([(0, 0), (.055, 0), (.057, .004), (.054, .014), (0, .016)], (0, .03, 0), wood('#74451f', '#432411', '#9a632f', 'deskwood', 0, .32, 1, .3))
    return group(g.objs, loc, (0, 0, rot))
@small('college', at=(0, 0, .12))
def t_otos():   # the inner ear, cast in resin, and an otoscope
    bpy.ops.import_scene.gltf(filepath=A+'app/labyrinth-1.glb'); o = [x for x in S_().objects if x.name.startswith('labyrinth')][0]; o.data.materials.clear(); o.data.materials.append(mat('laby', lambda n, b: n.set(b, 'Base Color', n.mix(n.noise(6, 4, .6, n.obj()), '#e2c89d', '#c99a66')), rough=.3, Coat_Weight=.6, Subsurface_Weight=.25, Subsurface_Radius=(.02, .01, .006))); p = o.parent; mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw; bpy.context.view_layer.update(); d = o.dimensions; e = group([o], (-.055, .03, .135), (0, 0, .5), .17/max(d)); tube([(-.055, .03, .0), (-.055, .03, .07)], .003, brass(), fine=0); lathe([(0, 0), (.042, 0), (.044, .004), (.041, .012), (0, .014)], (-.055, .03, 0), wood('#74451f', '#432411', '#9a632f', 'deskwood', 0, .32, 1, .3))
    with since() as g: b = plastic('#1c1e20', .4); c = chrome(); tube([(0, 0, 0), (0, 0, .11)], .0125, b, fine=0, seg=24); lathe([(.0125, .11), (.014, .112), (.014, .125), (.009, .135), (.009, .145)], m=c); lathe([(0, -.014), (.019, -.014), (.021, -.01), (.021, .004), (.018, .010), (.0135, .014), (.004, .045), (.0028, .045), (.010, .014)], (0, 0, .155), b, rot=(pi/2, 0, 0)); lathe([(0, 0), (.0185, .0005)], (0, .0145, .155), glass('#dff0ff', .0, 'lensg'), rot=(pi/2, 0, 0))
    group(g.objs, (.10, -.02, .013), (0, 1.45, .55))
@small('college', at=(0, 0, .12), cam=(.40, -1.08, .42))
def t_neuron(): brainmodel(0)
@small('college', at=(0, 0, .12), cam=(.40, -1.08, .42))
def t_neuronlit(): brainmodel(1)
def brainmodel(lit=0):
    def bm_(name, c1='#c98d7f', c2='#e2b3a2', les=False):
        def f(n, b):
            o = n.obj(); pt = n('ShaderNodeNewGeometry').outputs['Pointiness']; c = n.mix(n.noise(60, 4, .6, o), c1, c2); c = n.mix(n.ramp(pt, (.44, .85), (.51, 0)), c, '#6d2d2a'); w = n('ShaderNodeVectorMath', {0: o, 1: n('ShaderNodeVectorMath', {0: n('ShaderNodeTexNoise', {'Vector': o, 'Scale': 55, 'Detail': 4}).outputs['Color'], 1: (.030, .030, .030)}, operation='MULTIPLY').outputs[0]}, operation='ADD').outputs[0]; v = n.ramp(n('ShaderNodeTexVoronoi', {'Vector': w, 'Scale': 34}, feature='DISTANCE_TO_EDGE').outputs[0], (0, .42), (.030, 0)); v = n.math('MULTIPLY', v, n.ramp(n.noise(28, 3, .6, o), (.42, 0), (.62, 1))); c = n.mix(v, c, '#8f2d2a'); n.set(b, 'Base Color', c); n.set(b, 'Subsurface Weight', .22); n.set(b, 'Subsurface Radius', (.006, .002, .001)); n.set(b, 'Coat Weight', .5); n.set(b, 'Coat Roughness', .15)
            if les: n.set(b, 'Emission Color', '#ffb03a'); n.set(b, 'Emission Strength', .85)
        return mat(name, f, rough=.4)
    a = bm_('cortex'); ce = bm_('cereb', '#b97f72', '#d6a496'); st = mat('stem', col='#e6cdb4', rough=.4, Subsurface_Weight=.2, Coat_Weight=.4); L = bm_('lesion', '#d98a5a', '#f0b27a', True); ob = atlas('brain', lambda n: L if lit and re.search('Left (inferior frontal|precentral)', n) else ce if 'cerebell' in n.lower() else st if re.search('(?i)pons|medulla|midbrain|callos', n) else a); s = .215/.176; [setattr(o, 'location', (0, -.018, -1.543)) for o in ob]; group(ob, (0, 0, .03), (0, 0, -1.0), s); lathe([(0, 0), (.055, 0), (.057, .004), (.054, .014), (0, .016)], m=wood('#74451f', '#432411', '#9a632f', 'deskwood', 0, .32, 1, .3)); cyl(.004, .06, (0, .0, .01), brass())
@small('college', at=(0, 0, .12), cam=(.40, -1.02, .44))
def t_psyche():   # a quiet talk: an armchair, tissues, a warm lamp
    c = gltf(khr('SheenChair'), 'sheenchair', .20); put(c, (-.155, .02, 0), .62); put(c, (.155, .02, 0), -.62); 
    with since() as g: lathe([(0, 0), (.026, 0), (.027, .002), (.004, .006), (.004, .075), (.030, .078), (.031, .081), (0, .082)], m=wood('#74451f', '#432411', '#9a632f', 'deskwood', 0, .32, 1, .3)); box(.018, .012, .007, (.008, 0, .082), plastic('#dfe6e2', .6), r=.001); solid(grid(.012, .010, 8, 8, lambda x, y: .004+.8*abs(x)*.6+.002*sin(y*900), mat('tissue', col='#ffffff', rough=.9)), .0002).location = (.008, 0, .088)
    group(g.objs, (.0, -.075, 0)); lathe([(0, 0), (.02, 0), (.021, .002), (.003, .004), (.0025, .23), (0, .23)], (.0, .11, 0), brass()); lathe([(.026, .205), (.036, .206), (.026, .25), (.0258, .25), (.0355, .206)], (.0, .11, 0), mat('shade', col='#f3dfbd', rough=.8, Emission_Color='#ffca85', Emission_Strength=1.2)); point((0, .11, .225), .5, '#ffc98a', .01)
@small('college', at=(0, 0, .03), cam=(.30, -.86, .62), fov=27)
def t_narke(): airway((0, 0, 0), .15, .56) and None; e = S_().objects[-1]
@small('college', at=(0, 0, .15), cam=(.36, -1.12, .42))
def t_endolab():   # the control head of a flexible scope, its tube coiled beside it, a screen behind
    b = plastic('#1d2023', .38); c = chrome(); 
    with since() as g:
        lathe([(0, 0), (.018, 0), (.021, .02), (.019, .07), (.024, .085), (.025, .13), (.016, .15), (.013, .165), (.021, .172), (.021, .186), (.012, .19), (0, .188)], m=b)
        for i, r in enumerate((.026, .019)): lathe([(0, 0), (r, 0), (r*1.04, .003), (r, .007), (0, .008)], (.026+i*.010, 0, .108), plastic('#33383c', .4), rot=(0, pi/2, 0)); [ball(.0055, (.030+i*.010, r*cos(a), .108+r*sin(a)), plastic('#33383c', .4)) for a in [j*2*pi/5 for j in range(5)]]
        [lathe([(0, 0), (.0065, 0), (.0065, .009), (0, .010)], (0, -.024, .098+i*.022), plastic(x, .3), rot=(pi/2, 0, 0)) for i, x in enumerate(('#c93a2b', '#3b7fb0'))]
    group(g.objs, (.085, -.01, .035), (-.12, .28, -.4)); P = [(.083, -.01, .038), (.06, -.045, .012), (.0, -.10, .0055), (-.10, -.07, .0055), (-.15, .0, .0055), (-.08, .09, .0055), (.05, .085, .0055), (.12, .02, .0055), (.06, -.055, .012), (-.05, -.075, .012), (-.10, -.0, .011), (-.04, .055, .011), (.03, .03, .010), (.02, -.03, .016)]; tube(P, .0052, b, fine=16, seg=16); tube([(.02, -.03, .016), (.0135, -.045, .019)], .0056, c, fine=0); ball(.0032, (.0125, -.0465, .0192), glow('#eaf6ff', 14, 'tip'))
    box(.24, .012, .155, (-.02, .125, .07), b, r=.004); quad(.228, .143, (-.02, .1185, .1475), picture(scopeview(), .1, 1.5)); cyl(.006, .07, (-.02, .13, 0), c); lathe([(0, 0), (.045, 0), (.046, .003), (0, .006)], (-.02, .13, 0), c)
def scopeview():
    import base64; s = open(RP+'vault/design/onboarding-3d/src/gen.js').read(); m = re.search(r"SCOPE\s*=\s*'data:image/webp;base64,([^']+)'", s) or re.search(r'SCOPE\s*=\s*"data:image/webp;base64,([^"]+)"', s); im = Image.new('RGB', (1000, 630), '#050607')
    if m: import io; t = Image.open(io.BytesIO(base64.b64decode(m.group(1)))).convert('RGB'); q = min(t.size); t = t.crop(((t.width-q)//2, (t.height-q)//2, (t.width+q)//2, (t.height+q)//2)).resize((590, 590)); mk = Image.new('L', (590, 590), 0); ImageDraw.Draw(mk).ellipse((4, 4, 586, 586), fill=255); im.paste(t, (205, 20), mk)
    return tex.save(im, 'scopeview.png')
@small('college', at=(0, 0, .13), cam=(.40, -1.08, .38))
def t_osteon(): kneemodel((-.045, .02, 0), -.35, .80); box(.19, .050, .013, (.115, .077, 0), steel(), r=.003, rot=(0, 0, -.28)); box(.17, .012, .20, (.115, .075, .012), blackmetal(), r=.004, rot=(-.14, 0, -.28)); quad(.156, .186, (.1135, .0665, .1135), picture(kneefilm(), .3, 1.9), (pi/2-.14, 0, -.28)); goni((.05, -.115, 0))
def goni(loc):   # a steel goniometer
    with since() as g: c = steel(); lathe([(.010, 0), (.036, 0), (.036, .0012), (.010, .0012), (.010, 0)], m=c); [group([extrude(rrect(.016, .13, .008, 6, 0, .055), .0012, (0, 0, .0014*(i+1)), c, r=.0003)], (0, 0, 0), (0, 0, a)) for i, a in enumerate((1.35, -.95))]; cyl(.006, .006, (0, 0, 0), brass()); ik = blackmetal(); [box(.0005, .004, .0003, (.032*cos(a), .032*sin(a), .0013), ik, r=0, rot=(0, 0, a+pi/2)) for a in [i*pi/36 for i in range(72)]]
    return group(g.objs, loc)
# ---------------- night ward ----------------
@S('ward', cam=(1.7, -3.9, 1.9), at=(0, 0, .72), fov=26)
def t_icu(): scaled(lambda: ventilator((.0, 0, 0), -.2, arm=True), .98, (.05, 0, 0))
@S('ward', cam=(1.7, -3.0, 1.75), at=(0, 0, .33), fov=25)
def t_ward(): scaled(lambda: (hbed((0, 0, 0), 0, '#4f8f8a', .55, seed=5), clip((.10, -.52, .73), .3)), .52, (0, .02, 0), -.55)
@small('ward', at=(0, 0, .12), cam=(.45, -1.10, .42))
def t_codeblue(): scaled(lambda: defib((0, 0, 0)), .78, (0, 0, 0), -.28)
@S('ward', cam=(1.5, -3.3, 1.75), at=(0, 0, .52), fov=26)
def t_neo(): scaled(lambda: incubator((-.05, 0, 0)), .80, (0, 0, 0), -.22)
@small('ward', at=(0, 0, .06))
def t_dosecalc(): vial((-.06, .03, 0), .070, .019, '#7d3f9c', 'VIAL', '10 mL'); vial((-.115, -.01, 0), .055, .015, '#3b7fb0', 'VIAL', '5 mL'); syringe((.0, -.06, .0), .25); syringe((.055, .02, 0), .62, .78)
def vial(loc, h, r, cap, a, b_):
    with since() as g:
        lathe([(0, 0), (r*.94, 0), (r, .003), (r, h*.66), (r*.9, h*.74), (r*.52, h*.80), (r*.52, h*.86), (r*.66, h*.87), (r*.66, h*.93), (r*.5, h*.93), (r*.42, h*.78), (r*.9, h*.64), (r*.92, .005), (0, .004)], m=glass('#ffffff', .0, 'vialgl')); lathe([(0, .0035), (r*.95, .0045), (r*.95, h*.50), (0, h*.50)], m=mat('drugw', col='#f7fbfb', rough=.0, Transmission_Weight=1, IOR=1.33)); al = metal('#cfd2d4', .3, 'crimp'); lathe([(r*.68, h*.865), (r*.69, h*.94), (r*.4, h*.95)], m=al); lathe([(0, h*.945), (r*.62, h*.945), (r*.63, h*.96), (r*.63, h*1.0), (r*.58, h*1.01), (0, h*1.01)], m=plastic(cap, .35))
        n = 40; V = [(r*1.004*cos(q), r*1.004*sin(q), z) for z in (h*.14, h*.56) for q in [-pi/2-1.5+3.0*i/n for i in range(n+1)]]; mesh('lab', V, [(i, i+1, i+n+2, i+n+1) for i in range(n)], picture(tex.label('vl'+a+b_.replace(' ', ''), a, b_, '#fbfaf6', '#1c3a4c', 700, 330, cap), .5), [(i/n, z) for z in (0, 1) for i in range(n+1)], True)
    return group(g.objs, loc, (0, 0, .35))
def syringe(loc, rot=0, sc=1):
    with since() as g:
        cl = glass('#f3f7f8', .02, 'syrb', thin=True); w = plastic('#f3f5f4', .3); R = Matrix.Rotation(pi/2, 4, 'X'); 
        lathe([(.0088, 0), (.0088, .078), (.0072, .084), (.003, .086), (.003, .094), (.0018, .094), (.0018, .085), (.0078, .078), (.0078, 0), (.0088, 0)], (0, 0, .0095), cl, rot=(0, pi/2, 0)); lathe([(0, .036), (.0083, .037), (.0083, .080), (.0022, .085), (0, .085)], (0, 0, .0095), mat('drugw', col='#f7fbfb', rough=.0, Transmission_Weight=1, IOR=1.33), rot=(0, pi/2, 0)); lathe([(0, .030), (.0077, .030), (.0078, .036), (0, .037)], (0, 0, .0095), rubber(), rot=(0, pi/2, 0)); box(.074, .008, .0014, (-.007, 0, .0088), w, r=.0004); box(.074, .0014, .008, (-.007, 0, .0055), w, r=.0004); cyl(.0095, .002, (-.044, 0, .0095), w, rot=(0, pi/2, 0)); extrude(rrect(.012, .032, .005), .0018, (.0, 0, .0095), cl, r=.0004, rot=(0, pi/2, 0)); lathe([(.0036, .088), (.0042, .092), (.0030, .104), (0, .104)], (0, 0, .0095), plastic('#3f9a63', .3), rot=(0, pi/2, 0)); cyl(.0004, .036, (.103, 0, .0095), chrome(), rot=(0, pi/2, 0), bev=0, seg=12)
        ik = blackmetal(); [box(.0004, .0045 if i % 5 else .0075, .0001, (.012+i*.0032, -.0040 if i % 5 else -.0030, .0183), ik, r=0, rot=(-.42, 0, 0)) for i in range(20)]
    return group(g.objs, (loc[0], loc[1], loc[2]), (0, 0, rot), sc)
@S('ward', cam=(1.2, -3.2, 2.0), at=(0, 0, 1.35), fov=25, plinth=False)
def t_dosing(): ivpole((0, 0, 0), .2, 1.95, 2, 2)
@small('ward', at=(0, 0, .05), cam=(.36, -.92, .55))
def t_insulin(): insulinpen((-.02, -.045, 0), .30); gluco((.035, .045, 0), -.15); vial((-.115, .055, 0), .052, .015, '#e2711d', 'INSULIN', '10 mL')
def insulinpen(loc, rot):
    with since() as g: b = plastic('#1f5f86', .18, None, .7); lathe([(0, 0), (.0062, 0), (.0072, .004), (.0072, .018), (.0082, .020), (.0086, .10), (.0080, .102), (0, .102)], (-.10, 0, .009), b, rot=(0, pi/2, 0)); lathe([(.0078, .10), (.0078, .148), (.0052, .152), (.0052, .160), (0, .160)], (-.10, 0, .009), glass('#eef8ff', .01, 'syrb', 1.38), rot=(0, pi/2, 0)); lathe([(0, .104), (.0062, .104), (.0062, .146), (0, .146)], (-.10, 0, .009), mat('drugw', col='#f7fbfb', rough=.0, Transmission_Weight=1, IOR=1.33), rot=(0, pi/2, 0)); lathe([(0, 0), (.0068, 0), (.0068, .016), (0, .017)], (-.118, 0, .009), plastic('#e2711d', .3), rot=(0, pi/2, 0)); box(.014, .007, .0012, (-.066, -.0, .0170), plastic('#f5f5f0', .2), r=.0004); cyl(.0002, .010, (.06, 0, .009), chrome(), rot=(0, pi/2, 0), bev=0, seg=10)
    return group(g.objs, loc, (0, 0, rot))
def gluco(loc, rot):
    with since() as g:
        extrude(rrect(.056, .094, .018), .016, (0, 0, 0), plastic('#e9ecec', .25, None, .4), r=.004); extrude(rrect(.046, .044, .006), .001, (0, .014, .0158), plastic('#10171a', .1), r=.0002); im = Image.new('RGB', (440, 420), '#c9d6cd'); d = ImageDraw.Draw(im); d.text((220, 90), 'READY', font=fnt(74), fill='#1d2a27', anchor='mm'); d.polygon([(220, 160), (275, 270), (220, 330), (165, 270)], fill='#1d2a27'); quad(.040, .038, (0, .014, .01695), picture(tex.save(im, 'gluco.png'), .15, .5), (0, 0, 0)); [cyl(.0065, .0015, (x, -.028, .0158), plastic(c, .35)) for x, c in ((-.012, '#3b7fb0'), (.012, '#9aa5a8'))]; box(.007, .034, .0008, (0, .058, .007), plastic('#f4f2ea', .5), r=.0002); ball(.0022, (0, .073, .0080), mat('blood', col='#8c0f0f', rough=.05, Coat_Weight=1), (1, 1, .5))
    return group(g.objs, loc, (0, 0, rot))
@small('ward', at=(0, 0, .11), cam=(.38, -1.06, .42))
def t_electrolytes():   # blood tubes in a rack beside a drip bag
    with since() as g:
        w = plastic('#e8ebe8', .35); [box(.19, .055, .006, (0, 0, z), w, r=.002) for z in (0, .035, .066)]; [box(.006, .055, .072, (s*.092, 0, 0), w, r=.002) for s in (-1, 1)]
        for i, c in enumerate(('#d9a021', '#7d3f9c', '#3b7fb0', '#c93a2b', '#3f9a63')): x = -.066+i*.033; lathe([(0, .008), (.006, .009), (.0068, .015), (.0068, .10), (.006, .10), (.006, .015), (0, .010)], (x, 0, 0), glass('#ffffff', .0, 'vialgl')); lathe([(0, .0092), (.0063, .015), (.0063, .050), (0, .050)], (x, 0, 0), mat('bloodt', col='#5a0a0c', rough=.1)); i in (0, 3) and lathe([(0, .050), (.0063, .050), (.0063, .074), (0, .074)], (x, 0, 0), mat('serum', col='#e8c25a', rough=.05, Transmission_Weight=.7, IOR=1.33)); lathe([(.0078, .092), (.0084, .094), (.0084, .110), (.007, .113), (0, .1125)], (x, 0, 0), plastic(c, .35))
    group(g.objs, (.035, -.035, 0), (0, 0, .15)); ivbag((-.095, .06, .34), .92, label='') and None; tube([(-.095, .11, 0), (-.095, .11, .33), (-.095, .09, .345), (-.095, .06, .342)], .0035, chrome()); lathe([(0, 0), (.045, 0), (.047, .004), (0, .008)], (-.095, .11, 0), chrome())
@small('ward', at=(0, 0, .04), cam=(.34, -.92, .56))
def t_calculators():
    with since() as g:
        b = plastic('#2b2f33', .4); extrude([(-.045, -.075), (.045, -.075), (.045, .075), (-.045, .075)], .014, (0, 0, 0), b, r=.004); box(.074, .026, .003, (0, .052, .013), plastic('#8a9488', .15), r=.001); im = Image.new('RGB', (700, 220), '#b9c6b4'); ImageDraw.Draw(im).text((660, 118), 'CURB-65', font=fnt(120), fill='#1b221c', anchor='rm'); quad(.070, .022, (0, .052, .0162), picture(tex.save(im, 'calc.png'), .2, .15), (0, 0, 0)); ks = [['7', '8', '9', '/'], ['4', '5', '6', 'x'], ['1', '2', '3', '-'], ['0', '.', '=', '+']]
        for j, r in enumerate(ks):
            for i, t in enumerate(r): c = '#d98a2b' if t == '=' else '#5a6268' if i == 3 else '#e6e4dc'; box(.0155, .0135, .0045, (-.030+i*.020, .021-j*.020, .0125), plastic(c, .35), r=.0022); text(t, .0095, (-.030+i*.020, .021-j*.020, .0171), plastic('#1a1c1e' if c == '#e6e4dc' else '#ffffff', .4), (0, 0, 0), .0001, font=tex.F % 700)
    group(g.objs, (.035, -.01, 0), (0, 0, -.22)); sheetof(tex.sheet('scorep', seed=14), .13, .185, (-.07, .02, .002), .16, .003); pen((-.12, -.075, .008), (-.02, -.02, .008), '#7b1e17')
# ---------------- duty room ----------------
def maik(im, d):
    appbar(im, d, 'Ask MaiK'); d.rounded_rectangle((150, 250, 680, 400), 34, fill='#0f3b38'); d.text((190, 300), 'Fever for 6 days, new', font=fnt(38, 0), fill='#fff', anchor='lm'); d.text((190, 352), 'murmur. What next?', font=fnt(38, 0), fill='#fff', anchor='lm'); d.rounded_rectangle((40, 450, 640, 1020), 34, fill='#ffffff', outline='#e6dcc4', width=3); para(d, 84, 505, 500, 5, '#4d5a56', 18, 40, 1); para(d, 84, 735, 500, 6, '#a39c8a', 18, 40, 2); d.rounded_rectangle((40, 1300, 680, 1400), 50, fill='#ffffff', outline='#d8ccb0', width=3); d.text((90, 1350), 'Ask any clinical question', font=fnt(34, 0), fill='#8d8674', anchor='lm'); d.ellipse((590, 1310, 670, 1390), fill='#e59a3c')
@small('duty', at=(0, 0, .095), cam=(.26, -1.02, .36))
def t_askai(): phone((0, .01, .002), (-.20, 0, -.10), ui('maik', maik), 1.18); stand((0, .025, 0)); chai((.095, -.02, 0))
def stand(loc, sc=1):
    with since() as g: w = wood('#74451f', '#432411', '#9a632f', 'deskwood', 0, .32, 1, .3); extrude(rrect(.095, .07, .012), .012, (0, .012, 0), w, r=.003); box(.012, .010, .11, (0, .045, .01), brass(), r=.002, rot=(-.2, 0, 0))
    return group(g.objs, loc, (0, 0, 0), sc)
@small('duty', at=(0, 0, .03), cam=(.30, -.88, .62))
def t_startcase(): clip((-.03, .0, 0), .12) and None; pen((.115, -.11, .009), (.135, .03, .009)); stethoc((-.015, .01, .0085), .55, .62, '#5a1f2a')
def labrep(im, d): d.text((60, 70), 'LAB REPORT', font=fnt(48), fill='#143f63', anchor='lm'); d.text((660, 70), 'SAMPLE', font=fnt(30), fill='#b3261e', anchor='rm'); [(d.line((50, 140+i*70, 670, 140+i*70), fill='#cfd6da', width=2), d.rounded_rectangle((60, 164+i*70, 60+R_.randint(150, 290), 186+i*70), 9, fill='#5f6a70'), d.rounded_rectangle((430, 164+i*70, 510, 186+i*70), 9, fill='#c9543e' if i in (2, 5) else '#9aa5aa'), d.rounded_rectangle((570, 164+i*70, 650, 186+i*70), 9, fill='#cfd6da')) for i in range(11)]
@small('duty', at=(0, 0, .035), cam=(.32, -.90, .58))
def t_reasoning():
    sheetof(ui('labrep', labrep, 720, 1000, '#fbfaf5'), .165, .23, (-.03, .0, .002), .14, .003); 
    with since() as g: lathe([(.042, 0), (.046, .001), (.0465, .006), (.042, .008), (.0415, .004), (.042, 0)], m=brass(), seg=96); lathe([(0, .0085), (.02, .0080), (.042, .0045), (.02, .0008), (0, .0)], m=glass('#ffffff', .0, 'magl', 1.5), seg=96); tube([(.046, 0, .004), (.062, 0, .004)], .004, brass(), fine=0); tube([(.062, 0, .004), (.085, 0, .004), (.15, 0, .004)], .0075, wood('#4a2a16', '#2c170b', '#6b4025', 'maghandle', 0, .25, 3, .6), fine=0, radii=lambda t: .75+.35*sin(pi*t))
    group(g.objs, (-.015, .005, .038), (.10, .16, -.75)); 
@small('duty', at=(0, 0, .13), cam=(.36, -1.08, .32))
def t_dictate():   # a studio microphone on its desk stand
    s = steel(); 
    def mesh_(n, b): v = n.map(n.uv(), (90, 60, 1)); a = n('ShaderNodeTexChecker', {'Vector': v, 'Scale': 1}).outputs[1]; n.set(b, 'Base Color', n.mix(a, '#d2d5d7', '#3a3d40')); n.set(b, 'Normal', n.bump(a, .001, .8))
    with since() as g: lathe([(0, 0), (.026, 0), (.028, .004), (.028, .052), (.0265, .056)], m=plastic('#1d2023', .35, 'micbody', .3), seg=96); lathe([(.0275, .056), (.030, .058), (.030, .062), (.0275, .064)], m=brass(), seg=96); lathe([(.0275, .064), (.0285, .08), (.0285, .112), (.024, .128), (.012, .138), (0, .140)], m=mat('grille', mesh_, rough=.3, metal=1), seg=96, fine=6); [tube([(.029*cos(a), .029*sin(a), .064), (.0302*cos(a), .0302*sin(a), .10), (.020*cos(a), .020*sin(a), .134), (0, 0, .1425)], .0014, s) for a in (0, pi/2, pi, 3*pi/2)]; ball(.0022, (0, -.0283, .03), glow('#ff5a3c', 8, 'rec'))
    group(g.objs, (0, 0, .10), (-.15, 0, .3)); tube([(.045*cos(a), .012, .15+.045*sin(a)) for a in [pi+i*pi/16 for i in range(17)]], .003, s, fine=0); [cyl(.006, .012, (sx*.040, .012, .15), s, rot=(0, sx*pi/2, 0)) for sx in (-1, 1)]; cyl(.0045, .10, (0, .012, .005), s); lathe([(0, 0), (.058, 0), (.060, .004), (.057, .012), (.012, .018), (0, .018)], (0, .012, 0), plastic('#1d2023', .35, 'micbody', .3), seg=96); cable([(0, .05, .10), (.02, .08, .06), (.05, .09, .004), (.13, .06, .003), (.18, .10, .003)], .0025); sheetof(tex.sheet('dict', seed=22), .105, .148, (-.115, -.035, .002), .35, .003)
def openbook(loc, rot=0, sc=1, lp=None, rp=None):   # a thick book lying open, pages arching from the spine
    with since() as g:
        w, h = .165, .235; f = lambda x: .030*(1-math.exp(-abs(x)/.018))*(1-.55*(abs(x)/w)**1.6)+.004
        for s, p in ((-1, lp), (1, rp)):
            V, F, UV = [], [], []; n = 30
            for i in range(n+1): x = w*i/n; [V.append((s*x, y, f(x))) or UV.append(((x/w if s > 0 else 1-x/w), y/h+.5)) for y in (-h/2, h/2)]
            F = [(2*i, 2*i+2, 2*i+3, 2*i+1) if s > 0 else (2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(n)]; mesh('page', V, F, picture(p, .8), UV, True); V2 = [(s*w*i/n, y, z) for i in range(n+1) for y in (-h/2,) for z in (.002, f(w*i/n))]; mesh('edge', V2, [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(n)], mat('pageedge', lambda q, b: q.set(b, 'Base Color', q.mix(q('ShaderNodeTexWave', {'Vector': q.obj(), 'Scale': 420}, bands_direction='Z').outputs[0], '#cfc4a8', '#efe7d2')), rough=.9)); V3 = [(s*w, y, z) for y in (-h/2, h/2) for z in (.002, f(w))]; mesh('edge2', V3, [(0, 2, 3, 1)], mat('pageedge', rough=.9))
        box(2*w+.012, h+.012, .003, (0, 0, -.001), leather('#23424a', 'bookcover', .5), r=.001); tube([(.004, h/2, .012), (.002, .02, .012), (.006, -h/2, .014), (.010, -h/2-.035, .001)], .0022, fabric('#a5312a', 'ribbon2', 500), fine=10)
    return group(g.objs, loc, (0, 0, rot), sc)
def page(name, title, art=0):
    def f(im, d): d.text((70, 90), title, font=tex.ImageFont.truetype(tex.SER, 40), fill='#1f3f3b', anchor='lm'); art and (d.rounded_rectangle((70, 150, 650, 470), 18, outline='#1f3f3b', width=4), [d.rounded_rectangle((110+i*190, 190+(i % 2)*130, 260+i*190, 270+(i % 2)*130), 12, fill=['#dcece6', '#f3ddbf', '#f0cfc4'][i], outline='#1f3f3b', width=3) for i in range(3)], d.line((260, 230, 300, 330), fill='#1f3f3b', width=4), d.line((450, 350, 490, 250), fill='#1f3f3b', width=4)); para(d, 70, 520 if art else 160, 580, 13 if art else 23, '#8b8474', 10, 36, art)
    return ui('pg'+name, f, 720, 1025, '#f8f2e2')
@small('duty', at=(0, 0, .02), cam=(.22, -.92, .60))
def t_guidelines(): openbook((0, 0, 0), .10, .92, page('a', 'Sepsis', 1), page('b', 'First hour', 0)); pen((.10, -.135, .010), (.17, -.045, .010), '#1d2023')
def logpage(im, d): d.text((60, 80), 'LOGBOOK', font=fnt(50), fill='#143f3b', anchor='lm'); [(d.line((50, 150+i*62, 670, 150+i*62), fill='#c9bfa6', width=2), d.line([(70+j*9, 190+i*62-8*sin(j*1.3+i)*(j % 7 > 1)) for j in range(26 if i % 3 else 18)], fill='#2b3f66', width=3), i < 9 and d.line([(560, 186+i*62), (576, 200+i*62), (606, 168+i*62)], fill='#2f8a63', width=7)) for i in range(12)]; [d.line((x, 150, x, 900), fill='#c9bfa6', width=2) for x in (340, 520)]
@small('duty', at=(0, 0, .025), cam=(.28, -.92, .58))
def t_pglog(): openbook((-.015, .01, 0), .08, .86, ui('log1', logpage, 720, 1025, '#f8f2e2'), ui('log2', logpage, 720, 1025, '#f8f2e2')); stampobj((.135, -.09, 0), '#7b1e17'); pen((-.12, -.13, .008), (-.02, -.115, .008))
def stampobj(loc, col='#7b1e17', sc=1):
    with since() as g: w = wood('#8a4b28', '#5a2d15', '#a9673a', 'stampw', 2, .25, 3, .6); box(.05, .032, .010, (0, 0, .003), w, r=.002); box(.047, .029, .004, (0, 0, 0), rubber(col), r=.0005); lathe([(0, .012), (.013, .012), (.009, .022), (.008, .036), (.014, .050), (.0175, .062), (.014, .073), (0, .077)], m=w, fine=5)
    return group(g.objs, loc, (0, 0, .4), sc)
@small('duty', at=(0, 0, .17), cam=(.44, -1.20, .42), fov=26)
def t_research(): microscope((0, .01, 0), -.55, .92)
def microscope(loc, rot=0, sc=1):
    with since() as g:
        e = plastic('#ebeae4', .28, None, .3); dk = plastic('#24282b', .35); s = chrome(); extrude([(-.075, -.10), (.075, -.10), (.085, .07), (.05, .115), (-.05, .115), (-.085, .07)], .042, (0, 0, 0), e, r=.012); lathe([(0, 0), (.027, 0), (.029, .004), (.026, .012), (.02, .013)], (0, -.045, .042), dk); lathe([(0, .0132), (.02, .0132)], (0, -.045, .042), glow('#fff1d6', 5, 'mlamp')); tube([(0, .075, .04), (0, .085, .14), (0, .075, .24), (0, .04, .30)], .026, e, radii=lambda t: 1.15-.2*t); box(.15, .14, .010, (0, -.045, .135), dk, r=.003); box(.05, .06, .04, (0, .02, .10), dk, r=.006); box(.076, .026, .0012, (0, -.045, .1452), glass('#eaf6fa', .0, 'slide', thin=False), r=.0003); box(.018, .018, .0004, (0, -.045, .1465), mat('tissuep', col='#c25a94', rough=.3), r=0); lathe([(0, 0), (.03, 0), (.034, .010), (.030, .024), (0, .026)], (0, -.045, .218), dk, rot=(.20, 0, 0))
        for a, L in ((0, .045), (2.1, .036), (-2.1, .030)): d = Vector((sin(a)*.6, -cos(a)*.35-.1, -1)).normalized() if a else Vector((0, 0, -1)); p = Vector((sin(a)*.016, -.045-cos(a)*.004, .222)); tube([p, p+d*L*.55], .0095, s, fine=0, seg=20); tube([p+d*L*.55, p+d*L], .0095, s, fine=0, seg=20, radii=lambda t: 1-.55*t)
        box(.075, .09, .045, (0, -.012, .262), e, r=.014, rot=(.0, 0, 0)); [(tube([(x*.022, -.035, .295), (x*.028, -.105, .335)], .0135, dk, fine=0, seg=20), tube([(x*.028, -.105, .335), (x*.0295, -.122, .3445)], .016, dk, fine=0, seg=20), lathe([(0, 0), (.012, .001)], (x*.0296, -.1225, .3449), glass('#dff0ff', .0, 'lensg'), rot=(pi/2-.52, 0, 0))) for x in (-1, 1)]; [(lathe([(0, 0), (.022, 0), (.0235, .004), (.022, .012), (0, .013)], (x*.03, .085, .075), dk, rot=(0, x*pi/2, 0)), lathe([(0, .013), (.012, .013), (.012, .022), (0, .023)], (x*.03, .085, .075), s, rot=(0, x*pi/2, 0))) for x in (-1, 1)]
    return group(g.objs, loc, (0, 0, rot), sc)
@small('duty', at=(0, 0, .10), cam=(.34, -1.04, .38))
def t_cme():   # credits: a framed certificate, an hourglass
    w = wood('#74451f', '#432411', '#9a632f', 'framew', 2, .32, 2, .3); box(.175, .014, .235, (-.045, .06, 0), w, r=.004, rot=(-.16, 0, .12)); im = Image.new('RGB', (700, 1000), '#f6eed9'); d = ImageDraw.Draw(im); d.rectangle((34, 34, 666, 966), outline='#a5823f', width=5); d.text((350, 170), 'CPD', font=tex.ImageFont.truetype(tex.SER, 110), fill='#3a2a16', anchor='mm'); d.text((350, 280), 'CREDIT HOURS', font=fnt(44), fill='#3a2a16', anchor='mm'); [d.line((130+20*(i % 2), 390+i*60, 570-20*(i % 2), 390+i*60), fill='#9c8a68', width=3) for i in range(5)]; d.ellipse((280, 740, 420, 880), fill='#1d5a50'); d.line([(318, 812), (342, 838), (384, 786)], fill='#f6eed9', width=14); quad(.150, .208, (-.0442, .0538, .1155), picture(tex.save(im, 'cpd.png'), .5), (pi/2-.16, 0, .12))
    with since() as g:
        gl = glass('#ffffff', .0, 'vialgl'); prof = [(.026, .010), (.030, .025), (.027, .045), (.010, .062), (.003, .068), (.010, .074), (.027, .091), (.030, .111), (.026, .126)]; lathe(prof, m=gl, fine=6); sd = mat('sand', lambda n, b: n.set(b, 'Base Color', n.mix(n.noise(900, 2, .5, n.obj()), '#c98a3c', '#e8b768')), rough=.9); lathe([(0, .036), (.015, .026), (.0275, .019), (.0265, .0135), (0, .0125)], m=sd); lathe([(0, .092), (.0262, .092), (.0245, .088), (.009, .0745), (.0022, .0685), (0, .0685)], m=sd); cyl(.0007, .034, (0, 0, .034), sd, bev=0); [lathe([(0, 0), (.040, 0), (.042, .002), (.040, .009), (0, .010)], (0, 0, z), w) for z in (0, .126)]; [cyl(.0028, .118, (.035*cos(a), .035*sin(a), .009), brass(), bev=0) for a in (.5, 2.6, 4.7)]
    group(g.objs, (.105, -.025, 0))
def chat(im, d): appbar(im, d, 'Handover', '#204a63'); [(d.rounded_rectangle((40 if i % 2 == 0 else 190, 240+i*230, 530 if i % 2 == 0 else 680, 430+i*230), 30, fill='#ffffff' if i % 2 == 0 else '#dceae6', outline='#e2d8c0', width=2), para(d, 80 if i % 2 == 0 else 230, 280+i*230, 400, 4, '#8d8674', 14, 32, i)) for i in range(5)]
@small('duty', at=(0, 0, .095), cam=(.22, -1.04, .34))
def t_kxinbox(): phone((-.055, .02, .001), (-.18, 0, .35), ui('chat1', chat), 1.05); phone((.06, .0, .001), (-.18, 0, -.30), ui('chat2', lambda im, d: (chat(im, d), d.rectangle((0, 0, 720, 190), fill='#7a4a2c'), d.text((60, 127), 'Refer a patient', font=fnt(46), fill='#fff', anchor='lm'))), 1.05); stand((-.052, .045, 0), .9); stand((.063, .025, 0), .9); env((.0, -.085, 0))
def env(loc): e = plastic('#e9dcc0', .85, 'envp'); box(.13, .085, .002, loc, e, r=.0004, rot=(0, 0, .15)); cyl(.0085, .003, (loc[0]+.003, loc[1]-.002, .002), mat('wax', col='#9b1f1a', rough=.25, Coat_Weight=.6), seg=32); 
@small('duty', at=(0, 0, .03), cam=(.30, -.92, .56))
def t_review():
    im = Image.open(page('rev', 'Draft for review', 1)).convert('RGB'); d = ImageDraw.Draw(im); d.rounded_rectangle((330, 800, 660, 900), 14, outline='#2f7d5b', width=9); d.text((495, 850), 'APPROVED', font=fnt(56), fill='#2f7d5b', anchor='mm'); d.line((70, 580, 420, 590), fill='#c9402e', width=6); p = tex.save(im, 'rev.png'); paperstack(.16, .228, (-.03, 0, 0), .12, 10); sheetof(p, .16, .228, (-.03, 0, .0105), .12, .0015); stampobj((.105, -.065, 0), '#2f7d5b', 1.1); tube([(-.10, -.125, .016), (-.02, -.09, .016)], .004, plastic('#c9402e', .2, None, .7), fine=0)
# ---------------- specialist hospital ----------------
def heartmodel():
    def m(n):
        if re.search('vein|cava|cardiac|marginal vein|interventricular vein', n) and 'artery' not in n: return mat('veinm', lambda q, b: q.set(b, 'Base Color', q.mix(q.noise(60, 4, .6, q.obj()), '#4a4f7c', '#6f6f9e')), rough=.32, Coat_Weight=.6, Subsurface_Weight=.1)
        if re.search('coronary', n): return mat('corm', col='#a8241c', rough=.3, Coat_Weight=.6)
        if re.search('(?i)pulmonary (trunk|artery)', n): return mat('pulm', lambda q, b: q.set(b, 'Base Color', q.mix(q.noise(60, 4, .6, q.obj()), '#7d6f93', '#a08fae')), rough=.34, Coat_Weight=.6, Subsurface_Weight=.12)
        if re.search('(?i)aort|arch|brachio|carotid|subclav', n): return mat('aorm', lambda q, b: q.set(b, 'Base Color', q.mix(q.noise(60, 4, .6, q.obj()), '#c4594b', '#dd8a76')), rough=.34, Coat_Weight=.6, Subsurface_Weight=.15)
        def myo(q, b): o = q.obj(); f = q.noise(1, 6, .7, q.map(o, (130, 130, 40), (.5, .3, 0))); fat = q.ramp(q.noise(26, 5, .65, o), (.56, 0), (.68, .8)); c = q.mix(f, '#7a1f1c', '#ad3f35'); c = q.mix(fat, c, '#e0b45f'); q.set(b, 'Base Color', c); q.set(b, 'Normal', q.bump(q.math('ADD', q.math('MULTIPLY', f, .4), fat), .0012, .6)); q.set(b, 'Coat Weight', .7); q.set(b, 'Coat Roughness', .14); q.set(b, 'Subsurface Weight', .14); q.set(b, 'Subsurface Radius', (.006, .0015, .001))
        return mat('myo', myo, rough=.38)
    ob = atlas('heart', m, skip='(?i)abdominal|Descending|thoracic aorta|iliac|bifurc'); ob = cutmesh(ob, (0, 0, 1.395), (0, 0, 1)); ob = cutmesh(ob, (0, 0, 1.245), (0, 0, -1)); ob = cutmesh(ob, (.085, 0, 0), (1, 0, 0)); ob = cutmesh(ob, (-.045, 0, 0), (-1, 0, 0)); c = [v.co for o in ob for v in o.data.vertices]; lo, hi = [Vector([f(v[i] for v in c) for i in range(3)]) for f in (min, max)]; mid = (lo+hi)/2; s = .23/(hi.z-lo.z); [setattr(o, 'location', (-mid.x, -mid.y, -lo.z)) for o in ob]; group(ob, (0, .0, .035), (0, 0, .15), s); cyl(.004, .07, (0, 0, .01), brass()); lathe([(0, 0), (.055, 0), (.057, .004), (.054, .014), (0, .016)], m=wood('#74451f', '#432411', '#9a632f', 'deskwood', 0, .32, 1, .3))
@small('hosp', at=(0, 0, .14), cam=(.18, -1.12, .30))
def t_kxlearn(): heartmodel()
@small('hosp', at=(0, 0, .065), cam=(.36, -1.00, .46))
def t_kardiox():   # 12-lead ECG machine printing a strip
    with since() as g:
        e = enamel('#e4e7e6'); dk = plastic('#2f363b', .4); extrude([(-.105, 0), (.105, 0), (.105, .058), (-.02, .058), (-.105, .032)], .28, (-.14, 0, 0), e, r=.007, rot=(pi/2, 0, pi/2))
        with since() as s: extrude(rrect(.125, .072, .006), .002, (0, 0, 0), dk, r=.0005, rot=(pi/2, 0, 0)); screen(.117, .064, (0, -.0024, 0), monpic('ecgm', ('ecg', 'ecg')), emit=1.5)
        group(s.objs, (-.045, -.0625, .0457), (-1.274, 0, 0)); [box(.013, .010, .003, (.045+(i % 4)*.018, -.046-(i//4)*.018, .0488-.0055*(i//4)), plastic('#c3cbcd' if i != 7 else '#3f9a63', .4), r=.0015, rot=(.297, 0, 0)) for i in range(8)]; im = Image.new('RGB', (1700, 460), '#fcefe8'); d = ImageDraw.Draw(im); [d.line((x, 0, x, 460), fill='#f3c9b9' if x % 100 else '#e59c86', width=1 if x % 100 else 2) for x in range(0, 1700, 20)]; [d.line((0, y, 1700, y), fill='#f3c9b9' if y % 100 else '#e59c86', width=1 if y % 100 else 2) for y in range(0, 460, 20)]
        for r_ in range(3): P = [(x, 90+r_*145-62*math.exp(-(((x/190+r_*.0) % 1-.4)/.02)**2)+14*math.exp(-(((x/190) % 1-.445)/.02)**2)-9*math.exp(-(((x/190) % 1-.22)/.04)**2)-17*math.exp(-(((x/190) % 1-.68)/.06)**2)) for x in range(0, 1700, 2)]; d.line(P, fill='#1c2024', width=4)
        P = spline([(-.03, .06, .059), (-.03, .10, .075), (-.02, .135, .060), (.0, .16, .012), (.02, .20, .003)], 14)
        V, F, UV = [], [], []; Q = spline([(.03, .058), (.10, .064), (.155, .050), (.185, .012), (.24, .003), (.34, .0035)], 12); [((V.append((x, y0, z)), UV.append((i/(len(Q)-1), v))) and None) for i, (x, z, *_) in enumerate(Q) for y0, v in ((.02, 0), (.09, 1))]; F = [(2*i, 2*i+2, 2*i+3, 2*i+1) for i in range(len(Q)-1)]; mesh('ecgp', V, F, picture(tex.save(im, 'ecgpaper.png'), .7), UV, True)
        [cable([(-.14, .05-i*.012, .02), (-.19, .03-i*.02, .010), (-.17, -.10-i*.012, .003), (-.05+i*.03, -.15-.01*(i % 2), .004)], .0016, c) for i, c in enumerate(('#c93a2b', '#d9a021', '#3f9a63', '#1d2023'))]; [lathe([(0, 0), (.0075, 0), (.0075, .003), (.003, .005), (.003, .008), (0, .008)], (-.05+i*.03, -.15-.01*(i % 2), .001), plastic(c, .35)) for i, c in enumerate(('#c93a2b', '#d9a021', '#3f9a63', '#1d2023'))]
    group(g.objs, (-.045, .02, 0), (0, 0, -.12), .92)
@small('hosp', at=(0, 0, .135), cam=(.26, -1.10, .30))
def t_thorex(): box(.25, .035, .285, (0, .03, .012), steel(), r=.005, rot=(-.12, 0, 0)); quad(.225, .262, (0, .0085, .156), picture(tex.D+'cxr.png', .3, 1.7), (pi/2-.12, 0, 0)); box(.23, .008, .014, (0, .034, .275), blackmetal(), r=.002, rot=(-.12, 0, 0)); [box(.05, .10, .012, (s*.09, .03, 0), blackmetal(), r=.003) for s in (-1, 1)]; film2 = 0
@small('hosp', at=(0, 0, .075), cam=(.34, -.98, .42))
def t_sknx():   # a dermatoscope standing on skin with a mole
    def sk(n, b): o = n.obj(); a = n.noise(26, 5, .6, o); c = n.mix(a, '#a8704a', '#c48a62'); v = n('ShaderNodeTexVoronoi', {'Vector': o, 'Scale': 330}, feature='DISTANCE_TO_EDGE').outputs[0]; s = n('ShaderNodeSeparateXYZ', {0: n('ShaderNodeVectorMath', {0: o, 1: (.045, -.035, 0)}, operation='SUBTRACT').outputs[0]}); r = n.math('SQRT', n.math('ADD', n.math('POWER', s.outputs[0], 2), n.math('POWER', n.math('MULTIPLY', s.outputs[1], 1.3), 2))); r = n.math('ADD', r, n.math('MULTIPLY', n.math('SUBTRACT', n.noise(160, 3, .6, o), .5), .006)); mo = n.ramp(n.math('MULTIPLY', r, 50), (.40, 1), (.60, 0)); c = n.mix(n.math('MULTIPLY', mo, .92), c, n.mix(n.noise(240, 4, .7, o), '#3a1c10', '#6b3a22')); n.set(b, 'Base Color', c); n.set(b, 'Normal', n.bump(n.math('ADD', n.ramp(v, (0, 0), (.09, 1)), n.math('MULTIPLY', mo, 1.2)), .0009, .55)); n.set(b, 'Subsurface Weight', .3); n.set(b, 'Subsurface Radius', (.008, .003, .0015))
    P = [(0, 0), (.145, 0), (.15, .004), (.15, .024), (.142, .031), (.10, .034), (0, .036)]; lathe(P, (0, 0, .0), mat('skinm', sk, rough=.45, Coat_Weight=.12), seg=160); r = random.Random(4); [tube([(x, y, .034), (x+.003*cos(a), y+.003*sin(a), .038), (x+.011*cos(a), y+.011*sin(a), .0385)], .00016, plastic('#2a1a12', .4, 'hair'), fine=4, seg=4, radii=lambda t: 1.1-t) for x, y, a in [(r.uniform(-.1, .1), r.uniform(-.1, .1), r.uniform(-.5, .5)) for _ in range(70)]]
    with since() as g: b = plastic('#23282c', .35); c = chrome(); lathe([(.016, 0), (.0165, .010), (.024, .026), (.030, .030), (.031, .046), (.027, .050), (.022, .050), (.020, .034), (.0145, .010), (.0145, 0)], m=b, seg=96); lathe([(0, .001), (.0145, .001)], m=glass('#ffffff', .0, 'lensg')); lathe([(0, .049), (.012, .0505), (.0215, .049)], m=glass('#ffffff', .0, 'lensg')); lathe([(.0305, .034), (.0318, .036), (.0318, .041), (.0305, .043)], m=c, seg=96); tube([(.026, 0, .038), (.05, 0, .043), (.125, 0, .060)], .0105, b, fine=8, seg=20, radii=lambda t: .8+.25*sin(pi*min(1, t*1.1))); [ball(.0013, (.0165*cos(a), .0165*sin(a), .012), glow('#fff6e6', 16, 'dled')) for a in [i*pi/6 for i in range(12)]]
    group(g.objs, (-.03, .015, .0365), (0, 0, .35), 1.05)
@small('hosp', at=(0, 0, .15), cam=(.44, -1.14, .36))
def t_retinalscan():   # a table-top retinal camera with the eye it sees on the screen
    e = enamel('#e8eae7'); dk = plastic('#23282c', .35); 
    with since() as g: extrude(rrect(.17, .22, .02), .03, (0, 0, 0), e, r=.007); box(.08, .09, .07, (0, .0, .03), e, r=.015); extrude(rrect(.13, .105, .03), .19, (0, .10, .155), e, r=.014, rot=(pi/2, 0, 0)); lathe([(.034, 0), (.036, .03), (.032, .034), (.026, .034), (.024, .010), (0, .008)], (0, .10, .155), dk, rot=(-pi/2, 0, 0)); extrude(rrect(.125, .10, .008), .010, (0, -.098, .175), dk, r=.003, rot=(pi/2-.12, 0, 0)); quad(.112, .088, (0, -.1092, .1762), picture(fundus(), .1, 1.6), (pi/2-.12, 0, 0)); lathe([(0, 0), (.011, 0), (.008, .015), (.006, .035), (.010, .05), (0, .056)], (.055, -.075, .03), dk); [cyl(.006, .23, (s*.075, .175, .0), chrome()) for s in (-1, 1)]; tube([(-.075, .175, .225), (0, .165, .235), (.075, .175, .225)], .007, dk); box(.05, .03, .012, (0, .165, .095), enamel('#f6f5ef'), r=.005); box(.16, .012, .012, (0, .175, .088), chrome(), r=.003); box(.2, .06, .012, (0, .165, 0), e, r=.004)
    group(g.objs, (0, -.02, 0), (0, 0, .62), .98)
def fundus():
    import numpy as np; from PIL import ImageFilter; p = tex.D+'fundus.png'
    if os.path.exists(p): return p
    N_ = 900; y, x = np.mgrid[0:N_, 0:N_]/N_*2-1; r = np.hypot(x, y); rng = np.random.default_rng(6); nz = np.asarray(Image.fromarray((rng.random((90, 90))*255).astype('uint8')).resize((N_, N_), 3)).astype(float)/255; im = np.stack([.80-.18*r, .33-.10*r, .12-.03*r], -1)*(.86+.28*nz[..., None]); mac = np.exp(-(((x+.18)/.17)**2+((y-.02)/.17)**2))[..., None]; im *= 1-.42*mac; dx, dy = x-.42, y; dr = np.hypot(dx, dy*.92); disc = 1/(1+np.exp((dr-.135)/.008)); im = im*(1-disc[..., None])+np.array([.98, .80, .52])*disc[..., None]; cup = 1/(1+np.exp((dr-.055)/.012)); im += cup[..., None]*np.array([.02, .12, .25]); out = Image.fromarray((np.clip(im, 0, 1)*255).astype('uint8')); d = ImageDraw.Draw(out); r_ = random.Random(2)
    def br(px, py, a, w, L, col, depth):
        n = int(L*N_/9); 
        for i in range(n): q = (px+9*cos(a), py+9*sin(a)); d.line((px, py, *q), fill=col, width=max(1, int(w))); px, py = q; a += r_.uniform(-.10, .10)+.030*(1 if sgn*ud > 0 else -1); w *= .985; (depth and r_.random() < .05) and br(px, py, a+r_.choice((-.6, .6)), w*.62, L*.5, col, depth-1)
    for ud in (-1, 1):
        for a0, sgn, w in ((pi+.95*-ud, 1, 9), (pi+1.25*-ud, 1, 7), (0+1.0*ud, -1, 7), (pi+.75*-ud, 1, 6)): br(N_*.71, N_*.5, a0, w, .75, '#8e1712', 2); br(N_*.705, N_*.5, a0+.12, w*1.25, .72, '#63100f', 2)
    out = out.filter(ImageFilter.GaussianBlur(1.6)); m = Image.fromarray((np.clip((.95-r)/.02, 0, 1)*255).astype('uint8')); bg = Image.new('RGB', (1150, 900), '#050506'); bg.paste(out, (125, 0), m); return tex.save(bg, 'fundus.png')
@small('hosp', at=(0, 0, .02), cam=(.26, -.88, .62))
def t_surgx(): instruments((0, 0, 0), .12, '#1f6f6a', 2, .38, .28) if 0 else None; tr = steel(); lathe([(0, 0), (.1, 0)], m=tr) if 0 else None; extrude(rrect(.37, .245, .03), .004, (0, 0, .0), tr, r=.001); tube([(x, y, .010) for x, y in rrect(.365, .24, .03)], .0045, tr, closed=True, fine=0); solid(grid(.33, .205, 40, 26, lambda x, y: .0085+.0022*fbm(x*14, y*14, 3), fabric('#1f6f6a', 'drape#1f6f6a', 480, .92)), .0012); c = metal('#d4d7d8', .2, 'instr'); [put(asset('clamp', lambda: clamp_(c)), (-.125+i*.047, .0, .010), R_.uniform(-.05, .05), .92) for i in range(3)]; put(asset('forceps', lambda: forceps_(c)), (.018, -.0, .011), .05); put(asset('knife', lambda: knife_(c)), (.050, -.005, .009), -.03); scissors((.095, .0, .010), .04); [ball(.013, (.142+.004*(i % 2), .055-.024*i, .018), fabric('#f6f4ee', 'gauze', 200)) for i in range(3)]
def scissors(loc, rot):
    with since() as g:
        c = metal('#d9b45a', .22, 'goldh'); s = metal('#d4d7d8', .2, 'instr')
        for sg in (-1, 1): tube([(sg*.019, -.070, 0), (sg*.010, -.045, 0), (0, .0, 0), (-sg*.0025, .03, 0), (-sg*.001, .062, 0)], .0028, s, radii=lambda t: 1.0-.45*max(0, t-.45)); tube([(sg*.020+.0115*cos(a), -.080+.0135*sin(a), 0) for a in [i*pi/12 for i in range(24)]], .0025, c, closed=True, fine=0)
        cyl(.0035, .006, (0, .0, -.003), s, bev=.0008)
    return group(g.objs, loc, (0, 0, rot))
@small('hosp', at=(0, 0, .11), cam=(.38, -1.10, .42))
def t_speckit():   # the doctor's leather bag
    l = leather('#6b3a20', 'bagl', .4); b = brass()
    with since() as g:
        def f(u, v):
            a = u*2*pi; t = v+.5; w = .135*(1-.10*t*t); d = .062*(1-.72*t**2.2); sx, sy = cos(a), sin(a); p = 2/3.4; return Vector(((abs(sx)**p)*(1 if sx >= 0 else -1)*w, (abs(sy)**p)*(1 if sy >= 0 else -1)*(d+.004*sin(a*3+t*4)), .004+t*.135-.005*(1-abs(sx))*t+.0025*fbm(sx*3, sy*3, t*4)))
        o = grid(1, 1, 120, 50, f, l); solid(o, .003, 0); mesh('bot', [f(i/60-.5, -.5) for i in range(60)], [tuple(range(60))], l); [tube([(-.124, s*.014, .139), (-.06, s*.017, .146), (.06, s*.017, .146), (.124, s*.014, .139)], .0045, b) for s in (-1, 1)]; [tube([(-.048, s*.018, .146), (-.044, s*.020, .176), (-.022, s*.021, .190), (.022, s*.021, .190), (.044, s*.020, .176), (.048, s*.018, .146)], .0055, l) for s in (-1, 1)]; [box(.012, .006, .010, (x, s*.019, .143), b, r=.002) for x in (-.048, .048) for s in (-1, 1)]; box(.030, .008, .022, (0, -.024, .122), b, r=.003); cyl(.003, .002, (0, -.0285, .130), blackmetal(), rot=(pi/2, 0, 0), bev=0); [cyl(.006, .004, (sx*.10, sy*.040, 0), b) for sx in (-1, 1) for sy in (-1, 1)]; tube([f(i/120-.5, -.40) for i in range(121)], .0012, fabric('#d8b98a', 'thread', 900), fine=0)
    group(g.objs, (0, .035, 0), (0, 0, -.28), 1.12); stethoc((.03, -.125, 0), .1, .66, '#1c2f3a')
@S('hosp', cam=(2.0, -3.6, 1.9), at=(0, 0, .45), fov=24)
def t_hospital():   # an architect's model of the hospital: timber base, pale floors, lit rooms, small trees
    w = wood('#c9a47a', '#a9845b', '#dcbc93', 'modelb', 0, .45, .5); box(1.0, .72, .05, (0, 0, 0), w, r=.004); ws = plastic('#f1ece0', .6, 'modelw'); gl = mat('modelg', lambda n, b: (lambda r: (n.set(b, 'Base Color', '#39474c'), n.set(b, 'Emission Color', '#ffcf8f'), n.set(b, 'Emission Strength', n.math('MULTIPLY', n.math('GREATER_THAN', r, .42), 2.0))))(n('ShaderNodeSeparateColor', {0: n('ShaderNodeTexBrick', {'Vector': n('ShaderNodeCombineXYZ', {0: n.math('ADD', n('ShaderNodeSeparateXYZ', {0: n.obj()}).outputs[0], n('ShaderNodeSeparateXYZ', {0: n.obj()}).outputs[1]), 1: n('ShaderNodeSeparateXYZ', {0: n.obj()}).outputs[2]}), 'Scale': 1, 'Mortar Size': 0, 'Brick Width': .055, 'Row Height': .075, 'Color1': (0, 0, 0, 1), 'Color2': (1, 1, 1, 1)}, offset=0).outputs[0]}).outputs[0]), rough=.1)
    for x, y, a, b_, fl in ((-.10, .08, .46, .26, 9), (.30, .10, .24, .22, 5), (-.38, .12, .16, .2, 4)):
        extrude(rrect(a-.03, b_-.03, .05), fl*.075, (x, y, .05), gl, r=.002); [extrude(rrect(a, b_, .07, 12), .010, (x, y, .05+i*.075), ws, r=.003) for i in range(fl+1)]; [box(.004, .008, fl*.075, (x-a/2+.05+j*.022, y-b_/2+.006, .05), ws, r=0) for j in range(int((a-.09)/.022))]
    extrude(rrect(.34, .16, .05), .010, (-.08, -.16, .12), ws, r=.003); [cyl(.006, .075, (-.08+sx*.13, -.16+sy*.05, .05), ws, bev=0) for sx in (-1, 1) for sy in (-1, 1)]; water(.42, .12, (-.10, -.29, .0508), 'mw', scale=30, wave=.0005); lm = leafmat('#6f8f4a', '#a9b96a', 'modelleaf'); tr = tree('mt', 'Ash Small', 3, 3, lm, (.10, .05), 10, .32, 'oak', 3); r = random.Random(2); [put(tr, (x, y, .05), r.uniform(0, 6), r.uniform(.030, .045)) for x, y in ((-.42, -.28), (-.36, -.2), (-.45, -.1), (.2, -.26), (.28, -.2), (.36, -.27), (.44, -.15), (.42, -.05), (.18, -.12), (-.33, -.3), (.45, .3), (-.46, .3))]; put(auto(), (.12, -.215, .05), 1.4, .022)
@small('hosp', at=(0, 0, .09), cam=(.40, -1.04, .42))
def t_agentconnect():   # the hospital computer, linked by one cable
    im = Image.new('RGB', (1280, 800), '#eef3f3'); d = ImageDraw.Draw(im); d.rectangle((0, 0, 1280, 80), fill='#1b4a63'); d.text((36, 40), 'Hospital records', font=fnt(34), fill='#fff', anchor='lm'); d.rounded_rectangle((420, 220, 860, 560), 30, fill='#ffffff', outline='#c9d6d8', width=3); d.ellipse((570, 260, 710, 400), fill='#2f8a63'); d.line([(606, 332), (632, 360), (680, 302)], fill='#fff', width=16); d.text((640, 460), 'Connected', font=fnt(46), fill='#1b3a44', anchor='mm'); [d.rounded_rectangle((40, 130+i*90, 340, 190+i*90), 12, fill='#d9e4e5') for i in range(6)]; p = tex.save(im, 'emr.png'); e = laptop((-.03, .035, 0), -.12, p, 1.25, 106); e.scale = (.86,)*3
    with since() as g: c = plastic('#1b4a63', .35); q = [(.10, .06, .006), (.17, .07, .006), (.185, -.02, .006), (.12, -.085, .006), (.02, -.115, .006), (-.06, -.125, .008)]; tube(q, .0034, c, fine=14); box(.030, .013, .010, (-.077, -.1275, .002), plastic('#e8ecec', .2, None, .4), r=.002, rot=(0, 0, .12)); box(.012, .0085, .0065, (-.095, -.130, .0038), brass(), r=.0005, rot=(0, 0, .12))
@S('phc', cam=(1.2, -3.0, 1.2), at=(0, 0, .3)) 
def t_none(): pass
del T3['none']
# ---------------- health centre ----------------
@small('phc', at=(0, 0, .065))
def t_drugmenu(): bottle((-.075, .045, 0), .125, .032, '#8a4b1c', '#f1efe8', tex.label('dl1', 'TABLETS', '100', '#f7f3e6', '#7b2a1f', 700, 420, '#c96a3a'), .2); bottle((.0, .075, 0), .15, .028, '#8a4b1c', '#2b2f33', tex.label('dl2', 'SYRUP', '100 mL', '#eef4f2', '#17413d', 700, 480, '#4c9a91'), -.1); bottle((.07, .045, 0), .085, .028, '#e9ebe8', '#3b7fb0', tex.label('dl3', 'CAPSULES', '30', '#fbfaf6', '#1c3a4c', 700, 360, '#e2b04d'), -.25, False); strip((-.05, -.055, .0), .5, '#d9574a'); strip((.055, -.06, 0), -.35, '#f2efe6'); [tube([(x, y, .0045), (x+.010*cos(a), y+.010*sin(a), .0045)], .0042, plastic(c, .15, None, .7), fine=0, seg=20) for x, y, a, c in ((.0, -.095, .4, '#c93a2b'), (.012, -.112, 2, '#e8c25a'), (-.012, -.118, 1.2, '#3b7fb0'))]
def scan(im, d): d.rectangle((0, 0, 720, 1480), fill='#15191c'); d.text((360, 150), 'Scan medicines', font=fnt(46), fill='#fff', anchor='mm'); [d.line(p, fill='#ffd27a', width=12, joint='curve') for p in ([(90, 420), (90, 330), (180, 330)], [(540, 330), (630, 330), (630, 420)], [(90, 900), (90, 990), (180, 990)], [(540, 990), (630, 990), (630, 900)])]; d.rounded_rectangle((200, 440, 520, 880), 24, fill='#cfd4d6'); [d.ellipse((240+(i % 2)*140, 470+(i//2)*82, 300+(i % 2)*140, 530+(i//2)*82), fill='#d9574a') for i in range(10)]; d.rounded_rectangle((60, 1080, 660, 1290), 34, fill='#fff7e6'); d.ellipse((96, 1130, 206, 1240), fill='#c9402e'); d.text((151, 1185), '!', font=fnt(80), fill='#fff', anchor='mm'); d.text((240, 1155), 'These two clash', font=fnt(44), fill='#3a1c14', anchor='lm'); para(d, 240, 1200, 370, 2, '#b39b86', 14, 32)
@small('phc', at=(0, 0, .085), cam=(.26, -1.02, .40))
def t_interactions(): phone((.0, .03, .001), (-.22, 0, -.08), ui('scan', scan), 1.12); stand((.0, .05, 0), .95); strip((-.118, -.040, 0), .42, '#d9574a'); strip((.118, -.045, 0), -.36, '#3b7fb0', cap='#f2efe6'); strip((.004, -.122, 0), 1.5, '#e8c25a')
@small('phc', at=(0, 0, .035), cam=(.26, -.86, .58))
def t_antibiogram():   # a real culture plate: lawn of growth, discs, clear rings
    P = [(.0, 0, 9, 'NIT'), (.042, .010, 17, 'MEM'), (.012, .044, 12, 'PTZ'), (-.034, .030, 0, 'CTR'), (-.040, -.018, 14, 'AMK'), (-.006, -.044, 6, 'CIP'), (.034, -.032, 15, 'GEN')]
    def ag(n, b):
        o = n.obj(); z = None
        for x, y, r, _ in P:
            if r: d = n('ShaderNodeVectorMath', {0: o, 1: (x, y, .008)}, operation='DISTANCE').outputs[1]; s = n('ShaderNodeMapRange', {0: n.math('ADD', d, n.math('MULTIPLY', n.math('SUBTRACT', n.noise(700, 3, .6, o), .5), .0016)), 1: r/1000, 2: r/1000+.0014, 3: 1, 4: 0}).outputs[0]; z = s if z is None else n.math('MAXIMUM', z, s)
        lawn = n.math('MULTIPLY', n.math('SUBTRACT', 1, z), n.math('ADD', .72, n.math('MULTIPLY', n.noise(420, 4, .7, o), .4))); n.set(b, 'Base Color', n.mix(lawn, '#c08a42', '#e6dcc0')); n.set(b, 'Roughness', n('ShaderNodeMapRange', {0: lawn, 1: 0, 2: 1, 3: .08, 4: .5}).outputs[0]); n.set(b, 'Normal', n.bump(n.math('MULTIPLY', lawn, n.noise(900, 3, .7, o)), .0006, .7)); n.set(b, 'Subsurface Weight', .35); n.set(b, 'Subsurface Radius', (.006, .004, .002))
    def dish(z=0, lid=False): g_ = glass('#fafffe', .0, 'petri', 1.46); r = .0675 if lid else .0645; h = .013 if lid else .0155; lathe([(0, 0), (r-.002, 0), (r, .002), (r, h), (r-.0014, h), (r-.0016, .0028), (r-.003, .0016), (0, .0016)], m=g_, seg=160)
    with since() as g:
        dish(); lathe([(0, .0018), (.0625, .0018), (.0625, .0068), (.061, .0072), (0, .0070)], m=mat('agar', ag, rough=.2), seg=160)
        for x, y, r, t in P: cyl(.0032, .0010, (x, y, .0070), mat('disc', col='#fbfaf4', rough=.9), seg=40, bev=.0002); text(t, .0022, (x, y, .00805), blackmetal(), (0, 0, 0), .00002, font=tex.F % 700)
    group(g.objs, (-.015, .005, .002), (.0, 0, .2), 1.65)
    with since() as g: dish(lid=True)
    group(g.objs, (.115, .075, .062), (1.05, 0, .85), 1.65) if False else group(g.objs, (.095, .085, .055), (.95, .0, -.75), 1.25); lathe([(0, 0), (.003, 0), (.003, .10), (.0012, .11), (.0012, .15), (0, .15)], (-.02, -.125, .003), plastic('#7fb3d1', .3), rot=(0, pi/2, .10))
@small('phc', at=(0, 0, .07), cam=(.36, -1.0, .42))
def t_syndromes():   # which antibiotic to start: vials, a thermometer, a swab
    vial((-.06, .045, 0), .080, .021, '#c96a3a', 'ANTIBIOTIC', '1 g'); vial((.0, .065, 0), .080, .021, '#3f9a63', 'ANTIBIOTIC', '500 mg'); vial((.06, .045, 0), .080, .021, '#3b7fb0', 'ANTIBIOTIC', '2 g')
    with since() as g: b = plastic('#eef0ee', .25, None, .4); extrude([(-.065, -.004), (.02, -.012), (.06, -.012), (.066, 0), (.06, .012), (.02, .012), (-.065, .004)], .010, (0, 0, 0), b, r=.003); box(.028, .012, .0006, (.022, 0, .0098), plastic('#9fb0a4', .15), r=.0002); im = Image.new('RGB', (280, 120), '#a9b9ad'); ImageDraw.Draw(im).text((140, 62), '38.9', font=fnt(84), fill='#18211d', anchor='mm'); quad(.026, .011, (.022, 0, .0106), picture(tex.save(im, 'temp.png'), .2, .2), (0, 0, 0)); tube([(-.065, 0, .005), (-.082, 0, .005)], .003, chrome(), fine=0); box(.010, .010, .001, (.050, 0, .0096), plastic('#c96a3a', .4), r=.002)
    group(g.objs, (-.02, -.07, 0), (0, 0, .22), 1.15); strip((.105, -.045, 0), -.5, '#c96a3a', cap='#f2efe6')
@small('phc', at=(0, 0, .11), cam=(.42, -1.06, .42))
def t_icdsearch():   # a card index drawer, one card raised
    w = wood('#8a5a34', '#5c391f', '#ad7a4c', 'idxw', 0, .4, 2, .2); wy = wood('#8a5a34', '#5c391f', '#ad7a4c', 'idxwy', 1, .4, 2, .2); b = brass()
    with since() as g:
        box(.17, .27, .010, (0, 0, 0), wy, r=.002); [box(.010, .27, .085, (s*.080, 0, .008), wy, r=.002) for s in (-1, 1)]; box(.17, .012, .11, (0, -.135, 0), w, r=.003); box(.17, .010, .10, (0, .130, 0), w, r=.002); extrude(rrect(.075, .030, .003), .002, (0, -.141, .070), b, r=.0006, rot=(pi/2, 0, 0)); quad(.066, .022, (0, -.1435, .070), picture(tex.label('idx', 'ICD  A to Z', '', '#f4ecd6', '#3a2a16', 700, 230), .6)); lathe([(0, 0), (.005, 0), (.004, .008), (.009, .014), (.010, .018), (0, .022)], (0, -.141, .035), b, rot=(pi/2, 0, 0)); r = random.Random(5)
        for i in range(58): y = -.118+i*.0041; h = .083+r.uniform(-.001, .001); box(.146, .0012, h, (r.uniform(-.001, .001), y, .010), plastic(['#f3ead2', '#efe4c8', '#f6efdc'][i % 3], .85), r=0, rot=(-.10, 0, 0)); (i % 8 == 3) and box(.030, .0013, .012, (-.055+((i//8) % 5)*.027, y+.0085, .010+h-.001), plastic(['#c96a3a', '#4c9a91', '#e2b04d'][(i//8) % 3], .8), r=.001, rot=(-.10, 0, 0))
        im = Image.new('RGB', (900, 560), '#fbf5e4'); d = ImageDraw.Draw(im); d.text((50, 80), 'Pneumonia', font=fnt(70), fill='#3a2a16', anchor='lm'); d.text((850, 80), 'J18.9', font=fnt(70), fill='#b3452a', anchor='rm'); d.line((40, 140, 860, 140), fill='#d98a6a', width=4); [d.line((40, 200+i*60, 860, 200+i*60), fill='#cfd9dc', width=3) for i in range(6)]; quad(.146, .091, (0, -.0085, .128), picture(tex.save(im, 'icdcard.png'), .7), (pi/2-.10, 0, 0)); box(.1462, .001, .0912, (0, -.0070, .0825), plastic('#fbf5e4', .85), r=0, rot=(-.10, 0, 0))
    group(g.objs, (0, .01, 0), (0, 0, .42), .92)
@small('phc', at=(0, 0, .045), cam=(.32, -.94, .52))
def t_govschemes():   # a health card on its folder, with rupee notes left out and coins beside it
    f = plastic('#c9a25a', .75, 'folder'); box(.20, .145, .003, (-.02, .02, 0), f, r=.001, rot=(0, 0, .12)); paperstack(.18, .13, (-.018, .018, .003), .13, 9); solid(grid(.20, .145, 20, 4, lambda x, y: .004+.018*((x+.1)/.2)**2, f), .002).location = (-.02, .02, .010); 
    im = Image.new('RGB', (1000, 630), '#eef5f0'); d = ImageDraw.Draw(im); d.rectangle((0, 0, 1000, 150), fill='#1d6a55'); d.text((50, 76), 'HEALTH SCHEME CARD', font=fnt(54), fill='#fff', anchor='lm'); d.rounded_rectangle((50, 200, 300, 520), 18, fill='#c9d8d0'); d.ellipse((125, 240, 225, 350), fill='#8fa89c'); d.pieclice if 0 else d.pieslice((85, 370, 265, 600), 180, 360, fill='#8fa89c'); para(d, 350, 230, 560, 5, '#7d9389', 20, 56, 3); d.text((950, 580), 'SAMPLE', font=fnt(44), fill='#b3452a', anchor='rm'); 
    with since() as g: extrude(rrect(.0856, .054, .003), .0009, (0, 0, 0), plastic('#eef5f0', .25, None, .5), r=.0002); quad(.0846, .053, (0, 0, .00095), picture(tex.save(im, 'hcard.png'), .25, 0, None, .6), (0, 0, 0))
    group(g.objs, (.035, -.050, .030), (.30, -.05, -.18), 1.5); [cyl(.0125, .0019, (.115+.004*(i % 2), .055+.003*(i % 3), i*.0019), metal('#c9b27a' if i % 3 else '#c9cbcc', .28, 'coin%d' % (i % 3)), bev=.0003, seg=64) for i in range(7)]
# ---------------- own clinic ----------------
@small('clinic', at=(0, 0, .10), cam=(.36, -1.06, .38))
def t_queue():   # the token machine, one slip out
    e = plastic('#7b2a1f', .28, None, .5); 
    with since() as g:
        extrude(rrect(.13, .185, .03), .085, (0, .0425, .0925+.02), e, r=.012, rot=(pi/2, 0, 0)); lathe([(0, 0), (.062, 0), (.064, .004), (.060, .012), (.02, .022), (0, .022)], m=steel()); extrude(rrect(.088, .050, .008), .002, (0, -.0425, .150), plastic('#0c0d0e', .1), r=.0005, rot=(pi/2, 0, 0)); im = Image.new('RGB', (700, 390), '#090a0a'); d = ImageDraw.Draw(im); d.text((350, 200), '24', font=fnt(300), fill='#ff6a3c', anchor='mm'); quad(.082, .045, (0, -.0449, .150), picture(tex.save(im, 'tok.png'), .1, 1.8)); box(.060, .006, .005, (0, -.044, .098), blackmetal(), r=.001); im = Image.new('RGB', (420, 640), '#fbf7ea'); d = ImageDraw.Draw(im); d.text((210, 110), 'TOKEN', font=fnt(64), fill='#2b2a26', anchor='mm'); d.text((210, 300), '25', font=fnt(240), fill='#2b2a26', anchor='mm'); d.text((210, 500), 'Please wait', font=fnt(44, 0), fill='#2b2a26', anchor='mm'); pm = picture(tex.save(im, 'slip.png'), .8); Q = spline([(-.044, .100), (-.056, .092), (-.062, .070), (-.060, .040), (-.068, .022)], 10); V = [(x, y, z) for y, z, *_ in Q for x in (-.026, .026)]; mesh('slip', V, [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(len(Q)-1)], pm, [(u, 1-i/(len(Q)-1)) for i in range(len(Q)) for u in (0, 1)], True)
    group(g.objs, (0, .01, 0), (0, 0, -.32), 1.1)
@small('clinic', at=(0, 0, .085), cam=(.34, -1.04, .40))
def t_followcare():   # a desk calendar with the review day ringed, and the week's pills
    im = Image.new('RGB', (900, 760), '#fbf5e6'); d = ImageDraw.Draw(im); d.rectangle((0, 0, 900, 150), fill='#8a3b4c'); d.text((450, 80), 'REVIEW', font=fnt(74), fill='#fff', anchor='mm'); [d.text((90+(i % 7)*120, 230+(i//7)*115), str(i+1), font=fnt(48), fill='#c2b59a' if i % 7 == 6 else '#4b4438', anchor='mm') for i in range(30)]; d.ellipse((265, 395, 395, 525), outline='#c9402e', width=10); p = tex.save(im, 'cal.png')
    with since() as g: pp = plastic('#efe6d0', .8, 'calcard'); box(.20, .003, .155, (0, -.045, .0), pp, r=.001, rot=(-.30, 0, 0)); box(.20, .003, .155, (0, .045, .0), pp, r=.001, rot=(.30, 0, 0)); quad(.185, .148, (0, -.0252, .0745), picture(p, .75), (pi/2-.30, 0, 0)); [tube([(-.09+i*.0095, .009*cos(a), .150+.009*sin(a)) for a in [j*pi/8 for j in range(16)]], .0009, chrome(), closed=True, fine=0) for i in range(20)]
    group(g.objs, (-.015, .045, 0), (0, 0, .10), 1.0)
    with since() as g:
        for i in range(7): c = plastic(['#8fb7b3', '#e2b04d'][i % 2], .3, None, .3); x = -.075+i*.025; box(.0235, .034, .016, (x, 0, 0), c, r=.003); extrude(rrect(.021, .030, .003), .0015, (x, 0, .0160), glass('#f4f8f8', .06, 'lidc', thin=True), r=.0004); text('MTWTFSS'[i], .012, (x, 0, .0178), plastic('#2b2f33', .5), (0, 0, 0), .0001, font=tex.F % 700)
    group(g.objs, (.0, -.095, 0), (0, 0, -.12))
def callui(im, d): d.rectangle((0, 0, 720, 1480), fill='#3a2a4a'); m = Image.open(RP+'maitri-logo.png').convert('RGBA'); m.thumbnail((300, 300)); im.paste(m, (360-m.width//2, 300), m); d.text((360, 690), 'MAiTRI', font=fnt(78), fill='#fff', anchor='mm'); d.text((360, 770), 'Day 3 after surgery', font=fnt(38, 0), fill='#d9cde6', anchor='mm'); d.rounded_rectangle((70, 860, 650, 1060), 40, fill='#fff8ec'); d.text((360, 925), 'How is your wound today?', font=fnt(40), fill='#3a2a4a', anchor='mm'); d.text((360, 990), 'Fever? Pus? Pain?', font=fnt(38, 0), fill='#6d5a80', anchor='mm'); d.ellipse((295, 1190, 425, 1320), fill='#3f9a63')
@small('clinic', at=(0, 0, .095), cam=(.24, -1.04, .36))
def t_maitri(): phone((-.03, .02, .001), (-.20, 0, .02), ui('maitri', callui), 1.18); stand((-.03, .042, 0)); put(gltf(khr('GlassVaseFlowers'), 'vase', .20), (.105, .035, 0), .3); lathe([(0, 0), (.022, 0), (.025, .06), (.0235, .06), (.021, .003), (0, .003)], (.085, -.07, 0), glass('#ffffff', .0, 'vialgl')); lathe([(0, .0020), (.0218, .0020), (.0238, .042), (0, .042)], (.085, -.07, 0), mat('drugw', col='#f7fbfb', rough=.0, Transmission_Weight=1, IOR=1.33)); strip((-.13, -.065, 0), .5, '#e2b04d')
@small('clinic', at=(0, 0, .025), cam=(.28, -.90, .60))
def t_docs():
    def f(im, d): d.text((360, 110), 'MEDICAL CERTIFICATE', font=tex.ImageFont.truetype(tex.SER, 44), fill='#2b1d3a', anchor='mm'); d.line((120, 150, 600, 150), fill='#8a6a34', width=4); para(d, 80, 220, 560, 10, '#8b8474', 11, 46, 5); d.line([(430+i*6, 830-18*sin(i*.7)*(1-i/40)) for i in range(34)], fill='#1f3a7a', width=5); d.line((410, 860, 650, 860), fill='#6d6352', width=3); d.text((530, 890), 'Doctor', font=fnt(26, 0), fill='#6d6352', anchor='mm')
    paperstack(.17, .242, (-.02, .0, 0), .10, 6); sheetof(ui('cert', f, 720, 1025, '#fbf6e8'), .17, .242, (-.02, 0, .0066), .10, .002); 
    with since() as g: lathe([(0, .0), (.021, 0), (.022, .0015), (.0205, .003), (.017, .0032), (.0165, .0022), (0, .0022)], m=mat('waxs', col='#9b1f1a', rough=.28, Coat_Weight=.6, Subsurface_Weight=.2)); [box(.002, .012, .0008, (.008*cos(a), .008*sin(a), .0021), mat('waxs'), r=.0004, rot=(0, 0, a+pi/2)) for a in [i*pi/4 for i in range(8)]]
    group(g.objs, (-.075, -.078, .0075)); pen((.060, -.135, .014), (.125, -.02, .010), '#3a1f4a'); lathe([(0, 0), (.026, 0), (.028, .004), (.028, .026), (.016, .034), (.016, .042), (.013, .042), (.013, .034), (.024, .024), (.024, .005), (0, .004)], (.125, .075, 0), glass('#f2f8ff', .0, 'vialgl')); lathe([(0, .0045), (.0235, .0055), (.0235, .017), (0, .017)], (.125, .075, 0), mat('ink', col='#0c1440', rough=.05)) 
# ---------------- cancer centre ----------------
def ribbon3(loc, rot=0, col='#8d6bb0', sc=1):
    with since() as g:
        m = fabric(col, 'satin', 700, .35, sheen=.6); P = spline([(-.045, 0, .0), (-.02, .0, .05), (.022, .002, .115), (.020, .004, .150), (0, .005, .165), (-.020, .004, .150), (-.022, .006, .115), (.02, .008, .05), (.045, .008, .0)], 12); V, F = [], []
        for i, p in enumerate(P): d = (P[min(i+1, len(P)-1)]-P[max(0, i-1)]).normalized(); nr = d.cross(Vector((0, 1, 0))).normalized(); tw = .35*sin(i/len(P)*pi*2); w = nr*.0125*cos(tw)+Vector((0, 1, 0))*.0125*sin(tw); V += [p-w, p+w]
        F = [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(len(P)-1)]; sub(solid(mesh('rib', V, F, m, [(j, i*.05) for i in range(len(P)) for j in (0, 1)], True), .0009, 0), 1)
    return group(g.objs, loc, (0, 0, rot), sc)
@small('onco', at=(0, 0, .10), cam=(.32, -1.05, .38))
def t_oncohome(): ribbon3((.0, .0, .034), .10, sc=1.05); [put(book(i, .017, .20, .15, (1, 40)), (0, .02, .0085+j*.0172), (pi/2, pi/2, .10+.1*j)) for j, i in enumerate((8, 27))]; put(gltf(khr('GlassVaseFlowers'), 'vase', .17), (-.12, .055, 0), .3); 
@small('onco', at=(0, 0, .15), cam=(.36, -1.14, .40))
def t_oncotree():   # a small living tree: each branch a decision, each with its tag
    def pot(): t = stone('#4d5d63', '#38464b', 'bonpot', .4, 6); extrude(rrect(.17, .11, .02), .038, (0, 0, .006), t, r=.004); extrude(rrect(.182, .122, .022), .008, (0, 0, .040), t, r=.002); [box(.03, .02, .008, (sx*.055, sy*.035, 0), t, r=.002) for sx in (-1, 1) for sy in (-1, 1)]; [ball(.012+.006*(i % 3), (R_.uniform(-.065, .065), R_.uniform(-.035, .035), .044), mat('moss', lambda n, b: (n.set(b, 'Base Color', n.mix(n.noise(500, 3, .7, n.obj()), '#4f6a24', '#8aa04a')), n.set(b, 'Normal', n.bump(n.noise(900, 3, .8, n.obj()), .002, 1))), rough=1), (1.6, 1.3, .35), 20) for i in range(26)]
    pot(); lm = leafmat('#4c7327', '#93b04a', 'bonleaf'); put(tree('bonsai', 'Oak Small', 12, 3, lm, (.062, .036), 9, .20, 'oak', 5, '{"branch.gnarliness.0":0.18,"branch.gnarliness.1":0.35,"branch.radius.0":1.6}'), (0, 0, .045), .5, .082)
    for i, (x, y, z, c, t) in enumerate(((-.085, -.055, .150, '#f3e3c2', '1'), (.075, -.065, .175, '#f0cfc4', '2'), (.005, -.085, .125, '#d9e6dc', '3'))):
        with since() as g: extrude([(-.012, -.018), (.012, -.018), (.012, .012), (.006, .019), (-.006, .019), (-.012, .012)], .0009, (0, 0, 0), plastic(c, .8), r=.0002, rot=(pi/2, 0, 0)); text(t, .018, (0, -.0012, -.004), plastic('#5a2d2a', .6), depth=.0001, font=tex.F % 700); tube([(0, 0, .014), (.002, .006, .030), (0, .014, .045)], .0005, fabric('#c9a25a', 'twine', 600))
        group(g.objs, (x, y, z), (0, 0, .1*(i-1)))
@small('onco', at=(0, 0, .075), cam=(.36, -1.02, .42))
def t_staging():   # stages: four steps in pale stone, T N M blocks on them
    st = [('#efe3d2', 'I'), ('#e8cbb4', 'II'), ('#d9a48c', 'III'), ('#b86f60', 'IV')]
    for i, (c, t) in enumerate(st): x = -.099+i*.066; h = .028+i*.030; box(.064, .10, h, (x, .02, 0), stone(c, c, 'stg'+t, .5, 6, .0006), r=.002); text(t, .022, (x, -.0302, h-.0155), brass(), depth=.0008, font=tex.SER)
    w = wood('#c9a47a', '#a9845b', '#dcbc93', 'tnmw', 0, .5, 3); [(box(.030, .030, .030, (-.099+i*.066, .015, .028+i*.030), w, r=.0025, rot=(0, 0, .12*(1-i))), text('TNM'[i], .022, (-.099+i*.066+.0156*sin(.12*(1-i)), .015-.0156*cos(.12*(1-i)), .0432+i*.030), plastic('#5a2d2a', .5), (pi/2, 0, .12*(1-i)), .0003, font=tex.F % 700)) for i in range(3)]
# ---------------- bedside tools ----------------
def tapui(im, d):
    d.rectangle((0, 0, 720, 1480), fill='#0f2f3d'); d.text((360, 170), 'Breathing rate', font=fnt(54), fill='#eef6f6', anchor='mm'); [d.ellipse((360-r, 760-r, 360+r, 760+r), fill=c) for r, c in ((262, '#17465a'), (226, '#1d5a72'), (188, '#2f86a4'))]; d.text((360, 760), 'Tap', font=fnt(84), fill='#ffffff', anchor='mm'); d.text((360, 1140), 'Once for each breath', font=fnt(40, 0), fill='#bcd6dc', anchor='mm')
    for i, x in enumerate((180, 300, 420, 540)): d.rounded_rectangle((x-46, 1260, x+46, 1352), 26, fill='#17465a'); d.ellipse((x-14, 1292, x+14, 1320), outline='#8fc3d2', width=5)
def stopwatch(loc, rot=0, r=.027):
    with since() as g:
        c = chrome(); lathe([(0, 0), (r*.92, 0), (r, .003), (r*1.02, .008), (r*.97, .0115), (r*.90, .012), (r*.88, .0102), (0, .0102)], m=c, seg=120); cyl(r*.885, .0004, (0, 0, .0102), mat('dialw', col='#f6f2e8', rough=.45), bev=0, seg=96); ik = blackmetal(); re_ = plastic('#b3261e', .3)
        [box(.0005 if i % 5 else .0010, r*(.07 if i % 5 else .14), .0002, (r*.79*sin(a), r*.79*cos(a), .01062), ik, r=0, rot=(0, 0, -a)) for i, a in enumerate([j*pi/30 for j in range(60)])]; [text(str(v), .0042, (r*.60*sin(v*pi/30), r*.60*cos(v*pi/30)-.0015, .0107), ik, (0, 0, 0), .0001, font=tex.F % 700) for v in range(5, 61, 5)]
        group([box(.0008, r*.92, .0003, (0, r*.27, 0), re_, r=0)], (0, 0, .0112), (0, 0, -.9)); cyl(.0016, .0012, (0, 0, .0107), c); lathe([(0, r*.0+.0126), (r*.55, .0124), (r*.90, .0116)], m=glass(name='clockglass', thin=True), seg=96)
        tube([(0, r*1.0, .006), (0, r*1.22, .006)], .0032, c, fine=0); lathe([(0, 0), (.0062, 0), (.0066, .0012), (.0066, .0058), (.0056, .007), (0, .0072)], (0, r*1.22, .006), c, rot=(-pi/2, 0, 0)); [box(.0009, .0056, .0009, (.0066*cos(a), r*1.22+.0036, .006+.0066*sin(a)), c, r=0, base=False) for a in [i*pi/10 for i in range(20)]]
        tube([(r*.72, r*.72, .006), (r*.86, r*.86, .006)], .0026, c, fine=0); tube([(r*.84, r*.84, .006), (r*.92, r*.92, .006)], .0040, c, fine=0); P = [(.0105*cos(a), r*1.36+.0085*sin(a), .006) for a in [i*2*pi/28 for i in range(28)]]; tube(P, .0012, c, closed=True, fine=0)
    return group(g.objs, loc, (0, 0, rot))
def tally(loc, rot=0, sc=1):   # a steel hand counter: four number wheels, a thumb lever, a turning knob
    with since() as g:
        c = metal('#c9ccce', .22, 'tallym'); k_ = blackmetal(); lathe([(0, 0), (.0205, 0), (.0225, .002), (.0225, .017), (.0205, .019), (0, .019)], (0, .010, .0225), c, rot=(pi/2, 0, 0), seg=96); box(.034, .019, .010, (0, .0005, 0), c, r=.003); box(.0275, .0012, .0092, (0, -.0094, .0225), k_, r=.0004, base=False)
        [(box(.0058, .0008, .0078, (-.0102+i*.0068, -.0100, .0225), plastic('#f4f1ea', .4), r=.0002, base=False), text(t, .0064, (-.0102+i*.0068, -.0105, .0204), k_, depth=.0001, font=tex.F % 700)) for i, t in enumerate('0012')]
        lathe([(0, 0), (.0062, 0), (.0066, .001), (.0066, .0075), (.0056, .0085), (0, .0085)], (.0225, .0005, .0225), c, rot=(0, pi/2, 0)); extrude([(-.006, 0), (.006, 0), (.0075, .013), (.005, .016), (-.005, .016), (-.0075, .013)], .0022, (-.004, .004, .0465), c, r=.0009, rot=(.55, 0, .0)); box(.007, .006, .006, (-.004, .004, .0425), c, r=.001); P = [(0, .021+.013*(1-cos(a)), .0225+.013*sin(a)) for a in [i*2*pi/28 for i in range(28)]]; tube(P, .0013, c, closed=True, fine=0)
    return group(g.objs, loc, (0, 0, rot), sc)
@small('ward', at=(0, 0, .06), cam=(.30, -.95, .40))
def t_acctools(): phone((-.045, .035, .001), (-.20, 0, .10), ui('tapui', tapui), 1.02); stand((-.045, .055, 0), .92); stopwatch((.008, -.062, 0), .45, .031); tally((.088, .004, 0), -.32, 1.22)
def frame(n, fill=.80):   # set the stone to the size of the thing on it, then aim and zoom so it fills the picture
    import numpy as np; bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); P = []; big = None
    for i in dg.object_instances:
        o = i.object; nm = (i.parent or o).name
        if o.type != 'MESH' or o.name.startswith('cyc') or not len(o.data.vertices): continue
        st = any(m and m.name.startswith('plinthst') for m in o.data.materials)
        v = np.empty(len(o.data.vertices)*3, 'f'); o.data.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
        if len(v) > 4000: v = v[::len(v)//2000]
        M_ = np.array(i.matrix_world); v = v@M_[:3, :3].T+M_[:3, 3]
        if st: big = o.name
        else: P.append(v)
    P = np.concatenate(P); P = P[P[:, 2] > .82] if n == 'dosing' else P; cam = S_().camera; plin = bpy.data.objects.get(big) if big else None
    if plin:
        c = (P.min(0)+P.max(0))/2; L = P[P[:, 2] < P[:, 2].min()+.35*(np.ptp(P[:, 2]))+.02]; c = (L.min(0)+L.max(0))/2; R = max(np.hypot(L[:, 0]-c[0], L[:, 1]-c[1]).max()*1.12, .62*np.hypot(P[:, 0]-c[0], P[:, 1]-c[1]).max()); v = np.empty(len(plin.data.vertices)*3, 'f'); plin.data.vertices.foreach_get('co', v); r0 = v.reshape(-1, 3)[:, 0].max(); f = R/r0; plin.scale = (f, f, 1); plin.location.x, plin.location.y = c[0], c[1]
        a = np.linspace(0, 2*np.pi, 48); P = np.concatenate([P, np.stack([c[0]+R*np.cos(a), c[1]+R*np.sin(a), 0*a-(.03 if r0 < .4 else .08)], 1)])
    fwd = np.array(cam.matrix_world.to_3x3()@Vector((0, 0, -1))); loc = np.array(cam.location); up = np.array(cam.matrix_world.to_3x3()@Vector((0, 1, 0))); right = np.array(cam.matrix_world.to_3x3()@Vector((1, 0, 0)))
    for _ in range(6):
        D = P-loc; z = D@fwd; X = D@right/z; Y = D@up/z; mx, my = (X.min()+X.max())/2, (Y.min()+Y.max())/2; zc = np.median(z); fwd = fwd+right*mx+up*my; fwd /= np.linalg.norm(fwd); q = Vector(fwd).to_track_quat('-Z', 'Y'); cam.rotation_euler = q.to_euler(); m = q.to_matrix(); up = np.array(m@Vector((0, 1, 0))); right = np.array(m@Vector((1, 0, 0)))
    D = P-loc; z = D@fwd; h = max(np.abs(D@right/z).max(), np.abs(D@up/z).max())/fill; cam.data.sensor_fit = 'HORIZONTAL'; cam.data.angle = 2*math.atan(h); cam.data.dof.focus_distance = float(np.percentile(z, 30)); cam.data.dof.aperture_fstop *= 1.2; return float(z.min()), float(z.max()+.55*(z.max()-z.min()))
if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if x != '--force']; px, spp = int(a[0]), int(a[1]); names = a[2:] or list(T3)
    if names == ['list']: print(len(T3), list(T3)); sys.exit()
    os.makedirs('/home/user/out/t', exist_ok=True)
    for n in names:
        out = f'/home/user/out/t/{n}.png' if px >= 900 else f'/home/user/r/t_{n}.png'
        if px >= 900 and os.path.exists(out) and '--force' not in sys.argv: continue
        try: random.seed(4); R_.seed(5); T3[n](); nf = frame(n); px >= 900 and k.depthpass(out.replace('.png', '_d.png'), (420, 420), *nf); k.render(out, (px, px), spp, exposure=.3, glare=0)
        except Exception as e: import traceback; print('FAIL', n, repr(e)[:300], traceback.extract_tb(e.__traceback__)[-1].line[:160], flush=True)
