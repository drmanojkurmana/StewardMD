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

# ---------------------------------------------------------------- the limb
# Everything that differs between limbs (segments, bones, joints, muscle table, arteries, credit) lives in
# anatomotion_limb_<LIMB>.py and runs here in this script's namespace. LIMB=upper (default) or LIMB=lower.
LIMB = os.environ.get('LIMB', 'upper')
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'anatomotion_limb_%s.py' % LIMB)).read())
VIA = globals().get('VIA', {})   # optional in the limb file: muscle id -> (point, segment) its tendon wraps
GEN = globals().get('GEN', {})         # optional: muscle mesh builders for muscles no 3D source has
ATTACH = globals().get('ATTACH', {})   # optional: muscle id -> f(mesh points) -> (O, origin bones, I, insertion bones)
EXTRA = globals().get('EXTRA', {})     # optional: muscle id -> (segment, radius m): the part of the muscle within radius of
                                      # that segment's bones also rides it (digastric tendon sling on the hyoid)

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
        if fj.startswith('GEN:'):                                                  # a muscle with no scanned mesh, modelled in
            parts.append(GEN[fj[4:]]()); continue                                 # the limb file from its real neighbours
        if fj.startswith('ZA:'):
            p, t, man = za_part(fj[3:]); ZA_MAN = man
            # Z-Anatomy sits ~1 cm off BodyParts3D: shift by the measured offset of one long bone (ZA_REF, limb file)
            zh, zt, _ = za_part(ZA_REF[1])
            off = BONE[ZA_REF[0]]['pos'].mean(0) - weld(zh, zt)[0].mean(0)
            parts.append(prep(p + off, t, 9000)); continue
        whole = fj.startswith('W:'); fj = fj[2:] if whole else fj                  # W: an unpaired muscle
        light = fj.startswith('D:'); fj = fj[2:] if light else fj                  # D: the lighter DAG copy (a very dense mesh)
        if fj not in DPARTS and fj not in SOMA_INDEX: continue
        p, t = dag(fj) if light else load(fj)
        if not whole and p[:, 0].mean() > 0: continue                              # left side by position: skip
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
    if np.linalg.norm(I - O) < 0.012:                                             # both ends on the same bones (short spinal
        a, b, _ = pca_ends(pos)                                                   # muscles, pyramidalis): use the muscle's own
        O, I = (a, b) if np.linalg.norm(a - O) <= np.linalg.norm(b - O) else (b, a)   # long axis, origin end nearer the origin bones
        if np.linalg.norm(I - O) < 0.012: O, I = (b, a)
    distal_multi = len({BONE[k]['seg'] for k in i_keys}) > 1
    o_len, i_len = o_keys, i_keys                                                 # bones whose segments carry the length ends
    if mid in ATTACH:                                                             # limb file: a truer line of pull than the
        O, o_len, I, i_len = ATTACH[mid](pos)                                     # attachment centroids (flat, wrapping muscles)
    sidx, sw, chain, t = skin(pos, tri, o_keys, i_keys, O, I, distal_multi)
    if mid in EXTRA:                                                              # a part of the muscle rides another segment
        xs, rad = EXTRA[mid]; xs = SEG[xs]
        d = mind(pos, bone_points([k for k, b in BONE.items() if b['seg'] == xs and not b.get('hide')]))
        a = smooth_weights(np.clip((rad - d) / rad, 0, 1)[:, None] ** 0.5, tri)[:, 0]
        w5 = np.concatenate([sw.astype(np.float64) / 255 * (1 - a)[:, None], a[:, None]], 1)
        i5 = np.concatenate([sidx, np.full((len(pos), 1), xs, np.uint8)], 1)
        o = np.argsort(-w5, 1, kind='stable')[:, :4]
        sidx = np.take_along_axis(i5, o, 1).astype(np.uint8); w4 = np.take_along_axis(w5, o, 1); w4 /= w4.sum(1, keepdims=True)
        q = np.round(w4 * 255).astype(np.int32); q[:, 0] += 255 - q.sum(1); sw = np.clip(q, 0, 255).astype(np.uint8)
        if xs not in chain: chain = chain + [xs]
    # attachment glow: split the muscle into its origin third and insertion third
    om = t < 0.35; im = t > 0.65
    if om.sum() < 30: om = t < np.percentile(t, 25)
    if im.sum() < 30: im = t > np.percentile(t, 75)
    glow_o = contact_list(o_keys, pos[om], None)
    glow_i = contact_list(i_keys, pos[im], None)
    MUS[mid] = dict(pos=pos, tri=tri, O=O, I=I, sidx=sidx, sw=sw, chain=chain, okeys=o_keys, ikeys=i_keys,
                    o_seg=sorted({BONE[k]['seg'] for k in o_len}), i_seg=sorted({BONE[k]['seg'] for k in i_len}),
                    glow_o=glow_o, glow_i=glow_i, fjs=fjs)
    print('%-32s verts %6d tris %6d chain %s O-I %.3f m  glow O %d I %d' % (
        mid, len(pos), len(tri), [SEGS[s] for s in chain], np.linalg.norm(I - O),
        sum(len(g[1]) for g in glow_o), sum(len(g[1]) for g in glow_i)))

