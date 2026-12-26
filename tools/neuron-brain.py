#!/usr/bin/env python3
"""Neûron 3D brain, step 2: the brain of the Lesion Lab, grown from the Z-Anatomy source (CC BY-SA 4.0, on BodyParts3D). Dev only.
  pip install numpy scipy scikit-image trimesh embreex libigl fast-simplification      npm i @gltf-transform/cli
  python3 tools/neuron-brain.py <work with nervous.* and vessels.*> raw.glb      then  gltf-transform meshopt raw.glb neuron/brain/brain-1.glb --level medium
The atlas gyri are coarse, but its white-matter surface is a full FreeSurfer surface. The cortex here is that surface grown
outwards by its own thickness, so every fold is a real one, and each point takes the name of the nearest gyrus.
Frame, mm: x to the patient's left, y up, z to the front, origin C. Paired parts are written once, for the left, and mirrored in the view.
Vertex colour: R = light reaching the place, G = depth below the brain's outer hull, B = lobes and folds (curvature), A = zone number."""
import json, os, sys, time
import fast_simplification, igl, numpy as np, trimesh
from scipy import ndimage as nd
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
WORK = sys.argv[1]; C = np.array([0, 1612.0, -8.0]); T0 = time.time()
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
class Src:
    def __init__(s, n): s.j = {x['name']: x for x in json.load(open(f'{WORK}/{n}.json'))}; s.b = np.memmap(f'{WORK}/{n}.bin', np.uint8, 'r')
    def __call__(s, name): x = s.j[name]; v = np.frombuffer(s.b[x['off']:x['off'] + x['n'] * 12].tobytes(), '<f4').reshape(-1, 3).astype(float) * 10 - C; m = trimesh.Trimesh(v, np.arange(x['n']).reshape(-1, 3), process=True); m.merge_vertices(); return m
N, A = Src('nervous'), Src('vessels')
def mirror(m): return trimesh.Trimesh(m.vertices * [-1, 1, 1], m.faces[:, ::-1], process=False)
def log(*a): print(f'{time.time() - T0:6.1f}s', *a, flush=True)

class Field:                                 # signed distance to a solid, mm, below 0 inside, on a grid
    def __init__(s, meshes, h, pad=6, sig=0.8, box=None):
        lo = np.min([m.bounds[0] for m in meshes], 0) - pad if box is None else np.array(box[0], float); hi = np.max([m.bounds[1] for m in meshes], 0) + pad if box is None else np.array(box[1], float); s.h, s.lo = h, lo; n = np.ceil((hi - lo) / h).astype(int) + 1; ins = np.zeros(n, bool)
        for m in meshes:
            a = np.clip(np.floor((m.bounds[0] - lo) / h).astype(int) - 1, 0, n); b = np.clip(np.ceil((m.bounds[1] - lo) / h).astype(int) + 2, 0, n)
            if (b <= a).any(): continue
            g = np.stack(np.meshgrid(*[lo[k] + h * np.arange(a[k], b[k]) for k in range(3)], indexing='ij'), -1).reshape(-1, 3); w = igl.fast_winding_number(np.asarray(m.vertices), np.asarray(m.faces, np.int64), g) if hasattr(igl, 'fast_winding_number') else igl.fast_winding_number_for_meshes(np.asarray(m.vertices), np.asarray(m.faces, np.int64), g)
            ins[a[0]:b[0], a[1]:b[1], a[2]:b[2]] |= (np.abs(w) > 0.5).reshape(b - a)
        d = (nd.distance_transform_edt(~ins) - nd.distance_transform_edt(ins)).astype(np.float32) * h; s.d = nd.gaussian_filter(d, sig) if sig else d
    def __call__(s, p): return nd.map_coordinates(s.d, ((np.asarray(p) - s.lo) / s.h).reshape(-1, 3).T, order=1, mode='nearest').reshape(np.shape(p)[:-1])
    def grad(s, p, e=0.4): g = np.stack([s(p + k) - s(p - k) for k in np.eye(3) * e], -1); return g / np.maximum(1e-9, np.linalg.norm(g, axis=-1))[..., None]
