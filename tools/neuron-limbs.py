#!/usr/bin/env python3
"""Neuron single nerves, the dissected body: muscles, tendons, bones, arteries and the five nerves of the Lesion Lab, left half (drawn twice in the app).
Source: Z-Anatomy (CC BY-SA 4.0): MuscularSystem100, SkeletalSystem100, NervousSystem100, CardioVascular41, read by tools/neuron-limbs-src.mjs into <work>.
  python3 tools/neuron-limbs.py <work> raw.glb ; gltf-transform meshopt raw.glb neuron/brain/limbs-1.glb --level high
Frame, mm: x to the patient's left, y up from the sole, z to the front. What a corner carries:
  COLOR_0  r light that reaches it (worked out without the muscles that lie over a nerve), g tendon share, b edge or groove, a kind * 32 + cover bits
  TEXCOORD_0 (a, b) place across the muscle, TEXCOORD_1 (s, tone) place along its fibres, so the streaks follow the fibres round every bend."""
import sys, json, re
import numpy as np, trimesh, fast_simplification
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
W, OUT = sys.argv[1], sys.argv[2]; rng = np.random.default_rng(3)
MUSCLE, BONE, NERVE, ARTERY, FASCIA = 0, 1, 2, 3, 4
SRC = {k: (json.load(open(f'{W}/{k}.json')), np.fromfile(f'{W}/{k}.bin', 'f4').reshape(-1, 3)) for k in ('mus', 'bon', 'ner', 'ves')}

# Muscles that lie over a nerve and are lifted off when that nerve is chosen (bit of the cover number).
COVER = {'radial': ['Lateral_head_of_triceps', 'Brachioradialis', 'Extensor_carpi_radialis_longus'],
         'median': ['Palmaris_longus', 'flexor_digitorum_superficialis', 'Flexor_carpi_radialis', 'Flexor_retinaculum_of_wrist', 'Palmar_aponeurosis', 'Superficial_head_of_pronator_teres'],
         'ulnar': ['flexor_carpi_ulnaris', 'Palmar_aponeurosis', 'Flexor_retinaculum_of_wrist', 'Palmaris_longus'],
         'peroneal': ['Fibularis_longus_muscle', 'Lateral_head_of_gastrocnemius', 'Long_head_of_biceps_femoris', 'Extensor_digitorum_longus$'],
         'facial': ['Zygomaticus', 'Risorius']}
BIT = {k: i for i, k in enumerate(('facial', 'radial', 'median', 'ulnar', 'peroneal'))}                        # the order of NERVES in neuron-limbs.mjs
SKIP = re.compile(r'bursa|sheath|Articular|(?<!Crural_)(?<!thoracolumbar_)fascia(?!e_latae)|septum|Platysma|tars(us|i)$|tendinous_(ring|arch)|Trochlea|glossus|palat|pharyn|laryn|aryt|thyroid_muscle$|cricoth|rectus_muscle$|oblique_muscle$|Levator_palp|anal|coccyg|pterygoid|Superficial_transverse|sacral|diaphragm|intercost|Rotator|Multifid|Interspin|intertransv|Longissimus|Iliocost|Spinalis|Semispinalis_(tho|col)|Obturator_int|gemell|Quadratus_lum|Transversus_(tho|abd)|Internal_abd|vocal|stapedius|tensor_tymp|auricular|bulbo|ischio|perine|sphincter|Pubo|Ilioc|Psoas|Iliacus|Piriformis|plantar_tendon|Pectoral|Clavipect|Investing|septi|Popliteal|Lata|Crural|Suboccip|capitis_muscle.*(minor|major)|Obliquus|Temporal_f|Anterior_layer|Middle_layer|Masseteric', re.I)
KEEP = re.compile(r'External_abdominal_oblique|Pectoralis|Posterior_layer_of_thoracolumbar|Sternohyoid|Extensor_retinac|Superior_fibular_ret|Flexor_retinac|Palmar_apon|Plantar_apon|Omohyoid|pectoralis', re.I)

