import sys; sys.path.insert(0, '/home/user/r')
from med import *; import k, tex, math
from s_duty import block, clock
def outside(z=-7, warm=False, col='#e9e3cf', trees=6, near=16, a=1, hs=1):   # greenery and haze behind a window
    grid(500, 500, 1, 1, lambda x, y: z, mat('ground', col='#4d5628', rough=1), (0, 260, 0)); lm = leafmat('#3c5c20', '#7c9a34', 'nleaf'); t = [tree('tA', 'Oak Large', 11, 11, lm, (.15, .05), 14, .7, dens=2), tree('tB', 'Ash Large', 4, 12, lm, (.14, .045), 14, .7, 'oak', 2)]
    for i, (x, y) in enumerate([(-6.5, near), (7.5, near+4), (-14, near+20), (3, near+26), (15, near+24), (-4, near+50), (26, near+48), (-28, near+44)][:trees]): put(t[i % 2], (x, y, z), i*1.7, (.85+.1*(i % 3))*hs)
    for y, q in ((near+12, .1), (near+36, .22), (near+70, .3), (150, .4)): haze(y, col, q*a, 34+z, z-1)
VINYL = lambda c='#c9cec4', c2='#a9b0a5': stone(c, c2, 'vinyl'+c, .28, .6, .0004)
def ward():   # night: moon through tall windows, one warm lamp at the nurses' desk
    k.reset(); W, Y1, H = 3.5, 9.5, 3.5; wl = paint('#c8cfc4', .6); dd = paint('#5f8480', .4, 'dado2'); fl = terrazzo('#a9a498', ('#6f6b62', '#8f8877', '#3f3e3b', '#d8d2c2'), tile=1.2, joint='#6b665c', size=70, rough=.16)
    room(W, -4, Y1, H, wl, fl, back=False); wallhole(-1.0, 1.0, 1.0, 2.9, W, H, Y1, wl); window((0, Y1+.1, 1.0), 2.0, 1.9, enamel('#dcdacf'), 3, 2)
    for s in (-1, 1): box(.012, Y1+4, 1.2, (s*(W-.006), (Y1-4)/2, 0), dd, r=0); box(.02, Y1+4, .03, (s*(W-.01), (Y1-4)/2, 1.2), wood(name='rail0', axis=1), r=.004)
    cl = fabric('#7fa8a2', 'wardcurtain', 260, .92, sheen=.3); 
    for i, y in enumerate((-1.2, 1.5, 4.2, 6.9)):
        for s in (-1, 1):
            hbed((s*2.35, y, 0), -s*pi/2, ['#7fa9a6', '#c9b58a', '#8a9fbf'][(i+(s > 0)) % 3], seed=i+s*4); gaspanel((s*(W-.012), y, 1.62), -s*pi/2, 1.4); curtainrail([(s*(W-.05), y+1.30, 0), (s*2.6, y+1.32, 0), (s*2.45, y+1.32, 0)], 2.25, cl, 9, i+s); monitor((s*(W-.24), y+.55, 1.75), -s*(pi/2+.25), pic=monpic('mon%d' % (i % 2), ('ecg', 'spo2', 'resp')[:3]), emit=1.5); ivpole((s*2.75, y-.82, 0), i, 1.95, 1+(i+s) % 2, 1 if i % 2 else 0)
            box(.42, .42, .74, (s*(W-.26), y-.75, 0), enamel('#d9d6ca'), r=.012); box(.38, .012, .2, (s*(W-.26), y-.965, .5), enamel('#d9d6ca'), r=.004); lathe([(0, 0), (.03, 0), (.034, .11), (.032, .11), (.029, .004)], (s*(W-.26), y-.75, .74), glass()); point((s*(W-.3), y+.2, 1.75), 5 if (i+s) % 2 == 0 else .4, '#ffcf96', .05)
    # nurses' desk under a lamp
    dk = wood('#8a5a34', '#5c391f', '#ad7a4c', 'ndesk', 0, .35); box(1.7, .62, .04, (0, 4.5, .74), dk, r=.008); box(1.62, .03, .72, (0, 4.22, .02), dk, r=.004); [box(.03, .56, .74, (s*.82, 4.5, 0), dk, r=.004) for s in (-1, 1)]; desklamp((-.5, 4.6, .78), 0, 60, '#1d4a42'); point((0, 4.7, 2.3), 16, '#ffc98a', .12); laptop((.28, 4.55, .78), pi+.25, emit=.8); [put(book([4, 8, 17][i], .03, .24, .18), (-.05, 4.52, .795+i*.032), (pi/2, pi/2, .3*i)) for i in range(3)]; quad(.21, .297, (-.33, 4.4, .782), picture(tex.sheet('chart1', seed=4), .75), (0, 0, .2), curl=.004, seg=8); chai((.05, 4.32, .78)); stetho((.45, 4.3, .78), 2.6, 1, '#5a1f2a')
    put(asset('chair', __import__('s_duty').chair), (-.1, 5.2, 0), pi+.4); [fan((0, y, H), .4, y, '#cfd2c9') for y in (0, 3.4, 6.8)]
    outside(-8, col='#1f2f4a', trees=6, near=20, a=.9); block((26, 120, -8), 40, 30, 7, .35); block((-30, 130, -8), 40, 22, 9, .3); ball(3.2, (-14, 210, 74), glow('#fff6dc', 9, 'moon')); world((.02, .036, .08), 1.6); sun(30, -10, 3.4, '#a9c4ff', .6); portal((0, Y1-.02, 1.95), (0, 0, 1.6), (2, 1.9)); area((0, -4.5, 3.0), (0, 2, .5), (4, 1), 40, '#9db7e6'); area((0, 3, H-.1), (0, 3, 0), (3, 9), 46, '#8fa8d8')
    camera((0, -3.5, 1.52), (0, 5, 1.42), 60, fstop=5.6, focus=(0, 5, 1))