# ---------------------------------------------------------------- arteries (skinned like a muscle along the limb)
# ART, limb_keys and art_chain come from the limb file.
Da = np.stack([mind(ap, bone_points([k for k in limb_keys if BONE[k]['seg'] == s])) for s in art_chain], 1)
Wa = smooth_weights(np.exp(-(Da - Da.min(1, keepdims=True)) / 0.008), at, 20)
Wa /= Wa.sum(1, keepdims=True); oa = np.argsort(-Wa, 1)[:, :4]
a_idx = np.take(np.array(art_chain), oa).astype(np.uint8)
a_w = np.take_along_axis(Wa, oa, 1); a_w /= a_w.sum(1, keepdims=True)
a_q = np.round(a_w * 255).astype(np.int32); a_q[:, 0] += 255 - a_q.sum(1); a_q = np.clip(a_q, 0, 255).astype(np.uint8)
print('arteries verts', len(ap), 'tris', len(at))

# ---------------------------------------------------------------- nerves (Z-Anatomy, skinned like the arteries)
# NERVES (limb file): (key, label, [Z-Anatomy part names], match, parent). match is a case-insensitive pattern the app
# tests against a muscle's nerve text; parent is the nerve it branches from (lit with it, so the path runs back to the
# plexus or trunk). NERVE_CHAIN: the segments a nerve may ride. Z-Anatomy is shifted onto BodyParts3D like the muscles.
_ZA = {}
def za_parts(names):
    """Several Z-Anatomy parts in one pass over the chunks (cached)."""
    man = json.load(open(os.path.join(ROOT, 'atlas/3d/manifest.json')))
    ids = {p[0]: i for i, p in enumerate(man['parts'])}
    want = [ids[n] for n in names]
    if not _ZA:
        for c in man['chunks']:
            if not c['id'].startswith('za-'): continue
            raw = gzip.open(os.path.join(ROOT, c['url'].lstrip('/'))).read()
            _ZA[c['id']] = (np.frombuffer(raw, '<u2', c['v'], c['pid']),
                            np.frombuffer(raw, '<f4', c['v'] * 3, c['pos']).reshape(-1, 3).astype(np.float64),
                            np.frombuffer(raw, '<u4', c['i'], c['idx']).astype(np.int64).reshape(-1, 3))
    P, T, o = [], [], 0
    for pid, pos, tri in _ZA.values():
        t = tri[np.isin(pid[tri[:, 0]], want)]
        if not len(t): continue
        used = np.unique(t); remap = -np.ones(len(pos), np.int64); remap[used] = np.arange(len(used))
        P.append(pos[used]); T.append(remap[t] + o); o += len(used)
    return np.concatenate(P), np.concatenate(T)

def skin_free(pos, tri, chain, fall=0.008):
    D = np.stack([mind(pos, bone_points([k for k, b in BONE.items() if b['seg'] == s and not b.get('hide')])) for s in chain], 1)
    W = smooth_weights(np.exp(-(D - D.min(1, keepdims=True)) / fall), tri, 20)
    W /= W.sum(1, keepdims=True); o = np.argsort(-W, 1)[:, :4]
    idx = np.take(np.array(chain), o).astype(np.uint8)
    w = np.take_along_axis(W, o, 1); w /= w.sum(1, keepdims=True)
    q = np.round(w * 255).astype(np.int32); q[:, 0] += 255 - q.sum(1)
    return np.concatenate([idx, np.clip(q, 0, 255).astype(np.uint8)], 1)

NRV = []
if globals().get('NERVES'):
    if 'ZA_OFFSET' in globals(): z_off = ZA_OFFSET
    else:
        zh, zt, _ = za_part(ZA_REF[1]); z_off = BONE[ZA_REF[0]]['pos'].mean(0) - weld(zh, zt)[0].mean(0)
    chain = globals().get('NERVE_CHAIN', art_chain)
    for key, label, parts, match, parent in NERVES:
        npos, ntri = za_parts(['ZA_' + n for n in parts])
        npos, ntri = prep(npos + z_off, ntri, 1200)
        NRV.append(dict(key=key, label=label, match=match, parent=parent, pos=npos, tri=ntri, skin=skin_free(npos, ntri, chain)))
        print('nerve %-22s verts %5d tris %5d' % (key, len(npos), len(ntri)))

