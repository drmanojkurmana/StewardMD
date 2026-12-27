import sys; sys.path.insert(0, '/home/user/r')
from s_a import *; import k, tex
def ob():   # labour room at first light: CTG machine, delivery bed, warmer ready for the baby
    k.reset(); W, Y1, H = 2.6, 2.5, 3.0; wl = paint('#e3d3c8', .6); room(W, -4, Y1, H, wl, wood('#b98d62', '#94693f', '#cda57a', 'oakfloor', 1, .4, 1, .12, (.16, 1.4)), back=False); wallhole(-2.0, -.1, .8, 2.55, W, H, Y1, wl); window((-1.05, Y1+.1, .8), 1.9, 1.75, wood('#d9c4a6', '#bfa37d', '#e6d6bc', 'palewood', 2), 2, 2); box(2.1, .36, .04, (-1.05, Y1+.06, .78), stone(), r=.008)
    cl = fabric('#e9d7c6', 'obcurt', 240, .95); [curtain(.38, 2.5, (x, Y1-.09, .12), cl, 5, .04, seed=x) for x in (-2.2, .06)]; tube([(-2.42, Y1-.09, 2.64), (.28, Y1-.09, 2.64)], .012, brass(), fine=0)
    dbed((.74, 1.0, 0), .08); gaspanel((1.0, Y1-.03, 1.5), 0, 1.3); ctg((-.62, .95, 0), .2); warmer((-1.62, 1.05, 0), .62); bassinet((1.95, -.15, 0), -.45); lamp_ = asset('floorlamp', floorlamp); put(lamp_, (2.2, 2.0, 0)); put(gltf(khr('GlassVaseFlowers'), 'vase', .34), (-1.05, Y1-.0, .82), .3)
    outside(-6, near=15, col='#f0d9c0'); k.sky(12, -20, .22, 1, 2.2, 1); sun(22, -30, 9, '#ffcfa0', .8); portal((-1.05, Y1-.02, 1.7), (-.5, 0, 1.4), (1.9, 1.75)); area((1, -3.6, 2.7), (0, 1, .8), (3, 1.5), 62, '#ffeadb'); camera((-.02, -2.75, 1.5), (.02, 1.0, 1.2), 62, fstop=6.3, focus=(-.3, .3, 1))
def dbed(loc, rot=0):   # delivery bed: raised back rest, short seat, the foot section dropped and slid under, padded leg rests on poles, hand grips
    with since() as g:
        e = enamel('#e4e5e0'); s = steel(); dg = plastic('#50575b', .45); pad = plastic('#b98a80', .42, None, .15); w = .84
        box(.66, 1.25, .09, (0, .08, .15), dg, r=.03); [castor((x*.33, .08+y*.6, 0), .062) for x in (-1, 1) for y in (-1, 1)]; box(.42, .62, .42, (0, .12, .24), e, r=.03); box(w-.06, .98, .06, (0, .28, .66), e, r=.015)
        cush = lambda a, b, h: extrude(rrect(a, b, .07), h, (0, 0, 0), pad, r=.035, seg=5)
        with since() as q: cush(w, .52, .11)
        group(q.objs, (0, -.02, .725), (0, 0, 0))
        with since() as q: cush(w, .80, .10); extrude(rrect(w-.1, .76, .06), .02, (0, 0, -.022), e, r=.006); pillow((0, .19, .155), rot=(0, 0, .03), seed=5)
        group(q.objs, (0, .24+.40*cos(.72), .735+.40*sin(.72)), (.72, 0, 0))
        with since() as q: cush(w-.04, .46, .09); box(w-.10, .42, .03, (0, 0, -.028), e, r=.01)
        group(q.objs, (0, -.30, .47), (0, 0, 0)); [tube([(x*.30, .1, .52), (x*.30, -.42, .47)], .016, s, fine=0) for x in (-1, 1)]
        for x in (-1, 1):
            box(.05, .30, .06, (x*(w/2+.02), -.06, .66), dg, r=.01); tube([(x*(w/2+.045), -.16, .68), (x*(w/2+.06), -.20, .98), (x*(w/2+.10), -.30, 1.10)], .015, s); 
            sh_ = grid(1, 1, 24, 24, lambda u, v: Vector((.085*sin(u*2.5), v*.36, -.075*cos(u*2.5)+.02*v)), pad); solid(sh_, .022, 1); group([sh_], (x*(w/2+.09), -.36, 1.17), (.34, 0, x*.22))
            tube([(x*(w/2+.055), .12, .70), (x*(w/2+.055), .12, .90), (x*(w/2+.055), .30, .93), (x*(w/2+.055), .34, .70)], .013, s, fine=0); tube([(x*(w/2+.055), .13, .905), (x*(w/2+.055), .28, .93)], .019, dg, fine=0)
    return group(g.objs, loc, (0, 0, rot))
