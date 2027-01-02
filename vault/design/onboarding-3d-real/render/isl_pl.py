# the other small buildings for the capsule: hospital by day and by night, health centre, specialist hospital, clinic. Same parts and same garden as the small college.
import sys; sys.path.insert(0, '/home/user/r')
import inspect, isl_college as ic; from isl_college import *; import k, tex
ENV = (0, -9.0, 2.2); KEEP = 1.0; HIDE = Hide()
def lite(c):   # the three-wheeler with far fewer triangles
    for o in c.objects:
        if o.type == 'MESH' and len(o.data.polygons) > 60: x = o.modifiers.new('d', 'DECIMATE'); x.ratio = .09
    return c
def lwall(name, c1, c2):
    def f(n, b):
        p = n.pos(); s = n.noise(1, 5, .7, n.map(p, (1.6, 1.6, .16))); a = n.noise(.5, 5, .6, p); c = n.mix(a, c1, c2); n.set(b, 'Base Color', n.mix(n.math('MULTIPLY', n.ramp(s, (.5, 0), (.78, 1)), .32), c, '#7a6d55', 'MULTIPLY'))
    return mat(name, f, rough=.85)
def hosp(night=0):
    src = inspect.getsource(ic.isl); w = "'#e4d0ab', '#d6bf95'" if not night else "'#d8d8cd', '#c3c6bb'"; i = src.index("    cy = 5.33;"); j = src.index("    isl.top = dz", i)
    src = src[:i]+"    hcross(HM); dz = HM+1.2\n"+src[j:]
    for a, b in (("lbrick('ibrick', 'X')", f"lwall('hwall', {w})"), ("lbrick('ibrick2', 'Y')", f"lwall('hwall', {w})"), ("'MEDICAL COLLEGE'", "'GENERAL HOSPITAL'"), (".34, (0, YM-.40", ".32, (0, YM-.40"), ("def isl()", "def isl_h()")): assert a in src, a; src = src.replace(a, b)
    if night:
        i = src.index("    k.sky("); src = src[:i]+"    world((.13, .15, .21), .95); sun(40, 215, .35, '#c9cede', 2); [setattr(point((x, YM-6.0, 3.4), 85, '#ffc88c', .5), 'visible_glossy', False) for x in (-5.5, 0, 5.5)]; hnight(PZ, YM, YW)\n"; src = src.replace("quad(w, h, (0, .03, h/2), plastic('#2c3336'", "quad(w, h, (0, .03, h/2), plastic('#2c3336'")
    ns = ic.__dict__; ns.update(lwall=lwall, hcross=hcross, hnight=hnight, world=k.world, isl_h=ic.isl); exec(src.replace('isl.top = ', 'isl.top = '), ns); ns['isl_h']()
def hcross(HM):
    g = glow('#2fae74', 1.5, 'gcross'); w = plastic('#f4f2ea', .4, 'crossback'); y = YM+.25; box(1.9, .26, 1.9, (0, y+.2, HM+2.1), w, r=.08); box(1.35, .08, .42, (0, y+.03, HM+2.84), g, r=.02); box(.42, .08, 1.35, (0, y+.03, HM+2.375), g, r=.02); [box(.1, .1, 1.2, (s*.6, y+.2, HM+.9), plastic('#3b4043', .5, 'post'), r=0) for s in (-1, 1)]
    for x in (-2.1, 2.2): lathe([(0, 0), (.75, 0), (.78, .1), (.78, 1.0), (.6, 1.2), (.2, 1.3), (0, 1.3)], (x*.8, 7.4, HM+.1), plastic('#d9d6cb', .6, 'tank'))
def hnight(PZ, YM, YW):
    gl = glow('#ffd9a0', 1.7, 'winlight'); [quad(.72, 1.0, (s*x, YW+1.76, PZ+z), gl) for s in (-1, 1) for x, z in ((4.5, 1.75), (8.4, 1.75), (10.4, 5.0), (6.5, 1.75))]
    [point((x, YM+1.0, PZ+2.7), 26, '#ffd49a', .15) for x in (-2, 0, 2)]; [point((s*x, YW+.9, PZ+2.6), 16, '#ffd49a', .12) for s in (-1, 1) for x in (4.6, 8.4)]; [point((x, YM+1.0, PZ+6.0), 1.6, '#ffd49a', .12) for x in (-2, 0, 2)]; [point((s*3.75, y, 2.4), 20, '#ffcf94', .1) for s in (-1, 1) for y in (-10.6, -4.6)]; area((0, -4, 9), (0, YM, 6), (6, 1), 60, '#ffe6bf')
