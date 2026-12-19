"""AnatoMotion: build the right upper limb pack (bones, 50 muscles, arteries, rig) for anatomotion.mjs.

Sources (both CC BY 4.0, BodyParts3D 4.0 by DBCLS), unpacked from npm:
  SOMA = @somakine/bodyparts3d-musculoskeletal 0.2.0  public/assets/bodyparts3d/   (higher detail, mm, Z up)
  DAG  = @dagno/anatomy-model 0.1.2                    model/                       (metres, Y up = the app frame)
One muscle has no BodyParts3D mesh (latissimus dorsi): it comes from the app's own Z-Anatomy chunks
(atlas/3d za-*, CC BY-SA 4.0), shifted by the measured Z-Anatomy -> BodyParts3D humerus offset.
Palmaris brevis has no mesh in either set; the app shows it on the card only.

Frame: metres, x = patient LEFT, y = superior, z = anterior (the RadioAnatome 3D frame). Right arm at -x.

Usage:
  npm pack @somakine/bodyparts3d-musculoskeletal@0.2.0 @dagno/anatomy-model@0.1.2  (untar each)
  SOMA=<dir>/package/public/assets/bodyparts3d/ DAG=<dir>/package/model/ python3 atlas-pipeline/anatomotion_build.py --write
Writes anatomotion/upper-limb.json (manifest) and anatomotion/upper-limb.<sha8>.bin.gz (geometry).
The bin name is content-hashed: never upload different bytes under an existing name.
"""
import gzip, hashlib, json, os, struct, sys
import numpy as np
from scipy.spatial import cKDTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOMA = os.environ.get('SOMA', '/tmp/dl/somakine/package/public/assets/bodyparts3d/')
DAG = os.environ.get('DAG', '/tmp/dl/dagno/package/model/')
OUT = os.path.join(ROOT, 'anatomotion')
WRITE = '--write' in sys.argv

# ---------------------------------------------------------------- loaders
def glb(path):
    b = open(path, 'rb').read()
    _, _, ln = struct.unpack('<III', b[:12]); off = 12; ch = []
    while off < ln:
        cl, ct = struct.unpack('<II', b[off:off + 8]); ch.append(b[off + 8:off + 8 + cl]); off += 8 + cl
    return json.loads(ch[0]), ch[1]

SOMA_INDEX = {}
for f in sorted(os.listdir(SOMA)):
    if f.endswith('.glb'):
        j, _ = glb(SOMA + f)
        for n in j['nodes']:
            if n.get('name', '').startswith('isa:'):
                SOMA_INDEX.setdefault(n['name'][4:], f)
_glb = {}
def soma_raw(fj):
    f = SOMA_INDEX[fj]
    if f not in _glb: _glb[f] = glb(SOMA + f)
    j, bin_ = _glb[f]
    node = next(n for n in j['nodes'] if n.get('name') == 'isa:' + fj)
    mn = j['nodes'][node['children'][0]] if 'mesh' not in node else node
    prim = j['meshes'][mn['mesh']]['primitives'][0]
    def acc(i, dt, k):
        a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
        o = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        r = np.frombuffer(bin_, dtype=dt, count=a['count'] * k, offset=o)
        return r.reshape(-1, k) if k > 1 else r
    pos = acc(prim['attributes']['POSITION'], '<f4', 3).astype(np.float64)
    ia = j['accessors'][prim['indices']]
    idx = acc(prim['indices'], {5123: '<u2', 5125: '<u4'}[ia['componentType']], 1).astype(np.int64)
    return pos, idx.reshape(-1, 3)

ATL = json.load(open(DAG + 'atlas.json'))
DPARTS = {p['id']: p for p in ATL['parts']}
_ch = {}
def dag(fj):
    p = DPARTS[fj]
    if p['chunk'] not in _ch: _ch[p['chunk']] = gzip.open(DAG + ATL['chunks'][p['chunk']]['gzip']).read()
    b = _ch[p['chunk']]; n = p['vertexCount']
    pos = np.frombuffer(b, '<f4', n * 3, p['positions']).reshape(-1, 3).astype(np.float64)
    idx = np.frombuffer(b, '<u4', p['indexCount'], p['indices']).astype(np.int64).reshape(-1, 3)
    return pos, idx

def s2d_raw(p): return np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1) / 1000.0
_hp, _ = soma_raw('FJ3368')
_db = np.array(DPARTS['FJ3368']['bounds']); _r = s2d_raw(_hp)
S_OFF = ((_db[0] - _r.min(0)) + (_db[1] - _r.max(0))) / 2

def name_of(fj): return DPARTS[fj]['name'] if fj in DPARTS else fj

def load(fj):
    """Highest-detail copy of a BodyParts3D part, in the app frame."""
    if fj in SOMA_INDEX:
        p, t = soma_raw(fj); return s2d_raw(p) + S_OFF, t
    return dag(fj)

# Z-Anatomy part from the app's own atlas chunks (latissimus dorsi only).
def za_part(pid_name):
    man = json.load(open(os.path.join(ROOT, 'atlas/3d/manifest.json')))
    idx = next(i for i, p in enumerate(man['parts']) if p[0] == pid_name)
    P, T, o = [], [], 0
    for c in man['chunks']:
        if not c['id'].startswith('za-'): continue
        raw = gzip.open(os.path.join(ROOT, c['url'].lstrip('/'))).read()
        pid = np.frombuffer(raw, '<u2', c['v'], c['pid'])
        if not (pid == idx).any(): continue
        pos = np.frombuffer(raw, '<f4', c['v'] * 3, c['pos']).reshape(-1, 3).astype(np.float64)
        tri = np.frombuffer(raw, '<u4', c['i'], c['idx']).astype(np.int64).reshape(-1, 3)
        tri = tri[pid[tri[:, 0]] == idx]
        used = np.unique(tri); remap = -np.ones(len(pos), np.int64); remap[used] = np.arange(len(used))
        P.append(pos[used]); T.append(remap[tri] + o); o += len(used)
    return np.concatenate(P), np.concatenate(T), man