ward.near, ward.far, ward.exp = 2, 16, 1.0
def day(e=3.5, rot=-40, p=.2, sp=9, elev=34, c='#ffe2b8'): k.sky(30, rot, p, 1, 1.6, 1); sun(elev, rot, sp, c, .7)
def med():   # internal medicine: the morning round. One bed, the window, the chart, a stethoscope
    k.reset(); W, Y1, H = 2.5, 2.4, 3.0; wl = paint('#d9d6c8', .6); wood_ = wood('#a98055', '#86613c', '#c39d70', 'wpanel', 0, .4, .8); room(W, -4, Y1, H, wl, terrazzo('#cfc8ba', size=80, tile=.8), back=False); wallhole(-2.05, .35, .85, 2.55, W, H, Y1, wl); window((-.85, Y1+.1, .85), 2.4, 1.7, enamel('#eeece4'), 2, 2); box(2.6, .36, .04, (-.85, Y1+.06, .83), stone(), r=.008); box(2.1, .03, 1.25, (1.42, Y1-.015, .0), wood_, r=.004)
    hbed((.75, 1.18, 0), 0, '#4f8f8a', .62, seed=5); gaspanel((.95, Y1-.03, 1.55), 0, 1.5); monitor((1.72, Y1-.35, 1.72), -.35, .42, .31); tube([(1.72, Y1, 1.75), (1.72, Y1-.3, 1.73)], .025, metal(), fine=0); ivpole((-.12, 1.75, 0), .4, 2.0, 2, 1); cl = fabric('#dccfae', 'mcurt', 240, .95); [curtain(.42, 2.3, (x, Y1-.09, .3), cl, 5, .04, seed=x) for x in (-2.22, .42)]; tube([(-2.45, Y1-.09, 2.62), (.68, Y1-.09, 2.62)], .012, chrome(), fine=0)
    # overbed table swung to the front with the round's things
    tb = wood('#b58a5c', '#93693f', '#cda878', 'obt', 0, .35); box(.86, .42, .028, (-.28, -.12, .92), tb, r=.01); tube([(.08, -.12, .92), (.08, -.12, .1)], .024, chrome(), fine=0); [tube([(.08, y-.12, .07), (-.55, y-.12, .07)], .018, enamel(), fine=0) for y in (-.17, .17)]; tube([(.08, -.29, .07), (.08, .05, .07)], .018, enamel(), fine=0); [castor((x, y-.12, 0), .03) for x in (.06, -.53) for y in (-.17, .17)]
    stetho((-.42, -.16, .948), .15, 1, '#173f5c'); clip((.0, -.12, .948), -.12); ophth((-.60, -.03, .948)); mug((-.03, .03, .948)) if 0 else None; stool((-1.35, .35, 0), .5); put(gltf(khr('GlassVaseFlowers'), 'vase', .34), (-.35, Y1-.02, .87), .3); fan((0, -.3, H), .3, .9); dispenser((2.2, Y1-.03, 1.45)); coat((-2.33, .9, 1.95), pi/2-.25)
    outside(-6, near=14); day(rot=-35, elev=33, sp=12); portal((-.85, Y1-.02, 1.7), (-.5, 0, 1.4), (2.4, 1.7)); area((1, -3.6, 2.8), (0, 1, .8), (3, 1.5), 60, '#fff3e2'); camera((-.35, -2.75, 1.5), (-.02, 1.2, 1.22), 62, fstop=6.3, focus=(-.2, -.1, 1))