def hosp_day(): hosp(0)
def hosp_night(): hosp(1)
def disc(R, top, rim='#8f7a5e'):
    k._lathe if 0 else ic._lathe([(0, 0), (R-.1, 0), (R-.02, -.06)], m=top, seg=128); ic._lathe([(R-.02, -.06), (R, -.12), (R, -R*.03), (R-.06, -R*.031), (0, -R*.031)], m=stone(rim, '#6d5a43', 'soilrim', .9), seg=128)
LF = lambda: ([leafm('leaf_a', '#3f6a22', '#5b8a2e', '#86a945'), leafm('leaf_b', '#4a7328', '#6d9436', '#9ab84e'), leafm('leaf_c', '#355f24', '#4c7a2e', '#73993f')], leafm('leaf_palm', '#4a7324', '#688d30', '#92a842'), leafm('hedge_leaf', '#3b5f1f', '#547a2b', '#6d9138'))
def grassm(): return mat('islawn', lambda n, b: n.set(b, 'Base Color', n.mix(n.ramp(n.noise(22, 5, .8, n.pos()), (.35, 0), (.65, .7)), n.mix(n.ramp(n.noise(.35, 4, .6, n.pos()), (.35, 0), (.65, 1)), '#56702f', '#7f8f48'), '#43592a')), rough=1)
def tufts(R, n, ok, seed=3):
    r = random.Random(seed); L = []; gm = leafm('grass', '#546e2e', '#6f8541', '#879b4e')
    while len(L) < n:
        a = r.uniform(-3.1, 3.1); q = R*sqrt(r.random())*.985; x, y = sin(a)*q, -cos(a)*q
        if ok(x, y): [L.append((Vector((x+r.gauss(0, .05), y+r.gauss(0, .05), -.01)), Vector((r.uniform(-.5, .5), r.uniform(-.5, .5), 1)), Vector((r.uniform(-.5, .5), -1, .6)), r.uniform(.10, .22), .035)) for _ in range(5)]
    blades('tufts', L, gm)
def pot(x, y, z, hm, i, s=1):
    r = random.Random(i); lathe([(0, 0), (.20*s, 0), (.29*s, .40*s), (.32*s, .40*s), (.32*s, .48*s), (.26*s, .48*s), (.24*s, .42*s), (0, .42*s)], (x, y, z), plastic('#b5623c', .8, 'terracotta')); blades('potleaf', [((lambda v: (Vector((x, y, z+.62*s))+v*.24*s, v+rv(r)*.5, v+Vector((0, 0, .4)), .2*s, .1*s))(rv(r))) for q in range(90)], hm); fc = [mat('petal%d' % j, col=c, rough=.7) for j, c in enumerate(('#e8a11c', '#e2611f', '#c92f3a'))]; [ball(.05*s, (x+cos(q*2.4)*.26*s*sqrt(q/12), y+sin(q*2.4)*.26*s*sqrt(q/12), z+(.92-.22*q/12)*s), fc[i % 3], (1, 1, .7), 6) for q in range(12)]
