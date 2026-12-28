# Hospital equipment, to real size
from o import *; import k, tex
WH, LG, DG = '#eceae4', '#c9cbca', '#4a4f53'
def enamel(c=WH, r=.32): return plastic(c, r, None, .25)
import json as _js
_MK = _js.load(open('/home/user/r/mark.json')); _MA = [p for q in _MK.values() for p in q]; _MC = ((max(p[0] for p in _MA)+min(p[0] for p in _MA))/2, (max(p[1] for p in _MA)+min(p[1] for p in _MA))/2); _MS = max(p[1] for p in _MA)-min(p[1] for p in _MA)
def mark(size, loc, rot=(pi/2, 0, 0), white=False, depth=.002, m=None, glow_=0):   # the StewardMD mark, from its own outline, in its own green (or white, as on the app's icon), standing 'size' high
    m = m or (glow('#ffffff', glow_, 'smdlit') if glow_ else plastic('#fbfbf8', .38, 'smdwhite') if white else plastic('#255642', .38, 'smdgreen', .2)); f = size/_MS
    with since() as g: [extrude([((p[0]-_MC[0])*f, (p[1]-_MC[1])*f) for p in q], depth, (0, 0, 0), m, r=min(.0008, depth*.3), name='smdmark') for q in _MK.values()]
    return group(g.objs, loc, rot)
def smdplate(size, loc, rot=(pi/2, 0, 0), depth=.006):   # the app's icon as a small plate: white mark on its teal
    with since() as g: extrude(rrect(size, size, size*.22), depth, (0, 0, 0), plastic('#0f665d', .3, 'smdteal', .3), r=min(.002, depth*.3)); mark(size*.62, (0, 0, depth), (0, 0, 0), True, .0015)
    return group(g.objs, loc, rot)
def castor(loc, r=.05, m=None):
    def fn():
        w = plastic('#5b6063', .5); cyl(r, .022, (-.011, .02, r), w, rot=(0, pi/2, 0), bev=.005); cyl(r*.45, .026, (-.013, .02, r), metal(), rot=(0, pi/2, 0)); box(.034, r*1.5, .02, (0, .012, r*1.95), plastic('#3a3e41', .5), r=.006); [box(.004, r*1.0, r*1.3, (s*.016, .015, r*.8), plastic('#3a3e41', .5), r=.001) for s in (-1, 1)]; cyl(.012, .05, (0, 0, r*2.1), chrome())
    return put(asset(f'castor{r}', fn), loc, R_.uniform(0, 6.28))
def cable(P, r=.004, col='#2b2e31', fine=14): return tube(P, r, plastic(col, .5, 'cable'+col), fine=fine)
def screen(w, h, loc, path, rot=(pi/2, 0, 0), emit=1.6): return quad(w, h, loc, picture(path, .08, emit, None, .5), rot)
_mon = {}
def monpic(kind='mon', rows=('ecg', 'spo2', 'resp', 'art')):
    if kind not in _mon: _mon[kind] = tex.monitor(kind, rows=rows)
    return _mon[kind]
def monitor(loc, rot=0, w=.36, h=.27, pic=None, tilt=.12, emit=1.7, arm=None):   # patient monitor: bezel, soft keys, knob, handle, alarm light
    with since() as g:
        e = enamel('#e9e8e2'); d = plastic('#2b2f33', .35); extrude(rrect(w, h, .022), .085, (0, 0, 0), e, r=.008, rot=(pi/2, 0, 0)); extrude(rrect(w-.02, h-.02, .016), .004, (0, -.0835, 0), d, r=.0015, rot=(pi/2, 0, 0)); screen(w-.05, h-.075, (0, -.0888, .018), pic or monpic(), emit=emit)
        [box(.026, .004, .011, (-w/2+.05+i*.036, -.0885, -h/2+.024), plastic('#aeb6ba', .4), r=.002, base=False) for i in range(int((w-.13)/.036))]; lathe([(0, .014), (.013, .014), (.015, .011), (.0155, 0)], (w/2-.04, -.087, -h/2+.026), plastic('#5d666b', .35), rot=(pi/2, 0, 0), seg=40); extrude(rrect(w*.5, .012, .005), .03, (0, .015-.03, h/2+.004), glow('#ffcf5a', 1.2, 'alarm'), r=.003, rot=(pi/2, 0, 0)); tube([(-w*.3, .03, h/2-.01), (-w*.28, .035, h/2+.04), (w*.28, .035, h/2+.04), (w*.3, .03, h/2-.01)], .009, plastic('#3a3f43', .4)); box(w*.8, .05, h*.75, (0, .025, 0), e, r=.015, base=False)
        for i in range(4): cyl(.009, .012, (-w/2+.0, -.05+.022*i-.0, -.05), plastic(['#d9dcdc', '#7fb3d1', '#c25b4c', '#e2c04d'][i], .4), rot=(0, -pi/2, 0))
    return group(g.objs, loc, (tilt, 0, rot))