med.near, med.far, med.exp = 1.8, 20, .55
def clip(loc, rot=0, pic=None):   # clipboard with a chart
    with since() as g: extrude(rrect(.235, .33, .012), .004, (0, 0, 0), wood('#8d6440', '#6b4727', '#a87c52', 'clipb', 1), r=.001); [quad(.205, .285, (0, -.012, .0048+i*.0006), picture(pic or tex.sheet('chart2', seed=6), .75, name='chart2'), (0, 0, .01*i), curl=.0015, seg=8) for i in range(3)]; mark(.030, (.075, .105, .0070), (0, 0, 0), depth=.0006); extrude(rrect(.11, .03, .008), .008, (0, .145, .005), steel(), r=.002); tube([(-.035, .155, .013), (-.03, .165, .022), (.03, .165, .022), (.035, .155, .013)], .003, chrome())
    return group(g.objs, loc, (0, 0, rot))
def ophth(loc, rot=1.2):   # ophthalmoscope handle, torch and tendon hammer
    with since() as g:
        b = plastic('#1c1e20', .4); tube([(0, 0, .014), (.11, 0, .014)], .0135, b, fine=0, seg=20); lathe([(0, 0), (.0145, 0), (.0145, .012), (.011, .02), (.011, .035)], (.11, 0, .014), chrome(), rot=(0, pi/2, 0)); box(.028, .024, .06, (.165, 0, .014), b, r=.008, base=False, rot=(0, pi/2, 0)); lathe([(0, 0), (.017, 0), (.018, .003), (0, .004)], (.19, 0, .027), chrome())
        tube([(-.02, .07, .008), (.17, .06, .008)], .004, chrome(), fine=0); extrude([(-.03, -.008), (.03, -.012), (.034, 0), (.03, .012), (-.03, .008)], .014, (.18, .06, .001), rubber('#8e2f24'), r=.004, rot=(0, 0, pi/2)); tube([(-.03, .0705, .008), (.06, .066, .008)], .0065, rubber(), fine=0)
    return group(g.objs, loc, (0, 0, rot))
def surg():   # general surgery: the theatre just before the first cut
    k.reset(); W, Y1, H = 2.9, 3.2, 3.1; wl = tiles('#a9c3bd', (.6, .6), '#8fa8a3', 'otwall', .18, .04, 'XZ', bumpy=.0004); ws = tiles('#a9c3bd', (.6, .6), '#8fa8a3', 'otwalls', .18, .04, 'YZ', bumpy=.0004); room(W, -4, Y1, H, ws, VINYL('#7f9a95', '#6a847f'), paint('#dfe4e1', .7), back=False); box(2*W, .1, H, (0, Y1+.05, 0), wl, r=0)
    ottable((0, .55, 0), 0, '#1f6f6a'); otlight((-.42, .55, 2.18), (0, .45, .95), .36, 5, 75, (-.05, 1.0, H)); otlight((.55, .95, 2.32), (0, .5, .95), .26, 5, 40, (-.05, 1.0, H)); 
    box(.62, .40, .012, (.18, -.62, 1.02), steel(), r=.004); tube([(.46, -.62, 1.02), (.62, -.62, .98), (.66, -.62, .5), (.66, -.62, .1)], .019, steel(), fine=6); tube([(.66, -.62, .07), (.0, -.62, .07)], .02, steel(), fine=0); tube([(.66, -.9, .07), (.66, -.34, .07)], .02, steel(), fine=0); [castor(p, .035) for p in ((.02, -.62, 0), (.66, -.88, 0), (.66, -.36, 0))]; instruments((.18, -.62, 1.032), 0)
    trolley((-1.75, 1.7, 0), 0, 1.0, .5, .9); instruments((-1.75, 1.7, .905), 0, seed=5, w=.8); anaes((1.72, 1.85, 0), -.35); ivpole((-.75, 1.75, 0), .2, 1.95, 2); door((-1.9, Y1-.03, 0), 1.0, 2.1, 0, steel()); quad(.62, .82, (.55, Y1-.045, 1.75), picture(tex.film(), .3, 3.2, 'filmlit')); box(.72, .05, .92, (.55, Y1-.02, 1.29), steel(), r=.01); clock((-.35, Y1-.01, 2.4), 0); stool((-.95, -.35, 0), .3); bucket((1.15, -.3, 0)); box(.5, .3, .4, (2.4, Y1-.18, 0), steel(), r=.01)
    ceilinglights((-1.9, 1.9), (-1.2, 1.4), H, (.6, 1.2), 30, '#f2f7ff'); area((0, -3.7, 2.6), (0, .5, .9), (2.6, 1.2), 26, '#eaf2ff'); world((.5, .6, .7), .12); camera((-.12, -2.75, 1.62), (.0, .8, 1.32), 60, fstop=5.6, focus=(.1, -.2, 1))