def phc():
    import s_phc; k.reset(); R = 10.5; T, pm, hm = LF(); disc(R, mat('isearth', lambda n, b: n.set(b, 'Base Color', n.mix(n.noise(.6, 7, .7, n.pos()), '#b08a60', '#866a48')), rough=1)); wl = lwall('phcw', '#ecdfc0', '#dccda8'); dd = lwall('phcd', '#2f7f76', '#286e67'); con = stone('#b7b0a3', '#948d80', 'conc', .85); dp = plastic('#2d6e74', .5, 'doorpaint'); dark = plastic('#2c3336', .15, 'winglass', .5); Y = 1.2; W = 13.0; PL = .48; H = 3.3
    box(W+.6, 7.3, PL, (0, Y+1.3, 0), con, r=.02); box(W, 5, H, (0, Y+2.6, PL), wl, r=0); box(W+.02, .03, .95, (0, Y+.09, PL), dd, r=0); box(W+.9, 5.8, .16, (0, Y+2.6, PL+H), con, r=.02); box(W+.9, .16, .5, (0, Y-.2, PL+H+.16), wl, r=.02); [box(.16, 5.6, .5, (s*(W/2+.37), Y+2.6, PL+H+.16), wl, r=.02) for s in (-1, 1)]; box(W+.9, .16, .5, (0, Y+5.4, PL+H+.16), wl, r=.02); [box(.03, 5.02, .95, (s*(W/2+.01), Y+2.6, PL), dd, r=0) for s in (-1, 1)]
    for x, w, z, h in ((-5.1, 1.3, .95, 1.35), (-2.9, 1.0, 0, 2.15), (0, 1.5, 0, 2.2), (2.9, 1.0, 0, 2.15), (5.1, 1.3, .95, 1.35)):
        box(w, .04, h, (x, Y+.075, PL+z), dark if z or x == 0 else dp, r=0); [box(.08, .12, h+.06, (x+s*w/2, Y+.05, PL+z), dp, r=0) for s in (-1, 1)]; box(w+.16, .12, .08, (x, Y+.05, PL+z+h), dp, r=0)
        if z: [box(.02, .03, h, (x-w/2+.1+i*.137, Y+.04, PL+z), plastic('#22282a', .4, 'bar'), r=0) for i in range(9)]; box(w+.3, .25, .07, (x, Y, PL+z-.07), con, r=0); [box(w/2-.03, .04, h, (x+s*(w*.75+.05), Y+.03, PL+z), dp, r=0) for s in (-1, 1)]
        elif x: [box(.34, .03, .8, (x+s*.23, Y+.045, PL+q), dp, r=.012) for s in (-1, 1) for q in (.15, 1.15)]
        else: [group([box(.72, .05, 2.1, (s*.36, 0, 0), dp, r=0)], (x+s*.75, Y+.02, PL), (0, 0, s*1.35)) for s in (-1, 1)]
    for i in range(7):
        if i != 3: x = -6.3+i*2.1; box(.3, .3, .2, (x, Y-2.1, PL), con, r=0); ic._cyl(.12, 2.3, (x, Y-2.1, PL+.2), wl, None, 16, 0); ic._cyl(.125, .7, (x, Y-2.1, PL+.2), dd, None, 16, 0)
    box(13.2, .2, .22, (0, Y-2.1, PL+2.45), wl, r=0); tm = mat('rooftile', lambda n, b: n.set(b, 'Base Color', n.mix(n.noise(3, 5, .8, n.pos()), '#b9532f', '#8c3a20')), rough=.8); NX = 58; V, F = [], []; rows = 8
    for j in range(rows):
        for q in (0, 1):
            t = (j+q*1.12)/rows
            for i in range(NX*4+1): V.append((-6.95+13.9*i/(NX*4), Y-2.95+2.85*t, PL+2.62+.72*t+.055*sin(i*pi/2)+(.045 if q == 0 else 0)))
        b = j*2*(NX*4+1); F += [(b+i, b+i+1, b+NX*4+1+i+1, b+NX*4+1+i) for i in range(NX*4)]
    mesh('roof', V, F, tm, None, True); box(13.9, 2.8, .05, (0, Y-1.5, PL+2.88), plastic('#5b3b22', .8, 'rafter'), r=0, rot=(atan2(.72, 2.85), 0, 0))
    im = tex.board if 0 else s_phc.board(); quad(5.2, 1.09, (0, Y-2.72, PL+3.85), picture(im, .4)); box(5.32, .06, 1.2, (0, Y-2.66, PL+3.25), blackmetal(), r=.01); [box(.05, .05, .7, (x, Y-2.62, PL+2.75), plastic('#22282a', .4, 'bar'), r=0) for x in (-2, 0, 2)]
    for i in range(3): box(2.4, .32, PL*(3-i)/4, (0, Y-2.55-i*.3, 0), con, r=0)
    mesh('ramp', [(-3.0, Y-2.4, PL), (-1.6, Y-2.4, PL), (-1.6, Y-6.0, .01), (-3.0, Y-6.0, .01), (-3, Y-2.4, 0), (-1.6, Y-2.4, 0)], [(0, 3, 2, 1), (1, 2, 5), (0, 4, 3)], con); rl = metal('#c7cbcc', .3, 'rail'); [ic._tube([(x, Y-2.4, PL+.9), (x, Y-6.0, .9)], .03, rl, fine=0, seg=5) for x in (-2.95, -1.65)]; [ic._cyl(.025, .9, (x, Y-2.4-3.6*t, PL*(1-t)), rl, None, 6, 0) for x in (-2.95, -1.65) for t in (0, .5, 1)]
    ic._lathe([(0, 0), (.62, 0), (.65, .05), (.65, .8), (.6, .92), (.25, 1.08), (0, 1.12)], (4.6, Y+3, PL+H+.66), plastic('#1c1d1f', .5, 'tank'), 28); box(1.6, 1.6, .5, (4.6, Y+3, PL+H+.16), con, r=0); [pot(x, Y-2.5, PL if abs(x) > 2.5 else 0, hm, 5+i, .8) for i, x in enumerate((-5.4, -3.6, 1.6, 5.3))]
    put(lite(s_phc.auto()), (3.6, -4.6, 0), -.5); ltree(-7.9, -2.2, 7.4, 2.3, 2900, 21, T[0]); ltree(8.4, .3, 6.2, 1.7, 1700, 22, T[1]); ltree(-4.0, 8.6, 7.6, 2.1, 1900, 23, T[2]); lpalm(3.2, 8.9, 7.6, 5, pm); lpalm(7.6, -4.6, 5.6, 6, pm); lpalm(-8.6, 3.6, 6.4, 7, pm)
    [ball(random.Random(i).uniform(.05, .16), (sin(i*1.7)*6.6, -4-abs(cos(i*2.3))*3.2, -.01), stone('#9c8f7e', '#6f6558', 'rock', .9), (1, 1.2, .6), 8) for i in range(26)]; tufts(R, 3600, lambda x, y: (abs(x) > 5.2 and y < 0 or y > 7.2 or -y > 8.6) and hypot_(x, y) < R-.2); k.sky(34, 222, .13, 1.0, 1.0, 1); sun(36, 222, 5.0, '#ffe3bd', .7)
