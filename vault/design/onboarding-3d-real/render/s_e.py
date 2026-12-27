import sys; sys.path.insert(0, '/home/user/r')
from s_t import *; import k, tex, s_t
from s_a import *
TONE['cap'] = '#3a7a72'
def sm(t): t = max(0, min(1, t)); return t*t*(3-2*t)
def capsule(o=0.0):   # the StewardMD capsule: a clear half with a small hospital inside, an amber half with the mark. o: 0 closed, 1 fully open
    turn, part, near_ = sm(o/.35), sm((o-.18)/.62), sm((o-.30)/.70); studio('cap', True, 24, (0, -3.55, 1.02), (0, 0, .60), fstop=11, key=80)
    R, SEAM, TOP = .30, .53, 1.20; am = mat('amber', lambda n, b: amberf(n, b), rough=.16, Coat_Weight=1, Coat_Roughness=.03); br = brass()
    lathe([(.262, 0), (.292, 0), (.296, .006), (.276, .030), (.264, .150), (.258, .158), (.250, .158), (.250, .030), (.262, .004)], m=br, seg=160, fine=0); lathe([(.262, .146), (.271, .152), (.262, .160), (.253, .154)], m=br, seg=160)
    ro = R+.012; dome = [(ro*sin(a), .035+ro-ro*cos(a)) for a in [i*pi/2/28 for i in range(29)]]; low = lathe(dome+[(ro, SEAM-.075), (ro-.004, SEAM-.066), (ro-.004, SEAM-.054), (ro, SEAM-.045), (ro, SEAM-.004), (ro-.003, SEAM), (ro-.009, SEAM), (ro-.010, SEAM-.01), (ro-.010, .035+ro)], m=am, seg=240); low.rotation_euler.z = -.10+turn*.0
    with since() as g:   # what lives inside
        lathe([(0, SEAM-.03), (R-.012, SEAM-.03), (R-.010, SEAM+.012), (R-.014, SEAM+.018), (0, SEAM+.018)], m=mat('mossfloor', lambda n, b: (n.set(b, 'Base Color', n.mix(n.noise(70, 4, .7, n.obj()), '#5d7a2e', '#8fa851')), n.set(b, 'Normal', n.bump(n.noise(420, 3, .8, n.obj()), .003, 1))), rough=1), seg=120)
        with since() as h: t_hospital()
        ob = [x for x in h.objs if x.type != 'LIGHT']; group(ob, (0, .0, SEAM+.016), (0, 0, -.55), .44)
    point((0, -.10, SEAM+.50), 1.2, '#ffd9a0', .05)
    with since() as g2:
        gl = capglass(); D = [(R*cos(a), TOP-R+R*sin(a)) for a in [i*pi/2/30 for i in range(31)]]; lathe([(R, SEAM-.05), (R, SEAM+.2)]+D, m=gl, seg=240); lathe([(R+.002, SEAM+.002), (R+.0035, SEAM+.004), (R+.002, SEAM+.007)], m=metal('#e9f3f1', .1, 'capring'), seg=240)
    e = group(g2.objs, (0, 0, 0)); e.location = (part**2.2*.52, part*.10, part**.85*1.05); e.rotation_euler = (part*.12, part*.55, turn*.4)
    c = S_().camera; a, b = Vector((0, -3.55, 1.02)), Vector((.02, -1.05, .86)); t0, t1 = Vector((0, 0, .60)), Vector((0, 0, SEAM+.17)); loc, to = a.lerp(b, near_), t0.lerp(t1, near_); c.location = loc; c.rotation_euler = (to-loc).to_track_quat('-Z', 'Y').to_euler(); c.data.dof.focus_distance = (to-loc).length-.12; c.data.angle = radians(28.5+near_*5.5)