def smooth_union(a, b, k): h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def surface(d, lo, h, level, tris, taubin=6, parts=1):
    v, f, _, _ = marching_cubes(d, level, spacing=(h,) * 3); m = trimesh.Trimesh(v + lo, f[:, ::-1], process=False); P = sorted(m.split(only_watertight=False), key=lambda q: -len(q.faces))[:parts]; m = trimesh.util.concatenate(P) if parts > 1 else P[0]; trimesh.smoothing.filter_taubin(m, iterations=taubin)
    if m.volume < 0: m.invert()
    if tris and tris < len(m.faces): V, F = fast_simplification.simplify(np.asarray(m.vertices, np.float32), np.asarray(m.faces, np.int32), target_count=tris, agg=7); m = trimesh.Trimesh(V.astype(float), F, process=False)
    return m
K = 128; u_ = (np.arange(K) + 0.5) / K; w_ = 2 * np.pi * ((np.arange(K) * 0.61803398875) % 1); HEMI = np.stack([np.sqrt(u_) * np.cos(w_), np.sqrt(u_) * np.sin(w_), np.sqrt(1 - u_)], 1)
def light(V, n, m, far=14.0, lift=0.25):
    t1 = np.cross(n, np.where(np.abs(n[:, [2]]) < 0.8, [[0, 0, 1.0]], [[1.0, 0, 0]])); t1 /= np.linalg.norm(t1, axis=1)[:, None]; t2 = np.cross(n, t1); occ = np.zeros(len(V))
    for r in HEMI: q, ri, _ = m.ray.intersects_location(V + n * lift, r[0] * t1 + r[1] * t2 + r[2] * n, multiple_hits=False); occ[ri] += np.exp(-np.linalg.norm(q - V[ri], axis=1) / far)
    return np.clip((1 - occ / K - 0.06) / 0.80, 0, 1)
def curvature(m):
    n = m.vertex_normals; e = m.edges_unique; dv = m.vertices[e[:, 0]] - m.vertices[e[:, 1]]; k = (dv * (n[e[:, 0]] - n[e[:, 1]])).sum(1) / np.maximum(1e-9, (dv * dv).sum(1)); q = np.bincount(np.r_[e[:, 0], e[:, 1]], np.r_[k, k], len(n)) / np.maximum(1, np.bincount(np.r_[e[:, 0], e[:, 1]], minlength=len(n)))
    for _ in range(2): q = 0.5 * q + 0.5 * np.bincount(np.r_[e[:, 0], e[:, 1]], np.r_[q[e[:, 1]], q[e[:, 0]]], len(n)) / np.maximum(1, np.bincount(np.r_[e[:, 0], e[:, 1]], minlength=len(n)))
    return 0.5 + 0.5 * np.tanh(q * 2.2)
def path(P, n): P = np.asarray(P, float); t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1) ** 0.6)]; return CubicSpline(t, P)(np.linspace(0, t[-1], n))
scene = trimesh.Scene()
def put(name, m, col, normals=None): q = trimesh.Trimesh(m.vertices, m.faces, vertex_normals=normals if normals is not None else m.vertex_normals, process=False); q.visual = trimesh.visual.ColorVisuals(q, vertex_colors=(np.clip(col, 0, 1) * 255).round().astype(np.uint8)); scene.add_geometry(q, node_name=name, geom_name=name); log(name, len(m.vertices), len(m.faces), m.bounds.round(0).tolist())

# ---------- the cortex ----------
CACHE = f'{WORK}/fields.npz'
def cached(name, make):
    p = f'{WORK}/{name}.npz'
    if os.path.exists(p): z = np.load(p); f = Field.__new__(Field); f.d, f.lo, f.h = z['d'], z['lo'], float(z['h']); return f
    f = make(); np.savez(p, d=f.d, lo=f.lo, h=f.h); log('field', name, f.d.shape); return f
