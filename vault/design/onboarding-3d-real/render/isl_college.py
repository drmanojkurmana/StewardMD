# The medical college as a round island: the old layout (brick college across the back, white dome, path, hedges, palms, trees), real building parts from s_c.py. Metres; the page scales it by 1/S.
import sys; sys.path.insert(0, '/home/user/r')
from s_c import *; import k, tex, s_c
S = 5.0; R0 = 3*S; PZ = .5
YW, YM, YB = 3.9, 2.7, 8.0      # front of the wings, front of the middle block, back wall
XM, XW = 3.55, 11.35            # where the wings start and end
# ---- lighter versions of the small parts, so the island stays small: chamfers instead of round edges, fewer sides on thin things
_box, _lathe, _tube = k.box, k.lathe, k.tube
def lbox(*a, **q): q['seg'] = 1; return _box(*a, **q)
def llathe(pts, loc=(0, 0, 0), m=None, seg=72, **q): r = max(p[0] for p in pts); return _lathe(pts, loc, m, min(seg, 6 if r < .06 else 14 if r < .2 else 26 if r < .7 else 40 if r < 1.4 else 80), **q)
def ltube(P, r=.01, m=None, closed=False, fine=8, seg=12, **q): return _tube(P, r, m, closed, fine, min(seg, 4 if r < .03 else 6), **q)
def lwindow(w, h):
    def fn():
        f = plastic('#efe4cd', .5, 'cframe'); m = plastic('#35584a', .42, 'collegedoor', .25); quad(w, h, (0, .03, h/2), plastic('#2c3336', .06, 'winglass', .9)); [box(.07, .10, h+.08, (s*(w/2+.03), 0, -.04), f, r=0) for s in (-1, 1)]; [box(w+.26, .14, .08, (0, -.01, z), f, r=0) for z in (-.08, h)]; box(.05, .04, h, (0, 0, 0), f, r=0); [box(w, .04, .04, (0, 0, h*q/3), f, r=0) for q in (1, 2)]
        for s in (-1, 1): c = s*(w*.75+.08); box(w/2-.02, .03, h, (c, -.02, 0), m, r=0); [box(w/2-.12, .02, h*.036, (c, -.045, h*(.06+q*.075)), m, r=0, rot=(.5, 0, 0)) for q in range(12)]
    return asset(f'lwin{w:.2f}{h:.2f}', fn)
def ldoor(w, h, open_=False):
    def fn():
        m = plastic('#35584a', .42, 'collegedoor', .25); f = plastic('#efe4cd', .5, 'cframe'); H = h*.80; [box(.10, .13, h+.05, (s*(w/2+.05), 0, 0), f, r=0) for s in (-1, 1)]; box(w+.36, .17, .11, (0, 0, h+.02), f, r=0); box(w, .11, .07, (0, 0, H-.03), f, r=0); quad(w, h-H, (0, .03, (h+H)/2), plastic('#2c3336', .06, 'winglass', .9)); [box(.03, .03, h-H, (x*w, 0, H), f, r=0) for x in (-.25, 0, .25)]
        if open_: quad(w, H, (0, .06, H/2), glow_pic('/home/user/r/pic_hall.png', .8))
        for s in (-1, 1):
            with since() as g: box(w/2-.01, .05, H-.03, (-s*w/4, 0, 0), m, r=0); [box(w/2-.14, .03, H*.36, (-s*w/4, -.025, z*H), m, r=.012) for z in (.08, .54)]; ball(.035, (-s*(w/2-.07), -.05, H*.46), brass(), seg=8)
            group(g.objs, (s*w/2, 0, 0), (0, 0, s*1.25 if open_ else 0))
    return asset(f'ldoor{w:.2f}{h:.2f}{open_}', fn)
