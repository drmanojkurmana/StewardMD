import sys; sys.path.insert(0, '/home/user/r')
from s_c import *; import k, tex
def ortho():   # bones and joints: the plaster room with its skeleton, light box and traction bed
    k.reset(); W, Y1, H = 2.5, 2.3, 3.0; wl = paint('#cbd0c6', .6); room(W, -4, Y1, H, wl, terrazzo('#c9c1b1', size=80, tile=.8), back=False); wallhole(-2.2, -.75, .95, 2.5, W, H, Y1, wl); window((-1.475, Y1+.1, .95), 1.45, 1.55, enamel('#eeece4'), 2, 1); box(1.65, .36, .04, (-1.475, Y1+.06, .93), stone(), r=.008)
    skeleton((-.42, 1.55, .04), .22); lb = steel(); box(1.5, .09, .62, (.62, Y1-.045, 1.38), lb, r=.012); 
    for i, (nm, fn) in enumerate((('knee', kneefilm), ('hip', hipfilm), ('hand', handfilm))): quad(.44, .54, (.14+i*.48, Y1-.0925, 1.69), picture(fn(), .3, 2.6))
    couch((1.35, .95, 0), 0); tr = steel()
    [tube([(1.02, y, .6), (1.02, y, 2.05)], .016, tr, fine=0) for y in (-.02, 1.92)]; tube([(1.02, -.02, 2.05), (1.02, 1.92, 2.05)], .016, tr, fine=0); [cyl(.045, .02, (1.02, y, 1.96), blackmetal(), rot=(0, pi/2, 0)) for y in (.0, .9)]; cable([(1.05, .9, 1.2), (1.05, .9, 1.95), (1.05, .5, 2.0), (1.05, .02, 1.96), (1.05, -.04, 1.2)], .003, '#e9e4d2'); [cyl(.045, .05, (1.05, -.04, 1.0+i*.055), blackmetal()) for i in range(3)]
    trolley((-1.45, .25, 0), .3, .85, .5, .86); plaster_((-1.45, .25, .865), .3); [crutch((2.32-i*.10, 1.95+.05*i, 0), (.10, .04+.03*i, .1)) for i in range(2)]; stool((-.1, -.35, 0), .4); kneemodel((-1.55, Y1+.02, .97), .3)
    outside(-6, near=14); day(rot=-38, elev=33, sp=11); portal((-1.47, Y1-.02, 1.7), (-.5, 0, 1.4), (1.45, 1.55)); area((.8, -3.6, 2.7), (0, 1, 1), (3, 1.5), 66, '#fff1de'); camera((.0, -2.6, 1.45), (.02, 1.0, 1.24), 60, fstop=6.3, focus=(-.2, 1.2, 1.2))
ortho.exp = .45
def boneart(name, draw, w=560, h=700):
    im = tex.Image.new('L', (w, h), 10); d = tex.ImageDraw.Draw(im); draw(im, d); im = im.filter(tex.ImageFilter.GaussianBlur(2)); import numpy as np; a = np.asarray(im).astype(float); g = np.random.default_rng(1).normal(0, 3, a.shape); a = np.clip(a+g, 0, 255).astype('uint8'); im = tex.Image.fromarray(a); return tex.save(tex.Image.merge('RGB', [im.point(lambda p: int(p*.86+8)), im.point(lambda p: int(p*.95+11)), im.point(lambda p: min(255, int(p+24)))]), name+'.png')
def xray(name, rx, view=(0, 0, 0), w=.4, at=(0, 0, 1), soft=.0):   # a film made from the real bones: every surface the ray crosses adds a little white
    path = tex.D+name+'.png'
    if os.path.exists(path): return path
    import re, numpy as np; L = [q for q in json.load(open(A+'bp/skel.json')) if re.search(rx, q['n'])]; W, H = 560, 700; acc = np.zeros((H, W)); R = Euler(view).to_matrix(); s = W/w
    for q in L:
        P = np.array(q['p']).reshape(-1, 3)-np.array(at); P = P@np.array(R).T; X = P[:, 0]*s+W/2; Z = H/2-P[:, 2]*s; T_ = np.array(q['i']).reshape(-1, 3); Yv = P[:, 1]
        dep_f = np.full((H, W), 1e9); dep_b = np.full((H, W), -1e9)
        for a, b, c in T_:
            x0, x1 = int(max(0, min(X[a], X[b], X[c]))), int(min(W-1, max(X[a], X[b], X[c])))+1; y0, y1 = int(max(0, min(Z[a], Z[b], Z[c]))), int(min(H-1, max(Z[a], Z[b], Z[c])))+1
            if x1 <= x0 or y1 <= y0: continue
            gx, gy = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); D = (X[b]-X[a])*(Z[c]-Z[a])-(X[c]-X[a])*(Z[b]-Z[a])
            if abs(D) < 1e-6: continue
            u = ((gx-X[a])*(Z[c]-Z[a])-(X[c]-X[a])*(gy-Z[a]))/D; v = ((X[b]-X[a])*(gy-Z[a])-(gx-X[a])*(Z[b]-Z[a]))/D; ins = (u >= -.02) & (v >= -.02) & (u+v <= 1.02); y = Yv[a]+u*(Yv[b]-Yv[a])+v*(Yv[c]-Yv[a]); sf = dep_f[y0:y1, x0:x1]; sb = dep_b[y0:y1, x0:x1]; sf[ins] = np.minimum(sf[ins], y[ins]); sb[ins] = np.maximum(sb[ins], y[ins])
        t = np.where(dep_b > dep_f, dep_b-dep_f, 0); acc += np.where(t > 0, 0.30+t*9.0, 0)   # shell plus the thickness of the bone
    from PIL import Image, ImageFilter; b = Image.fromarray((np.clip(1-np.exp(-acc*1.05), 0, 1)*225).astype('uint8')); halo = b.filter(ImageFilter.GaussianBlur(26)); a = np.maximum(np.asarray(b.filter(ImageFilter.GaussianBlur(1.2))).astype(float), np.clip(np.asarray(halo).astype(float)*.55, 0, 74))+14; a += np.random.default_rng(2).normal(0, 3.5, a.shape); im = Image.fromarray(np.clip(a, 0, 255).astype('uint8')); im = Image.merge('RGB', [im.point(lambda p: int(p*.86+6)), im.point(lambda p: int(p*.95+9)), im.point(lambda p: min(255, int(p+18)))]); return tex.save(im, name+'.png')
def kneefilm(): return xray('kneefilm', '^(Right|Left)? ?(right|left)? ?(femur|tibia|fibula|patella)$|(Femur|Tibia|Fibula|Patella)', at=(.085, 0, .485), w=.24)
def hipfilm(): return xray('hipfilm', 'hip bone|femur|sacrum|coccyx|Fifth lumbar|Fourth lumbar', at=(0, 0, .93), w=.42)
def handfilm(): return xray('handfilm', '(phalanx|metacarpal|scaphoid|lunate|triquetral|pisiform|trapez|capitate|hamate|radius|ulna)', at=HANDAT, w=.20)
HANDAT = (.36, -.0, .78)
def couch(loc, rot=0, col='#3f6f6a'):
    with since() as g: s = steel(); box(.68, 1.86, .06, (0, 0, .62), s, r=.01); cushion(.68, 1.30, .09, (0, -.27, .72), leather(col, None, .4), e=.12, wrinkle=.0015, pinch=0); cushion(.68, .56, .09, (0, .64, .83), leather(col, None, .4), (.45, 0, 0), e=.14, wrinkle=.0015, pinch=0); [box(.045, .045, .62, (x*.30, y*.86, 0), enamel(), r=.006) for x in (-1, 1) for y in (-1, 1)]; box(.62, 1.7, .03, (0, 0, .22), enamel(), r=.006); solid(grid(.56, 1.2, 30, 60, lambda x, y: .003*fbm(x*9, y*3, 2, 4)+.001, mat('paperroll', col='#f3f1ea', rough=.85), (0, -.26, .768)), .0008); pillow((0, .66, .93), .5, .3, .1, rot=(.45, 0, 0))
    return group(g.objs, loc, (0, 0, rot))