# ---------------------------------------------------------------- write
allp = np.concatenate([b['pos'] for b in BONE.values()] + [m['pos'] for m in MUS.values() if m] + [ap] + [n['pos'] for n in NRV])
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
    e = dict(key=k, label=b['label'], seg=b['seg'], ctx=b['ctx'])
    if b.get('hide'): e['hide'] = 1                                               # an attachment marker, not drawn (central tendon)
    e.update(put_mesh(b['pos'], b['tri'])); bones_out.append(e)

def r6(v): return [round(float(x), 6) for x in v]
muscles_out = []
for mid, fjs, okey, ikey in MUSCLES:
    m = MUS[mid]
    if not m: muscles_out.append(dict(id=mid, mesh=False)); continue
    e = dict(id=mid, mesh=True, O=r6(m['O']), I=r6(m['I']), oseg=m['o_seg'], iseg=m['i_seg'], chain=m['chain'])
    if mid in VIA:                                                                # tendon wraps a joint: length runs O -> via -> I
        e['via'] = r6(VIA[mid][0]); e['vseg'] = SEG[VIA[mid][1]]
    e.update(put_mesh(m['pos'], m['tri']))
    e['skin'] = put(np.concatenate([m['sidx'], m['sw']], 1))                      # n x 8 bytes: 4 seg idx, 4 weights
    glow = []
    for kind, lst in (('o', m['glow_o']), ('i', m['glow_i'])):
        for k, sel, w in lst:
            if len(sel): glow.append(dict(k=kind, b=BIDX[k], n=int(len(sel)), v=put(sel.astype('<u4')), w=put(w)))
    e['glow'] = glow
    muscles_out.append(e)

art_out = dict(label=ART_LABEL); art_out.update(put_mesh(ap, at)); art_out['skin'] = put(np.concatenate([a_idx, a_q], 1))
art_out['names'] = sorted({n for _, n in ART})
nerves_out = []
for n in NRV:
    e = dict(key=n['key'], label=n['label'], match=n['match'])
    if n['parent']: e['parent'] = n['parent']
    e.update(put_mesh(n['pos'], n['tri'])); e['skin'] = put(n['skin']); nerves_out.append(e)

joints_out = {}
for k, j in J.items():
    joints_out[k] = dict(seg=SEG[j['seg']], pivot=r6(j['pivot']), dofs={d: r6(v) for d, v in j['dofs'].items()})

credit = CREDIT
raw = bytes(buf)
gz = gzip.compress(raw, 9, mtime=0)
sha = hashlib.sha256(gz).hexdigest()
fname = NAME + '.%s.bin.gz' % sha[:8]
print('pack', fname)
man = dict(version=1, region=REGION, side='right', frame='metres; x = patient left, y = superior, z = anterior (RadioAnatome 3D frame)',
           bin=fname, bytes=len(raw), gz=len(gz), sha256=sha, qlo=r6(lo), qhi=r6(hi),
           segs=SEGS, parent=PARENT, joints=joints_out, bones=bones_out, muscles=muscles_out, arteries=art_out, nerves=nerves_out,
           marks={k: (r6(v) if hasattr(v, '__len__') else round(float(v), 5)) for k, v in MARKS.items()},
           credit=credit)
print('raw %.1f MB  gz %.1f MB  bones %d muscles %d (with mesh %d)' % (
    len(raw) / 1e6, len(gz) / 1e6, len(bones_out), len(muscles_out), sum(1 for m in muscles_out if m['mesh'])))
tris = sum(b['ni'] for b in bones_out) // 3 + sum(m.get('ni', 0) for m in muscles_out) // 3 + art_out['ni'] // 3 + sum(n['ni'] for n in nerves_out) // 3
print('triangles', tris, ' bones', sum(b['ni'] for b in bones_out) // 3, ' muscles', sum(m.get('ni', 0) for m in muscles_out) // 3)
if WRITE:
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.startswith(NAME + '.') and f.endswith('.bin.gz') and f != fname:
            print('note: older pack kept (installed apps may still name it):', f)
    open(os.path.join(OUT, fname), 'wb').write(gz)
    json.dump(man, open(os.path.join(OUT, NAME + '.json'), 'w'), separators=(',', ':'))
    print('wrote', fname)
