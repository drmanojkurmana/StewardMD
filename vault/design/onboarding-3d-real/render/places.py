# every place and room of the intro, each as a scene with a road for the camera. The rooms are the ones made earlier; the tops of their tables are cleared for the real tools.
import sys; sys.path.insert(0, '/home/user/r')
import inspect, re, bpy, c2
from c2 import *
import k, tex, s_c, s_a, s_d, s_e, s_duty, s_phc
from s_a import hbed
from mathutils import Vector
D = lambda: bpy.context.view_layer.update()
def clear(x0, x1, y0, y1, z0, z1, big=1.2):   # takes away what stands in this box of space
    D(); n = 0; dg = bpy.context.scene
    for o in list(dg.objects):
        if o.type in ('LIGHT', 'CAMERA'): continue
        if o.type == 'EMPTY':
            if o.instance_type != 'COLLECTION': continue
            c = o.matrix_world.translation
            if x0 < c.x < x1 and y0 < c.y < y1 and z0-.9 < c.z < z1 and (z0 < c.z or z0 < .1): bpy.data.objects.remove(o); n += 1
            continue
        b = [o.matrix_world@Vector(v) for v in o.bound_box]; lo, hi = [Vector([f(p[i] for p in b) for i in range(3)]) for f in (min, max)]; c = (lo+hi)/2
        if x0 < c.x < x1 and y0 < c.y < y1 and z0 < c.z < z1 and max(hi-lo) < big: bpy.data.objects.remove(o); n += 1
    print('cleared', n, flush=True)
def keep_lamp(fn, *a): return fn(*a)
def softfill():   # the lamps that fill a room never show as pale squares in its window glass
    for o in bpy.context.scene.objects:
        if o.type == 'LIGHT' and o.data.type == 'AREA': o.visible_glossy = False; o.visible_transmission = False
def sweep(x0, x1, y0, y1, z):   # takes grouped things (stethoscope, tea) off a table so the tools have it to themselves
    D(); dg = bpy.context.evaluated_depsgraph_get(); L = set()
    for i in dg.object_instances:
        if not i.is_instance or i.object.type != 'MESH' or not i.parent: continue
        P = [i.matrix_world @ Vector(c) for c in i.object.bound_box]; c = sum(P, Vector())/8
        if x0 < c.x < x1 and y0 < c.y < y1 and z-.02 < c.z < z+.2: L.add(i.parent.original.name)
    [bpy.data.objects.remove(bpy.data.objects[n]) for n in L]; print('SWEPT', len(L))
def ward():
    s_a.ward(); clear(-.30, .84, 4.18, 4.85, .781, 1.6); clear(-.45, .5, 4.25, 4.5, .781, .9); sweep(-.3, .6, 4.18, 4.8, .782); area((0, 3.2, 2.9), (0, 4.6, .8), (1.2, .6), 14, '#ffd9ab'); softfill()
def duty():
    s_duty.build(); clear(-.52, .86, .9, 1.72, .762, 1.5); clear(-.35, 1.3, -.5, .93, .02, 1.4, 1.6)
def er():
    s_a.er(); world((.50, .66, .92), 1.5); sun(38, 205, 5.0, '#ffe6c2', .6); st = metal('#c9cdcf', .25, 'ertable'); box(1.55, .62, .03, (.1, -.80, .90), st, r=.006); box(1.5, .56, .02, (.1, -.80, .28), st, r=.004); [cyl(.016, .90, (.1+a*.72, -.80+b*.27, 0), st) for a in (-1, 1) for b in (-1, 1)]; area((.1, -1.6, 2.8), (.1, -.8, .9), (1, .6), 10, '#fff4e6')
def clinic():
    s_d.clinic(); clear(-.95, .74, .55, 1.27, .772, 1.6); sweep(-.4, .6, .55, 1.27, .772); clear(-.9, 1.0, -.45, .5, .02, 1.3, 1.4); ch = asset('chair', s_duty.chair); [put(ch, (x, y, 0), pi+a) for x, y, a in ((-1.32, -.15, 1.0), (1.42, -.1, -1.0))]; softfill()
def consult():
    s_e.talk(); clear(-2.3, 2.3, .2, 1.5, .03, 1.45, 1.5); w = wood('#5d3820', '#341d0f', '#7d5030', 'execdesk', 0, .28, 1, .35); v = wood('#54321c', '#2f1a0d', '#70472a', 'execdesk2', 2, .34); lt = fabric('#4a3a2e', 'execleather', 200, .5)
    box(2.0, .92, .045, (0, .95, .725), w, r=.01, seg=3); [box(.46, .84, .70, (s*.74, .95, .025), v, r=.006) for s in (-1, 1)]; box(1.05, .03, .55, (0, 1.2, .17), v, r=.004); ch = asset('chair', s_duty.chair); put(ch, (.1, 1.72, 0), .1); [put(ch, (x, y, 0), pi+a) for x, y, a in ((-1.45, -.05, .9), (1.45, -.05, -.9))]
    desklamp((-.80, 1.18, .77), .2, 22, '#23403a'); put(gltf(khr('DiffuseTransmissionPlant'), 'plant', .36), (.84, 1.2, .77), .7)
# ---------- a room for every department: the room itself, and a table in front with space for three tools
def ttable(kind='steel'):
    if kind == 'steel': top = st = metal('#c9cdcf', .25, 'ertable')
    else: top = wood('#a9794a', '#80562f', '#c99a68', 'roundtop', 0, .36, 1, .35); st = enamel('#eceae2')
    box(1.55, .62, .03, (.1, -.80, .90), top, r=.008); box(1.5, .56, .02, (.1, -.80, .28), st, r=.004); [(cyl(.016, .84, (.1+a*.72, -.80+b*.27, .06), st), castor((.1+a*.72, -.80+b*.27, 0), .03)) for a in (-1, 1) for b in (-1, 1)]; area((.1, -1.7, 2.75), (.1, -.8, .9), (1, .6), 9, '#fff4e6')
