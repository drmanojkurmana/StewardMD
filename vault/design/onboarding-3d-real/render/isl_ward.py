# The intern's night ward as a round island: the old layout (five beds in a fan, curved wall, station in front), real equipment. Metres; the page scales it by 1/S.
import sys; sys.path.insert(0, '/home/user/r')
from s_a import *; import k, tex
S = 2.05; R0 = 3*S; RW = 2.72*S; HW = 2.0*S*.98; H = 1.38
def P(a, r): return (sin(a)*r, cos(a)*r)
def arcbox(r0, r1, z0, z1, a0, a1, m, n=120):   # a piece of curved wall
    V, F = [], []
    for i in range(n+1):
        a = a0+(a1-a0)*i/n
        for r, z in ((r0, z0), (r0, z1), (r1, z1), (r1, z0)): V.append((sin(a)*r, cos(a)*r, z))
    for i in range(n):
        for j in range(4): F.append((i*4+j, i*4+(j+1) % 4, i*4+4+(j+1) % 4, i*4+4+j))
    F += [(3, 2, 1, 0), (n*4, n*4+1, n*4+2, n*4+3)]; return mesh('arc', V, F, m, None, False)
def wallgrid(r0, r1, A, Z, holes, mi, mo):   # one unbroken curved wall with real openings, painted differently outside
    fine = []; own = []
    for i in range(len(A)-1): n = max(1, round((A[i+1]-A[i])/.022)); fine += [A[i]+(A[i+1]-A[i])*q/n for q in range(n)]; own += [i]*n
    fine.append(A[-1]); nz = len(Z); V = [(sin(a)*r, cos(a)*r, z) for r in (r0, r1) for a in fine for z in Z]; n = len(fine); ix = lambda s, i, j: s*n*nz+i*nz+j; solid = lambda i, j: 0 <= i < n-1 and 0 <= j < nz-1 and (own[i], j) not in holes; F, O = [], []
    for i in range(n-1):
        for j in range(nz-1):
            if not solid(i, j): continue
            F.append((ix(0, i, j), ix(0, i, j+1), ix(0, i+1, j+1), ix(0, i+1, j))[::-1]); O.append(0); F.append((ix(1, i, j), ix(1, i, j+1), ix(1, i+1, j+1), ix(1, i+1, j))); O.append(1)
            for di, dj, p, q in ((-1, 0, (i, j), (i, j+1)), (1, 0, (i+1, j+1), (i+1, j)), (0, -1, (i+1, j), (i, j)), (0, 1, (i, j+1), (i+1, j+1))):
                if not solid(i+di, j+dj): F.append((ix(0, *p), ix(0, *q), ix(1, *q), ix(1, *p))); O.append(0)
    o = mesh('wall', V, F, mi, None, False); o.data.materials.append(mo); [setattr(p, 'material_index', O[p.index]) for p in o.data.polygons]; return o
def onarc(a, r, fn, z=0):
    with since() as g: fn()
    return group(g.objs, (sin(a)*r, cos(a)*r, z), (0, 0, -a))