surg.near, surg.far = 1.6, 8
def bucket(loc):
    with since() as g: lathe([(0, .10), (.13, .10), (.16, .34), (.17, .345), (.165, .35), (.155, .34), (.126, .106), (0, .106)], m=steel()); lathe([(.14, .16), (.175, .16), (.175, .185), (.14, .185)], m=steel()); [castor((.17*cos(a), .17*sin(a), 0), .03) for a in (0, 2.1, 4.2)]
    return group(g.objs, loc)
def anaes(loc, rot=0):   # anaesthesia workstation
    with since() as g:
        e = enamel('#e3e6e4'); dg = plastic('#4d575c', .4); s = steel(); box(.72, .58, .10, (0, 0, .10), dg, r=.03); [castor((x*.3, y*.24, 0), .055) for x in (-1, 1) for y in (-1, 1)]; box(.66, .5, .62, (0, .02, .2), e, r=.02)
        for i in range(3): box(.60, .02, .165, (0, -.235, .24+i*.185), e, r=.008); box(.24, .02, .014, (0, -.252, .35+i*.185), dg, r=.005)
        box(.72, .52, .025, (0, -.01, .82), s, r=.008); box(.66, .22, .62, (0, .16, .845), e, r=.02); 
        for i, c in enumerate(('#7a3d8f', '#d9a51f')):   # vaporisers
            x = -.17+i*.16; lathe([(0, 0), (.055, 0), (.055, .15), (.045, .17), (0, .17)], (x, -.01, .93), e, seg=56); lathe([(.056, .02), (.0565, .05), (.056, .05)], (x, -.01, .93), plastic(c, .3)); lathe([(0, .205), (.044, .205), (.05, .198), (.052, .172)], (x, -.01, .93), plastic(c, .3))
        [(cyl(.011, .22, (.09+i*.045, .035, .93), glass('#ffffff', .02, 'dripglass')), cyl(.0125, .02, (.09+i*.045, .035, .91), plastic(c, .35), bev=.003), cyl(.007, .012, (.09+i*.045, .035, .98+i*.04), plastic('#d8482f', .4))) for i, c in enumerate(('#f0f0ec', '#3b7fb0', '#e0b52e'))]
        monitor((-.14, .16, 1.66), 0, .38, .29, monpic('vent', ('co2', 'resp', 'art'))); monitor((.24, .16, 1.62), -.25, .32, .24); cyl(.018, .16, (-.14, .16, 1.46), s); cyl(.018, .16, (.24, .16, 1.42), s)
        lathe([(0, 0), (.075, 0), (.078, .01), (.078, .20), (.07, .205), (0, .205)], (-.40, -.12, .50), mat('sodalime', lambda n, b: n.set(b, 'Base Color', n.mix(n('ShaderNodeTexVoronoi', {'Vector': n.obj(), 'Scale': 160}).outputs[0], '#f4f2ec', '#b9b4aa')), rough=.2, Coat_Weight=.8)); cushion(.14, .24, .10, (-.42, -.30, .55), rubber('#20344a'), (.2, 0, 0), e=.5, wrinkle=.004)
        hose = plastic('#cfe5ec', .25, 'hose2')
        for i in (0, 1): q = spline([(-.40+i*.06, -.20, .74), (-.44, -.42, .86), (-.70, -.50+.06*i, .98), (-1.05, -.40+.05*i, 1.06)], 40); tube(q, .012, hose, fine=0, radii=lambda t: 1+.16*sin(t*660))
    return group(g.objs, loc, (0, 0, rot))