white = cached('white', lambda: Field([max(N('White_matter_of_telencephalonl').split(only_watertight=False), key=lambda m: len(m.faces))], 0.45, 7, 0.8))
THICK = 2.75
ZONE = {'aca': 1, 'mca-sup': 2, 'parietal': 3, 'temporal': 4, 'occipital': 5}
GYRI = {'F': ['Precentral_gyrus', 'Superior_frontal_gyrus', 'Middle_frontal_gyrus', 'Opercular_part_of_inferior_frontal_gyrus', 'Triangular_part_of_inferior_frontal_gyrus', 'Orbital_part_of__inferior_frontal_gyrus', 'Orbital_gyri', 'Orbital_gyri_(Frontomarginal_gyrus_and_sulcus*)', 'Straight_gyrus_(Gyrus_rectus)', 'Transverse_frontopolar_gyrus_and_sulcus*', 'Paracentral_gyrus_and_sulcus*', 'Inferior_frontal_sulcus', 'Superior_frontal_sulcus', 'Precentral_sulcus_(inferior_part)*', 'Precentral_sulcus_(Superior_part)*'],
        'C': ['Cingulate_gyrus_and_sulcus_(Middle_anterior_part)', 'Cingulate_gyrus_and_sulcus_(Middle_posterior_part)', 'Cingulate_gyrus_and_sulcus_(Posterior_dorsal_part)', 'Cingulate_gyrus_(Posteroventral_part*)', 'Cingulate_sulcus_(Marginal_part*)'], 'I': ['Insula_(Subcentral_gyrus_and_ant_and_post_sulci*)', 'Circular_sulcus_of_insula'],
        'P': ['Postcentral_gyrus', 'Superior_parietal_lobule', 'Supramarginal_gyrus', 'Angular_gyrus', 'Intraparietal_sulcus', 'Postcentral_sulcus', 'Precuneus', 'Subparietal_sulcus', 'Sulcus_interm_prim-Jensen'], 'T': ['Superior_temporal_gyrus_(Lateral_part)', 'Middle_temporal_gyrus', 'Inferior_temporal_gyrus', 'Temporal_plane', 'Superior_temporal_sulcus', 'Inferior_temporal_sulcus', 'Transverse_temporal_gyri', 'Temporal_pole', 'Lateral_occipitotemporal_gyrus', 'Medial_occipitotemporal_gyrus_(Parahippocampal*)', 'Occipitotemporal_sulcus_(Lateral_part*)', 'Collateral_sulcus'],
        'O': ['Superior_occipital_gyri', 'Lateral_occipital_gyrus_(Middle_occipital_gyrus*)', 'Inferior_occipital_gyrus_and_sulcus*', 'Occipital_pole', 'Cuneus', 'Lingual_gyrus', 'Calcarine_sulcus', 'Lunate_sulcus', 'Transverse_occipital_sulcus', 'Anterior_occipital_sulcus*', 'Parieto-occipital_sulcus']}
def near(P, names, src=N):                   # which of these parts each point lies nearest to
    best = np.full(len(P), 1e9); who = np.zeros(len(P), int)
    for i, n in enumerate(names):
        if n + 'l' not in src.j: print('no', n); continue
        m = src(n + 'l'); d = np.sqrt(igl.point_mesh_squared_distance(P, np.asarray(m.vertices), np.asarray(m.faces, np.int64))[0]); k = d < best; best[k] = d[k]; who[k] = i
    return who
