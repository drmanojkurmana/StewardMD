import sys; sys.path.insert(0, '/home/user/r')
from p import *; import k, tex
SUN = -33
def build(q=1):
    k.reset(); W, Y0, Y1, H = 2.35, -3.4, 2.0, 3.15
    wall = paint('#cfc3ab', .6); wall2 = paint('#5d6f63', .42, 'dado'); wd = dict(c1='#6b3f22', c2='#3f2312', c3='#8d5a32')
    # floor: poured terrazzo with brass strips, the kind old colleges have
    grid(2*W, Y1-Y0, 2, 2, lambda x, y: 0, terrazzo('#b9ad99', ('#6f665a', '#94826a', '#4a443d', '#d8cfbd'), tile=.9, joint='#7a5f36', size=85), (0, (Y0+Y1)/2, 0))
    box(2*W+.4, Y1-Y0+.4, .1, (0, (Y0+Y1)/2, H), plaster(), r=0); cn = paint('#e6e1d6', .7); extrude([(0, 0), (.13, 0), (.13, -.02), (.10, -.03), (.075, -.065), (.03, -.095), (.02, -.13), (0, -.13)], 2*W, (-W, Y1, H), cn, r=.001, rot=(pi/2, 0, pi/2)) if 0 else cornice(W, Y0, Y1, H, cn)
    for s in (-1, 1): box(.12, Y1-Y0, H, (s*(W+.06), (Y0+Y1)/2, 0), wall, r=0); box(.02, Y1-Y0, .12, (s*(W-.01), (Y0+Y1)/2, 0), wood(axis=1, name='skirt', **wd), r=.004)
    # window wall, thick, with a stone sill
    x0, z0, z1, T = 1.42, .86, 2.62, .28
    box(2*W, T, z0, (0, Y1+T/2, 0), wall, r=0); box(2*W, T, H-z1, (0, Y1+T/2, z1), wall, r=0)
    for s in (-1, 1): box(W-x0, T, z1-z0, (s*(W+x0)/2, Y1+T/2, z0), wall, r=0)
    box(2*x0+.02, .4, .045, (0, Y1+.1, z0-.03), stone('#cbbfa9', '#a89b84', rough=.4), r=.01); box(2*W, .02, .12, (0, Y1-.01, 0), wood(axis=0, name='skirt0', **wd), r=.004)
    fr = wood(axis=2, name='framev', **wd); fh = wood(axis=0, name='frameh', **wd); yw = Y1+.12
    for x in (-x0+.035, -x0/3, x0/3, x0-.035): box(.07, .09, z1-z0, (x, yw, z0), fr, r=.006)
    for z in (z0+.0, z1-.07, 2.08): box(2*x0, .085, .065, (0, yw, z), fh, r=.006)
    for i in range(3):
        cx = (i-1)*x0*2/3; bx = x0*2/3-.07
        for a in (-1, 1): box(.036, .045, 1.16, (cx+a*(bx/2-.018), yw-.012, z0+.07), fr, r=.004)
        for z in (z0+.066, z0+.62, z0+1.15): box(bx, .04, .034, (cx, yw-.012, z), fh, r=.004)
        pane = quad(bx-.03, 1.7, (cx, yw, (z0+z1)/2), glass('#f4fbf8', .0, 'pane', thin=True)); pane.name = 'pane'
    b = brass(); [tube([(x, yw-.05, 1.42), (x, yw-.075, 1.42), (x, yw-.075, 1.52), (x, yw-.05, 1.52)], .005, b) for x in (-.42, .52)]
    # curtains, drawn back
    cl = fabric('#c9b48d', 'linen', 260, .95, sheen=.25); tr = N(cl.node_tree); bs = next(x for x in tr.n if x.type == 'BSDF_PRINCIPLED'); bs.inputs['Transmission Weight'].default_value = 0
    tube([(-1.85, Y1-.09, 2.8), (1.85, Y1-.09, 2.8)], .012, b, fine=0); [ball(.024, (s*1.87, Y1-.09, 2.8), b) for s in (-1, 1)]
    for s in (-1, 1):
        curtain(.5, 2.72, (s*1.56, Y1-.09, .06), cl, 6, .045, seed=4+s)
        for i in range(7): lathe([(.016, -.004), (.02, 0), (.016, .004)], (s*1.56+(i-3)*.075, Y1-.09, 2.795), b, rot=(0, pi/2, 0), seg=24)
    # desk
    dk = wood('#74451f', '#432411', '#9a632f', 'deskwood', 0, .32, 1, .3); dz = .76; dy = 1.32; box(1.72, .74, .035, (0, dy, dz-.035), dk, r=.007); 
    dv = wood('#6d401d', '#3e2110', '#8f5a2b', 'deskwood2', 0, .36, 1, .25); box(1.6, .02, .26, (0, dy+.26, dz-.30), dv, r=.003)
    for s in (-1, 1):
        box(.42, .64, .68, (s*.62, dy, .045), dv, r=.005)
        for i in range(3): box(.375, .018, .195, (s*.62, dy-.325, .075+i*.212), dk, r=.004); lathe([(0, 0), (.011, 0), (.008, .006), (.007, .012), (.013, .018), (.015, .024), (.01, .029), (0, .03)], (s*.62, dy-.334, .172+i*.212), b, rot=(pi/2, 0, 0), seg=32)
    laptop((.05, dy+.02, dz), .06, emit=1.1); desklamp((-.62, dy+.16, dz), -.15, 22)
    # on the desk
    for i, (w, h, a) in enumerate([(.05, .26, .12), (.038, .25, -.05), (.046, .235, .2), (.03, .22, .02)]): put(book([3, 13, 6, 22][i], w, h, .18), (.60+i*.004, dy+.12, dz+sum([.05, .038, .046, .03][:i])+w/2), (pi/2, a*.0+pi/2, pi/2+a), 1)
    stetho((.33, dy-.17, dz), .5, 1, '#1c2f3a'); chai((-.30, dy-.13, dz)); lathe([(0, 0), (.055, 0), (.062, .006), (.06, .008), (.05, .004), (0, .004)], (-.30, dy-.13, dz-.0005), steel())
    pp = picture(tex.sheet('notes', seed=3), .75, name='notes'); quad(.21, .297, (-.42, dy-.16, dz+.004), pp, (0, 0, .25), curl=.006, seg=12); quad(.21, .297, (-.40, dy-.13, dz+.0015), picture(tex.sheet('notes2', seed=8), .75, name='notes2'), (0, 0, .08), curl=.004, seg=12)
    pen = plastic('#123a5a', .2, 'pen', .5); tube([(-.42, dy-.23, dz+.014), (-.31, dy-.17, dz+.014)], .0045, pen, fine=0); tube([(-.31, dy-.17, dz+.014), (-.302, dy-.1655, dz+.014)], .0025, chrome(), fine=0)
    lathe([(0, 0), (.036, 0), (.038, .004), (.038, .1), (.035, .1), (.035, .006), (0, .006)], (.36, dy+.2, dz), leather('#5b3018')); [tube([(.36+.012*cos(i*2.1), dy+.2+.012*sin(i*2.1), dz+.01), (.36+.032*cos(i*2.1), dy+.2+.032*sin(i*2.1), dz+.16+.012*(i % 3))], .0037, plastic(['#16324a', '#8a2a22', '#20201f', '#d8a53a', '#2f5c4c'][i], .3, None, .3), fine=0) for i in range(5)]
    put(gltf(khr('DiffuseTransmissionPlant'), 'plant', .34), (.78, dy+.22, dz), .7)
    # chair, pushed back a little, waiting
    ch = asset('chair', lambda: chair()); put(ch, (.50, .44, 0), -.50+pi*0)
    # shelves on the left, floor to picture rail
    sx = -W+.17; sw = wood('#643a1d', '#3a1f0f', '#85532b', 'shelfw', 1, .42); sv = wood('#643a1d', '#3a1f0f', '#85532b', 'shelfv', 2, .42); y0, y1 = -.9, 1.55
    for y in (y0, (y0+y1)/2, y1): box(.32, .03, 2.45, (sx, y, 0), sv, r=.004)
    box(.012, y1-y0, 2.45, (-W+.012, (y0+y1)/2, 0), sv, r=0); box(.36, y1-y0+.08, .05, (sx, (y0+y1)/2, 2.45), sw, r=.012)
    for i in range(7):
        z = .1+i*.385; box(.315, y1-y0, .026, (sx, (y0+y1)/2, z-.026), sw, r=.003)
        if i < 6:
            for h in (0, 1):
                a, c = (y0, (y0+y1)/2) if h == 0 else ((y0+y1)/2, y1)
                with since() as g:
                    L = c-a-.05; bookrow(-L/2, L/2-(.25 if (i+h) % 3 == 0 else 0), 0, 0, seed=i*7+h*3+2, hmax=.3)
                group(g.objs, (sx-.02, (a+c)/2, z+.001), (0, 0, pi/2))
    put(gltf(khr('ScatteringSkull'), 'skull', .19), (sx+.02, 1.32, .1+3*.385), pi/2+.4)
    # right: a bed for the few hours of sleep, a white coat on its hook, a clock
    bed(1.62, .35); coat((W-.17, 1.32, 2.02), -pi/2+.25); box(.02, .5, .07, (W-.01, 1.3, 2.04), dk, r=.005); [tube([(W-.02, y, 2.07), (W-.075, y, 2.06), (W-.085, y, 2.1)], .006, b) for y in (1.14, 1.3, 1.46)]
    clock((W-.02, .45, 2.2), -pi/2); fan((0, .72, H), .30, .62)
    # rug under the chair
    rug = rugmat(); r_ = grid(2.1, 1.5, 160, 120, lambda x, y: .012+.004*fbm(x*3, y*3, 1)+.006*max(0, fbm(x*1.2, y*1.2, 4)), rug, (0, .15, 0)); solid(r_, .01, -1)
    # outside: lawn, trees in evening haze, the old college dome far away
    grid(500, 500, 1, 1, lambda x, y: -7, mat('ground', col='#55562d', rough=1), (0, 260, 0))
    lm = leafmat('#3c5c20', '#7c9a34', 'nleaf'); tA = tree('tA', 'Oak Large', 11, 11, lm, (.15, .05), 14, .7, dens=2); tB = tree('tB', 'Ash Large', 4, 12, lm, (.14, .045), 14, .7, 'oak', 2); from o import palm; tC = tree('tC', 'Oak Medium', 31, 10, lm, (.16, .06), 14, .7, 'oak', 5); tD = tree('tD', 'Ash Medium', 17, 13, lm, (.13, .05), 14, .7, 'oak', 5)
    for x, y, s, r, t in [(-7.5, 24, .82, 0, tA), (8.2, 27, .86, 2, tB), (-15, 44, 1.0, 1, tD), (16, 50, .95, 3, tA), (-5.5, 70, 1.05, 2.2, tC), (27, 74, 1.1, 1, tB), (-30, 70, 1.1, 0, tA), (8, 92, 1.0, 4, tD), (-17, 110, 1, 5, tA), (20, 120, 1, 2, tB), (2.6, 58, .9, 1, tC), (-1.5, 95, 1.0, 1, palm(2, 13)), (4.6, 84, 1, 3, palm(1, 14)), (-11, 90, 1, 5, palm(3, 12))]: put(t, (x, y, -7), r, s)
    block((52, 150, -7), 40, 23, 1, .2); block((-46, 160, -7), 38, 20, 3, .2)
    for y, a_ in ((34, .1), (60, .2), (90, .25), (150, .4), (260, .5)): haze(y, '#ffcf95', a_, 34)
    n, bg, t = k.sky(9, SUN, .16, 1.0, 3.0, 1.2); sun(39, SUN, 15, '#ffc488', .8); portal((0, Y1+.02, 1.75), (0, 0, 1.75), (2.8, 1.75))
    # light inside: the lamp, and warm light from the corridor behind the camera
    area((.6, -3.2, 2.3), (0, .8, 1.0), (2.4, 1.6), 62, '#ffe6c8'); point((W-.6, -.9, 2.6), 5, '#ffd3a0', .15)
    camera((.12, -2.25, 1.38), (.02, 1.4, 1.30), 66, fstop=6.3, focus=(0, 1.1, .9))