# ---------------------------------------------------------------- mesh utils
def weld(pos, tri, eps=1e-6):
    key = np.round(pos / eps).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    t = inv.reshape(-1)[tri]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    used = np.unique(t); remap = -np.ones(len(first), np.int64); remap[used] = np.arange(len(used))
    return pos[first][used], remap[t]

def edges(tri):
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    return np.unique(np.concatenate([e, e[:, ::-1]]), axis=0)

def subdivide(pos, tri):
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); e.sort(1)
    ue, inv = np.unique(e, axis=0, return_inverse=True); inv = inv.reshape(-1)
    n = len(pos); mid = (pos[ue[:, 0]] + pos[ue[:, 1]]) / 2
    m = inv.reshape(3, -1).T + n
    a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]; ab, bc, ca = m[:, 0], m[:, 1], m[:, 2]
    nt = np.concatenate([np.stack([a, ab, ca], 1), np.stack([ab, b, bc], 1), np.stack([ca, bc, c], 1), np.stack([ab, bc, ca], 1)])
    return np.concatenate([pos, mid]), nt

def taubin(pos, tri, it=6, lam=0.5, mu=-0.53):
    e = edges(tri); deg = np.bincount(e[:, 0], minlength=len(pos)).astype(np.float64)[:, None]
    p = pos.copy()
    for _ in range(it):
        for f in (lam, mu):
            s = np.zeros_like(p); np.add.at(s, e[:, 0], p[e[:, 1]])
            p = p + f * (s / np.maximum(deg, 1) - p)
    return p

def prep(pos, tri, target=6000):
    """Weld, then subdivide + Taubin-smooth coarse meshes so they read smooth on a phone (~target tris)."""
    pos, tri = weld(pos, tri)
    sub = 0
    while len(tri) * 4 <= target * 2.2 and sub < 2:
        pos, tri = subdivide(pos, tri); sub += 1
    if sub: pos = taubin(pos, tri, it=4 + 2 * sub)
    return pos, tri

def merge(lst):
    P, T, o = [], [], 0
    for p, t in lst: P.append(p); T.append(t + o); o += len(p)
    return np.concatenate(P), np.concatenate(T)

def pca_ends(pos, frac=0.15):
    c = pos.mean(0); _, _, vt = np.linalg.svd(pos - c, full_matrices=False); ax = vt[0]
    d = (pos - c) @ ax; span = d.max() - d.min()
    return pos[d > d.max() - span * frac].mean(0), pos[d < d.min() + span * frac].mean(0), ax

def sphere_fit(p):
    A = np.c_[2 * p, np.ones(len(p))]; f = (p ** 2).sum(1)
    c, *_ = np.linalg.lstsq(A, f, rcond=None); return c[:3], float(np.sqrt(c[3] + (c[:3] ** 2).sum()))

def mind(a, b):
    """min distance from every point of a to the point set b"""
    if len(b) == 0: return np.full(len(a), np.inf)
    return cKDTree(b).query(a)[0]

def ends(pos, ref):
    """(proximal, distal) ends of a long bone: proximal = the end nearer `ref`"""
    a, b, _ = pca_ends(pos)
    return (a, b) if np.linalg.norm(a - ref) < np.linalg.norm(b - ref) else (b, a)

def unit(v): v = np.asarray(v, float); return v / np.linalg.norm(v)

# ---------------------------------------------------------------- skeleton
# seg: rigid body the bone rides on. 0 trunk, 1 shoulder girdle, 2 humerus, 3 ulna, 4 radius, 5 hand,
# 6-8 thumb (metacarpal, proximal, distal), 9-20 fingers 2-5 (proximal, middle, distal).
SEGS = ['trunk', 'girdle', 'humerus', 'ulna', 'radius', 'hand', 'mc1', 'th_p', 'th_d',
        'f2_p', 'f2_m', 'f2_d', 'f3_p', 'f3_m', 'f3_d', 'f4_p', 'f4_m', 'f4_d', 'f5_p', 'f5_m', 'f5_d']
PARENT = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 5, 9, 10, 5, 12, 13, 5, 15, 16, 5, 18, 19]
SEG = {s: i for i, s in enumerate(SEGS)}

