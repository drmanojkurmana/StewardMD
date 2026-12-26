#!/usr/bin/env python3
"""Neûron 3D brain, step 4: the spine opened from the front (roots, cauda equina) and the shoulder with the brachial plexus. Dev only.
  python3 tools/neuron-spine.py <work with bones.*, nervous.*, vessels.*> raw.glb     then  gltf-transform meshopt raw.glb neuron/brain/spine-1.glb --level high
Also writes spine.json: where the canal runs and where each root leaves it. The view draws cord, sac and roots along those points.
Same frame as tools/neuron-brain.py. Vertex colour: R = light, B = curvature, A = part (1 = sawn bone; 10, 11 = upper and lower trunk)."""
import importlib, json, os, re, sys
import igl, numpy as np, trimesh
from scipy import ndimage as nd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); B = importlib.import_module('neuron-brain'); N, A, K, ss = B.N, B.A, B.Src('bones'), B.ss; OUT = {}
def comps(m, least=20): return sorted([c for c in m.split(only_watertight=False) if len(c.faces) > least], key=lambda c: -c.centroid[1])
def grid(f): return np.meshgrid(*[f.lo[k] + f.h * np.arange(f.d.shape[k]) for k in range(3)], indexing='ij')
def dressed(name, m, every, ident=None, far=16): n = m.vertex_normals; V = np.asarray(m.vertices); B.put(name, m, np.stack([B.light(V, n, every, far), np.zeros(len(V)), B.curvature(m), (ident if ident is not None else np.zeros(len(V))) / 255], 1))
# ---------- vertebrae with the bodies sawn away in front of the canal ----------
def segment(names, h=0.55, low=None):
    M = [K(n) for n in names]; F = B.Field(M, h, 5, 1.1); X, Y, Z = grid(F); canal = []
    for m, nm in zip(M, names):
        y0, y1 = m.bounds[0][1], m.bounds[1][1]; f = B.Field([m], h, 5, 0.6); best = None
        for y in np.linspace(y0 + 0.35 * (y1 - y0), y0 + 0.8 * (y1 - y0), 12) if nm != 'Sacrum' else np.linspace(y1 - 16, y1 - 34, 8):
            z = np.arange(m.bounds[0][2] - 2, m.bounds[1][2] + 2, 0.4); inside = f(np.stack([0 * z, 0 * z + y, z], 1)) < 0; e = np.flatnonzero(np.diff(inside.astype(int))); gaps = [(z[a], z[b]) for a, b in zip(e[:-1], e[1:]) if not inside[a + 1]]; g = max(gaps, key=lambda q: q[1] - q[0], default=None)
            if g and (best is None or g[1] - g[0] > best[2] - best[1]): best = (y, *g)
        if best: canal.append(best)
        if nm == 'Sacrum' and best:          # the sacral canal bends backwards, so it is followed down step by step
            c = (best[1] + best[2]) / 2
            for y in np.arange(best[0] - 9, y1 - 82, -9):
                z = np.arange(c - 26, c + 14, 0.4); inside = f(np.stack([0 * z, 0 * z + y, z], 1)) < 0; e = np.flatnonzero(np.diff(inside.astype(int))); gaps = [(z[a], z[b]) for a, b in zip(e[:-1], e[1:]) if not inside[a + 1] and z[b] - z[a] > 2.5]
                if gaps: g = min(gaps, key=lambda q: abs((q[0] + q[1]) / 2 - c + 3)); c = (g[0] + g[1]) / 2; canal.append((y, *g))
        print(nm, 'canal', None if best is None else np.round(best, 1))
    canal = np.array(sorted(canal, key=lambda q: -q[0])); yy = canal[::-1, 0]; front = np.interp(Y[0, :, 0], yy, canal[::-1, 2]); mid = lambda y: np.interp(y, yy, (canal[::-1, 1] + canal[::-1, 2]) / 2); saw = Z - (front[None, :, None] - 0.6) + 0.10 * np.abs(X) * 0; d = np.maximum(F.d, saw)
    if low is not None: d = np.maximum(d, low - Y)
    return F, d, saw, canal, mid, M
def foramen(F, d_all, x, y, z, r=(7, 7, 8)):  # the middle of the gap a root leaves through: the point farthest from bone near a first guess
    g = np.stack(np.meshgrid(np.arange(-r[0], r[0] + 1, 0.7), np.arange(-r[1], r[1] + 1, 0.7), np.arange(-r[2], r[2] + 1, 0.7), indexing='ij'), -1).reshape(-1, 3); p = g + [x, y, z]; q = F(p) - 0.10 * np.linalg.norm(g, axis=1); return p[np.argmax(q)]