def plaster_(loc, rot=0):
    with since() as g:
        gz = fabric('#f3f0e6', 'plasterroll', 150, 1); 
        for i, (x, y) in enumerate(((-.3, .06), (-.19, .10), (-.24, -.04), (-.08, .05))): lathe([(.008, 0), (.036, 0), (.038, .004), (.038, .096), (.036, .10), (.008, .10), (.008, 0)], (x, y, 0) if i != 2 else (x-.04, y-.06, .038), gz, rot=(0, 0, 0) if i != 2 else (0, pi/2, .5))
        lathe([(0, 0), (.11, 0), (.14, .06), (.145, .062), (.137, .06), (.108, .005), (0, .004)], (.14, .02, 0), steel()); lathe([(0, .035), (.124, .036)], (.14, .02, 0), mat('plasterwater', col='#dcdcd2', rough=.05)); c = metal('#d4d7d8', .2, 'instr'); [tube([(-.02+s*.015, -.18, .008), (.0, -.12, .008), (.0-s*.006, -.05, .008)], .004, c) for s in (-1, 1)]
        q = spline([(.26, -.15, .04), (.20, -.13, .045), (.12, -.10, .05), (.02, -.09, .045)], 12); 
    return group(g.objs, loc, (0, 0, rot))
def crutch(loc, rot):
    with since() as g:
        w = wood('#c39a68', '#a27a48', '#d9b684', 'crutchw', 2, .4); [tube([(s*.075, 0, 1.18), (s*.07, 0, .75), (s*.012, 0, .42)], .011, w) for s in (-1, 1)]; tube([(0, 0, .5), (0, 0, .03)], .012, w, fine=0); cyl(.019, .04, (0, 0, 0), rubber()); tube([(-.09, 0, 1.19), (0, 0, 1.175), (.09, 0, 1.19)], .022, leather('#6b4a30')); tube([(-.075, 0, .78), (.075, 0, .78)], .015, rubber(), fine=0)
    return group(g.objs, loc, rot)
def kneemodel(loc, rot=0, sc=1):   # the knee cut out of the real skeleton, on a wooden foot
    def fn():
        import re; B_ = bonemat(); al = atlas('skel', B_, only='(?i)femur|tibia|fibula|patella'); ob = [o for o in al if sum(v.co.x for v in o.data.vertices)/len(o.data.vertices) > 0]; [bpy.data.objects.remove(o) for o in al if o not in ob]
        lo, hi = .37, .62
        for o in ob:
            bm = bmesh.new(); bm.from_mesh(o.data)
            for z, nz in ((lo, -1), (hi, 1)): r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, nz), clear_outer=True); e = [x for x in r['geom_cut'] if isinstance(x, bmesh.types.BMEdge)]; e and bmesh.ops.contextual_create(bm, geom=e)
            bm.to_mesh(o.data); bm.free()
        c = [v.co for o in ob for v in o.data.vertices]; cx, cy = sum(v.x for v in c)/len(c), sum(v.y for v in c)/len(c)
        for o in ob: o.location = (-cx, -cy, -lo+.05)
        cyl(.012, .05, (0, 0, .015), chrome()); lathe([(0, 0), (.075, 0), (.08, .006), (.076, .016), (0, .018)], m=wood('#74451f', '#432411', '#9a632f', 'deskwood', 0, .32, 1, .3))
    return put(asset('kneemodel', fn), loc, rot, sc)
