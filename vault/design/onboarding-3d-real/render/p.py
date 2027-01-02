# Props built on k.py
from k import *; import k, tex
R_ = random.Random(5); U = R_.uniform
def M(n):
    c = {'steel': steel, 'chrome': chrome, 'black': blackmetal, 'brass': brass, 'rubber': rubber}; return c[n]() if n in c else None
def leafmat(col='#3d6b24', col2='#6f9a35', name='leaf', gloss=.38):
    def f(n, b):
        r = n('ShaderNodeObjectInfo').outputs['Random']; g = n.noise(.9, 3, .5, n.pos()); c = n.mix(n.math('MULTIPLY', n.math('ADD', r, g), .5), col, col2); out = next(x for x in n.n if x.type == 'OUTPUT_MATERIAL'); n.set(b, 'Base Color', c); n.set(b, 'Coat Weight', .15); tr = n('ShaderNodeBsdfTranslucent', {0: n.mix(.55, c, '#b7d23a')}); mx = n('ShaderNodeMixShader', {0: .36}); n.l.new(b.outputs[0], mx.inputs[1]); n.l.new(tr.outputs[0], mx.inputs[2]); n.l.new(mx.outputs[0], out.inputs[0])
    return mat(name, f, rough=gloss)
def leafmesh(L=.1, W=.035, bend=.25, m=None, tip=.7, n=5):   # one leaf: a fold along the midrib, a droop, a pointed tip
    v, f = [], []
    for i in range(n+1): t = i/n; w = W*(sin(pi*t**tip)**.8)*.5 if 0 < t < 1 else 0; z = -bend*L*t*t; v += [(-w, t*L, z+w*.35), (0, t*L, z), (w, t*L, z+w*.35)]
    for i in range(n): a = i*3; f += [(a, a+1, a+4, a+3), (a+1, a+2, a+5, a+4)]
    return v, f
def twig(name, leaves=16, L=.42, leaf=(.1, .036), m=None, seed=1, spread=.9, stem='#5b4a30'):
    def fn():
        r = random.Random(seed); V, F = [], []; lv, lf = leafmesh(*leaf)
        for i in range(leaves):
            t = (i+.6)/leaves; a = r.uniform(-.35, .35)+(1 if i % 2 else -1)*spread*(1-.45*t); s = r.uniform(.75, 1.15)*(1-.3*t); mt = Matrix.Translation((r.uniform(-.01, .01), t*L, .05*L*sin(t*2)-.18*L*t*t))@Euler((r.uniform(-.9, .35), r.uniform(-.7, .7), a)).to_matrix().to_4x4()@Matrix.Scale(s, 4); b = len(V); V += [mt@Vector(p) for p in lv]; F += [tuple(b+q for q in x) for x in lf]
        o = mesh(name, V, F, m or leafmat(), None, True); o.pass_index = 8; tube([(0, t*L, .05*L*sin(t*2)-.18*L*t*t) for t in (0, .3, .6, .95)], .0035, plastic(stem, .8, 'stem'+stem), fine=3, seg=4)
    return asset(name, fn)
def bark(kind='oak'):
    def f(n, b):
        p = A+'ez/ez-tree/src/lib/assets/bark/'+kind; u = n.map(n.uv(), (1, .1, 1)); c = n('ShaderNodeTexImage', {'Vector': u}, image=img(p+'_color_1k.jpg')); nm = n('ShaderNodeTexImage', {'Vector': u}, image=img(p+'_normal_1k.jpg')); nm.image.colorspace_settings.name = 'Non-Color'; n.set(b, 'Base Color', n.mix(.5, c.outputs[0], '#8a7a66', 'MULTIPLY')); n.set(b, 'Normal', n('ShaderNodeNormalMap', {'Color': nm.outputs[0], 'Strength': 1.2}).outputs[0])
    return mat('bark'+kind, f, rough=.9)