def capglass():   # clear hard gelatin: see-through, a pale edge where it curves away, soft window reflections
    def f(n, b):
        out = next(x for x in n.n if x.type == 'OUTPUT_MATERIAL'); lw = n('ShaderNodeLayerWeight', {'Blend': .5}).outputs[1]; e = n.math('POWER', lw, 3.2); tr = n('ShaderNodeBsdfTransparent', {'Color': '#f4fbf9'}); gs = n('ShaderNodeBsdfGlossy', {'Roughness': .02}); em = n('ShaderNodeEmission', {0: '#cfeae4', 1: .42}); fr = n('ShaderNodeFresnel', {'IOR': 1.38}); lp = n('ShaderNodeLightPath').outputs['Is Shadow Ray']; no = n.math('SUBTRACT', 1, lp)
        a = n('ShaderNodeMixShader', {0: n.math('MULTIPLY', n.math('MINIMUM', fr, .22), no)}); n.l.new(tr.outputs[0], a.inputs[1]); n.l.new(gs.outputs[0], a.inputs[2]); c = n('ShaderNodeMixShader', {0: n.math('MULTIPLY', n.math('MULTIPLY', e, .55), no)}); n.l.new(a.outputs[0], c.inputs[1]); n.l.new(em.outputs[0], c.inputs[2]); n.l.new(c.outputs[0], out.inputs[0])
    return mat('capglass', f)
def amberf(n, b):
    s = n('ShaderNodeSeparateXYZ', {0: n.obj()}); a = n.math('ARCTAN2', s.outputs[0], n.math('MULTIPLY', s.outputs[1], -1)); W = .335; u = n.math('ADD', n.math('DIVIDE', n.math('MULTIPLY', a, .312), W), .5); v = n.math('ADD', n.math('DIVIDE', n.math('SUBTRACT', s.outputs[2], .342), W), .5)
    m = n('ShaderNodeTexImage', {'Vector': n('ShaderNodeCombineXYZ', {0: u, 1: v})}, image=k.img(tex.D+'mark.png'), extension='CLIP', interpolation='Cubic').outputs[0]; c = n.mix(m, '#c9650c', '#fff3dc'); n.set(b, 'Base Color', c); n.set(b, 'Subsurface Weight', .18); n.set(b, 'Subsurface Radius', (.05, .02, .006))

def rack(loc, rot=0, sc=1):
    with since() as g:
        w = plastic('#e8ebe8', .35); [box(.19, .055, .006, (0, 0, z), w, r=.002) for z in (0, .035, .066)]; [box(.006, .055, .072, (x*.092, 0, 0), w, r=.002) for x in (-1, 1)]
        for i, c in enumerate(('#d9a021', '#7d3f9c', '#3b7fb0', '#c93a2b', '#3f9a63')): x = -.066+i*.033; lathe([(0, .008), (.0068, .015), (.0068, .10), (0, .10)], (x, 0, 0), glass('#f3f7f8', .02, 'syrb', thin=True), seg=24); cyl(.0060, .040, (x, 0, .012), mat('bloodt', col='#5a0a0c', rough=.1), seg=24, bev=0); lathe([(.0078, .092), (.0084, .094), (.0084, .110), (0, .1125)], (x, 0, 0), plastic(c, .35), seg=32)
    return group(g.objs, loc, (0, 0, rot), sc)
def centrifuge(loc, rot=0):
    with since() as g: e = enamel('#e6e8e4'); extrude(rrect(.40, .46, .06), .24, (0, 0, .012), e, r=.02); lathe([(0, 0), (.165, 0), (.17, .012), (.15, .035), (0, .045)], (0, .03, .25), glass('#b9c9cc', .05, 'cfl', 1.4), seg=96); extrude(rrect(.32, .09, .01), .006, (0, -.226, .10), plastic('#22282c', .3), r=.002, rot=(pi/2, 0, 0)); quad(.10, .045, (-.07, -.2335, .10), glow('#59e0c0', 1.0, 'cfs')); lathe([(0, 0), (.022, 0), (.02, .018), (0, .02)], (.09, -.232, .10), plastic('#c3cbcd', .4), rot=(pi/2, 0, 0)); [cyl(.018, .014, (x*.15, y*.18, 0), rubber()) for x in (-1, 1) for y in (-1, 1)]
    return group(g.objs, loc, (0, 0, rot))