_cyl, _ext = k.cyl, k.extrude
def lcyl(r, h, loc=(0, 0, 0), m=None, r2=None, seg=48, bev=0, **q): return _cyl(r, h, loc, m, r2, min(seg, 9 if r < .12 else 32), 0, **q)
def lext(*a, **q): q['seg'] = 1; return _ext(*a, **q)
s_c.cyl, s_c.extrude = lcyl, lext; s_c.box, s_c.lathe, s_c.tube, s_c.cwindow, s_c.cdoor = lbox, llathe, ltube, lwindow, ldoor; box, lathe, tube = lbox, llathe, ltube
def ldome(loc, r, m, trim, h=1.15, ribs=16):   # one skin with the ribs raised out of it: no thin tubes, so no dark seams after baking
    big = r > 1; ribs = ribs if big else 8; q = 6 if big else 4; n = ribs*q; J = 24 if big else 9; P = [(r*1.02*cos(a)**.82*(1+.05*sin(2*a)), .1*r+r*h*sin(a)) for a in [i*pi/2/J for i in range(J)]]; V, F = [], []
    for x, z in P:
        for i in range(n): e = (r*.034 if big else r*.04)*(1 if i % q == 0 else 0)*min(1, x/r*2); a = 2*pi*i/n; V.append((loc[0]+cos(a)*(x+e), loc[1]+sin(a)*(x+e), loc[2]+z))
    V.append((loc[0], loc[1], loc[2]+.1*r+r*h))
    for j in range(J-1):
        for i in range(n): F.append((j*n+i, j*n+(i+1) % n, j*n+n+(i+1) % n, j*n+n+i))
    F += [((J-1)*n+i, (J-1)*n+(i+1) % n, J*n) for i in range(n)]; mesh('dome', V, F, m, None, True); t = loc[2]+.1*r+r*h
    llathe([(r*1.0, 0), (r*1.12, .02*r), (r*1.12, .09*r), (r*1.0, .12*r)], loc, trim, 72); _lathe([(0, 0), (.16*r, 0), (.2*r, .03*r), (.1*r, .08*r), (.07*r, .16*r), (.12*r, .22*r), (.05*r, .3*r), (.03*r, .4*r), (.055*r, .46*r), (.012*r, .55*r), (0, .72*r)], (loc[0], loc[1], t-.02*r), brass(), 24 if big else 8)
s_c.dome = dome = ldome
def lclock(loc, r):
    with since() as g:
        lathe([(0, 0), (r, 0), (r*1.16, .03), (r*1.14, .12), (r*1.0, .12), (r*.98, .06), (0, .06)], m=plastic('#f4eee2', .6, 'dialw')); ik = plastic('#1d1a18', .6, 'clockink'); [box(r*.09, r*.20, .03, (r*.80*sin(a), r*.80*cos(a), .055), ik, r=0, rot=(0, 0, -a)) for a in [i*pi/6 for i in range(12)]]; [group([box(r*.10, L, .02, (0, L*.42, 0), ik, r=0)], (0, 0, z), (0, 0, -a)) for a, L, z in ((-pi/2, r*.52, .07), (.0, r*.74, .092))]
    return group(g.objs, loc, (pi/2, 0, 0))
def lbrick(name, axis):   # brick that survives a small texture: tone changes from brick to brick, joints wide and quiet
    def f(n, b):
        p = n.pos(); s = n('ShaderNodeSeparateXYZ', {0: p}); q = n('ShaderNodeCombineXYZ', {0: s.outputs['XYZ'.index(axis)], 1: s.outputs[2]}); t = n('ShaderNodeTexBrick', {'Vector': q, 'Scale': 1, 'Mortar Size': .012, 'Mortar Smooth': .6, 'Brick Width': .46, 'Row Height': .155, 'Color1': (0, 0, 0, 1), 'Color2': (1, 1, 1, 1)}); v = n('ShaderNodeSeparateColor', {0: t.outputs['Color']}).outputs[0]
        c = n.mix(v, '#b85a3b', '#8f4028'); c = n.mix(t.outputs['Fac'], c, '#b98a72'); c = n.mix(n.math('MULTIPLY', n.ramp(n.noise(.5, 5, .6, p), (.40, 0), (.75, 1)), .28), c, '#5a4232', 'MULTIPLY'); n.set(b, 'Base Color', c)
    return mat(name, f, rough=.85)
