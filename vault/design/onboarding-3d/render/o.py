# Outdoors: ground, grass, palms, water, tiled roofs, the auto
from p import *; import k, tex
def earth(col='#a88460', col2='#7f6244', name='earth', rough=.95, wet=None):
    def f(n, b):
        p = n.pos(); a = n.noise(.35, 7, .65, p, .5); g = n.noise(24, 7, .75, p); peb = n('ShaderNodeTexVoronoi', {'Vector': p, 'Scale': 26}); c = n.mix(n.ramp(a, (.3, 0), (.7, 1)), col, col2); c = n.mix(n.math('MULTIPLY', g, .7), c, '#8a7558', 'MULTIPLY'); sm = n.math('LESS_THAN', peb.outputs[0], n.math('MULTIPLY', n('ShaderNodeSeparateColor', {0: peb.outputs['Color']}).outputs[0], .16)); c = n.mix(n.math('MULTIPLY', sm, .55), c, '#a08b70')
        r = rough
        if wet: z = n('ShaderNodeSeparateXYZ', {0: p}).outputs[2]; w = n('ShaderNodeMapRange', {0: n.math('ADD', z, n.math('MULTIPLY', n.math('SUBTRACT', g, .5), .03)), 1: wet, 2: wet+.09, 3: 1, 4: 0}).outputs[0]; c = n.mix(n.math('MULTIPLY', w, .75), c, '#4b3724', 'MULTIPLY'); r = n.math('SUBTRACT', rough, n.math('MULTIPLY', w, .55))
        n.set(b, 'Base Color', c); n.set(b, 'Roughness', r); n.set(b, 'Normal', n.bump(n.math('ADD', n.math('ADD', g, n.math('MULTIPLY', sm, .5)), n.noise(4, 6, .7, p)), .02, .7))
    return mat(name, f)
def lawnmat(): return mat('lawnbase', lambda n, b: n.set(b, 'Base Color', n.mix(n.noise(3, 6, .7, n.pos()), '#3d4f1c', '#5f6a2a')), rough=1)
def tuft(seed=1, n=26, h=.16, col='#5d7a26', col2='#93a443', spread=.07, w=.0045):   # a clump of grass, every blade bent its own way
    def fn():
        r = random.Random(seed); V, F = [], []
        for i in range(n):
            a = r.uniform(0, 6.28); d = r.uniform(0, spread); H = h*r.uniform(.45, 1.15); lean = r.uniform(.1, .75)*H; t = r.uniform(-.6, .6)+a; b = Vector((d*cos(a), d*sin(a), 0)); s = Vector((-sin(t), cos(t), 0))*w*r.uniform(.7, 1.4); q = len(V)
            for j in range(4): u = j/3; c = b+Vector((cos(t)*lean*u*u, sin(t)*lean*u*u, H*(u-.18*u*u*lean/H))); V += [c-s*(1-u*.92), c+s*(1-u*.92)]
            for j in range(3): F.append((q+2*j, q+2*j+1, q+2*j+3, q+2*j+2))
        mesh('tuft', V, F, leafmat(col, col2, 'grass'+col, .55), None, True).pass_index = 8
    return asset(f'tuft{seed}{col}{h}{n}', fn)
def turf(area_, n, h=.13, seed=0, col='#5d7a26', col2='#93a443', z=None, keep=None, sc=(.6, 1.35)):   # thousands of clumps over an area (x0, y0, x1, y1)
    r = random.Random(seed); P = [[], [], []]
    while sum(map(len, P)) < n:
        x, y = r.uniform(area_[0], area_[2]), r.uniform(area_[1], area_[3])
        if keep and not keep(x, y): 
            n -= .2; continue
        P[r.randrange(3)].append((x, y, z(x, y) if z else 0))
    for i in range(3): points(f'turf{seed}{i}', P[i], tuft(i+1, 26, h, col, col2), sc, .12, i+seed)