def ivpole(loc, rot=0, h=1.95, bags=2, pump=0, drip=True):
    with since() as g:
        c = chrome(); 
        for i in range(5): a = i*2*pi/5; tube([(0, 0, .13), (.14*cos(a), .14*sin(a), .115), (.27*cos(a), .27*sin(a), .1)], .012, c); castor((.27*cos(a), .27*sin(a), 0), .032)
        lathe([(0, .09), (.04, .09), (.045, .12), (.03, .16), (0, .16)], m=plastic('#3a3e41', .4)); cyl(.0135, 1.0, (0, 0, .13), c); cyl(.0095, h-1.0, (0, 0, 1.0), c); lathe([(0, 0), (.02, 0), (.022, .02), (.018, .05), (0, .05)], (0, 0, 1.11), plastic('#3a3e41', .4))
        for a in (0, pi/2): tube([(-.13*cos(a), -.13*sin(a), h+.035), (-.115*cos(a), -.115*sin(a), h), (0, 0, h), (.115*cos(a), .115*sin(a), h), (.13*cos(a), .13*sin(a), h+.035)], .0045, c)
        for i in range(bags): x = (-.115, .115)[i]; ivbag((x, 0, h-.01), .9+.1*i); q = .9+.1*i; x0, z0 = x+.012*q, h-.01-.350*q; sx = (-1, 1)[i]; drip and ((cable([(x0, 0, z0), (x0, -.01, z0-.05), (sx*.085, -.05, 1.66-i*.2), (sx*.085, -.06, 1.585-i*.2)], .002, '#d9e6ea'), cable([(sx*.085, -.06, 1.42-i*.2), (sx*.09, -.07, 1.34-i*.2), (sx*(.12-.04*i), -.10, 1.02-i*.1), (sx*.045, -.09, .90-i*.05), (sx*.012, -.022, 1.09)], .002, '#d9e6ea')) if pump > i else cable([(x0, 0, z0), (x0*.98, -.012, z0-.10), (x*.6, -.08, h-.9), (.05, -.10, 1.0)], .002, '#d9e6ea'))
        for i in range(pump): z = 1.42-i*.2; pumpbox((0, -.06, z))
    return group(g.objs, loc, (0, 0, rot))
def ivbag(loc, sc=1, col='#eef6f6', label='0.9% SALINE'):
    def fn():
        m = glass('#eef6f7', .10, 'ivfilm', thin=True); V, F = [], []; n, q = 40, 30
        def pt(u, v, s): e = max(0, 1-abs(u)**3)*max(0, 1-abs(v)**5); return Vector((u*.062*(1-.06*(v > .6)), s*(.021*e**.5*(1-.35*v)), -.155+v*.115))
        for s in (1, -1):
            b = len(V); V += [pt(i/n*2-1, j/q*2-1, s) for j in range(q+1) for i in range(n+1)]; F += [((b+j*(n+1)+i, b+j*(n+1)+i+1, b+j*(n+1)+i+n+2, b+j*(n+1)+i+n+1) if s < 0 else (b+j*(n+1)+i, b+j*(n+1)+i+n+1, b+j*(n+1)+i+n+2, b+j*(n+1)+i+1)) for j in range(q) for i in range(n)]
        o = mesh('bag', V, F, m, None, True); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bm.to_mesh(o.data); bm.free(); box(.03, .002, .03, (0, 0, -.042), m, r=.001); cyl(.006, .03, (.012, 0, -.297), plastic('#dfe5e5', .3)); cyl(.006, .02, (-.015, 0, -.288), plastic('#3b7fb0', .3)); cyl(.0075, .055, (.012, 0, -.352), glass('#ffffff', .02, 'dripglass', thin=True)); cyl(.0068, .020, (.012, 0, -.351), glass('#d3e8ee', .0, 'ivfluid', 1.33), bev=0)
        W_ = glass('#d3e8ee', .0, 'ivfluid', 1.33); V, F = [], []; top = .60   # fluid up to a flat level
        for s in (1, -1):
            b = len(V); V += [pt(i/n*2-1, -1+(top+1)*j/q, s)*.985+Vector((0, 0, -.0022)) for j in range(q+1) for i in range(n+1)]; F += [((b+j*(n+1)+i, b+j*(n+1)+i+1, b+j*(n+1)+i+n+2, b+j*(n+1)+i+n+1) if s < 0 else (b+j*(n+1)+i, b+j*(n+1)+i+n+1, b+j*(n+1)+i+n+2, b+j*(n+1)+i+1)) for j in range(q) for i in range(n)]
        t0 = q*(n+1); t1 = (q+1)*(n+1)+q*(n+1); F += [(t1+i, t1+i+1, t0+i+1, t0+i) for i in range(n)]; o = mesh('fluid', V, F, W_, None, True); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
        l = grid(1, 1, 16, 16, lambda u, v: pt(u*1.5, v*1.2, -1)+Vector((0, -.0008, 0)), mat('ivink', lambda nn, b: (nn.set(b, 'Alpha', nn('ShaderNodeSeparateColor', {0: nn('ShaderNodeInvert', {'Color': nn('ShaderNodeTexImage', {'Vector': nn.map(nn.uv(), loc=(.5, .5, 0))}, image=img(ivl())).outputs[0]}).outputs[0]}).outputs[0]), nn.set(b, 'Base Color', '#123f66')), rough=.5))
    return put(asset('ivbag', fn), loc, 0, sc)
def ivl():
    im = tex.Image.new('RGB', (400, 520), '#fff'); d = tex.ImageDraw.Draw(im); d.text((200, 90), 'SODIUM', font=tex.ft(50), fill='#000', anchor='mm'); d.text((200, 150), 'CHLORIDE', font=tex.ft(50), fill='#000', anchor='mm'); d.text((200, 214), '0.9% w/v', font=tex.ft(40, 0), fill='#000', anchor='mm'); [d.line((40, 270+i*40, 80+30*(i % 2), 270+i*40), fill='#000', width=5) for i in range(6)]; return tex.save(im, 'ivl.png')