BONES = [  # key, FJ, seg, label (shown on tap), context?
    ('occipital', 'FJ3309', 'trunk', 'Occipital bone', 1), ('atlas', 'FJ3176', 'trunk', 'Atlas (C1)', 1), ('axis', 'FJ3177', 'trunk', 'Axis (C2)', 1),
    ('c3', 'FJ3161', 'trunk', 'C3 vertebra', 1), ('c4', 'FJ3164', 'trunk', 'C4 vertebra', 1), ('c5', 'FJ3167', 'trunk', 'C5 vertebra', 1),
    ('c6', 'FJ3170', 'trunk', 'C6 vertebra', 1), ('c7', 'FJ3172', 'trunk', 'C7 vertebra', 1),
    ('t1', 'FJ3158', 'trunk', 'T1 vertebra', 1), ('t2', 'FJ3160', 'trunk', 'T2 vertebra', 1), ('t3', 'FJ3163', 'trunk', 'T3 vertebra', 1),
    ('t4', 'FJ3166', 'trunk', 'T4 vertebra', 1), ('t5', 'FJ3169', 'trunk', 'T5 vertebra', 1), ('t6', 'FJ3171', 'trunk', 'T6 vertebra', 1),
    ('t7', 'FJ3173', 'trunk', 'T7 vertebra', 1), ('t8', 'FJ3174', 'trunk', 'T8 vertebra', 1), ('t9', 'FJ3175', 'trunk', 'T9 vertebra', 1),
    ('t10', 'FJ3154', 'trunk', 'T10 vertebra', 1), ('t11', 'FJ3155', 'trunk', 'T11 vertebra', 1), ('t12', 'FJ3156', 'trunk', 'T12 vertebra', 1),
    ('l1', 'FJ3157', 'trunk', 'L1 vertebra', 1), ('l2', 'FJ3159', 'trunk', 'L2 vertebra', 1), ('l3', 'FJ3162', 'trunk', 'L3 vertebra', 1),
    ('l4', 'FJ3165', 'trunk', 'L4 vertebra', 1), ('l5', 'FJ3168', 'trunk', 'L5 vertebra', 1), ('hip', 'FJ3152', 'trunk', 'Hip bone', 1),
    ('manubrium', 'FJ3290', 'trunk', 'Manubrium of sternum', 1), ('sternum', 'FJ3178', 'trunk', 'Body of sternum', 1), ('xiphoid', 'FJ3153', 'trunk', 'Xiphoid process', 1),
    ('rib1', 'FJ3334', 'trunk', '1st rib', 1), ('rib2', 'FJ3336', 'trunk', '2nd rib', 1), ('rib3', 'FJ3338', 'trunk', '3rd rib', 1), ('rib4', 'FJ3340', 'trunk', '4th rib', 1),
    ('rib5', 'FJ3342', 'trunk', '5th rib', 1), ('rib6', 'FJ3344', 'trunk', '6th rib', 1), ('rib7', 'FJ3346', 'trunk', '7th rib', 1), ('rib8', 'FJ3347', 'trunk', '8th rib', 1),
    ('rib9', 'FJ3348', 'trunk', '9th rib', 1), ('rib10', 'FJ3330', 'trunk', '10th rib', 1), ('rib11', 'FJ3331', 'trunk', '11th rib', 1), ('rib12', 'FJ3332', 'trunk', '12th rib', 1),
    ('cc1', 'FJ3333', 'trunk', '1st costal cartilage', 1), ('cc2', 'FJ3335', 'trunk', '2nd costal cartilage', 1), ('cc3', 'FJ3337', 'trunk', '3rd costal cartilage', 1),
    ('cc4', 'FJ3339', 'trunk', '4th costal cartilage', 1), ('cc5', 'FJ3341', 'trunk', '5th costal cartilage', 1), ('cc6', 'FJ3343', 'trunk', '6th costal cartilage', 1),
    ('cc7', 'FJ3345', 'trunk', '7th costal cartilage', 1),
    ('clavicle', 'FJ3362', 'girdle', 'Clavicle', 0), ('scapula', 'FJ3384', 'girdle', 'Scapula', 0),
    ('humerus', 'FJ3368', 'humerus', 'Humerus', 0), ('ulna', 'FJ3391', 'ulna', 'Ulna', 0), ('radius', 'FJ3349', 'radius', 'Radius', 0),
    ('scaphoid', 'FJ3383', 'hand', 'Scaphoid', 0), ('lunate', 'FJ3374', 'hand', 'Lunate', 0), ('triquetral', 'FJ3390', 'hand', 'Triquetral', 0),
    ('pisiform', 'FJ3382', 'hand', 'Pisiform', 0), ('trapezium', 'FJ3388', 'hand', 'Trapezium', 0), ('trapezoid', 'FJ3389', 'hand', 'Trapezoid', 0),
    ('capitate', 'FJ3361', 'hand', 'Capitate', 0), ('hamate', 'FJ3367', 'hand', 'Hamate', 0),
    ('mc2', 'FJ3352', 'hand', '2nd metacarpal', 0), ('mc3', 'FJ3354', 'hand', '3rd metacarpal', 0), ('mc4', 'FJ3356', 'hand', '4th metacarpal', 0), ('mc5', 'FJ3358', 'hand', '5th metacarpal', 0),
    ('mc1', 'FJ3350', 'mc1', '1st metacarpal', 0), ('th_p', 'FJ3327', 'th_p', 'Proximal phalanx of thumb', 0), ('th_d', 'FJ3198', 'th_d', 'Distal phalanx of thumb', 0),
    ('f2_p', 'FJ3322', 'f2_p', 'Proximal phalanx of index finger', 0), ('f2_m', 'FJ3303', 'f2_m', 'Middle phalanx of index finger', 0), ('f2_d', 'FJ3193', 'f2_d', 'Distal phalanx of index finger', 0),
    ('f3_p', 'FJ3325', 'f3_p', 'Proximal phalanx of middle finger', 0), ('f3_m', 'FJ3306', 'f3_m', 'Middle phalanx of middle finger', 0), ('f3_d', 'FJ3196', 'f3_d', 'Distal phalanx of middle finger', 0),
    ('f4_p', 'FJ3326', 'f4_p', 'Proximal phalanx of ring finger', 0), ('f4_m', 'FJ3292', 'f4_m', 'Middle phalanx of ring finger', 0), ('f4_d', 'FJ3197', 'f4_d', 'Distal phalanx of ring finger', 0),
    ('f5_p', 'FJ3323', 'f5_p', 'Proximal phalanx of little finger', 0), ('f5_m', 'FJ3304', 'f5_m', 'Middle phalanx of little finger', 0), ('f5_d', 'FJ3194', 'f5_d', 'Distal phalanx of little finger', 0),
]
BONE = {}
for key, fj, seg, label, ctx in BONES:
    p, t = dag(fj) if ctx else load(fj)                                            # ghosted context: the lighter copy
    p, t = prep(p, t, 0 if ctx else (7000 if seg in ('girdle', 'humerus', 'ulna', 'radius') else 2800))
    BONE[key] = dict(key=key, fj=fj, seg=SEG[seg], label=label, ctx=ctx, pos=p, tri=t)