def floorlamp(): lathe([(0, 0), (.14, 0), (.145, .012), (.02, .022), (0, .022)], m=brass()); cyl(.009, 1.45, (0, 0, .02), brass()); lathe([(.13, 1.38), (.2, 1.42), (.16, 1.70), (.158, 1.70), (.197, 1.42)], m=mat('shade', col='#f3dfbd', rough=.8, Emission_Color='#ffca85', Emission_Strength=.9)); point((0, 0, 1.52), 14, '#ffc98a', .05)
def ctg(loc, rot=0):   # fetal heart monitor with its strip of paper, on a cart
    with since() as g:
        trolley((0, 0, 0), 0, .56, .42, .92, enamel()); e = enamel('#e6e8e6'); dk = plastic('#3b4347', .4); extrude([(-.16, 0), (.16, 0), (.16, .17), (-.02, .17), (-.16, .07)], .40, (-.20, 0, .925), e, r=.012, rot=(pi/2, 0, pi/2)) 
        im = tex.Image.new('RGB', (420, 1400), '#fbeee6'); d = tex.ImageDraw.Draw(im)
        for i in range(0, 420, 14): d.line((i, 0, i, 1400), fill='#f0c9b8' if i % 70 else '#dd9d86', width=1 if i % 70 else 2)
        for i in range(0, 1400, 14): d.line((0, i, 420, i), fill='#f0c9b8' if i % 70 else '#dd9d86', width=1 if i % 70 else 2)
        r = random.Random(2); d.line([(120+14*sin(y*.021)+r.uniform(-7, 7)+30*math.exp(-((y-500)/50)**2)+28*math.exp(-((y-1000)/60)**2), y) for y in range(0, 1400, 5)], fill='#22262b', width=4); d.line([(380-90*math.exp(-((y % 460-230)/60)**2)+r.uniform(-2, 2), y) for y in range(0, 1400, 5)], fill='#22262b', width=4); pp = picture(tex.save(im, 'ctgstrip.png'), .7)
        P = spline([(0, -.15, 1.0), (0, -.20, .995), (0, -.235, .90), (0, -.225, .74), (0, -.26, .62), (0, -.17, .60)], 16); V, F, UV = [], [], []
        for i, p in enumerate(P): V += [(-.13, p.y, p.z), (.02, p.y, p.z)]; UV += [(0, i/(len(P)-1)), (1, i/(len(P)-1))]
        for i in range(len(P)-1): F.append((2*i, 2*i+1, 2*i+3, 2*i+2))
        mesh('strip', V, F, pp, UV, True)
        with since() as s: screen(.15, .10, (0, 0, 0), monpic('ctgs', ('spo2', 'resp')))
        group(s.objs, (.10, -.083, 1.063), (-.96, 0, 0)); [cyl(.011, .008, (.05+i*.045, -.166, .960), plastic(c, .4), rot=(pi/2, 0, 0)) for i, c in enumerate(('#6fa6b5', '#d9dcdc', '#e2b04d'))]
        for i, (c, x) in enumerate((('#d9798d', .15), ('#7fb3d1', .24))): lathe([(0, 0), (.036, 0), (.038, .008), (.036, .022), (.012, .027), (0, .027)], (x-.05, .05+.03*i, 1.097), plastic(c, .3)); cable([(x-.05, .08+.03*i, 1.11), (x+.05, .10, 1.13), (.30, -.05, .9), (.26, -.16, .7), (.2, -.18, .97)], .003, '#d8dee0')
    return group(g.objs, loc, (0, 0, rot))
