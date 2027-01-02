# a rooftop helipad with an air ambulance on it (own design, no maker's marks). Full size in metres; s scales the whole thing
import k; from k import *
def loft(S, n, pick, loc, rot, s, ex=2.5):   # rings along x: (x, middle height, half width, half height); pick(x, y, z) names the paint of each face
    V = []; F = {}; m = len(S)
    for x, zc, w, h in S:
        for j in range(n): a = 2*pi*j/n; c, d = cos(a), sin(a); V.append((x, math.copysign(abs(c)**(2/ex), c)*w, zc+math.copysign(abs(d)**(2/ex), d)*h))
    for i in range(m-1):
        for j in range(n): f = (i*n+j, i*n+(j+1) % n, (i+1)*n+(j+1) % n, (i+1)*n+j); c = [sum(V[q][t] for q in f)/4 for t in range(3)]; F.setdefault(pick(*c), []).append(f)
    cr, sr = cos(rot), sin(rot); W = [((x*cr-y*sr)*s+loc[0], (x*sr+y*cr)*s+loc[1], z*s+loc[2]) for x, y, z in V]
    for mt, fs in F.items(): ids = sorted({q for f in fs for q in f}); ix = {q: i for i, q in enumerate(ids)}; mesh('heli', [W[q] for q in ids], [tuple(ix[q] for q in f) for f in fs], mt, smooth=True)
def heli(loc=(0, 0, 0), rot=0, s=1, lite=0):
    wh = plastic('#f3f4f1', .22, 'heliw', .8); gr = plastic('#1f8a72', .22, 'helig', .8); gl = plastic('#0f1a20', .04, 'heliglass', 1); dk = plastic('#2b2f31', .5, 'helidark'); mt = metal('#b9bec0', .3, 'helimetal'); cr, sr = cos(rot), sin(rot)
    P = lambda x, y, z: ((x*cr-y*sr)*s+loc[0], (x*sr+y*cr)*s+loc[1], z*s+loc[2])
    K = [(-2.95, 1.12, .02, .02), (-2.85, 1.14, .26, .20), (-2.6, 1.2, .48, .38), (-2.2, 1.32, .68, .58), (-1.7, 1.46, .79, .77), (-1.1, 1.53, .83, .87), (0, 1.55, .84, .90), (1.0, 1.57, .82, .88), (1.7, 1.66, .70, .74), (2.3, 1.82, .46, .52), (2.9, 1.96, .27, .32), (4.4, 2.08, .19, .22), (6.0, 2.18, .13, .15), (6.5, 2.2, .10, .12)]
    S = []; N_ = 3 if lite else 7
    for i in range(len(K)-1):
        for j in range(N_): t = j/N_; S.append(tuple(a+(b-a)*t for a, b in zip(K[i], K[i+1])))
    S.append(K[-1])
    def pick(x, y, z):
        if x < -1.62 and z > 1.22+(-2.4-x)*.12 and x > -2.75: return gl if abs(y) > .05 or x > -1.8 else wh
        if -1.48 < x < -.62 and 1.42 < z < 2.12 or -.42 < x < .62 and 1.5 < z < 2.08 or .8 < x < 1.42 and 1.55 < z < 2.02: return gl
        if 1.02 < z < 1.24 and x < 2.4 or x > 4.9: return gr
        return wh
    loft(S, 24 if lite else 48, pick, loc, rot, s)
    loft([(-.9, 2.42, .1, .05), (-.6, 2.5, .36, .20), (.4, 2.55, .40, .26), (1.3, 2.48, .34, .22), (2.0, 2.3, .2, .12), (2.2, 2.22, .02, .02)], 20, lambda x, y, z: wh, loc, rot, s)   # engine cowl
    fin = [(5.9, 2.05), (6.5, 1.75), (7.0, 1.9), (7.35, 3.45), (6.95, 3.5), (6.4, 2.5)]; mesh('fin', [P(x, y, z) for y in (-.09, .09) for x, z in fin], [tuple(range(5, -1, -1)), tuple(range(6, 12))]+[(i, (i+1) % 6, 6+(i+1) % 6, 6+i) for i in range(6)], gr)
    box(.5*s, 2.1*s, .05*s, P(5.5, 0, 2.2), wh, r=0, rot=(0, 0, rot)); [box(.6*s, .04*s, .62*s, P(5.55, y, 1.98), gr, r=0, rot=(0, 0, rot)) for y in (-1.05, 1.05)]; cyl(.42*s, .24*s, P(6.75, 0, 2.3), dk, seg=20, rot=(pi/2, 0, rot), bev=0, base=False)
    tube([P(0, 0, 2.7), P(0, 0, 3.12)], .07*s, mt, fine=0, seg=8); cyl(.17*s, .16*s, P(0, 0, 3.02), dk, seg=16, bev=0)
    for q in range(4):
        a = pi/4+.25+q*pi/2; e = [(.25, 0), (1.2, 0), (5.1, -.17)]
        for (u, du), (v, dv) in zip(e, e[1:]): c, d = cos(a), sin(a); w = .15; mesh('blade', [P(u*c+w*d, u*d-w*c, 3.12+du), P(v*c+w*d, v*d-w*c, 3.12+dv), P(v*c-w*d, v*d+w*c, 3.12+dv), P(u*c-w*d, u*d+w*c, 3.12+du), P(u*c+w*d, u*d-w*c, 3.08+du), P(v*c+w*d, v*d-w*c, 3.08+dv), P(v*c-w*d, v*d+w*c, 3.08+dv), P(u*c-w*d, u*d+w*c, 3.08+du)], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (2, 6, 7, 3), (1, 5, 6, 2)], dk)
    for y in (-1.0, 1.0):
        tube([P(-2.3, y, .22), P(-2.05, y, .06), P(-1.6, y, .04), P(1.5, y, .04)], .045*s, dk, fine=0, seg=6); [tube([P(x, y, .05), P(x, y*.75, .55), P(x, y*.35, .74)], .035*s, dk, fine=0, seg=6) for x in (-1.0, .9)]
    g = glow('#2fae74', .6, 'helicross')
    for y in (-1, 1): c = P(0, y*.875, 0); [box(a*s, .02*s, b*s, P(.98+1.0, y*(.60), 1.62-b/2) if 0 else P(2.02, y*.61, 1.70-b/2), g, r=0, rot=(0, 0, rot)) for a, b in ((.36, .12), (.12, .36))]