def points(name, pts, tw, sc=(.7, 1.3), up=.6, seed=0):   # sets twigs on points with a random turn, through geometry nodes
    me = bpy.data.meshes.new(name); me.from_pydata(pts, [], []); o = bpy.data.objects.new(name, me); link(o); g = bpy.data.node_groups.new(name, 'GeometryNodeTree'); g.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry'); g.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry'); n = N(g); i = n('NodeGroupInput'); u = n('NodeGroupOutput'); ci = n('GeometryNodeCollectionInfo', transform_space='RELATIVE'); ci.inputs['Collection'].default_value = tw
    def rnd(typ, lo, hi, sd):
        x = n('FunctionNodeRandomValue', data_type=typ); mn = [i for i in x.inputs if i.name == 'Min' and i.enabled][0]; mx = [i for i in x.inputs if i.name == 'Max' and i.enabled][0]; mn.default_value = lo; mx.default_value = hi; [i for i in x.inputs if i.name == 'Seed'][0].default_value = sd; return [o_ for o_ in x.outputs if o_.enabled][0]
    rv = rnd('FLOAT_VECTOR', (-up, -up, 0), (up, up, 6.283), seed); rs = rnd('FLOAT', sc[0], sc[1], seed+1)
    ip = n('GeometryNodeInstanceOnPoints', {'Points': i.outputs[0], 'Instance': ci.outputs[0], 'Rotation': rv, 'Scale': rs}); n.l.new(ip.outputs[0], u.inputs[0]); md = o.modifiers.new('g', 'NODES'); md.node_group = g; o.pass_index = 8; return o
def tree(name, preset='Oak Large', seed=1, height=9, m=None, leaf=(.11, .04), per=16, tw=.5, barkk='oak', dens=1, over='', sc=(.8, 1.5)):
    fn_ = f'{A}tree_{preset.replace(" ", "")}_{seed}_{abs(hash(over)) % 9999 if over else 0}.json'
    if not os.path.exists(fn_): os.system(f"cd /home/user/tools && node tree.mjs '{preset}' {seed} {fn_} '{over}' >/dev/null")
    def fn():
        d = json.load(open(fn_)); q = d['b']['p']; P = [Vector((q[i], -q[i+2], q[i+1])) for i in range(0, len(q), 3)]; h = max(p.z for p in P); s = height/h; F = d['b']['i']; uv = d['b']['u']
        o = mesh(name+'_b', [p*s for p in P], [tuple(F[i:i+3]) for i in range(0, len(F), 3)], bark(barkk), [(uv[i], uv[i+1]) for i in range(0, len(uv), 2)], True)
        l = d['l']['p']; r = random.Random(seed); C = [Vector((sum(l[i:i+12:3])/4, -sum(l[i+2:i+12:3])/4, sum(l[i+1:i+12:3])/4))*s for i in range(0, len(l), 24)]; pts = []
        for c in C:
            k_ = dens if dens >= 1 else (1 if r.random() < dens else 0)
            for j in range(int(k_)): pts.append(c+Vector((r.gauss(0, .22), r.gauss(0, .22), r.gauss(0, .2)))*(height/9))
        points(name+'_l', pts, twig(name+'_tw', per, tw, leaf, m, seed), sc, 1.0, seed)
    return asset(name, fn)
def book(i, w=.035, h=.24, d=.17, sheets=(1, 40)):   # a bound book: boards, rounded spine, block of pages; the spine faces -Y
    sd, n = sheets; path = tex.D+f'books{sd}.png'
    if not os.path.exists(path): tex.books(n, sd)
    def fn():
        i_ = i % n; pm = plastic('#e9e1cd', .9, 'pages'); box(w-.006, d-.008, h-.008, (0, .002, .004), pm, r=.001)
        cov = mat(f'cover{sd}_{i_}', lambda nn, b: (lambda t: (nn.set(b, 'Base Color', nn.mix(nn.math('MULTIPLY', nn.noise(20, 5, .7, nn.obj()), .25), t.outputs[0], '#6b5f50', 'MULTIPLY')), nn.set(b, 'Normal', nn.bump(nn.noise(500, 2, .5, nn.obj()), .0002, .4))))(nn('ShaderNodeTexImage', {'Vector': nn.uv()}, image=img(path), interpolation='Cubic')), rough=.5)
        v0, v1 = 1-(i_+.98)/n, 1-(i_+.02)/n; vs, uv, f = [], [], []; prof = [(-w/2, d/2), (-w/2, -d/2+.008)]+[(-w/2+w*t/8, -d/2+.008-.008*sin(pi*t/8)) for t in range(1, 8)]+[(w/2, -d/2+.008), (w/2, d/2)]
        for j, z in enumerate((0, h)):
            for a, (x, y) in enumerate(prof): vs.append((x, y, z)); t = (a-1)/8; uv.append((1-j, v0+(v1-v0)*(min(max(t, 0), 1) if 0 < a < len(prof)-1 else .02)))
        L = len(prof); f = [(a, a+1, a+1+L, a+L) for a in range(L-1)]; o = mesh('cov', vs, f, cov, uv, True); solid(o, .0025, 1); o.data.set_sharp_from_angle(angle=.6)
    return asset(f'book{sd}_{i}_{round(w*1000)}_{round(h*1000)}', fn)