def water(w, d, loc, name='water', col='#1b1710', wave=.004, scale=5, rough=.015, seg=1, clear=0):   # dark, still water: a mirror at a low angle, with a slow swell and fine wind marks
    def f(n, b):
        p = n.pos(); h = n.math('ADD', n.noise(scale, 3, .55, n.map(p, (1, 2.6, 1)), .4), n.math('MULTIPLY', n.noise(scale*5, 2, .5, n.map(p, (1, 2, 1))), .22)); nm = n.bump(h, wave, .5); out = next(x for x in n.n if x.type == 'OUTPUT_MATERIAL'); gl = n('ShaderNodeBsdfGlossy', {'Roughness': rough, 'Normal': nm}); df = n('ShaderNodeBsdfDiffuse', {'Color': col}); fr = n('ShaderNodeFresnel', {'IOR': 1.36, 'Normal': nm}); f_ = n.math('ADD', n.math('MULTIPLY', fr, 1.15), .06, clamp=True); mx = n('ShaderNodeMixShader', {0: f_}); n.l.new(df.outputs[0], mx.inputs[1]); n.l.new(gl.outputs[0], mx.inputs[2]); n.l.new(mx.outputs[0], out.inputs[0])
    o = grid(w, d, seg, seg, lambda x, y: 0, mat(name, f, col=col, rough=rough), loc); o.pass_index = 7; return o
def palm(seed=1, h=9, fronds=24):
    def fn():
        r = random.Random(seed); lean = r.uniform(.6, 1.4); az = r.uniform(0, 6.28); P = [(cos(az)*lean*t**1.8, sin(az)*lean*t**1.8, h*t) for t in (0, .2, .45, .7, 1)]
        def bk(n, b): o = n.obj(); z = n('ShaderNodeSeparateXYZ', {0: o}).outputs[2]; w = n('ShaderNodeTexWave', {'Vector': o, 'Scale': 2.2, 'Distortion': 2.5, 'Detail': 3}, bands_direction='Z').outputs[0]; n.set(b, 'Base Color', n.mix(w, '#6b5c4b', '#9c8b76')); n.set(b, 'Normal', n.bump(n.math('ADD', w, n.noise(20, 5, .7, o)), .02, .8))
        tube(P, .16, mat('palmbark', bk, rough=.95), fine=10, seg=16, radii=lambda t: 1.15-.45*t+.5*math.exp(-t*14)); top = Vector(P[-1]); lm = leafmat('#4a6a22', '#8b9c3d', 'palmleaf', .33); V, F = [], []; st = plastic('#8a8a3e', .5, 'palmstem')
        for i in range(fronds):
            a = i*2.399+r.uniform(-.2, .2); up = 1.15-1.75*(i/fronds)+r.uniform(-.1, .1); L = r.uniform(2.7, 3.5); Q = []; p = top.copy(); d = Vector((cos(a)*cos(up), sin(a)*cos(up), sin(up)))
            for j in range(23): Q.append(p.copy()); p = p+d*(L/22); d = (d+Vector((0, 0, -.058-.03*(j/22)))).normalized()
            tube(Q, .022, st, fine=0, seg=4, radii=lambda t: 1-.85*t); side = Vector((-sin(a), cos(a), 0))
            for j in range(2, 23):
                for sub_ in (0, .33, .66):
                    if j == 22 and sub_: continue
                    c = Q[j]+(Q[min(22, j+1)]-Q[j])*sub_; ax = (Q[min(22, j+1)]-Q[j-1]).normalized(); t = (j+sub_)/22; ll = .78*sin(pi*min(1, t*.86+.13))**.6*r.uniform(.85, 1.08)
                    for s in (1, -1):
                        dr = (side*s*.86+ax*.55+Vector((0, 0, -.22-.3*r.random()))).normalized(); w = ax*.019; q = len(V); V += [c-w, c+w, c+dr*ll*.55-w*.95+Vector((0, 0, -.02)), c+dr*ll*.55+w*.95+Vector((0, 0, -.02)), c+dr*ll+Vector((0, 0, -.13*ll-.05))]; F += [(q, q+1, q+3, q+2), (q+2, q+3, q+4)]
        o = mesh('fronds', V, F, lm, None, False); o.pass_index = 8
        for i in range(8): a = i*.8; ball(.13, top+Vector((.24*cos(a), .24*sin(a), -.22-.1*(i % 3))), plastic('#7d8a35', .4, 'coconut'), (1, 1, 1.2), 20)
    return asset(f'palm{seed}{h}', fn)