# ---- greenery: every leaf is one folded, pointed blade
def leafm(name, c1, c2, c3): return mat(name, lambda n, b: (n.set(b, 'Base Color', n.mix(n.ramp(n.noise(5, 3, .8, n.pos()), (.36, 0), (.64, 1)), n.mix(n.ramp(n.noise(.8, 2, .5, n.pos()), (.35, 0), (.65, 1)), c1, c2), c3)), n.set(b, 'Specular IOR Level', .3)), rough=.55)
def blades(name, L, m):   # L: (base point, direction, facing, length, width)
    V, F = [], []
    for p, d, nr, l, w in L:
        d = d.normalized(); s = d.cross(nr); s = s.normalized() if s.length > 1e-4 else Vector((1, 0, 0)); u = s.cross(d); u = u if u.dot(nr) > 0 else -u; b = len(V); V += [p, p+d*l*.45+s*w/2+u*w*.18, p+d*l-u*l*.12, p+d*l*.45-s*w/2+u*w*.18]
        F += [(b, b+1, b+2), (b, b+2, b+3)] if (V[b+1]-p).cross(V[b+2]-p).dot(nr) > 0 else [(b, b+2, b+1), (b, b+3, b+2)]
    return mesh(name, V, F, m, None, False)
def barkm(): return mat('barky', lambda n, b: (n.set(b, 'Base Color', n.mix(n.noise(3, 6, .75, n.map(n.pos(), (6, 6, 1))), '#4a3a2c', '#8d7a63')), n.set(b, 'Normal', n.bump(n.noise(3, 6, .75, n.map(n.pos(), (6, 6, 1))), .02, .8))), rough=.95)
def rv(r): 
    while 1:
        v = Vector((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(-1, 1)))
        if .05 < v.length < 1: return v.normalized()
def ltree(x, y, h, cr, n, seed, m, leaf=(.31, .15)):   # trunk, limbs that end inside clumps of leaves, an uneven crown with gaps
    r = random.Random(seed); f = h*r.uniform(.30, .36); top = Vector((x+r.uniform(-.2, .2), y+r.uniform(-.2, .2), f)); bk = barkm(); w = .042*h; _tube([(x, y, -.05), (x+.03, y, f*.4), tuple(top)], w, bk, fine=3, seg=9, radii=lambda t: 1.0-.3*t+.55*math.exp(-t*9)); cz = f+(h-f)*.54; hz = (h-f)*.5; B = [(Vector((x, y, cz+hz*.42)), cr*.62)]
    for i in range(9): a = i*2.4+r.uniform(-.3, .3); e = r.uniform(-.62, .45); q = cr*.60*cos(e)*r.uniform(.85, 1.1); B.append((Vector((x+cos(a)*q, y+sin(a)*q, cz+hz*.62*sin(e)/.6)), cr*r.uniform(.38, .52)))
    tot = sum(b[1]**2 for b in B)
    for i, (c, q) in enumerate(B):
        mid = top.lerp(c, .5)+Vector((0, 0, -.12*(c-top).length*(.4 if i else 0))); _tube([tuple(top-Vector((0, 0, .12))), tuple(mid), tuple(c)], w*.5, bk, fine=2, seg=5, radii=lambda t: 1-.75*t); L = []
        for j in range(int(1.25*n*q*q/tot)):
            v = rv(r); 
            if v.z < -.35 and r.random() < .6: v.z = -v.z
            v = v.normalized(); rad = q*r.uniform(.62, 1.06)*(1+.16*sin(v.x*7+i)*sin(v.y*6+seed)); p = c+Vector((v.x, v.y, v.z*.82))*rad; nr = (v+rv(r)*.75+Vector((0, 0, .35))).normalized(); d = rv(r); d = d-nr*d.dot(nr)+Vector((0, 0, -.25)); s = r.uniform(.7, 1.25); L.append((p, d, nr, leaf[0]*s, leaf[1]*s))
        blades('leaves', L, m)