def bookrow(x0, x1, y, z, seed=1, hmax=.27, fill=1, lean=True, sheet=(1, 40), depth=0):   # a row of books on a shelf, no two alike, one or two leaning
    r = random.Random(seed); x = x0
    while x < x1:
        w = r.choice([.022, .03, .038, .046, .058]); h = min(hmax, r.choice([.19, .215, .235, .25, .265])); 
        if x+w > x1: break
        if r.random() > fill: x += w*r.uniform(1, 3); continue
        a = r.uniform(.12, .2) if lean and r.random() < .06 else r.uniform(-.004, .004); put(book(r.randrange(40), w, h, .17, sheet), (x+w/2+abs(a)*h/2, y+r.uniform(-.008, .012)+depth, z), (0, a, r.uniform(-.02, .02))); x += w+.0015+(abs(a)*h if abs(a) > .05 else 0)
def stetho(loc=(0, 0, 0), rot=0, sc=1, col='#16181b', flat=True):   # stethoscope laid on a desk
    def fn():
        t = plastic(col, .42, 'tubing'+col, .15); ch = chrome(); P = [(0, 0, .012), (.05, .035, .008), (.12, .03, .008), (.2, -.03, .008), (.27, -.02, .009), (.31, .05, .012)]; tube(P, .0048, t, fine=12); j = Vector(P[-1])
        for s in (1, -1): tube([j, j+Vector((.035, .02*s+.012, .003)), j+Vector((.08, .05*s+.03, .004)), j+Vector((.12, .062*s+.055, .006))], .0042, t, fine=10); q = j+Vector((.12, .062*s+.055, .006)); tube([q, q+Vector((.05, .012*s+.03, .004)), q+Vector((.10, .0*s+.055, .004)), q+Vector((.135, -.028*s+.075, .006))], .0026, ch, fine=10); e = q+Vector((.135, -.028*s+.075, .006)); ball(.0055, e, plastic('#26282b', .3, 'eartip', .3), (1.2, .9, .9), 20)
        with since() as g:
            lathe([(0, .0), (.021, 0), (.0225, .0015), (.0225, .004), (.0195, .0065), (.012, .011), (.0075, .013), (.0075, .021), (.0135, .024), (.0165, .029), (.0165, .031), (.0145, .0315), (.0135, .0285), (0, .0265)], m=ch, seg=64); lathe([(.0222, .0008), (.0242, .001), (.0242, .0048), (.0222, .005)], m=plastic(col, .4, 'tubing'+col, .15)); cyl(.0036, .03, (.004, 0, .017), ch, rot=(0, pi/2, 0), bev=.0005)
        group(g.objs, (-.028, -.004, .001), (.0, 0, .35))
    return put(asset('stetho'+col, fn), loc, rot, sc)
def mug(loc, h=.095, r=.04, col='#ede4d3', drink='#2b150a', rot=0, handle=True, name=None):
    def fn():
        m = plastic(col, .18, 'glaze'+col, .5, .0003, 60); lathe([(0, 0), (r*.8, 0), (r*.9, .004), (r, h*.3), (r*1.01, h*.97), (r*.98, h), (r*.95, h*.97), (r*.93, h*.3), (r*.8, .01), (0, .008)], m=m, seg=64)
        if handle: tube([(r*.98, 0, h*.8), (r*1.5, 0, h*.82), (r*1.75, 0, h*.55), (r*1.45, 0, h*.26), (r*.98, 0, h*.2)], .0055, m)
        lathe([(0, h*.82), (r*.95, h*.82)], m=mat('drink'+drink, col=drink, rough=.06))
    return put(asset(name or 'mug'+col, fn), loc, rot)