def syringe(loc, rot=0, sc=1, cap=None):   # points along +x; cap: a colour gives a labelled, capped theatre syringe with no needle
    with since() as g:
        cl = glass('#f3f7f8', .02, 'syrb', thin=True); w = plastic('#f3f5f4', .3); R = Matrix.Rotation(pi/2, 4, 'X'); 
        lathe([(.0088, 0), (.0088, .078), (.0072, .084), (.003, .086), (.003, .094), (.0018, .094), (.0018, .085), (.0078, .078), (.0078, 0), (.0088, 0)], (0, 0, .0095), cl, rot=(0, pi/2, 0)); lathe([(0, .036), (.0083, .037), (.0083, .080), (.0022, .085), (0, .085)], (0, 0, .0095), glass('#f4fbfb', .0, 'drugw', 1.33), rot=(0, pi/2, 0)); lathe([(0, .030), (.0077, .030), (.0078, .036), (0, .037)], (0, 0, .0095), rubber(), rot=(0, pi/2, 0)); box(.074, .008, .0014, (-.007, 0, .0088), w, r=.0004); box(.074, .0014, .008, (-.007, 0, .0055), w, r=.0004); cyl(.0095, .002, (-.044, 0, .0095), w, rot=(0, pi/2, 0)); extrude(rrect(.012, .032, .005), .0018, (.0, 0, .0095), cl, r=.0004, rot=(0, pi/2, 0)); (lathe([(.0036, .088), (.0042, .092), (.0030, .104), (0, .104)], (0, 0, .0095), plastic('#3f9a63', .3), rot=(0, pi/2, 0)), cyl(.0004, .036, (.103, 0, .0095), chrome(), rot=(0, pi/2, 0), bev=0, seg=12)) if not cap else (lathe([(.0045, .086), (.0048, .088), (.0046, .099), (.0030, .101), (0, .101)], (0, 0, .0095), plastic(cap, .35), rot=(0, pi/2, 0)), lathe([(.00895, .046), (.00897, .070)], (0, 0, .0095), plastic(cap, .5), rot=(0, pi/2, 0), arc=pi*1.35))
        ik = blackmetal(); [box(.0004, .0045 if i % 5 else .0075, .0001, (.012+i*.0032, -.0040 if i % 5 else -.0030, .0183), ik, r=0, rot=(-.42, 0, 0)) for i in range(20)]
    return group(g.objs, (loc[0], loc[1], loc[2]), (0, 0, rot), sc)
def pumpbox(loc, rot=0):   # infusion pump
    def fn():
        e = enamel('#dfe3e3'); box(.21, .13, .165, (0, 0, 0), e, r=.02); box(.12, .004, .05, (-.03, -.066, .09), plastic('#0c1418', .1, 'lcd'), r=.002); quad(.11, .042, (-.03, -.0685, .115), picture(tex.monitor('pump', rows=('co2',), w=500, h=190), .1, 1.4)); [box(.016, .005, .012, (-.075+i*.024, -.066, .03+j*.02), plastic(['#3f7f8c', '#c9ced0'][j], .4), r=.003) for i in range(5) for j in range(2)]; box(.035, .02, .12, (.08, -.065, .02), plastic('#6fa6b5', .3), r=.006); ball(.005, (.03, -.066, .15), glow('#48e07a', 5, 'led'))
    return put(asset('pumpbox', fn), loc, rot)
def pillow(loc, w=.62, d=.40, h=.14, rot=(0, 0, 0), m=None, seed=1): return cushion(w, d, h, loc, m or fabric('#f0ede4', 'pillowc', 500, .9, sheen=.1), rot, seed, .36, .016, 60)
def hbed(loc, rot=0, blanket='#8fb7b3', head=.55, rails=True, sheet_=None, empty=False, seed=1):   # hospital bed, head at +Y, back rest raised
    with since() as g:
        e = enamel('#e4e5e0'); s = steel(); dg = plastic('#50575b', .45); L, W = 2.0, .9; box(.72, 1.75, .07, (0, 0, .17), dg, r=.02); [castor((x*.36, y*.86, 0), .062) for x in (-1, 1) for y in (-1, 1)]; [tube([(x*.28, y*.4, .22), (x*.28, y*.62, .46)], .028, e, fine=0) for x in (-1, 1) for y in (-1, 1)]; box(W-.04, L-.04, .05, (0, 0, .47), e, r=.015)
        for y, h in ((L/2+.03, .52), (-L/2-.03, .36)):   # end boards
            extrude(rrect(W, h, .09), .035, (0, y+.0175, .50+h/2), enamel('#ece9df'), r=.012, rot=(pi/2, 0, 0)); extrude(rrect(W-.16, h-.16, .05), .038, (0, y+.019, .50+h/2), plastic('#9fc0bd', .35, None, .2), r=.006, rot=(pi/2, 0, 0)); extrude(rrect(.34, .035, .017), .044, (0, y+.022, .5+h-.055), plastic('#5a6468', .4), r=.004, rot=(pi/2, 0, 0))
        mark(.135, (.25, -L/2-.0525, .655), (pi/2, 0, 0)); mt = fabric('#dfe3dd', 'mattress', 420, .8); sh = sheet_ or fabric('#eceae2', 'ward sheet', 520, .92, sheen=.1); kn = .12
        def top(y): return .665+(max(0, y-kn)*math.tan(head) if y > kn else .03*math.exp(-((y+.35)/.22)**2))
        def mat_(x, y): Y = y*(L-.06); X = x*(W-.03); e_ = max(0, 1-(abs(x)*2)**10)*max(0, 1-(abs(y)*2)**22); drop = (1-e_**.5)*.13; return Vector((X, Y-(max(0, Y-kn)*(1-cos(head))*.6), top(Y)-drop+.006*fbm(X*4, Y*4, seed)+.004*fbm(X*13, Y*9, seed+3)))
        grid(1, 1, 60, 120, mat_, sh); 
        if not empty:
            pillow((0, .74-(.62*(1-cos(head))*.6), top(.74)+.055), rot=(head*.96, 0, .05), seed=seed); bl = fabric(blanket, 'blk'+blanket, 200, .95, sheen=.6); 
            def cov(x, y):   # blanket over the lower half, tucked at the foot, falling at the sides, turned down at the waist
                Y = -L/2+.03+(y+.5)*1.22; X = x*1.36; hw = W/2+.012; z = top(Y)+.016+.014*fbm(X*3+seed, Y*2.4, seed, 5)+.02*abs(fbm(X*1.6, Y*3.2, seed+5, 3))+(.03*math.exp(-((y-.46)/.035)**2)); ov = abs(X)-hw
                if ov > 0: return Vector(((hw+.006+.02*sin(Y*11+fbm(Y*3, seed, 1)*3)*min(1, ov*6))*(1 if X > 0 else -1), Y, z-ov))
                return Vector((X, Y, z))
            solid(grid(1, 1, 120, 130, cov, bl), .007, 1)
        if rails:
            for x in (-1, 1):
                for y0 in (-.12, .62):
                    P = [(x*(W/2+.045), y0+a, .72+b) for a, b in rrect(.62, .30, .08, 6)]; tube(P, .013, s, closed=True, fine=0); [tube([(x*(W/2+.045), y0+a, .58), (x*(W/2+.045), y0+a, .86)], .007, s, fine=0) for a in (-.17, 0, .17)]; box(.03, .05, .2, (x*(W/2+.025), y0, .45), dg, r=.006)
    return group(g.objs, loc, (0, 0, rot))