def parts(src, want):
    """Meshes by name: (name, vertices mm, faces, tendon share per corner)."""
    L, A = SRC[src]
    for x in L:
        if not x['n'] or x['name'][-1] not in 'lj' or not want(x['name'][:-1], x): continue
        V = A[x['off']:x['off'] + x['n']] * 10.0; t = np.zeros(len(V))
        for a, n, m in x.get('g', []):
            if m and re.search('tendon|fascia|ligament|capsule', m, re.I): t[a:a + n] = 1
        key = np.round(V, 2); u, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); F = inv.reshape(-1, 3); ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])
        T = np.zeros(len(u)); C = np.zeros(len(u)); np.add.at(T, inv, t); np.add.at(C, inv, 1); yield x['name'][:-1], u.astype(float), F[ok], T / C
def graph(V, F):
    e = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); e = np.unique(np.sort(e, 1), axis=0); w = np.linalg.norm(V[e[:, 0]] - V[e[:, 1]], axis=1) + 1e-6; return coo_matrix((np.r_[w, w], (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (len(V),) * 2).tocsr(), e
def smooth(x, e, n, k):
    d = np.zeros(len(x)); np.add.at(d, e[:, 0], 1); np.add.at(d, e[:, 1], 1); d = np.maximum(d, 1).reshape((-1,) + (1,) * (x.ndim - 1))
    for _ in range(n): s = np.zeros_like(x); np.add.at(s, e[:, 0], x[e[:, 1]]); np.add.at(s, e[:, 1], x[e[:, 0]]); x = x + k * (s / d - x)
    return x
# Broad sheets have no middle line: the way their fibres run (left side).
RUN = {'External_abdominal_oblique': (-0.62, -0.76, 0.2), 'Latissimus': (0.5, 0.85, 0), 'Transverse_part_of_trap': (1, 0.05, 0), 'Descending_part_of_trap': (0.5, -0.85, 0), 'Ascending_part_of_trap': (0.5, 0.85, 0), 'Sternocostal_head_of_pect': (1, 0.3, 0), 'Abdominal_part_of_pect': (0.75, 0.65, 0), 'Clavicular_head_of_pect': (0.9, -0.42, 0),
       'Gluteus_maximus': (0.72, -0.68, 0.1), 'Gluteus_medius': (0.35, -0.93, 0), 'Temporalis': (0, 1, 0.12), 'Temporoparietalis': (0, 1, 0), 'Frontalis': (0, 1, 0), 'Occipitalis': (0, 1, -0.2), 'Infraspinatus': (0.92, 0.38, 0), 'Serratus_anterior': (0.25, 0.42, -0.87), 'Rectus_abdominis': (0, 1, 0), 'Rhomboid': (0.8, -0.6, 0), 'Splenius': (0.3, 0.95, 0), 'part_of_masseter': (0, 1, 0.45)}
def fibres(name, V, F):
    """(a, b, s): offset from the middle line of the muscle in a frame carried along it, and the length along it. Ring muscles run round their centre."""
    if 'rbicularis' in name:
        c = (V.max(0) + V.min(0)) / 2; d = V - c; r = np.hypot(d[:, 0], d[:, 1]); return np.c_[r, d[:, 2], np.arctan2(d[:, 1], d[:, 0]) * 18]
    for k_, d_ in RUN.items():
        if k_ in name: d_ = np.array(d_) / np.linalg.norm(d_); e1 = np.cross(d_, [0, 0, 1.0]); e1 /= np.linalg.norm(e1); e2 = np.cross(d_, e1); w = V - V.mean(0); return np.c_[w @ e1, w @ e2, w @ d_ - (w @ d_).min()]
    G, _ = graph(V, F); lab = trimesh.graph.connected_component_labels(np.vstack([F[:, [0, 1]], F[:, [1, 2]]]), len(V)); q = np.zeros((len(V), 3))
    for k in np.unique(lab):
        ix = np.flatnonzero(lab == k)
        if len(ix) < 8: continue
        g = G[ix][:, ix]; P = V[ix]; a = int(np.argmax(dijkstra(g, indices=0))); d = dijkstra(g, indices=a); L = d.max(); n = int(np.clip(L / 9, 4, 60)); b = np.clip((d / L * n).astype(int), 0, n - 1); C = np.array([P[b == i].mean(0) if (b == i).any() else [np.nan] * 3 for i in range(n)])
        for c in range(3): bad = np.isnan(C[:, c]); C[bad, c] = np.interp(np.flatnonzero(bad), np.flatnonzero(~bad), C[~bad, c])
        for _ in range(3): C[1:-1] = C[1:-1] * 0.5 + (C[2:] + C[:-2]) * 0.25
        T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1)[:, None] + 1e-9; u = np.cross(T[0], [0.3, 0.2, 0.9]); u /= np.linalg.norm(u); U = []
        for i in range(n): u = u - T[i] * u.dot(T[i]); u /= np.linalg.norm(u) + 1e-9; U.append(u)
        U = np.array(U); X = np.cross(T, U); f = np.clip(d / L * n - 0.5, 0, n - 1.001); i = f.astype(int); t = (f - i)[:, None]; mix = lambda Z: Z[i] * (1 - t) + Z[np.minimum(i + 1, n - 1)] * t; r = P - mix(C); q[ix] = np.c_[(r * mix(U)).sum(1), (r * mix(X)).sum(1), d]
    return q

OUTP = []                                                                                  # (vertices, faces, tendon, fibre coordinates, kind, cover bits, tone)
def put(name, V, F, t, kind, tris, bits=0, relax=1, tone=None):
    _, e = graph(V, F); V = smooth(V, e, relax * 2, 0.4) if relax else V; t = smooth(t, e, 4, 0.5)
    q = fibres(name, V, F) if kind == MUSCLE else np.zeros((len(V), 3))
    if len(F) > tris * 1.08:
        V2, F2 = fast_simplification.simplify(V.astype('f4'), F.astype('i4'), target_reduction=1 - tris / len(F), agg=7)
        from scipy.spatial import cKDTree
        dd, ii = cKDTree(V).query(V2, k=3); w = 1 / (dd + 1e-3); w /= w.sum(1)[:, None]; near = np.abs(q[ii] - q[ii[:, :1]]).max((1, 2)) < 25; t = (t[ii] * w).sum(1); q = np.where(near[:, None], (q[ii] * w[..., None]).sum(1), q[ii[:, 0]]); V, F = V2.astype(float), F2
    OUTP.append((V, F, t, q, kind, bits, rng.random() if tone is None else tone, name))

tot = 0
def muscle(n, x): return (not SKIP.search(n) or KEEP.search(n)) and 'Muscular' in ' '.join(x['up'] + ['Muscular'])
for n, V, F, t in parts('mus', muscle):
    bits = sum(1 << BIT[k] for k in COVER for p in COVER[k] if re.search(p, n)); size = np.ptp(V, 0).max(); small = V[:, 1].max() < 110 or (abs(V[:, 0]).min() > 200 and V[:, 1].max() < 900); head = V[:, 1].min() > 1440
    tr = int(np.clip(size * (6 if small or head else 3.4), 240, 1500)); kind = FASCIA if re.search('fascia(?!e_latae)|aponeur|retinac|tract', n, re.I) else MUSCLE; put(n, V, F, t if kind == MUSCLE else np.ones(len(V)), kind, min(tr, len(F)), bits); tot += min(tr, len(F))
RA = next(q for q in OUTP if q[7] == 'Rectus_abdominis_muscle')[0]; ys = np.arange(RA[:, 1].min() + 4, RA[:, 1].max() - 6, 9.0); row = []
for y in ys: b = RA[np.abs(RA[:, 1] - y) < 9]; e_ = b[np.argsort(b[:, 0])[:max(3, len(b) // 6)]]; z = np.percentile(e_[:, 2], 75); w_ = e_[:, 0].mean() + 7; row += [[x * w_, y, z - 1.2 + 1.5 * (1 - x) * 0] for x in (0, 0.34, 0.67, 1.0)]
A_ = np.array([[i * 4 + j, i * 4 + j + 1, i * 4 + j + 5, i * 4 + j, i * 4 + j + 5, i * 4 + j + 4] for i in range(len(ys) - 1) for j in range(3)]).reshape(-1, 3); OUTP.append((np.array(row), A_, np.ones(len(row)), np.zeros((len(row), 3)), FASCIA, 0, 0.5, 'Linea_alba'))
print('muscles', len(OUTP), tot)
BN = re.compile(r'^(Humerus|Ulna|Radius|Femur|Tibia|Fibula|Patella|Calcaneus|Talus|Navicular_bone|Cuboid_bone|(Medial|Intermediate|Lateral)_cuneiform_bone|(First|Second|Third|Fourth|Fifth)_metatarsal_bone|(Proximal|Middle|Distal)_phalanx_of_\w+_finger_of_(foot|hand)|(First|Second|Third|Fourth|Fifth)_metacarpal_bone|(Scaphoid|Lunate|Triquetral|Triquetrum|Pisiform|Trapezium|Trapezoid|Capitate|Hamate)(_bone)?|Clavicle|Scapula|Hip_bone|Zygomatic_bone|Maxilla|Nasal_bone|Temporal_bone|Parietal_bone|(Upper|Lower)_\w+(incisor|canine|premolar|molar)\w*|Patellar_ligament|\w*_rib|\w*costal_cartilage\w*)$', re.I)
MID = re.compile(r'^(Mandible|Frontal_bone|Occipital_bone|Sphenoid(al)?_bone|Sternum|Manubrium_of_sternum|Body_of_sternum|Xiphoid_process|Sacrum|Hyoid_bone|(Atlas|Axis)\b.*|Vertebra_[CTL]\d+)$', re.I); m0 = len(OUTP); names = []
for n, V, F, t in parts('bon', lambda n, x: (x['name'][-1] == 'l' and BN.match(n)) or MID.match(n)):
    if V[:, 0].max() < -1: continue
    size = np.ptp(V, 0).max(); hid = re.search('rib|Vertebra|Sacrum|Scapula|Hip|Occip|Pariet|Sphen|Atlas|Axis', n); put(n, V, F, t, BONE, int(np.clip(size * (1.6 if hid else 6), 120, 1000)), relax=1); names.append(n)
print('bones', len(OUTP) - m0, sorted(set(names)))

# The five nerves with their branches (kind NERVE, tone = which one), the other nerves near them, and the arteries they run with.
ZONE = {'facial': r'^Facial_nerve', 'radial': r'(?i)radial_nerve', 'median': r'(?i)median_nerve', 'ulnar': r'(?i)ulnar_nerve', 'peroneal': r'fibular_nerve'}; ORDER = list(ZONE)
OTHER = r'^(Tibial_nerve|Sciatic_nerve|Sural_nerve|Medial_sural_cutaneous_nerve|Saphenous_nerve|Musculocutaneous_nerve|Axillary_nerve|Lateral_antebrachial_cutaneous_nerve|Femoral_nerve)$'
def swell(V, F, r):
    """The same tube r mm thick: heavy smoothing pulls every ring to its middle, and the corners go out again from there."""
    _, e = graph(V, F); M = smooth(V, e, 40, 0.5); d = V - M; l = np.linalg.norm(d, axis=1)[:, None]; return M + d / np.maximum(l, 1e-4) * np.where(l > 1e-3, r, 0)
for n, V, F, t in parts('ner', lambda n, x: any(re.search(z, n) for z in ZONE.values()) or re.search(OTHER, n)):
    z = next((i for i, k in enumerate(ORDER) if re.search(ZONE[k], n)), None); thin = 'digital' in n or 'Muscular' in n or z == 0; put(n, swell(V, F, (1.0 if z == 0 else 1.25 if 'digital' in n else 1.0) if thin else 3.0 if z is not None and re.match(r'(Radial|Median|Ulnar|Common_fibular)_nerve', n) else 2.3 if z is not None else 2.0 if 'Sciatic' not in n else 4.5), F, np.zeros(len(V)), NERVE, max(200, int(len(F) * (0.20 if thin else 0.50))), relax=0, tone=(z + 1) / 8 if z is not None else 0.9); print('nerve', n, z, len(F), np.round(V.min(0)).tolist(), np.round(V.max(0)).tolist())
AR = r'^(Popliteal_artery|Anterior_tibial_artery|Posterior_tibial_artery|Fibular_artery|Femoral_artery|Brachial_artery|Axillary_artery|Radial_artery|Ulnar_artery|Deep_brachial_artery|Profunda_brachii_artery|Facial_artery|External_carotid_artery|Common_carotid_artery|Dorsalis_pedis_artery|Dorsal_artery_of_foot|Superficial_temporal_artery)$'
for n, V, F, t in parts('ves', lambda n, x: re.search(AR, n)): put(n, swell(V, F, 2.2 if re.search('Femoral|Popliteal|Axillary|Brachial|carotid', n) else 1.5 if 'Superficial_t' not in n else 1.0), F, np.zeros(len(V)), ARTERY, int(np.clip(len(F) * 0.25, 260, 900))); print('artery', n, len(F))

# Light: rays from every corner over the half sphere outside it. The mirrored half is there too. Corners of a covered zone are lit as if its cover were off.
def scene(fs):
    P, I, o = [], [], 0
    for V, F, *_ in fs:
        for s in (1, -1): P.append(V * [s, 1, 1]); I.append((F if s > 0 else F[:, ::-1]) + o); o += len(V)
    return trimesh.Trimesh(np.vstack(P), np.vstack(I), process=False)
from trimesh.ray.ray_pyembree import RayMeshIntersector
g = (1 + 5 ** 0.5) / 2; k = 40; i = np.arange(k) + 0.5; ph = np.arccos(1 - i / k); th = 2 * np.pi * i * g; DIR = np.c_[np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)]
def light(R, V, N, far=70.0):
    s = np.zeros(len(V)); a = np.where(np.abs(N[:, :1]) > 0.8, [[0, 1.0, 0]], [[1.0, 0, 0]]); X = np.cross(N, a); X /= np.linalg.norm(X, axis=1)[:, None] + 1e-9; Y = np.cross(N, X)
    for d in DIR:
        D = X * d[0] + Y * d[1] + N * d[2]; o = V + N * 0.5 + D * 0.2; h = np.zeros(len(V)); loc, ri, _ = R.intersects_location(o, D, multiple_hits=False); dist = np.linalg.norm(loc - o[ri], axis=1); h[ri] = np.exp(-dist / far * 2.2); s += h * d[2]
    return 1 - s / DIR[:, 2].sum()
# Some surfaces of the atlas face inwards. Each loose piece is turned to the side from which more of the outside is seen.
R1 = RayMeshIntersector(scene(OUTP)); nf = 0
for j, (V, F, *rest) in enumerate(OUTP):
    lab = trimesh.graph.connected_component_labels(np.vstack([F[:, [0, 1]], F[:, [1, 2]]]), len(V)); fl = lab[F[:, 0]]; F = F.copy()
    for c in np.unique(fl):
        f = fl == c; T = V[F[f]]; vol = np.einsum('ij,ij->i', T[:, 0] - T.reshape(-1, 3).mean(0), np.cross(T[:, 1] - T.reshape(-1, 3).mean(0), T[:, 2] - T.reshape(-1, 3).mean(0))).sum() / 6; ar = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1).sum() / 2
        if abs(vol) > 0.35 * ar: turn = vol < 0
        else:
            ix = rng.choice(np.flatnonzero(f), min(40, f.sum()), replace=False); Q = V[F[ix]]; ce = Q.mean(1); n_ = np.cross(Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]); n_ /= np.linalg.norm(n_, axis=1)[:, None] + 1e-9
            turn = light(R1, ce, -n_).mean() > light(R1, ce, n_).mean()
        if turn: F[f] = F[f][:, ::-1]; nf += 1
    OUTP[j] = (V, F, *rest)
print('turned', nf); R0, R1 = RayMeshIntersector(scene([q for q in OUTP if not q[5]])), RayMeshIntersector(scene(OUTP))
P, C, UV, UV2, I, NN, o = [], [], [], [], [], [], 0
for V, F, t, q, kind, bits, tone, _n in OUTP:
    m = trimesh.Trimesh(V, F, process=False); N = m.vertex_normals; _, e = graph(V, F); ao = smooth(light(R1 if bits else R0, V, N), e, 1, 0.5); L = np.zeros_like(V); d = np.zeros(len(V))
    for a, b in ((0, 1), (1, 0)): np.add.at(L, e[:, a], V[e[:, b]] - V[e[:, a]]); np.add.at(d, e[:, a], 1)
    cv = np.clip(0.5 - (L / np.maximum(d, 1)[:, None] * N).sum(1) * 0.35, 0, 1); P.append(V); NN.append(N); I.append(F + o); o += len(V); C.append(np.c_[ao, t, cv, np.full(len(V), (kind * 32 + bits) / 255)]); UV.append(np.clip(q[:, :2] / 400 + 0.5, 0, 1)); UV2.append(np.c_[np.clip(q[:, 2] / 640, 0, 1), np.full(len(V), tone)])
P, NN, I, C, UV, UV2 = (np.vstack(z) for z in (P, NN, I, C, UV, UV2)); print('all', len(P), 'corners', len(I), 'triangles', {k: sum(len(q[1]) for q in OUTP if q[4] == i) for i, k in enumerate(('muscle', 'bone', 'nerve', 'artery', 'fascia'))}); print(sorted(((len(q[1]), q[7]) for q in OUTP), reverse=True)[:14])
import struct
def glb(path, name, arr):
    J = {'asset': {'version': '2.0', 'generator': 'neuron-limbs.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0, 'name': name}], 'meshes': [{'name': name, 'primitives': [{'attributes': {}, 'indices': 0}]}], 'accessors': [], 'bufferViews': [], 'buffers': []}; B = b''
    for k, a, ct, ty, nm in arr:
        a = np.ascontiguousarray(a); acc = {'bufferView': len(J['bufferViews']), 'componentType': ct, 'count': len(a) if k != 'I' else a.size, 'type': ty}
        if nm: acc['normalized'] = True
        if k == 'POSITION': acc['min'] = a.min(0).tolist(); acc['max'] = a.max(0).tolist()
        if k == 'I': J['meshes'][0]['primitives'][0]['indices'] = len(J['accessors'])
        else: J['meshes'][0]['primitives'][0]['attributes'][k] = len(J['accessors'])
        J['accessors'].append(acc); b = a.tobytes(); b += b'\0' * (-len(b) % 4); J['bufferViews'].append({'buffer': 0, 'byteOffset': len(B), 'byteLength': len(b), 'target': 34963 if k == 'I' else 34962}); B += b
    J['buffers'].append({'byteLength': len(B)}); j = json.dumps(J).encode(); j += b' ' * (-len(j) % 4); open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(B)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(B), 0x004E4942) + B)
glb(OUT, 'limbs', [('I', I.astype('<u4').ravel(), 5125, 'SCALAR', 0), ('POSITION', P.astype('<f4'), 5126, 'VEC3', 0), ('NORMAL', NN.astype('<f4'), 5126, 'VEC3', 0), ('COLOR_0', np.clip(np.round(C * 255), 0, 255).astype('u1'), 5121, 'VEC4', 1), ('TEXCOORD_0', np.round(UV * 65535).astype('<u2'), 5123, 'VEC2', 1), ('TEXCOORD_1', np.round(UV2 * 65535).astype('<u2'), 5123, 'VEC2', 1)])