def warmer(loc, rot=0):   # radiant warmer: heater over a small mattress
    with since() as g:
        e = enamel('#eceeea'); dg = plastic('#57646a', .4); box(.62, .72, .09, (0, 0, .09), dg, r=.03); [castor((x*.26, y*.31, 0), .05) for x in (-1, 1) for y in (-1, 1)]; box(.12, .14, .66, (0, .18, .18), e, r=.02); box(.66, .78, .07, (0, -.02, .84), e, r=.03); cushion(.56, .66, .06, (0, -.02, .945), fabric('#f0d7cf', 'babymat', 400, .9), e=.15, wrinkle=.002, pinch=0); 
        gl = glass('#eaf6f6', .0, 'acryl', thin=True)
        for w, x, y, a in ((.76, -.32, -.02, pi/2), (.76, .32, -.02, pi/2), (.62, 0, -.40, 0)): box(w, .008, .16, (x, y, .91), gl, r=.003, rot=(0, 0, a))
        box(.10, .06, 1.02, (0, .40, .84), e, r=.015); box(.34, .10, .26, (0, .36, 1.28), e, r=.02); screen(.2, .10, (0, .305, 1.43), monpic('warm', ('spo2', 'resp'))); [cyl(.01, .008, (-.06+i*.04, .309, 1.33), dg, rot=(pi/2, 0, 0)) for i in range(4)]; box(.42, .44, .10, (0, .16, 1.80), e, r=.03); box(.10, .3, .08, (0, .33, 1.80), e, r=.02); quad(.30, .26, (0, .12, 1.798), glow('#ff8a3c', 5, 'heater'), (pi, 0, 0)); point((0, .1, 1.72), 9, '#ffad6b', .1); tw = fabric('#bcd6d3', 'towel', 160, 1); cushion(.26, .2, .07, (.1, .12, 1.0), tw, e=.3, wrinkle=.006)
    return group(g.objs, loc, (0, 0, rot))
def bassinet(loc, rot=0):
    with since() as g:
        trolley((0, 0, 0), 0, .74, .44, .78, enamel('#e9e4da')); gl = glass('#f2fbfb', .0, 'acryl', thin=True); a = plastic('#f7fbfb', .1)
        for w, x, y, r_ in ((.72, 0, -.19, 0), (.72, 0, .19, 0), (.38, -.36, 0, pi/2), (.38, .36, 0, pi/2)): box(w, .006, .22, (x, y, .80), gl, r=.002, rot=(0, 0, r_))
        tube([(p, q, 1.02) for p, q in rrect(.73, .39, .04, 5)], .006, a, closed=True, fine=0); cushion(.68, .34, .07, (0, 0, .84), fabric('#f3ead9', 'bassm', 420, .9), e=.16, wrinkle=.002, pinch=0); solid(grid(.46, .33, 40, 30, lambda x, y: .02*fbm(x*6, y*6, 3)+.012, fabric('#e6a9a0', 'bassb', 160, 1), (.08, 0, .885)), .01, 1)
    return group(g.objs, loc, (0, 0, rot))
def paed():   # newborn and children: incubator by a sunny window, toys, small bed
    k.reset(); W, Y1, H = 2.5, 2.4, 2.9; wl = paint('#f0dfb6', .6); room(W, -4, Y1, H, wl, VINYL('#c9d7cf', '#b2c4ba'), back=False); wallhole(-1.9, 1.0, .9, 2.4, W, H, Y1, wl); window((-.45, Y1+.1, .9), 2.9, 1.5, enamel('#f3f0e6'), 3, 1); box(3.1, .36, .04, (-.45, Y1+.06, .88), wood('#c79f6e', '#a67c4b', '#dbb98b', 'sillw', 0), r=.008)
    g_ = paint('#7fb5a3', .6); [ball(1, (W-.0, .2+i*1.1, .15+.1*(i % 2)), g_, (.012, .9, .75), 48) for i in range(3)]; grid(.01, .01, 1, 1, lambda x, y: 0, g_); 
    incubator((-.28, .72, 0), .12); warmer((1.45, 1.35, 0), -.4); mobile((-1.75, 1.0, 2.0)); teddy((-1.35, 2.42, .90), .3); blocks((.55, 2.40, .90)); stool((1.05, -.45, 0), .8); rock = wood('#c79f6e', '#a67c4b', '#dbb98b', 'toyw', 0); bassinet((-1.75, .9, 0), .5)
    st = [('p5', 'GROWTH CHART', '#fdf3da', '#2c5f73')]; quad(.42, 1.1, (1.75, Y1-.012, 1.65), picture(tex.poster('height', 'HOW TALL', 'are you?', '#ffd98a', '#7b3a1d', h=1700, art=lambda im, d: [d.line((60, 260+i*70, 60+(200 if i % 2 == 0 else 110), 260+i*70), fill='#7b3a1d', width=8) for i in range(20)]), .5))
    outside(-5, near=13, trees=8); day(rot=-28, elev=34, sp=10); portal((-.45, Y1-.02, 1.65), (-.3, 0, 1.3), (2.9, 1.5)); area((1, -3.6, 2.6), (0, .8, .9), (3, 1.4), 58, '#fff3e0'); camera((.0, -2.45, 1.42), (-.02, 1.0, 1.15), 62, fstop=6.3, focus=(-.28, .4, 1.1))