def eye():   # eye clinic: a dark room and the slit lamp's blade of light
    k.reset(); W, Y1, H = 2.4, 2.4, 2.9; wl = paint('#6f7f86', .6); room(W, -4, Y1, H, wl, wood('#7b5a3e', '#543a26', '#94704e', 'eyefloor', 1, .4, 1, .12, (.14, 1.3)), paint('#8d9799', .8)); 
    slitlamp((0, .75, 0), .0); eyechair((-1.05, 1.35, 0), 1.0); stool((.95, .15, 0), .5)
    im = tex.Image.new('RGB', (520, 1000), '#fbf8ee'); d = tex.ImageDraw.Draw(im); rows = ['E', 'F P', 'T O Z', 'L P E D', 'P E C F D', 'E D F C Z P', 'F E L O P Z D']; y = 110
    for i, r in enumerate(rows): s = int(190*.70**i)+14; d.text((260, y), r, font=tex.ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', s), fill='#14130f', anchor='mm'); y += s*1.05+34
    box(.50, .07, .92, (-1.55, Y1-.035, 1.28), blackmetal(), r=.01); quad(.44, .85, (-1.55, Y1-.0725, 1.74), picture(tex.save(im, 'snellen.png'), .4, 2.2)); eyewall((1.35, Y1-.02, 1.65)); box(1.2, .42, .76, (1.6, 2.1, 0), wood('#8b6748', '#644630', '#a7815d', 'eyecab', 0, .4), r=.008); put(gltf(khr('DiffuseTransmissionPlant'), 'plant', .34), (2.0, 2.1, .76), .7); lenscase((1.35, 2.05, .76))
    put(asset('floorlamp', floorlamp), (-2.12, 2.05, 0)); area((-1.6, -2.6, 2.6), (0, .8, 1.1), (1.4, 1.0), 30, '#cfe0ff'); area((1.8, -2, 2.6), (.3, .8, 1.1), (.8, .8), 26, '#ffd6a8'); world((.3, .4, .5), .06); camera((-.08, -2.1, 1.42), (0, .8, 1.13), 56, fstop=4.5, focus=(0, .55, 1.15))
eye.near, eye.far, eye.exp = 1.6, 8, .75
def lenscase(loc):
    with since() as g:
        w = wood('#74451f', '#432411', '#9a632f', 'deskwood', 0, .32, 1, .3); box(.44, .30, .04, (0, 0, 0), w, r=.005); box(.44, .015, .28, (0, .155, .04), w, r=.004, rot=(-.25, 0, 0)); box(.41, .27, .002, (0, 0, .0395), fabric('#24333b', 'velvet', 300), r=0); b = brass()
        for i in range(14):
            for j in range(4): lathe([(.0145, 0), (.017, 0), (.017, .003), (.0145, .003), (.0145, 0)], (-.185+i*.0285, -.10+j*.065, .055), b if j % 2 else chrome(), rot=(1.25, 0, 0), seg=28); lathe([(0, .0025), (.0145, .0015)], (-.185+i*.0285, -.10+j*.065, .055), glass('#eef8ff', .0, 'lensg'), rot=(1.25, 0, 0), seg=28)
    return group(g.objs, loc)
def eyewall(loc):
    with since() as g: box(.7, .03, .5, (0, 0, -.25), blackmetal(), r=.006); quad(.66, .46, (0, -.017, 0), picture(tex.poster('eyep', 'THE EYE', '', '#e9e2cf', '#1f3a42', w=1000, h=700, art=eyeart), .5))
    return group(g.objs, loc)
def eyeart(im, d):
    d.ellipse((330, 190, 770, 630), fill='#f3ead6', outline='#5b4a3a', width=5); d.ellipse((356, 216, 744, 604), fill='#d9835f'); d.ellipse((368, 228, 732, 592), fill='#f1e3c9'); d.pieslice((268, 300, 440, 520), 100, 260, fill='#bfe0e6', outline='#5b4a3a', width=4); d.ellipse((372, 340, 436, 480), fill='#d8edf0', outline='#4a5a60', width=4); d.line((362, 270, 372, 356), fill='#7a4a24', width=14); d.line((362, 550, 372, 464), fill='#7a4a24', width=14); d.polygon([(740, 440), (900, 480), (900, 540), (725, 500)], fill='#e2c078', outline='#5b4a3a')
def slitlamp(loc, rot=0):   # patient side on the left, doctor on the right, seen from the front quarter
    with since() as g:
        e = enamel('#e9ebe8'); dk = plastic('#22262a', .35); s = chrome(); ta = plastic('#d6dad8', .3); box(1.05, .46, .04, (0, 0, .74), ta, r=.018); lathe([(0, 0), (.28, 0), (.30, .02), (.28, .05), (.07, .09), (.055, .12), (.055, .74), (.09, .75)], m=e); rl = steel(); [tube([(-.30, y, .795), (.30, y, .795)], .008, rl, fine=0) for y in (-.12, .12)]; box(.26, .32, .05, (.10, 0, .79), dk, r=.012); box(.20, .2, .05, (.11, 0, .84), e, r=.02); lathe([(0, 0), (.018, 0), (.014, .02), (.009, .05), (.011, .075), (.016, .085), (0, .095)], (.18, -.13, .83), dk); cyl(.045, .10, (.08, 0, .88), e)
        # head and chin rest
        fx = -.30; [cyl(.011, .52, (fx, y, .78), s) for y in (-.15, .15)]; tube([(fx, -.15, 1.30), (fx-.02, -.08, 1.325), (fx-.045, 0, 1.33), (fx-.02, .08, 1.325), (fx, .15, 1.30)], .014, plastic('#30363a', .5)); extrude(rrect(.07, .13, .03), .02, (fx-.02, 0, 1.02), enamel('#f5f4ee'), r=.006); box(.02, .30, .02, (fx, 0, .98), s, r=.004); 
        # lamp arm and tower
        with since() as a:
            box(.05, .06, .34, (0, .20, .96), e, r=.012); cyl(.042, .19, (0, .20, 1.28), e); lathe([(0, 0), (.044, 0), (.047, .015), (.047, .05), (.03, .075), (0, .08)], (0, .20, 1.47), dk); box(.035, .07, .06, (0, .165, 1.245), dk, r=.008); box(.24, .05, .03, (.08, .20, .94), dk, r=.01)
        group(a.objs, (.03, 0, 0), (0, 0, .75))
        # microscope
        with since() as m:
            box(.12, .11, .11, (0, 0, 0), e, r=.02, base=False); lathe([(.034, 0), (.034, .05), (.028, .055), (.026, .03)], (-.06, 0, .01), dk, rot=(0, -pi/2, 0)); lathe([(0, .044), (.026, .04)], (-.06, 0, .01), glass('#dff0ff', .0, 'lensg'), rot=(0, -pi/2, 0)); [(lathe([(.024, 0), (.024, .06), (.019, .065), (.019, .10), (.026, .105), (.026, .125), (.016, .128), (.014, .10)], (.055, y, .025), dk, rot=(0, pi/2, 0)), lathe([(0, .118), (.015, .115)], (.055, y, .025), glass('#dff0ff', .0, 'lensg'), rot=(0, pi/2, 0))) for y in (-.034, .034)]; lathe([(0, 0), (.026, 0), (.026, .02), (0, .022)], (0, -.055, .0), dk, rot=(pi/2, 0, 0))
        group(m.objs, (.17, 0, 1.17)); box(.05, .05, .20, (.17, 0, .93), e, r=.012); box(.10, .07, .04, (.12, 0, .95), e, r=.012)
        # the blade of light, on the place where the eye would be
        b = mat('beam', lambda n, bs: (lambda out, t, e_: (n.l.new(n('ShaderNodeMixShader', {0: .5}).outputs[0], out.inputs[0])))(next(x for x in n.n if x.type == 'OUTPUT_MATERIAL'), 0, 0)) if False else None
        spot((.13, .16, 1.22), (-.25, 0, 1.18), 5, '#dcecff', 14, .1, .004); ball(.014, (fx+.0, 0, 1.185), glow('#dcefff', 0, 'spark')) if False else None
        cable([(.18, .16, .86), (.34, .20, .82), (.45, .22, .74), (.46, .22, .3), (.3, .3, .02)], .004)
    return group(g.objs, loc, (0, 0, rot-.55))
def eyechair(loc, rot=0, col='#7c2f2a'):
    with since() as g:
        l = leather(col, None, .4); e = enamel('#d9dcd8'); lathe([(0, 0), (.32, 0), (.34, .02), (.30, .05), (.09, .08), (.08, .42), (.14, .46), (0, .46)], m=e); cushion(.56, .54, .15, (0, 0, .54), l, e=.2, wrinkle=.003, pinch=0); cushion(.54, .66, .13, (0, .30, .92), l, (pi/2-.22, 0, 0), e=.2, wrinkle=.003, pinch=0); cushion(.26, .18, .08, (0, .385, 1.36), l, (pi/2-.22, 0, 0), e=.3, wrinkle=.002, pinch=0); [(box(.08, .42, .05, (s*.33, -.02, .72), l, r=.02), box(.03, .06, .22, (s*.33, .12, .50), e, r=.008)) for s in (-1, 1)]; box(.40, .24, .02, (0, -.44, .20), steel(), r=.006, rot=(.35, 0, 0)); box(.08, .3, .03, (0, -.28, .30), e, r=.008, rot=(.5, 0, 0))
    return group(g.objs, loc, (0, 0, rot))
def ent():   # ear, nose and throat: treatment unit, scope tower with a live view of the ear drum
    k.reset(); W, Y1, H = 2.4, 2.3, 2.9; wl = paint('#d8d3c5', .6); room(W, -4, Y1, H, wl, VINYL('#bcb4a4', '#a49b8a')); wp = wood('#a98055', '#86613c', '#c39d70', 'wpanel', 2, .4, .8); [box(.24, .03, H, (-2.28+i*.248, Y1-.015, 0), wp, r=.004) for i in range(8)]
    eyechair((-.05, .95, 0), .55, '#1f5a5e'); entunit((1.35, 1.75, 0), -.35); scope((-1.35, 1.35, 0), .45); headmirror((.98, 1.55, .905)); stool((.70, .02, 0), .5); im = tex.poster('earp', 'THE EAR', '', '#efe7d4', '#23414a', w=1000, h=700, art=earart); box(.92, .025, .66, (.45, Y1-.012, 1.48), blackmetal(), r=.006); quad(.87, .61, (.45, Y1-.0262, 1.81), picture(im, .5)); lamparm((.55, 1.75, 1.75), (-.02, .8, 1.25))
    ceilinglights((-1.3, 1.3), (-.8,), H, (.6, .6), 18, '#fff1dc'); area((.4, -3.4, 2.6), (0, .9, 1), (2.4, 1.2), 44, '#ffefdb'); area((-1.2, 1.9, 2.8), (-1.2, 2.2, 1), (1.8, .1), 14, '#ffd3a0'); world((.5, .5, .5), .12); camera((.0, -2.3, 1.45), (0, .9, 1.16), 58, fstop=5, focus=(0, .7, 1.0))
ent.near, ent.far, ent.exp = 1.7, 7, .45
def earart(im, d):
    d.ellipse((150, 200, 420, 620), fill='#e7b592', outline='#8a5a3c', width=6); d.ellipse((215, 270, 370, 520), fill='#d99a76', outline='#8a5a3c', width=4); d.polygon([(330, 370), (580, 380), (580, 440), (330, 440)], fill='#d98f72', outline='#8a5a3c'); d.line((580, 360, 604, 462), fill='#f5ead8', width=12); d.line((604, 400, 650, 380, 690, 410), fill='#e9dcc0', width=14); d.ellipse((690, 380, 780, 470), fill='#8fb7c9', outline='#4c6f80', width=5); [d.arc((770+i*14, 350+i*22, 900-i*14, 480-i*22), 0, 360, fill='#4c6f80', width=8) for i in range(3)]; [d.arc((680, 260+i*10, 790+i*8, 400), 180, 360, fill='#4c6f80', width=9) for i in range(2)]
def drum():   # the ear drum as an endoscope shows it: pearly, with the handle of the malleus and the cone of light
    import numpy as np; from PIL import Image, ImageFilter; N_ = 900; y, x = np.mgrid[0:N_, 0:N_]/N_*2-1; r = np.hypot(x, y); a = np.arctan2(y, x); R = .56+.03*np.cos(a*2+.4); rng = np.random.default_rng(4); nz = np.asarray(Image.fromarray((rng.random((60, 60))*255).astype('uint8')).resize((N_, N_), 3)).astype(float)/255; q = np.clip((R-r)/.05, 0, 1); col = lambda c: np.array([int(c[i:i+2], 16) for i in (1, 3, 5)])/255.; canal = col('#b8694e')[None, None]*(1-.55*np.clip((r-.55)/.5, 0, 1))[..., None]*(.8+.35*nz[..., None]); dr = col('#cbbfae')[None, None]*(.82+.25*nz[..., None])*(1-.35*np.clip(r/.6, 0, 1)**3)[..., None]; im = canal*(1-q[..., None])+dr*q[..., None]
    rim = np.exp(-((r-R)/.022)**2)[..., None]; im = im*(1-rim*.5)+col('#efdccb')*rim*.5; 
    def seg_(x0, y0, x1, y1, w): dx, dy = x1-x0, y1-y0; t = np.clip(((x-x0)*dx+(y-y0)*dy)/(dx*dx+dy*dy), 0, 1); return np.exp(-(np.hypot(x-x0-t*dx, y-y0-t*dy)/w)**2)[..., None]
    h = seg_(.10, -.42, -.03, .02, .034); im = im*(1-h*.85)+col('#efe0c4')*h*.85; h = seg_(.10, -.44, .16, -.42, .04); im = im*(1-h*.7)+col('#f6ead2')*h*.7; ang = np.arctan2(y-.03, x+.03); c = np.exp(-((ang-.95)/.17)**2)*np.clip((np.hypot(x+.03, y-.03))/.12, 0, 1)*np.clip((.47-r)/.06, 0, 1); im += c[..., None]*.55; [im.__iadd__(-seg_(.12+.03*i, -.40, -.02+.04*i, .0, .006)*np.array([.1, .3, .3])*.5) for i in (-1, 1)]; m = np.clip((.97-r)/.012, 0, 1)[..., None]; im = im*m; s = np.exp(-(((x-.55)/.09)**2+((y+.45)/.05)**2))[..., None]*.7*m; im += s; bg = Image.new('RGB', (1280, 900), '#050607'); bg.paste(Image.fromarray((np.clip(im, 0, 1)*255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.6)), (190, 0)); return tex.save(bg, 'drum.png')
def scope(loc, rot=0):   # endoscopy tower
    with since() as g:
        e = enamel('#dfe2e0'); dk = plastic('#2b3034', .4); box(.56, .5, .08, (0, 0, .08), dk, r=.02); [castor((x*.23, y*.2, 0), .05) for x in (-1, 1) for y in (-1, 1)]; [box(.035, .42, 1.12, (s*.26, .02, .14), e, r=.01) for s in (-1, 1)]
        for i, z in enumerate((.18, .48, .78, 1.08)): box(.50, .44, .02, (0, 0, z), e, r=.004); i < 3 and (box(.44, .36, .13+.02*(i % 2), (0, 0, z+.02), enamel('#cfd4d4') if i % 2 else dk, r=.01), box(.12, .004, .05, (-.10, -.182, z+.07), plastic('#0c1418', .1, 'lcd'), r=.002), [cyl(.012, .01, (.05+j*.045, -.18, z+.085), plastic(['#6fa6b5', '#d9dcdc', '#e2b04d'][j], .35), rot=(pi/2, 0, 0)) for j in range(3)], ball(.004, (-.19, -.182, z+.095), glow('#48e07a', 5, 'led'))) 
        cyl(.022, .2, (0, .1, 1.10), steel()); extrude(rrect(.66, .42, .02), .05, (0, .075, 1.50), dk, r=.008, rot=(pi/2, 0, 0)); screen(.62, .375, (0, .0235, 1.50), drum(), emit=1.7); cable([(.05, -.19, .56), (.12, -.34, .5), (.24, -.36, .75), (.31, -.2, .98)], .005); box(.05, .06, .12, (.30, -.16, .98), dk, r=.01); tube([(.30, -.18, 1.0), (.30, -.19, 1.12)], .011, dk, fine=0); tube([(.30, -.19, 1.12), (.30, -.20, 1.32)], .0028, chrome(), fine=0)
    return group(g.objs, loc, (0, 0, rot))
def entunit(loc, rot=0):
    with since() as g:
        e = enamel('#e9e8e1'); w = wood('#a98055', '#86613c', '#c39d70', 'entw', 0, .4); s = steel(); box(1.0, .5, .84, (0, 0, .04), e, r=.02); [box(.31, .016, .24, (-.325+i*.325, -.252, .08+j*.255), w, r=.005) for i in range(3) for j in range(3)]; [box(.12, .02, .012, (-.325+i*.325, -.268, .26+j*.255), s, r=.004) for i in range(3) for j in range(3)]; box(1.04, .54, .025, (0, 0, .88), stone('#ebe7dd', '#d3cdbf', 'corian', .25), r=.008); box(1.0, .06, .55, (0, .24, .90), e, r=.012)
        for i in range(4): x = -.40+i*.10; tube([(x, .20, 1.32), (x, .13, 1.30), (x, .10, 1.24)], .012, plastic('#3a4044', .4)); lathe([(0, 0), (.013, 0), (.013, .09), (.007, .13), (.004, .17), (0, .172)], (x, .10, 1.22), s, rot=(pi-.2, 0, 0)); cable([(x, .11, 1.25), (x+.03, .04, 1.02), (x+.01, .16, .94), (x, .22, 1.05)], .004)
        for i in range(5): lathe([(.022, 0), (.024, .002), (.010, .035), (.006, .06), (.005, .06), (.009, .034), (.022, .003)], (.06+i*.062, -.14, .908), s, seg=32)   # ear specula
        for i in range(3): lathe([(0, 0), (.032, 0), (.034, .10), (.03, .105), (0, .105)], (.12+i*.09, .12, .905), glass('#eef6f3', .02, 'jar')); lathe([(0, .105), (.035, .105), (.034, .12), (.01, .125), (.012, .14), (0, .142)], (.12+i*.09, .12, .905), s); ball(.024, (.12+i*.09, .12, .94), fabric('#f6f4ee', 'gauze', 200), (1, 1, 1.2))
        c = metal('#d4d7d8', .2, 'instr'); [put(asset('forceps', lambda: forceps_(c)), (-.42+i*.04, -.10, .912), .05*i) for i in range(4)]; [put(asset('clamp', lambda: clamp_(c)), (-.22+i*.055, -.10, .912), .03*i) for i in range(2)]
    return group(g.objs, loc, (0, 0, rot))
def headmirror(loc):   # the old ENT sign: a round mirror with a hole, on its band
    with since() as g:
        lathe([(.008, .0), (.03, .004), (.046, .012), (.048, .012), (.031, .001), (.008, -.003), (.008, 0)], (0, -.09, .055), chrome(), rot=(1.25, 0, 0)); tube([(.085*cos(a), .02+.10*sin(a), .02) for a in [i*pi/20 for i in range(40)]], .007, plastic('#24282b', .5), closed=True, fine=0); ball(.008, (0, -.080, .04), blackmetal())
    return group(g.objs, loc, (0, 0, .4), 1.3)
def lamparm(p, aim):
    p = Vector(p); e = enamel('#e2e4e0'); tube([(p.x+.2, 2.28, p.z-.1), (p.x+.25, 2.0, p.z+.1), p], .014, e); 
    with since() as g: lathe([(0, .06), (.03, .058), (.075, .02), (.08, 0), (.076, 0)], m=e); lathe([(0, .004), (.075, .002)], m=glow('#fff3dc', 14, 'examlamp'))
    group(g.objs, p, (p-Vector(aim)).to_track_quat('Z', 'Y').to_euler()); spot(p, aim, 22, '#fff0d8', 50, .8, .05)
def radio():   # radiology: the CT scanner under a sky ceiling
    k.reset(); W, Y1, H = 2.9, 3.2, 3.0; wl = paint('#d5dbdc', .55); room(W, -4, Y1, H, wl, wood('#c5a279', '#a5835b', '#d8b88f', 'ctfloor', 1, .35, 1, .15, (.18, 1.5))); w2 = wood('#b08a60', '#8c6a45', '#c9a478', 'ctwall', 2, .42); [box(.09, .04, H, (-2.85+i*.13, Y1-.02, 0), w2, r=.006) for i in range(45)]
    ct((0, 1.75, 0)); box(1.05, .05, .9, (-W+.03, .6, 1.05), blackmetal(), r=.01, rot=(0, 0, pi/2)); quad(.98, .82, (-W+.058, .6, 1.5), glass('#9fc0c4', .02, 'ctwin'), (pi/2, 0, pi/2)); trolley((2.25, .55, 0), -.4, .7, .45); tray((2.25, .55, .875)); injector((1.85, 1.35, 0), -.5)
    im = skyart(); [(box(.98, .98, .02, (x, y, H-.02), enamel('#f3f2ee'), r=.002), quad(.93, .93, (x, y, H-.0215), picture(im, .5, 3.0, 'skyceil%d%d' % (x > 0, y > 1)), (pi, 0, pi/2*(x > 0)))) for x in (-.5, .5) for y in (.2, 1.2)]; area((0, .7, H-.05), (0, .7, 0), (2, 2), 74, '#e3efff'); ceilinglights((-2.1, 2.1), (-1.0, 1.2), H, (.2, 1.6), 14, '#ffe9cf'); area((0, -3.7, 2.4), (0, 1, 1), (3, 1.4), 34, '#fff1e0'); world((.5, .55, .6), .12); camera((-.05, -2.9, 1.5), (0, 1.0, 1.2), 60, fstop=6.3, focus=(0, .8, 1))
radio.near, radio.far, radio.exp = 2, 8, .3
def skyart():
    import numpy as np; from PIL import Image; p = tex.D+'skyart.png'
    if os.path.exists(p): return p
    N_ = 512; a = np.zeros((N_, N_)); [a.__setitem__((j, i), fbm(i/110, j/110, 3, 6)) for j in range(N_) for i in range(N_)]; c = np.clip((a-.02)*2.6, 0, 1)[..., None]; top = np.array([.36, .60, .86]); im = top*(1-c)+np.array([1, .99, .97])*c; return tex.save(Image.fromarray((np.clip(im, 0, 1)*255).astype('uint8')).resize((1024, 1024), 3), 'skyart.png')
def ct(loc, rot=0):
    with since() as g:
        e = plastic('#edeeeb', .22, 'ctshell', .5, .0001); tr = plastic('#c9d6da', .25, 'cttrim', .4, .0001); dk = plastic('#22272b', .3); N_ = 128
        ring = lambda w, h, p, n=N_: [((abs(cos(a))**(2/p))*(1 if cos(a) >= 0 else -1)*w, (abs(sin(a))**(2/p))*(1 if sin(a) >= 0 else -1)*h) for a in [2*pi*i/n for i in range(n)]]; V, F = [], []; prof = [(1.06, 1.0, 4.2, .42), (1.08, 1.02, 4.2, .30), (1.10, 1.035, 4.0, .0), (1.08, 1.02, 4.0, -.30), (1.04, .985, 3.8, -.40), (.92, .88, 3.0, -.455), (.72, .70, 2.3, -.44), (.56, .56, 2, -.40), (.44, .44, 2, -.30), (.385, .385, 2, -.16), (.375, .375, 2, 0), (.385, .385, 2, .2), (.5, .5, 2, .38), (.8, .8, 2.6, .43), (1.06, 1.0, 4.2, .42)]
        for w, h, p, y in prof: V += [(x, y, 1.06+z) for x, z in ring(w, h, p)]
        for j in range(len(prof)-1):
            for i in range(N_): F.append((j*N_+i, j*N_+(i+1) % N_, (j+1)*N_+(i+1) % N_, (j+1)*N_+i))
        o = sub(mesh('gantry', V, F, e, None, True), 1); lathe([(.392, 0), (.40, .006), (.40, .03), (.392, .036)], (0, -.215, 1.06), glow('#bfe4ff', 2.6, 'ctring'), rot=(pi/2, 0, 0), seg=96); lathe([(.60, 0), (.61, .006), (.625, .006), (.63, 0)], (0, -.418, 1.06), tr, rot=(pi/2, 0, 0), seg=96); box(1.9, .8, .1, (0, 0, 0), dk, r=.03); 
        [(extrude(rrect(.17, .30, .03), .02, (s*.82, -.445, 1.22), dk, r=.005, rot=(pi/2-.12, 0, s*.18)), screen(.13, .12, (s*.82, -.4665, 1.30), monpic('ctp', ('resp', 'ecg')), (pi/2-.12, 0, s*.18), 1.2)) for s in (-1, 1)]; quad(.34, .05, (0, -.462, 1.79), picture(tex.label('ctl', 'CT', '', '#edeeeb', '#7d8b90', 400, 60), .3)) 
        # couch
        box(.52, 2.0, .16, (0, -1.35, 0), e, r=.04); box(.34, 1.3, .52, (0, -1.35, .16), e, r=.05); box(.50, 2.1, .09, (0, -1.35, .68), e, r=.03); v = grid(1, 1, 24, 60, lambda x, y: Vector((x*.44, -1.05+y*2.5, .83-.055*cos(x*pi))), plastic('#2c3236', .3, 'cttop')); solid(v, .03, -1); cl = fabric('#5d8f9b', 'ctpad', 300, .85); solid(grid(1, 1, 30, 70, lambda x, y: Vector((x*.40, -1.15+y*2.0, .855-.05*cos(x*pi)+.003*fbm(x*6, y*9, 2))), cl), .025, 1); pillow((0, -.35, .89), .36, .24, .08); solid(grid(1, 1, 60, 50, lambda x, y: Vector((x*.52+.01*sin(y*9), -1.75+y*.55, .885-.05*cos(x*pi)+.02+.008*fbm(x*5, y*6, 8)-.6*max(0, abs(x)-.42))), fabric('#d9cdb4', 'ctblank', 150, 1)), .012, 1)
    return group(g.objs, loc, (0, 0, rot))
def injector(loc, rot=0):
    with since() as g:
        e = enamel(); [tube([(0, 0, .12), (.24*cos(a), .24*sin(a), .10)], .02, plastic('#565e63', .4), fine=0) for a in (.5, 2.1, 3.7, 5.3)]; [castor((.24*cos(a), .24*sin(a), 0), .04) for a in (.5, 2.1, 3.7, 5.3)]; cyl(.02, 1.1, (0, 0, .12), chrome()); box(.18, .26, .16, (0, 0, 1.22), e, r=.03); [lathe([(.024, 0), (.025, .16), (.012, .175), (.005, .2), (.004, .2)], (x, -.12, 1.30), mat('syr', col='#eef6f8', rough=.03, Transmission_Weight=.95, IOR=1.4), rot=(pi/2, 0, 0)) for x in (-.04, .04)]; screen(.13, .08, (0, -.02, 1.385), monpic('ctp', ('resp', 'ecg')), (.5, 0, 0), 1.2)
    return group(g.objs, loc, (0, 0, rot))
def cath():   # cardiology: the cath lab, coronary arteries on the screens
    k.reset(); W, Y1, H = 2.9, 3.0, 3.1; wl = paint('#a9b6bd', .5); room(W, -4, Y1, H, wl, VINYL('#5f6c74', '#4d5960'), paint('#c6ced2', .7)); [box(.96, .03, 2.4, (-2.4+i*.98, Y1-.015, .1), plastic('#8fa1aa' if i % 2 else '#9cadb5', .4, None, .1), r=.004) for i in range(6)]
    carm((-.25, 1.35, 0)); cathtable((0, .75, 0)); an = angio(); 
    for i, (x, z, w, h, p) in enumerate(((.72, 1.86, .74, .50, an[0]), (1.42, 1.86, .60, .50, an[1]), (.72, 1.38, .74, .36, monpic('icu', ('ecg', 'art', 'spo2', 'resp', 'co2'))), (1.42, 1.38, .60, .36, monpic('mon1', ('ecg', 'spo2', 'resp'))))): extrude(rrect(w, h, .012), .05, (x, 1.75, z+.0), plastic('#1d2124', .4), r=.006, rot=(pi/2, 0, 0)); screen(w-.03, h-.03, (x, 1.6985, z), p, emit=1.7)
    [tube([(x, 1.8, 2.12), (x, 1.8, H)], .025, enamel(), fine=0) for x in (.72, 1.42)]; box(1.5, .05, .05, (1.05, 1.8, 2.10), enamel(), r=.01); otlight((-1.15, .75, 2.3), (-.1, .6, 1.0), .24, 5, 24, (-1.5, 1.2, H)); trolley((-1.75, .2, 0), .35, .85, .5, .9); instruments((-1.75, .2, .905), .35, '#2c5f8a', 4); apron((-2.6, 2.86, 1.75)); ivpole((-.95, 1.95, 0), 0, 1.95, 2, 1); shield((.62, .95, 0))
    ceilinglights((-1.7, 1.7), (-1.2, .9), H, (.3, 1.2), 9, '#dfeaff'); area((-.4, -3.7, 2.6), (0, .8, 1), (3, 1.2), 24, '#e6efff'); area((-2.4, 1, 2.8), (-.4, .8, 1), (.6, .6), 16, '#ffd9b0'); world((.4, .5, .6), .08); camera((.12, -2.75, 1.52), (.12, 1.0, 1.32), 60, fstop=5.6, focus=(.1, .8, 1.2))
cath.near, cath.far, cath.exp = 1.8, 8, .45
def angio():   # contrast in the coronary arteries: the true vessels of the atlas, seen through
    P = tex.D+'angio0.png'
    if os.path.exists(P): return [P, tex.D+'angio1.png']
    import numpy as np, re; from PIL import Image, ImageFilter; L = [q for q in json.load(open(A+'bp/heart.json')) if re.search('coronary artery', q['n'])]
    for vi, (az, side) in enumerate(((.5, 'left'), (-.7, 'right'))):
        W_, H_ = 960, 640; a = np.zeros((H_, W_)); pts = [np.array(q['p']).reshape(-1, 3) for q in L if side in q['n'].lower()]; allp = np.concatenate(pts); c = allp.mean(0); s = 520/(np.ptp(allp[:, 2])+.02)
        for p in pts:
            q = p-c; x = (q[:, 0]*cos(az)-q[:, 1]*sin(az))*s+W_/2; z = H_/2-q[:, 2]*s
            for u, v in zip(x.astype(int), z.astype(int)):
                if 0 <= u < W_ and 0 <= v < H_: a[v, u] += 1
        im = Image.fromarray((np.clip(a, 0, 6)/6*255).astype('uint8')).filter(ImageFilter.GaussianBlur(4)); m = np.clip(np.asarray(im).astype(float)/38, 0, 1); y, x = np.mgrid[0:H_, 0:W_]; bg = 150+38*np.sin(x/310+.4)*np.cos(y/260)-26*np.exp(-((x-W_*.8)/90)**2)+8*np.sin((x*.6+y)/60); [bg.__iadd__(9*np.exp(-(((y+x*.25-140*i) % 700-60)/14)**2)) for i in range(4)]; out = np.clip(bg*(1-.72*m**.8)+np.random.default_rng(vi).normal(0, 5, bg.shape), 0, 255); im = Image.fromarray(out.astype('uint8')).filter(ImageFilter.GaussianBlur(1.1)); tex.save(im.convert('RGB'), f'angio{vi}.png')
    return [P, tex.D+'angio1.png']
def carm(loc, rot=0):
    with since() as g:
        e = plastic('#eceeec', .22, 'ctshell', .5, .0001); dk = plastic('#2b3034', .35); R = .92; c = Vector((0, 0, 1.12)); pt = lambda a, r=R: Vector((r*cos(a), 0, 1.12+r*sin(a)))
        V, F = [], []; n = 60; sec = rrect(.16, .13, .03, 5); A0, A1 = radians(86), radians(274)
        for i in range(n+1):
            a = A0+(A1-A0)*i/n
            for u, v in sec: q = pt(a, R+u); V.append((q.x, v, q.z))
        m_ = len(sec); F = [(i*m_+j, i*m_+(j+1) % m_, (i+1)*m_+(j+1) % m_, (i+1)*m_+j) for i in range(n) for j in range(m_)]+[tuple(range(m_)), tuple(n*m_+j for j in range(m_))[::-1]]; o = mesh('carm', V, F, e, None, True); o.data.set_sharp_from_angle(angle=.7); tube([pt(A0+(A1-A0)*i/40, R+.082) + Vector((0, 0, 0)) for i in range(41)], .012, dk, fine=0)
        box(.46, .46, .20, (.02, 0, 1.12+.60), e, r=.03); box(.42, .42, .03, (.02, 0, 1.12+.575), dk, r=.02); box(.2, .2, .16, (.02, 0, 1.12+.80), e, r=.03); lathe([(0, 0), (.17, 0), (.18, .02), (.18, .22), (.14, .28), (.10, .30), (.10, .36), (0, .36)], (.02, 0, 1.12-.98), e); box(.24, .24, .06, (.02, 0, 1.12-.62), dk, r=.03)
        box(.42, .34, .42, (-1.02, .12, .91), e, r=.05); box(.36, .5, 1.05, (-1.18, .30, .02), e, r=.06); box(.62, .8, .06, (-1.16, .30, 0), dk, r=.02); box(.18, .02, .1, (-1.02, -.055, 1.08), dk, r=.008)
    return group(g.objs, loc, (0, 0, rot), 1)
def cathtable(loc):
    with since() as g:
        e = plastic('#eceeec', .22, 'ctshell', .5, .0001); dk = plastic('#22272b', .3); box(.44, .62, .08, (0, .85, 0), dk, r=.02); box(.30, .46, .82, (0, .85, .08), e, r=.05); solid(grid(1, 1, 20, 60, lambda x, y: Vector((x*.46, .1+y*2.5, .965-.02*cos(x*pi))), plastic('#2c3236', .3, 'cttop')), .03, -1); cushion(.44, 2.3, .06, (0, .1, 1.0), leather('#26303a', None, .4), e=.1, wrinkle=.001, pinch=0, n=30); cl = fabric('#2c5f8a', 'drape#2c5f8a', 480, .92, sheen=.2)
        def f(x, y):
            Y = -.45+y*1.35; X = x*1.35; hw = .27; ov = abs(X)-hw; z = 1.045+.10*math.exp(-(X/.18)**2)*(.8+.2*cos(Y*4))+.010*fbm(X*4, Y*3, 5, 5)
            return Vector(((hw+.015+.022*sin(Y*14+2*fbm(Y*2, 3, X > 0))*min(1, ov*5))*(1 if X > 0 else -1), Y, 1.045+.010*fbm(hw*4, Y*3, 5, 5)-ov)) if ov > 0 else Vector((X, Y, z))
        solid(grid(1, 1, 120, 100, f, cl), .003, 1)
    return group(g.objs, loc)
def shield(loc):
    with since() as g: q = extrude(rrect(.5, .62, .06), .008, (0, 0, 0), glass('#d8e4d0', 0, 'leadglass', thin=True), r=.002, rot=(pi/2, 0, 0))
    e = group(g.objs, (loc[0], loc[1]-.05, 1.62), (0, .1, .35)); tube([(loc[0]+.0, loc[1], 1.93), (loc[0]+.18, loc[1]+.3, 2.35), (loc[0]+.3, loc[1]+.5, 3.1)], .013, enamel()); return e
def apron(loc):
    with since() as g:
        [solid(grid(1, 1, 40, 60, lambda x, y, i=i: Vector((x*(.50+.10*(y < .1))*(1-.35*max(0, y-.32)*3), -.05-.07*i-.02*cos(x*8+i), -.55+y*1.0+.004*fbm(x*4, y*5, i))), leather(['#27566b', '#6b2f3c'][i % 2], None, .5)), .006) for i in range(2)]; [tube([(-.16, -.05-.07*i, -.02), (0, -.05-.07*i, .02), (.16, -.05-.07*i, -.02)], .008, chrome()) for i in range(2)]; tube([(0, .1, .03), (0, -.18, .03)], .012, chrome(), fine=0)
    return group(g.objs, loc, (0, 0, .25))
def clinic():   # your own clinic, eight in the evening: a warm desk, two chairs, the street outside
    k.reset(); W, Y1, H = 2.4, 2.2, 2.9; wl = paint('#d8c8ae', .6); room(W, -4, Y1, H, wl, wood('#8a5f3c', '#5f3f26', '#a97a51', 'clfloor', 1, .36, 1, .18, (.15, 1.4)), back=False); wallhole(-.35, 2.0, .85, 2.45, W, H, Y1, wl); wd = wood('#6b3f22', '#3f2312', '#8d5a32', 'framev2', 2, .4); window((.825, Y1+.1, .85), 2.35, 1.6, wd, 3, 1); box(2.55, .36, .04, (.825, Y1+.06, .83), stone(), r=.008)
    dk = wood('#74451f', '#432411', '#9a632f', 'deskwood', 0, .32, 1, .3); dv = wood('#6d401d', '#3e2110', '#8f5a2b', 'deskwood2', 0, .36, 1, .25); box(1.7, .78, .04, (.05, .9, .73), dk, r=.008); box(1.55, .03, .5, (.05, .60, .22), dv, r=.004); [box(.05, .68, .73, (.05+s*.78, .9, 0), dv, r=.006) for s in (-1, 1)]
    ch = asset('chair', __import__('s_duty').chair); [put(ch, (x, .05, 0), pi+a) for x, a in ((-.42, .18), (.52, -.22))]; put(ch, (.05, 1.62, 0), .0) 
    laptop((.42, .98, .77), pi+.35, emit=.9); desklamp((-.62, 1.08, .77), 0, 40, '#7b2a1f'); bpset((-.22, .80, .77), .2); stetho((-.05, .72, .77), .3, 1, '#16181b'); quad(.148, .21, (.16, .75, .772), picture(tex.sheet('rx', 420, 600, 12, seed=12), .75), (0, 0, -.1), curl=.003, seg=8); put(gltf(khr('DiffuseTransmissionPlant'), 'plant', .34), (.80, 1.12, .77), .7); quad(.30, .075, (.05, .5845, .60), picture(tex.label('nameplate', 'DOCTOR', '', '#2b1a10', '#e5c788', 900, 225), .3)) if 0 else None
    couch((-1.75, 1.05, 0), 0, '#2d6964'); cl = fabric('#c7b38b', 'clincurt', 240, .95); curtainrail([(-1.32, 2.1, 0), (-1.28, 1.6, 0), (-1.28, 1.25, 0)], 2.2, cl, 7, 3, 1.95)
    for i in range(3): box(.44, .025, .60, (-.85, Y1-.012, 1.42), wd, r=.006) if i == 0 else None
    quad(.38, .54, (-.85, Y1-.0255, 1.72), picture(certificate(), .5)); clock((-.85, Y1-.02, 2.34), 0); sh = wood('#643a1d', '#3a1f0f', '#85532b', 'shelfw', 1, .42)
    for z in (1.05, 1.45, 1.85): box(.26, 1.5, .03, (W-.13, 1.1, z), sh, r=.004)
    for z, sd in ((1.08, 21), (1.48, 33), (1.88, 40)):
        with since() as g: bookrow(-.7, .3, 0, 0, seed=sd, hmax=.3)
        group(g.objs, (W-.12, 1.1, z+.001), (0, 0, -pi/2))
    put(gltf(khr('ScatteringSkull'), 'skull', .19), (W-.14, .62, 1.48), -pi/2-.5); fan((0, .1, H), .28, 1.1); street(); world((.05, .075, .16), 1.2); portal((.825, Y1-.02, 1.65), (0, 0, 1.4), (2.3, 1.6)); point((-1.7, .2, 2.4), 16, '#ffd9ae', .12); point((1.6, .4, 2.5), 13, '#ffd9ae', .12); area((0, -3.5, 2.6), (0, .9, .9), (2.6, 1.2), 46, '#fff0dc'); camera((-.05, -2.35, 1.46), (.0, .9, 1.12), 60, fstop=4.5, focus=(0, .7, .85))
clinic.near, clinic.far, clinic.exp = 1.6, 30, .85
def certificate():
    im = tex.Image.new('RGB', (700, 1000), '#f4ecd6'); d = tex.ImageDraw.Draw(im); [d.rectangle((26+i*8, 26+i*8, 674-i*8, 974-i*8), outline='#8a6a34', width=3) for i in range(2)]; d.text((350, 190), 'Medical Council', font=tex.ImageFont.truetype(tex.SER, 46), fill='#3a2a16', anchor='mm'); d.text((350, 260), 'Certificate of Registration', font=tex.ft(30, 0), fill='#3a2a16', anchor='mm'); [d.line((120+30*(i % 2), 380+i*52, 580-30*(i % 2), 380+i*52), fill='#8d7c5e', width=3) for i in range(7)]; d.ellipse((290, 790, 410, 910), fill='#9b2a22'); d.ellipse((306, 806, 394, 894), outline='#e8c9a0', width=4); return tex.save(im, 'cert.png')
def bpset(loc, rot=0):   # blood pressure set: cuff, bulb, dial
    with since() as g:
        c = fabric('#1f3b54', 'cuff', 200, .95); cushion(.24, .13, .035, (0, 0, .018), c, e=.2, wrinkle=.004, pinch=0); lathe([(0, 0), (.028, 0), (.031, .008), (.031, .018), (.027, .021), (0, .02)], (.02, -.03, .036), chrome()); cyl(.026, .001, (.02, -.03, .0565), mat('dial', col='#efe6d2', rough=.5), bev=0); box(.0015, .02, .001, (.02, -.022, .0578), plastic('#b3261e', .4), r=0, rot=(0, 0, .6)); ball(.022, (.17, -.09, .024), rubber('#222326'), (1.7, 1, 1)); cable([(.13, -.085, .024), (.10, -.03, .03), (.08, .03, .03), (.05, .02, .036)], .004, '#1c1d1f'); lathe([(0, 0), (.007, 0), (.007, .022), (0, .024)], (.205, -.10, .024), chrome(), rot=(0, pi/2, -.3))
    return group(g.objs, loc, (0, 0, rot))
def street():   # an evening market street, out of focus
    grid(120, 60, 1, 1, lambda x, y: -.5, earth('#4b4a48', '#35353a', 'tar2', .5), (0, 34, 0)); r = random.Random(6); pal = ['#9a6a58', '#c2ae8c', '#6b8580', '#a7a29a', '#b0906c', '#7d7688']
    for i in range(9):
        x = -16+i*4.2; h = r.uniform(5, 9); box(4.1, 8, h, (x, 20, -.5), paint(pal[i % 6], .85), r=0); box(3.4, .2, 2.3, (x, 15.95, -.4), None, r=0) if 0 else quad(3.4, 2.3, (x, 15.84, .75), picture(tex.shop(i), .6, .95)); box(3.8, 1.2, .1, (x, 15.4, 2.3), plastic(pal[(i+2) % 6], .7), r=0, rot=(.2, 0, 0)); box(3.4, .15, .7, (x, 15.85, 2.6), blackmetal(), r=.02); quad(3.35, .66, (x, 15.76, 2.95), picture(tex.shopsign(i), .5, .45))
        for j in range(3): (r.random() < .6) and box(.9, .1, 1.1, (x-1.2+j*1.2, 15.96, 4.2), glow('#ffc680', .55, 'winlit'), r=0)
    [ball(.055, (r.uniform(-9, 11), r.uniform(12, 15), 2.1+.6*r.random()), glow(r.choice(['#ffd28a', '#ffb87a', '#ffe2b0', '#ff9a6a']), 9, 'bulb%d' % i)) for i in range(26)]; put(auto(), (3.6, 9.5, -.5), -1.2); lm = leafmat('#33521d', '#5f7f2c', 'nleaf'); put(tree('tA', 'Oak Large', 11, 11, lm, (.15, .05), 14, .7, dens=2), (-4.5, 13.5, -.5), 0, .7); [point((x, 13, 5.6), 90, '#ffcf9a', .3) for x in (-5, 2, 9)]
def onco():   # cancer day care: recliners facing a garden, first light
    k.reset(); W, Y1, H = 2.8, 2.5, 3.0; wl = paint('#e6dccb', .6); room(W, -4, Y1, H, wl, wood('#c9a47a', '#a9845b', '#dcbc93', 'oncof', 1, .38, 1, .14, (.16, 1.5)), back=False); wallhole(-2.35, 2.35, .28, 2.6, W, H, Y1, wl); window((0, Y1+.1, .28), 4.7, 2.32, wood('#c9a47a', '#a9845b', '#dcbc93', 'oncow', 2), 4, 1); box(4.9, .5, .05, (0, Y1-.05, .24), wood('#c9a47a', '#a9845b', '#dcbc93', 'oncow0', 0), r=.01)
    recliner((-.72, .95, 0), .42, '#b5694a'); recliner((1.15, 1.15, 0), -.38, '#5f7f78'); ivpole((-1.42, 1.35, 0), 0, 1.95, 2, 1); ivpole((1.95, 1.35, 0), 0, 1.95, 2, 1); cl = fabric('#efe3cf', 'oncocurt', 240, .95); [curtain(.45, 2.75, (s*2.45, Y1-.12, .08), cl, 6, .045, seed=s) for s in (-1, 1)]
    with since() as g: lathe([(0, 0), (.15, 0), (.155, .012), (.03, .03), (.022, .05), (.022, .46), (.05, .48)], m=wood('#74451f', '#432411', '#9a632f', 'deskwood', 0, .32, 1, .3)); lathe([(0, .48), (.24, .48), (.25, .49), (.25, .505), (.24, .515), (0, .515)], m=wood('#74451f', '#432411', '#9a632f', 'deskwood', 0, .32, 1, .3), seg=96)
    group(g.objs, (.22, .55, 0)); put(gltf(khr('GlassVaseFlowers'), 'vase', .34), (.27, .60, .515), .3); put(book(6, .03, .21, .15), (.12, .47, .531), (pi/2, pi/2, .4)); mug((.33, .43, .515), .09, .038, '#dfd2ba', '#6b3a18')
    grid(500, 500, 1, 1, lambda x, y: -.1, lawnmat(), (0, 252.8, 0)); turf((-9, 3.0, 9, 14), 9000, .1, 3); hedge(-7, 7, 13.5, 14.3, .9, 4); lm = leafmat('#4b6f27', '#a3b84a', 'gleaf'); t1 = tree('gA', 'Ash Medium', 5, 7, lm, (.09, .034), 18, .5, 'oak', 5); t2 = tree('gB', 'Oak Medium', 8, 8, lm, (.10, .04), 16, .5, 'oak', 5); [put(t, (x, y, -.1), r, s) for x, y, r, s, t in ((-3.4, 8.5, 0, .8, t1), (3.6, 10, 2, .85, t2), (-7, 16, 1, 1, t2), (.4, 18, 3, .9, t1), (7.5, 17, 4, 1.05, t1), (-13, 24, 0, 1.2, t2), (12, 28, 1, 1.2, t2), (-2, 34, 2, 1.2, t1))]
    fl = [('#e9b7c4', 'fpink'), ('#f2d06b', 'fyel'), ('#ffffff', 'fwht')]; r = random.Random(3); [ball(r.uniform(.03, .05), (r.uniform(-6, 6), 12.9+r.uniform(-.5, .4), r.uniform(.2, .6)), mat(n_, col=c, rough=.6, Subsurface_Weight=.2), (1, 1, .6), 10) for i in range(260) for c, n_ in (fl[i % 3],)]
    for y, a_ in ((10, .05), (20, .12), (40, .25), (90, .4)): haze(y, '#ffe9cd', a_, 24, -1)
    k.sky(10, -35, .22, 1, 2.0, 1); sun(24, -38, 10, '#ffd2a2', .8); portal((0, Y1-.02, 1.45), (0, 0, 1.2), (4.6, 2.3)); area((0, -3.6, 2.7), (0, 1, .8), (3.4, 1.4), 56, '#fff0df'); camera((.0, -2.65, 1.42), (.02, 1.0, 1.12), 62, fstop=6.3, focus=(-.3, .7, .8))
onco.near, onco.far = 1.8, 24
def recliner(loc, rot=0, col='#b5694a'):
    with since() as g:
        l = leather(col, None, .5); b = cushion(.60, .62, .17, (0, -.02, .43), l, e=.22, wrinkle=.004, pinch=0); cushion(.58, .80, .15, (0, .43, .80), l, (1.02, 0, 0), e=.22, wrinkle=.005, pinch=0); cushion(.36, .20, .09, (0, .60, 1.12), l, (1.02, 0, 0), e=.35, wrinkle=.003, pinch=0); cushion(.54, .50, .12, (0, -.55, .36), l, (.35, 0, 0), e=.22, wrinkle=.003, pinch=0); [(cushion(.13, .66, .16, (s*.37, .05, .60), l, e=.3, wrinkle=.002, pinch=0), box(.09, .52, .34, (s*.37, .05, .20), l, r=.03)) for s in (-1, 1)]; box(.62, .6, .06, (0, .05, .14), blackmetal(), r=.01); [tube([(s*.34, y, .14), (s*.36, y, 0)], .018, wood(name='recl', axis=2), fine=0) for s in (-1, 1) for y in (-.2, .3)]
        bl = fabric('#efe3cb', 'throw', 130, 1, sheen=.7); [cushion(.40, .27, .022, (.01, -.08, .535+i*.020), bl, (0, 0, .06+.02*i), e=.12, wrinkle=.003, pinch=0) for i in range(3)]
    return group(g.objs, loc, (0, 0, rot))
ALL.update(ortho=ortho, eye=eye, ent=ent, radio=radio, cath=cath, clinic=clinic, onco=onco)
if __name__ == '__main__': go(ALL)
