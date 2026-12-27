import sys; sys.path.insert(0, '/home/user/r')
from o import *; import k, tex
from PIL import Image, ImageDraw, ImageFont
def board():
    W, H = 2000, 420; im = Image.new('RGB', (W, H), '#0e3f6b'); d = ImageDraw.Draw(im); d.rectangle((14, 14, W-15, H-15), outline='#f2efe4', width=7); te = ImageFont.truetype('/home/user/assets/noto-telugu-700.ttf', 118, layout_engine=ImageFont.Layout.RAQM); d.text((W/2, 135), 'ప్రాథమిక ఆరోగ్య కేంద్రం', font=te, fill='#f7f3e6', anchor='mm', language='te'); d.text((W/2, 300), 'PRIMARY HEALTH CENTRE', font=tex.ft(112), fill='#f7f3e6', anchor='mm'); return tex.save(im, 'phcboard.png')
def gz(x, y):   # yard: nearly flat, a hollow near the camera that holds rain water, a worn track
    z = .03*fbm(x*.35, y*.35, 2, 4)+.008*fbm(x*2.5, y*2.5, 5, 3); d = ((x+.5)/3.6)**2+((y+8.35)/1.55)**2+.3*fbm(x*.7, y*.7, 9); z -= .26*max(0, 1-d)**.8 if d < 1 else 0; z -= .02*(math.exp(-((x-y*.55-6.4)/.14)**2)+math.exp(-((x-y*.55-5.2)/.14)**2))*(y < -3); return z