def isl():
    k.reset(); wl = paint('#efe3c6', .6); dd = paint('#3f8076', .42, 'dado2'); wh = paint('#f6eedd', .5, 'trimw'); fl = terrazzo('#d8cfbf', ('#9a907f', '#b7ab95', '#6f675b', '#f3ecde'), tile=1.1, joint='#a99f8d', size=60, rough=.16); out = paint('#7f9aa8', .6, 'wallback'); outd = paint('#2f6d7c', .5, 'dadoback')
    lathe([(0, -.08), (R0, -.08), (R0, -.02), (R0-.03, 0), (0, 0)], m=fl, seg=160)
    n5 = (-1.12, -.56, 0, .56, 1.12); ww, z0, z1 = 1.10, 1.95, 3.15; hw = ww/2/RW
    e = [-H]+[v for a in n5 for v in (a-hw, a+hw)]+[H]; wallgrid(RW, RW+.20, [-H, H], [0, 1.25], set(), dd, outd); wallgrid(RW, RW+.20, e, [1.25, z0, z1, HW], {(q, 1) for q in (1, 3, 5, 7, 9)}, wl, out)
    arcbox(RW-.035, RW+.004, 1.22, 1.30, -H, H, wood('#8a5a34', '#5c391f', '#ad7a4c', 'rail0', 2, .35)); arcbox(RW-.02, RW+.004, 0, .12, -H, H, wh); arcbox(RW-.05, RW+.25, HW, HW+.10, -H-.008, H+.008, wh)
    nightpic = tex.Image.new('RGB', (440, 480)); d = tex.ImageDraw.Draw(nightpic); [d.line((0, y, 440, y), fill=(12+y//22, 22+y//14, 54+y//8)) for y in range(480)]; r = random.Random(5)
    for b in range(9): x = b*52-10; h = r.randint(90, 230); d.rectangle((x, 480-h, x+48, 480), fill=(9, 14, 28)); [d.rectangle((x+7+c*13, 480-h+12+q*18, x+14+c*13, 480-h+22+q*18), fill=(255, 196, 110) if r.random() < .42 else (24, 34, 58)) for c in range(3) for q in range(h//20)]
    np_ = tex.save(nightpic, 'nightcity.png')
    for a in n5: onarc(a, RW, lambda: (window((0, .05, z0), ww, z1-z0, enamel('#f3eee0'), 2, 2), quad(ww, z1-z0, (0, .14, (z0+z1)/2), picture(np_, .3, 1.3, 'nightc')), box(ww+.18, .20, .05, (0, -.04, z0-.05), wh, r=.008), box(ww+.14, .06, .08, (0, -.01, z1), wh, r=.006), [box(.07, .06, z1-z0, (s*(ww/2+.035), -.01, z0), wh, r=.006) for s in (-1, 1)]))
    bl_ = tex.Image.new('RGB', (440, 480)); d = tex.ImageDraw.Draw(bl_); [d.line((0, y, 440, y), fill=tuple(int(v*(.62+.38*(y/480))*(1-.10*(y % 24 < 3))) for v in (255, 206, 138))) for y in range(480)]; bq = tex.save(bl_, 'blindout.png')
    for a in n5: onarc(a, RW, lambda: (quad(ww, z1-z0, (0, .185, (z0+z1)/2), picture(bq, .6, .62, 'blindlit'), rot=(pi/2, 0, pi)), box(ww+.18, .10, .05, (0, .25, z0-.05), wh, r=.008), box(ww+.14, .06, .07, (0, .225, z1), wh, r=.006), [box(.07, .06, z1-z0, (q_*(ww/2+.035), .225, z0), wh, r=.006) for q_ in (-1, 0, 1)], box(ww, .05, .05, (0, .22, (z0+z1)/2-.025), wh, r=.006)))
    cl = fabric('#9fc4b8', 'wardcurtain', 260, .92, sheen=.3)
    for i, a in enumerate((-.84, -.28, .28, .84)):   # curtains between the beds, on real rails
        P0, P1 = P(a, RW-.06), P(a, RW-2.05); curtainrail([(P0[0], P0[1], 0), ((P0[0]+P1[0])/2, (P0[1]+P1[1])/2, 0), (P1[0], P1[1], 0)], 2.28, cl, 15, i, drop=1.95); tube([(P1[0], P1[1], 0), (P1[0], P1[1], 2.32)], .012, chrome(), fine=0)
    bl = ['#5f7fa8', '#4f948a', '#cf8a45', '#4f948a', '#5f7fa8']
    for i, a in enumerate(n5):
        def bay(i=i):
            hbed((0, -1.28, 0), 0, bl[i], seed=i+2); gaspanel((0, -.012, 1.52), 0, 1.35); monitor((-.72, -.26, 1.62), .22, pic=monpic('mon%d' % (i % 2), ('ecg', 'spo2', 'resp')), emit=1.6); ivpole((.80, -.62, 0), i, 1.95, 1+i % 2, 1 if i % 2 else 0); box(.44, .40, .72, (-.80, -.34, 0), enamel('#e6dfcd'), r=.014); [box(.38, .012, .18, (-.80, -.545, z), enamel('#e6dfcd'), r=.004) for z in (.08, .29, .50)]; [box(.10, .02, .014, (-.80, -.558, z+.09), chrome(), r=.003) for z in (.08, .29, .50)]
            lathe([(0, 0), (.032, 0), (.036, .11), (.034, .11), (.031, .004)], (-.72, -.40, .72), glass('#ffffff', .0, 'tumbler', thin=True)); box(.20, .14, .03, (-.86, -.30, .72), plastic('#b5472f', .5), r=.004); lathe([(.10, 0), (.145, .15), (.142, .15), (.097, 0)], (0, -.30, 2.02), glow('#ffe0ae', 3.2, 'shade'), seg=40); tube([(0, -.02, 2.10), (0, -.18, 2.24), (0, -.30, 2.17)], .012, brass(), fine=6)
        onarc(a, RW, bay); x, y = P(a, RW-.62); point((x, y, 1.95), 26, '#ffc98a', .10)
    # the nurses' station, in front of the middle bed
    dk = wood('#8a5a34', '#5c391f', '#ad7a4c', 'ndesk', 2, .35); top = stone('#efe8da', '#d0c5b0', 'desktop', .2); yy = -.95*S
    extrude(rrect(3.5, .92, .28, 12), 1.02, (0, yy, 0), dk, r=.02); extrude(rrect(3.74, 1.14, .36, 14), .055, (0, yy, 1.02), top, r=.018, seg=4); [box(.045, .02, .86, (x*.105-1.52, yy-.468, .08), dk, r=.006) for x in range(30)]; lathe([(1.0, 0)], m=dk) if 0 else None
    for s in (-1, 1): lathe([(0, 0), (.13, 0), (.135, .012), (.03, .03), (.016, .06), (.016, .40), (0, .40)], (s*1.28, yy, 1.075), brass(), 48); lathe([(.13, .34), (.235, .30), (.232, .30), (.128, .345)], (s*1.28, yy, 1.075+.0), glow('#ffd9a0', 2.4, 'dshade'), 48); lathe([(.13, .345), (.235, .30), (.17, .52), (.165, .52)], (s*1.28, yy, 1.075), glow('#ffd9a0', 2.4, 'dshade'), 48); point((s*1.28, yy, 1.36), 20, '#ffc37c', .06)
    laptop((-.12, yy+.10, 1.075), pi+.12, emit=1.0); [put(book([4, 8, 17][i], .03, .24, .18), (.58, yy, 1.09+i*.032), (pi/2, pi/2, .3*i)) for i in range(3)]; quad(.21, .297, (-.62, yy-.1, 1.078), picture(tex.sheet('chart1', seed=4), .75), (0, 0, .2), curl=.004, seg=8); chai((.32, yy-.22, 1.075)); stetho((-.45, yy-.25, 1.075), 2.6, 1, '#5a1f2a'); mug((.88, yy+.1, 1.075))
    # plants in white pots, trolleys
    L = leafmat('#2f6a2c', '#6fa845', 'wardleaf', .3)
    def plant(x, y, sc, sd):
        lathe([(0, 0), (.20, 0), (.26, .06), (.30, .40), (.31, .44), (.285, .44), (.27, .38), (0, .38)], (x, y, 0), enamel('#f2ede0'), 56); r = random.Random(sd); V, F = [], []   # broad arching leaves
        for q in range(30):
            a = q*2.4+r.uniform(-.2, .2); ln = r.uniform(.55, 1.0)*sc; up = r.uniform(.55, 1.35); w = r.uniform(.055, .085)*sc; b = len(V)
            for u in range(11):
                t = u/10; d = ln*t; cx = cos(up)*d; cz = sin(up)*d-.55*t*t*ln*.7; ww_ = w*(sin(pi*min(1, t*.93+.05))**.75)
                for v in (-1, 0, 1): V.append((x+cos(a)*cx-sin(a)*ww_*v, y+sin(a)*cx+cos(a)*ww_*v, .40+cz+abs(v)*ww_*.35))
            for u in range(10):
                for v in range(2): F.append((b+u*3+v, b+u*3+v+1, b+u*3+v+4, b+u*3+v+3))
        mesh('leaves', V, F, L, None, True)
    for s in (-1, 1): plant(s*2.55*S, -.62*S, 1.05, 3+s); plant(s*1.75*S, -1.95*S, 1.05, 7+s)
    for s in (-1, 1): trolley((s*1.32*S, -.30*S, 0), s*-.4, .85, .52, .88); instruments((s*1.32*S, -.30*S, .885), s*-.4, seed=5+s, w=.62)
    clock_ = __import__('s_c').clock_big; clock_((0, RW-.06, 2.06*S), .36, False)
    world((.05, .09, .22), 1.0); area((0, -4, 8.5), (0, 1, 0), (9, 9), 520, '#ffe9cf'); area((-9, -8, 7), (0, 0, 1), (5, 5), 260, '#86a6ff')
ENV = (0, -3.4, 1.8); KEEP = .6; UNROLL = (2.72*2.05, ('dado2', 'trimw', 'wallback', 'dadoback', 'rail0', 'paint#efe3c60.6'))
HIDE = lambda c, n: (n.z < -.6 and c.z < .03) or c.z < -.05
if __name__ == '__main__':
    isl(); camera((0, -17, 6.2), (0, 0, .9), 38, fstop=0); k.render('/home/user/r/o_isl.png', (900, 700), 16, exposure=.1); n = 0