def chai(loc, rot=0):   # the cutting-chai glass: ribbed, thick foot
    def fn():
        g = glass('#f3faf6', .01, 'chaiglass', thin=True); n = 12; ring = lambda r0, z, dep: [(r0*(1+dep*cos(n*2*pi*i/96))*cos(2*pi*i/96), r0*(1+dep*cos(n*2*pi*i/96))*sin(2*pi*i/96), z) for i in range(96)]; prof = [(.0, 0, 0), (.022, 0, 0), (.0235, .002, .02), (.026, .03, .025), (.0285, .06, .02), (.031, .074, 0), (.0325, .088, 0), (.031, .0885, 0), (.029, .074, 0), (.0245, .03, 0), (.021, .012, 0), (0, .011, 0)]; V, F = [], []
        for r0, z, dp in prof: V += ring(max(r0, 1e-4), z, dp)
        for a in range(len(prof)-1):
            for i in range(96): F.append((a*96+i, a*96+(i+1) % 96, a*96+96+(i+1) % 96, a*96+96+i))
        o = mesh('chai', V, F, g, None, True); tea = mat('tea', col='#a9764a', rough=.08, Subsurface_Weight=.5, Subsurface_Scale=.01); lathe([(0, .0115), (.0208, .0125), (.0243, .03), (.0283, .068), (0, .068)], m=tea, seg=48); lathe([(.024, .0682), (.0282, .0686), (.0283, .0675)], m=mat('foam', col='#cfa67c', rough=.6), seg=48)
    return put(asset('chai', fn), loc, rot)
def desklamp(loc, rot=0, power=26, col='#1d4a42', aim=(.0, -.12)):   # a balanced-arm lamp with springs, joints and a real shade
    with since() as g:
        m = plastic(col, .3, 'lampenamel'+col, .6, .0001); s = steel(); lathe([(0, 0), (.095, 0), (.098, .004), (.096, .016), (.08, .022), (.02, .026), (.012, .03), (.012, .06), (0, .06)], m=m); a, b, c = Vector((0, 0, .06)), Vector((-.09, 0, .36)), Vector((.14, 0, .56))
        for p, q in ((a, b), (b, c)):
            d = (q-p).normalized(); nrm = Vector((0, 1, 0)); 
            for sg in (-1, 1): tube([p+nrm*.012*sg, q+nrm*.012*sg], .004, s, fine=0)
            u = d.cross(nrm)*.02; e0, e1 = p+d*.03+u, p+d*.16+u*.5; tube([e0+(e1-e0)*(i/90)+(nrm*cos(i*1.7)+u.normalized()*sin(i*1.7))*.0055 for i in range(91)], .0011, s, fine=0, seg=4)
        for p in (a, b, c): cyl(.013, .038, (p.x, .019, p.z), s, rot=(pi/2, 0, 0))
        with since() as h:
            lathe([(.016, .10), (.022, .11), (.03, .105), (.034, .07), (.05, .045), (.078, .0), (.0765, 0), (.048, .043), (.032, .066), (.028, .1)], m=m); lathe([(.075, .0005), (.047, .0425), (.03, .064)], m=mat('lampin', col='#f6efe0', rough=.35)); ball(.024, (0, 0, .03), glow('#ffd49a', 38, 'bulb'), (1, 1, 1.25))
        group(h.objs, (c.x+.055, 0, c.z-.075), (0, -.32, 0))
    e = group(g.objs, loc, (0, 0, rot)); p = Matrix.Translation(loc)@Matrix.Rotation(rot, 4, 'Z')@Vector((c.x+.055, 0, c.z-.072)); q = Matrix.Translation(loc)@Matrix.Rotation(rot, 4, 'Z')@Vector((c.x+.055+.12, 0, 0)); spot(p, q, power, '#ffcf96', 128, .35, .02); return e