def lpalm(x, y, h, seed, m):
    r = random.Random(seed); a0 = r.uniform(0, 6.28); ln = .55; P = [(x+cos(a0)*ln*t**1.8, y+sin(a0)*ln*t**1.8, h*t-.05) for t in (0, .25, .5, .75, 1)]; pb = mat('palmbark2', lambda n, b: n.set(b, 'Base Color', n.mix(n('ShaderNodeTexWave', {'Vector': n.pos(), 'Scale': 1.5, 'Distortion': 1.5, 'Detail': 2}, bands_direction='Z').outputs[0], '#6b5c4b', '#a8977f')), rough=.95); _tube(P, .15, pb, fine=4, seg=10, radii=lambda t: 1.1-.4*t+.6*math.exp(-t*12)); top = Vector(P[-1]); st = plastic('#8a8a3e', .5, 'palmstem')
    for i in range(20):
        a = i*2.399+r.uniform(-.2, .2); up = 1.2-1.75*(i/20)+r.uniform(-.1, .1); ll = r.uniform(2.1, 2.6); Q = []; p = top.copy(); d = Vector((cos(a)*cos(up), sin(a)*cos(up), sin(up)))
        for j in range(13): Q.append(p.copy()); p = p+d*(ll/12); d = (d+Vector((0, 0, -.10-.06*(j/12)))).normalized()
        _tube([tuple(q) for q in Q], .025, st, fine=0, seg=3, radii=lambda t: 1-.8*t); side = Vector((-sin(a), cos(a), 0)); L = []
        for j in range(2, 25):
            t = j/24; f_ = t*12; b = min(11, int(f_)); c = Q[b].lerp(Q[b+1], f_-b); ax = (Q[b+1]-Q[b]).normalized(); l = .72*sin(pi*min(1, t*.84+.14))**.6*r.uniform(.85, 1.1); [L.append((c, side*s*.86+ax*.6+Vector((0, 0, -.25-.35*r.random())), side.cross(ax)*(1 if side.cross(ax).z > 0 else -1)+side*s*.3, l, .095)) for s in (1, -1)]
        blades('frond', L, m)
    [ball(.12, top+Vector((.22*cos(i*1.05), .22*sin(i*1.05), -.2-.08*(i % 3))), plastic('#7d8a35', .4, 'coconut'), (1, 1, 1.2), 10) for i in range(6)]
def lhedge(x0, x1, y0, y1, h, m, seed):   # clipped hedge: a dark core, leaves over it
    r = random.Random(seed); w, d = x1-x0, y1-y0; box(w-.14, d-.14, h-.07, ((x0+x1)/2, (y0+y1)/2, 0), mat('hedgein', col='#25380f', rough=1), r=.05); A_ = [w*d*1.3, w*h, w*h, d*h, d*h]; L = []
    for i in range(int((w*d+2*h*(w+d))*62)):
        q = r.choices(range(5), A_)[0]; X, Y, Z = r.uniform(x0, x1), r.uniform(y0, y1), r.uniform(.02, h); nr = [Vector((0, 0, 1)), Vector((0, -1, .25)), Vector((0, 1, .25)), Vector((-1, 0, .25)), Vector((1, 0, .25))][q]; p = Vector([(X, Y, h), (X, y0, Z), (X, y1, Z), (x0, Y, Z), (x1, Y, Z)][q])-nr*r.uniform(0, .07); nr = nr+rv(r)*.6; dr = rv(r); dr = dr-nr*dr.dot(nr); s = r.uniform(.75, 1.2); L.append((p-dr.normalized()*.08, dr, nr, .19*s, .11*s))
    blades('hedge', L, m)