# bone groups the muscle table refers to (dataset mesh_hints, mapped to our bones)
GROUP = {
    'ribs': ['rib%d' % i for i in range(1, 11)] + ['cc%d' % i for i in range(1, 8)],
    'sternum': ['manubrium', 'sternum', 'xiphoid'], 'cervical_spine': ['atlas', 'axis', 'c3', 'c4', 'c5', 'c6', 'c7'],
    'thoracic_spine': ['t%d' % i for i in range(1, 13)], 'lumbar_spine': ['l1', 'l2', 'l3', 'l4', 'l5'], 'pelvis': ['hip'],
    'metacarpals': ['mc1', 'mc2', 'mc3', 'mc4', 'mc5'],
    'middle_phalanges': ['f2_m', 'f3_m', 'f4_m', 'f5_m'], 'distal_phalanges': ['f2_d', 'f3_d', 'f4_d', 'f5_d'],
    'finger_phalanges': ['f%d_%s' % (i, s) for i in range(2, 6) for s in 'pmd'],
    'proximal_phalanges': ['f2_p', 'f3_p', 'f4_p', 'f5_p'],
    'index_phalanges': ['f2_p', 'f2_m', 'f2_d'], 'little_phalanges': ['f5_p', 'f5_m', 'f5_d'],
}
def bones_of(names):
    out = []
    for n in names: out += GROUP.get(n, [n])
    return out

# ---------------------------------------------------------------- joints (pivots + axes in the rest frame)
X, Y, Z = np.eye(3)
def lm(key): return BONE[key]['pos']
def orient(axis, pivot, test, want):
    """Flip axis so a small positive rotation about it moves `test` along `want`."""
    axis = unit(axis); r = np.asarray(test) - pivot
    return axis if np.dot(np.cross(axis, r), want) >= 0 else -axis

J = {}
cl = lm('clavicle'); sc = cl[cl[:, 0] > cl[:, 0].max() - 0.008].mean(0)          # medial end (towards midline +x)
ac = cl[cl[:, 0] < cl[:, 0].min() + 0.008].mean(0)
sca = lm('scapula'); inf_angle = sca[sca[:, 1] < sca[:, 1].min() + 0.006].mean(0)
H = lm('humerus'); top = H[H[:, 1] > H[:, 1].max() - 0.04]
head = top[top[:, 0] > np.median(top[:, 0])]                                      # medial half of the top = the head
gh, gh_r = sphere_fit(head)
# elbow (same method as the approved preview)
dist = H[H[:, 1] < H[:, 1].min() + 0.020]; xm = np.median(dist[:, 0])
lat = dist[dist[:, 0] < xm]; med = dist[dist[:, 0] >= xm]
c_l, _ = sphere_fit(lat[lat[:, 1] < lat[:, 1].min() + 0.012]); c_m, _ = sphere_fit(med[med[:, 1] < med[:, 1].min() + 0.012])
elbow = (c_l + c_m) / 2
R = lm('radius'); U = lm('ulna')
rhead = R[R[:, 1] > R[:, 1].max() - 0.008].mean(0); uhead = U[U[:, 1] < U[:, 1].min() + 0.012].mean(0)
r_dist = R[R[:, 1] < R[:, 1].min() + 0.012].mean(0)
wrist = (r_dist + lm('lunate').mean(0) + lm('capitate').mean(0)) / 3
mc3_head = ends(lm('mc3'), lm('capitate').mean(0))[1]
J['sc'] = dict(seg='girdle', pivot=sc, dofs={
    'elev': orient(Z, sc, ac, Y), 'prot': orient(Y, sc, ac, Z)})
J['ac'] = dict(seg='girdle', pivot=ac, dofs={'uprot': orient(Z, ac, inf_angle, -X)})
J['gh'] = dict(seg='humerus', pivot=gh, dofs={
    'flex': orient(X, gh, elbow, Z), 'abd': orient(Z, gh, elbow, -X),
    'lrot': orient(elbow - gh, gh, elbow + 0.05 * Z, -X)})
J['elbow'] = dict(seg='ulna', pivot=elbow, dofs={'flex': orient(c_m - c_l, elbow, wrist, Z)})
J['rui'] = dict(seg='radius', pivot=rhead, dofs={'pron': orient(uhead - rhead, rhead, r_dist, Z)})
fa = unit(elbow - wrist)                                                           # forearm axis, distal -> proximal
wf = unit(np.cross(fa, Z)); wf = wf - fa * np.dot(wf, fa)
J['wrist'] = dict(seg='hand', pivot=wrist, dofs={
    'flex': orient(wf, wrist, mc3_head, Z), 'uldev': orient(np.cross(fa, wf), wrist, mc3_head, X)})