def zones(P):
    L = [(k, n) for k, v in GYRI.items() for n in v]; w = near(P, [n for _, n in L]); lobe = np.array([k for k, _ in L])[w]; name = np.array([n for _, n in L])[w]; x, y, z = P.T; o = np.zeros(len(P), int)
    top = x + 0.35 * np.maximum(0, 74 - y) * 0.35                                          # the anterior cerebral artery: the inner face, and a strip about 1.5 cm wide over the edge
    aca = np.isin(lobe, ['F', 'C', 'P']) & (top < 17.5) & ~((lobe == 'P') & (z < -62)) | np.isin(name, ['Straight_gyrus_(Gyrus_rectus)', 'Paracentral_gyrus_and_sulcus*'])
    o[np.isin(lobe, ['F', 'I'])] = 2; o[np.isin(name, ['Orbital_gyri']) & (x < 26)] = 0; o[lobe == 'P'] = 3; o[(lobe == 'T') & (z < 2) & ~np.isin(name, ['Medial_occipitotemporal_gyrus_(Parahippocampal*)', 'Collateral_sulcus', 'Temporal_pole'])] = 4; o[lobe == 'O'] = 5; o[aca] = 1; o[(lobe == 'C') & (z < -30)] = 0
    cc = np.sqrt(igl.point_mesh_squared_distance(P, *(lambda m: (np.asarray(m.vertices), np.asarray(m.faces, np.int64)))(N('Corpus_callosum')))[0]); o[(x < 5) & (cc < 3.5)] = 9; return o      # 9: the cut corpus callosum
def cortex(tris):
    return surface(white.d, white.lo, white.h, THICK, tris, 5)
def tidy(m, z, rounds=6):                    # a zone's border follows the folds: each point takes the zone most of its neighbours have
    e = m.edges_unique; n = len(z); K = z.max() + 1
    for _ in range(rounds): c = np.zeros((n, K)); np.add.at(c, (e[:, 0], z[e[:, 1]]), 1); np.add.at(c, (e[:, 1], z[e[:, 0]]), 1); c[np.arange(n), z] += 1.2; z = c.argmax(1)
    return z