lwall_ = lambda c: mat('reddado', col=c, rough=.8)
def isl():
    k.reset(); br = lbrick('ibrick', 'X'); br2 = lbrick('ibrick2', 'Y'); tr = weather('#f2e8d4', 'cream'); dm = weather('#f4eee2', 'domew'); st = stone('#cbbda4', '#a8987c', 'step', .75)
    lawn = mat('islawn', lambda n, b: n.set(b, 'Base Color', n.mix(n.ramp(n.noise(22, 5, .8, n.pos()), (.35, 0), (.65, .7)), n.mix(n.ramp(n.noise(.35, 4, .6, n.pos()), (.35, 0), (.65, 1)), '#56702f', '#7f8f48'), '#43592a')), rough=1); earthy = stone('#8f7a5e', '#6d5a43', 'soilrim', .9)
    _lathe([(0, 0), (R0-.10, 0), (R0-.02, -.06)], m=lawn, seg=128); _lathe([(R0-.02, -.06), (R0, -.12), (R0, -.42), (R0-.06, -.46), (0, -.46)], m=earthy, seg=128)
    pv = tiles('#d6c6a8', (.9, .9), '#9c8b6e', 'paving', .8, .30, 'XY', .5, .003)   # path to the front edge, a cross walk before the building
    X = 2.2; a0 = math.asin(X/(R0-.16)); arcp = [((R0-.16)*sin(a), -(R0-.16)*cos(a)) for a in [-a0+2*a0*i/10 for i in range(11)]]; extrude(arcp+[(X, -.9), (12.0, -.9), (12.0, 1.0), (4.6, 1.0), (4.6, 2.6), (-4.6, 2.6), (-4.6, 1.0), (-12.0, 1.0), (-12.0, -.9), (-X, -.9)], .07, (0, 0, -.03), pv, r=.01, seg=1); cb = stone('#e2d8c2', '#c4b799', 'kerb', .7); [box(.16, 13.75, .10, (s*(X+.08), -7.78, -.02), cb, r=.02) for s in (-1, 1)]
    # building
    [box(XW-XM+1.0, YB-YW+.55, PZ, (s*(XM+XW+.8)/2, (YB+YW)/2-.12, 0), st, r=.03) for s in (-1, 1)]; box(8.2, YB-YM+.6, PZ+.003, (0, (YB+YM)/2-.15, 0), st, r=.03)
    F1, F2, G1, G2 = 3.2, 2.75, 3.5, 2.95; HW = PZ+F1+F2; HM = PZ+G1+G2
    for s in (-1, 1):
        a, b = (XM, XW) if s > 0 else (-XW, -XM); c = (a+b)/2; arcade(a, b, 4, PZ, F1, YW, br, tr, t=.35, ah=.69, inner=1.7); arcade(a, b, 4, PZ+F1, F2, YW, br, tr, t=.35, ah=.66, inner=1.7)
        y0 = YW+1.8; box(b-a, YB-y0, HW-PZ, (c, (YB+y0)/2, PZ), br, r=0); box(b-a, YB-YW-.1, .10, (c, (YB+YW)/2+.05, HW), st, r=0)   # rooms behind, flat roof
        box(.80, YB-YW+.30, HW-PZ+.02, (s*(XW+.38), (YB+YW)/2-.12, PZ), br2, r=0); box(.80, .03, HW-PZ+.02, (s*(XW+.38), YW-.285, PZ), br, r=0); [box(.92, YB-YW+.42, .18, (s*(XW+.38), (YB+YW)/2-.12, z), tr, r=.03) for z in (PZ+.01, PZ+F1-.12)]
        box(b-a+.95, .26, .50, (c+s*.42, YW+.02, HW), tr, r=.03); box(b-a+1.05, .36, .10, (c+s*.42, YW+.02, HW+.50), tr, r=.02); box(.26, YB-YW, .5, (s*(XW+.62), (YB+YW)/2, HW), tr, r=.02); box(b-a+.95, .26, .5, (c+s*.42, YB-.1, HW), tr, r=.02)
        box(1.5, 1.5, .62, (s*(XW-.02), YW+.62, HW), tr, r=.02); chhatri((s*(XW-.02), YW+.62, HW+.62), .60, dm, tr); chhatri((s*(XM+XW)/2, YW+.45, HW+.58), .44, dm, tr); box(1.05, .9, .58, (s*(XM+XW)/2, YW+.42, HW), tr, r=.02)
        for i in range(4):
            for z, hh in ((PZ+.8, 1.5), (PZ+F1+.6, 1.35)): put(lwindow(.75, hh), (a+(b-a)*(i+.5)/4, YB+.08, z), pi)
        [put(lwindow(.7, hh), (s*(XW+.86), y, z), s*pi/2) for y in (5.0, 6.7) for z, hh in ((PZ+.8, 1.5), (PZ+F1+.6, 1.35))]
    arcade(-3.1, 3.1, 3, PZ, G1, YM, br, tr, t=.4, aw=.66, ah=.80, rail=False, inner=2.0); arcade(-3.1, 3.1, 5, PZ+G1, G2, YM, br, tr, t=.4, aw=.60, ah=.70, inner=2.0); box(6.1, .03, .72, (0, YM+2.07, PZ), lwall_('#9c4a30'), r=0); box(6.2, YB+.1-YM-2.1, HM-PZ, (0, (YB+.1+YM+2.1)/2, PZ), br, r=0)
    [put(lwindow(.8, hh), (x, YB+.18, z), pi) for x in (-2, 0, 2) for z, hh in ((PZ+.9, 1.6), (PZ+G1+.6, 1.45))]
    for s in (-1, 1): x = s*3.42; box(.70, YB-YM+.42, HM-PZ, (x, (YB+YM)/2-.07, PZ), br2, r=0); box(.70, .03, HM-PZ, (x, YM-.29, PZ), br, r=0); [box(.86, YB-YM+.60, .20, (x, (YB+YM)/2-.07, z), tr, r=.03) for z in (PZ+.01, PZ+G1-.1, HM-.16)]
    box(7.7, YB-YM+.4, .12, (0, (YB+YM)/2, HM), st, r=0); box(7.75, .42, .78, (0, YM-.16, HM), tr, r=.03); box(7.95, .56, .10, (0, YM-.16, HM+.78), tr, r=.02); [box(.3, YB-YM, .78, (s*3.72, (YB+YM)/2, HM), tr, r=.02) for s in (-1, 1)]; box(7.7, .3, .78, (0, YB+.02, HM), tr, r=.02)
    text('MEDICAL COLLEGE', .34, (0, YM-.40, HM+.27), metal('#7d5a2c', .38, 'letters'), depth=.03)
    ped = [(-1.7, 0), (1.7, 0), (1.35, .62), (.72, 1.0), (0, 1.14), (-.72, 1.0), (-1.35, .62)]; extrude(ped, .3, (0, YM+.05, HM+.88), br, r=.01, rot=(pi/2, 0, 0), seg=1); _tube([(x*1.02, YM-.24, HM+.88+z*1.02) for x, z in (ped[2:]+ped[:1])[::-1]+[]], .06, tr, fine=0, seg=6) if 0 else _tube([(x*1.02, YM-.24, HM+.88+z*1.03) for x, z in ((1.7, 0), (1.35, .62), (.72, 1.0), (0, 1.14), (-.72, 1.0), (-1.35, .62), (-1.7, 0))], .06, tr, fine=4, seg=6); lclock((0, YM-.25, HM+1.38), .42)
    [chhatri((s*3.45, YM+.05, HM+.86), .40, dm, tr) for s in (-1, 1)]
    cy = 5.33; dz = HM+.10; _lathe([(2.62, 0), (2.62, .30), (2.45, .38), (2.45, 2.0), (2.68, 2.08), (2.68, 2.28), (0, 2.28)], (0, cy, dz), br, 72); [box(.20, .18, 1.62, (2.47*cos(a), cy+2.47*sin(a), dz+.38), tr, r=.02, rot=(0, 0, a)) for a in [i*pi/8 for i in range(16)]]; [box(.44, .05, 1.0, (2.455*cos(a), cy+2.455*sin(a), dz+.72), plastic('#2c3336', .06, 'winglass', .9), r=.01, rot=(0, 0, a+pi/2)) for a in [i*pi/8+pi/16 for i in range(16)]]; _lathe([(2.70, 2.06), (2.76, 2.12), (2.76, 2.28), (2.6, 2.34)], (0, cy, dz), tr, 72); dome((0, cy, dz+2.24), 2.45, dm, tr, 1.10, 16)
    isl.top = dz+2.24+2.45*(.1+1.10+.70)
    for i in range(4): box(5.4+.5*i, .36, PZ*(4-i)/5, (0, YM-.40-i*.34, .0), st, r=.02)
    # garden
    hm = leafm('hedge_leaf', '#3b5f1f', '#547a2b', '#6d9138'); T = [leafm('leaf_a', '#3f6a22', '#5b8a2e', '#86a945'), leafm('leaf_b', '#4a7328', '#6d9436', '#9ab84e'), leafm('leaf_c', '#355f24', '#4c7a2e', '#73993f')]; pm = leafm('leaf_palm', '#4a7324', '#688d30', '#92a842')
    for s in (-1, 1): lhedge(*sorted((s*2.62, s*3.12)), -12.6, -1.25, .55, hm, 5+s); lhedge(*sorted((s*4.75, s*11.3)), 1.35, 1.85, .50, hm, 9+s)
    for i, (x, y, h, cr, n) in enumerate(((-11.4, -4.6, 6.2, 2.05, 2500), (11.8, -3.9, 5.6, 1.95, 2300), (-13.0, 1.5, 4.9, 1.40, 1500), (13.05, 1.7, 5.4, 1.40, 1500), (-7.0, 10.7, 8.8, 2.2, 2200), (7.3, 10.6, 9.2, 2.2, 2200), (0, 12.3, 6.2, 1.9, 1200))): ltree(x, y, h, cr, n, 11+i, T[i % 3])
    lpalm(-7.4, -9.4, 5.7, 3, pm); lpalm(7.9, -9.0, 5.1, 4, pm)
    [put(lampost((0, 0, 0)).instance_collection, (s*3.75, y, 0)) for s in (-1, 1) for y in (-10.6, -4.6)]; [bpy.data.objects.remove(o) for o in list(k.COL.objects) if o.instance_type == 'COLLECTION' and o.name.startswith('lampost') and o.location.length < .01]
    wd = wood('#8a5a34', '#5c391f', '#ad7a4c', 'bench', 0, .5); ir = plastic('#26302f', .5, 'benchiron')
    for x, y, a in ((6.5, -4.8, -.35), (-6.7, -4.4, .35)):
        with since() as g: [box(1.8, .12, .05, (0, j*.15-.15, .42), wd, r=.01) for j in range(3)]; [box(1.8, .04, .12, (0, .24+j*.02, .58+j*.16), wd, r=.01) for j in range(2)]; [(box(.06, .5, .06, (q, .02, .36), ir, r=0), box(.06, .06, .38, (q, -.18, 0), ir, r=0), box(.06, .06, .86, (q, .28, 0), ir, r=0)) for q in (-.7, .7)]
        group(g.objs, (x, y, 0), (0, 0, a))
    rr = random.Random(4); tc = plastic('#b5623c', .8, 'terracotta'); fc = [mat('petal%d' % i, col=c, rough=.7) for i, c in enumerate(('#e8a11c', '#e2611f', '#c92f3a'))]
    for i, (x, y) in enumerate(((-3.6, 1.9), (3.6, 1.9), (-3.75, .85), (3.75, .85))):   # marigolds in clay pots by the steps
        lathe([(0, 0), (.20, 0), (.29, .40), (.32, .40), (.32, .48), (.26, .48), (.24, .42), (0, .42)], (x, y, .04), tc); blades('potleaf', [((lambda v: (Vector((x, y, .62))+v*.24, v+rv(rr)*.5, v+Vector((0, 0, .4)), .2, .1))(rv(rr))) for q in range(110)], hm); [ball(.055, (x+cos(q*2.4)*.26*sqrt(q/14), y+sin(q*2.4)*.26*sqrt(q/14), .92-.22*q/14), fc[i % 2], (1, 1, .7), 6) for q in range(15)]
    for s in (-1, 1): [ball(.05, (s*rr.uniform(3.28, 3.6), -1.5-q*.24, rr.uniform(.12, .2)), fc[q % 3], (1, 1, .7), 6) for q in range(44)]; blades('bed', [(Vector((s*rr.uniform(3.2, 3.65), rr.uniform(-12.3, -1.3), .01)), Vector((rr.uniform(-1, 1), rr.uniform(-1, 1), 1.3)), Vector((s*.6, -.7, .5)), .18, .09) for q in range(420)], hm)
    gm = leafm('grass', '#546e2e', '#6f8541', '#879b4e'); L = []
    while len(L) < 2600:   # tufts near the front edge
        a = rr.uniform(-1.75, 1.75); q = R0-.2-abs(rr.gauss(0, 1.5)); x, y = sin(a)*q, -cos(a)*q
        if abs(x) < 3.9 or q < 5: continue
        for j in range(5): L.append((Vector((x+rr.gauss(0, .05), y+rr.gauss(0, .05), -.01)), Vector((rr.uniform(-.5, .5), rr.uniform(-.5, .5), 1)), Vector((rr.uniform(-.5, .5), -1, .6)), rr.uniform(.10, .20), .035))
    blades('tufts', L, gm)
    k.sky(34, 222, .13, 1.0, 1.0, 1); sun(36, 222, 5.0, '#ffe3bd', .7)