def rugmat():   # a hand-knotted dhurrie: worn field, small repeating motif, faded unevenly
    def f(n, b):
        o = n.obj(); s = n('ShaderNodeSeparateXYZ', {0: o}); w1 = n.math('MULTIPLY', n.math('SUBTRACT', n.noise(3.2, 3, .55, o), .5), .035); w2 = n.math('MULTIPLY', n.math('SUBTRACT', n.noise(3.2, 3, .55, n.map(o, loc=(5, 9, 0))), .5), .035); X = n.math('MULTIPLY', n.math('ADD', s.outputs[0], w1), 1/.21); Y = n.math('MULTIPLY', n.math('ADD', s.outputs[1], w2), 1/.21); fx = n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', X), .5)); fy = n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', Y), .5)); d = n.math('ADD', fx, fy); c = n.ramp(d, (0, '#d6b981'), (.09, '#7c2f25'), (.14, '#23333d'), (.24, '#8a392b'), (.40, '#c9a468'), (.43, '#7d3025'), (.7, '#6f2a21'), mode='CONSTANT'); ax = n.math('SUBTRACT', 1.05, n.math('ABSOLUTE', n.math('ADD', s.outputs[0], n.math('MULTIPLY', w1, .25)))); ay = n.math('SUBTRACT', .75, n.math('ABSOLUTE', n.math('ADD', s.outputs[1], n.math('MULTIPLY', w2, .25)))); e = n.math('MINIMUM', ax, ay); c = n.mix(n.ramp(e, (0, 1), (.105, 1), (.108, 0)), c, n.ramp(e, (0, '#5d231b'), (.012, '#c9ac74'), (.052, '#5d231b'), (.066, '#23333d'), (.090, '#c9ac74'), (.102, '#5d231b'), mode='CONSTANT'))
        wear = n.ramp(n.noise(1.5, 7, .7, o), (.38, .1), (.72, .85)); c = n.mix(n.math('MULTIPLY', wear, .75), c, '#9c8468'); c = n.mix(n.ramp(n.noise(9, 4, .7, n.map(o, (1, 7, 1))), (.4, 0), (.7, .3)), c, '#4b2a20'); kn = n('ShaderNodeTexVoronoi', {'Vector': n.map(o, (1, .7, 1)), 'Scale': 330}).outputs['Distance']; n.set(b, 'Base Color', n.mix(n.math('MULTIPLY', kn, .6), c, '#241410', 'MULTIPLY')); n.set(b, 'Sheen Weight', .4); n.set(b, 'Normal', n.bump(n.math('SUBTRACT', n.noise(70, 3, .6, o), kn), .004, 1))
    return mat('rugmat', f, rough=.95)
