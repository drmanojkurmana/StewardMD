# The medical college as a real place at true size: worn brick, rooms behind the windows, a corridor behind the open door, grounds and a campus behind it. Metres.
import sys; sys.path.insert(0, '/home/user/r')
from s_c import *; import k, tex, s_c, s_phc
from p import fan, leafmat, twig, points, tree
from o import palm, turf, tuft, water, auto
_quad = k.quad
def quad2(w, h, loc=(0, 0, 0), m=None, *a, **q):   # panes are clear glass now, with a real room behind
    if m is not None and m.name.startswith(('winglass', 'fanglass')): m = glass('#e9f1ee', .015, 'pane', thin=True) if m.name.startswith('fan') else None
    return _quad(w, h, loc, m, *a, **q) if m is not None else None
s_c.quad = quad2; s_c.glow_pic = lambda p, s: glass('#ffffff', 0, 'winglass_none', thin=True)   # no picture behind the door: the corridor is really there
def brick2():
    def f(n, b):
        g = n('ShaderNodeNewGeometry'); p = g.outputs['Position']; s = n('ShaderNodeSeparateXYZ', {0: p}); nn = n('ShaderNodeSeparateXYZ', {0: g.outputs['True Normal']}); side = n.math('GREATER_THAN', n.math('ABSOLUTE', nn.outputs[0]), .7); flat = n.math('GREATER_THAN', n.math('ABSOLUTE', nn.outputs[2]), .7)
        u = n('ShaderNodeMix', {0: side, 2: s.outputs[0], 3: s.outputs[1]}).outputs[0]; v = n('ShaderNodeMix', {0: flat, 2: s.outputs[2], 3: s.outputs[1]}).outputs[0]
        jit = n('ShaderNodeVectorMath', {0: n('ShaderNodeTexNoise', {'Vector': p, 'Scale': 9, 'Detail': 3}).outputs[1], 1: (.5, .5, .5)}, operation='SUBTRACT').outputs[0]; w = n('ShaderNodeVectorMath', {0: n('ShaderNodeCombineXYZ', {0: u, 1: v}), 1: n('ShaderNodeVectorMath', {0: jit, 'Scale': .013}, operation='SCALE').outputs[0]}, operation='ADD').outputs[0]
        br = n('ShaderNodeTexBrick', {'Vector': w, 'Scale': 1, 'Mortar Size': .0055, 'Mortar Smooth': .45, 'Brick Width': .23, 'Row Height': .075, 'Color1': (0, 0, 0, 1), 'Color2': (1, 1, 1, 1)}); r = n('ShaderNodeSeparateColor', {0: br.outputs['Color']}).outputs[0]; fine = n.noise(70, 6, .72, p); mid = n.noise(6, 5, .65, p); big = n.noise(.45, 6, .62, p); st = n.noise(1, 6, .7, n.map(p, (2.6, 2.6, .16)))
        c = n.ramp(r, (0, '#8f4630'), (.22, '#a4553a'), (.45, '#85402c'), (.68, '#b0664a'), (.86, '#6f3528'), (1, '#54302a')); c = n.mix(n.math('MULTIPLY', fine, .75), c, '#5d3a2c', 'MULTIPLY'); c = n.mix(n.ramp(mid, (.52, 0), (.72, .35)), c, '#c39a80')
        c = n.mix(br.outputs['Fac'], c, n.mix(mid, '#a3937c', '#7d6f5e'))
        c = n.mix(n.ramp(big, (.42, 0), (.75, .55)), c, '#5a4a3f', 'MULTIPLY'); c = n.mix(n.math('MULTIPLY', n.ramp(st, (.53, 0), (.76, 1)), .55), c, '#46403a', 'MULTIPLY'); c = n.mix(n.math('MULTIPLY', n.ramp(n.noise(1.3, 6, .75, n.map(p, (1, 1, 1), (0, 0, 0), (7, 3, 1))), (.60, 0), (.74, 1)), .30), c, '#d8cbb6')
        z = s.outputs[2]; foot = n('ShaderNodeMapRange', {0: n.math('ADD', z, n.math('MULTIPLY', mid, .7)), 1: 1.25, 2: 2.1, 3: .55, 4: 0}).outputs[0]; c = n.mix(foot, c, '#6b5c48', 'MULTIPLY')
        n.set(b, 'Base Color', c); n.set(b, 'Roughness', n.math('ADD', .74, n.math('MULTIPLY', fine, .22))); n.set(b, 'Normal', n.bump(n.math('SUBTRACT', n.math('ADD', n.math('MULTIPLY', fine, .55), n.math('MULTIPLY', r, .45)), n.math('MULTIPLY', br.outputs['Fac'], 1.3)), .011, .8))
    return mat('brick2', f, rough=.85)
def lime(col='#e6dac0', name='lime'):   # limewashed trim after many monsoons
    def f(n, b):
        g = n('ShaderNodeNewGeometry'); p = g.outputs['Position']; up = n('ShaderNodeSeparateXYZ', {0: g.outputs['Normal']}).outputs[2]; st = n.noise(1, 7, .72, n.map(p, (4.2, 4.2, .28))); a = n.noise(1.1, 7, .7, p); fi = n.noise(45, 6, .7, p)
        c = n.mix(n.math('MULTIPLY', a, .55), col, '#b9aa8c'); c = n.mix(n.math('MULTIPLY', n.ramp(st, (.47, 0), (.72, 1)), .62), c, '#6f6a5a', 'MULTIPLY'); c = n.mix(n.ramp(fi, (.60, 0), (.72, .35)), c, '#8d7f66', 'MULTIPLY'); c = n.mix(n.math('MULTIPLY', n.math('MAXIMUM', up, 0), n.math('MULTIPLY', a, .9)), c, '#6d6653', 'MULTIPLY')
        n.set(b, 'Base Color', c); n.set(b, 'Normal', n.bump(n.math('ADD', n.math('MULTIPLY', fi, .5), a), .006, .6))
    return mat(name, f, rough=.86)