def helipad(loc, s=1, rot=.42, lite=0):   # a raised round deck on a steel frame, safety net, lights, the H, and the helicopter
    x, y, z = loc; dk = stone('#50575a', '#42484b', 'paddeck', .85); ye = plastic('#e9c23c', .6, 'padyellow'); wt = plastic('#f1f1ec', .6, 'padwhite'); st = metal('#9da3a5', .4, 'padsteel'); con = stone('#d6d1c6', '#b8b2a5', 'fairface', .6, .5, .0008)
    n = 40 if lite else 72; R = 7.6*s; lathe([(0, 0), (R, 0), (R, .36*s), (R-.12*s, .42*s), (0, .42*s)], (x, y, z), con, seg=n); t = z+.42*s; cyl(R-.14*s, .012*s, (x, y, t), dk, seg=n, bev=0)
    ring = lambda a, b, m, h: lathe([(a, 0), (b, 0), (b, h), (a, h)], (x, y, t+.012*s), m, seg=n); ring(R-.62*s, R-.34*s, wt, .008*s); ring(3.9*s, 4.25*s, ye, .008*s); [box(.42*s, 3.0*s, .02*s, (x+q*.95*s, y, t+.004*s), wt, r=0) for q in (-1, 1)]; box(1.6*s, .42*s, .02*s, (x, y, t+.004*s), wt, r=0)
    ring(R+.02*s, R+1.15*s, st, .02*s) if 0 else [tube([(x+cos(a)*R, y+sin(a)*R, z+.2*s), (x+cos(a)*(R+1.1*s), y+sin(a)*(R+1.1*s), z+.34*s)], .035*s, st, fine=0, seg=5) for a in [2*pi*i/28 for i in range(28)]]; [tube([(x+cos(a)*q, y+sin(a)*q, z+h) for a in [2*pi*i/n for i in range(n)]], .022*s, st, closed=True, fine=0, seg=5) for q, h in ((R+.55*s, .27*s), (R+1.1*s, .34*s))]
    gl = glow('#7dffb0', 4, 'padlight'); [cyl(.09*s, .1*s, (x+cos(a)*(R-.22*s), y+sin(a)*(R-.22*s), t+.01*s), gl, seg=10, bev=0) for a in [2*pi*(i+.5)/14 for i in range(14)]]
    heli((x-.4*s, y-1.0*s, t+.02*s), rot, s, lite)