def gaspanel(loc, rot=0, w=1.7):   # wall service panel: outlets, sockets, a reading light
    with since() as g:
        al = metal('#cfd3d4', .35, 'panelalu'); extrude(rrect(w, .20, .02), .06, (0, 0, 0), enamel('#e9e9e3'), r=.006, rot=(pi/2, 0, 0)); box(w, .066, .012, (0, -.033, .055), al, r=.002, base=False)
        for i, c in enumerate(('#e8e8e4', '#d9b63c', '#1d1f21')): x = -w/2+.2+i*.17; lathe([(0, 0), (.034, 0), (.036, .008), (.03, .02), (.016, .024), (.016, .034), (0, .034)], (x, -.06, -.02), plastic(c, .35), rot=(pi/2, 0, 0), seg=40)
        for i in range(4): x = .1+i*.13; box(.085, .012, .085, (x, -.062, -.03), plastic('#f4f3ee', .3), r=.008, base=False); [cyl(.004, .002, (x+a, -.0685, -.03+b), mat('hole', col='#111111', rough=.8), rot=(pi/2, 0, 0), bev=0) for a, b in ((-.014, -.012), (.014, -.012), (0, .015))]
        lathe([(0, 0), (.016, 0), (.018, .05), (.013, .07), (.013, .09)], (-w/2+.2, -.095, -.12), glass('#ffffff', .02, 'dripglass')); tube([(-w/2+.2, -.09, -.02), (-w/2+.2, -.12, -.03)], .012, chrome(), fine=0); lathe([(0, 0), (.033, 0), (.036, .11), (.03, .125), (0, .125)], (-w/2+.2, -.1, -.28), mat('humid', col='#d6edf5', rough=.05, Transmission_Weight=.9, IOR=1.33))
    return group(g.objs, loc, (0, 0, rot))
def trolley(loc, rot=0, w=.75, d=.48, h=.86, m=None, shelves=2):   # stainless trolley
    with since() as g:
        s = m or steel(); [tube([(x*(w/2-.015), y*(d/2-.015), .09), (x*(w/2-.015), y*(d/2-.015), h)], .011, s, fine=0) for x in (-1, 1) for y in (-1, 1)]; [castor((x*(w/2-.015), y*(d/2-.015), 0), .04) for x in (-1, 1) for y in (-1, 1)]
        for z in [h-.02-i*(h-.27)/(max(1, shelves-1)) for i in range(shelves)]: box(w-.02, d-.02, .012, (0, 0, z-.012), s, r=.003); tube([(a, b, z+.045) for a, b in rrect(w-.03, d-.03, .03, 5)], .006, s, closed=True, fine=0)
    return group(g.objs, loc, (0, 0, rot))
def crashcart(loc, rot=0, col='#b3261e'):
    with since() as g:
        e = plastic(col, .28, None, .5, .0001); w, d, h = .72, .5, .84; box(w, d, h, (0, 0, .13), e, r=.018); [castor((x*(w/2-.06), y*(d/2-.06), 0), .055) for x in (-1, 1) for y in (-1, 1)]; z = .16
        for H in (.24, .17, .12, .12, .09): box(w-.05, .014, H-.01, (0, -d/2-.004, z), e, r=.006); box(w*.5, .022, .018, (0, -d/2-.018, z+H-.05), steel(), r=.006); quad(.13, .035, (-w/2+.12, -d/2-.0118, z+H-.035), picture(tex.label('lab%d' % int(H*100), ['AIRWAY', 'IV', 'DRUGS'][int(H*100) % 3], '', w=400, h=110), .5)); z += H
        box(w+.04, d+.04, .03, (0, 0, .97), plastic('#e6e4dc', .4), r=.01); tube([(a, b, 1.05) for a, b in rrect(w, d, .04, 5)][8:], .009, chrome(), fine=0); tube([(w/2+.02, -.16, .8), (w/2+.09, -.16, .82), (w/2+.09, .16, .82), (w/2+.02, .16, .8)], .012, chrome())
    return group(g.objs, loc, (0, 0, rot))