def build():
    k.reset(); wl = weather('#e9dcbc'); dado = weather('#2f7a72', 'dado'); con = stone('#b7b0a3', '#948d80', 'conc', .85); wood_ = plastic('#2d6e74', .5, 'doorpaint', .1)
    tr = lambda x, y: gz(x, y); g = grid(60, 40, 420, 420, lambda x, y: gz(x, y), earth('#a9835a', '#77603f', wet=-.13)); g.location = (0, 0, 0); grid(900, 900, 1, 1, lambda x, y: -.12, lawnmat(), (0, 464, 0)); water(9, 4.4, (-.5, -8.4, -.125), wave=.0022, scale=5, col='#4a3725')
    # building
    B0, B1, D, PL = -6.6, 6.6, 5.0, .48; box(B1-B0+.5, 2.5+.1, PL, (0, -1.2, 0), con, r=.02); box(B1-B0, D, PL, (0, D/2, 0), con, r=.02)
    HW = 3.3; ops = [(-5.1, 1.3, .95, 1.35), (-2.9, 1.0, 0, 2.15), (0, 1.5, 0, 2.2), (2.9, 1.0, 0, 2.15), (5.1, 1.3, .95, 1.35)]; xs = [B0]
    for cx, w, z, h in ops:
        a, b_ = cx-w/2, cx+w/2; x0 = xs[-1]; seg(x0, a, 0, HW, wl, dado, PL); 
        if z: seg(a, b_, 0, z, wl, dado, PL)
        seg(a, b_, z+h, HW, wl, dado, PL); xs.append(b_)
        for s in (-1, 1): box(.07, .13, h, (cx+s*(w/2-.03), .02, PL+z), wood_, r=.006)
        box(w, .13, .07, (cx, .02, PL+z+h-.07), wood_, r=.006); box(w+.02, 2, h+.02, (cx, 2.2, PL+z), mat('inroom', col='#3a3a34', rough=1), r=0) if 0 else None
        if z:   # window: open shutters, steel bars
            box(w+.16, .2, .06, (cx, -.03, PL+z-.06), con, r=.01); [cyl(.007, w-.1, (cx-w/2+.05, .03, PL+z+.12+i*.135), blackmetal(), rot=(0, pi/2, 0), bev=0) for i in range(9)]
            for s in (-1, 1): shutter(w/2-.03, h-.06, (cx+s*(w/2-.02), -.05, PL+z+.02), s, 1.9, wood_)
        else:
            if cx == 0: [shutter(w/2-.05, h-.09, (cx+s*(w/2-.05), .0, PL+.01), s, 1.45, wood_, 1) for s in (-1, 1)]
            else: shutter(w-.12, h-.09, (cx-(w/2-.06), .0, PL+.01), -1, .0 if cx < 0 else .5, wood_, 1)
    seg(xs[-1], B1, 0, HW, wl, dado, PL); box(B1-B0-.5, .1, HW, (0, D, PL), wl, r=0); [box(.2, D-.2, HW, (s*6.5, D/2+.1, PL), wl, r=0) for s in (-1, 1)]; box(B1-B0+.9, D+.7, .16, (0, D/2+.1, PL+HW), con, r=.02); box(B1-B0+.9, .14, .5, (0, -.18, PL+HW+.16), wl, r=.02); box(B1-B0-.4, D-.3, .02, (0, D/2, PL+.0), terrazzo('#a8a08f', tile=.6), r=0)
    area((-.2, 3, 3.3), (0, 1, 1), (5, 2), 120, '#fff2df').visible_glossy = False; quad(1.2, 1.6, (.35, 4.9, 2.1), picture(tex.poster('p1', 'VACCINES', 'Every Wednesday', '#f6e7b2', '#7c2a1c'), .6))
    # verandah: columns, beam, tiled roof
    for i in range(7):
        x = -6.3+i*2.1
        if i == 3: continue
        box(.3, .3, .22, (x, -2.18, PL), con, r=.02); cyl(.115, 2.1, (x, -2.18, PL+.22), wl, seg=40); cyl(.118, .7, (x, -2.18, PL+.22), dado, seg=40, bev=0); box(.27, .27, .12, (x, -2.18, PL+2.32), con, r=.02)
    box(13.2, .2, .22, (0, -2.18, PL+2.44), wl, r=.015); tileroof(13.9, 2.75, .72, (0, -1.36, PL+3.0)); [box(.055, 2.8, .07, (-6.8+i*.68, -1.36, PL+2.93), wood('#5b3b22', '#33200f', '#7a5230', 'rafter', 1), r=.004, rot=(atan2(.72, 2.75), 0, 0), base=False) for i in range(21)]; tube([(-6.95, -2.76, PL+2.63), (6.95, -2.76, PL+2.63)], .05, metal('#8f9698', .45, 'gutter'), fine=0)
    # steps and ramp
    for i in range(3): box(2.3, .3, PL*(3-i)/4, (0, -2.62-i*.3, 0), con, r=.012)
    v = [(-2.75, -2.5, PL-.005), (-1.45, -2.5, PL-.005), (-1.45, -6.0, .0), (-2.75, -6.0, .0), (-2.75, -2.5, -.2), (-1.45, -2.5, -.2), (-1.45, -6, -.2), (-2.75, -6, -.2)]; mesh('ramp', v, [(0, 3, 2, 1), (0, 4, 7, 3), (1, 2, 6, 5)], con); rl = metal('#c7cbcc', .3, 'rail')
    for x in (-2.72, -1.48):
        for h in (.55, .9): tube([(x, -2.5, PL+h), (x, -5.8, .03+h), (x, -6.0, .02+h-.02)], .022, rl, fine=0)
        for t in (0, .33, .66, 1): cyl(.018, .9, (x, -2.5-3.35*t, PL*(1-t*.96)), rl, bev=0)
    quad(5.2, 1.09, (0, -2.985, PL+3.62), picture(board(), .4), (pi/2+.04, 0, 0)); box(5.3, .05, 1.16, (0, -2.915, PL+3.04), blackmetal(), r=.01, rot=(.04, 0, 0)); [cyl(.02, .7, (x, -2.88, PL+2.55), blackmetal(), bev=0) for x in (-2.3, 0, 2.3)]
    # water tank, bench, notices, bicycle stand area
    lathe([(0, 0), (.62, 0), (.65, .04), (.65, .2), (.63, .23), (.65, .26), (.65, .5), (.63, .53), (.65, .56), (.65, .8), (.6, .92), (.25, 1.08), (.25, 1.14), (0, 1.16)], (4.6, 2.6, PL+HW+.16+.5), plastic('#1c1d1f', .5, 'tank')); box(1.6, 1.6, .5, (4.6, 2.6, PL+HW+.16), con)
    bw = wood('#7a5a3a', '#4c3622', '#9a7850', 'benchw', 0, .6); [(box(1.7, .11, .035, (cx, -.55-i*.13, PL+.43), bw, r=.006), ) for cx in (-1.55, 4.3) for i in range(3)]; [box(1.7, .025, .1, (cx, -.40, PL+.6+i*.14), bw, r=.006) for cx in (-1.55, 4.3) for i in range(2)]; [box(.05, .42, .43, (cx+s*.7, -.65, PL), blackmetal(), r=.006) for cx in (-1.55, 4.3) for s in (-1, 1)]
    quad(.5, .7, (-4.05, -.013, PL+1.75), picture(tex.poster('p2', 'WASH HANDS', 'Before you eat', '#dff0ea', '#14524a'), .5)); quad(.5, .7, (1.75, -.013, PL+1.75), picture(tex.poster('p3', 'MOTHER CARE', 'Checkups are free', '#fbe7dc', '#8a3322'), .5)); quad(.42, .6, (3.95, -.013, PL+1.78), picture(tex.poster('p4', 'OPD', '9 AM to 4 PM', '#f5f2e6', '#143f63'), .5))
    # what stands in the yard
    put(auto(), (2.25, -5.5, gz(2.25, -5.5)-.004), -.52); handpump((-4.6, -5.2, gz(-4.6, -5.2)), -.5); pots()
    lm = leafmat('#42661f', '#86a23a', 'neem'); put(tree('neem', 'Ash Large', 7, 10.5, lm, (.085, .028), 22, .55, 'oak', 5), (-7.6, -3.3, -.1), .6); lm2 = leafmat('#34541c', '#6d8a30', 'mango'); mg = tree('mango', 'Oak Large', 3, 9, lm2, (.17, .05), 14, .6, 'oak', 5)
    for x, y, s, r in ((9.6, 3.5, .95, 1), (-10.5, 9.5, 1.1, 2), (15, 16, 1.2, 4), (-19, 22, 1.2, .5), (3, 24, .9, 3), (-6, 34, 1, 0)): put(mg, (x, y, -.1), r, s)
    for i, (x, y, h) in enumerate(((7.2, 9, 10.5), (10.8, 12, 12), (-3.6, 13, 11), (-14, 14, 12), (18, 24, 12), (-1, 22, 11.5))): put(palm(i % 3+1, h if i < 3 else [10.5, 12, 11][i % 3]), (x, y, -.1), i*1.3)
    kp = lambda x, y: not (abs(x) < 7.1 and y > -2.9) and not (.6 < x < 5.5 and y < -2) and ((x+.5)/3.9)**2+((y+8.4)/1.75)**2 > 1 and (abs(x) > 5.5 or y < -7 or random.random() < .22) and not (abs(x) < 1.5 and y > -7) and not (-2.95 < x < -1.25 and y > -6.2)
    turf((-14, -10.6, 14, 6), 9000, .13, 1, z=tr, keep=kp); turf((-30, 5, 30, 30), 5000, .2, 4, sc=(1, 2.4))
    dl = twig('fallen', 3, .12, (.09, .032), mat('dryleaf', col='#8a6a2c', rough=.7), 3); points('fallenleaves', [(x, y, gz(x, y)+.012) for x, y in [(R_.uniform(-7, 7), R_.uniform(-10.5, -2.9)) for _ in range(700)] if ((x+.5)/3.7)**2+((y+8.4)/1.6)**2 > 1], dl, (.5, 1.1), .25, 5)
    def rock(i): r = R_; o = ball(1, (0, 0, 0), stone('#9c8f7e', '#6f6558', 'rock', .9), seg=20); [setattr(v, 'co', v.co*(1+.35*fbm(v.co.x*1.3+i, v.co.y*1.3, v.co.z*1.3))) for v in o.data.vertices]
    rk = [asset(f'rock{i}', lambda i=i: rock(i)) for i in range(4)]; r = random.Random(8)
    for i in range(260):   # stones of every size, half sunk, thick in some places and none in others
        a = r.uniform(0, 6.28); d = r.uniform(.96, 1.5); x, y = -.5+3.7*d*cos(a), -8.4+1.6*d*sin(a)
        if fbm(x*.9, y*.9, 6) < -.12 or (.9 < x < 4 and y > -6.9): continue
        s = r.choices([.012, .02, .032, .055, .10], [5, 5, 3, 1, .35])[0]*r.uniform(.8, 1.3); put(rk[i % 4], (x, y, gz(x, y)-s*.12), r.uniform(0, 6), (s, s*r.uniform(.6, 1.15), s*r.uniform(.45, .7)))
    # the Eastern Ghats behind, and morning haze
    for y, h, sd, c in ((260, 46, 1, '#5d7355'), (420, 78, 5, '#6c8073')): grid(900, 1, 200, 1, lambda x, z: Vector((x, 0, (z+.5)*(h*(.55+.6*fbm(x*.006+sd, sd, 0, 5))))), mat('hill'+c, col=c, rough=1), (0, y, 0))
    for y, a_ in ((19, .06), (30, .1), (60, .16), (180, .3), (320, .35)): haze(y, '#e9e3cf', a_, 60, -1, 1200)
    k.sky(22, 122, .15, 1.0, 2.2, 1); sun(25, 122, 7.2, '#ffd9a2', .6); camera((-.1, -13.6, 1.55), (.1, 0, 2.1), 56, fstop=11, focus=(0, -4, 1))
