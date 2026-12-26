# Lays the painted clothes on the flat front/back UVs made by drape.py: one picture for the shirt, one for the trousers.
# python3 clothes.py <flat prefix> <painted prefix> <out prefix> [top of the head in m]      (system Python: numpy, Pillow)
import sys, numpy as np
from PIL import Image
flat, paint, out = sys.argv[1:4]; TOP = float(sys.argv[4]) if len(sys.argv) > 4 else 1.668
N = 1024; H = round(N * 1.75 / 1.16); z = (H - np.arange(H) - .5) / H * 1.75
rd = lambda p: np.asarray(Image.open(p).convert('RGB').resize((N, N), Image.LANCZOS), np.float32)
def side(prefix, s): # upper and lower picture joined over the thighs, where both show the trousers
    up, low = rd(f'{prefix}-up-{s}.png'), rd(f'{prefix}-low-{s}.png'); r = lambda c: np.clip(((c + .58 - z) / 1.16 * N).astype(int), 0, N - 1)
    k = np.clip((z - .59) / .06, 0, 1)[:, None, None]; return up[r(TOP - .52)] * k + low[r(.50)] * (1 - k)
near = lambda a: [np.roll(a, d, x) for x in (0, 1) for d in (1, -1)]
def spread(q, m): # beyond the edge: the nearest cloth, carried outwards
    q = q * m[..., None]; m = m.astype(np.float32)
    for _ in range(90): n = sum(near(m)); c = sum(near(q)); new = (m == 0) & (n > 0); q[new] = c[new] / n[new][:, None]; m[new] = 1
    q[m == 0] = q[m > 0].mean(0); return q
F = {s: side(flat, s) for s in ('front', 'back')}; P = {s: side(paint, s) for s in ('front', 'back')}
for name in ('top', 'legs'):
    half = []
    for s in ('front', 'back'):
        f = F[s]; r, g, b = f[..., 0], f[..., 1], f[..., 2]; cloth = (b > r + 5) & (b > 100) & (f.mean(2) < 225); shirt = b - r > 25 # flat colours: shirt teal, trousers pale grey-blue
        m = cloth & (shirt if name == 'top' else ~shirt)
        for _ in range(5): m = m & np.logical_and.reduce(near(m))
        assert m.sum() > 5000, (name, s, int(m.sum())); half.append(spread(P[s], m))
    k = half[0].mean((0, 1)) / half[1].mean((0, 1)); half[1] = half[1] * k # front and back in the same light
    Image.fromarray(np.clip(np.concatenate(half, 1), 0, 255).astype(np.uint8)).save(f'{out}-{name}.png'); print(name, 'back x', k.round(3))