def hole(x, z, w, h): return [(x-w/2, z), (x-w/2, z+h), (x+w/2, z+h), (x+w/2, z)]
def arc2(x0, x1, n, z, h, y, wall, trim, aw=.62, ah=.78, inner=2.6, rail=True, deep=5.2, seed=1):   # arches in front, a gallery, and lit rooms behind its doors and windows
    w = (x1-x0)/n; L = x1-x0; c = (x0+x1)/2; H = [archP(w*aw, h*ah, w*(i+.5)-L/2, .35 if rail else .02) for i in range(n)]; extrude([(-L/2, 0), (L/2, 0), (L/2, h), (-L/2, h)], .5, (c, y+.5, z), wall, r=.012, rot=(pi/2, 0, 0), holes=[q[::-1] for q in H], seg=2); X = [c+w*(i+.5)-L/2 for i in range(n)]
    for x in X:
        q = archP(w*aw+.10, h*ah+.05, x, .35 if rail else .02); tube([(a, y-.02, z+b) for a, b in q[1:]+q[:1]], .055, trim, fine=0, seg=12); extrude([(-.07, 0), (.07, 0), (.11, .3), (-.11, .3)], .12, (x, y+.02, z+h*ah+(.27 if rail else -.06)), trim, r=.012, rot=(pi/2, 0, 0)); [box(.16, .1, .12, (x+s*(w*aw/2+.03), y, z+h*ah-w*aw/2+(.25 if rail else -.06)), trim, r=.014) for s in (-1, 1)]
        if rail: [lathe([(.03, 0), (.045, .02), (.028, .06), (.05, .16), (.028, .26), (.045, .29)], (x-w*aw/2+.12+j*.17, y+.22, z+.36), trim, seg=16) for j in range(int((w*aw-.1)/.17))]; box(w*aw, .18, .07, (x, y+.22, z+.65), trim, r=.014)
    box(L+.1, .18, .16, (c, y, z+h-.12), trim, r=.025); box(L, .1, .1, (c, y, z+h-.5), trim, r=.018)
    door = lambda i: i % 2 == 0 or not rail; D = (w*.44, h*.68) if not rail else (min(1.25, w*.44), min(2.75, h*.68)); W = (min(1.3, w*.44), h*.44); wz = h*.20; iw = lime('#d9c8a6', 'inlime'); F = [hole(x-c, 0 if door(i) else wz, *(D if door(i) else W)) for i, x in enumerate(X)]
    extrude([(-L/2, -.001), (L/2, -.001), (L/2, h), (-L/2, h)], .22, (c, y+inner+.22, z), iw, r=0, rot=(pi/2, 0, 0), holes=F, seg=1); dad = paint('#7a4a34', .5, 'galdado')
    a = -L/2+c
    for i, x in enumerate(X):   # painted band along the gallery wall, broken by the doors
        e = x-(D[0]/2+.12 if door(i) else 0); 
        if door(i) and e > a+.05: box(e-a, .012, .9, ((a+e)/2, y+inner-.004, z), dad, r=.002)
        if door(i): a = x+D[0]/2+.12
    if L/2+c > a+.05: box(L/2+c-a, .012, .9, ((a+L/2+c)/2, y+inner-.004, z), dad, r=.002)
    box(L, inner, .10, (c, y+inner/2+.2, z+h-.13), lime('#e4dac4', 'galceil'), r=0); box(L, inner+.2, .1, (c, y+inner/2, z-.06), tiles('#a98f6b', (.4, .4), '#6f5c44', 'galtile', .35, .3, 'XY', .5, .002), r=0)
    for i, x in enumerate(X):
        mid = not rail and i == n//2; put(cdoor(D[0], D[1], mid) if door(i) else cwindow(*W), (x, y+inner+.02, z if door(i) else z+wz)); 
        if (i % 3 == 1) if rail else not mid: tube([(x+w*.32, y+inner-.03, z+h*.62), (x+w*.32, y+inner-.16, z+h*.66), (x+w*.32, y+inner-.2, z+h*.60)], .012, blackmetal()); lathe([(0, 0), (.05, .01), (.07, .06), (.05, .12), (0, .13)], (x+w*.32, y+inner-.2, z+h*.60-.13), glow('#ffdca8', 2.2, 'gallamp'), 20) if rail or not mid else None
    if rail:   # the rooms: far wall, side walls every two bays, ceiling, tube lights, a fan, a cupboard, a blackboard
        r = random.Random(seed); Y = y+inner+.22; wl = paint('#dccfae', .75, 'roomw'); box(L, .1, h, (c, Y+deep, z), wl, r=0); box(L, deep, .05, (c, Y+deep/2, z+h-.06), paint('#e6e0cf', .8, 'roomc'), r=0); box(L, deep, .05, (c, Y+deep/2, z-.02), tiles('#b9ab8d', (.4, .4), '#85775e', 'roomf', .3), r=0)
        for q in range(0, n+1, 2): box(.12, deep, h, (x0+q*w, Y+deep/2, z), wl, r=0)
        for q in range(1, n, 2):
            x = x0+q*w; box(1.2, .06, .07, (x-w*.45, Y+deep-.10, z+h-.75), glow('#f4f7ff', 5.5 if r.random() < .75 else .1, 'tube'+str(r.random() < .75)), r=.01); put(asset('fan_', lambda: fan((0, 0, 0), .4, .3)), (x, Y+deep*.45, z+h-.08), r.uniform(0, 1)); box(1.0, .42, 1.9, (x+w*.6, Y+deep-.3, z), r.choice([paint('#5d6f62', .4, 'cup1'), wood('#7a4b2a', '#4d2c17', '#a06a3d', 'cup2', 2)]), r=.01); box(1.9, .04, 1.05, (x-w*.45, Y+deep-.06, z+1.0), paint('#23342c', .8, 'bboard'), r=.004)
            [box(1.5, .4, .05, (x, Y+1.0+j*1.05, z+.75), wood('#8a5f3c', '#5f3f25', '#a87a4e', 'bench', 0, .4), r=.006) for j in range(3)]; [box(.05, .36, .75, (x+s*.68, Y+1.0+j*1.05, z), blackmetal(), r=.003) for j in range(3) for s in (-1, 1)]; point((x, Y+deep-.6, z+h-1.0), 34, '#fff3e0', .3)