def laptop(loc, rot=0, scr=None, emit=1.4, open_=108):
    al = metal('#b4b6b8', .34, 'alu'); w, d = .31, .215
    with since() as g:
        box(w, d, .011, (0, 0, .002), al, r=.004); box(w*.9, d*.42, .0006, (0, .035, .0131), plastic('#1b1c1f', .6, 'keywell'), r=0); kb = plastic('#232428', .5, 'key')
        for r in range(5):
            x = -w*.43; 
            for c in range(14 if r < 4 else 8): kw = .0165 if r < 4 else (.0165 if c not in (3,) else .094); box(kw, .0145, .0016, (x+kw/2+.0015, .075-r*.0185, .0134), kb, r=.0012, seg=2); x += kw+.0027
        box(.1, .062, .0004, (0, -.065, .0131), metal('#a9abad', .28, 'pad'), r=0); 
        with since() as s:
            box(w, .0055, d*.98, (0, 0, 0), al, r=.0025); quad(w*.955, d*.9, (0, -.0032, d*.5), picture(scr or tex.laptop(), .12, emit, 'lapscr'+str(scr), .4)); box(w*.985, .0008, d*.955, (0, -.0026, .003), plastic('#0b0c0e', .15, 'bezel'), r=0)
        group(s.objs, (0, d/2-.002, .012), (-radians(open_-90), 0, 0))
    return group(g.objs, loc, (0, 0, rot))
def fan(loc, rod=.35, rot=.3, col='#e9e2d2', blur=0):   # the ceiling fan every Indian duty room has
    with since() as g:
        m = plastic(col, .3, 'fanenamel'+col, .4, .0001); lathe([(0, 0), (.05, 0), (.055, -.02), (.02, -.06), (.011, -.07)], m=m); cyl(.011, rod, (0, 0, -rod-.03), m); z = -rod-.03; lathe([(.012, z+.05), (.05, z+.03), (.1, z), (.108, z-.03), (.1, z-.06), (.06, z-.082), (0, z-.088)], m=m); lathe([(.1085, z-.02), (.1095, z-.03), (.1085, z-.04)], m=brass())
        for i in range(3):
            with since() as b:
                P = [(.1, -.018), (.2, -.03), (.23, -.062), (.62, -.075), (.645, -.05), (.645, .055), (.62, .07), (.23, .05), (.2, .028), (.1, .018)]; o = extrude(P, .003, (0, 0, 0), m, r=.0012); box(.13, .035, .005, (.15, 0, .002), m, r=.002)
            group(b.objs, (0, 0, z-.035), (.19, 0, rot+i*2*pi/3))
    return group(g.objs, loc)
def curtain(w, h, loc, m, folds=9, depth=.05, rot=0, seed=0, gather=0, hem=.03, tie=None):   # hanging cloth: pleats that wander and open towards the hem
    def fz(x, y):
        t = .5-y/h; u = x/w+.5; ph = u*folds*2*pi+.9*fbm(u*3+seed, t*1.2, seed)+.25*sin(t*5+u*9); a = depth*(.45+.75*t)*(1+.35*fbm(u*6+seed, 3.3, 0)); g_ = 1-gather*sin(pi*min(1, t/.62)/2)**2 if tie else 1; return Vector((x*g_-(w/2*(1-g_) if tie == 'l' else -(w/2*(1-g_)) if tie == 'r' else 0)+.012*sin(ph*2), -(a*sin(ph)+a*.28*sin(ph*2+1.2)), y))
    o = grid(w, h, max(160, int(folds*26)), 90, lambda x, y: fz(x, y), m); o.pass_index = 8; o.data.shade_smooth(); return tf(o, (loc[0], loc[1], loc[2]+h/2), (0, 0, rot))
