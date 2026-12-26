#!/usr/bin/env python3
"""Light people, step 2: clothes cut on the body itself. A garment is a piece of the skin, cut along its hems, moved out by the ease a tailor would give it,
smoothed so that it bridges hollows, and laid in folds. It keeps the joints of the skin below, so it follows every pose and nothing shows through.
  python3 tools/patient/light-clothes.py <work> man-exam woman-exam      reads light-open.mjs, writes <work>/<who>-wear.json"""
import sys, json
import numpy as np
work, who = sys.argv[1], sys.argv[2:]
def weld(P): k, inv = np.unique(np.round(P, 5), axis=0, return_inverse=True); return k, inv.ravel()
def normals(P, F):
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); N = np.zeros_like(P)
    for k in range(3): np.add.at(N, F[:, k], n)
    return N / (np.linalg.norm(N, axis=1)[:, None] + 1e-12)
def blend(js, ws, t):
    d = {}
    for j, w, k in ((js[0], ws[0], 1 - t), (js[1], ws[1], t)):
        for a, b in zip(j, w): d[a] = d.get(a, 0) + b * k
    q = sorted(d.items(), key=lambda x: -x[1])[:4]; q += [(0, 0.0)] * (4 - len(q)); s = sum(x[1] for x in q) or 1; return [x[0] for x in q], [x[1] / s for x in q]
def cut(P, F, UV, J, W, f):
    """Keep the side f <= 0, with new corners exactly on the line f = 0."""
    P, UV, J, W, f = (list(map(np.array, x)) if x is not f else list(x) for x in (P, UV, J, W, f)); mp, out = {}, []
    def on(a, b):
        k = (min(a, b), max(a, b))
        if k not in mp: a, b = k; t = f[a] / (f[a] - f[b]); j, w = blend((J[a], J[b]), (W[a], W[b]), t); mp[k] = len(P); P.append(P[a] + (P[b] - P[a]) * t); UV.append(UV[a] + (UV[b] - UV[a]) * t); J.append(np.array(j)); W.append(np.array(w)); f.append(0.0)
        return mp[k]
    fa = np.array(f); inn = fa[F] <= 0; n = inn.sum(1); out = F[n == 3].tolist()
    for t, i in zip(F[(n == 1) | (n == 2)], inn[(n == 1) | (n == 2)]):
        if i.sum() == 1: k = int(np.argmax(i)); a, b, c = t[k], t[(k + 1) % 3], t[(k + 2) % 3]; out.append([a, on(a, b), on(a, c)])
        else: k = int(np.argmin(i)); a, b, c = t[k], t[(k + 1) % 3], t[(k + 2) % 3]; x, y = on(a, b), on(a, c); out += [[x, b, c], [x, c, y]]
    F = np.array(out); u, F = np.unique(F, return_inverse=True); F = F.reshape(-1, 3); g = lambda A: np.array([A[i] for i in u]); return g(P), F, g(UV), g(J), g(W)
def halve(P, F, UV, J, W):
    P, UV, J, W = map(list, (P, UV, J, W)); mp = {}
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in mp: j, w = blend((J[k[0]], J[k[1]]), (W[k[0]], W[k[1]]), 0.5); mp[k] = len(P); P.append((P[a] + P[b]) / 2); UV.append((UV[a] + UV[b]) / 2); J.append(np.array(j)); W.append(np.array(w))
        return mp[k]
    out = []
    for a, b, c in F: x, y, z = mid(a, b), mid(b, c), mid(c, a); out += [[a, x, z], [x, b, y], [z, y, c], [x, y, z]]
    return np.array(P), np.array(out), np.array(UV), np.array(J), np.array(W)