def weather(col, name=None):   # painted plaster after some monsoons: streaks from above, a damp foot, hairline patches
    def f(n, b):
        p = n.pos(); z = n('ShaderNodeSeparateXYZ', {0: p}).outputs[2]; st = n.noise(1, 6, .7, n.map(p, (3.2, 3.2, .22))); a = n.noise(.9, 7, .7, p); c = n.mix(n.math('MULTIPLY', n.ramp(st, (.5, 0), (.78, 1)), .38), col, '#6d6a58', 'MULTIPLY'); low = n('ShaderNodeMapRange', {0: n.math('ADD', z, n.math('MULTIPLY', a, .5)), 1: .55, 2: 1.0, 3: .55, 4: 0}).outputs[0]; c = n.mix(low, c, '#8a7a5e', 'MULTIPLY'); n.set(b, 'Base Color', n.mix(n.math('MULTIPLY', a, .2), c, '#8c8470', 'MULTIPLY')); n.set(b, 'Normal', n.bump(n.math('ADD', n.math('MULTIPLY', n.noise(90, 4, .6, p), .25), n.noise(2, 3, .5, p)), .004, .5))
    return mat(name or 'weather'+col, f, rough=.8)
def seg(x0, x1, z0, z1, wl, dado, PL, dh=.95):   # a stretch of wall with its painted lower band
    w = x1-x0; c = (x0+x1)/2
    if z0 < dh: box(w, .2, min(z1, dh)-z0, (c, .1, PL+z0), dado, r=0)
    if z1 > dh: box(w, .2, z1-max(z0, dh), (c, .1, PL+max(z0, dh)), wl, r=0)