def tileroof(w, run, rise, loc, rot=0, m=None, over=.0):   # clay pan tiles: rolls across, steps down the slope, small slips so no row is perfect
    L = sqrt(run*run+rise*rise); pit = atan2(rise, run); r = random.Random(3); nx, ny = int(w/.0175), int(L/.33)*6
    def cm(n, b): p = n.obj(); c = n('ShaderNodeTexBrick', {'Vector': p, 'Scale': 1, 'Mortar Size': .0, 'Brick Width': .21, 'Row Height': .33, 'Color1': (0, 0, 0, 1), 'Color2': (1, 1, 1, 1)}, offset=0).outputs[0]; q = n('ShaderNodeSeparateColor', {0: c}).outputs[0]; g = n.noise(1.2, 7, .7, p); k_ = n.mix(q, '#a4492b', '#c56a42'); k_ = n.mix(n.ramp(g, (.42, 0), (.72, .75)), k_, '#4e362a'); n.set(b, 'Base Color', n.mix(n.math('MULTIPLY', n.noise(40, 4, .7, p), .4), k_, '#6a4030', 'MULTIPLY')); n.set(b, 'Normal', n.bump(n.noise(60, 4, .7, p), .003, .5))
    jit = {}
    def f(x, y):
        s = (y+L/2); row = min(int(s/.33), int(L/.33)); t = s/.33-row; col = int((x+w/2)/.21); j = jit.setdefault((col, row), (r.uniform(-.004, .004), r.uniform(-.006, .006))); u = ((x+w/2) % .21)/.21; roll = .032*max(0, sin(u*pi*2-.4))**.8 if .06 < u < .56 else -.004*sin((u-.5)*pi*2); return roll+.022*(1-t)+j[0]+j[1]*(u-.5)
    o = grid(w, L, nx, ny, f, m or mat('clay', cm, rough=.85)); solid(o, .014, -1); o.data.set_sharp_from_angle(angle=.9); return tf(o, loc, (pit, 0, rot))
def cast(obj): return obj
def handpump(loc, rot=0):   # the village hand pump
    with since() as g:
        m = metal('#6f8791', .5, 'pumpiron'); cyl(.5, .06, (0, 0, 0), stone('#a9a296', '#8d8679', 'concrete', .9), bev=.01); cyl(.075, .78, (0, 0, .06), m); lathe([(0, 0), (.13, 0), (.13, .02), (.075, .03), (.075, .10), (.13, .11), (.13, .13), (0, .13)], (0, 0, .62), m); box(.2, .24, .3, (0, 0, .75), m, r=.02); tube([(0, -.1, .72), (0, -.3, .72), (0, -.38, .66), (0, -.39, .58)], .028, m); tube([(0, .1, .98), (0, -.1, 1.02), (0, .5, 1.0), (0, 1.05, .82)][1:], .017, m); cyl(.03, .3, (-.15, 0, .95), m, rot=(0, pi/2, 0))
        for i in range(6): a = i*pi/3; cyl(.012, .05, (.105*cos(a), .105*sin(a), .715), m)
    return group(g.objs, loc, (0, 0, rot))
def loftU(zs, wf, yf, yb, p=.75, n=48, skip=None, t0=-pi/2, t1=pi/2):   # a curved shell wrapped round the front: plan outline at each height
    V, F, UV = [], [], []
    for j, z in enumerate(zs):
        for i in range(n+1): a = t0+(t1-t0)*i/n; s, c = sin(a), max(0, cos(a)); x = wf(z)*(abs(s)**p)*(1 if s >= 0 else -1); y = yb(z)+(yf(z)-yb(z))*c**p; V.append((x, y, z)); UV.append((i/n, z))
    for j in range(len(zs)-1):
        for i in range(n):
            a = j*(n+1)+i; q = (a, a+1, a+n+2, a+n+1); m_ = sum((Vector(V[k_]) for k_ in q), Vector())/4
            if skip and skip(m_): continue
            F.append(q)
    return V, F, UV