def incubator(loc, rot=0):
    with since() as g:
        e = enamel('#ecefec'); dg = plastic('#5b7a86', .4); box(.86, .52, .10, (0, 0, .10), dg, r=.04); [castor((x*.37, y*.2, 0), .055) for x in (-1, 1) for y in (-1, 1)]; box(.5, .3, .5, (0, .02, .2), e, r=.03); [(box(.46, .014, .19, (0, -.135, .24+i*.22), e, r=.006), box(.14, .016, .016, (0, -.15, .37+i*.22), dg, r=.005)) for i in range(2)]; extrude(rrect(1.02, .56, .06), .17, (0, 0, .70), e, r=.02); box(.30, .012, .10, (.28, -.281, .735), dg, r=.008); screen(.16, .07, (.23, -.289, .785), monpic('incu', ('spo2', 'resp'))); [cyl(.011, .008, (.36+i*.035, -.287, .785), plastic('#dfe4e4', .4), rot=(pi/2, 0, 0)) for i in range(2)]
        cushion(.70, .38, .06, (0, 0, .915), fabric('#dfeeea', 'incm', 420, .9), e=.15, wrinkle=.002, pinch=0); tw = fabric('#f3e3a8', 'nest', 130, 1); q = [(.26*cos(a)*1.0, .14*sin(a), .965) for a in [i*pi/12 for i in range(3, 25)]]; tube(q, .035, tw); solid(grid(.36, .22, 40, 26, lambda x, y: .03*max(0, 1-(x/.18)**2-(y/.11)**2)+.006*fbm(x*9, y*9, 1), fabric('#f7c9b6', 'babyb', 160, 1), (.03, 0, .945)), .006, 1)
        ac = glass('#f4fcfc', .0, 'acryl', thin=True); prof = [(-.25, 0), (-.25, .24), (-.17, .38), (.17, .38), (.25, .24), (.25, 0)]; V = [(x, y, z) for x in (-.46, .46) for y, z in prof]; mesh('dome', V, [(i, i+1, i+7, i+6) for i in range(5)]+[(0, 1, 2, 3, 4, 5), (6, 7, 8, 9, 10, 11)], ac).location = (0, 0, .87); ed = plastic('#f2f8f8', .12, 'acredge', .5)
        [tube([(x, y, .87+z) for y, z in prof], .0055, ed, fine=0) for x in (-.46, .46)]; [tube([(-.46, y, .87+z), (.46, y, .87+z)], .0045, ed, fine=0) for y, z in prof[1:5]]
        for x in (-.2, .2): tube([(x+.085*cos(a), -.252, 1.0+.075*sin(a)) for a in [i*pi/16 for i in range(32)]], .012, dg, closed=True, fine=0); lathe([(0, 0), (.08, 0)], (x, -.253, 1.0), plastic('#eaf5f6', .15, None), rot=(pi/2, 0, 0)) if 0 else None; box(.02, .02, .03, (x+.1, -.265, .985), dg, r=.005)
        ivpole((.62, .12, 0), 0, 1.75, 1, 1, False)
    return group(g.objs, loc, (0, 0, rot))
def mobile(loc):   # felt stars and moons on a hoop
    with since() as g:
        cyl(.004, .9, (0, 0, .05), plastic('#e9e2d2', .6), bev=0); tube([(.2*cos(a), .2*sin(a), 0) for a in [i*pi/16 for i in range(32)]], .008, wood('#c79f6e', '#a67c4b', '#dbb98b', 'toyw', 0), closed=True, fine=0); [tube([(.2*cos(a), .2*sin(a), 0), (0, 0, .12)], .0012, plastic('#e9e2d2', .6), fine=0) for a in (0, 2.09, 4.19)]
        for i in range(6): a = i*pi/3; x, y = .2*cos(a), .2*sin(a); L = .16+.06*(i % 2); tube([(x, y, 0), (x, y, -L)], .001, plastic('#e9e2d2', .6), fine=0); f = fabric(['#e58f6b', '#f2c65a', '#6fae9c', '#7d9fc4', '#e58f6b', '#f2c65a'][i], None, 220, 1); extrude([((.042 if j % 2 == 0 else .019)*cos(j*pi/5+pi/2), (.042 if j % 2 == 0 else .019)*sin(j*pi/5+pi/2)) for j in range(10)], .012, (x, y+.006, -L-.03), f, r=.004, rot=(pi/2, 0, i))
    return group(g.objs, loc)