def defib(loc, rot=0):
    with since() as g:
        e = plastic('#e8e6de', .35, None, .2); o_ = plastic('#e2711d', .35, None, .2); dk = plastic('#2d3135', .4); extrude(rrect(.33, .25, .035), .19, (0, .095, .135), e, r=.014, rot=(pi/2, 0, 0)); extrude(rrect(.31, .23, .03), .012, (0, -.094, .135), dk, r=.004, rot=(pi/2, 0, 0)); screen(.165, .12, (-.055, -.108, .165), monpic('defib', ('ecg', 'spo2'))); 
        lathe([(0, .018), (.022, .018), (.026, .014), (.027, 0)], (.095, -.104, .19), o_, rot=(pi/2, 0, 0)); box(.006, .003, .02, (.095, -.1225, .182), dk, r=.001); [cyl(.0125, .008, (.075+i*.045, -.106, .12), m_, rot=(pi/2, 0, 0), bev=.003) for i, m_ in enumerate((plastic('#e8b72c', .3), plastic('#c93a2b', .3)))]; [box(.028, .005, .013, (-.12+i*.036, -.106, .055), plastic('#a9b0b3', .4), r=.003) for i in range(6)]
        tube([(-.12, .0, .255), (-.11, 0, .30), (.11, 0, .30), (.12, 0, .255)], .013, dk)
        for s in (-1, 1): box(.03, .15, .10, (s*.185, .02, .10), dk, r=.01); extrude(rrect(.085, .12, .02), .03, (s*.225, .02, .145), dk, r=.008, rot=(0, s*pi/2, 0)); extrude(rrect(.07, .1, .016), .004, (s*.258, .02, .145), chrome(), r=.001, rot=(0, s*pi/2, 0)) if 0 else None; tube([(s*.20, -.02, .19), (s*.225, -.02, .235), (s*.225, .06, .235), (s*.20, .06, .19)], .013, o_); cable([(s*.21, .08, .15), (s*.23, .13, .06), (s*.17, .12, .02), (s*.12, .1, .05)], .006, '#24272a')
    return group(g.objs, loc, (0, 0, rot))
def ventilator(loc, rot=0, arm=False):
    with since() as g:
        e = enamel('#e8e8e3'); dg = plastic('#565e63', .4); [tube([(0, 0, .12), (.26*cos(a), .26*sin(a), .11)], .025, dg, fine=0) for a in (.785, 2.356, 3.927, 5.498)]; [castor((.27*cos(a), .27*sin(a), 0), .05) for a in (.785, 2.356, 3.927, 5.498)]; cyl(.035, .6, (0, .03, .12), metal('#c4c8c9', .3)); box(.34, .33, .30, (0, .02, .70), e, r=.025); box(.32, .01, .17, (0, -.147, .76), dg, r=.008); 
        for i, x in enumerate((-.1, .02, .11)): lathe([(.024, 0), (.024, .03), (.019, .034), (.019, .05), (.015, .05), (.015, 0)], (x, -.152, .80), plastic(['#dfe3e4', '#dfe3e4', '#6fa6b5'][i], .3), rot=(pi/2, 0, 0), seg=40)
        with since() as s: extrude(rrect(.40, .31, .02), .045, (0, .0225, 0), e, r=.008, rot=(pi/2, 0, 0)); extrude(rrect(.385, .295, .015), .004, (0, -.021, 0), plastic('#1b1f23', .3), r=.001, rot=(pi/2, 0, 0)); screen(.35, .25, (0, -.0262, .008), monpic('vent', ('co2', 'resp', 'art'))); lathe([(0, .016), (.017, .016), (.02, .012), (.021, 0)], (.17, -.024, -.12), dg, rot=(pi/2, 0, 0))
        group(s.objs, (0, -.02, 1.2), (.18, 0, 0)); box(.09, .05, .16, (0, .02, 1.0), dg, r=.012)
        hose = plastic('#dfeef2', .25, 'hose')
        for i, (x, dx) in enumerate(((-.1, -.30), (.02, -.22))): P = [(x, -.2, .80), (x-.02, -.34, .78), (dx, -.52, .92), (dx-.25, -.62, 1.12), (dx-.6, -.55, 1.16)] if not arm else [(x, -.2, .80), (x-.02, -.30, .74), (x-.14, -.36, .74), (-.36-.03*i, -.30, .92), (-.46, -.22, 1.06)]; q = spline(P, 30); tube(q, .0125, hose, fine=0, radii=lambda t: 1+.16*sin(t*620))
        if arm: s_ = metal('#c4c8c9', .3); tube([(-.17, .10, .92), (-.30, .06, 1.20), (-.46, -.14, 1.13), (-.46, -.20, 1.09)], .008, s_, fine=0); [ball(.016, p, dg) for p in ((-.30, .06, 1.20), (-.46, -.14, 1.13))]; lathe([(0, 0), (.011, 0), (.011, .06), (.0075, .061), (.0075, .10), (0, .10)], (-.46, -.21, 1.03), plastic('#6fa6b5', .3)); lathe([(.010, 0), (.028, -.03), (.042, -.08), (.042, -.12), (.022, -.16), (0, -.165)][::-1], (-.46, -.21, 1.035), rubber('#3f7f8f'), seg=48)
        box(.16, .14, .12, (-.26, -.02, .62), e, r=.015); lathe([(0, 0), (.05, 0), (.052, .07), (.035, .085), (0, .085)], (-.26, -.02, .74), mat('humid', col='#d6edf5', rough=.05, Transmission_Weight=.9, IOR=1.33))
    return group(g.objs, loc, (0, 0, rot))