rng = np.random.default_rng(5); WV = [(rng.normal(size=3), rng.random() * 6.28) for _ in range(60)]
def noise(P, scale, n=24, k0=0): return sum(np.sin((P * scale) @ WV[(k0 + i) % 60][0] + WV[(k0 + i) % 60][1]) for i in range(n)) / np.sqrt(n / 2)
def tailor(D, line, ease, least, rounds, folds, rim, fine=True):
    P, F, UV, J, W = D; f = line(P, J, W); keep = (f[F] <= 0).any(1); F = F[keep]; P, F, UV, J, W = cut(P, F, UV, J, W, f)
    if fine: P, F, UV, J, W = halve(P, F, UV, J, W)
    B, inv = weld(P); G = inv[F]; ok = (G[:, 0] != G[:, 1]) & (G[:, 1] != G[:, 2]) & (G[:, 0] != G[:, 2]); F, G = F[ok], G[ok]; _, one = np.unique(np.sort(G, 1), axis=0, return_index=True); one.sort(); F, G = F[one], G[one]
    # every triangle looks outwards: its neighbours decide, the majority is right
    import trimesh; m_ = trimesh.Trimesh(B, G.copy(), process=False); trimesh.repair.fix_winding(m_); turned = (np.cross(B[m_.faces[:, 1]] - B[m_.faces[:, 0]], B[m_.faces[:, 2]] - B[m_.faces[:, 0]]) * np.cross(B[G[:, 1]] - B[G[:, 0]], B[G[:, 2]] - B[G[:, 0]])).sum(1) < 0; turned = ~turned if turned.mean() > 0.5 else turned; F[turned] = F[turned][:, ::-1]; G[turned] = G[turned][:, ::-1]; N = normals(B, G); e = np.vstack([G[:, [0, 1]], G[:, [1, 2]], G[:, [2, 0]]]); s = np.sort(e, 1); u, c = np.unique(s, axis=0, return_counts=True); edge = u[c == 1]; isb = np.zeros(len(B), bool); isb[edge.ravel()] = True
    A = np.vstack([u, u[:, ::-1]]); A = A[~(isb[A[:, 0]])]; A = np.vstack([A, edge, edge[:, ::-1]]); deg = np.bincount(A[:, 0], minlength=len(B)).astype(float)
    def smooth(X, k): s = np.zeros_like(X); np.add.at(s, A[:, 0], X[A[:, 1]]); return X + k * (s / np.maximum(deg, 1).reshape((-1,) + (1,) * (X.ndim - 1)) - X)
    E = ease(B); X = B + N * E[:, None]; M = N.copy()
    for _ in range(25): M = smooth(M, 0.6); M /= np.linalg.norm(M, axis=1)[:, None] + 1e-9
    LE = np.vstack([edge, edge[:, ::-1]]); ld = np.bincount(LE[:, 0], minlength=len(B)).astype(float)
    for _ in range(45): t_ = np.zeros_like(X); np.add.at(t_, LE[:, 0], X[LE[:, 1]]); X = np.where(isb[:, None], X + 0.5 * (t_ / np.maximum(ld, 1)[:, None] - X), X)      # an even hem
    for i in range(rounds):
        X = smooth(X, 0.6); d = ((X - B) * M).sum(1); X += M * np.clip(least * E - d, 0, None)[:, None] * 0.8
    d = ((X - B) * M).sum(1); X += M * np.clip(least * E - d, 0, None)[:, None]; NX = normals(X, G); hem = np.full(len(B), 1.0); bp = X[isb]
    from scipy.spatial import cKDTree
    hd = cKDTree(bp).query(X)[0]; X = X + NX * (folds(X) * np.clip(hd / 0.03, 0.25, 1))[:, None]
    for _ in range(2): X = smooth(X, 0.35)
    # a corner that stands out from its neighbours is a seam of the body, not a fold
    for _ in range(12): Y = smooth(X, 1.0); X = np.where((np.linalg.norm(Y - X, axis=1) > 0.0016)[:, None] & ~isb[:, None], Y, X)
    NX = normals(X, G); PX = X[inv]; NN = NX[inv]; HD = hd[inv]
    # The hem is turned in: a second row of corners just inside the edge.
    be = {}; 
    for t, g in zip(F, G):
        for a, b, ga, gb in ((t[0], t[1], g[0], g[1]), (t[1], t[2], g[1], g[2]), (t[2], t[0], g[2], g[0])):
            if isb[ga] and isb[gb]: be.setdefault((min(ga, gb), max(ga, gb)), []).append((a, b))
    es = [v[0] for k, v in be.items() if len(v) == 1]; inn = np.zeros_like(X); cn = np.zeros(len(X))
    m = isb[A[:, 0]] if False else None; full = np.vstack([u, u[:, ::-1]]); q = isb[full[:, 0]] & ~isb[full[:, 1]]; np.add.at(inn, full[q, 0], X[full[q, 1]] - X[full[q, 0]]); np.add.at(cn, full[q, 0], 1); inn /= np.linalg.norm(inn, axis=1)[:, None] + 1e-9
    P2, F2, N2, H2, src, mp = list(PX), F.tolist(), list(NN), list(HD), list(range(len(PX))), {}
    def turn(a, k):
        if (a, k) not in mp: g = inv[a]; mp[(a, k)] = len(P2); P2.append(X[g] - NX[g] * (0.0008 if k == 0 else rim) + inn[g] * (0.0 if k == 0 else 0.001 if k == 1 else 0.016)); N2.append(-inn[g] * 0.8 + NX[g] * 0.3 if k < 2 else -NX[g]); H2.append(0.0); src.append(a)
        return mp[(a, k)]
    for a, b in es:
        for k in (0, 1): r0a, r0b, r1a, r1b = turn(a, k), turn(b, k), turn(a, k + 1), turn(b, k + 1); F2 += [[r0b, r0a, r1a], [r0b, r1a, r1b]]
    src = np.array(src); return dict(pos=np.array(P2), nrm=np.array(N2), uv=UV[src], j=J[src], w=W[src], hem=np.array(H2), tri=np.array(F2), skin=np.array(P))