def lab():   # a hospital laboratory in the morning: microscope, blood tubes, culture plates
    k.reset(); W, Y1, H = 2.5, 2.2, 2.9; wl = paint('#dfe6e1', .6); room(W, -4, Y1, H, wl, VINYL('#b3bbb4', '#98a19b'), back=False); wallhole(-1.0, 1.0, 1.25, 2.45, W, H, Y1, wl); wd = metal('#e2e5e2', .4, 'labal'); window((0, Y1+.1, 1.25), 2.0, 1.2, wd, 3, 1)
    top = stone('#2f3a3b', '#212a2b', 'labtop', .3, 8, .0004); cab = enamel('#e8ebe6'); hd = steel(); box(2*W, .68, .04, (0, Y1-.34, .87), top, r=.006); [(box(.60, .03, .72, (x, Y1-.66, .12), cab, r=.008), tube([(x+.20, Y1-.69, .74), (x+.20, Y1-.69, .60)], .006, hd)) for x in [-2.18+i*.622 for i in range(8)]]; box(2*W, .60, .12, (0, Y1-.32, 0), blackmetal(), r=0)
    microscope((-.36, Y1-.42, .91), .35, 1.35); rack((.12, Y1-.52, .91), .15, 1.5); centrifuge((.92, Y1-.36, .91), -.1); mt = M_petri = None
    for i, (x, y, z) in enumerate(((.46, .46, 0), (.46, .46, .02), (.40, .66, 0), (.58, .60, 0))): lathe([(0, 0), (.045, 0), (.045, .016), (0, .016)], (x, Y1-y, .911+z), glass('#f3f7f8', .02, 'syrb', thin=True)); cyl(.0425, .007, (x, Y1-y, .913+z), mat('agar%d' % i, col=['#d9b56a', '#8e2a24', '#e0c98f', '#8e2a24'][i], rough=.25, Subsurface_Weight=.3), bev=0)
    for z in (1.42, 1.80): [box(.80, .24, .025, (x_, Y1-.12, z), wood('#c9a47a', '#a9845b', '#dcbc93', 'labsh', 0, .5), r=.003) for x_ in (-1.62, 1.62)]
    r = random.Random(3)
    for x_ in (-1.62, 1.62):
        for z in (1.446, 1.826):
            x = -.34
            while x < .34: h = r.uniform(.14, .22); q = r.uniform(.028, .04); c = r.choice(['#8a4b1c', '#8a4b1c', '#dfe9ea', '#2f5f86']); bottle((x_+x, Y1-.12+r.uniform(-.02, .02), z), h, q, c, r.choice(['#f1efe8', '#2b2f33', '#3b7fb0', '#c9402e']), tex.label('lab%d' % r.randrange(5), ['REAGENT', 'STAIN', 'BUFFER', 'SALINE', 'ALCOHOL'][int(q*1000) % 5], '', '#f7f3e6', '#2b3a40', 700, 300, '#c9b27a'), 0, c != '#dfe9ea'); x += q*2+.02
    stool((-.30, .62, 0), .2); stool((1.35, .55, 0), 1.1, '#3f6f8f') if 0 else None; put(gltf(khr('DiffuseTransmissionPlant'), 'plant', .34), (-1.05, Y1-.30, .91), .7); clip((.52, Y1-.42, .912), .2) if 0 else None
    outside(-6, near=14); day(rot=-35, elev=33); portal((0, Y1-.02, 1.85), (0, 0, 1.4), (2.0, 1.2)); ceilinglights((-1.2, 1.2), (.2,), H, (.6, 1.2)); area((0, -3.6, 2.6), (0, 1, 1), (3, 1.4), 40, '#f4f7f5'); camera((-.05, -1.25, 1.55), (0, 1.6, 1.27), 58, fstop=6.3, focus=(-.3, 1.7, 1.1))