def icu():   # critical care: glass bay at dawn, ventilator, pumps, screens
    k.reset(); W, Y1, H = 2.7, 2.6, 3.0; wl = paint('#cfd6d6', .5); room(W, -4, Y1, H, wl, VINYL('#b3bab8', '#98a19f'), back=False); wallhole(-2.2, 2.2, 1.0, 2.6, W, H, Y1, wl); window((0, Y1+.1, 1.0), 4.4, 1.6, metal('#9aa1a4', .4, 'icuframe'), 3, 1)
    hbed((0, 1.0, 0), 0, '#6d8fa8', .5, seed=9); gaspanel((-1.25, Y1-.03, .84), 0, 1.5); gaspanel((1.25, Y1-.03, .84), 0, 1.5); ventilator((-1.22, .55, 0), .55)
    c = metal('#c4c8c9', .3); [cyl(.03, H, (s*.95, Y1-.42, 0), c) for s in (-1, 1)]; monitor((.98, Y1-.62, 1.78), -.28, .5, .37, monpic('icu', ('ecg', 'art', 'spo2', 'resp', 'co2'))); monitor((-.95, Y1-.62, 1.72), .3, .40, .30, monpic('mon1', ('ecg', 'spo2', 'resp'))); tube([(s*.95, Y1-.42, 1.75) for s in (1,)]+[(.98, Y1-.6, 1.75)], .02, c, fine=0); tube([(-.95, Y1-.42, 1.7), (-.95, Y1-.6, 1.7)], .02, c, fine=0)
    ivpole((1.25, .95, 0), .3, 2.05, 2, 3); ivpole((1.62, 1.35, 0), .9, 1.95, 2, 2); [cable([(1.2, .86, 1.45-i*.2), (.95, .7, 1.0-i*.05), (.55, .75, .95), (.3, .8, .85)], .0022, '#dfe9ec') for i in range(3)]
    crashcart((2.12, -.1, 0), -.6); defib((2.12, -.1, 1.0), -.6); stool((-1.7, -.5, 0), .4); trolley((-2.1, 1.7, 0), 0, .7, .45); dispenser((-2.45, Y1-.03, 1.4)); tray((-2.1, 1.7, .875))
    outside(-14, near=40, trees=8, col='#f3cfa4', hs=1.2); block((-26, 95, -14), 26, 38, 3, .3); block((22, 110, -14), 32, 46, 4, .3); block((60, 130, -14), 30, 30, 5, .3); k.sky(6, 12, .16, 1, 2.6, 1.2); sun(17, 26, 6, '#ffbe82', .9); portal((0, Y1-.02, 1.8), (0, 0, 1.4), (4.4, 1.6)); ceilinglights((-1.4, 1.4), (-.8, 1.2), H, (.3, 1.2), 9, '#fff3df'); area((0, -3.7, 2.6), (0, .8, 1), (3, 1.4), 34, '#eef4ff'); camera((.05, -2.9, 1.56), (0, 1.0, 1.28), 62, fstop=6.3, focus=(0, .3, 1.1))
icu.near, icu.far = 1.8, 14
def tray(loc):
    with since() as g: lathe([(0, 0), (.10, 0), (.12, .03), (.124, .031), (.118, .03), (.098, .004), (0, .004)], (.12, 0, 0), steel()); box(.2, .14, .06, (-.15, .03, 0), enamel('#e9e4d4'), r=.004); [box(.09, .05, .03, (-.15+.02*i, -.1, .0+i*.0), plastic('#dfe7ea', .5), r=.003) for i in range(1)]; [cyl(.013, .05, (.0+i*.03, -.12, 0), glass('#d8b06a' if i else '#ffffff', 0, 'vialg%d' % i)) for i in range(3)]
    return group(g.objs, loc)