isl.top = 0
ENV = (0, -9.0, 2.2); KEEP = 1.0
class Hide:   # drops faces nobody can see (buried in walls, inside closed boxes): a face stays if any ray from any of its corners gets out to the open
    n = 0; t = None
    def __call__(s, c, n):
        from mathutils.bvhtree import BVHTree
        if s.t is None:
            me = bpy.data.meshes['dull']; s.v = [q.co.copy() for q in me.vertices]; s.p = [tuple(q.vertices) for q in me.polygons]; s.t = BVHTree.FromPolygons(s.v, s.p); g = pi*(3-sqrt(5)); s.d = [Vector((sqrt(1-z*z)*cos(g*i*7), sqrt(1-z*z)*sin(g*i*7), z)) for i, z in enumerate([-.25+1.24*((i*13) % 48+.5)/48 for i in range(48)])]; s.gone = 0
        i = s.n; s.n += 1; q = [s.v[a] for a in s.p[i]]
        if (sum(q, Vector())/len(q)-c).length > .5*max((a-c).length for a in q)+1e-3: return False
        if (n.z < -.6 and c.z < .06) or c.z < -.44: return True
        P = [c]+[a.lerp(c, .06) for a in q]
        if len(q) <= 4: P += [((q[a]+q[a-1])/2).lerp(c, .05) for a in range(len(q))]
        for f in (n, -n):
            for a in P:
                o = a+f*.002
                for d in s.d:
                    if d.dot(f) > .03 and s.t.ray_cast(o, d)[0] is None: return False
        return True