lab.near, lab.far, lab.exp = 1.8, 18, .3
def talk():   # a quiet consulting room: two armchairs, a warm lamp, a garden window
    k.reset(); W, Y1, H = 2.4, 2.3, 2.9; wl = paint('#c9cdbd', .7); fl = wood('#a87f58', '#80593a', '#c0966c', 'talkf', 1, .42, 1, .14, (.15, 1.4)); room(W, -4, Y1, H, wl, fl, back=False); wallhole(-1.75, .35, .55, 2.45, W, H, Y1, wl); wd = wood('#c9a47a', '#a9845b', '#dcbc93', 'talkw', 2); window((-.70, Y1+.1, .55), 2.1, 1.9, wd, 2, 1); box(2.3, .36, .04, (-.70, Y1+.06, .53), stone(), r=.008)
    cl = fabric('#e9e0cc', 'talkcurt', 240, .95); [curtain(.42, 2.5, (x, Y1-.09, .1), cl, 6, .045, seed=x) for x in (-2.02, .62)]; tube([(-2.32, Y1-.09, 2.62), (.92, Y1-.09, 2.62)], .012, brass(), fine=0)
    c = gltf(khr('SheenChair'), 'sheenchair', .86); put(c, (-.92, .75, 0), .72); put(c, (1.02, .95, 0), -.72); solid(grid(2.6, 1.9, 60, 44, lambda x, y: .004+.004*fbm(x*3, y*3, 2), fabric('#6f7f6a', 'talkrug', 120, 1, sheen=.6)), .006).location = (.02, .55, 0)
    with since() as g: w = wood('#74451f', '#432411', '#9a632f', 'deskwood', 0, .32, 1, .3); lathe([(0, 0), (.15, 0), (.155, .012), (.03, .03), (.022, .05), (.022, .42), (.05, .44)], m=w); lathe([(0, .44), (.24, .44), (.25, .45), (.25, .465), (.24, .475), (0, .475)], m=w, seg=96)
    group(g.objs, (.06, .78, 0)); box(.13, .085, .055, (.12, .82, .476), plastic('#dfe6e2', .6), r=.006, rot=(0, 0, .3)); solid(grid(.09, .07, 10, 10, lambda x, y: .03+.7*abs(x)*.6+.01*sin(y*120), mat('tissue', col='#ffffff', rough=.9)), .001).location = (.12, .82, .525); put(book(6, .03, .21, .15), (-.03, .72, .491), (pi/2, pi/2, .4)); mug((.05, .64, .475), .085, .036, '#dfd2ba', '#6b3a18')
    lm = asset('floorlamp', floorlamp); put(lm, (1.72, 1.75, 0)); sh = wood('#c9a47a', '#a9845b', '#dcbc93', 'talksh', 1, .42)
    for z in (1.15, 1.55): box(.26, 1.2, .03, (W-.13, .55, z), sh, r=.004)
    for z, sd in ((1.18, 21), (1.58, 33)):
        with since() as g: bookrow(-.55, .3, 0, 0, seed=sd, hmax=.3)
        group(g.objs, (W-.12, .55, z+.001), (0, 0, -pi/2))
    box(.62, .03, .80, (1.28, Y1-.015, 1.35), sh, r=.004); quad(.56, .74, (1.28, Y1-.032, 1.75), picture(leafart(), .6)); put(gltf(khr('DiffuseTransmissionPlant'), 'plant', .42), (-1.45, Y1-.02, .57), .3)
    outside(-6, near=13, trees=8); day(rot=-28, elev=30); portal((-.70, Y1-.02, 1.5), (0, 0, 1.2), (2.1, 1.9)); area((0, -3.6, 2.6), (0, 1, .9), (3, 1.4), 38, '#fff2e0'); camera((.0, -2.5, 1.42), (.02, 1.0, 1.10), 60, fstop=5.6, focus=(0, .8, .7))
talk.near, talk.far, talk.exp = 1.8, 20, .35
def leafart():
    im = tex.Image.new('RGB', (560, 740), '#f3ecdc'); d = tex.ImageDraw.Draw(im); d.line([(280, 660), (276, 480), (290, 300), (280, 120)], fill='#5d6f4b', width=7)
    for i in range(7):
        for s in (-1, 1): y = 600-i*70; x = 280; L = 150-i*12; pts = [(x, y)]+[(x+s*L*t, y-L*.55*t-s*0-28*sin(pi*t)) for t in [j/10 for j in range(1, 11)]]+[(x+s*L*t, y-L*.55*t+24*sin(pi*t)) for t in [j/10 for j in range(10, 0, -1)]]; d.polygon(pts, fill=['#7f9468', '#94a67a', '#6b8258'][i % 3])
    return tex.save(im, 'leafart.png')
ALL.clear(); ALL.update(lab=lab, talk=talk)
if __name__ == '__main__':
    a = sys.argv[1:]
    if a[0] == 'cap':
        px, spp = int(a[1]), int(a[2]); fr = [int(x) for x in a[3:]] or range(20); os.makedirs('/home/user/out/cap', exist_ok=True)
        for f in fr:
            out = f'/home/user/out/cap/{f:02d}.png' if px >= 800 else f'/home/user/r/o_cap{f:02d}.png'
            if px >= 800 and os.path.exists(out): continue
            random.seed(4); R_.seed(5); capsule(f/19); k.render(out, (px, px), spp, exposure=.3, glare=0)
    elif a[0] == 'capstill': random.seed(4); R_.seed(5); capsule(0); k.depthpass('/home/user/out/t/cap_d.png', (420, 420), 3.1, 5.2); k.render('/home/user/out/t/cap.png', (1100, 1100), int(a[1]), exposure=.3, glare=0)
    else: go(ALL)