def er():   # casualty at night: resus bay, doors open to the ambulance
    k.reset(); W, Y1, H = 2.8, 3.4, 3.0; wl = tiles('#e3e4dd', (.3, .6), '#c4c6bf', 'erw', .16, .05, 'XZ'); ws = tiles('#e3e4dd', (.3, .6), '#c4c6bf', 'erws', .16, .05, 'YZ'); room(W, -4, Y1, H, ws, VINYL('#a8aeb0', '#8d9496'), back=False); wallhole(-1.25, 1.25, 0, 2.35, W, H, Y1, wl, .2); al = metal('#c2c6c8', .35, 'eralu')
    box(2.7, .12, .14, (0, Y1-.02, 2.35), al, r=.01); [box(.06, .1, 2.35, (x, Y1+.05, 0), al, r=.004) for x in (-1.25, 1.25)]; 
    for s in (-1, 1):   # glass doors slid half open
        box(.05, .04, 2.3, (s*.72, Y1+.0, .02), al, r=.004); box(.05, .04, 2.3, (s*1.70, Y1-.06, .02), al, r=.004); [box(1.0, .04, .07, (s*1.22, Y1-.03, z), al, r=.004) for z in (.02, 2.25)]; q = quad(.98, 2.2, (s*1.22, Y1-.03, 1.17), glass('#eef6f3', .0, 'pane', thin=True)); q.name = 'pane'; quad(.96, .10, (s*1.22, Y1-.045, 1.15), plastic('#b3261e', .3))
    quad(1.9, .3, (0, Y1-.085, 2.68), picture(tex.label('ersign', 'EMERGENCY', '', '#a8160f', '#ffffff', 1200, 190), .3, .9)); box(1.96, .05, .36, (0, Y1-.055, 2.5), blackmetal(), r=.01)
    ambulance((.25, Y1+4.6, -.05), pi); grid(60, 40, 1, 1, lambda x, y: -.05, earth('#4b4b4d', '#38383a', 'tar', .6), (0, Y1+20.2, 0)); outside(-.3, near=26, trees=6, col='#1b2740', a=.8); [point((x, Y1+3, 4.0), 160, '#ffcf96', .2) for x in (-4, 4)]; box(8, 5, .2, (0, Y1+2.6, 3.4), paint('#d9d6ca'), r=.02)
    hbed((-.55, .9, 0), .0, '#a9b9bb', .35, empty=True, seed=3); crashcart((1.05, .55, 0), -.45); defib((1.05, .55, 1.0), -.45); monitor((-1.55, 1.75, 1.75), .35, .46, .34, monpic('icu', ('ecg', 'art', 'spo2', 'resp', 'co2'))); box(.05, 1.0, .05, (-2.3, 1.75, 1.72), metal(), r=.01, rot=(0, 0, pi/2)); ivpole((-1.45, 1.15, 0), .3, 2.0, 2, 1); cylinder_o2((2.35, 1.9, 0)); cylinder_o2((2.35, 1.6, 0)); bvm((-.45, .35, .69)); otlight((-.75, .7, 2.3), (-.5, .8, .7), .24, 5, 26, (-1.2, 1.4, H)); gaspanel((-W+.03, .8, 1.5), pi/2, 1.5); trolley((-2.1, -.1, 0), pi/2, .75, .48); tray((-2.1, -.1, .875))
    ceilinglights((-1.4, 1.4), (-1.4, 1.4), H, (.6, 1.2), 13, '#fff3e0'); area((0, -3.7, 2.6), (0, .8, .9), (3, 1.4), 12, '#e4edff'); world((.02, .035, .07), 1); camera((.12, -2.85, 1.52), (.02, 1.2, 1.28), 62, fstop=6.3, focus=(.2, .6, 1))
er.near, er.far = 1.8, 16
def bvm(loc):   # bag and mask
    with since() as g: b = plastic('#3b7fa8', .3, 'bvm'); lathe([(.012, 0), (.035, .015), (.058, .06), (.062, .10), (.058, .14), (.035, .185), (.014, .2)], (0, 0, .06), b, rot=(0, pi/2, .3)); cyl(.02, .06, (.2, .06, .06), glass('#ffffff', .03, 'dripglass'), rot=(0, pi/2, .3)); lathe([(.016, .05), (.03, .035), (.05, .01), (.055, .0), (.05, -.008), (.043, 0), (.026, .032)], (.29, .09, .06), glass('#e9f6fa', .03, 'maskg'), rot=(0, -pi/2, .3))
    return group(g.objs, loc)
VAN = [(-2.47, .80), (-2.40, .98), (-2.10, 1.15), (-1.93, 1.24), (-1.45, 1.96), (-1.18, 2.18), (-.7, 2.25), (2.30, 2.25), (2.43, 2.19)]
def vroof(y):
    y = min(max(y, VAN[0][0]), VAN[-1][0])
    for (a, p), (b, q) in zip(VAN, VAN[1:]):
        if y <= b: t = (y-a)/(b-a); return p+(q-p)*t
def vside(y, z): return .95*(1-.17*max(0, (-y-1.85)/.62)**2)*(1-.085*max(0, (z-1.15)/1.1)**1.5)
def vpatch(s, y0, y1, z0, z1, m, off=.003, r=.06, name='vpatch', n=16):   # a panel that lies on the curved side of the van, corners rounded
    a, b = (y1-y0)/2, (z1-z0)/2; cy, cz = (y0+y1)/2, (z0+z1)/2; r = min(r, a, b); V, U, F = [], [], []
    for j in range(n+1):
        for i in range(n+1):
            u, v = i/n*2-1, j/n*2-1; x, z = u*a, v*b; dx, dz = max(abs(x)-(a-r), 0), max(abs(z)-(b-r), 0); L = math.hypot(dx, dz)
            if L > r: x = math.copysign(a-r+dx*r/L, x); z = math.copysign(b-r+dz*r/L, z)
            V.append((s*(vside(cy+x, cz+z)+off), cy+x, cz+z)); U.append(((s*u+1)/2, (v+1)/2))
    for j in range(n):
        for i in range(n): q = j*(n+1)+i; f = (q, q+1, q+n+2, q+n+1); F.append(f if s > 0 else f[::-1])
    return mesh(name, V, F, m, U, True)