def teddy(loc, rot=0):
    with since() as g:
        def fz(n, b): o = n.obj(); h = n.noise(260, 3, .8, o); n.set(b, 'Base Color', n.mix(h, '#8a5a34', '#c08a57')); n.set(b, 'Sheen Weight', .9); n.set(b, 'Normal', n.bump(h, .006, 1))
        m = mat('plush', fz, rough=1); c = mat('plush2', lambda n, b: (fz(n, b), n.set(b, 'Base Color', '#e6c9a0')), rough=1); ball(.095, (0, 0, .10), m, (1, .85, 1.1)); ball(.078, (0, -.01, .255), m, (1.05, .95, .95)); ball(.036, (0, -.075, .24), c, (1, .8, .75)); ball(.011, (0, -.104, .25), plastic('#1c1512', .25), (1.3, .8, .9)); [(ball(.032, (s*.062, .005, .32), m, (1, .55, 1)), ball(.02, (s*.062, -.012, .32), c, (1, .4, 1)), ball(.008, (s*.03, -.076, .275), plastic('#0f0c0b', .1)), ball(.04, (s*.11, -.03, .15), m, (.75, .8, 1.5)), ball(.046, (s*.075, -.10, .04), m, (.85, 1.45, .85)), ball(.03, (s*.078, -.162, .045), c, (.95, .3, 1))) for s in (-1, 1)]; tube([(-.05, -.05, .185), (0, -.082, .182), (.05, -.05, .185)], .009, fabric('#b8402e', 'ribbon', 300)); 
    return group(g.objs, loc, (0, 0, rot))
def blocks(loc):
    for i, (x, y, z, a, c) in enumerate(((0, 0, 0, .1, '#d9574a'), (.075, .01, 0, -.2, '#e9b949'), (.036, .005, .062, .3, '#4f9c8c'), (.17, -.01, 0, .4, '#5f86b8'))): m = wood(c, c, c, 'blk'+c, 0, .5); box(.06, .06, .06, (loc[0]+x, loc[1]+y, loc[2]+z), m, r=.005, rot=(0, 0, a)); 
def anaesroom():   # anaesthesia: the machine itself, close, in warm theatre light
    k.reset(); W, Y1, H = 2.5, 2.4, 3.0; wl = tiles('#c9cfc4', (.6, .6), '#aab1a6', 'anw', .2, .04, 'XZ', bumpy=.0004); ws = tiles('#c9cfc4', (.6, .6), '#aab1a6', 'anws', .2, .04, 'YZ', bumpy=.0004); room(W, -4, Y1, H, ws, VINYL('#8e9488', '#777d72'), back=False); box(2*W, .1, H, (0, Y1+.05, 0), wl, r=0)
    anaes((.0, 1.25, 0), .0); ottable((1.55, .6, 0), .35, '#4d7d9a'); otlight((1.2, .9, 2.25), (1.3, .5, .9), .34, 5, 55, (.6, 1.4, H)); trolley((-1.35, .35, 0), .35, .8, .5, .9); airway((-1.35, .35, .905), .35); cylinder_o2((-.78, 1.95, 0), 1.2, .09); cylinder_o2((-1.02, 1.95, 0), 1.2, .09, '#1d4f9c', '#1d4f9c'); ivpole((-1.75, 1.55, 0), .4, 2.0, 2, 1); door((1.75, Y1-.03, 0), 1.0, 2.1, 0, steel()); clock((-1.55, Y1-.01, 2.35), 0); stool((.55, -.35, 0), .5)
    ceilinglights((-1.5,), (-.6, 1.2), H, (.6, 1.2), 26, '#fff4e2'); area((.4, -3.7, 2.6), (0, .8, 1.0), (2.6, 1.4), 40, '#ffeeda'); world((.5, .5, .5), .1); camera((-.05, -2.45, 1.5), (0, 1.0, 1.22), 60, fstop=5.6, focus=(0, 1.0, 1.1))