for f in (2, 3, 4, 5):
    mcP, mcD = ends(lm('mc%d' % f), wrist); pP, pD = ends(lm('f%d_p' % f), wrist)
    mP, mD = ends(lm('f%d_m' % f), wrist); dP, dD = ends(lm('f%d_d' % f), wrist)
    mcp = (mcD + pP) / 2; pip = (pD + mP) / 2; dip = (mD + dP) / 2; tip = dD
    d = unit(tip - mcp); ax = unit(np.cross(d, Z))
    mid_line = unit(ends(lm('f3_d'), wrist)[1] - wrist)
    side = np.cross(mid_line, Z)                                                  # palm plane, across the hand
    spread = side * np.sign(np.dot(mcp - (ends(lm('mc3'), wrist)[1]), side) or (1 if f < 3 else -1))
    J['mcp%d' % f] = dict(seg='f%d_p' % f, pivot=mcp, dofs={'flex': orient(ax, mcp, tip, -Z if False else Z), 'abd': orient(Z, mcp, tip, spread)})
    J['pip%d' % f] = dict(seg='f%d_m' % f, pivot=pip, dofs={'flex': orient(ax, pip, tip, Z)})
    J['dip%d' % f] = dict(seg='f%d_d' % f, pivot=dip, dofs={'flex': orient(ax, dip, tip, Z)})
m1p, m1d = ends(lm('mc1'), wrist); thp_p, thp_d = ends(lm('th_p'), wrist); thd_p, thd_d = ends(lm('th_d'), wrist)
cmc = m1p; tmcp = (m1d + thp_p) / 2; tip_ = (thp_d + thd_p) / 2
mdir = unit(thd_d - cmc); palm_c = (lm('capitate').mean(0) + ends(lm('mc3'), wrist)[1]) / 2
toward_palm = unit(palm_c - thd_d)
J['cmc'] = dict(seg='mc1', pivot=cmc, dofs={'flex': orient(np.cross(mdir, toward_palm), cmc, thd_d, toward_palm),
                                            'abd': orient(np.cross(mdir, Z), cmc, thd_d, Z)})
J['tmcp'] = dict(seg='th_p', pivot=tmcp, dofs={'flex': orient(np.cross(mdir, toward_palm), tmcp, thd_d, toward_palm)})
J['tip'] = dict(seg='th_d', pivot=tip_, dofs={'flex': orient(np.cross(mdir, toward_palm), tip_, thd_d, toward_palm)})

# ---------------------------------------------------------------- muscles
# id (= dataset id), meshes (BodyParts3D FJ, picked by position: right side is x < 0), origin bones, insertion bones.
MUSCLES = [
    ('pectoralis_major', ['FJ1447', 'FJ1464', 'FJ1446'], ['clavicle', 'sternum', 'ribs'], ['humerus']),
    ('pectoralis_minor', ['FJ1456'], ['rib3', 'rib4', 'rib5'], ['scapula']),
    ('subclavius', ['FJ1460'], ['rib1', 'cc1'], ['clavicle']),
    ('serratus_anterior', ['FJ1459'], ['ribs'], ['scapula']),
    ('trapezius', ['FJ1521', 'FJ1554', 'FJ1520'], ['occipital', 'cervical_spine', 'thoracic_spine'], ['clavicle', 'scapula']),
    ('latissimus_dorsi', ['ZA:ZA_Latissimus_dorsi_muscle_r'], ['thoracic_spine', 'lumbar_spine', 'pelvis', 'rib9', 'rib10', 'rib11', 'rib12'], ['humerus']),
    ('levator_scapulae', ['FJ1532'], ['cervical_spine'], ['scapula']),
    ('rhomboid_major', ['FJ1536'], ['thoracic_spine'], ['scapula']),
    ('rhomboid_minor', ['FJ1537'], ['cervical_spine', 'thoracic_spine'], ['scapula']),
    ('deltoid', ['FJ1468', 'FJ1467', 'FJ1513'], ['clavicle', 'scapula'], ['humerus']),
    ('supraspinatus', ['FJ1506'], ['scapula'], ['humerus']),
    ('infraspinatus', ['FJ1500'], ['scapula'], ['humerus']),
    ('teres_minor', ['FJ1508'], ['scapula'], ['humerus']),
    ('subscapularis', ['FJ1504'], ['scapula'], ['humerus']),
    ('teres_major', ['FJ1507'], ['scapula'], ['humerus']),
    ('biceps_brachii', ['FJ1478', 'FJ1512'], ['scapula'], ['radius']),
    ('coracobrachialis', ['FJ1488'], ['scapula'], ['humerus']),
    ('brachialis', ['FJ1486'], ['humerus'], ['ulna']),
    ('triceps_brachii', ['FJ1479', 'FJ1477', 'FJ1480'], ['scapula', 'humerus'], ['ulna']),
    ('anconeus', ['FJ1485'], ['humerus'], ['ulna']),
    ('pronator_teres', ['FJ1474', 'FJ1516'], ['humerus', 'ulna'], ['radius']),
    ('flexor_carpi_radialis', ['FJ1496'], ['humerus'], ['mc2', 'mc3']),
    ('palmaris_longus', ['FJ1502'], ['humerus'], ['hand_soft']),
    ('flexor_carpi_ulnaris', ['FJ1473', 'FJ1518'], ['humerus', 'ulna'], ['pisiform', 'hamate', 'mc5']),
    ('flexor_digitorum_superficialis', ['FJ1475', 'FJ1499'], ['humerus', 'ulna', 'radius'], ['middle_phalanges']),
    ('flexor_digitorum_profundus', ['FJ1497'], ['ulna'], ['distal_phalanges']),
    ('flexor_pollicis_longus', ['FJ1498'], ['radius'], ['th_d']),
    ('pronator_quadratus', ['FJ1503'], ['ulna'], ['radius']),
    ('brachioradialis', ['FJ1487'], ['humerus'], ['radius']),
    ('extensor_carpi_radialis_longus', ['FJ1490'], ['humerus'], ['mc2']),
    ('extensor_carpi_radialis_brevis', ['FJ1489'], ['humerus'], ['mc3']),
    ('extensor_digitorum', ['FJ1492'], ['humerus'], ['finger_phalanges']),
    ('extensor_digiti_minimi', ['FJ1491'], ['humerus'], ['little_phalanges']),
    ('extensor_carpi_ulnaris', ['FJ1472', 'FJ1517'], ['humerus', 'ulna'], ['mc5']),
    ('supinator', ['FJ1505'], ['humerus', 'ulna'], ['radius']),
    ('abductor_pollicis_longus', ['FJ1484'], ['ulna', 'radius'], ['mc1']),
    ('extensor_pollicis_brevis', ['FJ1494'], ['radius'], ['th_p']),
    ('extensor_pollicis_longus', ['FJ1495'], ['ulna'], ['th_d']),
    ('extensor_indicis', ['FJ1493'], ['ulna'], ['index_phalanges']),
    ('abductor_pollicis_brevis', ['FJ1483'], ['scaphoid', 'trapezium'], ['th_p']),
    ('flexor_pollicis_brevis', ['FJ1514', 'FJ1469', 'FJ1469M'], ['trapezium', 'trapezoid', 'capitate'], ['th_p']),
    ('opponens_pollicis', ['FJ1501'], ['trapezium'], ['mc1']),
    ('adductor_pollicis', ['FJ1481', 'FJ1515'], ['mc2', 'mc3', 'capitate'], ['th_p']),
    ('palmaris_brevis', [], [], []),
    ('abductor_digiti_minimi', ['FJ1466'], ['pisiform'], ['f5_p']),
    ('flexor_digiti_minimi_brevis', ['FJ1470'], ['hamate'], ['f5_p']),
    ('opponens_digiti_minimi', ['FJ1482'], ['hamate'], ['mc5']),
    ('lumbricals', ['FJ1510'], ['hand_soft'], ['finger_phalanges']),
    ('palmar_interossei', ['FJ1511'], ['mc2', 'mc4', 'mc5'], ['proximal_phalanges']),
    ('dorsal_interossei', ['FJ1509'], ['metacarpals'], ['proximal_phalanges']),
]
GROUP['hand_soft'] = ['mc2', 'mc3', 'mc4', 'mc5', 'capitate', 'hamate', 'trapezium']   # soft-tissue ends: nearest hand bones