hypot_ = lambda x, y: (x*x+y*y)**.5
def rr_(w, d, r, n=7): return [(sx*(w/2-r)+r*cos(a), sy*(d/2-r)+r*sin(a)) for sx, sy, a0 in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)) for a in [(a0+i/n)*pi/2 for i in range(n+1)]]
def tower_():
    k.reset(); R = 24.0; T, pm, hm = LF(); disc(R, grassm()); pv = tiles('#d3cbbc', (1.6, 1.6), '#a89f8e', 'plaza', .7, .3, 'XY', .5, .003); X = 11; Z = lambda x: -sqrt((R-.3)**2-x*x); extrude([(x, Z(x)) for x in [-X+2*X*i/12 for i in range(13)]]+[(X, 1), (19, 1), (19, 4), (-19, 4), (-19, 1), (-X, 1)], .12, (0, 0, -.04), pv, r=.01, seg=1); wh = lwall('slabw', '#efece4', '#dedacf'); gl = plastic('#24424f', .07, 'towerglass', .8); wd = mat('finw', lambda n, b: n.set(b, 'Base Color', n.mix(n.noise(2, 5, .7, n.map(n.pos(), (4, 4, .3))), '#a8764a', '#7c5231')), rough=.5); st = lwall('stonep', '#cdb893', '#bca67f')
    def block(cx, cy, w, d, nf, z0, seed):
        r = random.Random(seed); H = 3.0
        for f in range(nf+1): extrude(rr_(w+1.1, d+1.1, 2.6), .42, (cx, cy, z0+f*H), wh, r=.05, seg=1)
        extrude(rr_(w, d, 2.1), nf*H, (cx, cy, z0+.2), gl, r=0, seg=1)
        for f in range(nf):
            z = z0+f*H+.42; h = H-.42
            for i in range(int(w/1.15)):
                x = cx-w/2+2.0+i*1.15
                if x > cx+w/2-2.0: break
                q = r.random()
                for s in (-1, 1):
                    if q < .3: box(1.1, .16, h, (x+.55, cy+s*(d/2+.05), z), st, r=0)
                    elif q < .62: [box(.09, .34, h, (x+.2+.3*j, cy+s*(d/2+.2), z), wd, r=0) for j in range(3)]
                    else: box(.06, .10, h, (x, cy+s*(d/2+.03), z), plastic('#30383b', .4, 'mull'), r=0)
            for j in range(int(d/1.3)):
                y = cy-d/2+1.9+j*1.3
                if y > cy+d/2-1.9: break
                [box(.16, 1.2, h, (cx+s*(w/2+.05), y+.6, z), st, r=0) if r.random() < .4 else box(.10, .06, h, (cx+s*(w/2+.03), y, z), plastic('#30383b', .4, 'mull'), r=0) for s in (-1, 1)]
        box(w*.45, d*.45, 1.6, (cx, cy, z0+nf*H+.42), wh, r=.05); [box(1.3, 1.0, .8, (cx+w*.32, cy+q, z0+nf*H+.42), plastic('#b9bdbd', .5, 'acu'), r=.04) for q in (-1.6, 0, 1.6)]
    # the same building as the full-size one, 1.37 times smaller, fin for fin
    q = 1/1.37; al = metal('#8d8576', .35, 'bronzeal')
    def glz(n, b):   # office glass: sky in it, rooms behind it, some lit
        p = n.obj(); s = n('ShaderNodeSeparateXYZ', {0: p}); br = n('ShaderNodeTexBrick', {'Vector': n('ShaderNodeCombineXYZ', {0: n.math('ADD', s.outputs[0], s.outputs[1]), 1: s.outputs[2]}), 'Scale': 1, 'Mortar Size': 0, 'Brick Width': 1.5*q, 'Row Height': 3.8*q, 'Color1': (0, 0, 0, 1), 'Color2': (1, 1, 1, 1)}, offset=0); r = n('ShaderNodeSeparateColor', {0: br.outputs[0]}).outputs[0]; n.set(b, 'Base Color', n.mix(r, '#2a4257', '#4d6a80')); n.set(b, 'Specular IOR Level', .9); n.set(b, 'Coat Weight', 1); n.set(b, 'Coat Roughness', .01); n.set(b, 'Emission Color', '#ffc98a'); n.set(b, 'Emission Strength', n.math('MULTIPLY', n.math('GREATER_THAN', r, .93), .22)); n.set(b, 'Normal', n.bump(n.noise(.5, 2, .5, p), .004, .05))
    gl = mat('offglass_s', glz, rough=.05)
    def tw(x0, x1, y0, d, fl, seed):
        w = (x1-x0); c = (x0+x1)/2; r = random.Random(seed); extrude([(a*q, b*q) for a, b in rr_(w-1.6, d-1.6, 2.6)], fl*3.8*q, (c*q, (y0+d/2)*q, 5.2*q), gl, r=0, seg=1)
        for i in range(fl+1): extrude([(a*q, b*q) for a, b in rr_(w+.5*(i % 2), d, 3.4)], .42*q, (c*q, (y0+d/2)*q, (5.0+i*3.8)*q), wh, r=.04, seg=1)
        for i in range(fl):
            x = x0+3.6
            while x < x1-3.4: box(.07*q, .62*q, 3.38*q, (x*q, (y0+.42)*q, (5.4+i*3.8)*q), al, r=0); x += r.choice([.5, .5, 1.0, 1.5])
        box(w*.5*q, d*.5*q, 2.6*q, (c*q, (y0+d/2)*q, (5.4+fl*3.8)*q), wh, r=.04)
    tw(-13, 6.5, 6, 15, 9, 2); tw(8.5, 22, 8, 10, 6, 5); tw(-26, -15.5, 8, 10, 5, 8)
    [box(48*q, 14*q, .5*q, (-2*q, 13.2*q, 4.9*q), wh, r=.02), box(48*q, 12*q, 4.9*q, (-2*q, 12.8*q, 0), st, r=0)]; [box((21.7-3.2)*q, .3*q, 4.0*q, (s*12.4*q, 6.6*q, .3*q), gl, r=0) for s in (-1, 1)]; [box(.22*q, .5*q, 4.7*q, ((-22+i*2.2)*q, 6.35*q, 0), al, r=0) for i in range(21) if i not in (9, 10, 11)]
    extrude([(a*q, b*q) for a, b in rr_(20, 8.4, 2.6)], .5*q, (0, 2.6*q, 4.2*q), wh, r=.05, seg=1); box(18.6*q, 7*q, .04, (0, 2.6*q, 4.14*q), wd, r=0); [cyl(.28*q, 4.2*q, (x*q, y*q, 0), wh, seg=20, bev=0) for x in (-7.2, 7.2) for y in (.2, 4.4)]; box(6.2*q, .1, 3.4*q, (0, 6.6*q, .1), plastic('#7d5535', .5, 'lobbyw'), r=0); [box(a*q, .04, c*q, (x*q, 6.5*q, .1+z*q), glow(col, e, n_), r=0) for a, c, x, z, col, e, n_ in ((1.5, 1.7, 0, 0, '#f4f1ea', .9, 'lobbyin'), (4.6, .10, 0, 2.95, '#fff3dd', 1.6, 'lobbyl'), (4.2, .07, 0, 2.7, '#fff3dd', 1.6, 'lobbyl'))]; [box(1.5*q, .06, 3.3*q, (s_*2.35*q, 6.3*q, .1), plastic('#2c3430', .1, 'lobbygl', .7), r=0) for s_ in (-1, 1)]
    vw = plastic('#efefea', .3, 'vanw', .4); vd = plastic('#1b2226', .1, 'vand', .8); X, Y, Z_ = 5.4*q, 1.6*q, .28*q; box(4.6*q, 1.85*q, 1.85*q, (X, Y, Z_), vw, r=.04); box(4.62*q, 1.87*q, .12*q, (X, Y, Z_+.80*q), plastic('#c8372c', .4, 'vanr'), r=0); [box(a*q, 1.88*q, .55*q, (X+x*q, Y, Z_+1.05*q), vd, r=0) for a, x in ((.7, 1.55), (.55, .55))]; [box(.03, .62*q, .55*q, (X-2.31*q, Y+y*q, Z_+1.05*q), vd, r=0) for y in (-.42, .42)]; [cyl(.33*q, .22*q, (X+x*q, Y+y*q, .33*q), vd, seg=16, rot=(pi/2, 0, 0), bev=0) for x in (-1.4, 1.45) for y in (-.78, .95)]; [cyl(.05*q, 3.4*q, (x*q, -5.4*q, 0), vd, seg=8, bev=0) for x in (-4.3, 4.3)]; [box(.07*q, .12, 3.4*q, (x*q, 6.16*q, .1), al, r=0) for x in (-3.1, -1.55, 1.55, 3.1)]
    text('SUPERSPECIALITY HOSPITAL', 1.22*q, (0, -1.80*q, 5.18*q), glow('#ffffff', 1.5, 'signlit'), depth=.06*q); box(18.6*q, .12*q, 1.75*q, (0, -1.68*q, 4.72*q), plastic('#16323c', .35, 'signboard', .3), r=0); import heli; [box(.45*q, .45*q, 4.2*q, ((-3.25+a)*q, (10.6+b)*q, 39.4*q), wh, r=0) for a in (-4, 4) for b in (-3.6, 3.6)]; heli.helipad((-3.25*q, 10.6*q, 43.4*q), q, lite=1)
    bs = stone('#3d3f3f', '#2a2c2d', 'basalt', .4); ww = plastic('#2b2f30', .05, 'poolw', .8); box(11.7, 6.7, .1, (0, -8.18, .02), ww, r=0); [box(.26, 7.1, .2, (s*5.95, -8.18, 0), bs, r=.02) for s in (-1, 1)]; [box(12.1, .26, .2, (0, y, 0), bs, r=.02) for y in (-11.65, -4.7)]
    for s in (-1, 1): lhedge(*sorted((s*11.4, s*12.6)), -17, -1, .9, hm, 7+s); lpalm(s*8.6, -13.5, 9.5, 3+s, pm); lpalm(s*8.6, -2.2, 10.5, 8+s, pm)
    for i, (x, y, h, cr, n) in enumerate(((-16.5, -6.5, 9.5, 3.4, 2400), (16.8, -7.5, 9, 3.3, 2300), (-20, 2, 8, 2.6, 1500), (20.3, 1.5, 8.5, 2.6, 1500), (-8, 19, 10, 3, 1300), (8, 19.4, 10, 3, 1300))): ltree(x, y, h, cr, n, 31+i, T[i % 3], (.5, .24))
    k.sky(34, 222, .13, 1.0, 1.0, 1); sun(36, 222, 5.0, '#ffe3bd', .7)