def auto(paint1='#e2a51a', canopy='#d9a01f'):   # the three-wheeler, to its real size: 2.63 long, 1.30 wide, 1.71 high; the nose faces -Y
    def fn():
        body = mat('autopaint', lambda n, b: (n.set(b, 'Base Color', n.mix(n.math('MULTIPLY', n.noise(3, 7, .7, n.obj()), .35), paint1, '#9a7a2a', 'MULTIPLY')), n.set(b, 'Roughness', n.math('ADD', .24, n.math('MULTIPLY', n.noise(7, 6, .7, n.obj()), .3))), n.set(b, 'Coat Weight', .5), n.set(b, 'Coat Roughness', .12), n.set(b, 'Normal', n.bump(n.noise(3, 2, .5, n.obj()), .002, .15))))
        green = plastic('#1f6b3f', .3, 'autogreen', .5); blk = plastic('#18191b', .55, 'autoblack'); dk_ = plastic('#0d0e10', .22, 'autobody', .7, .0001); rub = rubber(); ch = chrome(); vin = leather(canopy, 'canopy', .5); seatm = leather('#6d1f1c', 'autoseat', .42); lens = glass('#fff6e6', .02, 'lens'); dark = mat('dark', col='#0a0a0b', rough=.9)
        ease_ = lambda t: t*t*(3-2*t); lerp = lambda a, b, t: a+(b-a)*t
        def wheel(x, y, w=.105):
            with since() as g:
                R = .205; lathe([(.105, -w/2+.012), (.12, -w/2+.004), (.16, -w/2), (.185, -w/2+.008), (.2, -w/2+.022), (R, -w/2+.04), (R, w/2-.04), (.2, w/2-.022), (.185, w/2-.008), (.16, w/2), (.12, w/2-.004), (.105, w/2-.012)], m=rub, seg=80)
                for i in range(40): a = i*pi/20; 
                for i in range(44):
                    a = i*2*pi/44
                    for s in (-1, 1): box(.009, .012, .032, (cos(a)*(R-.001), sin(a)*(R-.001), s*.017), rub, r=.002, rot=(s*.5, 0, a), base=False, seg=1)
                rim = metal('#cfd2d3', .32, 'rim'); lathe([(.106, -w/2+.012), (.1, -w/2+.02), (.094, -.01), (.07, .012), (.05, .016), (.034, .03), (.0, .032)], m=rim, seg=64); lathe([(.106, w/2-.012), (.098, w/2-.02), (.094, .02)], m=rim, seg=64); [cyl(.006, .012, (.052*cos(a), .052*sin(a), .012), ch) for a in (0, 1.57, 3.14, 4.71)]
            group(g.objs, (x, y, R), (0, pi/2 if x >= 0 else -pi/2, 0))
        wheel(0, -.98, .1); wheel(.56, .98); wheel(-.56, .98)
        # front: mudguard, fork, nose
        V, F = [], []
        for j in range(25):
            a = radians(-28+j*8.2); 
            for i in range(13): t = i/12*2-1; R = .262-.035*abs(t)**3; V.append((t*.088, -.98-cos(a)*R, .205+sin(a)*R))
        for j in range(24):
            for i in range(12): a = j*13+i; F.append((a, a+1, a+14, a+13))
        solid(mesh('guard', V, F, dk_, None, True), .003); [tube([(s*.075, -.98, .205), (s*.078, -.93, .42), (s*.05, -.88, .6)], .017, blk) for s in (-1, 1)]
        sm = lambda t: ease_(max(0, min(1, t))); wf = lambda z: lerp(.50, .605, sm((z-.31)/.34))-.028*sm((z-1.0)/.55); yf = lambda z: -1.045+.035*(1-sm((z-.31)/.3))-.0*z+.155*max(0, (z-.92)/.65)**1.15; yb = lambda z: -.66
        wind = lambda x, z: (abs(x)/.515)**7+(abs(z-1.265)/.235)**7 < 1; arch = lambda x, z: (abs(x)/.17)**2.6+((z-.30)/.30)**2.6 < 1; H0, H1, H2 = .31, .925, 1.60
        def front(z0, z1, n, m, off=0, keep=None, th=.004):
            V, F, UV = loftU([z0+(z1-z0)*i/n for i in range(n+1)], lambda z: wf(z)+off, lambda z: yf(z)-off, yb, .30, 160, lambda c: (c.y < -.8 and (wind(c.x, c.z) or arch(c.x, c.z))) or (keep and not keep(c))); return solid(mesh('front', V, F, m, UV, True), th)
        front(H0, H1, 80, dk_); front(H1+.012, H2, 90, body); V, F, UV = loftU([H1-.012, H1, H1+.012, H1+.022], lambda z: wf(z)+.005, lambda z: yf(z)-.006, yb, .30, 120); solid(mesh('beltline', V, F, metal('#d6d8da', .2, 'trim'), UV, True), .003)
        P_ = lambda x, z, o=0: Vector((x, yf(z)+(yb(z)-yf(z))*(1-max(0, 1-min(1, abs(x)/wf(z))**(1/.30*1.0)**1)**.30)-o, z)) if False else Vector((x, yb(z)+(yf(z)-yb(z))*max(0, cos(math.asin(min(1, (abs(x)/wf(z))**(1/.30)))))**.30-o, z))
        out_ = [(cos(t)*abs(cos(t))**(2/7-1)*.515, 1.265+sin(t)*abs(sin(t))**(2/7-1)*.235) for t in [i*2*pi/96+.001 for i in range(96)]]; tube([P_(x, z, .003) for x, z in out_], .017, rub, closed=True, fine=0); tube([P_(x, z, -.004) for x, z in out_], .021, rub, closed=True, fine=0)
        V, F = [], []
        for j in range(17):
            for i in range(33): x, z = (i/16-1)*.515, 1.265+(j/8-1)*.235; V.append(P_(x, z, -.012))
        for j in range(16):
            for i in range(32): a = j*33+i; F.append((a, a+1, a+34, a+33))
        w_ = mesh('pane', V, F, glass('#eef6f3', .0, 'pane', thin=True), None, True); w_.name = 'pane'
        # the grey face panel with two round lamps, vents below the badge, the leg shields bulging at each side
        face = plastic('#26282b', .5, 'autoface')
        def panel(poly, off, m, n=56):   # any outline on the front, lifted off it
            xs_, zs_ = [q[0] for q in poly], [q[1] for q in poly]; x0, x1, z0, z1 = min(xs_), max(xs_), min(zs_), max(zs_)
            def ins(x, z):
                c = False; j = len(poly)-1
                for i in range(len(poly)):
                    (xa, za), (xb, zb) = poly[i], poly[j]
                    if (za > z) != (zb > z) and x < (xb-xa)*(z-za)/(zb-za)+xa: c = not c
                    j = i
                return c
            bmv = {}; V, F = [], []
            for j in range(n):
                for i in range(n):
                    q = [(x0+(x1-x0)*(i+a)/n, z0+(z1-z0)*(j+b_)/n) for a, b_ in ((0, 0), (1, 0), (1, 1), (0, 1))]
                    if not ins(sum(p_[0] for p_ in q)/4, sum(p_[1] for p_ in q)/4): continue
                    ids = []
                    for (x, z), kk in zip(q, ((i, j), (i+1, j), (i+1, j+1), (i, j+1))):
                        if kk not in bmv: bmv[kk] = len(V); V.append(P_(x, z, off))
                        ids.append(bmv[kk])
                    F.append(ids)
            return bevel(solid(mesh('panel', V, F, m, None, True), .016, 1 if False else -1), .004, 2)
        for s in (-1, 1): panel([(s*.60, .90), (s*.17, .90), (s*.17, .72), (s*.24, .67), (s*.60, .70)], .017, face)
        panel([(-.18, .905), (.18, .905), (.20, .70), (.13, .575), (-.13, .575), (-.20, .70)], .026, face); [box(.13, .006, .009, P_(0, .635+i*.022, .028), blk, r=.002) for i in range(4)]; box(.085, .008, .05, P_(0, .775, .032), ch, r=.012)
        for s in (-1, 1):
            c = P_(s*.385, .805, .026); lathe([(.078, -.05), (.082, 0), (.079, .012), (.07, .013), (.068, 0), (.05, -.022), (0, -.034)], c, mat('reflector', col='#e6e9ea', rough=.28, Metallic=.45), rot=(pi/2, 0, s*.10)); lathe([(0, .016), (.04, .013), (.069, .004), (.069, -.002), (0, .001)], c, lens, rot=(pi/2, 0, s*.10)); cyl(.0075, .018, c+Vector((0, .004, 0)), metal('#74787a', .45, 'bulbcap'), rot=(pi/2, 0, 0)); [box(.0012, .003, .118*sqrt(max(.05, 1-(x_/.066)**2)), c+Vector((x_, -.009, -.059*sqrt(max(.05, 1-(x_/.066)**2)))), glass('#f4f7f6', .12, 'flute', thin=True), r=.0004) for x_ in [-.054+i_*.012 for i_ in range(10)]]
            box(.15, .022, .05, P_(s*.46, .975, .004), plastic('#e07a12', .15, 'amberlens', .6), r=.01, rot=(0, 0, s*.16)); tube([P_(s*x, z, .008) for x, z in ((.22, .60), (.24, .52), (.27, .42), (.29, .345))], .011, dk_); tube([P_(s*x, z, .008) for x, z in ((.55, .64), (.545, .5), (.50, .37))], .008, dk_); tube([P_(s*.575, 1.12, 0), (s*.64, -.99, 1.13), (s*.70, -1.03, 1.20)], .009, blk)
            with since() as g: box(.105, .05, .19, (0, 0, 0), blk, r=.03); box(.085, .002, .16, (0, .026, .015), chrome(), r=.001)
            group(g.objs, (s*.715, -1.03, 1.18), (.05, 0, s*.2))
        box(.21, .006, .10, P_(0, .882, .030), plastic('#e8b81f', .4, 'platey'), r=.002); quad(.204, .096, P_(0, .932, .036), picture(tex.label('plate', 'AP39 TX 0000', '', '#f3c52b', '#111111', 420, 210), .4)); cyl(.012, .02, P_(.02, 1.0, .02), blk, rot=(pi/2, 0, 0)); tube([P_(.02, 1.0, .026), P_(.14, 1.14, .03), P_(.34, 1.37, .03)], .005, blk); tube([P_(.12, 1.10, .017), P_(.24, 1.25, .017), P_(.40, 1.45, .017)], .006, rub)
        quad(.62, .05, P_(0, 1.545, .004), picture(tex.label('autostrip', 'GOVT. HOSPITAL', '', '#e9b21c', '#7b1e17', 1200, 110), .5), (pi/2-.2, 0, 0))
        # canopy: padded vinyl over hoops, with seams; full sides behind the passenger
        def cz(y): t = (y+.96)/2.16; return 1.70+.03*sin(pi*min(1, max(0, t))**.8)-.05*t
        def can(x, y):   # x -1..1 across, y along the length
            Y = -.905+2.07*(y+.5); X = x*2; e = abs(X)**7; zt = cz(Y); edge = .13; back = max(0, (Y-1.02)/.145); zt -= .11*back**2.2; pad = .006*abs(sin((Y+.965)/2.13*pi*4))**.5; return Vector((X*(.612+.026*min(1, max(0, (Y+.9)/.5)))*(1-.02*back), Y, zt-edge*e+pad-.004+.004*fbm(X*2, Y*3, 1)))
        solid(grid(1, 1, 60, 80, can, vin), .012); [tube([can(x/20, y) + Vector((0, 0, .004)) for x in range(-10, 11)], .0055, vin, fine=0, seg=6) for y in (-.49, -.25, 0, .25, .46)]
        for s in (-1, 1): tube([can(s*.5, y/10-.5)+Vector((0, 0, -.004)) for y in range(11)], .009, vin, fine=0)
        zs2 = [.93+.60*i/24 for i in range(25)]; V, F, UV = loftU(zs2, lambda z: .635+.01*(1-(z-.93)/.6), lambda z: 1.235-.075*((z-.93)/.6)**2, lambda z: .52, .3, 90, lambda c: (abs(c.x) < .34 and 1.12 < c.z < 1.4 and c.y > 1)); o = mesh('back', V, F, vin, UV, True); solid(o, .01)
        tube([(x, 1.22-.05*((z-.93)/.6), z) for x, z in rrect(.68, .28, .05, 6, 0, 1.26)], .01, rub, closed=True, fine=0); 
        [tube([(s*.637, .52, z) for z in (.93, 1.2, 1.53)], .011, blk, fine=0) for s in (-1, 1)]
        # lower body: panels, wheel arches, sill, tail
        zs3 = [.30+.66*i/44 for i in range(45)]; warch = lambda c: (c.y-.98)**2+(c.z-.205)**2 < .27**2 and abs(c.x) > .4; V, F, UV = loftU(zs3, lambda z: .625+.02*sin(pi*(z-.3)/.66), lambda z: 1.30-.05*((z-.3)/.66)**2, lambda z: .16, .3, 150, warch); solid(mesh('tail', V, F, dk_, UV, True), .004)
        for s in (-1, 1): tube([(s*.652, .98+.27*cos(radians(a)), .205+.27*sin(radians(a))) for a in range(20, 161, 7)], .011, blk, fine=0); tube([(s*.645, .16, .3), (s*.65, .16, .6), (s*.64, .16, .95)], .012, dk_, fine=4)
        V, F, UV = loftU([.94, .962, .984], lambda z: .652, lambda z: 1.262, lambda z: .16, .3, 100); solid(mesh('band2', V, F, metal('#d6d8da', .2, 'trim'), UV, True), .004); box(1.24, 1.98, .05, (0, .15, .30), blk, r=.01); box(1.1, 1.0, .02, (0, -.35, .35), rubber('#2a2a2b'), r=.004)
        for s in (-1, 1): box(.05, .92, .09, (s*.60, -.24, .29), dk_, r=.018); tube([(s*.60, .10, .34), (s*.612, .11, 1.0), (s*.6, .1, 1.62)], .014, blk); tube([(s*.575, -.665, 1.6), (s*.60, -.66, 1.0), (s*.585, -.66, .34)], .014, body if False else blk)
        [box(.5, .012, .012, (0, 1.297-.0009*i*i, .5+i*.034), blk, r=.002) for i in range(8)]; [(box(.075, .03, .15, (s*.50, 1.235, .66), plastic('#a31a14', .12, 'tail', .6), r=.012), box(.075, .03, .05, (s*.50, 1.235, .60), plastic('#e07a12', .15, 'amberlens', .6), r=.01)) for s in (-1, 1)]
        for y, z, r_ in ((-1.262, .50, (pi/2-.05, 0, 0)),): pass
        # seats, handlebar
        cushion(1.12, .46, .17, (0, .62, .64), seatm, e=.18, wrinkle=.004, pinch=.01); cushion(1.12, .5, .13, (0, .90, .93), seatm, (pi/2-.2, 0, 0), e=.18, wrinkle=.004, pinch=.01); box(1.1, .42, .26, (0, .63, .34), dark, r=.01); cushion(.44, .30, .11, (0, -.18, .70), seatm, e=.2, wrinkle=.003, pinch=.01); box(.36, .24, .32, (0, -.18, .36), blk, r=.02); cushion(.44, .3, .08, (0, .02, .95), seatm, (pi/2-.1, 0, 0), e=.2, wrinkle=.003, pinch=.01); tube([(-.55, .1, 1.02), (.55, .1, 1.02)], .012, ch, fine=0)
        tube([(0, -.86, .5), (0, -.74, .98)], .02, blk, fine=0); tube([(-.32, -.60, 1.03), (-.2, -.70, 1.03), (0, -.74, 1.0), (.2, -.70, 1.03), (.32, -.60, 1.03)], .012, blk); [tube([(s*.23, -.675, 1.03), (s*.32, -.60, 1.03)], .019, rub, fine=0) for s in (-1, 1)]; box(1.0, .1, .1, (0, -.88, .95), dark, r=.03); box(.12, .1, .14, (.42, -.84, 1.04), plastic('#d9d5c8', .4, 'meter'), r=.01)
        [box(.16, .004, .2, (s*.56, 1.235, .1), rub, r=.001) for s in (-1, 1)]
    return asset('auto'+paint1, fn)