if __name__ == '__main__':
    only = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None; want = lambda n: only is None or n in only
    cx = cortex(int(os.environ.get('CORTEX', 108000)))
    hull = Field.__new__(Field); hull.lo, hull.h = white.lo, white.h * 2; q = white.d[::2, ::2, ::2] < THICK; r = 5; g = np.stack(np.meshgrid(*[np.arange(-r, r + 1)] * 3, indexing='ij')); ball = (g ** 2).sum(0) <= r * r; q2 = np.pad(q, r + 1); q2 = nd.binary_dilation(q2, ball); q2 = nd.distance_transform_edt(q2) > r - 0.5; q2 = q2[r + 1:-r - 1, r + 1:-r - 1, r + 1:-r - 1]; hull.d = nd.gaussian_filter((nd.distance_transform_edt(~q2) - nd.distance_transform_edt(q2)).astype(np.float32) * hull.h, 1); log('hull')
    lob = [n + 'l' for n in ['Tonsil_of_cerebellum', 'Superior_semilunar_lobule', 'Inferior_semilunar_lobule', 'Anterior_quadrangular_lobule', 'Posterior_quadrangular_lobule', 'Biventral_lobule', 'Gracile_lobule', 'Flocculus', 'Peduncle_of_flocculus', 'Wing_of_central_lobule']]; ver = ['Lingula_of_cerebellum', 'Central_lobule', 'Culmen', 'Declive', 'Folium_of_vermis', 'Tuber_of_vermis', 'Pyramis_of_vermis', 'Uvula_of_vermis', 'Nodule_of_vermis']
    print([n for n in lob + ver if n not in N.j])
    def cbl():
        L = [N(n) for n in lob + ver if n in N.j]; return Field(L + [mirror(N(n)) for n in lob if n in N.j], 0.5, 4, 1.7)
    cb = cached('cerebellum', cbl); cbm = surface(cb.d, cb.lo, cb.h, 0.0, 36000, 14)
    def stem():
        f = Field([trimesh.util.concatenate([N(n + 'l'), N(n + 'r')]) for n in ['Midbrain', 'Pons', 'Medulla_oblongata', 'Pyramid_of_medulla_oblongata', 'Olive', 'Base_of_peduncle', 'Superior_colliculus', 'Inferior_colliculus', 'Superior_cerebellar_peduncle']] + [N('White_matter_of_spinal_cord')], 0.35, 4, 0, box=([-30, -96, -40], [30, 32, 26])); g = np.stack(np.meshgrid(*[np.arange(-4, 5)] * 3, indexing='ij')); ball = (g ** 2).sum(0) <= 17; X, Y, Z = [f.lo[k] + f.h * np.arange(f.d.shape[k]) for k in range(3)]
        up = Field([trimesh.util.concatenate([N(n + 'l'), N(n + 'r')]) for n in ['Thalamus', 'Mamillary_body', 'Medial_geniculate_body', 'Lateral_geniculate_body']] + [N('Hypothalamus')], 0.35, 4, 0, box=([-30, -96, -40], [30, 32, 26])); f.d = np.where((up.d < 0) & (Y[None, :, None] > 0.8) & (Z[None, None] < 22), np.minimum(f.d, up.d), f.d)      # the thalami and hypothalamus on top of it
        a = nd.distance_transform_edt(f.d > 0) * f.h < 1.6; a = nd.distance_transform_edt(a) * f.h > 1.6; back = (Z[None, None] < -19) & (Y[None, :, None] > -36) & (Y[None, :, None] < 6)                       # small gaps between the parts are closed; the upper cerebellar peduncles are cut short
        a &= ~back; f.d = nd.gaussian_filter((nd.distance_transform_edt(~a) - nd.distance_transform_edt(a)).astype(np.float32) * f.h, 2.0); return f
    st = cached('stem', stem)
    stm = surface(st.d, st.lo, st.h, 0.0, 26000, 8); print(stm.bounds.round(1))
    every = trimesh.util.concatenate([cx, mirror(cx), cbm, stm]); log('meshes', len(every.faces))
    def bake(m, zone=None, far=14): n = m.vertex_normals; return np.stack([light(np.asarray(m.vertices), n, every, far), np.clip(-hull(np.abs(m.vertices) * [1, 0, 0] + m.vertices * [0, 1, 1]) / 16, 0, 1), curvature(m), (zone if zone is not None else np.zeros(len(n))) / 255], 1)
    put('cortex', cx, bake(cx, tidy(cx, zones(np.asarray(cx.vertices))))); put('cerebellum', cbm, bake(cbm)); put('stem', stm, bake(stm))
    # ---------- arteries: the atlas's own, lifted off the folds they would sink into ----------
    ART = ['Anterior_cerebral_artery', 'Callosomarginal_artery', 'Frontal_branches_of_callosomarginal_artery', 'Orbitofrontal_branches_of_anterior_cerebral_artery', 'Pericallosal_artery', 'Posterior_inferior_cerebellar_artery', 'Vertebral_artery', 'Anterior_inferior_cerebellar_artery', 'Lateral_pontine_branches_of_basilar_artery', 'Superior_cerebellar_artery', 'Posterior_cerebral_artery', 'Internal_carotid_artery', 'Middle_cerebral_artery_(M1-segment)', 'Insular_branches_of_middle_cerebral_artery_(M2-segment)', 'Middle_cerebral_artery_(M3_segment)', 'Posterior_parietal_artery', 'Posterior_temporal_branch', 'Parietal_branches_of_middle_cerebral_artery', 'Branch_to_angular_gyrus', 'Temporal_branches_of_middle_cerebral_artery', 'Artery_of_central_sulcus', 'Prefrontal_artery', 'Artery_of_precentral_sulcus', 'Anterior_temporal_branch', 'Posterior_communicating_artery', 'Anterior_spinal_artery']
    def lift(m, gapv=0.35):
        P = np.asarray(m.vertices).copy(); e = m.edges_unique; n = len(P); deg = np.maximum(1, np.bincount(np.r_[e[:, 0], e[:, 1]], minlength=n))[:, None]
        for _ in range(5):
            Q = P * [1, 1, 1]; Q[:, 0] = np.abs(Q[:, 0]); D = np.zeros_like(P)
            for F, lv in ((white, THICK), (cb, 0.0), (st, 0.0)):
                q = Q if F is white else P; d = F(q) - lv; g = F.grad(q); g[:, 0] *= np.sign(P[:, 0]) if F is white else 1; D += g * np.clip(gapv + 0.25 - d, 0, 3)[:, None] * (d > -9)[:, None]
                if F is white: D -= g * (np.clip(d - 0.9, 0, 4) * (d < 14) * ss(4, 12, P[:, 1]))[:, None]             # and laid back on them where they would stand off
            for _ in range(14): L = np.zeros_like(D); np.add.at(L, e[:, 0], D[e[:, 1]]); np.add.at(L, e[:, 1], D[e[:, 0]]); D = 0.35 * D + 0.65 * L / deg
            P += D
        return trimesh.Trimesh(P, m.faces, process=False)
    miss = [n for n in ART if n + 'l' not in A.j]; print('no artery', miss)
    def cutbox(m, lo): c = m.triangles_center; k = c[:, 1] > lo; m.update_faces(k); m.remove_unreferenced_vertices(); return m
    def slim(m, t): V, F = fast_simplification.simplify(np.asarray(m.vertices, np.float32), np.asarray(m.faces, np.int32), target_count=min(t, len(m.faces) - 1), agg=5); return trimesh.Trimesh(V.astype(float), F, process=False)
    left = cutbox(trimesh.util.concatenate([A(n + 'l') for n in ART if n not in miss]), -78); left.vertices += left.vertex_normals * 0.12; left = slim(lift(left), 22000); mid = lift(trimesh.util.concatenate([A('Basilar_artery'), A('Anterior_communicating_artery')]))
    plain = lambda m: np.stack([light(np.asarray(m.vertices), m.vertex_normals, every, 14), np.zeros(len(m.vertices)), curvature(m), np.zeros(len(m.vertices))], 1)
    put('arteries', left, plain(left)); put('basilar', mid, plain(mid))
    # ---------- cranial nerves, as far as they matter here ----------
    CN = ['Oculomotor_nerve_(III)', 'Trochlear_nerve_(IV)', 'Trigeminal_nerve_(V)', 'Sensory_root_of_trigeminal_nerve', 'Abducens_nerve_(VI)', 'Facial_nerve_(VII)', 'Vestibulocochlear_nerve_(VIII)', 'Glossopharyngeal_nerve_(IX)', 'Vagus_nerve_(X)', 'Hypoglossal_nerve_(XII)']
    nv = trimesh.util.concatenate([N(n + 'l') for n in CN]); c = nv.triangles_center; nv.update_faces((st(c) < 17) & (c[:, 1] > -62)); nv.remove_unreferenced_vertices(); nv = slim(nv, 7000); put('nerves', nv, plain(nv))
    # ---------- the visual pathway ----------
    op = Field([N(n + s) for n in ['Optic_nerve_(II)', 'Optic_tract', 'Lateral_geniculate_body'] for s in 'lr'], 0.3, 5, 1.5); G3 = np.stack(np.meshgrid(*[op.lo[k] + op.h * np.arange(op.d.shape[k]) for k in range(3)], indexing='ij'), -1)
    nl, tl = np.asarray(N('Optic_nerve_(II)l').vertices), np.asarray(N('Optic_tractl').vertices); ne = nl[nl[:, 2] < nl[:, 2].min() + 1.5].mean(0); ts = tl[tl[:, 2] > tl[:, 2].max() - 1.5].mean(0); print('nerve end', ne.round(1), 'tract start', ts.round(1)); mid_ = (ne + ts) / 2 * [0, 1, 1]
    def rod(a, b, r, flat=0.72): a, b = np.array(a), np.array(b); ab = b - a; t = np.clip(((G3 - a) @ ab) / (ab @ ab), 0, 1)[..., None]; d = G3 - a - ab * t; d[..., 1] /= flat; return np.linalg.norm(d, axis=-1) * 0.86 - r
    F_ = np.array([-1, 1, 1]); x_ = np.minimum.reduce([rod(ne, mid_ + [1.2, 0, 0], 1.9), rod(ne * F_, mid_ - [1.2, 0, 0], 1.9), rod(ts, mid_ + [1.2, 0, 0], 1.9), rod(ts * F_, mid_ - [1.2, 0, 0], 1.9), rod(mid_ - [2.4, 0, 0], mid_ + [2.4, 0, 0], 2.5)]); op.d = nd.gaussian_filter(smooth_union(op.d, x_, 2.6), 1.2).astype(np.float32)               # the crossing itself: four limbs running into one flat plate
    om = surface(op.d, op.lo, op.h, 0.0, 9000, 8, parts=1); P = np.asarray(om.vertices); ch = N('Optic_chiasml'); print('chiasm', ch.bounds.round(1).tolist(), 'optic', om.bounds.round(1).tolist())
    cz = ch.bounds.mean(0); front = P[:, 2] - cz[2]; zone = np.where((np.abs(P[:, 0]) < 7.5) & (np.abs(front) < 4.6), 7, np.where(front >= 4.6, 6, 0)); put('optic', om, np.stack([light(P, om.vertex_normals, om, 8), np.zeros(len(P)), curvature(om), zone / 255], 1))
    lg = N('Lateral_geniculate_bodyl').centroid; rng = np.random.default_rng(5); R = []
    for k, W in enumerate(([lg, (29, 5, -8), (35, 11, -26), (30, 14, -48), (15, 14, -68), (8, 13, -78)], [lg, (29, 1, -2), (40, 1, -16), (37, 3, -42), (19, 5, -66), (7, 5, -78)], [lg, (27, -4, 8), (36, -9, 11), (42, -10, -2), (41, -8, -28), (31, -6, -52), (17, -4, -68), (8, -3, -78)])):
        for i in range(30): j = rng.normal(size=3) * [1.9, 1.7, 1.0]; q = np.array(W, float); s_ = np.linspace(0, 1, len(q))[:, None]; q = q + j * (0.35 + 1.1 * np.sin(np.pi * np.clip(s_ * 1.05, 0, 1))) + rng.normal(size=q.shape) * 0.35 * (s_ > 0); R.append(path(q, 12))
    FIB = {'radiation': np.array(R).round(1).tolist()}
    # ---------- the motor fibres: precentral gyrus, capsule, peduncle, pons, pyramid, and over to the other side ----------
    V = np.asarray(cx.vertices); w = near(V, [n for k, v in GYRI.items() for n in v]); names = [n for v in GYRI.values() for n in v]; pc = V[(w == names.index('Precentral_gyrus')) & (-white(V) < 9)]; o = np.argsort(pc[:, 0] * 0.6 - pc[:, 1]); pc = pc[o][np.linspace(20, len(pc) - 20, 64).astype(int)]; R = []
    for i, q0 in enumerate(pc):
        u = i / 63; j = rng.normal(size=3) * [0.9, 0.5, 0.9]; R.append(path(np.array([q0 * [0.955, 1, 1] - [0, 2.5, 0], q0 * 0.55 + np.array([25, 24, -4 - 7 * u]) * 0.45 + j, np.array([23.5 - 1.5 * u, 14, 3 - 13 * (1 - u)]) + j * 0.8, np.array([13.5 + 2.5 * (0.5 - u), -3, 6 - 3 * u]) + j * 0.9, np.array([8.0, -17, 11]) + j * 1.3, np.array([6.0, -29, 9]) + j * 1.3, np.array([3.4, -42, 0.5]) + j * 0.7, np.array([2.0, -53, -5]) + j * 0.5, np.array([-0.6, -63, -9]) + j * 0.5, np.array([-3.6, -73, -14.5]) + j * 0.5, np.array([-4.1, -94, -17.5]) + j * 0.5]), 20))
    FIB['motor'] = np.array(R).round(1).tolist()
    json.dump(FIB, open(os.path.join(os.path.dirname(sys.argv[2]), 'fibres.json'), 'w'), separators=(',', ':'))      # the view draws a thin tube along each line
    scene.export(sys.argv[2], include_normals=False); log('done')