def clinic():
    import s_phc; k.reset(); R = 7.4; T, pm, hm = LF(); disc(R, tiles('#8d8a83', (.8, .8), '#6b6862', 'pavel', .85, .3, 'XY', .5, .003)); wl = lwall('clw', '#eadcc0', '#d6c49f'); wl2 = lwall('clw2', '#c9714c', '#b05d3b'); wd = plastic('#5d351b', .45, 'clwood'); con = stone('#b7b0a3', '#948d80', 'conc', .85); gl = glow('#ffd79a', 1.7, 'winlight'); dk = plastic('#22282a', .4, 'bar'); Y = -.2; W = 6.4
    box(W+.5, 5.8, .3, (0, Y+2.5, 0), con, r=.02); box(W, 5, 3.4, (0, Y+2.6, .3), wl, r=0); box(W, 4.4, 3.0, (0, Y+2.9, 3.85), wl2, r=0); box(W+.5, 5.6, .16, (0, Y+2.45, 3.7), con, r=.02); box(W+.4, 4.9, .16, (0, Y+2.85, 6.85), con, r=.02); [box(W+.4, .14, .55, (0, y, 7.0), wl, r=.02) for y in (Y+.47, Y+5.2)]; [box(.14, 4.8, .55, (s*(W/2+.13), Y+2.85, 7.0), wl, r=.02) for s in (-1, 1)]
    box(1.2, .05, 2.35, (-1.7, Y+.09, .3), gl, r=0); [box(.1, .16, 2.45, (-1.7+s*.65, Y+.04, .3), wd, r=0) for s in (-1, 1)]; box(1.4, .16, .1, (-1.7, Y+.04, 2.7), wd, r=0); group([box(.58, .05, 2.25, (.29, 0, 0), wd, r=0)], (-2.3, Y+.0, .35), (0, 0, -1.9)); box(2.5, .05, 1.5, (1.4, Y+.09, 1.25), gl, r=0); [box(.09, .16, 1.6, (1.4+x, Y+.04, 1.2), wd, r=0) for x in (-1.25, -.42, .42, 1.25)]; [box(2.6, .16, .09, (1.4, Y+.04, z), wd, r=0) for z in (1.18, 2.1, 2.72)]
    for x in (-1.7, 1.7): box(1.3, .05, 1.5, (x, Y+.69, 4.9), gl if x < 0 else plastic('#2c3336', .06, 'winglass', .9), r=0); [box(.08, .14, 1.6, (x+q, Y+.66, 4.85), wd, r=0) for q in (-.65, 0, .65)]; [box(1.4, .14, .08, (x, Y+.66, z), wd, r=0) for z in (4.83, 6.4)]
    box(W, .06, .06, (0, Y-.2, 4.85), dk, r=0); [box(.035, .035, .95, (-W/2+.1+i*.2, Y-.2, 3.86), dk, r=0) for i in range(32)]; im = tex.label('clinicsign', 'FAMILY CLINIC', '', '#0f5b4c', '#fdf6e2', 1500, 260); quad(5.2, .9, (0, Y-.36, 3.42), picture(im, .4, 1.1)); box(5.34, .08, 1.02, (0, Y-.3, 2.91), dk, r=.01)
    g = glow('#33b87c', 1.9, 'gcross'); box(.8, .1, .26, (3.0, Y-.62, 4.27), g, r=.02); box(.26, .1, .8, (3.0, Y-.62, 4.0), g, r=.02); box(.05, .6, .05, (3.0, Y-.35, 4.38), dk, r=0); [box(1.8, .34, .15*(2-i), (-1.7, Y-.5-i*.34, 0), con, r=0) for i in range(2)]; [box(1.7, .13, .05, (1.5, Y-1.0-i*.15, .45), plastic('#8a5a34', .5, 'bench'), r=0) for i in range(3)]; [box(.05, .42, .45, (1.5+s*.7, Y-1.15, 0), dk, r=0) for s in (-1, 1)]
    [pot(x, y, z, hm, 3+i, .8) for i, (x, y, z) in enumerate(((-2.95, Y-.7, 0), (-.45, Y-.7, 0), (2.9, Y-.7, 0), (-2.6, Y+.1, 3.86), (.0, Y+.1, 3.86), (2.5, Y+.1, 3.86)))]; put(lite(s_phc.auto()), (3.0, -4.1, 0), -.9); ltree(-5.0, -2.2, 6.6, 1.75, 2300, 41, T[0]); ltree(4.9, 3.4, 5.6, 1.4, 1400, 42, T[1]); lpalm(-5.0, 3.2, 6.8, 6, pm); lathe([(0, 0), (.62, 0), (.65, .05), (.65, .8), (.6, .92), (.25, 1.08), (0, 1.12)], (1.6, Y+3.4, 7.0), plastic('#1c1d1f', .5, 'tank'))
    put(lampost((0, 0, 0)).instance_collection, (-3.6, -4.3, 0)); [bpy.data.objects.remove(o) for o in list(k.COL.objects) if o.instance_type == 'COLLECTION' and o.name.startswith('lampost') and o.location.length < .01]; [point(p, e, '#ffd49a', .12) for p, e in (((-1.7, Y-.8, 3.0), 40), ((1.6, Y-1.0, 3.0), 40), ((0, Y-1.6, 4.6), 30), ((-3.6, -4.3, 2.4), 40), ((0, Y-.1, 6.4), 20))]; area((0, -9, 9), (0, 0, 3), (8, 3), 420, '#ffd9b0'); world((.14, .18, .34), 1.6); sun(34, 235, 1.3, '#c4b8ff', 2)