def corridor(y0, z):   # what stands behind the open middle door
    w = lime('#e6e4dc', 'corr'); dg = paint('#4f6a5a', .42, 'dadog'); end = y0+18; X = 1.55; fl = terrazzo('#d6cdbb', ('#8c8478', '#efe8d8', '#6b6257'), name='corrfl', tile=.9, joint='#8a765a', size=50, rough=.13)
    dy = y0+3*3.4-1.0; dw, dh = 1.13, 2.74; rl = wood('#7a4b2a', '#4d2c17', '#a06a3d', 'corrail', 1)
    for s, a, b in ((-1, y0, y0+18), (1, y0, dy-dw/2), (1, dy+dw/2, y0+18)): box(.12, b-a, 4.1, (s*(X+.06), (a+b)/2, z), w, r=0); box(.014, b-a, 1.15, (s*(X-.005), (a+b)/2, z), dg, r=0); box(.03, b-a, .06, (s*(X-.012), (a+b)/2, z+1.15), rl, r=.004)
    box(.12, dw, 4.1-dh, (X+.06, dy, z+dh), w, r=0); s_c.ANG[0] = 2.72; put(cdoor(1.05, 2.7, True), (X+.12, dy, z), pi/2); s_c.ANG[0] = 1.25; plaque('ANATOMY', (X-.03, dy, z+3.12), 1.0, -pi/2); anat(X+.12, dy, z); box(2*X, 18, .1, (0, y0+9, z+4.05), paint('#ece4d0', .8, 'corrc'), r=0); box(2*X, 18.4, .1, (0, y0+8.8, z-.09), fl, r=0)
    for i in range(1, 5): y = y0+i*3.4-1.0; [put(cdoor(1.05, 2.7), (s*(X-.03), y, z), -s*pi/2) for s in (-1, 1) if (s, i) != (1, 3)]; box(2*X, .16, .28, (0, y+1.5, z+3.8), w, r=.02)
    for y in (y0+2.4, y0+7.4, y0+12.4): lathe([(0, 0), (.12, 0), (.17, .08), (.05, .17), (0, .17)], (0, y, z+3.0), glow('#fff6ea', 4, 'corlamp'), 36); tube([(0, y, z+3.16), (0, y, z+4.06)], .008, blackmetal(), fine=0); point((0, y, z+2.9), 34, '#f7f4ee', .12)
    wall = [(-X, 0), (X, 0), (X, 4.1), (-X, 4.1)]; extrude(wall, .14, (0, end, z), w, r=0, rot=(pi/2, 0, 0), holes=[archP(1.7, 2.9, 0, .5)[::-1]], seg=1); [box(.05, .05, 2.8, (x, end-.05, z+.5), plastic('#efe4cd', .5, 'cframe'), r=.004) for x in (-.42, 0, .42)]; [box(1.7, .05, .05, (0, end-.05, z+q), plastic('#efe4cd', .5, 'cframe'), r=.004) for q in (.5, 1.35, 2.2)]; quad(1.9, 3.2, (0, end+.3, z+2.0), glow('#f3f6ff', 7, 'endwin'))
    area((0, end-.35, z+2.0), (0, y0, z+1.2), (1.7, 2.8), 190, '#eaf1ff')
    bw = wood('#8a5a34', '#5c391f', '#ad7a4c', 'corbench', 1); [(box(.42, 1.7, .05, (-X+.26, y, z+.43), bw, r=.01), [box(.36, .05, .43, (-X+.26, y+s*.7, z), bw, r=.006) for s in (-1, 1)]) for y in (y0+3.9, y0+10.8)]
    nb = tex.Image.new('RGB', (900, 620), '#8d6a44'); d = tex.ImageDraw.Draw(nb); r = random.Random(4)
    for i in range(17): x, y, a, b = r.randint(20, 760), r.randint(20, 470), r.randint(90, 150), r.randint(110, 170); d.rectangle((x+4, y+5, x+a+4, y+b+5), fill='#5f4529'); d.rectangle((x, y, x+a, y+b), fill=r.choice(['#f6f1e4', '#fbf8ee', '#efe6cf', '#dfe9ea', '#f3dcc0'])); [d.line((x+12, y+14+q*11, x+a-r.randint(12, 45), y+14+q*11), fill='#7f7a70', width=2) for q in range(b//11-2)]; d.ellipse((x+a//2-4, y+3, x+a//2+4, y+11), fill='#b8352a')
    q = quad(1.5, 1.03, (X-.04, y0+4.0+.05, z+1.85), picture(tex.save(nb, 'noticeb.png'), .7), (pi/2, 0, -pi/2)); [box(.05, 1.6, .05, (X-.03, y0+4.05, z+a), bw, r=.006) for a in (1.31, 2.34)]
    [lathe([(0, 0), (.15, 0), (.21, .32), (.18, .32), (0, .28)], (s*(X-.3), y0+1.0, z), stone('#b0583a', '#8a3f28', 'terracotta', .8)) for s in (-1, 1)]; L = leafmat('#335a20', '#6f9636', 'potleaf2'); [points(f'corp{s}', [(s*(X-.3)+R_.gauss(0, .08), y0+1.0+R_.gauss(0, .08), z+.34+R_.uniform(0, .45)) for _ in range(26)], twig('pottw3', 14, .42, (.15, .06), L, 5), (.7, 1.2), .9, 3+s) for s in (-1, 1)]
def plaque(t_, loc, w=1.5, rot=0, hang=False):   # a teak name board with brass letters
    with since() as g:
        box(w, .04, .30, (0, 0, -.15), wood('#5f3a20', '#3f2413', '#7a4d2c', 'plaqw', 0, .35), r=.01); [text(t_, .15, (0, -.022*q, -.05), metal('#c09a52', .3, 'plaqb'), depth=.006, rot=(pi/2, 0, 0 if q > 0 else pi)) for q in ((1, -1) if hang else (1,))]
        if hang: [tube([(x, 0, .15), (x, 0, .75)], .006, blackmetal(), fine=0) for x in (-w*.4, w*.4)]
    return group(g.objs, loc, (0, 0, rot))
def poster(img_, title, col, bg='#efe6d0'):   # an old linen-backed wall chart
    W, H_ = 700, 960; im = tex.Image.new('RGB', (W, H_), bg); d = tex.ImageDraw.Draw(im); d.rectangle((0, 0, W, 90), fill=col); d.text((W//2, 46), title, font=tex.ImageFont.truetype(tex.SER, 50), fill='#f6eed9', anchor='mm'); a = tex.Image.open(img_).convert('RGBA'); a = a.crop(a.getbbox()); q = min(560/a.width, 640/a.height); a = a.resize((int(a.width*q), int(a.height*q))); im.paste(a, ((W-a.width)//2, 130+(660-a.height)//2), a); r = random.Random(title)
    for i in range(9): y = 170+i*66; s = -1 if i % 2 else 1; x = W//2+s*r.randint(60, 130); d.line((x, y, W//2+s*285, y-14), fill='#5b4a36', width=2); d.line((W//2+s*285, y-14, W//2+s*335, y-14), fill='#5b4a36', width=5)
    [d.line((60, 850+i*22, 640-(i*70 if i == 3 else 0), 850+i*22), fill='#a08d6d', width=4) for i in range(4)]; return tex.save(im, 'poster_'+title.replace(' ', '')+'.png')
def anat(x0, dy, z):   # the anatomy demonstration room: long teak table, skeleton, charts, books, microscopes, morning sun through two tall windows
    from s_t import microscope
    x1, y0, y1, H = x0+8.4, dy-2.3, dy+5.2, 4.1; w = paint('#ded5bf', .88, 'anatw'); dg = paint('#4f6a5a', .42, 'dadog'); fl = terrazzo('#bdb39f', ('#7c7468', '#ddd4c2', '#5b5247', '#a4704f'), name='anatfl', rough=.26, size=150); cy = (y0+y1)/2; Lx = x1-x0; cx = (x0+x1)/2
    box(Lx, y1-y0, .1, (cx, cy, z-.09), fl, r=0); box(Lx, y1-y0, .1, (cx, cy, z+H-.02), paint('#ece4d0', .8, 'corrc'), r=0)
    for y, s in ((y0, 1), (y1, -1)): box(Lx, .12, H, (cx, y-s*.06, z), w, r=0); box(Lx, .014, 1.15, (cx, y+s*.006, z), dg, r=0); box(Lx, .03, .06, (cx, y+s*.012, z+1.15), wood('#7a4b2a', '#4d2c17', '#a06a3d', 'corrail2', 0), r=.004)
    WY = (dy+.35, dy+3.35); ww, wh, ws = 1.5, 2.35, .95; L_ = y1-y0; extrude([(-L_/2, 0), (L_/2, 0), (L_/2, H), (-L_/2, H)], .24, (x1, cy, z), w, r=.004, rot=(pi/2, 0, pi/2), holes=[hole(y-cy, ws, ww, wh) for y in WY], seg=1); fr = plastic('#efe4cd', .5, 'cframe')
    for y in WY: window((x1+.10, y, z+ws), ww, wh, fr, 3, 3, rot=pi/2); box(.34, ww+.2, .05, (x1+.06, y, z+ws-.05), stone('#c9c1b0'), r=.008); [box(.05, .09, wh+.1, (x1-.01, y+s*(ww/2+.05), z+ws-.05), fr, r=.006) for s in (-1, 1)]; box(.06, ww+.3, .10, (x1-.01, y, z+ws+wh), fr, r=.006)
    tk = wood('#8a5630', '#5a371c', '#a9713f', 'anattable', 0, .34, 2.6); T = z+.86; tx, ty = x0+4.3, dy+1.75
    box(3.7, 1.05, .055, (tx, ty, T-.055), tk, r=.012, seg=3); box(3.4, .82, .12, (tx, ty, T-.175), tk, r=.004); [box(.09, .09, .81, (tx+a*1.62, ty+b*.38, z), tk, r=.008) for a in (-1, 1) for b in (-1, 1)]; [box(.05, .72, .07, (tx+a*1.62, ty, z+.18), tk, r=.004) for a in (-1, 1)]; box(3.2, .06, .07, (tx, ty, z+.18), tk, r=.004)
    microscope((tx+.55, ty+.05, T), pi/2+.5, 1.0); microscope((tx+1.35, ty-.15, T), pi/2-.2, 1.0); put(book(7, .045, .27, .19), (tx-.35, ty+.25, T+.024), (pi/2, pi/2, .4)); put(book(12, .036, .25, .18), (tx-.33, ty+.24, T+.066), (pi/2, pi/2, .7)); stetho((tx-.38, ty-.34, T+.002), .6)
    bn_ = bonemat(); sk = atlas('skel', bn_, only='skull|cranium|mandible|frontal|parietal|occipital|temporal|maxilla|zygomatic|nasal|sphenoid|ethmoid|teeth|tooth|incisor|canine|molar', skip='cartilage|disk'); 
    if sk:
        lo = Vector([min(v.co[i] for o in sk for v in o.data.vertices) for i in range(3)]); hi = Vector([max(v.co[i] for o in sk for v in o.data.vertices) for i in range(3)]); c_ = Vector(((lo.x+hi.x)/2, (lo.y+hi.y)/2, lo.z)); [setattr(o, 'location', -c_) for o in sk]; group(sk, (tx-.05, ty-.22, T+.012), (0, 0, -pi/2-.5)); lathe([(0, 0), (.09, 0), (.09, .012), (0, .012)], (tx-.05, ty-.22, T), wood('#4d2c17', '#2f1a0d', '#6a4022', 'skbase', 0), 48)
    from s_t import heartmodel, brainmodel
    for fn_, x_, y_, r_, h_ in ((heartmodel, tx+.18, ty+.22, -.5, .40), (brainmodel, tx+.92, ty+.20, -.9, .36)):   # the teaching heart and brain on their stands
        with since() as g_: fn_()
        bpy.context.view_layer.update(); Z = [(o.matrix_world @ Vector(c)).z for o in g_.objs if o.type == 'MESH' for c in o.bound_box]; q_ = h_/(max(Z)-min(Z)); group(g_.objs, (x_, y_, T-min(Z)*q_), (0, 0, r_), q_)
    st_ = asset('anstool', lambda: (lathe([(0, .60), (.17, .60), (.175, .615), (.17, .64), (0, .645)], m=tk, seg=48), [tube([(.12*cos(a), .12*sin(a), .60), (.20*cos(a), .20*sin(a), 0)], .016, tk, fine=0, seg=12) for a in [pi/4+i*pi/2 for i in range(4)]], [tube([(.17*cos(a), .17*sin(a), .22), (.17*cos(a+pi/2), .17*sin(a+pi/2), .22)], .010, tk, fine=0, seg=8) for a in [pi/4+i*pi/2 for i in range(4)]]))
    [put(st_, (tx+a, ty+b*.86, z), i*.7) for i, (a, b) in enumerate(((-1.2, -1), (-.3, -1.05), (.7, -.98), (1.4, -1.06), (-.8, 1.05), (.35, 1), (1.2, 1.04)))]
    skeleton((x1-.70, dy+1.86, z+.04), -pi/2+.25)
    for i, (f, t, c) in enumerate((('ch_heart.png', 'THE HEART', '#7a2f2a'), ('ch_brain.png', 'THE BRAIN', '#2f5a56'), ('ch_skel.png', 'THE SKELETON', '#6a4a22'))): p_ = picture(poster('/home/user/r/'+f, t, c), .75); quad(1.0, 1.37, (x0+3.1+i*1.45, y1-.012, z+2.25), p_); [tube([(x0+2.58+i*1.45, y1-.02, z+q), (x0+3.62+i*1.45, y1-.02, z+q)], .013, tk, fine=0, seg=10) for q in (1.56, 2.94)]
    bb = paint('#22332b', .8, 'bboard'); box(2.7, .03, 1.25, (x0+1.4 if 0 else x0+3.0, y0+.02, z+1.3), bb, r=.003); [box(2.8, .05, .05, (x0+3.0, y0+.025, z+q), tk, r=.004) for q in (1.27, 2.55)]
    for sx in (x0+5.6, x0+7.0):   # glazed book cases
        [box(.03, .36, 2.2, (sx+a*.62, y0+.19, z), tk, r=.004) for a in (-1, 1)]; [box(1.24, .34, .028, (sx, y0+.19, z+q), tk, r=.003) for q in (.06, .5, .94, 1.38, 1.82, 2.19)]; [bookrow(sx-.58, sx+.58, y0+.16, z+q+.028, int(sx*10)+i, .3, .93) for i, q in enumerate((.5, .94, 1.38, 1.82))]
    gx, gl_ = x0+3.7, y1-.24   # a low teak cabinet under the charts with specimen jars
    box(4.6, .44, .04, (gx, gl_, z+.86), tk, r=.006); box(4.5, .40, .80, (gx, gl_, z+.06), tk, r=.004); [box(.72, .02, .70, (gx-1.88+i*.752, gl_-.205, z+.11), tk, r=.008) for i in range(6)]; [lathe([(0, 0), (.012, 0), (.014, .012), (0, .02)], (gx-1.88+i*.752+(.28 if i % 2 == 0 else -.28), gl_-.22, z+.5), brass(), seg=20) for i in range(6)]
    jg = glass('#ffffff', .0); lid = plastic('#1c1d1e', .35, 'jarlid'); r_ = random.Random(4)
    def jar(R_, h, liq, org): 
        lathe([(0, 0), (R_, 0), (R_*1.0, h*.02), (R_, h*.9), (R_*.86, h), (0, h)], m=mat('jar'+liq, col=liq, rough=.03, Transmission_Weight=.93, IOR=1.12), seg=40); lathe([(R_*.93, h*.985), (R_*.95, h*1.09), (0, h*1.10), (0, h*.985)], m=lid, seg=40)
        V = [(R_*.52*sin(t)*cos(a)*(1+.16*sin(3*a+t*4)), R_*.46*sin(t)*sin(a)*(1+.14*cos(2*a+5*t)), h*(.45-.30*cos(t))) for t in [pi*i/12 for i in range(13)] for a in [2*pi*j/18 for j in range(18)]]; mesh('spec', V, [(i*18+j, i*18+(j+1) % 18, (i+1)*18+(j+1) % 18, (i+1)*18+j) for i in range(12) for j in range(18)], mat('spec'+org, col=org, rough=.5, Subsurface_Weight=.2), None, True)
    J_ = [asset(f'jar{i}', lambda q=q: jar(*q)) for i, q in enumerate(((.085, .27, '#fdf6dc', '#c98f78'), (.07, .21, '#fdf8e6', '#b86f5f'), (.10, .33, '#fbf0cc', '#d2ad92')))]
    for i in range(11): put(J_[r_.randint(0, 2)], (gx-2.05+i*.41+r_.uniform(-.05, .05), gl_+r_.uniform(-.05, .06), z+.90), r_.uniform(0, 6), r_.uniform(.9, 1.1)); 
    [quad(.075, .045, (gx-2.05+i*.41, gl_-.13, z+.925), paint('#efe6cf', .8, 'jarlabel')) for i in range(0)]
    for fx in (x0+2.3, x0+6.0): put(asset('fan_', lambda: fan((0, 0, 0), .4, .3)), (fx, ty, z+H-.03), .4)
    [put(tr_, (x, y, 0), r_, s_) for tr_, x, y, r_, s_ in ((tree('ashy', 'Ash Large', 9, 13, leafmat('#2f4a1e', '#5f7d33', 'clgleaf2'), (.10, .034), 18, .6, 'oak', 4), x1+8.5, dy+7.0, 2, .8), (tree('rain', 'Oak Large', 21, 12, leafmat('#35521b', '#74903a', 'clgleaf'), (.12, .045), 16, .62, 'oak', 4), x1+15, dy+2.5, 1, .8))]
    for y in WY: portal((x1+.05, y, z+ws+wh/2), (x0, y, z+1.2), (ww, wh)); spot((x1+5.2, y-3.9, z+5.0), (x1-2.2, y+.35, z+.55), 15000, '#ffdcae', 30, .15, .05).data.__setattr__('energy', 42000); area((x1-.16, y, z+ws+wh/2), (x0, y+.2, z+.9), (ww-.1, wh-.1), 88, '#e2ebff')
    area((x0+1.2, dy, z+3.6), (tx, ty, z+.8), (1.4, 1.4), 14, '#fff3e2')
def grounds():
    st = stone('#c4b79c', '#93866c', 'coping', .75); water(4.6, 21, (0, -17.4, -.13), wave=.0045, scale=3); [box(.55, 22.2, .28, (s*2.55, -17.4, -.2), st, r=.035) for s in (-1, 1)]; [box(4.54, .55, .28, (0, y, -.2), st, r=.035) for y in (-6.6, -28.2)]; box(4.8, 21.4, .02, (0, -17.4, -.6), stone('#40554c', '#2d3f38', 'poolbed'), r=0)
    pv = tiles('#b9a888', (.6, .6), '#75674f', 'paving2', .8, .42, 'XY', .5, .006); [box(2.3, 40, .06, (s*3.95, -24, -.05), pv, r=0) for s in (-1, 1)]; box(120, 7.4, .058, (0, -3.45, -.05), pv, r=0); box(10.2, 16.3, .058, (0, -36.65, -.049), pv, r=0)
    def lw(n, b): p = n.pos(); a = n.noise(.5, 6, .65, p); c = n.mix(n.ramp(a, (.35, 0), (.7, 1)), '#4d5a26', '#77703a'); c = n.mix(n.ramp(n.noise(2.2, 6, .7, p), (.60, 0), (.72, .8)), c, '#8f7a52'); n.set(b, 'Base Color', n.mix(n.math('MULTIPLY', n.noise(40, 5, .7, p), .6), c, '#39401d', 'MULTIPLY')); n.set(b, 'Normal', n.bump(n.noise(60, 6, .8, p), .02, .8))
    lm_ = mat('lawn2', lw, rough=1); [grid(40, 40, 1, 1, lambda x, y: -.03, lm_, (s*25.2, -27.2, 0)) for s in (-1, 1)]; grid(900, 900, 1, 1, lambda x, y: -.3, lm_, (0, 300, 0))
    kp = lambda x, y: fbm(x*.6, y*.6, 3, 4) > -.35
    for s in (-1, 1): a = sorted((s*5.7, s*17.5)); turf((a[0], -40, a[1], -7.3), 34000, .055, 11+s, '#56652a', '#8c8b45', sc=(.55, 1.25), keep=kp)
    [hedge(s*5.35-.25, s*5.35+.25, -40, -7.6, .5, 1+s) for s in (-1, 1)]
    dl = mat('dryleaf', lambda n, b: n.set(b, 'Base Color', n.mix(n('ShaderNodeObjectInfo').outputs['Random'], '#8a5a28', '#b98d45')), rough=.8); r = random.Random(8)
    def lf(): v, f = leafmesh(.10, .05, .3, dl); mesh('dl', v, f, dl, None, True)
    a_ = asset('dleaf', lf); [put(a_, (x, y, .012), (r.uniform(-.3, .3), r.uniform(-.3, .3), r.uniform(0, 6)), r.uniform(.6, 1.2)) for x, y in [(r.choice((-1, 1))*r.uniform(2.9, 5.0), -r.uniform(3, 38)) for _ in range(150)]+[(r.uniform(-14, 14), -r.uniform(1, 6)) for _ in range(120)]]
from p import leafmesh
def trees():
    leafmat('#3a5320', '#728238', 'palmleaf', .38)
    lm = leafmat('#35521b', '#74903a', 'clgleaf'); l2 = leafmat('#2f4a1e', '#5f7d33', 'clgleaf2'); T1 = tree('rain', 'Oak Large', 21, 12, lm, (.12, .045), 16, .62, 'oak', 4); T2 = tree('ashy', 'Ash Large', 9, 13, l2, (.10, .034), 18, .6, 'oak', 4)
    for x, y, s, r, t in ((-13.5, -11.5, .85, 0, T1), (14.2, -12.5, .9, 2, T2), (-21, -5.5, .8, 1, T2), (22, -6, .8, 3, T1), (-33, 6, 1.1, 0, T1), (34, 8, 1.1, 1, T2), (-9, 26, 1.3, 2, T1), (15, 30, 1.4, 4, T2), (-24, 28, 1.35, 1, T2), (28, 27, 1.35, 3, T1), (0, 40, 1.3, 5, T2), (-13, -27, .8, 4, T2), (-40, 30, 1.5, 2, T1), (44, 34, 1.5, 0, T2), (-16, 44, 1.5, 3, T2), (18, 46, 1.5, 1, T1), (-30, 56, 1.7, 2, T2), (34, 58, 1.7, 5, T1), (3, 60, 1.7, 0, T1), (-55, 50, 1.7, 4, T1), (60, 52, 1.7, 2, T2)): put(t, (x, y, 0), r, s)
    for i, (x, y) in enumerate(((-7.8, -8.6), (7.8, -8.6), (-7.8, -17.5), (7.8, -17.5), (-7.8, -27), (7.8, -27))): put(palm(i % 2+1, 8.5), (x, y, 0), i*1.9, .92+.05*(i % 3))
def campus():   # what stands behind: hospital blocks with water tanks, softened by the morning air
    r = random.Random(12)
    def wn(n, b):
        p = n.pos(); s = n('ShaderNodeSeparateXYZ', {0: p}); q = n('ShaderNodeTexBrick', {'Vector': n('ShaderNodeCombineXYZ', {0: n.math('ADD', s.outputs[0], s.outputs[1]), 1: s.outputs[2]}), 'Scale': 1, 'Mortar Size': .62, 'Mortar Smooth': 0, 'Brick Width': 3.2, 'Row Height': 3.3, 'Color1': (0, 0, 0, 1), 'Color2': (1, 1, 1, 1)}, offset=0); a = n.noise(.2, 6, .7, p); n.set(b, 'Base Color', n.mix(q.outputs['Fac'], '#4c5553', n.mix(a, '#cbbd9f', '#9c8e74')))
    w = mat('blocks', wn, rough=.8); tk = plastic('#23282a', .6, 'tank')
    for x, y, a, h in ((-62, 120, 34, 17), (-24, 150, 40, 22), (22, 135, 30, 15), (58, 125, 38, 20), (96, 170, 44, 30), (-108, 160, 50, 26), (0, 210, 60, 30), (-60, 230, 40, 40), (52, 240, 46, 44), (135, 230, 40, 38), (-150, 240, 50, 36)): box(a, 16, h, (x, y, 0), w, r=.02); box(a+.6, 16.6, .8, (x, y, h), w, r=.02); [cyl(1.3, 2.2, (x+r.uniform(-a*.4, a*.4), y-3, h+.8), tk, seg=20) for _ in range(3)]; box(5, 5, 3.5, (x+a*.2, y, h+.8), w, r=.02)
    for y, a_ in ((14, .04), (45, .20), (100, .38), (145, .36), (200, .42)): haze(y, '#f3e4c4', a_, 62, 0, 1400)
    grid(2400, 1, 240, 1, lambda x, z: Vector((x, 0, (z+.5)*(95*(.45+.7*fbm(x*.003+3, 3, 0, 5))))), mat('hillc', col='#6f8074', rough=1), (0, 700, 0)); haze(690, '#f3e4c4', .62, 170, 0, 4000)
def college2():
    k.reset(); br = brick2(); tr = lime(); dm = lime('#e9dfca', 'domelime'); pl = stone('#a8977b', '#7a6c55', 'plinth2', .85)
    box(62, 14, .98, (0, 7, 0), pl, r=.03); box(62.2, .16, .12, (0, .02, .86), tr, r=.02); box(56, 11, .3, (0, 6.7, 8.72), pl, r=0)
    for s in (-1, 1):
        a, b = (6, 26) if s > 0 else (-26, -6); arc2(a, b, 8, 1.0, 4.2, .4, br, tr, seed=3+s); arc2(a, b, 8, 5.2, 3.7, .4, br, tr, seed=7+s); box(20.2, .3, .7, (s*16, .45, 8.9), tr, r=.03); box(20.3, .42, .12, (s*16, .45, 9.55), tr, r=.02); [chhatri((s*x, 1.3, 9.3), .62, dm, tr) for x in (11, 21)]; box(4.0, 5, 10.0, (s*27.6, 2.2, 1), br, r=.01); chhatri((s*27.6, 2.2, 11.0), 1.5, dm, tr)
        tube([(s*6.95, .30, 8.9), (s*6.95, .30, 1.15), (s*6.95, .12, .95)], .055, plastic('#6d6a60', .6, 'pipe'), fine=0, seg=12); [box(.18, .06, .04, (s*6.95, .33, z), blackmetal(), r=.004) for z in (2.4, 4.4, 6.4, 8.2)]
    arc2(-6, 6, 3, 1.0, 5.0, -1.8, br, tr, aw=.66, ah=.82, rail=False, inner=3.4); arc2(-6, 6, 5, 6.0, 3.9, -1.8, br, tr, inner=3.4, deep=4); corridor(1.84, 1.0)
    box(13.2, 2.3, .955, (0, -.65, 0), pl, r=.01); box(13.0, .3, .06, (0, -1.72, .945), lime('#cfc2a6', 'nosing'), r=.02)
    [box(1.15, 1.0, 10.2, (s*6.1, -1.6, .9), br, r=.02) for s in (-1, 1)]; [box(1.3, 1.15, .22, (s*6.1, -1.6, z), tr, r=.03) for s in (-1, 1) for z in (1.0, 5.85, 9.7)]; box(13.6, .5, .8, (0, -1.6, 9.9), tr, r=.03); box(13.9, .72, .14, (0, -1.6, 10.68), tr, r=.03)
    extrude([(-3.2, 0), (3.2, 0), (2.4, 1.3), (1.1, 2.1), (0, 2.35), (-1.1, 2.1), (-2.4, 1.3)], .4, (0, -1.4, 10.8), br, r=.02, rot=(pi/2, 0, 0)); tube([(x, -1.82, 10.8+z) for x, z in ((-3.25, 0), (-2.4, 1.32), (-1.1, 2.13), (0, 2.4), (1.1, 2.13), (2.4, 1.32), (3.25, 0))], .1, tr, fine=6)
    clock_big((0, -1.86, 11.85), .72); [text(c_, .46, (x, -1.87, 10.12), metal('#7d5a2c', .38, 'oldbrass'), depth=.03) for c_, x in (('MEDICAL COLLEGE', 0),)]; [chhatri((s*6.1, -1.5, 11.1), .7, dm, tr) for s in (-1, 1)]
    lathe([(4.6, 0), (4.6, .4), (4.3, .5), (4.3, 3.0), (4.7, 3.1), (4.7, 3.4)], (0, 5.2, 10.4), br, 96); [box(.35, .3, 2.5, (4.32*cos(a), 5.2+4.32*sin(a), 10.9), tr, r=.03, rot=(0, 0, a)) for a in [i*pi/10 for i in range(20)]]; [box(.5, .06, 1.5, (4.31*cos(a), 5.2+4.31*sin(a), 11.4), plastic('#2b3a3a', .12), r=.1, rot=(0, 0, a+pi/2)) for a in [i*pi/10+pi/20 for i in range(20)]]; dome((0, 5.2, 13.6), 4.45, dm, tr, 1.12, 24)
    ss = stone('#bcae92', '#8c7f66', 'step2', .75)
    for i in range(6): box(9, .38, 1.0*(6-i)/7, (0, -2.6-i*.38, 0), ss, r=.022)
    for s in (-1, 1): box(.7, 2.6, .62, (s*4.85, -3.6, 0), tr, r=.03); box(.85, 2.75, .08, (s*4.85, -3.6, .62), tr, r=.02)
    t = stone('#b0583a', '#8a3f28', 'terracotta', .8); L = leafmat('#2f5a22', '#6b9636', 'potleaf')
    for i, (x, y, z) in enumerate(((-4.85, -4.4, .7), (4.85, -4.4, .7), (-4.85, -3.0, .7), (4.85, -3.0, .7), (-3.6, -2.25, 1.0), (3.6, -2.25, 1.0))):
        lathe([(0, 0), (.15, 0), (.22, .32), (.25, .32), (.25, .38), (.215, .38), (.20, .33), (0, .33)], (x, y, z), t); points(f'pot{i}', [(x+R_.gauss(0, .09), y+R_.gauss(0, .09), z+.36+R_.uniform(0, .22)) for _ in range(22)], twig('pottw', 14, .36, (.11, .05), L, 5), (.7, 1.2), .9, i); col, dk = (('#c92f63', '#8f1a42'), ('#e2492a', '#9c2412'), ('#d9a02b', '#a06a10'))[i//2]; sm = plastic('#5f7f35', .6, 'fstem')
        for _ in range(16): dx, dy, h = R_.gauss(0, .14), R_.gauss(0, .13), R_.uniform(.28, .52); top = Vector((x+dx, y+dy, z+.36+h)); tube([(x+dx*.2, y+dy*.2, z+.34), (x+dx*.6, y+dy*.5, z+.36+h*.6), top], .003, sm, fine=4, seg=5); s_phc.bloomat(col, dk, top)
    plaque('ANATOMY', (-4, 1.54, 4.72)); plaque('PHYSIOLOGY', (4, 1.54, 4.72)); plaque('LECTURE HALL', (0, 6.6, 3.95), 1.6, 0, True); plaque('DISSECTION HALL', (0, 11.4, 3.95), 1.9, 0, True); trolley((-1.2, 7.4, 1.0), pi/2, .75, .48, .86); instruments((-1.2, 7.4, 1.865), pi/2, seed=3, w=.5)
    for s in (-1, 1): bn = asset('gbench', gbench); [put(bn, (s*4.75, y, 0), s*pi/2) for y in (-12.2, -21.5)]
    for y in (-9.3, -14.3, -19.3, -24.3): [lampost((s*3.0, y, 0)) for s in (-1, 1)]
    grounds(); trees(); campus(); ambulance((13.2, -4.0, 0), pi/2+.12); put(auto(), (-15.5, -4.3, 0), pi/2+.1)
    k.sky(24, 118, .19, 1.0, 1.9, 1); sun(27, 132, 8.0, '#ffddac', .6)
def gbench():   # cast iron and teak
    w = wood('#8a5a34', '#5c391f', '#ad7a4c', 'gteak', 0); [box(1.6, .07, .03, (0, -.02+q*.095, .43), w, r=.008) for q in range(-1, 4)]; [box(1.6, .03, .08, (0, .36+q*.03, .55+q*.12), w, r=.008) for q in range(3)]; [tube([(s*.7, -.12, 0), (s*.7, -.14, .42), (s*.7, .3, .42), (s*.7, .44, .92)], .02, blackmetal(), fine=6) or tube([(s*.7, .36, 0), (s*.7, .28, .42)], .02, blackmetal(), fine=0) for s in (-1, 1)]
VIEWS = {'far': ((5.4, -48, 7.6), (.3, 0, 7.4), 30), 'mid': ((4.1, -23, 2.4), (.2, 0, 5.8), 38), 'near': ((3.72, -11.5, 1.85), (.1, 0, 3.7), 46), 'door': ((.5, -5.2, 2.4), (0, 2, 2.95), 48), 'hall': ((0, .9, 2.6), (0, 14, 2.6), 54), 'turn': ((.35, 10.0, 2.6), (3.2, 13.6, 2.45), 48), 'anat': ((2.75, 11.25, 2.55), (9, 13.5, 2.05), 48), 'anatl': ((2.75, 11.25, 2.55), (7, 17, 2.2), 48), 'anatr': ((2.75, 11.25, 2.55), (9, 9.2, 2.1), 48)}
if __name__ == '__main__':
    w = sys.argv[1]; px = int(sys.argv[2]); sp = int(sys.argv[3]); college2(); ns = VIEWS if w == 'all' else w.split(',')
    for v in ns: l, t, f = VIEWS[v]; camera(l, t, f); k.render(f'/tmp/c2_{v}.png', (px, px*16//9), sp, exposure=.35)