HIDE = Hide()
if __name__ == '__main__':
    n = sys.argv[1] if len(sys.argv) > 1 else 'fl'; isl(); print('top', isl.top)
    dg = bpy.context.evaluated_depsgraph_get(); tot = {}
    for i in dg.object_instances:
        if i.object.type in ('MESH', 'FONT', 'CURVE'):
            try: me = i.object.data; t = sum(len(p.vertices)-2 for p in me.polygons); q = me.materials[0].name if me.materials else '-'; tot[q] = tot.get(q, 0)+t; mw = i.matrix_world; far = max((math.hypot(*(mw@Vector(b))[:2]) for b in i.object.bound_box), default=0) if i.object.type == 'MESH' else 0; far > R0+.35 and i.object.name[:5] not in ('lathe',) and print('OUT', i.object.name, round(far, 2))
            except Exception as e: pass
    print(sum(tot.values()), sorted(tot.items(), key=lambda x: -x[1])[:14])
    for q, (p, t) in dict(b=((22, 30, 16), (0, 0, 5)), f=((0, -41, 15), (0, 0, 5.2)), l=((-27, -30, 14), (0, 0, 5.2)), z=((-3, -26, 7), (0, 0, 6))).items():
        if q in n: camera(p, t, 46 if q != 'z' else 44, fstop=0, level=False); k.render(f'/home/user/live/models/college_{q}.png', (700, 700), 16, exposure=0)