def plaster():
    def f(n, b): p = n.pos(); a = n.noise(1.3, 6, .6, p); n.set(b, 'Base Color', n.mix(n.ramp(a, (.35, 0), (.75, .35)), '#e3e1da', '#b9b3a6')); n.set(b, 'Normal', n.bump(n.math('ADD', n.noise(2.2, 4, .6, p), n.math('MULTIPLY', n.noise(38, 3, .6, p), .12)), .012, .5))
    return mat('ceilplaster', f, rough=.85)
def cornice(W, Y0, Y1, H, m):
    pr = [(0, 0), (.14, 0), (.14, .018), (.12, .024), (.105, .05), (.07, .08), (.035, .10), (.028, .13), (0, .13)]
    for (x0, x1, fx) in ((-W, W, 1),): V = [(x, Y1-a, H-b) for x in (x0, x1) for a, b in pr]; L = len(pr); mesh('corn', V, [(i, i+1, i+1+L, i+L) for i in range(L-1)], m)
    for s in (-1, 1): V = [(s*(W-a), y, H-b-.0008) for y in (Y0, Y1) for a, b in pr]; L = len(pr); mesh('corn', V, [(i, i+1, i+1+L, i+L) for i in range(L-1)], m)
def chair():
    m = leather('#3b2417'); w = wood('#6b3f22', '#3f2312', '#8d5a32', 'chairw', 2, .35); wa = wood('#6b3f22', '#3f2312', '#8d5a32', 'chairw0', 0, .35)
    seat = cushion(.46, .45, .085, (0, 0, .455), m, e=.22, wrinkle=.004, pinch=.02); box(.45, .44, .035, (0, 0, .405), wa, r=.008)
    for sx in (-1, 1):
        tube([(sx*.2, -.19, .41), (sx*.215, -.21, .2), (sx*.225, -.225, 0)], .017, w, radii=lambda t: 1-.35*t); tube([(sx*.215, .275, 0), (sx*.205, .235, .22), (sx*.2, .215, .44), (sx*.2, .24, .7), (sx*.19, .3, .93)], .018, w, radii=lambda t: .7+.3*sin(pi*t)); tube([(sx*.205, .235, .66), (sx*.245, .08, .672), (sx*.245, -.1, .66), (sx*.225, -.165, .645)], .015, wa); tube([(sx*.225, -.15, .645), (sx*.21, -.17, .42)], .012, w)
    P = [(x, .30+.03*(1-(x/.2)**2)*-1+.0, 0) for x in (-.19, 0, .19)]
    for z, y in ((.90, .29), (.70, .243)): tube([(-.19, y, z), (0, y+.035, z), (.19, y, z)], .017 if z > .8 else .012, wa)
    cushion(.36, .24, .05, (0, .285, .8), m, (pi/2+.24, 0, 0), e=.2, wrinkle=.003, pinch=.02)
