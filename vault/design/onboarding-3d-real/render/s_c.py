import sys; sys.path.insert(0, '/home/user/r')
from s_b import *; from s_phc import weather; import k, tex
def archP(w, h, cx=0, z=0, n=20, point=.0): r = w/2; return [(cx-r, z), (cx+r, z)]+[(cx+r*cos(pi*i/n), z+h-r+r*(1+point)*sin(pi*i/n)) for i in range(n+1)]
def arcade(x0, x1, n, z, h, y, wall, trim, t=.5, aw=.62, ah=.78, inner=2.6, rail=True):   # a run of arches with white mouldings, a gallery behind
    w = (x1-x0)/n; H = [archP(w*aw, h*ah, w*(i+.5)-(x1-x0)/2, .35 if rail else .02) for i in range(n)]; L = x1-x0; P = [(-L/2, 0), (L/2, 0), (L/2, h), (-L/2, h)]; c = (x0+x1)/2; extrude(P, t, (c, y+t, z), wall, r=.004, rot=(pi/2, 0, 0), holes=[q[::-1] for q in H], seg=1)
    for i in range(n):
        q = archP(w*aw+.10, h*ah+.05, c+w*(i+.5)-L/2, .35 if rail else .02); tube([(a, y-.02, z+b) for a, b in q[1:]+q[:1]], .055, trim, fine=0, seg=8); X = c+w*(i+.5)-L/2; extrude([(-.07, 0), (.07, 0), (.11, .3), (-.11, .3)], .12, (X, y+.02, z+h*ah+(.27 if rail else -.06)), trim, r=.01, rot=(pi/2, 0, 0)); box(.16, .1, .12, (X-w*aw/2-.03, y-.0, z+h*ah-w*aw/2+(.25 if rail else -.06)), trim, r=.01); box(.16, .1, .12, (X+w*aw/2+.03, y-.0, z+h*ah-w*aw/2+(.25 if rail else -.06)), trim, r=.01)
        if rail: [lathe([(.03, 0), (.045, .02), (.028, .06), (.05, .16), (.028, .26), (.045, .29)], (X-w*aw/2+.12+j*.17, y+.22, z+.36), trim, seg=12) for j in range(int((w*aw-.1)/.17))]; box(w*aw, .16, .07, (X, y+.22, z+.65), trim, r=.01)
    box(L+.1, .16, .16, (c, y+.0, z+h-.12), trim, r=.02); box(L, .1, .1, (c, y+.0, z+h-.5), trim, r=.015)
    box(L, .2, h, (c, y+inner, z), weather('#e6d7bb', 'inwall'), r=0); box(L, inner, .12, (c, y+inner/2, z+h-.05), trim, r=0); box(L, inner, .1, (c, y+inner/2, z-.05), stone('#bfae95'), r=0)
    for i in range(n):
        X = c+w*(i+.5)-L/2
        put(cdoor(w*.44, h*.68, not rail and i == n//2) if i % 2 == 0 or not rail else cwindow(w*.36, h*.46), (X, y+inner-.17, z if i % 2 == 0 or not rail else z+h*.20))
def panelled(w, h, m, k_):   # one door leaf with raised panels and a brass pull
    e = min(.12, w*.2); [box(e, .05, h, (x, 0, 0), m, r=.004) for x in (e/2, w-e/2)]; zs = [0, h*.36, h*.68, h-e]; [box(w-2*e+.01, .046, e, (w/2, 0, z), m, r=.003) for z in zs]; [(box(w-2*e, .02, zs[q+1]-zs[q]-e+.01, (w/2, .008, zs[q]+e-.005), m, r=0), box(max(.03, w-2*e-.10), .03, max(.05, zs[q+1]-zs[q]-e-.10), (w/2, .002, zs[q]+e+.05), m, r=.012)) for q in range(3)]; ball(.028, ((w-e*.5) if k_ else e*.5, -.045, h*.45), brass())
def cdoor(w, h, open_=False):   # tall teak-green double doors in a cream frame, a barred light above; the middle one stands open on a lit hall
    def fn():
        m = plastic('#35584a', .42, 'collegedoor', .25); f = plastic('#efe4cd', .5, 'cframe'); fl = h*.20; H = h-fl; [box(.10, .13, h+.05, (s*(w/2+.05), 0, 0), f, r=.008) for s in (-1, 1)]; box(w+.36, .17, .11, (0, 0, h+.02), f, r=.012); box(w, .11, .07, (0, 0, H-.03), f, r=.006)
        quad(w, fl-.05, (0, .03, H+.02+fl/2), plastic('#2a2823', .05, 'fanglass', .9)); [box(.022, .03, fl-.02, (x, 0, H+.02), f, r=.003) for x in [w*(q/6-.5) for q in range(1, 6)]]
        if open_:
            quad(w, H, (0, .06, H/2), glow_pic('/home/user/r/pic_hall.png', .55)); [group_(lambda s=s: panelled(w/2, H-.03, m, 0), (s*w/2, -.02, 0), s) for s in (-1, 1)]
        else:
            with since() as g: panelled(w/2-.004, H-.03, m, 1)
            group(g.objs, (-w/2, 0, 0)); 
            with since() as g: panelled(w/2-.004, H-.03, m, 0)
            group(g.objs, (.004, 0, 0))
    return asset(f'cdoor{w:.2f}{h:.2f}{open_}'+str(ANG[0]), fn)
ANG = [1.25]
def group_(fn, loc, s):   # a leaf swung in to the side, hinge at loc
    with since() as g: fn()
    return group(g.objs, loc, (0, 0, (-ANG[0] if s < 0 else pi+ANG[0])))
def cwindow(w, h):   # a tall window: small panes, warm room behind, louvred shutters folded back
    def fn():
        f = plastic('#efe4cd', .5, 'cframe'); m = plastic('#35584a', .42, 'collegedoor', .25); quad(w, h, (0, .03, h/2), plastic('#332d25', .06, 'winglass', .9)); quad(w, h, (0, .012, h/2), glass('#e8f0ee', .02, 'pane', thin=True)); [box(.07, .10, h+.08, (s*(w/2+.03), 0, -.04), f, r=.006) for s in (-1, 1)]; [box(w+.26, .14, .08, (0, -.01, z), f, r=.008) for z in (-.08, h)]; [box(.024, .035, h, (x, 0, 0), f, r=.003) for x in (-w/6, w/6)]; [box(w, .035, .024, (0, 0, h*q/4), f, r=.003) for q in (1, 2, 3)]
        for s in (-1, 1): c = s*(w*.75+.08); [box(.05, .035, h, (c+q*(w/4-.025), -.03, 0), m, r=.004) for q in (-1, 1)]; [box(w/2-.08, .032, .06, (c, -.03, z), m, r=.004) for z in (0, h/2-.03, h-.06)]; [box(w/2-.09, .03, .006, (c, -.03, .08+q*.04), m, r=.001, rot=(.7, 0, 0), base=False) for q in range(int((h-.14)/.04)) if abs(.08+q*.04-h/2) > .05]
    return asset(f'cwin{w:.2f}{h:.2f}', fn)
def dome(loc, r, m, trim, h=1.15, ribs=16):
    P = [(r*1.02, 0), (r*1.06, .06*r), (r*1.0, .1*r)]+[(r*1.02*cos(a)**.82*(1+.05*sin(2*a)), .1*r+r*h*sin(a)) for a in [i*pi/2/26 for i in range(26)]]+[(.02, .1*r+r*h)]; lathe(P, loc, m, 96); [tube([(loc[0]+cos(b)*(x+.012), loc[1]+sin(b)*(x+.012), loc[2]+z) for x, z in P[3:-1]], .022*r**.5, trim, fine=0, seg=6) for b in [i*2*pi/ribs for i in range(ribs)]]
    t = loc[2]+.1*r+r*h; lathe([(0, 0), (.16*r, 0), (.2*r, .03*r), (.1*r, .08*r), (.07*r, .16*r), (.12*r, .22*r), (.05*r, .3*r), (.03*r, .4*r), (.055*r, .46*r), (.012*r, .55*r), (0, .72*r)], (loc[0], loc[1], t-.02*r), brass(), 32); lathe([(r*1.0, 0), (r*1.12, .02*r), (r*1.12, .09*r), (r*1.0, .12*r)], loc, trim, 96)
def chhatri(loc, r, m, trim):
    lathe([(0, 0), (r*1.1, 0), (r*1.1, .12), (0, .12)], loc, trim, 48); [cyl(r*.10, r*1.7, (loc[0]+r*.85*cos(a), loc[1]+r*.85*sin(a), loc[2]+.12), trim, seg=16) for a in [i*pi/4+.39 for i in range(8)]]; lathe([(0, 0), (r*1.35, -.03), (r*1.38, .02), (r*1.0, .14), (0, .16)], (loc[0], loc[1], loc[2]+.12+r*1.7), trim, 48); dome((loc[0], loc[1], loc[2]+.24+r*1.7), r*.9, m, trim, 1.1, 12)
def hedge(x0, x1, y0, y1, h=.55, seed=1):
    L = leafmat('#33531c', '#5e8130', 'hedge'); r = random.Random(seed); box(x1-x0-.06, y1-y0-.06, h-.06, ((x0+x1)/2, (y0+y1)/2, 0), mat('hedgein', col='#1c2b10', rough=1), r=.03); n = int(((x1-x0)*(y1-y0)+2*h*((x1-x0)+(y1-y0)))*90); P = []
    for i in range(n):
        f = r.random()*((x1-x0)*(y1-y0)+h*((x1-x0)*2+(y1-y0)*2)); x, y = r.uniform(x0, x1), r.uniform(y0, y1); P.append((x, y, h) if f < (x1-x0)*(y1-y0) else (x, y0, r.uniform(0, h)) if f < (x1-x0)*(y1-y0)+h*(x1-x0) else ((x0 if r.random() < .5 else x1), y, r.uniform(0, h)))
    points(f'hedge{x0:.1f}{y0:.1f}', P, twig('hedgetw', 12, .13, (.045, .02), L, 3), (.7, 1.3), 1.5, seed)
def college():   # the medical college at nine in the morning, its dome in the long pool
    k.reset(); br = brick(); tr = weather('#eee3cc', 'cream'); dm = weather('#efe6d4', 'domew')
    box(60, 14, 1.0, (0, 7, 0), stone('#b9a88e', '#93836a', 'plinth', .8), r=.03)
    for s in (-1, 1):
        a, b = (6, 26) if s > 0 else (-26, -6); arcade(a, b, 8, 1.0, 4.2, .4, br, tr); arcade(a, b, 8, 5.2, 3.7, .4, br, tr); box(20.2, .3, .7, (s*16, .45, 8.9), tr, r=.03); [chhatri((s*x, 1.3, 9.3), .62, dm, tr) for x in (11, 21)]; box(4.0, 5, 10.0, (s*27.6, 2.2, 1), br, r=.01); chhatri((s*27.6, 2.2, 11.0), 1.5, dm, tr)
    # the middle block
    arcade(-6, 6, 3, 1.0, 5.0, -1.8, br, tr, aw=.66, ah=.82, rail=False, inner=3.4); arcade(-6, 6, 5, 6.0, 3.9, -1.8, br, tr, inner=3.4); [box(1.15, 1.0, 10.2, (s*6.1, -1.6, .9), br, r=.02) for s in (-1, 1)]; [box(1.3, 1.15, .22, (s*6.1, -1.6, z), tr, r=.03) for s in (-1, 1) for z in (1.0, 5.85, 9.7)]; box(13.6, .5, .8, (0, -1.6, 9.9), tr, r=.03); extrude([(-3.2, 0), (3.2, 0), (2.4, 1.3), (1.1, 2.1), (0, 2.35), (-1.1, 2.1), (-2.4, 1.3)], .4, (0, -1.4, 10.6), br, r=.02, rot=(pi/2, 0, 0)); tube([(x, -1.82, 10.6+z) for x, z in ((-3.25, 0), (-2.4, 1.32), (-1.1, 2.13), (0, 2.4), (1.1, 2.13), (2.4, 1.32), (3.25, 0))], .1, tr, fine=6)
    clock_big((0, -1.86, 11.65), .72); quad(7.4, .62, (0, -1.865, 10.28), picture(tex.label('mcsign', 'MEDICAL COLLEGE', '', '#e9dcc0', '#4a2b17', 1500, 126), .7)); [chhatri((s*6.1, -1.5, 11.1), .7, dm, tr) for s in (-1, 1)]
    lathe([(4.6, 0), (4.6, .4), (4.3, .5), (4.3, 3.0), (4.7, 3.1), (4.7, 3.4)], (0, 5.2, 10.4), br, 96); [box(.35, .3, 2.5, (4.32*cos(a), 5.2+4.32*sin(a), 10.9), tr, r=.03, rot=(0, 0, a)) for a in [i*pi/10 for i in range(20)]]; [box(.5, .06, 1.5, (4.31*cos(a), 5.2+4.31*sin(a), 11.4), plastic('#2b3a3a', .2), r=.1, rot=(0, 0, a+pi/2)) for a in [i*pi/10+pi/20 for i in range(20)]]; dome((0, 5.2, 13.6), 4.45, dm, tr, 1.12, 24)
    for i in range(6): box(9-.0*i, .38, 1.0*(6-i)/7, (0, -2.6-i*.38, 0), stone('#cbbda4', '#a8987c', 'step', .75), r=.02)
    # garden: pool, paths, hedges, lawn, trees
    water(4.6, 21, (0, -17.4, -.13), wave=.0035, scale=3); st = stone('#d3c7b0', '#b3a589', 'coping', .7); [box(.55, 22.2, .28, (s*2.55, -17.4, -.2), st, r=.03) for s in (-1, 1)]; [box(4.54, .55, .28, (0, y, -.2), st, r=.03) for y in (-6.6, -28.2)]; box(4.8, 21.4, .02, (0, -17.4, -.6), stone('#40554c', '#2d3f38', 'poolbed'), r=0)
    pv = tiles('#cbb99c', (.6, .6), '#a3927a', 'paving', .8, .22, 'XY', .5, .003); [box(2.2, 26, .06, (s*3.95, -16, -.05), pv, r=0) for s in (-1, 1)]; box(60, 7.4, .058, (0, -3.45, -.05), pv, r=0)
    [grid(24, 24, 1, 1, lambda x, y: -.03, lawnmat(), (s*17.05, -19.2, 0)) for s in (-1, 1)]; grid(700, 700, 1, 1, lambda x, y: -.3, lawnmat(), (0, 300, 0)); turf((5.1, -29, 16, -7.3), 15000, .075, 1, sc=(.7, 1.2)); turf((-16, -29, -5.1, -7.3), 15000, .075, 2, sc=(.7, 1.2)); [hedge(s*5.35-.25, s*5.35+.25, -28, -7.6, .5, 1+s) for s in (-1, 1)]
    lm = leafmat('#3c5e1f', '#83a23c', 'clgleaf'); T1 = tree('rain', 'Oak Large', 21, 12, lm, (.12, .045), 16, .62, 'oak', 4); T2 = tree('ashy', 'Ash Large', 9, 13, lm, (.10, .034), 18, .6, 'oak', 4)
    for x, y, s, r, t in ((-13.5, -11.5, .85, 0, T1), (14.2, -12.5, .9, 2, T2), (-21, -3.5, .8, 1, T2), (22, -4, .8, 3, T1), (-33, 6, 1.1, 0, T1), (34, 8, 1.1, 1, T2), (-9, 26, 1.3, 2, T1), (15, 30, 1.4, 4, T2), (-24, 28, 1.3, 1, T2)): put(t, (x, y, 0), r, s)
    for i, (x, y) in enumerate(((-7.8, -8.6), (7.8, -8.6), (-7.8, -16.5), (7.8, -16.5))): put(palm(i % 2+1, 8.5), (x, y, 0), i*1.9, .92)
    for i, y in enumerate((-9, -14, -19, -24)): [lampost((s*3.0, y, 0)) for s in (-1, 1)]
    for y, a_ in ((-3.9, .03), (15, .08), (40, .2), (120, .35)): haze(y, '#f1e6cb', a_, 40, 0, 900)
    for y, h, sd, c in ((420, 70, 3, '#75897b'),): grid(1400, 1, 200, 1, lambda x, z: Vector((x, 0, (z+.5)*(h*(.5+.6*fbm(x*.005+sd, sd, 0, 5))))), mat('hillc', col=c, rough=1), (0, y, 0))
    k.sky(20, 118, .16, 1.0, 1.7, 1); sun(27, 128, 6.6, '#ffdcaa', .6); camera((0, -34, 1.75), (0, 0, 7.2), 46, fstop=11, focus=(0, -10, 1))
college.near, college.far, college.exp = 6, 120, .05
def clock_big(loc, r, hands=True):
    with since() as g:
        lathe([(0, 0), (r, 0), (r*1.12, .02), (r*1.1, .09), (r, .1), (r*.98, .05), (0, .045)], m=weather('#eee3cc', 'cream')); cyl(r*.97, .002, (0, 0, .046), mat('dial', col='#efe6d2', rough=.5), bev=0); ik = blackmetal()
        [box(r*.05, r*.17, .008, (r*.8*sin(a), r*.8*cos(a), .048), ik, r=.001, rot=(0, 0, -a)) for a in [i*pi/6 for i in range(12)]]; [group([extrude([(-r*.035, -r*.1), (r*.035, -r*.1), (0, L)], .008, (0, 0, 0), ik, r=.001)], (0, 0, .058), (0, 0, -a)) for a, L in (((-pi/2, r*.5), (0, r*.75)) if hands else ())]
    return group(g.objs, loc, (pi/2, 0, 0))
def lampost(loc):
    def fn(): b = blackmetal(); lathe([(0, 0), (.12, 0), (.12, .05), (.07, .1), (.05, .5), (.035, .55), (.03, 2.3), (.05, 2.35), (.03, 2.4), (.03, 2.5), (.08, 2.55), (0, 2.56)], m=b, seg=24); lathe([(.07, 2.56), (.12, 2.72), (.10, 2.86), (.0, 2.95)], m=mat('opal', col='#f6efdf', rough=.3, Subsurface_Weight=.5), seg=32); lathe([(.105, 2.86), (.12, 2.87), (.03, 2.97), (0, 3.04)], m=b, seg=24)
    return put(asset('lampost', fn), loc)
def lobby():   # what shows through the entrance: a warm reception hall, softly out of focus
    from PIL import Image, ImageDraw, ImageFilter
    W, H = 1240, 680; im = Image.new('RGB', (W, H), '#c9a77c'); d = ImageDraw.Draw(im); d.rectangle((0, 0, W, 150), fill='#efe0c4'); d.rectangle((0, 500, W, H), fill='#a98c68'); [d.ellipse((x-34, 70, x+34, 92), fill='#fff7e2') for x in range(90, W, 150)]; d.rectangle((70, 210, 300, 500), fill='#8a5f3c'); d.rectangle((420, 390, 860, 520), fill='#6f4a2e'); d.rectangle((410, 372, 870, 394), fill='#f3ead8'); d.rectangle((470, 200, 810, 300), fill='#2f6f6b'); d.rectangle((490, 236, 790, 262), fill='#e9f1ee'); d.rectangle((960, 180, 1160, 500), fill='#dcc6a2'); d.rectangle((1050, 180, 1056, 500), fill='#8e7a5c'); [d.rounded_rectangle((x, 520, x+90, 590), 14, fill='#3f7d77') for x in (150, 260, 930, 1040)]; [d.ellipse((880-34, 300+k_*16, 880+34, 380+k_*16), fill='#4c7038') for k_ in range(4)]
    return tex.save(im.filter(ImageFilter.GaussianBlur(20)), 'lobby.png')
def glow_pic(p, s): return picture(p, .5, s)
def hospital():   # the big specialist hospital at four in the afternoon: stone, glass, a drop-off canopy, a long water basin
    k.reset(); ston = stone('#d9cdb8', '#bba98b', 'travertine', .5, .35, .0015); con = stone('#d6d1c6', '#b8b2a5', 'fairface', .6, .5, .0008); al = metal('#8d8576', .35, 'bronzeal'); wd = wood('#9b6c42', '#6d4726', '#bd8d5d', 'soffit', 0, .45, .4)
    def gl(n, b):   # office glass: sky in it, rooms behind it, some lit
        p = n.obj(); s = n('ShaderNodeSeparateXYZ', {0: p}); br = n('ShaderNodeTexBrick', {'Vector': n('ShaderNodeCombineXYZ', {0: n.math('ADD', s.outputs[0], s.outputs[1]), 1: s.outputs[2]}), 'Scale': 1, 'Mortar Size': 0, 'Brick Width': 1.5, 'Row Height': 3.8, 'Color1': (0, 0, 0, 1), 'Color2': (1, 1, 1, 1)}, offset=0); r = n('ShaderNodeSeparateColor', {0: br.outputs[0]}).outputs[0]; n.set(b, 'Base Color', n.mix(r, '#1c2526', '#3e4744')); n.set(b, 'Specular IOR Level', .9); n.set(b, 'Coat Weight', 1); n.set(b, 'Coat Roughness', .01); n.set(b, 'Emission Color', '#ffc98a'); n.set(b, 'Emission Strength', n.math('MULTIPLY', n.math('GREATER_THAN', r, .72), .55)); n.set(b, 'Normal', n.bump(n.noise(.5, 2, .5, p), .01, .12))
    g_ = mat('offglass', gl, rough=.05)
    def tower(x0, x1, y0, d, fl, z0=5.2, fh=3.8, round_=0, seed=0):
        w = x1-x0; c = (x0+x1)/2; H = fl*fh; r = random.Random(seed); extrude(rrect(w-1.6, d-1.6, max(.1, 2.6*round_)), H, (c, y0+d/2, z0), g_, r=.01)
        for i in range(fl+1): z = z0+i*fh; extrude(rrect(w+.5*(i % 2)*round_, d, max(.15, 3.4*round_), 14), .42, (c, y0+d/2, z-.2), con, r=.05, seg=3)
        for i in range(fl):   # sun fins, spaced unevenly
            z = z0+i*fh+.2; x = x0+(3.6 if round_ else .4)
            while x < x1-(3.4 if round_ else .2): box(.07, .62, fh-.42, (x, y0+.42, z), al, r=.01); x += r.choice([.5, .5, 1.0, 1.5])
        box(w*.5, d*.5, 2.6, (c, y0+d/2, z0+H+.2), con, r=.05)
    tower(-13, 6.5, 6, 15, 9, round_=1, seed=2); tower(8.5, 26, 11, 14, 6, round_=1, seed=5); tower(-32, -15.5, 13, 14, 5, round_=1, seed=8)
    box(60, 20, 5.0, (0, 16.5, 0), ston, r=.02); box(46, .3, 4.0, (0, 6.42, .3), g_, r=.01); [box(.22, .5, 4.7, (-22+i*2.2, 6.2, 0), al, r=.02) for i in range(21)]; box(62, 22, .5, (0, 16, 4.9), con, r=.06)
    P = [(-9, 0), (9, 0), (9, 7), (-9, 7)]; extrude(rrect(20, 8.4, 2.6, 16), .5, (0, 2.6, 4.2), con, r=.1); extrude(rrect(19.4, 7.8, 2.4, 16), .04, (0, 2.6, 4.15), wd, r=.005); [cyl(.28, 4.2, (x, y, 0), con, seg=48) for x in (-7.2, 7.2) for y in (.2, 4.4)]; [quad(.16, .16, (x, y, 4.143), glow('#ffd9a0', 22, 'dl'), (pi, 0, 0)) for x in range(-8, 9, 2) for y in (0, 2.6, 5.2)]; [point((x, 2.6, 4.0), 60, '#ffd3a0', .1) for x in (-6, -2, 2, 6)]
    text('MULTISPECIALITY HOSPITAL', .78, (0, -1.68, 4.96), al, depth=.05); 
    ambulance((5.4, 1.6, .0), pi/2+.12); quad(6.2, 3.4, (0, 6.24, 1.8), glow_pic('/home/user/r/pic_lobby.png', .8)); [box(.07, .12, 3.4, (x, 6.16, .1), al, r=.01) for x in (-3.1, -1.55, 0, 1.55, 3.1)]; box(6.27, .14, .09, (0, 6.15, 3.46), al, r=.01); box(6.27, .14, .07, (0, 6.15, 2.45), al, r=.01); quad(6.1, 3.3, (0, 6.10, 1.75), glass('#eef4f2', .0, 'doorgl', thin=True)); [box(.03, .05, .9, (x, 6.05, .75), al, r=.01) for x in (-.12, .12)]
    # basin, paving, planting
    water(16, 9.2, (0, -11.2, -.1), wave=.003, scale=2.6); gr = stone('#3d3f3f', '#2a2c2d', 'basalt', .4); [box(.35, 9.8, .3, (s*8.15, -11.2, -.22), gr, r=.02) for s in (-1, 1)]; [box(16.6, .35, .3, (0, y, -.22), gr, r=.02) for y in (-6.4, -16)]; pv = tiles('#cfc7b8', (1.2, .6), '#a49b8a', 'pav2', .55, .2, 'XY', .5, .002); box(90, 60, .06, (0, -8, -.28), pv, r=0) if 0 else None
    [box(40, 44, .06, (s*28.35, -10, -.05), pv, r=0) for s in (-1, 1)]; box(16.7, 12.4, .06, (0, -.05, -.05), pv, r=0); box(16.7, 20, .06, (0, -26.2, -.05), pv, r=0); grid(900, 900, 1, 1, lambda x, y: -.3, lawnmat(), (0, 440, 0))
    [jet((x, -11.2, -.1)) for x in (-5, -2.5, 0, 2.5, 5)]
    for s in (-1, 1): hedge(s*11.6-1.5, s*11.6+1.5, -15.5, -6.8, .55, 5+s); box(3.5, 9.3, .42, (s*11.6, -11.15, -.02), gr, r=.02)
    lm = leafmat('#3e6122', '#8aa840', 'hospleaf'); T1 = tree('hA', 'Ash Medium', 5, 7.5, lm, (.09, .034), 18, .5, 'oak', 5); T2 = tree('hB', 'Oak Medium', 8, 8, lm, (.10, .04), 16, .5, 'oak', 5)
    for x, y, s, r, t in ((-11.6, -9.5, .95, 0, T1), (11.8, -9.8, 1, 2, T2), (-16, -2.5, 1, 1, T2), (17, -2, 1.05, 3, T1), (-24, 0, 1.1, 2, T1), (25, 1, 1.1, 4, T2)): put(t, (x, y, .1), r, s)
    [put(palm(i % 3+1, 9), (x, y, 0), i) for i, (x, y) in enumerate(((-9.3, -4.4), (9.6, -4.2), (-20, -6), (21, -7)))]; [(lathe([(.5, .012), (.5, .05), (.62, .05), (.62, .012)], (x, y, 0), gr, seg=48), cyl(.5, .03, (x, y, .012), earth('#5b4530', '#3d2d1f', 'bed'), bev=0), turf((x-.42, y-.42, x+.42, y+.42), 60, .11, i, keep=lambda a, b, x=x, y=y: .2 < math.hypot(a-x, b-y) < .45)) for i, (x, y) in enumerate(((-9.3, -4.4), (9.6, -4.2)))]; [lampost((x, -5.4, 0)) for x in (-4.3, 4.3)]
    for y, a_ in ((5, .02), (40, .1), (120, .3)): haze(y, '#f5e2c4', a_, 50, 0, 900)
    k.sky(17, -115, .17, 1, 2.0, 1); sun(24, -128, 6.8, '#ffd29a', .6); camera((-1.2, -40, 1.75), (0, 0, 9.4), 50, fstop=11, focus=(0, -12, 1))
hospital.near, hospital.far, hospital.exp = 5, 100, .05
def jet(loc):   # a low fountain jet: a white, air-filled core that breaks up at the top and falls as streaks and fine drops
    def fn():
        r = random.Random(4); m = mat('foamw', col='#f3f8fa', rough=.25, Transmission_Weight=.35, IOR=1.33, Subsurface_Weight=.6, Subsurface_Scale=.02)
        def rod(H, R, sd, x=0, y=0): return grid(1, 1, 28, 60, lambda u, v: Vector(((R*(1+1.1*(v+.5)**2)*(1+.75*fbm(cos(u*2*pi)*1.7+sd, sin(u*2*pi)*1.7, (v+.5)*9, 5)))*cos(u*2*pi)+x+.05*(v+.5)**2*sin(sd*3), (R*(1+1.1*(v+.5)**2)*(1+.75*fbm(cos(u*2*pi)*1.7+sd, sin(u*2*pi)*1.7, (v+.5)*9, 5)))*sin(u*2*pi)+y, (v+.5)*H)), m)
        rod(.62, .020, 1); rod(.50, .013, 2, .02, .01); rod(.44, .012, 5, -.018, .012)
        ico = [(0, 0, 1), (0, 0, -1)]+[(.894*cos(a), .894*sin(a), z) for z, a0 in ((.447, 0), (-.447, pi/5)) for a in [a0+q*2*pi/5 for q in range(5)]]; fc = [(0, 2+q, 2+(q+1) % 5) for q in range(5)]+[(1, 7+(q+1) % 5, 7+q) for q in range(5)]+[(2+q, 7+q, 2+(q+1) % 5) for q in range(5)]+[(2+(q+1) % 5, 7+q, 7+(q+1) % 5) for q in range(5)]; V, F = [], []
        for _ in range(3200):   # each drop on its own thrown path, drawn out along the way it is moving
            v0 = r.uniform(2.6, 3.75); a = r.uniform(0, 6.28); vr = abs(r.gauss(0, .20)); T = 2*v0/9.8; t = T*r.uniform(.30, 1); p = Vector((vr*t*cos(a), vr*t*sin(a), max(.004, v0*t-4.9*t*t))); d = Vector((vr*cos(a), vr*sin(a), v0-9.8*t)); sp = d.length; d.normalize(); q = d.to_track_quat('Z', 'Y'); R = r.choices([.0016, .0028, .0048, .0075], [8, 6, 3, 1])[0]; b = len(V); V += [p+q@Vector((x*R, y*R, z*R*(1+sp*.9))) for x, y, z in ico]; F += [tuple(b+k_ for k_ in f_) for f_ in fc]
        mesh('drops', V, F, m, None, True); [lathe([(R_-.02, .000), (R_, .006), (R_+.02, .000)], (0, 0, .001), water_ring(), seg=60) for R_ in (.17, .29, .43)]
    return put(asset('jet', fn), loc, loc[0])
def water_ring(): return mat('ring', col='#5b6b70', rough=.05, Coat_Weight=1)
ALL.update(college=college, hospital=hospital)
if __name__ == '__main__': go(ALL)