def cancer():   # a lower, warmer relative of the specialist hospital, with a healing garden in front
    src = inspect.getsource(tower_)
    for a, b in (("tw(-13, 6.5, 6, 15, 9, 2); tw(8.5, 22, 8, 10, 6, 5); tw(-26, -15.5, 8, 10, 5, 8)", "tl(-23, 23, 6, 14, 3, 4)"), ("    tl(-23", """    tc = lwall('terracotta', '#b8624a', '#9a4a36')
    def tl(x0, x1, y0, d, fl, seed):
        w = x1-x0; c = (x0+x1)/2; r = random.Random(seed); box((w-1.6)*q, (d-1.6)*q, fl*3.8*q, (c*q, (y0+d/2)*q, 5.2*q), gl, r=0); [box(w*q, d*q, .42*q, (c*q, (y0+d/2)*q, (5.0+i*3.8)*q), wh, r=.02) for i in range(fl+1)]
        for i in range(fl):
            x = x0+.4
            while x < x1-.2: box(.26*q, .52*q, 3.38*q, (x*q, (y0+.40)*q, (5.4+i*3.8)*q), tc, r=0); x += r.choice([.55, .55, .55, .55, 1.65])
        box(w*.5*q, d*.5*q, 2.6*q, (c*q, (y0+d/2)*q, (5.4+fl*3.8)*q), wh, r=.03)
    tl(-23"""), ("'#16323c'", "'#7a2f4e'"), ("rr_(20, 8.4, 2.6)", "rr_(20, 8.4, 4.19)"), ("import heli; [box(.45*q", "0 and [box(.45*q"), ("heli.helipad((-3.25*q, 10.6*q, 43.4*q), q, lite=1)", "None"), ("'SUPERSPECIALITY HOSPITAL'", "'ONCQIS  CANCER HOSPITAL'"), ("'#cdb893', '#bca67f'", "'#d8ada0', '#b98a7c'"), ("def tower_", "def cancer_")): assert a in src, a; src = src.replace(a, b)
    i = src.index("ww = plastic('#2b2f30'"); j = src.index(";", i); src = src[:i]+"ww = mat('bedsoil', col='#54402c', rough=1)"+src[j:]
    exec(src, globals()); cancer_(); T, pm, hm = LF(); r = random.Random(2); pk = [mat('petal%d' % q, col=c, rough=.7) for q, c in enumerate(('#e88aa6', '#f3c3d0', '#f6efe4'))]
    box(1.6, 7.0, .2, (0, -8.18, .0), plastic('#cfc7b8', .7, 'gpath'), r=.01); blades('bed', [(Vector((r.uniform(-5.2, 5.2), r.uniform(-10.2, -4.8), .1)), rv(r)+Vector((0, 0, 1.1)), rv(r)+Vector((0, -.6, .5)), .5, .2) for _ in range(1500)], hm); [ball(.13, (r.uniform(-5.1, 5.1), r.uniform(-10.1, -4.9), r.uniform(.45, .62)), pk[q % 3], (1, 1, .7), 6) for q in range(170)]
if __name__ == '__main__':
    fn, r, h = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]); globals()[fn]()
    dg = bpy.context.evaluated_depsgraph_get(); tot = {}
    for i in dg.object_instances:
        if i.object.type in ('MESH', 'FONT', 'CURVE'):
            try: me = i.object.data; t = sum(len(p.vertices)-2 for p in me.polygons); q = me.materials[0].name if me.materials else '-'; tot[q] = tot.get(q, 0)+t
            except Exception: pass
    print('TRIS', sum(tot.values()), sorted(tot.items(), key=lambda x: -x[1])[:9]); camera((r*.35, -r*2.9, r*1.05), (0, 0, h), 46, fstop=0, level=False); k.render(f'/tmp/i_{fn}.png', (420, 520), 8, exposure=0)