def shutter(w, h, loc, s, a, m, panel=0):   # one leaf, hinged at loc, swung open by a
    with since() as g:
        for x in (.03, w-.03): box(.06, .035, h, (-s*x, 0, 0), m, r=.004)
        for z in (0, h/2-.04, h-.07): box(w-.1, .032, .07, (-s*w/2, 0, z), m, r=.004)
        if panel: box(w-.1, .014, h-.1, (-s*w/2, 0, .05), m, r=.002)
        else: [box(w-.11, .034, .006, (-s*w/2, 0, .09+i*.035), m, r=.002, rot=(.7, 0, 0), base=False) for i in range(int((h-.12)/.035)) if abs(.09+i*.035-h/2) > .05]
        ball(.016, (-s*(w-.03), -.03, h*.48), brass())
    group(g.objs, loc, (0, 0, s*a))
def bloom(col, dk):
    def fn():
        f = mat('petal'+col, lambda n, b: n.set(b, 'Base Color', n.mix(n.ramp(n('ShaderNodeVectorMath', {0: n.obj()}, operation='LENGTH').outputs['Value'], (.006, 1), (.022, 0)), col, dk)), rough=.55, Subsurface_Weight=.3, Subsurface_Scale=.004)
        for q in range(5):
            a = q*2*pi/5; V = []; F = []
            for u in range(7):
                for v in range(5): t = u/6; w = (.012*sin(pi*min(1, t*.86+.08))**.7)*(v-2)/2; d = .030*t; z = .012*t**.6-.009*t*t*t+.004*abs(v-2)/2*t; V.append((d*cos(a)-w*sin(a), d*sin(a)+w*cos(a), z))
            F = [(u*5+v, u*5+v+1, u*5+v+6, u*5+v+5) for u in range(6) for v in range(4)]; mesh('petal', V, F, f, None, True)
        ball(.0038, (0, 0, .007), plastic('#f0d98a', .6, 'feye'), seg=8)
    return asset('bloom'+col, fn)