def path_segs(a, b):
    """segments on the tree path from a to b (inclusive)"""
    def up(s):
        out = [s]
        while PARENT[s] >= 0: s = PARENT[s]; out.append(s)
        return out
    ua, ub = up(a), up(b); common = next(s for s in ua if s in ub)
    return ua[:ua.index(common) + 1] + ub[:ub.index(common)][::-1]

ZA_MAN = None
def muscle_mesh(fjs):
    global ZA_MAN
    parts = []
    for fj in fjs:
        if fj.startswith('ZA:'):
            p, t, man = za_part(fj[3:]); ZA_MAN = man
            # Z-Anatomy sits ~1 cm off BodyParts3D around the shoulder: shift by the measured humerus offset
            zh, zt, _ = za_part('ZA_Humerus_r')
            off = BONE['humerus']['pos'].mean(0) - weld(zh, zt)[0].mean(0)
            parts.append(prep(p + off, t, 9000)); continue
        if fj not in DPARTS and fj not in SOMA_INDEX: continue
        p, t = load(fj)
        if p[:, 0].mean() > 0: continue                                            # left side by position: skip
        parts.append(prep(p, t, 4500))
    return merge(parts) if parts else (None, None)

bone_all = {k: b['pos'] for k, b in BONE.items()}
def bone_points(keys):
    return np.concatenate([bone_all[k] for k in keys]) if keys else np.zeros((0, 3))

def smooth_weights(W, tri, it=12):
    e = edges(tri); deg = np.bincount(e[:, 0], minlength=len(W)).astype(np.float64)[:, None]
    for _ in range(it):
        s = np.zeros_like(W); np.add.at(s, e[:, 0], W[e[:, 1]])
        W = 0.5 * W + 0.5 * s / np.maximum(deg, 1)
    return W