def bed(cx, cy):
    W = 2.35; m = metal('#5b5f60', .4, 'bedpaint'); x0, x1 = W-.98, W-.06; y0, y1 = -1.25, .82; fr = blackmetal()
    for x in (x0+.02, x1-.02):
        for y in (y0, y1): cyl(.017, .95 if y == y1 else .7, (x, y, 0), fr); ball(.02, (x, y, .96 if y == y1 else .71), brass())
    for y, zs in ((y1, (.92, .62)), (y0, (.67, .42))):
        for z in zs: tube([(x0+.02, y, z), (x1-.02, y, z)], .013, fr, fine=0)
        for i in range(6): X = x0+.02+(x1-x0-.04)*(i+1)/7; cyl(.007, zs[0]-zs[1], (X, y, zs[1]), fr)
    box(x1-x0, y1-y0, .05, ((x0+x1)/2, (y0+y1)/2, .33), fr, r=.006); w, d = x1-x0-.02, y1-y0-.04; c = ((x0+x1)/2, (y0+y1)/2)
    sh = fabric('#e6dfd0', 'sheetc', 420, .9, sheen=.15); cushion(w, d, .2, (*c, .475), sh, e=.13, wrinkle=.006, n=70, pinch=.0)
    bl = fabric('#7d3b2c', 'blanket', 150, .95, col2='#3e1a14', sheen=.7, stripes=('#d3b27a', .0, .9)); 
    def f(x, y):   # wool blanket, folded back, falling over the near side
        X = x+.02; e = -(w/2)-.01; lift = .012*fbm(x*3, y*2.2, 7, 5)+.010*fbm(x*8, y*6, 3); fold = .045*math.exp(-((y-.45)/.05)**2)
        if X < e: over = e-X; return Vector((e-.018-.02*sin(y*9+fbm(y*3, 0, 2)*3)*min(1, over*5)-min(.02, over*.2), y, .592-over+lift*.3))
        return Vector((X, y, .592+lift+fold))
    o = grid(w+.52, 1.35, 110, 130, lambda x, y: f(x-.24, y), bl); o.location = (c[0], c[1]-.36, 0); solid(o, .008, 1)
    cushion(.68, .42, .16, (c[0], y1-.27, .66), sh, (.18, 0, .04), 3, .36, .02, 60)
    b = book(9, .036, .235, .17); put(b, (c[0]-.18, c[1]+.18, .632), (pi/2, pi/2, .5))