from s_a import castor
def phcroom():   # a simple primary health centre: cream walls with a tiled band, a desk with a blue cloth, an iron bed, a cloth screen
    k.reset(); W, Y1, H = 2.5, 2.5, 3.1; yl = lambda n, b: (n.set(b, 'Base Color', n.mix(n.math('MULTIPLY', n.noise(1.4, 6, .7, n.pos()), .5), '#f3dfa0', '#e6cc84')), n.set(b, 'Normal', n.bump(n.noise(60, 4, .6, n.pos()), .0015, .4)))
    wl = mat('phcyellow', yl, rough=.62); fl = tiles('#e9e0cb', (.6, .6), '#c2b79d', 'phcfloor', .10, .07, 'XY', .5, .0006); room(W, -4, Y1, H, wl, fl, paint('#f4efe2', .8), back=False); wallhole(-.35, 1.55, 1.2, 2.55, W, H, Y1, wl)
    lo = {a: tiles('#eee8d9', (.45, .30), '#cfc6b0', 'band'+a, .16, .06, a, .5, .0005) for a in ('XZ', 'YZ')}; up_ = {a: tiles('#c9b08a', (.45, .30), '#b29a74', 'bandu'+a, .16, .30, a, .5, .0005) for a in ('XZ', 'YZ')}; cap = stone('#d8c7a4', '#bfae8b', 'bandcap', .3)
    box(2*W, .012, .72, (0, Y1-.006, 0), lo['XZ'], r=0); box(2*W, .012, .34, (0, Y1-.006, .72), up_['XZ'], r=0); box(2*W, .022, .025, (0, Y1-.011, 1.06), cap, r=.004); [(box(.012, 6.5, .72, (s*(W-.006), -.75, 0), lo['YZ'], r=0), box(.012, 6.5, .34, (s*(W-.006), -.75, .72), up_['YZ'], r=0), box(.022, 6.5, .025, (s*(W-.011), -.75, 1.06), cap, r=.004)) for s in (-1, 1)]
    dk = plastic('#2a2725', .09, 'darktile', .5); [box(.594, .594, .003, (x*.6+.3, y*.6+.3, -.0008), dk, r=0) for x, y in ((-3, -4), (-2, -5), (-1, -4), (1, -4), (0, -5))]
    al = enamel('#f1efe8'); window((.6, Y1+.08, 1.2), 1.9, 1.35, al, 2, 1); box(2.05, .3, .035, (.6, Y1+.05, 1.18), stone('#4a4643', '#2f2c2a', 'sillg', .2), r=.004); [tube([(-.32+i*.153, Y1+.14, 1.22), (-.32+i*.153, Y1+.14, 2.53)], .006, al, fine=0) for i in range(13)]
    # the desk with its blue cloth: folds hang at the front and sides
    cl = fabric('#1f5fae', 'bluecloth', 260, .85); X0, X1, Yf, Yb, Z = -.78, .98, -1.16, -.44, .765; box(X1-X0, Yb-Yf, .012, ((X0+X1)/2, (Yf+Yb)/2, Z-.012), cl, r=.005)
    def skirt(p0, p1, seed):
        L = (Vector(p1)-Vector(p0)).length; d = (Vector(p1)-Vector(p0)).normalized(); nr = Vector((d.y, -d.x, 0)); n_ = int(L*60); V, F = [], []
        for j in range(13):
            t = j/12
            for i in range(n_+1): u = i/n_*L; a = (.004+.020*t)*(sin(u*21+seed)+.5*sin(u*37+seed*2)); q = Vector(p0)+d*u+nr*(a+.012*t); V.append((q.x, q.y, Z-.004-.70*t+.01*sin(u*9+seed)*t))
        for j in range(12): F += [(j*(n_+1)+i, j*(n_+1)+i+1, (j+1)*(n_+1)+i+1, (j+1)*(n_+1)+i) for i in range(n_)]
        mesh('skirt', V, F, cl, None, True)
    skirt((X0-.01, Yf, 0), (X1+.03, Yf, 0), 1); skirt((X1, Yf, 0), (X1, Yb, 0), 2); skirt((X0, Yb, 0), (X0, Yf, 0), 3); box(X1-X0-.08, Yb-Yf-.08, .03, ((X0+X1)/2, (Yf+Yb)/2, Z-.045), wood('#6b4a30', '#4a3120', '#845e40', 'deskin'), r=0)
    # white iron bed with a thin mattress, behind the cloth screen
    ir = enamel('#ece9df'); bx, by, bw, bl = -1.45, 1.25, .86, 1.95
    for y, h in ((by-bl/2, .86), (by+bl/2, 1.08)): tube([(bx-bw/2, y, .08), (bx-bw/2, y, h-.12), (bx-bw/2+.1, y, h), (bx+bw/2-.1, y, h), (bx+bw/2, y, h-.12), (bx+bw/2, y, .08)], .017, ir, fine=6); [cyl(.007, h-.55, (bx-bw/2+.12+i*.155, y, .55), ir, bev=0) for i in range(5)]; tube([(bx-bw/2, y, .55), (bx+bw/2, y, .55)], .012, ir, fine=0); [castor((bx+s*bw/2, y, 0), .035) for s in (-1, 1)]
    [box(.03, bl, .04, (bx+s*(bw/2-.01), by, .50), ir, r=.004) for s in (-1, 1)]; box(bw-.04, bl-.06, .10, (bx, by, .54), fabric('#5f8fc4', 'mattr', 220, .8), r=.035, seg=4); box(bw+.0, bl*.72, .012, (bx, by-.22, .642), fabric('#e9ecec', 'sheet', 260, .9), r=.005); box(.58, .34, .10, (bx, by+.74, .645), fabric('#f2f1ec', 'pillowc', 260, .9), r=.045, seg=5)
    fr = metal('#8d8f92', .35, 'screenfr'); sx = -1.62; cg = fabric('#8fae45', 'scr1', 240, .9); cy = fabric('#e3d98a', 'scr2', 240, .9); cd = fabric('#4f7a35', 'scr3', 240, .9)
    for i, (x0, x1) in enumerate(((-2.28, -1.60), (-1.58, -.92))):
        y0, y1 = (-.10, .14) if i == 0 else (.14, -.06); tube([(x0, y0, .06), (x0, y0, 1.72), (x0+.05, y0+(y1-y0)*.07, 1.80), (x1-.05, y1-(y1-y0)*.07, 1.80), (x1, y1, 1.72), (x1, y1, .06)], .013, fr, fine=5); [castor((x, y, 0), .028) for x, y in ((x0, y0), (x1, y1))]; tube([(x0, y0, .34), (x1, y1, .34)], .009, fr, fine=0)
        for j in range(8): u0, u1 = j/8, (j+1)/8; mm = (cg, cy, cd, cy, cg, cd, cy, cg)[j]; N_ = 10; V = [(x0+(x1-x0)*(u0+(u1-u0)*q/N_), y0+(y1-y0)*(u0+(u1-u0)*q/N_)+.018*sin((j+q/N_)*2*pi*.9), z) for z in (.36, 1.74) for q in range(N_+1)]; mesh('scr', V, [(q, q+1, N_+2+q, N_+1+q) for q in range(N_)], mm, None, True)
    # basin on the right wall, chairs, extinguisher, posters, tube light
    ce = plastic('#f4f3ee', .12, 'ceramic', .6); lathe([(0, 0), (.10, .01), (.20, .10), (.235, .17), (.24, .18), (.225, .18), (.19, .12), (.09, .04), (0, .035)], (2.22, 1.35, .80), ce, 48); lathe([(0, 0), (.06, 0), (.045, .5), (.07, .8), (0, .8)], (2.26, 1.35, 0), ce); tube([(2.44, 1.35, 1.0), (2.36, 1.35, 1.10), (2.27, 1.35, 1.08), (2.26, 1.35, 1.04)], .011, chrome(), fine=6); box(.02, .42, .54, (2.485, 1.35, 1.42), mirror() if 'mirror' in globals() else metal('#dfe6e8', .03, 'mirr'), r=.004)
    def pchair(loc, rot, col):
        with since() as g:
            m = plastic(col, .4, 'pch'+col); lg = blackmetal(); box(.44, .42, .025, (0, 0, .43), m, r=.012, seg=3); box(.42, .025, .34, (0, .22, .56), m, r=.012, seg=3, rot=(-.12, 0, 0)); [tube([(s*.19, -.17, .0), (s*.18, -.15, .43)], .011, lg, fine=0) for s in (-1, 1)]; [tube([(s*.19, .23, .0), (s*.18, .18, .43), (s*.18, .24, .88)], .011, lg, fine=5) for s in (-1, 1)]
        group(g.objs, loc, (0, 0, rot))
    pchair((.15, .02, 0), 0, '#a8322b'); pchair((1.72, -.35, 0), -1.9, '#2b2f33'); pchair((1.85, .55, 0), -1.6, '#2b2f33')
    rd = plastic('#b3201c', .25, 'extred', .5); lathe([(0, 0), (.075, 0), (.08, .02), (.08, .40), (.05, .47), (.02, .49), (.02, .53), (0, .53)], (-.72, Y1-.10, 1.25), rd, 40); tube([(-.72, Y1-.1, 1.78), (-.66, Y1-.12, 1.76), (-.62, Y1-.11, 1.45)], .010, blackmetal(), fine=6); box(.10, .03, .05, (-.72, Y1-.1, 1.77), blackmetal(), r=.006)
    for nm, a, b_, bg, fg, x, w, h, z in (('ph1', 'VACCINES', 'Every Wednesday', '#f6e7b2', '#7c2a1c', -1.35, .62, .86, 1.95), ('ph2', 'WASH HANDS', 'Before you eat', '#dff0ea', '#14524a', -2.05, .52, .72, 1.9), ('ph3', 'MOTHER CARE', 'Checkups are free', '#fbe7dc', '#8a3322', 1.98, .56, .78, 1.95)): quad(w, h, (x, Y1-.0145, z), picture(tex.poster(nm, a, b_, bg, fg), .5)); box(w+.03, .012, h+.03, (x, Y1-.006, z-h/2-.015), plastic('#d9d4c4', .6, 'pframe'), r=0)
    box(1.22, .05, .07, (-1.35, Y1-.03, 2.62), enamel(), r=.01); cyl(.014, 1.16, (-1.93, Y1-.075, 2.655), glow('#f4f8ff', 6, 'tubel'), rot=(0, pi/2, 0), bev=0); fan((.1, .2, H), .5, .9); put(gltf(khr('DiffuseTransmissionPlant'), 'plant', .36), (1.35, Y1+.05, 1.215), .7)
    s_a.outside(-6, near=14); s_a.day(rot=-35, elev=36, sp=11); portal((.6, Y1-.02, 1.9), (.2, 0, 1.2), (1.9, 1.35)); area((.6, -3.6, 2.8), (0, 1, .8), (3, 1.5), 62, '#fff6e6'); area((-1.35, 2.3, 2.6), (-1.2, 0, 1), (1.1, .1), 14, '#f2f6ff')