def otlight(loc, aim, r=.34, n=5, power=60, arm=None, col='#fff4e2'):   # surgical light head on its ceiling arm
    loc, aim = Vector(loc), Vector(aim)
    with since() as g:
        e = enamel('#e9ebea', .25); lathe([(0, .075), (.10, .07), (r*.8, .05), (r, .02), (r*1.02, .0), (r*.99, -.018), (r*.95, -.02)], m=e, seg=96); lathe([(0, -.012), (r*.95, -.014)], m=plastic('#cfd6d8', .15, 'otface', .6), seg=96)
        for i in range(n*6): 
            ring = 0 if i < 6 else 1 if i < 18 else 2; k_ = [6, 12, n*6-18][ring]; j = i-[0, 6, 18][ring]; a = 2*pi*j/k_; R = [.07, .165, .265][ring]*r/.34; lathe([(0, -.0205), (.019, -.021), (.024, -.018), (.026, -.013)], (R*cos(a), R*sin(a), 0), glow(col, 26, 'otled'), seg=24); lathe([(.0245, -.013), (.0265, -.023), (.029, -.013)], (R*cos(a), R*sin(a), 0), chrome(), seg=24)
        lathe([(0, -.075), (.014, -.072), (.018, -.02), (.018, 0)], m=plastic('#dfe4e6', .3)); tube([(r*1.03*cos(a), r*1.03*sin(a), .03) for a in [i*pi/40-.6 for i in range(-4, 30)]], .009, chrome(), fine=0)
    e_ = group(g.objs, loc, (Vector(loc)-aim).to_track_quat('Z', 'Y').to_euler()); spot(loc+(aim-loc).normalized()*.05, aim, power, col, 60, .9, r*.7)
    if arm: a0 = Vector(arm); m = enamel('#e9ebea', .3); j = Vector((loc.x+(a0.x-loc.x)*.35, loc.y+(a0.y-loc.y)*.35, loc.z+.42)); up = (loc-aim).normalized(); tube([loc+up*.06, loc+up*.13+Vector((0, 0, .03)), j-Vector((0, 0, .06)), j], .016, m, fine=10); tube([j, (a0.x, a0.y, j.z+.12)], .03, m, fine=0); [ball(.042, p, m) for p in (j, (a0.x, a0.y, j.z+.12))]; cyl(.04, a0.z-j.z-.12, (a0.x, a0.y, j.z+.12), m); lathe([(0, 0), (.16, 0), (.17, -.03), (.06, -.06), (0, -.06)], a0, m)
    return e_
def ottable(loc, rot=0, drape='#2f7f78'):
    with since() as g:
        s = steel(); box(.52, .95, .05, (0, 0, .02), s, r=.02); box(.24, .34, .62, (0, .05, .07), s, r=.03); box(.30, .42, .10, (0, .05, .68), s, r=.02); pad = leather('#1c1e20', 'otpad', .38); 
        for y, l in ((-.72, .50), (-.05, .80), (.62, .46)): cushion(.52, l, .075, (0, y, .84), pad, e=.12, wrinkle=.001, pinch=.0, n=24)
        for x in (-1, 1): box(.012, 1.9, .03, (x*.285, -.05, .79), s, r=.003)
        cl = fabric(drape, 'drape'+drape, 480, .92, sheen=.2)
        def f(x, y):
            Y = -.1+y*1.35; X = x*1.75; hw = .30; z = .895+.13*math.exp(-(X/.17)**2)*(.75+.25*cos(Y*3))+.012*fbm(X*4, Y*3, 2, 5); ov = abs(X)-hw
            if ov > 0: return Vector(((hw+.02+.05*ov*0+.028*sin(Y*13+2*fbm(Y*2, 1, X > 0))*min(1, ov*4))*(1 if X > 0 else -1), Y, .895+.012*fbm(hw*4, Y*3, 2, 5)-ov))
            return Vector((X, Y, z))
        solid(grid(1, 1, 150, 110, f, cl), .003, 1)
    return group(g.objs, loc, (0, 0, rot))
def instruments(loc, rot=0, drape='#2f7f78', seed=2, w=.62, d=.38):   # sterile tray: clamps, scissors, forceps, scalpel handles laid out in rows
    with since() as g:
        solid(grid(w+.1, d+.1, 40, 30, lambda x, y: .002+.003*fbm(x*6, y*6, seed), fabric(drape, 'drape'+drape, 480, .92)), .002); c = metal('#d4d7d8', .2, 'instr')
        for i in range(6): put(asset('clamp', lambda: clamp_(c)), (-w/2+.05+i*.052, .0, .008), R_.uniform(-.04, .04))
        for i in range(3): put(asset('forceps', lambda: forceps_(c)), (.06+i*.035, -.01, .008), R_.uniform(-.05, .05))
        for i in range(2): put(asset('knife', lambda: knife_(c)), (.19+i*.035, -.01, .007), R_.uniform(-.04, .04))
        lathe([(0, 0), (.03, 0), (.045, .03), (.047, .031), (.044, .031), (.029, .004), (0, .003)], (.26, .09, .005), steel()); [ball(.016, (.26+.012*cos(i*2), .09+.012*sin(i*2), .02+.006*i), fabric('#f6f4ee', 'gauze', 200)) for i in range(3)]
    return group(g.objs, loc, (0, 0, rot))