def clock(loc, rot):
    with since() as g:
        lathe([(0, 0), (.145, 0), (.155, .012), (.152, .034), (.14, .036), (.136, .024), (0, .022)], m=plastic('#23211e', .3, 'clockrim', .3), seg=96); cyl(.137, .001, (0, 0, .0225), mat('dial', col='#efe6d2', rough=.5), bev=0); k_ = mat('ink', col='#1c1a18', rough=.5)
        for i in range(60): a = i*pi/30; L = .016 if i % 5 == 0 else .006; r = .124; box(.004 if i % 5 == 0 else .0016, L, .0006, (r*sin(a), r*cos(a), .0236), k_, r=0, rot=(0, 0, -a))
        for a, L, w in ((-.55, .075, .0075), (2.6, .108, .005)): 
            with since() as h: extrude([(-w/2, -.018), (w/2, -.018), (w*.3, L), (-w*.3, L)], .0012, (0, 0, 0), k_, r=.0004)
            group(h.objs, (0, 0, .0245), (0, 0, -a))
        cyl(.006, .004, (0, 0, .024), brass()); lathe([(0, .036), (.139, .034)], m=glass(name='clockglass', thin=True))
    return group(g.objs, loc, (pi/2, 0, rot))
def bay(kind, lit, tone):   # one window bay of a flat block: wall, frame, sill, sometimes a balcony, washing, a cooler
    def fn():
        wl = paint(tone, .85); w, h = 3.2, 3.3; fr = plastic('#d9d3c4', .5); dk = mat('winin%d' % lit, col='#20262a', rough=.12, Emission_Color='#ffc680', Emission_Strength=[0, 1.5, .7][lit]); ww, wh, z = (1.5, 1.35, .95) if kind != 1 else (1.9, 2.2, .1)
        for bx in ((-(w+ww)/4, (w-ww)/2, 0, h), ((w+ww)/4, (w-ww)/2, 0, h), (0, ww, 0, z), (0, ww, z+wh, h-z-wh)): box(bx[1], .3, bx[3], (bx[0], .15, bx[2]), wl, r=0)
        quad(ww, wh, (0, .24, z+wh/2), dk); [box(.06, .08, wh, (x, .18, z), fr, r=0) for x in (-ww/2+.03, 0, ww/2-.03)]; box(ww, .08, .06, (0, .18, z+wh-.06), fr, r=0); box(ww+.3, .35, .08, (0, -.05, z-.08), fr, r=0); box(ww+.5, .55, .09, (0, -.2, z+wh+.12), wl, r=0); box(w, .36, .16, (0, .12, h-.16), paint('#b9ad98', .9), r=0)
        if kind == 1: box(w-.3, 1.2, .14, (0, -.6, -.02), wl, r=0); [cyl(.02, .95, (-w/2+.2+i*.2, -1.16, .1), blackmetal(), seg=6, bev=0) for i in range(15)]; box(w-.3, .06, .06, (0, -1.16, 1.02), fr, r=0); [quad(.5, .75, (-.8+i*.55, -1.0, 1.25), plastic(c, .9), (pi/2, 0, .1)) for i, c in enumerate(('#c8543c', '#e6d9b8', '#5d86a0')[:lit+1])]
        if kind == 2: box(.8, .35, .55, (.9, -.18, .15), plastic('#d5d3ca', .6), r=.02); cyl(.2, .02, (.8, -.355, .42), blackmetal(), rot=(pi/2, 0, 0), seg=24, bev=0)
    return asset(f'bay{kind}{lit}{tone}', fn)