from k import portal
from med import *
DOORS = [('er', 'CASUALTY'), ('ward', 'GENERAL WARD'), ('med', 'MEDICINE WARD'), ('paed', "CHILDREN'S WARD"), ('surg', 'OPERATING THEATRE 1'), ('anaes', 'OPERATING THEATRE 2'), ('ob', 'LABOUR ROOM'), ('ortho', 'ORTHOPAEDICS'), ('icu', 'INTENSIVE CARE'), ('ct', 'CT SCAN'), ('cath', 'CATH LAB'), ('eye', 'EYE ROOM'), ('ent', 'ENT ROOM'), ('duty', 'DUTY ROOM')]
WX, WY0, WP, WD, WH_, WZ = 1.75, 1.90, 3.6, .72, 2.34, 1.0   # half width, start, bay, door leaf, door height, floor
doory = lambda i: WY0+3.1+(i//2)*WP
def wingc(): wing('corp')
def wingo(): wing('onco')
DOORSC = [('er', 'EMERGENCY'), ('med', 'GENERAL MEDICINE'), ('surg', 'GENERAL SURGERY'), ('anaes', 'ANAESTHESIOLOGY'), ('paed', 'PAEDIATRICS'), ('ob', 'OBSTETRICS'), ('ortho', 'ORTHOPAEDICS'), ('icu', 'CRITICAL CARE'), ('ct', 'RADIOLOGY'), ('cath', 'CARDIOLOGY'), ('eye', 'OPHTHALMOLOGY'), ('ent', 'ENT')]
DOORSO = [('chemo', 'CHEMOTHERAPY WARD'), ('linac', 'RADIOTHERAPY'), ('petct', 'PET CT SCAN'), ('proton', 'PROTON THERAPY')]
def wing(st='gov'):   # one lamp-lit corridor for the whole hospital: a named door for every department, in the hospital's own coordinates
    k.reset(); DOORS = {'onco': DOORSO, 'corp': DOORSC}.get(st, globals()['DOORS']); cp = st != 'gov'; n_ = len(DOORS)//2; end = doory(len(DOORS)-1)+2.6; z = WZ; H = 3.35; L = end-WY0; cy = (WY0+end)/2
    up_ = mat('wingwall', lambda n, b: (n.set(b, 'Base Color', n.mix(n.math('MULTIPLY', n.noise(1.6, 6, .7, n.pos()), .5), '#efe9da', '#dcd4c0')), n.set(b, 'Normal', n.bump(n.noise(70, 4, .6, n.pos()), .001, .35))), rough=.6); dd = paint('#7fa39a', .3, 'wingdado'); fl = terrazzo('#cfc7b6', ('#8c8478', '#efe8d8', '#6b6257', '#a88f6a'), name='wingfl', tile=.9, joint='#8a765a', size=70, rough=.10); rl = wood('#8a5a34', '#5c391f', '#ad7a4c', 'wingrail', 1); stl = metal('#c9cdcf', .28, 'wingsteel'); lf = plastic('#5f8f88', .33, 'leaf_', .3); fr = enamel('#e9e6dc'); gl_ = plastic('#16201f', .06, 'vis', .9); blue = plastic('#17406e', .35, 'signb', .3); wt = plastic('#fbfaf4', .5, 'signw'); red = plastic('#a8261f', .35, 'signr', .3)
    if cp:
        ok = '#b98a5c' if st == 'corp' else '#c9a27c'; up_ = paint('#f3f1ec', .55, 'wingwall'+st); dd = mat('wingdado'+st, lambda n, b: (n.set(b, 'Base Color', n.mix(n.noise(3.2, 7, .72, n.map(n.pos(), (5, 5, .35))), ok, '#8f6239' if st == 'corp' else '#a87e59'))), rough=.38); fl = tiles('#e9e5dc' if st == 'corp' else '#ece2d6', (1.2, 1.2), '#cfc8ba', 'wingfl'+st, .06, .07, 'XY', 0, .0002); rl = metal('#c4c8ca', .22, 'wingrail'+st); lf = mat('leaf_'+st, lambda n, b: (n.set(b, 'Base Color', n.mix(n.noise(2.6, 7, .7, n.map(n.pos(), (6, 6, .3))), '#c79f70' if st == 'corp' else '#dcc3a5', '#a87c4e' if st == 'corp' else '#c4a27d'))), rough=.35); fr = metal('#9ea4a7', .3, 'wingframe'+st); gl_ = plastic('#22343a', .05, 'vis'+st, .9); blue = plastic('#22343c' if st == 'corp' else '#6b4a72', .3, 'signb'+st, .4); red = plastic('#b03028', .3, 'signr'+st, .4) if st == 'corp' else blue
    lf.name = 'doorpanel'; box(2*(WX+.5), L+.4, .1, (0, cy, z-.1), fl, r=0); box(2*WX+.2, L+.4, .1, (0, cy, z+H), paint('#f1eee6', .8, 'wingceil'), r=0)
    for s in (-1, 1):
        ys = [doory(i) for i in range(0 if s < 0 else 1, len(DOORS), 2)]; cuts = [WY0]+[q for y in ys for q in (y-WD, y+WD)]+[end]
        for a, b in zip(cuts[::2], cuts[1::2]): box(.14, b-a, H, (s*(WX+.07), (a+b)/2, z), up_, r=0); box(.012, b-a, 1.18, (s*(WX-.005), (a+b)/2, z), dd, r=0); box(.02, b-a, .10, (s*(WX-.012), (a+b)/2, z), stone('#6d675c', '#4f4a41', 'wskirt', .3), r=.003); (b-a > 1) and (box(.05, b-a-.24, .11, (s*(WX-.055), (a+b)/2, z+.90), rl, r=.018, seg=3), [box(.05, .03, .05, (s*(WX-.025), a+.2+q*(b-a-.4), z+.93), stl, r=.004) for q in (0, .5, 1)])
        for i, y in zip(range(0 if s < 0 else 1, len(DOORS), 2), ys):
            box(.14, 2*WD, H-WH_, (s*(WX+.07), y, z+WH_), up_, r=0); [box(.19, .07, WH_+.07, (s*(WX+.055), y+q*(WD+.035), z), fr, r=.006) for q in (-1, 1)]; box(.19, 2*WD+.14, .07, (s*(WX+.055), y, z+WH_), fr, r=.006)
            for q in (-1, 1): yc = y+q*WD/2; box(.045, WD-.006, WH_-.012, (s*(WX+.05), yc, z+.006), lf, r=.002); box(.004, WD-.04, .26, (s*(WX+.0265), yc, z+.03), stl, r=0); box(.004, .22, .62, (s*(WX+.0265), yc, z+1.42), stl, r=.0); box(.004, .17, .57, (s*(WX+.0245), yc, z+1.445), gl_, r=0); box(.004, .09, .30, (s*(WX+.0265), y+q*.10, z+.98), stl, r=0)
            nm = DOORS[i][1]; col = red if i == 0 else blue; w_ = .30+.088*len(nm); box(.03, w_, .24, (s*(WX-.015), y, z+WH_+.17), col, r=.008); text(nm, .115, (s*(WX-.032), y, z+WH_+.25), wt, rot=(pi/2, 0, -s*pi/2), depth=.003)
            f_ = min(1.12, .22+.062*len(nm)); xs = s*(WX-.03-f_/2); box(f_, .03, .20, (xs, y-WD-.30, z+2.58), col, r=.006); [text(nm, .078, (xs, y-WD-.30-.0175*g_, z+2.645), wt, rot=(pi/2, 0, 0 if g_ > 0 else pi), depth=.002) for g_ in (1, -1)]; box(.05, .02, .02, (s*(WX-.02), y-WD-.30, z+2.72), stl, r=0); i % 4 == 1 and mark(.13, (s*(WX-.012), y-WD-.62, z+1.62), (pi/2, 0, -s*pi/2), depth=.004)
    box(2*WX, .14, H, (0, end+.07, z), up_, r=0); box(2*WX, .012, 1.18, (0, end-.006, z), dd, r=0); [(box(.78, .05, 2.3, (q*.40, end-.02, z), lf, r=.004), box(.24, .006, .66, (q*.40, end-.048, z+1.38), glow('#fff3dc', 1.6, 'endglow'), r=0)) for q in (-1, 1)]; box(1.3, .03, .24, (0, end-.02, z+2.45), plastic('#1d6b45', .35, 'exitg', .3), r=.008); text('LIFTS TO HELIPAD' if st == 'corp' else 'WARDS AND LIFTS', .12, (0, end-.037, z+2.53), wt, depth=.003)
    smdplate(.40, (0, end-.036, z+2.93), (pi/2, 0, 0), .02); box(1.9, 1.05, .014, (0, WY0+1.35, z), fabric('#1d4a40', 'doormat', 420, .97, sheen=.2), r=.006); [mark(.36, (g_*.42, WY0+1.35, z+.0145), (0, 0, 0 if g_ < 0 else pi), True, .0025, m=fabric('#efeee6', 'matmark', 420, .95)) for g_ in (-1, 1)]   # one reads right on the way in, one on the way out
    for j in range(0 if not cp else n_+1, n_+1): y = WY0+1.2+j*WP; box(1.24, .32, .05, (0, y, z+H-.05), enamel('#f4f4f0'), r=.008); box(1.18, .26, .012, (0, y, z+H-.06), glow('#fdfaf2', 5, 'wpanel'), r=0, base=False) if 0 else quad(1.18, .26, (0, y, z+H-.056), glow('#fdfaf2', 5, 'wpanel'), (pi, 0, 0)); area((0, y, z+H-.07), (0, y, z), (1.18, .26), 62, '#fff7ea')
    if cp:   # one long line of light in a white ceiling, and a soft wash down both walls
        quad(.16, L-1.2, (0, cy, z+H-.012), glow('#fffaf0', 9, 'wpanel'), (pi, 0, 0)); [box(.02, L-1.2, .03, (s*.09, cy, z+H-.02), fr, r=0) for s in (-1, 1)]
        for j in range(n_+1): y = WY0+1.2+j*WP; area((0, y, z+H-.05), (0, y, z), (.3, 3.4), 64, '#fff6e8'); [area((s*(WX-.18), y, z+H-.05), (s*WX, y, z+1), (.05, 3.4), 16, '#ffe7c4') for s in (-1, 1)]
        so = fabric('#4f7f80' if st == 'corp' else '#a9809a', 'wingsofa', 220, .9); L_ = leafmat('#335a20', '#6f9636', 'potleaf2')
        for i, (y, s) in enumerate([(doory(0)+WP/2, 1)]+([(doory(4)+WP/2, -1), (doory(8)+WP/2, 1)] if n_ > 3 else [])): box(.46, 1.7, .26, (s*(WX-.27), y, z+.16), so, r=.05, seg=4); box(.10, 1.7, .5, (s*(WX-.09), y, z+.40), so, r=.04, seg=4); [box(.03, .03, .16, (s*(WX-.1-a), y+b, z), fr, r=0) for a in (.05, .36) for b in (-.75, .75)]; lathe([(0, 0), (.13, 0), (.17, .42), (.14, .42), (0, .38)], (s*(WX-.24), y+1.12, z), plastic('#e9e6de', .4, 'planter')); points(f'wpl{i}', [(s*(WX-.24)+R_.gauss(0, .06), y+1.12+R_.gauss(0, .06), z+.44+R_.uniform(0, .5)) for _ in range(26)], twig('pottw3', 14, .42, (.15, .06), L_, 5), (.6, 1.0), .9, 9+i)
    [box(.10, .14, .22, (s*(WX+.0), WY0+1.2+j*WP+.0, z+H-.22), up_, r=.01) for s in (-1, 1) for j in range(0 if cp else n_+1)]; bw = metal('#9aa3a6', .32, 'benchst')
    for y, s in (() if cp else ((doory(0)+WP/2, 1), (doory(4)+WP/2, -1), (doory(8)+WP/2, 1))):   # steel waiting seats
        for q in (-.56, 0, .56): box(.44, .50, .02, (s*(WX-.36), y+q, z+.43), bw, r=.012, seg=3); box(.02, .50, .40, (s*(WX-.13), y+q, z+.50), bw, r=.012, seg=3, rot=(0, s*.18, 0))
        box(.05, 1.6, .05, (s*(WX-.36), y, z+.37), bw, r=.004); [(box(.05, .05, .37, (s*(WX-.36), y+q, z), bw, r=.004), box(.46, .05, .03, (s*(WX-.36), y+q, z), bw, r=.004)) for q in (-.62, .62)]
    for y, s, a in () if cp else ((doory(2)+WP/2, 1, ('WASH HANDS', 'Before every patient', '#dff0ea', '#14524a')), (doory(0)+WP/2, -1, ('QUIET PLEASE', 'Patients are resting', '#f6ecd4', '#7c2a1c')), (doory(6)+WP/2, 1, ('FALLS', 'Rails up, floor dry', '#fbe7dc', '#8a3322'))): quad(.62, .88, (s*(WX-.016), y, z+2.32), picture(tex.poster('wg'+a[0][:4], *a), .5), (pi/2, 0, -s*pi/2)); box(.012, .66, .92, (s*(WX-.008), y, z+1.42), plastic('#d9d4c4', .6, 'pframe'), r=0)
    rd = plastic('#b3201c', .25, 'extred', .5)
    for y, s in ((doory(2)-WP/2+.55, -1),)+(((doory(6)+WP/2+.5, -1),) if n_ > 3 else ()): lathe([(0, 0), (.075, 0), (.08, .02), (.08, .40), (.05, .47), (.02, .49), (.02, .53), (0, .53)], (s*(WX-.12), y, z+1.2), rd, 40); tube([(s*(WX-.12), y, z+1.72), (s*(WX-.14), y+.07, z+1.70), (s*(WX-.13), y+.10, z+1.42)], .010, blackmetal(), fine=6); box(.05, .10, .05, (s*(WX-.12), y, z+1.72), blackmetal(), r=.006)
    if not cp:   # the wall around the front door, seen from the corridor on the way out: seen by the eye only, so the light stays as it was
        FD, FH, yf = .88, 2.70, WY0+.03
        with since() as gf:
            [box(WX-FD+.02, .08, H, (s*(WX+FD+.02)/2, yf, z), up_, r=0) for s in (-1, 1)]; box(2*FD+.02, .08, H-FH, (0, yf, z+FH), up_, r=0)
            for s in (-1, 1): box(WX-FD-.09, .012, 1.18, (s*(WX+FD+.09)/2, yf+.045, z), dd, r=0); box(WX-FD-.09, .02, .10, (s*(WX+FD+.09)/2, yf+.05, z), stone('#6d675c', '#4f4a41', 'wskirt', .3), r=.003); box(.09, .13, FH+.09, (s*(FD+.045), yf+.012, z), fr, r=.006)
            box(2*FD+.18, .13, .09, (0, yf+.012, z+FH), fr, r=.006); box(1.02, .03, .24, (0, yf+.055, z+FH+.17), paint('#17593a', .95, 'exitm'), r=.004); text('WAY OUT', .14, (0, yf+.072, z+FH+.24), paint('#fbfaf4', .9, 'signm'), rot=(pi/2, 0, pi), depth=.003)
        for o in gf.objs: o.visible_diffuse = o.visible_glossy = o.visible_shadow = o.visible_transmission = o.visible_volume_scatter = False
    [area((0, WY0-.1, z+1.8), (0, WY0+6, z+1.2), (2.6, 2.4), 30, '#fff1dc')]; haze(end-1, '#f4efe4', .04, 6, z) if 0 else None
def wingkeys(DOORS=None):
    DOORS = DOORS or globals()['DOORS']; YS = [y for y in (1.0, 3.6, 6.6, 10.0, 13.6, 17.2, 20.8, 24.2) if y < doory(len(DOORS)-1)-.5]
    K = {f'c{j}': ((0, y, WZ+1.62), (0, y+6, WZ+1.42)) for j, y in enumerate(YS)}; K['cm'] = ((0, -1.5, WZ+1.66), (0, 4.5, WZ+1.36))
    K.update({f'd_{nm}': (((-1 if i % 2 else 1)*.95, doory(i)-.15, WZ+1.6), ((1 if i % 2 else -1)*WX, doory(i), WZ+1.42)) for i, (nm, _) in enumerate(DOORS)}); return K
def dep(fn, kind='steel', box_=(-1.05, 1.3, -1.35, -.1)):
    def f(): fn(); clear(*box_, .02, 1.5, 1.6); ttable(kind)
    return f
import s_b
def medward():   # two beds of a medicine ward in the morning
    s_a.med(); hbed((-1.45, 1.15, 0), 0, '#6d8fa8', .4, seed=12); ivpole((-.72, 1.85, 0), .4, 2.0, 2, 1); monitor((-1.95, 2.02, 1.62), .3, .36, .27, monpic('mon1', ('ecg', 'spo2', 'resp')))
from s_a import ivpole, monitor, monpic
# ---------- outside
def variant(name, subs, extra=None):   # the college's own building code with other walls, words and light
    src = inspect.getsource(c2.college2)
    for a, b in subs:
        assert a in src, a[:60]; src = src.replace(a, b)
    ns = c2.__dict__; exec(src.replace('def college2', 'def '+name), ns); keep = ns['anat']; ns['anat'] = lambda *a: None
    try: ns[name]()
    finally: ns['anat'] = keep
def buff(c1, c2_, name):   # painted plaster that has seen many rains
    def f(n, b):
        g = n('ShaderNodeNewGeometry'); p = g.outputs['Position']; a = n.noise(.6, 6, .65, p); st = n.noise(1, 7, .72, n.map(p, (3.4, 3.4, .22))); fi = n.noise(38, 6, .7, p); c = n.mix(a, c1, c2_); c = n.mix(n.math('MULTIPLY', n.ramp(st, (.5, 0), (.74, 1)), .55), c, '#6f6552', 'MULTIPLY'); c = n.mix(n.ramp(fi, (.62, 0), (.74, .3)), c, '#8d7f66', 'MULTIPLY')
        z = n('ShaderNodeSeparateXYZ', {0: p}).outputs[2]; c = n.mix(n('ShaderNodeMapRange', {0: z, 1: 1.0, 2: 2.2, 3: .5, 4: 0}).outputs[0], c, '#75654c', 'MULTIPLY'); n.set(b, 'Base Color', c); n.set(b, 'Normal', n.bump(n.math('ADD', a, n.math('MULTIPLY', fi, .5)), .006, .6))
    return mat(name, f, rough=.85)
c2.buff = buff
def hosp_cross():   # a green cross on the roof, lit
    g_ = glow('#2fae74', 1.6, 'gcross'); w = plastic('#f1efe6', .4, 'crossback'); box(2.5, .3, 2.5, (0, -.6, 13.0), w, r=.12); box(1.7, .1, .55, (0, -.80, 13.98), g_, r=.03); box(.55, .1, 1.7, (0, -.80, 13.4), g_, r=.03); [cyl(.06, 1.2, (s*.8, -.5, 12.0), blackmetal()) for s in (-1, 1)]
    for x in (-3.6, 3.8): lathe([(0, 0), (1.0, 0), (1.05, .1), (1.05, 1.4), (.9, 1.6), (.3, 1.8), (0, 1.82)], (x, 5, 10.4), plastic('#23282a', .6, 'tank'))
c2.hosp_cross = hosp_cross
def bedgarden():   # where the college has its pool, the hospital has a long bed of flowers
    e = earth('#5b4530', '#3d2d1f', 'bed'); st = stone('#c4b79c', '#93866c', 'coping', .75); box(4.7, 21.4, .4, (0, -17.4, -.42), e, r=0); [box(.95, 22.2, .34, (s*2.68, -17.4, -.2), st, r=.035) for s in (-1, 1)]; [box(4.54, .55, .34, (0, y, -.2), st, r=.035) for y in (-6.6, -28.2)]
    L = leafmat('#3a6124', '#7a9c3a', 'potleaf'); points('bedleaf', [(R_.uniform(-2.1, 2.1), R_.uniform(-27.6, -7.1), .05+R_.uniform(0, .28)) for _ in range(900)], twig('pottw', 14, .36, (.11, .05), L, 5), (.8, 1.4), .9, 2)
    for i in range(230): x, y = R_.uniform(-2.1, 2.1), R_.uniform(-27.6, -7.1); col, dk = (('#d9a02b', '#a06a10'), ('#e2492a', '#9c2412'), ('#efe7d2', '#c9b98d'))[int((y+28)//2.4) % 3]; s_phc.bloomat(col, dk, Vector((x, y, .42+R_.uniform(-.05, .1))))
c2.bedgarden = bedgarden
GR = "grounds(); trees(); campus();"
def gh(light, wall):
    c2.grounds_h = lambda: None; src = inspect.getsource(c2.grounds); src = re.sub(r"st = stone\('#c4b79c'.*?'poolbed'\), r=0\)", "bedgarden()", src, flags=re.S); exec(src.replace('def grounds', 'def grounds_h'), c2.__dict__)
    ds = inspect.getsource(c2.college2); i = ds.index("    lathe([(4.6, 0)"); j = ds.index("\n", i)
    variant('gh_', [("br = brick2()", f"br = buff({wall})"), (ds[i:j], "    hosp_cross()"), ("'MEDICAL COLLEGE'", "'GENERAL HOSPITAL'"), ("plaque('ANATOMY'", "plaque('CASUALTY'"), ("plaque('PHYSIOLOGY'", "plaque('OUTPATIENTS'"), ("'LECTURE HALL'", "'WARDS'"), ("'DISSECTION HALL'", "'THEATRES'"), ("grounds();", "grounds_h();"), ("k.sky(24, 118, .19, 1.0, 1.9, 1); sun(27, 132, 8.0, '#ffddac', .6)", light), ("put(auto(), (-15.5, -4.3, 0), pi/2+.1)", "put(auto(), (-13.5, -4.3, 0), -pi/2+.1)")])
def gh_gold(): gh("k.sky(13, 150, .26, 1.0, 2.0, 1); sun(17, 156, 7.4, '#ffc689', .6)", "'#dcc48f', '#cdb27c', 'buffw'")
NIGHT = [0]
def nightair():
    old = c2.haze; c2.haze = lambda y, col, *a, **q: old(y, '#1b2542', *a, **q); src = inspect.getsource(c2.corridor)
    for a, b in (("glow('#f3f6ff', 7, 'endwin')", "glow('#2a3a66', .5, 'endwin')"), (" 190, '#eaf1ff'", " 14, '#9fb4e6'")): assert a in src, a; src = src.replace(a, b)
    exec(src, c2.__dict__)
def gh_night(): NIGHT[0] = 1; nightair(); gh("world((.022, .040, .115), 1.0); sun(24, 215, .35, '#a9c0ff', 2); [point((s*3.0, y, 3.1), 90, '#ffd49a', .12) for y in (-9.3, -14.3, -19.3, -24.3) for s in (-1, 1)]; [point((x, -.4, 4.6), 60, '#ffd9a6', .15) for x in (-4, 0, 4)]; area((0, -6, 13), (0, -1.5, 9), (8, 1), 160, '#ffe0b4')", "'#d5d6cc', '#bfc3b8', 'whitew'")
def lobby():   # the hall behind the hospital's glass doors
    w = wood('#a5764a', '#75502f', '#c4936a', 'lobbyw', 2, .4); fl = terrazzo('#ddd6c8', ('#a89f90', '#f3eee2', '#8a8174'), name='lobbyfl', rough=.12, size=90); wl = paint('#ece6da', .7, 'lobbywall'); box(6.6, 11, .1, (0, 11.9, -.06), fl, r=0); box(6.6, 11, .1, (0, 11.9, 3.75), paint('#f3efe6', .8, 'lobbyc'), r=0); [box(.1, 11, 3.8, (s*3.22, 11.9, 0), wl, r=0) for s in (-1, 1)]; [box(1.95, .1, 3.8, (s*2.325, 17.4, 0), w, r=0) for s in (-1, 1)]; box(2.7, .1, .9, (0, 17.4, 2.9), w, r=0); [box(.09, .16, 2.9, (s*1.35, 17.37, 0), brass(), r=.004) for s in (-1, 1)]; box(2.79, .16, .09, (0, 17.37, 2.9), brass(), r=.004)
    [box(5.6, .10, .02, (0, 7.6+i*2.3, 3.72), glow('#fff3dd', 9, 'lobbylamp'), r=0) for i in range(4)]; box(.85, 2.6, 1.05, (-2.55, 14.6, 0), w, r=.03); box(1.0, 2.8, .05, (-2.52, 14.6, 1.05), stone('#e8e2d6', '#cfc6b6', 'lobbytop', .3), r=.01); text('RECEPTION', .19, (-2.32, 17.33, 2.3), brass(), depth=.02); text('DEPARTMENTS', .19, (0, 17.33, 3.32), brass(), depth=.02); so = fabric('#5d7f78', 'lobbysofa', 220, .9)
    for s in (-1, 1): box(.8, 2.4, .42, (s*2.65, 10.3, 0), so, r=.08); box(.2, 2.4, .85, (s*2.98, 10.3, 0), so, r=.07); lathe([(0, 0), (.2, 0), (.27, .42), (.23, .42), (0, .36)], (s*2.7, 12.6, 0), stone('#b7b0a3', '#948d80', 'conc', .85)); L = leafmat('#335a20', '#6f9636', 'potleaf2'); points(f'lobp{s}', [(s*2.7+R_.gauss(0, .14), 12.6+R_.gauss(0, .14), .45+R_.uniform(0, .8)) for _ in range(40)], twig('pottw3', 14, .42, (.15, .06), L, 5), (.8, 1.3), .9, 3+s)
    [point((0, y, 3.2), 45, '#fff0d8', .3) for y in (8.5, 12, 15.5)]
SIGN_ = "text('SUPERSPECIALITY HOSPITAL', 1.22, (0, -1.80, 5.18), glow('#ffffff', 1.5, 'signlit'), depth=.06); box(18.6, .12, 1.75, (0, -1.68, 4.72), plastic('#16323c', .35, 'signboard', .3), r=.02)"
def tower():
    s_c.front = lambda: [box(120, 40, .05, (0, -58, -.075), asphalt() if 'asphalt' in globals() else stone('#6a6a68', '#55554f', 'conc', .85), r=0), box(120, 16, .05, (0, -30, -.07), tiles('#cbc3b4', (.9, .9), '#a59c8b', 'plazaout', .7, .3, 'XY', .5, .003), r=0)]
    src = inspect.getsource(s_c.hospital)
    subs = [("text('MULTISPECIALITY HOSPITAL', .78, (0, -1.68, 4.96), al, depth=.05)", SIGN_), ("box(60, 20, 5.0, (0, 16.5, 0), ston, r=.02)", "[box(26.7, 20, 5.0, (s*16.6, 16.5, 0), ston, r=.02) for s in (-1, 1)]; box(6.7, 20, 1.2, (0, 16.5, 3.8), ston, r=.02)"), ("box(46, .3, 4.0, (0, 6.42, .3), g_, r=.01)", "[box(19.8, .3, 4.0, (s*13.1, 6.42, .3), g_, r=.01) for s in (-1, 1)]"), ("for i in range(21)]; box(62", "for i in range(21) if i not in (9, 10, 11)]; box(62"), ("quad(6.2, 3.4, (0, 6.24, 1.8), glow_pic('/home/user/r/pic_lobby.png', .8))", "lobby()"), ("quad(6.1, 3.3, (0, 6.10, 1.75), glass('#eef4f2', .0, 'doorgl', thin=True))", "[quad(1.5, 3.3, (s*2.3, 6.10, 1.75), glass('#eef4f2', .0, 'pane', thin=True)) for s in (-1, 1)]"), ("(-3.1, -1.55, 0, 1.55, 3.1)", "(-3.1, -1.55, 1.55, 3.1)"), ("for x in (-.12, .12)]", "for x in (-1.62, 1.62)]")]
    for a, b in subs: assert a in src, a[:50]; src = src.replace(a, b, 1)
    a = 'tower(8.5, 26, 11, 14, 6, round_=1, seed=5); tower(-32, -15.5, 13, 14, 5, round_=1, seed=8)'; assert a in src; src = src.replace(a, 'tower(8.5, 22, 8, 10, 6, round_=1, seed=5); tower(-26, -15.5, 8, 10, 5, round_=1, seed=8); pad()')
    import heli; s_c.pad = lambda: ([box(.45, .45, 4.2, (-3.25+a, 10.6+b, 39.4), stone('#d6d1c6', '#b8b2a5', 'fairface', .6, .5, .0008), r=.02) for a in (-4, 4) for b in (-3.6, 3.6)], heli.helipad((-3.25, 10.6, 43.4)))
    s_c.lobby = lobby; exec(src.replace('def hospital', 'def hospital_'), s_c.__dict__); s_c.hospital_(); s_c.front()
def phc(): s_phc.build()
def streetlife():   # wires for the lamps, a pavement, a worn road with puddles, windows and pipes on the buildings
    for o in list(bpy.context.scene.objects):
        if o.type == 'MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name.startswith(('bulb', 'tar2')): bpy.data.objects.remove(o)
    r = random.Random(3); bk = blackmetal(); wr = plastic('#141414', .6, 'wire'); bl = glow('#ffcf8a', 7, 'bulbs'); gc = plastic('#26282a', .5, 'bulbcap')
    def tar(n, b):
        p = n.pos(); w = n.ramp(n.noise(.32, 4, .55, p), (.50, 0), (.57, 1)); fi = n.noise(60, 5, .8, p); c = n.mix(n.noise(.8, 5, .7, p), '#4a4846', '#302f31'); c = n.mix(n.ramp(n.noise(2.2, 3, .5, p), (.62, 0), (.66, .6)), c, '#242326'); n.set(b, 'Base Color', n.mix(w, c, '#141416')); n.set(b, 'Roughness', n('ShaderNodeMapRange', {0: w, 1: 0, 2: 1, 3: .82, 4: .05}).outputs[0]); n.set(b, 'Normal', n.bump(n.math('MULTIPLY', fi, n.math('SUBTRACT', 1, w)), .006, .8))
    grid(120, 60, 1, 1, lambda x, y: -.5, mat('tarwet', tar), (0, 34, 0)); pv = tiles('#a39a8b', (.45, .45), '#6d6558', 'footpath', .8, .4, 'XY', .5, .004); kb = stone('#b9b2a4', '#8f887a', 'kerbst', .85); box(60, 2.4, .13, (0, 14.7, -.52), pv, r=0); [box(1.45, .18, .2, (-22+i*1.5, 13.42, -.52), kb, r=.02) for i in range(30)]
    for (x0, y0, z0), (x1, y1, z1), n_ in (((-9.5, 13.2, 3.9), (.2, 13.2, 4.0), 17), ((.2, 13.2, 4.0), (9.8, 13.2, 3.8), 17), ((.2, 13.2, 4.0), (3.4, 5.0, 4.4), 12)):
        P = [(x0+(x1-x0)*t, y0+(y1-y0)*t, z0+(z1-z0)*t-.55*4*t*(1-t)) for t in [i/24 for i in range(25)]]; tube(P, .009, wr, fine=0, seg=5)
        for i in range(1, n_): t = i/n_; q = (x0+(x1-x0)*t, y0+(y1-y0)*t, z0+(z1-z0)*t-.55*4*t*(1-t)); cyl(.016, .05, (q[0], q[1], q[2]-.05), gc, bev=0); ball(.034, (q[0], q[1], q[2]-.085), bl, (1, 1, 1.25), 12)
    for x in (-9.5, .2-6.6, 9.8): lathe([(0, 0), (.11, 0), (.10, .4), (.07, 6.4), (0, 6.42)], (x, 13.1, -.5), stone('#8f8a80', '#6b665d', 'pole', .85)); box(1.3, .07, .07, (x, 13.1, 5.4), bk, r=.01)
    for z in (5.42, 5.5): tube([(x, 13.1+.0, z-.5*abs(((x+9.5) % 6.45)/6.45-.5)*0) for x in (-22, -9.5, -6.4, 9.8, 24)], .012, wr, fine=0, seg=5)
    fr = plastic('#d8cdb8', .6, 'winframe'); dk = plastic('#1d2530', .1, 'nightglass', .8); lt = glow('#ffc680', .8, 'winlit2'); cu = fabric('#a8674a', 'curt', 120, .5)
    for i in range(9):
        x = -16+i*4.2
        if abs(x-.8) < 2.5: continue
        for z in (3.9, 6.0):
            for j in (-1, 1): m = lt if r.random() < .4 else dk; box(1.0, .06, 1.25, (x+j*.95, 15.96, z), m, r=0); [box(.07, .12, 1.35, (x+j*.95+q*.5, 15.93, z-.05), fr, r=0) for q in (-1, 0, 1)]; [box(1.1, .12, .07, (x+j*.95, 15.93, z+q), fr, r=0) for q in (-.05, .62, 1.25)]; box(1.3, .4, .06, (x+j*.95, 15.8, z+1.36), fr, r=.01)
        cyl(.05, 7, (x+1.95, 15.9, -.5), plastic('#8d8577', .6, 'pipe'), bev=0); r.random() < .6 and box(.8, .35, .55, (x-.2, 15.8, 5.35), plastic('#cfcfc8', .5, 'acbox'), r=.02)
def clinic_out():   # the clinic on its market street, eight in the evening
    k.reset(); s_d.street(); X, Y = .8, 15.0; streetlife(); cr = buff('#eadcc0', '#d8c7a4', 'clinicw'); wd = wood('#6b3f22', '#3f2312', '#8d5a32', 'framev2', 2, .4); clear(-2.0, 3.6, 14.6, 21, -.4, 4.6, 9); g0 = -.5
    H = 3.6; W = 5.2; ex = lambda pts, holes: extrude(pts, .25, (X, Y, g0), cr, r=.01, rot=(pi/2, 0, 0), holes=holes, seg=1); ex([(-W/2, 0), (W/2, 0), (W/2, H+.8), (-W/2, H+.8)], [hole(-.95, .35, 1.25, 2.35), hole(1.0, 1.0, 2.0, 1.55)])
    box(W, 4.2, .3, (X, Y+2.2, g0), stone('#b7b0a3', '#948d80', 'conc', .85), r=0); fl = tiles('#cdbfa3', (.4, .4), '#9b8d72', 'clf', .3, .25, 'XY', .5, .002); box(W, 4, .04, (X, Y+2.2, g0+.3), fl, r=0); wl = paint('#e6d9bd', .7, 'clin'); [box(.1, 4, H, (X+s*W/2, Y+2.2, g0), wl, r=0) for s in (-1, 1)]; box(W, .1, H, (X, Y+4.2, g0), wl, r=0); box(W, 4.2, .1, (X, Y+2.2, g0+H-.2), wl, r=0)
    [point((X+x, Y+2.4, g0+2.9), 38, '#ffdcae', .2) for x in (-1.2, 1.2)]; [box(.07, .1, 2.35, (X-.95+s*.60, Y-.02, g0+.35), wd, r=.006) for s in (-1, 1)]; box(1.27, .1, .07, (X-.95, Y-.02, g0+2.65), wd, r=.006)
    with since() as g: box(.58, .045, 2.25, (.29, 0, 0), wd, r=.006)
    group(g.objs, (X-.95+.57, Y+.02, g0+.36), (0, 0, 1.25)); window((X+1.0, Y-.05, g0+1.0), 2.0, 1.55, wd, 3, 1); box(2.3, .3, .05, (X+1.0, Y-.12, g0+.95), stone(), r=.008)
    for i in range(2): box(1.7, .32, .16*(2-i), (X-.95, Y-.42-i*.32, g0), stone('#b7b0a3', '#948d80', 'conc', .85), r=.012)
    im = tex.label('clinicsign', 'FAMILY CLINIC', '', '#0f5b4c', '#fdf6e2', 1500, 260); quad(4.4, .76, (X, Y-.31, g0+3.78), picture(im, .4, 1.1)); box(4.52, .08, .86, (X, Y-.27, g0+3.35), blackmetal(), r=.01); gc = glow('#33b87c', 2.2, 'gcross2'); box(.62, .08, .2, (X+W/2-.2, Y-.75, g0+3.05), gc, r=.02); box(.2, .08, .62, (X+W/2-.2, Y-.75, g0+2.84), gc, r=.02); tube([(X+W/2-.2, Y-.02, g0+3.15), (X+W/2-.2, Y-.75, g0+3.15)], .015, blackmetal(), fine=0)
    bw = wood('#8a5a34', '#5c391f', '#ad7a4c', 'corbench', 0); [box(1.5, .13, .035, (X+1.0, Y-.72-i*.15, g0+.45), bw, r=.006) for i in range(3)]; [box(.05, .42, .45, (X+1.0+s*.62, Y-.87, g0), blackmetal(), r=.003) for s in (-1, 1)]; t = stone('#b0583a', '#8a3f28', 'terracotta', .8); L = leafmat('#335a20', '#6f9636', 'potleaf2')
    for s, x in ((-1, X-1.95), (1, X+.05)): lathe([(0, 0), (.15, 0), (.22, .32), (.25, .32), (.25, .38), (.215, .38), (.20, .33), (0, .33)], (x, Y-.4, g0), t); points(f'clp{s}', [(x+R_.gauss(0, .09), Y-.4+R_.gauss(0, .09), g0+.36+R_.uniform(0, .5)) for _ in range(28)], twig('pottw3', 14, .42, (.15, .06), L, 5), (.7, 1.2), .9, 3+s)
    dk = wood('#74451f', '#432411', '#9a632f', 'deskwood', 0, .32, 1, .3); box(1.5, .5, 1.0, (X+.9, Y+2.6, g0+.34), dk, r=.02); bookrow(X+.2, X+1.6, Y+3.95, g0+1.8, 5, .3, .9); quad(.6, .84, (X-1.3, Y+4.13, g0+2.0), picture(tex.poster('p4', 'OPD', '9 AM to 1 PM', '#e6eef2', '#1c3f57'), .5)); box(5.4, .16, .2, (X, Y-.3, g0+3.1), cr, r=.02); point((X-.9, Y-.9, g0+3.0), 30, '#ffe0b0', .1); point((X+1.2, Y-1.2, g0+3.0), 26, '#ffe0b0', .1)
    point((-1.2, 7.5, 4.6), 260, '#ffd9a8', .3); point((2.6, 12.4, 3.6), 90, '#ffd9a8', .2); world((.05, .075, .16), 1.3); [point((x, 8, 5.2), 120, '#ffcf9a', .3) for x in (-7, 0, 7)]
def noglare():
    if NIGHT[0]:
        for m in bpy.data.materials:
            if re.search('opal|lampg|lamps|globe|lant', m.name.lower()) and m.use_nodes:
                for b in m.node_tree.nodes:
                    if b.type == 'BSDF_PRINCIPLED': b.inputs['Emission Color'].default_value = (1, .74, .42, 1); b.inputs['Emission Strength'].default_value = 5; print('lit', m.name)
    for o in bpy.context.scene.objects:
        if o.type == 'LIGHT' and o.data.type == 'POINT': o.visible_glossy = False
OUT = (0, 1.1, 2.1, 3.1, 4.1, 5.1, 6.1, 7.2); GHP = [((5.4, -48, 7.6), (.3, 0, 7.4)), ((4.6, -34, 4.4), (.2, 0, 6.4)), ((4.1, -23, 2.4), (.2, 0, 5.4)), ((3.75, -14.2, 1.9), (.1, 0, 4.5)), ((3.55, -9.0, 1.85), (0, 0, 3.7)), ((1.7, -5.9, 2.15), (0, 1.5, 3.0)), ((.3, -3.2, 2.62), (0, 6, 2.8)), ((0, .6, 2.62), (0, 14, 2.6)), ((0, 4.4, 2.6), (.1, 17, 2.5))]
GHC = [((1.2, -24, 3.6), (0, 0, 4.2)), ((.9, -17, 3.0), (0, 0, 3.6)), ((.6, -11, 2.75), (0, 2, 3.2)), ((.3, -6.5, 2.65), (0, 6, 2.75)), ((.1, -3, 2.62), (0, 10, 2.62)), ((0, .6, 2.62), (0, 14, 2.6)), ((0, 4.4, 2.6), (0, 17, 2.5))]; CEN = (0, 1, 2, 3, 4, 4.9)   # straight up the middle, level
RP = [((1.7, -3.75, 1.66), (-.7, 1.2, 1.15)), ((1.15, -3.4, 1.63), (-.35, 1.1, 1.12)), ((.5, -2.95, 1.6), (0, .9, 1.08)), ((.1, -2.5, 1.55), (.1, .8, 1.03))]; R3 = (0, .75, 1.5, 2.25, 3); SX = lambda e: (RP, R3, (1, 3), e)
def paedday():   # the children's ward: a child's bed at the window; the big incubator stands by the wall, so the small one on the table has no twin behind it
    src = inspect.getsource(s_b.paed); a = "incubator((-.28, .72, 0), .12);"; assert a in src
    src = src.replace(a, "incubator((-1.85, -.75, 0), 1.45); hbed((-.05, 1.12, 0), 0, '#e3b04b', .5, seed=5);"); s_b.__dict__.setdefault('hbed', __import__('s_a').hbed); exec(src, s_b.__dict__); s_b.paed()
    # the painted hills on the wall become a whole picture: a sun, clouds, trees and birds
    X = 2.494; cnt = [0]; disc = lambda y, z, r, c, n_: cnt.__setitem__(0, cnt[0]+1) or cyl(r, .003, (X-.0011*(cnt[0] % 9), y, z), paint(c, .6, 'mural'+n_), rot=(0, -pi/2, 0), bev=0, base=False)
    disc(-.55, 1.95, .20, '#f2b63c', 'sun'); [box(.004, .03, .11, (X-.002, -.55+.29*cos(i*pi/6), 1.95+.29*sin(i*pi/6)-.055), paint('#f2b63c', .6, 'muralsun'), r=0, rot=(i*pi/6-pi/2, 0, 0)) for i in range(12)]
    [disc(y, z, r, '#fbfaf5', 'cloud') for y, z, r in ((.75, 2.02, .12), (.92, 2.07, .15), (1.10, 2.02, .12), (-1.75, 1.78, .10), (-1.61, 1.82, .13), (-1.46, 1.78, .10))]
    for y, z in ((-1.55, .62), (-1.05, .50), (-2.05, .52)): box(.004, .05, z, (X+.003, y, 0), paint('#8a5f3c', .6, 'muraltrunk'), r=0); [disc(y+a, z+.16+b, r, '#5f9e74' if r > .13 else '#8cc08f', 'leaf'+('a' if r > .13 else 'b')) for a, b, r in ((0, 0, .20), (.10, .12, .12), (-.09, .10, .12))]
    [tube([(X-.002, y-.07, z+.03), (X-.002, y-.03, z+.045), (X-.002, y, z), (X-.002, y+.03, z+.045), (X-.002, y+.07, z+.03)], .006, paint('#4a5f63', .6, 'muralbird'), fine=0) for y, z in ((.15, 2.12), (.35, 1.98), (-.05, 1.86))]
def erday():   # casualty by day: the same room, its ambulance doors closed and frosted, bright with daylight behind them (one plain surface, so nothing thin can break up)
    s_a.er(); al = metal('#c2c6c8', .35, 'eralu'); Y = 3.4
    for o in [o for o in bpy.data.objects if o.name.startswith('pane')]: bpy.data.objects.remove(o)
    fr = mat('frost', lambda n, b: (n.set(b, 'Base Color', '#e9eff0'), n.set(b, 'Emission Color', n.mix(n.noise(.9, 2, .5, n.obj()), '#dfeaf0', '#f6f7f2')), n.set(b, 'Emission Strength', .75)), rough=.35)
    for i in range(4): box(.61, .02, 2.2, (-.93+i*.62, Y-.075, .1), fr)
    for i in range(5): box(.045, .05, 2.3, (-1.24+i*.62, Y-.09, .02), al, r=.004)
    [box(2.5, .05, .07, (0, Y-.09, z), al, r=.004) for z in (.02, 2.25)]; box(2.44, .022, .10, (0, Y-.078, 1.10), plastic('#b3261e', .3)); [tube([(x, Y-.13, .95), (x, Y-.13, 1.45)], .012, metal()) for x in (-.07, .07)]
    area((0, Y-.25, 1.3), (0, -1, .9), (2.3, 2.0), 45, '#eaf2ff'); world((.35, .42, .5), .5); st = metal('#c9cdcf', .25, 'ertable'); box(1.55, .62, .03, (.1, -.80, .90), st, r=.006); box(1.5, .56, .02, (.1, -.80, .28), st, r=.004); [cyl(.016, .90, (.1+a*.72, -.80+b*.27, 0), st) for a in (-1, 1) for b in (-1, 1)]; area((.1, -1.6, 2.8), (.1, -.8, .9), (1, .6), 10, '#fff4e6')

R4 = (0, .5, 1, 1.5, 2, 2.5, 3)
SC = {   'med': (dep(medward, 'wood', (-1.6, 1.25, -1.35, .45)), *SX(.55)), 'surg': (dep(s_a.surg), *SX(.3)), 'anaes': (dep(s_b.anaesroom), *SX(.3)), 'ob': (dep(s_b.ob, 'wood'), *SX(.3)), 'paed': (dep(paedday, 'wood'), *SX(.3)), 'icu': (dep(s_a.icu), *SX(.3)), 'ortho': (dep(s_d.ortho), *SX(.45)), 'ent': (dep(s_d.ent, 'wood'), *SX(.45)), 'eye': (dep(s_d.eye, 'wood'), *SX(.75)), 'ct': (dep(s_d.radio), *SX(.3)), 'phcroom': (phcroom, [((1.7, -3.75, 1.64), (-.7, 1.2, 1.1)), ((1.15, -3.4, 1.6), (-.35, 1.1, 1.05)), ((.5, -2.95, 1.54), (0, .9, .98)), ((.1, -2.55, 1.47), (.1, .8, 1.0))], R3, (1, 3), .35), 'cath': (dep(s_d.cath), *SX(.45)),
 # scene, road, stops on the road, stops with a look to both sides, exposure
 'college': (c2.college2, None, None, None, None),
 'gh-gold': (gh_gold, GHC, CEN, (.8, 3), .25), 'gh-night': (gh_night, GHC, CEN, (.8, 3), .35),
 'tower': (tower, [((-.8, -24, 3.0), (0, 0, 8.0)), ((0, -16, 3.0), (0, 2, 5.4)), ((0, -7, 2.3), (0, 6, 3.0)), ((0, -.2, 1.8), (0, 10, 2.0)), ((0, 4.6, 1.7), (0, 14, 1.62)), ((0, 9, 1.66), (0, 16, 1.6)), ((0, 13, 1.64), (0, 20, 1.58)), ((0, 16.6, 1.62), (0, 24, 1.56))], (0, .8, 1.6, 2.4, 3.2, 4, 5, 6, 6.9), (1, 4.4, 5.6), .08),
 'phc': (phc, [((-1.6, -15.5, 2.2), (.1, 0, 2.3)), ((-1.0, -11.5, 1.9), (.1, 0, 2.1)), ((-.2, -7.8, 1.8), (.1, 0, 2.0)), ((.0, -4.8, 1.9), (.05, 2, 1.95)), ((0, -2.2, 2.05), (0, 5, 2.0))], (0, .7, 1.4, 2, 2.6, 3.3, 4), (0, 2.2), .05),
 'clinic-out': (clinic_out, [((-4.6, 2.5, 1.7), (.4, 15, 1.9)), ((-2.2, 6.6, 1.35), (.5, 15, 1.7)), ((-.3, 10.6, 1.2), (.4, 15, 1.5)), ((-.15, 13.3, 1.2), (-.1, 18, 1.35))], (0, .6, 1.2, 1.8, 2.4, 3), (0, 1.9), .85),
 'ward': (ward, [((.9, -3.6, 1.64), (-.5, 4, 1.25)), ((.35, -1.0, 1.6), (-.1, 5, 1.1)), ((0, 1.2, 1.5), (0, 6, 1.0)), ((0, 2.75, 1.40), (0, 6, .88))], R4, (0, 1.5, 3), 1.0),
 'duty': (duty, [((1.2, -3.2, 1.62), (-1.0, 1.6, 1.25)), ((.6, -2.2, 1.58), (-.35, 1.9, 1.15)), ((.12, -1.1, 1.48), (-.05, 2.2, 1.0)), ((0, -.45, 1.40), (0, 2.8, .88))], R4, (0, 1.5, 3), .1),
 'er': (erday, [((1.9, -3.8, 1.68), (-.9, 1.2, 1.1)), ((1.3, -3.45, 1.64), (-.4, 1.0, 1.1)), ((.5, -2.95, 1.6), (0, .9, 1.08)), ((.1, -2.5, 1.55), (.1, .8, 1.03))], R4, (0, 1.5, 3), -.12),
 'clinic': (clinic, [((1.3, -3.7, 1.62), (-.7, 1.6, 1.25)), ((.7, -2.7, 1.58), (-.2, 1.9, 1.15)), ((.2, -1.55, 1.48), (.05, 2.2, 1.0)), ((.05, -.85, 1.42), (.05, 2.4, .90))], R4, (0, 1.5, 3), .85),
 'consult': (consult, [((1.4, -3.7, 1.62), (-.8, 1.6, 1.25)), ((.7, -2.7, 1.58), (-.3, 1.9, 1.15)), ((.15, -1.5, 1.48), (0, 2.2, 1.0)), ((0, -.75, 1.42), (0, 2.5, .90))], R4, (0, 1.5, 3), .35)}
SC['wing'] = (wing, wingkeys(), None, None, .1)
SC['wingc'] = (wingc, wingkeys(DOORSC), None, None, .1)
SC['wingo'] = (wingo, wingkeys(DOORSO), None, None, .1)
import s_o
SC['linac'] = (dep(s_o.linac), *SX(.3)); SC['petct'] = (dep(s_o.petct), *SX(.3)); SC['proton'] = (dep(s_o.proton), *SX(.3)); SC['chemo'] = (dep(s_d.onco, 'wood'), *SX(.45))

ONCSIGN = "text('ONCQIS  CANCER HOSPITAL', 1.22, (0, -1.80, 5.18), glow('#ffffff', 1.5, 'signlit'), depth=.06); box(18.6, .12, 1.75, (0, -1.68, 4.72), plastic('#7a2f4e', .35, 'signboard', .3), r=.02)"
ONCSUBS = [('tower(-13, 6.5, 6, 15, 9, round_=1, seed=2)', 'tower(-23, 23, 6, 14, 3, round_=0, seed=4); [hedge(-21+i*10.6, -12.2+i*10.6, 6.9, 7.7, .8, 40+i) for i in range(0)]'), ("stone('#d9cdb8', '#bba98b', 'travertine'", "stone('#d8ada0', '#b98a7c', 'rosestone'"), ("box(.07, .62, fh-.42, (x, y0+.42, z), al, r=.01)", "box(.26, .52, fh-.42, (x, y0+.40, z), stone('#b8624a', '#9a4a36', 'terracotta', .7, .6, .0006), r=.02)"), ("x += r.choice([.5, .5, 1.0, 1.5])", "x += r.choice([.55, .55, .55, .55, 1.65])"), ('extrude(rrect(20, 8.4, 2.6, 16), .5,', 'extrude(rrect(20, 8.4, 4.19, 28), .5,'), ('extrude(rrect(19.4, 7.8, 2.4, 16)', 'extrude(rrect(19.4, 7.8, 3.89, 28)'), ('    [jet((x, -11.2, -.1)) for x in (-5, -2.5, 0, 2.5, 5)]', '    bloomgarden()'), ('water(16, 9.2, (0, -11.2, -.1), wave=.003, scale=2.6); ', '')]
def onco():   # ONCQIS: a lower, warmer building than the superspeciality tower, rose stone, a healing garden in place of the pool
    src = inspect.getsource(tower)
    for a, b in (("tower(8.5, 22, 8, 10, 6, round_=1, seed=5); tower(-26, -15.5, 8, 10, 5, round_=1, seed=8); pad()", "0"), ("import heli; ", ""), ("    for a, b in subs: assert", "    subs[0] = (subs[0][0], ONCSIGN); subs += ONCSUBS\n    s_c.bloomgarden = bloomgarden\n    for a, b in subs: assert"), ("def tower():", "def onco_():")):
        assert a in src, a[:60]; src = src.replace(a, b, 1)
    exec(src, globals()); onco_()
def bloomgarden():   # beds of flowers with a stone path between them
    r = random.Random(5); box(15.9, 9.3, .1, (0, -11.2, -.24), earth('#5b4530', '#3d2d1f', 'bed'), r=0); box(2.2, 9.6, .14, (0, -11.2, -.2), tiles('#cfc7b8', (.6, .6), '#a49b8a', 'gpath', .55, .2, 'XY', .5, .002), r=.01); L = leafmat('#3e6122', '#7f9f3a', 'bedleaf')
    for s in (-1, 1): points(f'bedl{s}', [(s*r.uniform(1.35, 7.7), r.uniform(-15.6, -6.8), -.12) for _ in range(1500)], twig('bedtw', 12, .34, (.10, .035), L, 6), (.7, 1.25), .5, 11+s)
    P = [petal_(c, n) for c, n in (('#e88aa6', 'pt0'), ('#f3c3d0', 'pt1'), ('#f6efe4', 'pt2'), ('#e9c25a', 'pt3'))]
    for i in range(4): points(f'fl{i}', [(s*r.uniform(1.4, 7.6), r.uniform(-15.5, -6.9), r.uniform(.12, .34)) for s in (-1, 1) for _ in range(170)], P[i], (.7, 1.3), .7, 30+i)
def petal_(c, n):   # one small flower
    def fn(): m = mat(n, col=c, rough=.6, Subsurface_Weight=.2); a_ = [2*pi*i/5 for i in range(5)]; mesh('pet', [q for a in a_ for q in ((0, 0, 0), (.045*cos(a-.6), .045*sin(a-.6), .012), (.07*cos(a), .07*sin(a), .02), (.045*cos(a+.6), .045*sin(a+.6), .012))], [(i*4, i*4+1, i*4+2, i*4+3) for i in range(5)], m)
    return asset('fl_'+n, fn)
SC['onco'] = (onco, *SC['tower'][1:])

# ---------- the garden one can walk about in: a wall and a closed gate at the road, the town behind them, and the hospital's own banners
def gardenedge():
    pl = plastic('#d9cba6', .7, 'edgewall'); cp = stone('#c4b79c', '#93866c', 'coping', .75); ir = plastic('#1f3a33', .4, 'edgeiron', .4)
    with since() as g:
        Y = -32.0
        for s in (-1, 1):
            box(24.4, .26, 1.7, (s*17.7, Y, 0), pl, r=.01); box(24.6, .40, .12, (s*17.7, Y, 1.7), cp, r=.02); box(.26, 30, 1.7, (s*30, -17, 0), pl, r=.01); box(.40, 30.2, .12, (s*30, -17, 1.7), cp, r=.02)
            for x in (5.35, 2.35): box(.62, .62, 2.5, (s*x, Y, 0), pl, r=.015); box(.80, .80, .14, (s*x, Y, 2.5), cp, r=.02); lathe([(0, 0), (.17, .03), (.24, .2), (.17, .37), (0, .42)], (s*x, Y, 2.64), cp)
            [box(.035, .035, 1.9, (s*(2.75+i*.145), Y, .1), ir, r=0) for i in range(16)]; [box(2.4, .05, .05, (s*3.85, Y, z), ir, r=0) for z in (.16, 1.0, 1.9)]   # railing
            [box(.035, .035, 2.05-.35*abs(i/14-0)**1.5, (s*(.05+i*.142), Y, .08), ir, r=0) for i in range(14)]; [box(1.98, .05, .06, (s*1.02, Y, z), ir, r=0) for z in (.16, 1.05, 1.62)]   # the closed gate
        rd = mat('road9', lambda n, b: n.set(b, 'Base Color', n.mix(n.noise(3, 6, .7, n.pos()), '#4a4a48', '#5d5b57')), rough=.9); box(260, 7.5, .05, (0, -37.6, -.06), rd, r=0); box(260, 1.6, .14, (0, -42.6, -.05), tiles('#b9a888', (.6, .6), '#75674f', 'paving3', .8, .42, 'XY', .5, .006), r=0)
        lm = leafmat('#35521b', '#74903a', 'clgleaf'); l2 = leafmat('#2f4a1e', '#5f7d33', 'clgleaf2'); T1 = tree('rain', 'Oak Large', 21, 12, lm, (.12, .045), 16, .62, 'oak', 4); T2 = tree('ashy', 'Ash Large', 9, 13, l2, (.10, .034), 18, .6, 'oak', 4); had = set(k.COL.objects)
        for i, (x, y, sc) in enumerate(((-34, -48, 1.0), (-21, -46, .85), (-9.5, -47, .95), (5, -46.5, .8), (17, -48, 1.0), (30, -46, .9), (44, -49, 1.1), (-48, -50, 1.1), (-2, -62, 1.2), (24, -64, 1.3), (-26, -66, 1.3), (62, -52, 1.2), (-64, -54, 1.2), (38, -20, 1.0), (-39, -16, 1.0))): put(T1 if i % 2 else T2, (x, y, 0), i*1.3, sc)
        w = bpy.data.materials['blocks']; r = random.Random(5)
        for x, y, a, h in ((-52, -84, 22, 11), (-20, -92, 26, 15), (12, -88, 20, 12), (40, -96, 28, 17), (76, -90, 26, 13), (-90, -96, 30, 16), (-4, -130, 40, 24), (60, -140, 40, 28), (-60, -140, 44, 26)): box(a, 12, h, (x, y, 0), w, r=.02); box(a+.6, 12.6, .7, (x, y, h), w, r=.02); box(4, 4, 3, (x+a*.2, y, h+.7), w, r=.02)
        for o in set(k.COL.objects)-had: o['bg'] = 1   # the far town: one wide picture behind the gate, no shapes of its own
        for y, a_ in ((-55, .14), (-78, .26), (-115, .40)): haze(y, '#f3e4c4', a_, 40, 0, 900)
    box(8.4, .62, .857, (0, -2.10, 0), stone('#c4b79c', '#93866c', 'coping', .75), r=.01, name='topstep')   # the last step meets the landing
    st9 = metal('#8f979a', .35, 'bollard'); hedge = c2.hedge
    for s in (-1, 1):
        x0, x1 = sorted((s*5.7, s*11.2)); hedge(x0, x1, -7.62, -7.2, .5, 7+s)
        for i in range(6): cyl(.055, .92, (s*11.0, -6.7+i*1.22, 0), st9); ball(.07, (s*11.0, -6.7+i*1.22, .95), st9)
        [tube([(s*11.0, -6.7+(i+q/6)*1.22, .80-.16*sin(pi*q/6)) for q in range(7)], .011, st9, fine=0) for i in range(5)]
    bn = fabric('#0f5c52', 'banner', 300, .9)
    with since() as g3:
        for s in (-1, 1):
            for y in (-9.3, -19.3): tube([(s*3.0, y, 2.98), (s*3.62, y, 2.98)], .012, ir, fine=0); grid(.50, .92, 8, 14, lambda u, v: Vector((u*.96+s*3.33, y+.012*sin((v+.5)*5+s)*(.5-v), 2.50+v*.92)), bn); mark(.36, (s*3.33, y-.022, 2.56), (pi/2, 0, 0), True, .002)
    for o in g.objs+g3.objs: o.visible_shadow = False
    for o in g.objs: o.visible_diffuse = o.visible_glossy = o.visible_volume_scatter = False
_gg = gh_gold
def gh_gold(): _gg(); gardenedge()
SC['gh-gold'] = (gh_gold, *SC['gh-gold'][1:])
# ---------- rooms one can walk about in: the wall behind the guided camera, with its door (seen by the eye only, so the light of the room stays exactly as it was)
RDX, RDY = 1.7, -4.0
def backwall(W=2.5, H=3.2, wall=None, kind='gov'):
    from mathutils import Vector as V_
    if wall is None:
        for o in bpy.data.objects:
            if o.type == 'MESH' and o.data.materials and len(o.data.vertices) == 8:
                c = [o.matrix_world@V_(b) for b in o.bound_box]; lo = [min(p[i] for p in c) for i in range(3)]; hi = [max(p[i] for p in c) for i in range(3)]
                if abs(lo[0]-W) < .02 and hi[0]-lo[0] < .16 and hi[1]-lo[1] > 5: wall = o.data.materials[0]; H = hi[2]
    print('BACKWALL', wall and wall.name, round(H, 2)); y = RDY-.05; x0, x1 = RDX-WD, RDX+WD
    with since() as g:
        box(x0+W+.1, .1, H, ((x0-W-.1)/2, y, 0), wall, r=0); x1 < W and box(W+.1-x1, .1, H, ((W+.1+x1)/2, y, 0), wall, r=0); box(2*WD, .1, H-WH_, (RDX, y, WH_), wall, r=0)
        fr = enamel('#e9e6dc'); [box(.07, .15, WH_+.07, (RDX+q*(WD+.035), y, 0), fr, r=.006) for q in (-1, 1)]; box(2*WD+.14, .15, .07, (RDX, y, WH_), fr, r=.006)
        lf = plastic('#5f8f88', .33, 'leaf_', .3); lf.name = 'doorpanel'; stl = metal('#c9cdcf', .28, 'wingsteel'); gl_ = plastic('#16201f', .06, 'vis', .9)
        for q in (-1, 1): xc = RDX+q*WD/2; box(WD-.006, .045, WH_-.012, (xc, y+.0, .006), lf, r=.002); box(WD-.04, .004, .26, (xc, y+.0245, .03), stl, r=0); box(.22, .004, .62, (xc, y+.0245, 1.42), stl, r=0); box(.17, .004, .57, (xc, y+.0265, 1.445), gl_, r=0); box(.09, .004, .30, (RDX+q*.10, y+.0245, .98), stl, r=0)
        box(.95, .02, .20, (RDX-.12, RDY+.012, WH_+.16), plastic('#1d6b45', .35, 'exitg', .3), r=.006); text('WAY OUT', .11, (RDX-.12, RDY+.024, WH_+.225), plastic('#fbfaf4', .5, 'signw'), rot=(pi/2, 0, pi), depth=.002)
        box(1.5, .035, 1.0, (-.9, RDY+.02, 1.15), wood('#8a5a34', '#5c391f', '#ad7a4c', 'pinframe', 1), r=.006); box(1.42, .012, .92, (-.9, RDY+.036, 1.19), fabric('#b08a5a', 'cork', 260, .9), r=0)
        for i, (px, pz, w_, h_, c_, r_) in enumerate(((-1.32, 1.62, .27, .37, '#f4f1e6', .03), (-.98, 1.70, .22, .30, '#dcebf0', -.04), (-.60, 1.60, .30, .40, '#f7ecd0', .02), (-1.30, 1.30, .22, .15, '#e5efdf', -.03), (-.94, 1.32, .20, .22, '#f6e2dc', .05), (-.52, 1.28, .20, .14, '#f4f1e6', -.02))): quad(w_, h_, (px, RDY+.045, pz), paint(c_, .8, f'note{i}'), (pi/2, r_, pi)); [box(w_*(.72 if j % 3 else .5), .001, .008, (px, RDY+.0465, pz+h_*.28-j*.032), paint('#6d7472', .8, 'ink'), r=0) for j in range(max(2, int(h_/.05)))]
    with since() as g2: smdplate(.42, (.42, RDY+.004, 1.72), (pi/2, 0, pi), .02)
    g.objs += g2.objs
    for o in g.objs: o.visible_diffuse = o.visible_glossy = o.visible_shadow = o.visible_transmission = o.visible_volume_scatter = False
    return g.objs
def roamkeys(nm):
    f = f'/home/user/roam/{nm}.json'; return {a: (tuple(p), tuple(t)) for a, (p, t) in json.load(open(f)).items()} if os.path.exists(f) else {'x0': ((0, 1.2, 1.62), (1.2, -4, 1.3))}
def roamroom(nm): 
    fn = SC[nm][0]
    def f(): fn(); backwall()
    return f
WALKED = ('med', 'paed')
for nm_ in WALKED: SC[nm_] = (roamroom(nm_), *SC[nm_][1:])

SC['paedt'] = SC['paed']