def coat(loc, rot=0, m=None, sc=1, seed=3):   # a white coat on a hanger: sleeves, lapels, pockets, buttons
    m = m or fabric('#f1eee6', 'coatcloth', 520, .88, sheen=.2)
    with since() as g:
        n, mm = 120, 90; V, F, UV = [], [], []
        for j in range(mm+1):
            t = j/mm; z = -t*.98; sh = min(1, t/.07); w = .235*(.42+.58*sh**.6)*(1+.12*t) ; dpt = .085*(1+.45*t)
            for i in range(n+1):
                a = i/n*2*pi+.12*sin(0); s = sin(a); c = cos(a); fold = .011*t**.7*sin(a*9+seed+2.4*fbm(a*1.2, t*1.6, seed))+.009*fbm(a*2.5, t*5, seed+4); r = 1+fold*6; x = w*s*r*abs(s)**-.15 if abs(s) > 1e-3 else 0; y = -dpt*c*r; drop = -.075*(abs(s)**1.7)*(1-t)**6; V.append((x, y, z+drop)); UV.append((a*.18, z))
        for j in range(mm):
            for i in range(n): a = j*(n+1)+i; F.append((a, a+1, a+n+2, a+n+1))
        o = mesh('coat', V, F, m, UV, True); solid(o, .0025, 0)
        for s in (1, -1):
            P = [(s*.205, 0, -.085), (s*.25, .0, -.2), (s*.262, -.012, -.38), (s*.255, -.035, -.55), (s*.25, -.045, -.66)]; q = spline(P, 14); V, F, UV = [], [], []
            for j, p in enumerate(q):
                t = j/(len(q)-1); r = .068-.018*t
                for i in range(41): a = 2*pi*i/40; w = 1+.055*sin(a*4+t*16+s)*(.4+abs(sin(t*9)))+.04*fbm(a, t*9, s+seed); V.append((p.x+r*cos(a)*w*.86, p.y+r*sin(a)*w, p.z+.02*cos(a)*s*(1-t))); UV.append((i*.01, t*.6))
            for j in range(len(q)-1):
                for i in range(40): a = j*41+i; F.append((a, a+1, a+42, a+41))
            solid(mesh('sleeve', V, F, m, UV, True), .0025, 0)
            L = [(s*.0, -.1, -.30), (s*.03, -.098, -.2), (s*.085, -.082, -.075), (s*.075, -.05, -.02), (s*.045, -.055, -.012), (s*.02, -.085, -.08)]; v = [Vector(p)+Vector((0, -.012, 0)) for p in L]; solid(sub(mesh('lapel', v, [(0, 1, 2, 5), (5, 2, 3, 4)] if s > 0 else [(5, 2, 1, 0), (4, 3, 2, 5)], m, [(p.x, p.z) for p in v], True), 2), .003, 0)
            pk = grid(.13, .15, 10, 10, lambda x, y: .006*cos(x*12)*cos(y*6), m); tf(pk, (s*.12, -.118, -.62), (pi/2+.03, 0, s*.33))
        pk = grid(.085, .095, 8, 8, lambda x, y: .004*cos(x*14), m); tf(pk, (.105, -.092, -.27), (pi/2+.02, 0, .3)); tube([(0, -.112, -.29), (.004, -.121, -.6), (.0, -.13, -.97)], .0012, plastic('#cfcabd', .8, 'seam')); [cyl(.007, .003, (-.012, -.118-.006*i, -.33-.13*i), plastic('#e8e3d6', .3, 'btn'), rot=(pi/2, 0, 0)) for i in range(4)]
        tube([(-.2, 0, -.085), (-.1, 0, -.035), (0, 0, -.008), (.1, 0, -.035), (.2, 0, -.085)], .006, wood('#9b6b3f', '#6d4524', '#b98a58', 'hang')); tube([(0, 0, -.01), (0, 0, .03), (.02, 0, .055), (0, 0, .078), (-.018, 0, .062)], .0018, chrome())
    return group(g.objs, loc, (0, 0, rot), sc)

def main(name, build, fov=None, near=1.5, far=60, exposure=.35):   # python3 s_x.py <px> <spp> [x0,y0,x1,y1] : a look. python3 s_x.py final : the real thing, with its depth picture
    a = sys.argv[1:]; t = time.time(); build(); [setattr(o, 'visible_camera', False) for o in bpy.context.scene.objects if o.type == 'LIGHT' and o.data.type in ('POINT', 'SPOT')]; [setattr(o, 'visible_glossy', False) for o in bpy.context.scene.objects if o.type == 'LIGHT' and o.data.type == 'AREA' and o.location.y < -2]; print('built', round(time.time()-t, 1), flush=True)
    if a[0] == 'final':
        os.makedirs('/home/user/out', exist_ok=True); px = int(a[1]) if len(a) > 1 else 2200; spp = int(a[2]) if len(a) > 2 else 48; k.depthpass(f'/home/user/out/{name}_d.png', (700, 700), near, far); k.render(f'/home/user/out/{name}.png', (px, px), spp, exposure=exposure)
    else:
        crop = [float(x) for x in a[2].split(',')] if len(a) > 2 else None; k.render(f'/home/user/r/o_{name}{"_c" if crop else ""}.png', (int(a[0]),)*2, int(a[1]), crop=crop, exposure=exposure)