def block(loc, w, h, seed=1, lit=.4):   # a block of flats or wards, floor by floor
    r = random.Random(seed); tone = ['#cbb99b', '#d8cbb2', '#b9a58a', '#c7b7a3'][seed % 4]; nx, nz = max(3, int(w/3.2)), max(3, int(h/3.3)); kinds = [r.choice((0, 0, 1, 2)) for _ in range(nx)]; W = nx*3.2; d = 12
    for j in range(nz):
        for i in range(nx): put(bay(kinds[i], (0 if r.random() > lit else r.choice((1, 2))), tone), (loc[0]-W/2+3.2*(i+.5), loc[1], loc[2]+j*3.3))
    m = paint(tone, .85); H = nz*3.3; box(W-.02, d, H, (loc[0], loc[1]+.32+d/2, loc[2]), m, r=0); box(W+.4, d+.6, .25, (loc[0], loc[1]+d/2, loc[2]+H), m, r=0); [box(W+.4, .2, .9, (loc[0], loc[1]+y, loc[2]+H+.2), m, r=0) for y in (-.2, d+.2)]; box(5, 5, 3, (loc[0]+r.uniform(-W/4, W/4), loc[1]+5, loc[2]+H), m, r=0)
    for i in range(3): X = loc[0]+r.uniform(-W/2+2, W/2-2); lathe([(0, 0), (.9, 0), (.95, .1), (.95, 1.5), (.4, 1.9), (0, 1.95)], (X, loc[1]+2.5, loc[2]+H+1.0), plastic('#202224' if i else '#3f6f94', .5), seg=32); box(2, 2, .8, (X, loc[1]+2.5, loc[2]+H+.2), m, r=0)
    cyl(.04, 5, (loc[0]-W/4, loc[1]+3, loc[2]+H+.2), blackmetal(), seg=8, bev=0)