def ambulance(loc, rot=0):   # a working van: drawn-in roof, wrapped lamps, real door gaps, steel wheels (nose faces -Y before turning)
    with since() as g:
        w = plastic('#efeee9', .2, 'vanwhite', .7, .0001); red = plastic('#c22a20', .25, None, .5); teal = plastic('#1f7f78', .25, None, .5); dk = plastic('#1a1c1e', .5); gl = plastic('#10181b', .05, 'vanglass', .9); cut = plastic('#1d2022', .7, 'seam_'); lens = plastic('#eef1ef', .06, 'headl', .9); Wd = 1.9
        V, F = [], []; ys = [-2.47+.02*k_ for k_ in range(61)]+[-1.25+.12*k_ for k_ in range(1, 30)]+[2.30, 2.36, 2.40, 2.43]; ys = sorted(set(round(y, 3) for y in ys)); M = 0
        for y in ys:
            H = vroof(y); rc = min(.19, (H-.42)*.4); ring = [(vside(y, .42+(H-rc-.42)*k_/14), .42+(H-rc-.42)*k_/14) for k_ in range(15)]; x1 = ring[-1][0]; ring += [(x1-rc+rc*cos(a), H-rc+rc*sin(a)) for a in [k_*pi/2/8 for k_ in range(1, 9)]]; top = [(x*(1-k_/6), H+.025*(1-(1-k_/6)**2)) for k_ in range(1, 6) for x in [x1-rc]]; half = ring+top; full = [(x, z) for x, z in half]+[(0, H+.025)]+[(-x, z) for x, z in half[::-1]]; M = len(full); V += [(x, y, z) for x, z in full]
        for a in range(len(ys)-1):
            for b in range(M-1): q = a*M+b; F.append((q, q+1, q+M+1, q+M))
        F += [tuple(range(M)), tuple(range((len(ys)-1)*M+M-1, (len(ys)-1)*M-1, -1))]; o = mesh('van', V, F, w, None, True); box(Wd-.12, 4.7, .3, (0, 0, .26), dk, r=.03)
        for y in (-1.6, 1.45):
            for s in (-1, 1):
                X = s*.952; lathe([(0, -.004), (.405, -.004), (.405, .004), (.385, .006), (0, .006)], (X, y, .335), plastic('#0c0d0e', .8, 'arch'), rot=(0, s*pi/2, 0)); c = (X+s*.022, y, .335); R_ = (0, s*pi/2, 0)
                lathe([(.215, -.02), (.222, .004), (.26, .012), (.305, .004), (.328, -.016), (.336, -.05), (.336, -.19), (.30, -.21), (0, -.21)], c, rubber(), 96, R_); lathe([(0, -.004), (.035, -.004), (.045, -.012), (.052, -.034), (.10, -.050), (.155, -.046), (.182, -.026), (.205, .002), (.217, .004), (.220, -.012)], c, metal('#c3c8ca', .3, 'steelrim'), 96, R_)
                for a in [k_*pi/4 for k_ in range(8)]: cyl(.021, .010, (c[0]-s*.055 if s > 0 else c[0]+.055-.010*0, y+.128*cos(a), .335+.128*sin(a)), plastic('#08090a', .9, 'hole'), rot=(0, pi/2, 0), bev=0, seg=20); cyl(.007, .012, (c[0]-s*.030-.006, y+.072*cos(a+.3), .335+.072*sin(a+.3)), chrome(), rot=(0, pi/2, 0), bev=0, seg=6)
        for s in (-1, 1):   # sides
            for y0, y1, z0, z1 in ((-1.58, -.70, 1.24, 1.93), (-.48, .46, 1.24, 1.90)): vpatch(s, y0-.022, y1+.022, z0-.022, z1+.022, plastic('#16181a', .6, 'gasket'), .002, .09); vpatch(s, y0, y1, z0, z1, gl, .005, .075)
            vpatch(s, .78, 2.18, 1.42, 1.86, plastic('#dbe5e7', .3, 'frost', .4), .003, .07); vpatch(s, .60, 2.40, 1.90, 2.03, picture(tex.label('ambs', 'AMBULANCE', '', '#efeee9', '#c22a20', 1240, 90), .3), .004, .001)
            vpatch(s, -2.10, 2.41, 1.09, 1.18, teal, .003, .002, n=40); vpatch(s, -2.10, 2.41, 1.03, 1.062, red, .003, .002, n=40)
            for y, z1 in ((-.60, 2.03), (.58, 2.03)): vpatch(s, y-.004, y+.004, .52, z1, cut, .0045, .001)
            vpatch(s, -1.93, -1.922, .72, 1.22, cut, .0045, .001); vpatch(s, -.60, .58, .515, .523, cut, .0045, .001, n=24); vpatch(s, -1.90, -.60, .72, .728, cut, .0045, .001, n=24); vpatch(s, -.60, 2.40, 2.03, 2.037, cut, .0045, .001, n=40)
            [(vpatch(s, y-.075, y+.075, .93, .985, plastic('#c9cccb', .4, 'cup'), .004, .02), box(.022, .125, .022, (s*(.95+.018), y, .955), dk, r=.008)) for y in (-.78, .42)]; vpatch(s, -2.33, -2.08, .80, .97, lens, .006, .05); vpatch(s, -2.06, -2.00, .82, .93, plastic('#e07a12', .15, 'amberlens', .6), .006, .02); vpatch(s, 1.86, 1.94, .74, .79, plastic('#e07a12', .15, 'amberlens', .6), .006, .015); vpatch(s, 2.30, 2.40, .95, 1.30, plastic('#b01a12', .12, 'taillamp', .6), .008, .03)
            box(.10, .15, .24, (s*(Wd/2+.15), -1.66, 1.30), dk, r=.035); quad(.082, .20, (s*(Wd/2+.15), -1.584, 1.42), chrome(), (pi/2, 0, pi)); tube([(s*.93, -1.60, 1.34), (s*1.02, -1.64, 1.33), (s*(Wd/2+.12), -1.655, 1.37)], .014, dk, fine=4)
        ws = lambda x0, x1, y0, y1, m, off: grid(1, 1, 20, 14, lambda u, v: Vector(((x0+(x1-x0)*(u+.5))*(1-.10*(v+.5)), y0+(y1-y0)*(v+.5)-off*.8-.05*(1-(2*u)**2)*.0, vroof(y0+(y1-y0)*(v+.5))+.025*(1-(2*u)**2)+off*.6)), m, name='screen')
        ws(-.80, .80, -1.915, -1.44, plastic('#16181a', .6, 'gasket'), .003); ws(-.765, .765, -1.89, -1.465, gl, .008); [tube([(x, -1.93, 1.265), (x+.30, -1.80, 1.47), (x+.42, -1.74, 1.56)], .008, dk, fine=4) for x in (-.55, .05)]
        [quad(.36, .15, (s*.55, -2.482, .87), lens, (pi/2+.1, 0, s*.16)) for s in (-1, 1)]; box(1.74, .12, .24, (0, -2.44, .42), dk, r=.05); box(.86, .02, .13, (0, -2.478, .70), dk, r=.02); quad(.46, .10, (0, -2.502, .53), plastic('#f3f3ee', .4, 'platew')); [box(1.40, .26, .035, (0, y, 2.255), dk, r=.012) or 0 for y in (-.95,)]; box(.30, .22, .055, (0, -.95, 2.285), plastic('#dfe4e6', .3), r=.015); [box(.50, .22, .085, (s*.42, -.95, 2.285), glass('#7fa4e8' if s < 0 else '#e8796c', .08, 'bar%d' % s), r=.03) for s in (-1, 1)]
        y = 2.445
        for s in (-1, 1): box(.74, .012, 1.50, (s*.385, y, .58), w, r=.03); box(.58, .014, .56, (s*.385, y+.002, 1.42), gl, r=.05); box(.74, .013, .10, (s*.385, y+.001, 1.09), red, r=.001); box(.09, .03, .36, (s*.835, y-.01, .95), plastic('#b01a12', .12, 'taillamp', .6), r=.015); box(.09, .03, .1, (s*.835, y-.01, 1.34), plastic('#e07a12', .15, 'amberlens', .6), r=.015); tube([(s*.06, y+.01, .9), (s*.06, y+.04, .93), (s*.06, y+.04, 1.05), (s*.06, y+.01, 1.08)], .012, dk)
        box(1.75, .1, .16, (0, y+.02, .40), dk, r=.03); box(1.3, .24, .10, (0, 2.10, 2.255), plastic('#dfe4e6', .2), r=.03); [box(.36, .20, .09, (s*.45, 2.10, 2.27), glow('#5a8bff' if s < 0 else '#ff4a35', 26 if rot == pi else 1.2, 'beacon%d%d' % (s, rot == pi)), r=.03) for s in (-1, 1)]; quad(1.1, .13, (0, y+.0085, 2.09), picture(tex.label('amb', 'AMBULANCE', '', '#efeee9', '#c22a20', 1200, 140), .3), (pi/2, 0, pi))
    return group(g.objs, loc, (0, 0, rot))
ALL = dict(ward=ward, med=med, surg=surg, icu=icu, er=er)
def go(ALL):
    n = sys.argv.pop(1); f = ALL[n]; main(n, f, near=getattr(f, 'near', 2), far=getattr(f, 'far', 14), exposure=getattr(f, 'exp', .3))
if __name__ == '__main__': go(ALL)