def skin(pos, tri, o_keys, i_keys, O, I, distal_multi):
    """4-influence weights over the segments on the path origin -> insertion."""
    o_seg = sorted({BONE[k]['seg'] for k in o_keys}); i_seg = sorted({BONE[k]['seg'] for k in i_keys})
    chain = []
    for a in o_seg:
        for b in i_seg:
            for s in path_segs(a, b):
                if s not in chain: chain.append(s)
    if not chain: chain = o_seg or [0]
    seg_pts = {}
    for s in chain:
        keys = [k for k, b in BONE.items() if b['seg'] == s and (not b['ctx'] or s == 0)]
        if s == 0: keys = [k for k in keys if k in o_keys] or keys
        seg_pts[s] = bone_points(keys)
    D = np.stack([mind(pos, seg_pts[s]) for s in chain], 1)                       # n x len(chain)
    L = np.linalg.norm(I - O) or 1e-6
    t = np.clip(((pos - O) @ (I - O)) / (L * L), -0.5, 1.5)
    W = np.exp(-(D - D.min(1, keepdims=True)) / 0.006)
    # origin end rides on the origin segment(s); a single-insertion muscle's far end on its insertion segment
    for s_i, s in enumerate(chain):
        if s in o_seg: W[:, s_i] += 4 * (1 - np.clip(t / 0.12, 0, 1)) ** 2
        if s in i_seg and not distal_multi: W[:, s_i] += 4 * np.clip((t - 0.88) / 0.12, 0, 1) ** 2
    W = smooth_weights(W / W.sum(1, keepdims=True), tri)
    # always 4 influences per vertex (8 bytes: 4 segment ids, 4 weights); a chain shorter than 4 is padded with
    # zero-weight slots on its first segment, so the interleaved skin buffer keeps its 8-byte stride
    pad = max(0, 4 - W.shape[1])
    Wp = np.pad(W, ((0, 0), (0, pad))); cp = np.array(chain + [chain[0]] * pad)
    order = np.argsort(-Wp, 1, kind='stable')[:, :4]
    idx = np.take(cp, order)
    w = np.take_along_axis(Wp, order, 1)
    w = w / w.sum(1, keepdims=True)
    q = np.round(w * 255).astype(np.int32); q[:, 0] += 255 - q.sum(1)
    return idx.astype(np.uint8), np.clip(q, 0, 255).astype(np.uint8), chain, t

def attach_ends(pos, keys, other_end):
    """centroid of the muscle surface touching these bones (falls back to the PCA end nearest them)"""
    bp = bone_points(keys); d = mind(pos, bp)
    near = pos[d < max(0.004, np.percentile(d, 3))]
    return near.mean(0) if len(near) else pos[np.argmin(d)]

def contact_list(bkeys, mpos, mtri, near=0.0025, far=0.008):
    """bone vertices touching the muscle -> (bone key, vertex index, weight 0..255).
    BodyParts3D tendons often stop a few mm short of the bone, so the band follows the closest approach."""
    out = []
    for k in bkeys:
        bp = bone_all[k]; d = mind(bp, mpos)
        n0, f0 = max(near, d.min() + 0.002), max(far, d.min() + 0.007)
        w = np.clip(1 - (d - n0) / (f0 - n0), 0, 1)
        sel = np.where(w > 0.04)[0]
        out.append((k, sel, np.round(w[sel] * 255).astype(np.uint8)))
    return out

MUS = {}
for mid, fjs, okey, ikey in MUSCLES:
    pos, tri = muscle_mesh(fjs)
    if pos is None:
        MUS[mid] = None; print('%-32s no mesh (card only)' % mid); continue
    o_keys, i_keys = bones_of(okey), bones_of(ikey)
    O = attach_ends(pos, o_keys, None); I = attach_ends(pos, i_keys, None)
    distal_multi = len({BONE[k]['seg'] for k in i_keys}) > 1
    sidx, sw, chain, t = skin(pos, tri, o_keys, i_keys, O, I, distal_multi)
    # attachment glow: split the muscle into its origin third and insertion third
    om = t < 0.35; im = t > 0.65
    if om.sum() < 30: om = t < np.percentile(t, 25)
    if im.sum() < 30: im = t > np.percentile(t, 75)
    glow_o = contact_list(o_keys, pos[om], None)
    glow_i = contact_list(i_keys, pos[im], None)
    MUS[mid] = dict(pos=pos, tri=tri, O=O, I=I, sidx=sidx, sw=sw, chain=chain, okeys=o_keys, ikeys=i_keys,
                    o_seg=sorted({BONE[k]['seg'] for k in o_keys}), i_seg=sorted({BONE[k]['seg'] for k in i_keys}),
                    glow_o=glow_o, glow_i=glow_i, fjs=fjs)
    print('%-32s verts %6d tris %6d chain %s O-I %.3f m  glow O %d I %d' % (
        mid, len(pos), len(tri), [SEGS[s] for s in chain], np.linalg.norm(I - O),
        sum(len(g[1]) for g in glow_o), sum(len(g[1]) for g in glow_i)))

# ---------------------------------------------------------------- arteries (skinned like a muscle along the limb)
ART = [('FJ3579', 'Subclavian artery'), ('FJ2268', 'Axillary artery'), ('FJ2271', 'Brachial artery'), ('FJ2277', 'Deep brachial artery'),
       ('FJ2294', 'Radial artery'), ('FJ2310', 'Ulnar artery'), ('FJ2275', 'Common interosseous artery'), ('FJ2266', 'Anterior interosseous artery'),
       ('FJ2279', 'Deep palmar arch'), ('FJ2264', 'Anterior circumflex humeral artery'), ('FJ2291', 'Posterior circumflex humeral artery'),
       ('FJ2343', 'Common palmar digital artery'), ('FJ2344', 'Common palmar digital artery'), ('FJ2345', 'Common palmar digital artery'), ('FJ2370', 'Common palmar digital artery')]
ap, at = merge([prep(*dag(fj), 3000) for fj, _ in ART])
limb_keys = ['clavicle', 'scapula', 'humerus', 'ulna', 'radius', 'scaphoid', 'lunate', 'capitate', 'hamate', 'trapezium', 'mc1', 'mc2', 'mc3', 'mc4', 'mc5',
             'f2_p', 'f3_p', 'f4_p', 'f5_p', 'th_p']