def clamp_(c):
    for s in (-1, 1): tube([(s*.022, -.082, 0), (s*.014, -.06, 0), (s*.006, -.02, .0005*s), (-s*.003, .02, .0005*s), (-s*.0025, .05, 0), (-s*.0008, .088, 0)], .0026, c, radii=lambda t: 1.0-.45*max(0, t-.5)); tube([(s*.022+.0115*cos(a), -.092+.0115*sin(a), 0) for a in [i*pi/12 for i in range(24)]], .0024, c, closed=True, fine=0)
    cyl(.0035, .006, (0, .008, -.003), c, bev=.0008); box(.02, .003, .002, (0, -.066, 0), c, r=.0006)
def forceps_(c):
    for s in (-1, 1): tube([(0, -.075, s*.0), (0, -.03, s*.006), (0, .03, s*.005), (0, .08, s*.0008)], .0032, c, radii=lambda t: 1.25-1.0*abs(t-.45)*1.5)
def knife_(c): extrude([(-.005, -.07), (.005, -.07), (.0045, .03), (.003, .045), (-.003, .045), (-.0045, .03)], .003, (0, 0, 0), c, r=.0008); extrude([(-.0028, .04), (.0028, .04), (.0036, .062), (.001, .078), (-.003, .082)], .0006, (0, 0, .001), metal('#e6e9ea', .1, 'blade'), r=.0001)
def stool(loc, rot=0):
    c = gltf(A+'app/props.glb', 'stoolprops'); 
    for o in list(c.objects):
        if o.name.startswith('hammer'): c.objects.unlink(o)
    return put(c, loc, rot, 1)
def cylinder_o2(loc, h=1.25, r=.10, col='#1d1f22', top='#f2f1ec'):   # Indian colours: oxygen black with a white shoulder; nitrous oxide blue all over
    with since() as g:
        m = plastic(col, .4, None, .2); lathe([(0, 0), (r*.95, 0), (r, .02), (r, h*.82), (r*.8, h*.92), (r*.32, h*.965), (r*.32, h*.98), (0, h*.98)], m=m); lathe([(r*1.002, h*.76), (r*1.003, h*.82), (r*.805, h*.921), (r*.33, h*.966)], m=enamel(top)); b = brass(); cyl(.016, .08, (0, 0, h*.97), b); cyl(.012, .09, (0, 0, h+.02), b, rot=(pi/2, 0, 0)); lathe([(0, 0), (.032, 0), (.034, .01), (.03, .02), (0, .02)], (0, -.09, h+.045), chrome(), rot=(pi/2, 0, 0)); cyl(.027, .001, (0, -.111, h+.045), enamel(), rot=(pi/2, 0, 0), bev=0)
    return group(g.objs, loc, (0, 0, .4))
def dispenser(loc, rot=0):
    with since() as g: box(.12, .10, .24, (0, -.05, 0), enamel('#f1f1ec'), r=.02, base=False); box(.08, .004, .05, (0, -.101, .05), plastic('#4c9a91', .2), r=.004, base=False); box(.05, .05, .02, (0, -.055, -.125), plastic('#4a4f53', .4), r=.006, base=False)
    return group(g.objs, loc, (0, 0, rot))
def ceilinglights(xs, ys, z, size=(.6, .6), power=22, col='#fff3df', warm=0):   # flush panels that light the room
    for x in xs:
        for y in ys: box(size[0]+.05, size[1]+.05, .012, (x, y, z-.012), enamel('#f3f2ee'), r=.003); quad(size[0], size[1], (x, y, z-.0135), glow(col, 7, 'panel'), (pi, 0, 0)); area((x, y, z-.03), (x, y, 0), size, power, col)
def room(W, Y0, Y1, H, wall, floor, ceil=None, back=True, skirt=None):   # x from -W to W, open towards the camera at Y0
    grid(2*W, Y1-Y0, 2, 2, lambda x, y: 0, floor, (0, (Y0+Y1)/2, 0)); box(2*W+.4, Y1-Y0+.4, .1, (0, (Y0+Y1)/2, H), ceil or paint('#e8e4da', .8), r=0)
    for s in (-1, 1): box(.1, Y1-Y0, H, (s*(W+.05), (Y0+Y1)/2, 0), wall, r=0); skirt and box(.014, Y1-Y0, .1, (s*(W-.007), (Y0+Y1)/2, 0), skirt, r=.004)
    if back: box(2*W, .1, H, (0, Y1+.05, 0), wall, r=0); skirt and box(2*W, .014, .1, (0, Y1-.007, 0), skirt, r=.004)
def door(loc, w=.95, h=2.1, rot=0, m=None, glassy=True):
    with since() as g:
        m = m or wood('#9c7a55', '#7b5b3b', '#b8946a', 'doorw', 2, .45); fr = steel(); box(w, .045, h, (0, 0, 0), m, r=.003); [box(.05, .1, h+.05, (s*(w/2+.025), 0, 0), fr, r=.004) for s in (-1, 1)]; box(w+.002, .096, .05, (0, 0, h), fr, r=.004); box(w-.04, .05, .22, (0, 0, .02), steel(), r=.002); tube([(w/2-.1, -.025, .9), (w/2-.1, -.07, .92), (w/2-.1, -.07, 1.18), (w/2-.1, -.025, 1.2)], .011, chrome())
        if glassy: extrude(rrect(.2, .7, .03), .05, (0, .025, 1.45), blackmetal(), r=.002, rot=(pi/2, 0, 0)); quad(.17, .67, (0, -.027, 1.45), glass('#dfeaea', .05, 'doorglass')); 
    return group(g.objs, loc, (0, 0, rot))