def body_of(n): D = json.load(open(f'{work}/{n}.json')); return D, np.array(D['pos']).reshape(-1, 3), np.array(D['tri']).reshape(-1, 3), np.array(D['uv']).reshape(-1, 2), np.array(D['j']).reshape(-1, 4), np.array(D['w']).reshape(-1, 4)
for name in who:
    # The exam body has no skin under its shorts, the dressed one none under its shirt. Both are the same mesh, so together they are whole.
    D, P, F, UV, J, W = body_of(name); D2, P2, F2, UV2, J2, W2 = body_of(name.split('-')[0]); assert D['joints'] == D2['joints']
    from scipy.spatial import cKDTree
    dd, ix = cKDTree(P).query(P2); P2 = np.where((dd < 0.0045)[:, None], P[ix], P2)                          # the two files were rounded apart by a hair
    k, inv = weld(np.vstack([P, P2])); a, b = np.sort(inv[F], 1), np.sort(inv[F2 + len(P)], 1); have = set(map(tuple, a)); yy = np.sort(P[np.abs(P[:, 0]) < 0.2, 1]); g0 = int(np.argmax(np.diff(yy))); lo_y, hi_y = yy[g0] - 0.05, yy[g0 + 1] + 0.05; add = np.array([tuple(t) not in have for t in b]) & (P2[F2][:, :, 1].min(1) > lo_y) & (P2[F2][:, :, 1].max(1) < hi_y) & (np.abs(P2[F2][:, :, 0]).max(1) < 0.30)     # only where the exam body is open
    PF = F2[add]; u, q_ = np.unique(PF, return_inverse=True); patch = dict(pos=P2[u], uv=UV2[u], j=J2[u], w=W2[u], tri=q_.reshape(-1, 3)); F = np.vstack([F, patch['tri'] + len(P)]); P, UV, J, W = np.vstack([P, patch['pos']]), np.vstack([UV, patch['uv']]), np.vstack([J, patch['j']]), np.vstack([W, patch['w']]); print(name, 'patch', len(patch['tri']), 'triangles', np.round(patch['pos'].min(0), 3).tolist(), np.round(patch['pos'].max(0), 3).tolist())
    # What is still open below the neck is closed: small holes with a fan, the ring between the two halves with a band.
    def loops():
        kk, ii = weld(P); g_ = ii[F]; ok = (g_[:, 0] != g_[:, 1]) & (g_[:, 1] != g_[:, 2]) & (g_[:, 0] != g_[:, 2]); g_ = g_[ok]; d = np.vstack([g_[:, [0, 1]], g_[:, [1, 2]], g_[:, [2, 0]]]); c = np.vstack([F[ok][:, [0, 1]], F[ok][:, [1, 2]], F[ok][:, [2, 0]]]); fw = {tuple(x) for x in d}; nx = {}
        for (a, b), (ca, cb) in zip(d, c):
            if (b, a) not in fw and kk[a, 1] < 1.30 * P[:, 1].max() / 1.713: nx.setdefault(a, []).append((b, ca))
        out = []
        while nx:
            a0 = a = next(iter(nx)); L = []
            while a in nx:
                b, ca = nx[a].pop();
                if not nx[a]: del nx[a]
                L.append(ca); a = b
                if a == a0: break
            if len(L) > 2: out.append(L)
        return out
    new = []; big = []
    for L in loops():
        q = P[L]; (big if np.ptp(q[:, 0]) > 0.2 and len(L) > 40 else new).append(L)
    fan = []; ang = lambda q: np.arctan2(q[:, 2] - 0.02, q[:, 0])
    def close(L): # always across the shortest gap, so a long narrow slit is sewn edge to edge
        L = list(L); d = [np.linalg.norm(P[L[i - 1]] - P[L[(i + 1) % len(L)]]) for i in range(len(L))]
        while len(L) > 3:
            i = int(np.argmin(d)); n = len(L); fan.append([L[i - 1], L[(i + 1) % n], L[i]]); L.pop(i); d.pop(i); n -= 1
            for q in ((i - 1) % n, i % n): d[q] = np.linalg.norm(P[L[q - 1]] - P[L[(q + 1) % n]])
        fan.append([L[0], L[2], L[1]])
    if len(big) % 2: new.append(max(big, key=len)); big.remove(new[-1])
    for L in new: close(L)
    big.sort(key=lambda L: P[L][:, 1].mean())
    for lo_, up_ in zip(big[::2], big[1::2]):
        A_, B_ = [np.array(L)[np.argsort(ang(P[L]))] for L in (lo_, up_)]; a_, b_ = ang(P[A_]), ang(P[B_]); i = k = 0; na, nb = len(A_), len(B_)
        while i < na or k < nb:
            ta = a_[(i + 1) % na] + (2 * np.pi if i + 1 >= na else 0) if i < na else 1e9; tb = b_[(k + 1) % nb] + (2 * np.pi if k + 1 >= nb else 0) if k < nb else 1e9
            if ta <= tb: fan.append([A_[i % na], B_[k % nb], A_[(i + 1) % na]]); i += 1
            else: fan.append([A_[i % na], B_[k % nb], B_[(k + 1) % nb]]); k += 1
    fan = np.array(fan, int).reshape(-1, 3); c_ = P[fan].mean(1); nn = np.cross(P[fan[:, 1]] - P[fan[:, 0]], P[fan[:, 2]] - P[fan[:, 0]]); wrong = (nn * (c_ - [0, 0, 0.0]) * [1, 0, 1]).sum(1) < 0; big_ = np.ptp(c_[:, 1]) if len(c_) else 0; fan[wrong] = fan[wrong][:, ::-1]; print('  closed', len(new), 'holes and', len(big), 'rings with', len(fan), 'triangles'); F = np.vstack([F, fan])
    u, q_ = np.unique(np.vstack([patch['tri'] + (len(P) - len(patch['pos'])), fan]), return_inverse=True); patch = dict(pos=P[u], uv=UV[u], j=J[u], w=W[u], tri=q_.reshape(-1, 3))
    kk, ii = weld(P); g_ = ii[F]; g_ = g_[(g_[:, 0] != g_[:, 1]) & (g_[:, 1] != g_[:, 2]) & (g_[:, 0] != g_[:, 2])]; e_ = np.sort(np.vstack([g_[:, [0, 1]], g_[:, [1, 2]], g_[:, [2, 0]]]), 1); ue, ce = np.unique(e_, axis=0, return_counts=True); op = kk[ue[ce == 1].ravel()]; op = op[op[:, 1] < 1.3]; print('  open edges below the neck', len(op) // 2, np.round(np.unique(np.round(op[:, 1], 2)), 2).tolist()[:20])
    at = {k.replace('.', ''): np.array(v) for k, v in D['at'].items()}; fem = name.startswith('woman'); h = P[:, 1].max() / 1.713
    armj = np.array([bool(__import__('re').search(r'upperarm|lowerarm|wrist|finger|metacarpal', n)) for n in D['joints']]); body = (P, F, UV, J, W); arm = lambda J_, W_: (armj[J_] * W_).sum(1); S_, E_ = at['upperarm01L'], at['lowerarm01L']; ax = (E_ - S_)[:2]; L_ = np.linalg.norm(ax); nk = at['neck01']; hip, knee = at['upperleg01L'], at['lowerleg01L']; wy = hip[1] + 0.121 * h
    waist = lambda p: p[:, 1] - (wy - 0.10 * p[:, 2]); side = lambda p: np.abs(p[:, 0]) - 0.30 * h
    def below(hem): return lambda p, j, w: np.maximum.reduce([hem - p[:, 1], waist(p), side(p)])
    legr = lambda p: np.hypot(np.abs(p[:, 0]) - np.interp(p[:, 1], [at['footL'][1], knee[1], hip[1]], [at['footL'][0], knee[0], hip[0]]), p[:, 2] - np.interp(p[:, 1], [at['footL'][1], knee[1], hip[1]], [at['footL'][2] - 0.012, knee[2] - 0.02, hip[2]]))
    band = lambda p: 0.0022 * (waist(p) > -0.034)
    def fshort(p): a = np.arctan2(p[:, 2], np.abs(p[:, 0]) - hip[0]); return band(p) + 0.0024 * noise(np.c_[a * 1.9, p[:, 1] * 5, p[:, 0] * 2], 1.6, 20) * np.clip((wy - 0.05 - p[:, 1]) / 0.1, 0, 1) + 0.0016 * np.sin(a * 7 + p[:, 1] * 26 + 2 * noise(p, 6, 10))
    hem1 = knee[1] + 0.36 * (hip[1] - knee[1]); shorts = tailor(body, below(hem1), lambda p: np.interp(p[:, 1], [hem1, hip[1] - 0.06, wy - 0.03, wy], [0.015, 0.012, 0.006, 0.005]) * h, 0.55, 70, fshort, 0.0035)
    hem2 = at['footL'][1] + 0.022 * h
    def etr(p): low = np.clip((knee[1] + 0.05 - p[:, 1]) / 0.12, 0, 1); want = np.interp(p[:, 1], [hem2, knee[1]], [0.078, 0.076]) * h - legr(p); return np.maximum(np.interp(p[:, 1], [knee[1], hip[1] - 0.06, wy - 0.03, wy], [0.016, 0.013, 0.006, 0.005]) * h, want * low)
    def ftr(p): a = np.arctan2(p[:, 2], np.abs(p[:, 0]) - np.interp(p[:, 1], [0, hip[1]], [at['footL'][0], hip[0]])); kn = np.exp(-((p[:, 1] - knee[1]) / 0.07) ** 2); ank = np.clip((hem2 + 0.16 - p[:, 1]) / 0.14, 0, 1); return band(p) + 0.0030 * noise(np.c_[a * 1.5, p[:, 1] * 3.4, p[:, 0] * 2], 1.5, 20, 7) * np.clip((wy - 0.05 - p[:, 1]) / 0.1, 0, 1) + 0.0024 * kn * np.sin(p[:, 1] * 150 + 1.6 * a + noise(p, 9, 10)) + 0.0040 * ank * np.sin(p[:, 1] * 95 + 1.3 * np.sin(a + 1) + 1.4 * noise(p, 8, 10))
    trousers = tailor(body, below(hem2), etr, 0.6, 60, ftr, 0.004)
    hem3 = wy - 0.022 * h                                       # tucked in: it ends inside the waistband
    def ltee(p, j, w):
        am = arm(j, w); t = ((np.abs(p[:, 0]) - S_[0]) * ax[0] + (p[:, 1] - S_[1]) * ax[1]) / L_ - 0.56 * L_; neck = p[:, 1] - (nk[1] - (0.030 if not fem else 0.034) * h - 0.55 * (p[:, 2] - nk[2]) + 0.35 * np.maximum(0, np.abs(p[:, 0]) - 0.07 * h)); return np.maximum.reduce([hem3 - p[:, 1], np.where(am > 0.3, t, -1), neck, np.where(p[:, 1] < S_[1] - 0.30 * h, np.where(am > 0.3, 1, -1), -1)])
    ch = nk[1] - 0.20 * h
    def etee(p): sl = np.clip((np.abs(p[:, 0]) - S_[0] + 0.01) / (0.5 * ax[0]), 0, 1); return np.where(np.abs(p[:, 0]) > S_[0] - 0.01, 0.008 + 0.012 * sl, np.interp(p[:, 1], [hem3, wy + 0.004, wy + 0.045, ch - 0.12, ch, nk[1] - 0.05], [0.0022, 0.0030, 0.017, 0.020, 0.013, 0.005])) * h
    def ftee(p): a = np.arctan2(p[:, 2], p[:, 0]); lowr = np.clip((ch - p[:, 1]) / 0.2, 0, 1); sh = np.exp(-(((np.abs(p[:, 0]) - S_[0] + 0.03) / 0.05) ** 2 + ((p[:, 1] - S_[1] + 0.08) / 0.09) ** 2)); tuck = np.exp(-((p[:, 1] - wy - 0.035) / 0.03) ** 2); return np.where(p[:, 1] < wy + 0.012, 0, 1) * (0.0035 * tuck * np.sin(a * 21 + 3 * np.sin(a * 4)) + 0.0034 * lowr * noise(np.c_[a * 2.0, p[:, 1] * 3.2, p[:, 0]], 1.7, 20, 15) + 0.0030 * sh * np.sin(p[:, 1] * 95 - np.abs(p[:, 0]) * 95 + noise(p, 8, 10)) + 0.0005 * noise(p, 12, 14, 3))
    tee = tailor(body, ltee, etee, 0.4, 130, ftee, 0.003); out = {}
    for k, g in (('shorts', shorts), ('tee', tee), ('trousers', trousers)):
        n = len(g['pos']); print(name, k, n, 'corners', len(g['tri']), 'triangles', np.round(g['pos'].min(0), 3).tolist(), np.round(g['pos'].max(0), 3).tolist()); out[k] = {q: np.round(v, 5).ravel().tolist() if v.dtype.kind == 'f' else v.ravel().tolist() for q, v in g.items() if q != 'skin'}
    # Skin that is well inside a garment is left out when that garment is worn: bits 1 shorts, 2 T-shirt, 4 trousers.
    deep = waist(P) < -0.045; m1 = (below(hem1 + 0.035)(P, J, W) < -0.012) & deep; m2 = ltee(P, J, W) < -0.048; m4 = (below(hem2 + 0.035)(P, J, W) < -0.012) & deep; out['under'] = dict(pos=np.round(P, 5).ravel().tolist(), bits=(m1 * 1 + m2 * 2 + m4 * 4).tolist()); out['patch'] = {q: (np.round(v, 5) if v.dtype.kind == 'f' else v).ravel().tolist() for q, v in patch.items()}; json.dump(out, open(f'{work}/{name}-wear.json', 'w'))