def airway(loc, rot=0, w=.76):   # laryngoscope, tubes, mask, syringes
    with since() as g:
        solid(grid(w, .46, 40, 30, lambda x, y: .0045+.003*fbm(x*6, y*6, 4), fabric('#5b8c86', 'awd', 480, .92)), .002); c = metal('#d4d7d8', .18, 'instr'); h = metal('#b9bdbf', .3, 'knurl'); tube([(-.22, -.12, .02), (-.22, .02, .02)], .0145, h, fine=0, seg=20); [tube([(-.22+.0148*cos(a), -.115, .02+.0148*sin(a)), (-.22+.0148*cos(a), .01, .02+.0148*sin(a))], .0009, h, fine=0, seg=4) for a in [i*pi/10 for i in range(20)]]; box(.022, .026, .03, (-.22, .035, .006), c, r=.004); q = spline([(-.21, .045, .02), (-.17, .055, .022), (-.12, .052, .024), (-.08, .035, .026)], 10); tube(q, .008, c, fine=0, radii=lambda t: 1-.35*t); tube([p+Vector((0, .006, .012)) for p in q[:20]], .003, glow('#fff0cf', 1, 'lbulb'), fine=0, seg=6)
        t = mat('ett', col='#dfe9e8', rough=.22, Transmission_Weight=.35, IOR=1.4, Subsurface_Weight=.5, Subsurface_Scale=.004, Coat_Weight=.5); P = [(-.045, -.165, .010), (-.010, -.06, .010), (.012, .03, .010), (.004, .10, .010), (-.032, .160, .010)]; tube(P, .0055, t, fine=12); C = [Vector(p) for p in spline([Vector(p) for p in P], 20)]; n_ = len(C)
        lathe([(.0056, -.014), (.0085, -.011), (.0098, -.004), (.0098, .004), (.0085, .011), (.0056, .014)], C[int(n_*.86)], glass('#eef6f6', .08, 'cuff', thin=True), rot=(-pi/2, 0, .42)); [tube([C[int(n_*f)]+Vector((-.0035, 0, .0045)), C[int(n_*f)]+Vector((.0035, .001, .0045))], .0004, blackmetal(), fine=0, seg=4) for f in (.52, .58, .64, .70)]
        lathe([(0, 0), (.0075, 0), (.0078, .014), (.0105, .0145), (.0105, .017), (.0062, .0175), (.0058, .026), (0, .026)], (-.0525, -.188, .010), plastic('#3b7fb0', .3), rot=(-pi/2, 0, -.32)); tube([(-.012, -.06, .013), (.006, -.085, .006), (.012, -.12, .004), (.002, -.15, .004)], .0011, mat('pilot', col='#8fc0d6', rough=.3), fine=8, seg=8); lathe([(.001, 0), (.005, .004), (.0056, .010), (.005, .017), (.0028, .021), (.0028, .030), (0, .030)], (.0025, -.148, .006), glass('#cfe6f0', .1, 'pilotb', thin=True), rot=(pi/2, 0, -.1)); lathe([(0, 0), (.0032, 0), (.0032, .010), (0, .010)], (-.0005, -.178, .006), plastic('#f1f3f3', .3), rot=(pi/2, 0, -.1))
        def pear(o):   # a face mask is pear shaped: narrow over the nose, wide over the chin
            for v in o.data.vertices: y = v.co.y/.056; v.co.x *= 1-.26*max(-.2, y); v.co.y *= 1.16
            o.location = (.135, .075, .016); return o
        pear(lathe([(.0125, .064), (.0125, .046), (.020, .042), (.034, .032), (.044, .016), (.047, .002)], m=glass('#dfeef2', .16, 'maskthin', thin=True))); pear(lathe([(.0128, .046), (.0148, .046), (.0148, .064), (.0110, .064), (.0110, .046)], m=plastic('#e9eeee', .3))); pear(lathe([(.049+.0115*cos(a), .0095*sin(a)-.004) for a in [i*2*pi/20 for i in range(21)]], m=mat('maskc', col='#8fbfd8', rough=.28, Transmission_Weight=.2, Subsurface_Weight=.5, Subsurface_Scale=.006, Coat_Weight=.4)))
        [syringe((.078+i*.052, -.155, 0), pi/2+(-.05, .03, -.02)[i], 1.02, c_) for i, c_ in enumerate(('#e2b04d', '#5f9cc4', '#d9574a'))]
    return group(g.objs, loc, (0, 0, rot))
ALL.update(ob=ob, paed=paed, ana=anaesroom)
if __name__ == '__main__': go(ALL)