gang = [c.centroid for c in comps(N('Spinal_ganglionl'))]; GN = ['C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'T1', 'T2']; G = dict(zip(GN, gang))
def part(name, names, tris, roots, low=None):
    F, d, saw, canal, mid, M = segment(names, low=low); m = B.surface(d, F.lo, F.h, 0.0, tris, 4, parts=len(names) + 2); V = np.asarray(m.vertices); y = V[:, 1]; cut = np.abs(V[:, 2] - (np.interp(y, canal[::-1, 0], canal[::-1, 2]) - 0.6)) < 0.45
    dressed(name, m, m, np.where(cut, 1, 0)); out = {}
    for r, g in roots.items(): p = foramen(F, d, *g) if len(g) == 3 else np.array(g[:3]); out[r] = np.round(p, 1).tolist()
    OUT[name] = dict(canal=[[round(float(v), 1) for v in c] for c in canal], roots=out, y=[round(float(m.bounds[0][1]), 1), round(float(m.bounds[1][1]), 1)], bones={n.split('_')[-1]: round(float(q.centroid[1]), 1) for n, q in zip(names, M)}); print(name, out)
def mend(L):
    """The atlas joins three nerves to the wrong cord. Posterior cord: all three posterior divisions, and it gives the axillary and the radial nerve. Median nerve: a root from the lateral and one from the medial cord, which meet in front of the axillary artery (its middle: 97 -210 3, 113 -220 2, 123 -230 1, 130 -240 -2, radius 3.5)."""
    by = {q['n']: q for q in L}; post = by['Posterior_cord_of_brachial_plexus']['p']; lateral, medial = by['Musculocutaneous_nerve']['p'][0], by['Ulnar_nerve']['p'][0]
    d = by['Posterior_division_of_inferior_trunk_of_brachial_plexus']; d['p'] = [d['p'][0], [86, -198.5, -11], [91, -203.5, -14.8], [95.2, -207.6, -17.2], post[0]]
    x = by['Axillary_nerve']; x['p'] = [post[-1], [125.5, -236, -16.6], [131.5, -240.3, -15.4]] + [q for q in x['p'] if q[0] > 137]
    m = by['Median_nerve']; meet = [133, -241, 4]; m['p'] = [meet, [139, -245.5, 1], [145.5, -250, -1]] + [q for q in m['p'] if q[0] > 150]
    for q in L:                                                                                             # a root runs into its trunk, it does not end beside it
        if q['n'].startswith('Roots'):
            s = min((by[w + '_trunk_of_brachial_plexus']['p'][0] for w in ('Superior', 'Middle', 'Inferior')), key=lambda s: sum((a - b) ** 2 for a, b in zip(s, q['p'][-1])))
            if sum((a - b) ** 2 for a, b in zip(s, q['p'][-1])) > 0.01: q['p'][-1] = s
    return [q for q in L if not q['n'].endswith('_root_of_median_nerve')] + [dict(n='Lateral_root_of_median_nerve', r=2.0, id=0, p=[lateral, [117, -216.5, -2.5], [124, -223, 2], [130, -232, 4.5], meet]), dict(n='Medial_root_of_median_nerve', r=2.0, id=0, p=[medial, [105, -218, 1.5], [112, -226, 5], [120, -232, 8], [127, -237, 8], meet])]
if __name__ == '__main__':
    part('neck', ['Vertebra_C6', 'Vertebra_C7', 'Vertebra_T1'], 15000, {k: tuple(G[k]) + (0,) for k in ['C6', 'C7', 'C8', 'T1']})
    L4, L5, SA = K('Vertebra_L4'), K('Vertebra_L5'), K('Sacrum'); z = lambda m: m.centroid[2]
    part('loin', ['Vertebra_L4', 'Vertebra_L5', 'Sacrum'], 21000, {'L4': (17, L4.bounds[0][1] + 11, z(L4) + 2), 'L5': (20.5, -645.0, -15.0, 1), 'S1': (22, SA.bounds[1][1] - 36, z(SA) + 14)}, low=SA.bounds[1][1] - 78)
    # ---------- the shoulder ----------
    clip = -318; S_ = [K(n) for n in ['Vertebra_C5', 'Vertebra_C6', 'Vertebra_C7', 'Vertebra_T1', 'First_ribl']]; print('rib', K('First_ribl').bounds.round(0).tolist()); F = B.Field(S_, 0.7, 5, 1.0); X, Y, Z = grid(F); d = np.maximum(F.d, -30 - X); a = B.surface(d, F.lo, F.h, 0.2, 14000, 5, parts=6)
    F2 = B.Field([K('Claviclel'), K('Scapulal'), K('Humerusl')], 0.9, 4, 0.9, box=([8, clip - 4, -110], [196, -182, 66])); X, Y, Z = grid(F2); cl = B.Field([K('Claviclel')], 0.9, 4, 0.9, box=([8, clip - 4, -110], [196, -182, 66])); gap = np.maximum(np.maximum(cl.d - 2.5, 46 + 0.25 * (Z - 10) - X), X - 104 - 0.2 * (Z - 10)); d2 = np.maximum(np.maximum(F2.d, -gap), clip - Y); b = B.surface(d2, F2.lo, F2.h, 0.0, 17000, 5, parts=6); bones = trimesh.util.concatenate([a, b]); V = np.asarray(bones.vertices)
    cut = (np.abs(V[:, 1] - clip) < 0.6) | ((np.abs(cl(V)) < 1.6) & ((np.abs(46 + 0.25 * (V[:, 2] - 10) - V[:, 0]) < 1.0) | (np.abs(V[:, 0] - 104 - 0.2 * (V[:, 2] - 10)) < 1.2))); dressed('shoulder', bones, bones, np.where(cut, 1, 0), 22)
    # Each nerve becomes a line down its middle: its points are gathered by how far along the nerve they lie, starting at the spine.
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra
    def middle(m, step=5.0, start=None):
        V = np.asarray(m.vertices); e = m.edges_unique; w = m.edges_unique_length; g = coo_matrix((np.r_[w, w], (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (len(V),) * 2).tocsr(); a = int(np.argmin(np.linalg.norm(V - start, axis=1))) if start is not None else 0; a = a if start is not None else int(np.argmax(np.where(np.isfinite(d0 := dijkstra(g, indices=0)), d0, 0))); d = dijkstra(g, indices=a); ok = np.isfinite(d); k = np.round(d / step).astype(float); L = [V[ok & (k == i)].mean(0) for i in range(int(d[ok].max() / step) + 1) if (ok & (k == i)).any()]; return np.array(L)
    LN = []; spine_ = np.array([0, -150, -12.0])
    def add(name, r, ident, least=14, only=None):
        for c in comps(N(name + 'l'), 8):
            if c.scale < least or (only and not only(c)): continue
            V = np.asarray(c.vertices); far = V[np.argmin(V[:, 0] - 0.3 * V[:, 1])]; q = middle(c, max(3.5, min(9, c.scale / 9)), far)
            q = q[q[:, 1] > clip + 1]
            if len(q) > 2: LN.append(dict(n=name, r=r, id=ident, p=np.round(q, 1).tolist())); print(name, ident, np.round(q[0]).tolist(), np.round(q[-1]).tolist(), len(q))
    R_ = 'Roots_of_brachial_plexus'; hi = lambda c: c.bounds[1][1] > -124; bottom = lambda c: c.bounds[0][1] < -177; add(R_, 2.5, 10, only=hi); add(R_, 2.5, 11, only=bottom); add(R_, 2.5, 0, only=lambda c: not hi(c) and not bottom(c))
    for w, k in (('superior', 10), ('middle', 0), ('inferior', 11)): add(w.capitalize() + '_trunk_of_brachial_plexus', 3.3, k); add('Anterior_division_of_' + w + '_trunk_of_brachial_plexus', 2.5, k); add('Posterior_division_of_' + w + '_trunk_of_brachial_plexus', 2.5, k)
    add('Posterior_cord_of_brachial_plexus', 3.0, 0)
    for n, r in (('Musculocutaneous_nerve', 2.0), ('Axillary_nerve', 2.1), ('Radial_nerve', 2.6), ('Median_nerve', 2.6), ('Ulnar_nerve', 2.4), ('Suprascapular_nerve', 1.2), ('Medial_antebrachial_cutaneous_nerve', 1.2)): add(n, r, 0)
    LN = [q for q in LN if not (q['n'] == R_ and q['p'][0][1] > -116) and not (q['n'] == 'Suprascapular_nerve' and q['p'][0][0] > 60)]                        # C4 is not part of this lesson
    for q in LN:
        if q['n'] == R_: y = q['p'][0][1]; q['id'] = 10 if y > -146 else 0 if y > -160 else 11
        if q['n'].startswith('Musculo'): q['p'] = [[111, -213, -5.5], [128, -236, 3], [150, -267, 4]] + q['p']
    for i, q in enumerate(LN):               # each piece starts where the one before it ended
        if q['n'] == R_: continue
        ends = [np.array(o['p'][-1]) for o in LN[:i] if o['p'][-1][1] > -240]; d = [np.linalg.norm(e - q['p'][0]) for e in ends]; k = int(np.argmin(d))
        if 0.5 < d[k] < 22: q['p'] = [np.round(ends[k], 1).tolist()] + q['p'][(1 if d[k] < 5 else 0):]
    OUT['plexus'] = mend(LN); every = bones
    v = trimesh.util.concatenate([A(n) for n in ['Left_subclavian_artery', 'Axillary_arteryl', 'Brachial_arteryl'] if n in A.j]); print([n for n in A.j if re.search('ubclav|xillary|Brachial_art', n)][:8]); c = v.triangles_center; v.update_faces((c[:, 1] > clip) & (c[:, 0] > 16)); v.remove_unreferenced_vertices(); dressed('limbart', v, every); OUT['shoulder'] = dict(ends={k: np.round(x[x[:, 1] > clip][np.argmin(x[x[:, 1] > clip][:, 1])], 1).tolist() for k, x in ((k, np.asarray(N(k + '_nervel').vertices)) for k in ['Musculocutaneous', 'Axillary', 'Median', 'Radial', 'Ulnar'])}, starts={k: np.round(G[k], 1).tolist() for k in ['C5', 'C6', 'C7', 'C8', 'T1']})
    B.scene.export(sys.argv[2], include_normals=False); json.dump(OUT, open(os.path.join(os.path.dirname(sys.argv[2]), 'spine.json'), 'w'), separators=(',', ':')); B.log('done')