art_chain = [SEG['girdle'], SEG['humerus'], SEG['ulna'], SEG['radius'], SEG['hand'], SEG['mc1'], SEG['th_p'], SEG['f2_p'], SEG['f3_p'], SEG['f4_p'], SEG['f5_p']]
Da = np.stack([mind(ap, bone_points([k for k in limb_keys if BONE[k]['seg'] == s])) for s in art_chain], 1)
Wa = smooth_weights(np.exp(-(Da - Da.min(1, keepdims=True)) / 0.008), at, 20)
Wa /= Wa.sum(1, keepdims=True); oa = np.argsort(-Wa, 1)[:, :4]
a_idx = np.take(np.array(art_chain), oa).astype(np.uint8)
a_w = np.take_along_axis(Wa, oa, 1); a_w /= a_w.sum(1, keepdims=True)
a_q = np.round(a_w * 255).astype(np.int32); a_q[:, 0] += 255 - a_q.sum(1); a_q = np.clip(a_q, 0, 255).astype(np.uint8)
print('arteries verts', len(ap), 'tris', len(at))

# ---------------------------------------------------------------- write
allp = np.concatenate([b['pos'] for b in BONE.values()] + [m['pos'] for m in MUS.values() if m] + [ap])
lo, hi = allp.min(0) - 0.001, allp.max(0) + 0.001
def q16(p): return np.round((p - lo) / (hi - lo) * 65535).astype('<u2')

buf = bytearray()
def put(arr):
    global buf
    while len(buf) % 4: buf += b'\0'
    o = len(buf); buf += np.ascontiguousarray(arr).tobytes(); return o
def put_mesh(pos, tri):
    it = '<u2' if len(pos) < 65536 else '<u4'
    return dict(n=int(len(pos)), ni=int(tri.size), it=it[-2:], pos=put(q16(pos)), idx=put(tri.astype(it).reshape(-1)))

bones_out = []
BIDX = {}
for k, b in BONE.items():
    BIDX[k] = len(bones_out)
    e = dict(key=k, label=b['label'], seg=b['seg'], ctx=b['ctx']); e.update(put_mesh(b['pos'], b['tri'])); bones_out.append(e)

def r6(v): return [round(float(x), 6) for x in v]
muscles_out = []
for mid, fjs, okey, ikey in MUSCLES:
    m = MUS[mid]
    if not m: muscles_out.append(dict(id=mid, mesh=False)); continue
    e = dict(id=mid, mesh=True, O=r6(m['O']), I=r6(m['I']), oseg=m['o_seg'], iseg=m['i_seg'], chain=m['chain'])
    e.update(put_mesh(m['pos'], m['tri']))
    e['skin'] = put(np.concatenate([m['sidx'], m['sw']], 1))                      # n x 8 bytes: 4 seg idx, 4 weights
    glow = []
    for kind, lst in (('o', m['glow_o']), ('i', m['glow_i'])):
        for k, sel, w in lst:
            if len(sel): glow.append(dict(k=kind, b=BIDX[k], n=int(len(sel)), v=put(sel.astype('<u4')), w=put(w)))
    e['glow'] = glow
    muscles_out.append(e)

art_out = dict(label='Arteries of the upper limb'); art_out.update(put_mesh(ap, at)); art_out['skin'] = put(np.concatenate([a_idx, a_q], 1))
art_out['names'] = sorted({n for _, n in ART})

joints_out = {}
for k, j in J.items():
    joints_out[k] = dict(seg=SEG[j['seg']], pivot=r6(j['pivot']), dofs={d: r6(v) for d, v in j['dofs'].items()})

credit = ['Bones, muscles and arteries: BodyParts3D, (c) The Database Center for Life Science, licensed under CC BY 4.0. '
          'Smoothed, recoloured, rigged and animated by StewardMD.',
          'Latissimus dorsi: Z-Anatomy (Lluis Vinent Juanico, Gauthier Kervyn), CC BY-SA 4.0, built on BodyParts3D.']
raw = bytes(buf)
gz = gzip.compress(raw, 9, mtime=0)
sha = hashlib.sha256(gz).hexdigest()
fname = 'upper-limb.%s.bin.gz' % sha[:8]
man = dict(version=1, region='upper_limb', side='right', frame='metres; x = patient left, y = superior, z = anterior (RadioAnatome 3D frame)',
           bin=fname, bytes=len(raw), gz=len(gz), sha256=sha, qlo=r6(lo), qhi=r6(hi),
           segs=SEGS, parent=PARENT, joints=joints_out, bones=bones_out, muscles=muscles_out, arteries=art_out,
           marks=dict(gh=r6(gh), gh_r=round(gh_r, 5), elbow=r6(elbow), wrist=r6(wrist), sc=r6(sc), ac=r6(ac)),
           credit=credit)
print('raw %.1f MB  gz %.1f MB  bones %d muscles %d (with mesh %d)' % (
    len(raw) / 1e6, len(gz) / 1e6, len(bones_out), len(muscles_out), sum(1 for m in muscles_out if m['mesh'])))
tris = sum(b['ni'] for b in bones_out) // 3 + sum(m.get('ni', 0) for m in muscles_out) // 3 + art_out['ni'] // 3
print('triangles', tris, ' bones', sum(b['ni'] for b in bones_out) // 3, ' muscles', sum(m.get('ni', 0) for m in muscles_out) // 3)
if WRITE:
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.startswith('upper-limb.') and f.endswith('.bin.gz') and f != fname:
            print('note: older pack kept (installed apps may still name it):', f)
    open(os.path.join(OUT, fname), 'wb').write(gz)
    json.dump(man, open(os.path.join(OUT, 'upper-limb.json'), 'w'), separators=(',', ':'))
    print('wrote', fname)