def bloomat(col, dk, p):
    o = put(bloom(col, dk), tuple(p), R_.uniform(0, 6), R_.uniform(.9, 1.35)); o.rotation_euler = (R_.uniform(.35, 1.15), R_.uniform(-.5, .5), R_.uniform(-.9, .9)); return o
def pots():
    t = stone('#b0583a', '#8a3f28', 'terracotta', .8)
    for i, x in enumerate((-1.45, 1.05, -3.4, -5.4)):
        lathe([(0, 0), (.13, 0), (.19, .26), (.215, .26), (.215, .31), (.185, .31), (.17, .27), (0, .27)], (x, -2.5 if abs(x) > 2 else -2.72, .48 if abs(x) > 2 else 0), t); L = leafmat('#3d6a24', '#7da53a', 'potleaf'); points(f'pot{i}', [(x+R_.gauss(0, .06), (-2.5 if abs(x) > 2 else -2.72)+R_.gauss(0, .06), (.48 if abs(x) > 2 else 0)+.30+R_.uniform(0, .12)) for _ in range(16)], twig('pottw', 14, .32, (.1, .05), L, 5), (.7, 1.2), .9, i)
        X, Y, Z = x, (-2.5 if abs(x) > 2 else -2.72), (.48 if abs(x) > 2 else 0)+.30; col, dk = (('#c92f63', '#8f1a42') if i % 2 else ('#e2492a', '#9c2412')); st = plastic('#5f7f35', .6, 'fstem')
        for _ in range(9):   # flowers on their own stems, each with five cupped petals and a pale eye
            dx, dy = R_.gauss(0, .11), R_.gauss(0, .10); h = R_.uniform(.20, .36); top = Vector((X+dx, Y+dy, Z+h)); tube([(X+dx*.2, Y+dy*.2, Z-.02), (X+dx*.55, Y+dy*.5, Z+h*.6), top], .0028, st, fine=5, seg=6); bloomat(col, dk, top)
if __name__ == '__main__': main('phc', build, near=4, far=80, exposure=.1)