def window(loc, w, h, frame, nx=3, nz=2, depth=.12, rot=0, glassm=None):   # framed opening set in a wall that has a hole there; loc is the middle of the sill
    with since() as g:
        for i in range(nx+1): box(.05, depth*.6, h, (-w/2+w*i/nx, 0, 0), frame, r=.005)
        for j in range(nz+1): box(w+.05, depth*.58, .05, (0, 0, h*j/nz-.025), frame, r=.005)
        q = quad(w, h, (0, 0, h/2), glassm or glass('#f4fbf8', .0, 'pane', thin=True)); q.name = 'pane'
    return group(g.objs, loc, (0, 0, rot))
def wallhole(x0, x1, z0, z1, W, H, y, m, t=.24):   # a back wall with a window opening
    box(2*W, t, z0, (0, y+t/2, 0), m, r=0); box(2*W, t, H-z1, (0, y+t/2, z1), m, r=0); box(W+x0, t, z1-z0, ((x0-W)/2, y+t/2, z0), m, r=0); box(W-x1, t, z1-z0, ((x1+W)/2, y+t/2, z0), m, r=0)
def curtainrail(P, z, m, folds, seed=0, drop=1.85, rail=True):   # ward curtain following a bent rail
    q = spline(P, 24); L = [0]
    for i in range(1, len(q)): L.append(L[-1]+(q[i]-q[i-1]).length)
    def at(s):
        for i in range(1, len(q)):
            if L[i] >= s or i == len(q)-1: t = (s-L[i-1])/max(1e-6, L[i]-L[i-1]); return q[i-1].lerp(q[i], t), (q[i]-q[i-1]).normalized()
    n = int(folds*22); V, F, UV = [], [], []; m_ = 40
    for i in range(n+1):
        s = L[-1]*i/n; p, d = at(s); nr = Vector((-d.y, d.x, 0)); ph = i/n*folds*2*pi+.8*fbm(i/n*6, seed, 0)
        for j in range(m_+1): t = j/m_; a = .042*(.55+.7*t)*(1+.35*fbm(i/n*9, t, seed)); r = p+nr*a*sin(ph+.25*sin(t*4+i*.02))+d*.02*sin(2*ph); V.append((r.x, r.y, z-t*drop-(0 if t else -.0))); UV.append((s*1.6, -t*drop))
    for i in range(n):
        for j in range(m_): a = i*(m_+1)+j; F.append((a, a+1, a+m_+2, a+m_+1))
    o = mesh('curt', V, F, m, UV, True); o.pass_index = 8; rail and tube([Vector((p.x, p.y, z+.02)) for p in q], .011, metal('#d5d8d9', .3, 'rail2'), fine=0); return o
# ---------- real anatomy, from the app's own BodyParts3D atlas (CC BY 4.0) ----------
def bonemat(name='bone', col='#e4d6b8', col2='#b9a37c'):
    def f(n, b):
        o = n.obj(); a = n.noise(14, 6, .65, o); pt = n('ShaderNodeNewGeometry').outputs['Pointiness']; c = n.mix(n.ramp(a, (.35, 0), (.75, .8)), col, col2); c = n.mix(n.ramp(pt, (.42, .8), (.52, 0)), c, '#7b623f'); n.set(b, 'Base Color', c); n.set(b, 'Subsurface Weight', .15); n.set(b, 'Subsurface Radius', (.004, .002, .001)); n.set(b, 'Normal', n.bump(n.noise(220, 4, .7, o), .0004, .5)); n.set(b, 'Coat Weight', .12); n.set(b, 'Coat Roughness', .3)
    return mat(name, f, rough=.5)
def atlas(file, m=None, only=None, name=None, smooth=True, skip=None):   # one mesh per part, joined; m(name) gives its material
    import re; L = json.load(open(f'{A}bp/{file}.json')); out = []
    for q in L:
        if only and not re.search(only, q['n']) or skip and re.search(skip, q['n']): continue
        p = q['p']; o = mesh(q['n'][:40], [(p[i], p[i+1], p[i+2]) for i in range(0, len(p), 3)], [tuple(q['i'][i:i+3]) for i in range(0, len(q['i']), 3)], m(q['n']) if callable(m) else m or bonemat(), None, True); o['part'] = q['n']; out.append(o)
    return out
def skeleton(loc, rot=0, stand=True):   # the teaching skeleton on its hook and stand
    def fn():
        import re; bm = bonemat(); ob = atlas('skel', lambda n: mat('cartil', col='#cfc3a6', rough=.4, Subsurface_Weight=.2) if re.search('cartilage|disk|disc', n) else bm, skip='nail'); c = chrome()
        lathe([(0, 0), (.02, 0), (.02, .02), (0, .02)], (0, .0, 1.66), c); tube([(0, .0, 1.67), (0, .02, 1.76), (0, .16, 1.80), (0, .20, 1.74), (0, .20, .1)], .011, c)
        for i in range(5): a = i*2*pi/5+.3; tube([(0, .20, .14), (.30*cos(a), .20+.30*sin(a), .075)], .013, c, fine=0); castor((.30*cos(a), .20+.30*sin(a), -.04), .035)
    return put(asset('skeleton', fn), loc, rot)