def overchair(loc, rot=0):   # a white coat thrown over the back of the chair, a stethoscope on top
    with since() as g:
        m = fabric('#f1eee6', 'coatcloth', 520, .88, sheen=.2)
        def f(x, y):   # y runs over the back: behind (+) hangs long, front (-) hangs short
            s = y*1.25+.10; X = x*.54*(1+.12*abs(s)); fo = .016*sin(x*19+2.2*fbm(x*2, s*1.4, 2))*min(1, abs(s)*3.2)+.012*fbm(x*6, s*5, 4, 5); top = .955+.012*cos(x*5)
            if s > .035: return Vector((X, .335+.03*(s-.035)+fo*1.1+.012, top-(s-.035)-.02*sin(x*7)*(s > .5)))
            if s < -.035: return Vector((X, .235-.06*min(1, -s*1.4)-fo-.012, top-(-s-.035)))
            return Vector((X, .285+s*1.45, top+.02*cos(s/.035*pi/2)))
        solid(grid(1, 1, 90, 120, f, m), .004, 0)
        for s in (-1, 1): q = spline([(s*.24, .31, .95), (s*.30, .345, .80), (s*.315, .36, .58), (s*.295, .37, .40)], 14); V, F, UV = [], [], []; [(V.append(p+Vector(((.052-.012*j/42)*cos(2*pi*i/32)*(1+.09*sin(4*pi*i/16+j*.5)), .030*sin(2*pi*i/32)*(1+.1*sin(j*.7)), 0))), UV.append((i*.01, j*.014))) for j, p in enumerate(q) for i in range(33)]; [F.append((j*33+i, j*33+i+1, j*33+i+34, j*33+i+33)) for j in range(len(q)-1) for i in range(32)]; solid(mesh('slv', V, F, m, UV, True), .003, 0)
        pk = grid(.13, .15, 8, 8, lambda x, y: .004*cos(x*14), m); tf(pk, (.13, .375, .56), (pi/2, 0, pi)); 
    return group(g.objs, loc, (0, 0, rot))
if __name__ == '__main__': main('duty', build, near=1.6, far=40)
