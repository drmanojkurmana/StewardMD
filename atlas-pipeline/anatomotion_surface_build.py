#!/usr/bin/env python3
"""AnatoMotion surface body pack from CC0 MakeHuman core assets (owner render route, 2026-12-25).

Inputs (downloaded from the official MakeHuman repository, CC0 headers verified):
  base.obj            makehuman/data/3dobjs/base.obj
  default.mhskel      makehuman/data/rigs/default.mhskel
  default_weights.mhw makehuman/data/rigs/default_weights.mhw
  LICENSE.ASSETS.md   CC0 1.0 text from the repository root
Provenance and hashes: anatomotion/surface-provenance.md. No community assets, no textures,
no SMPL/MANO, no photo datasets, no competitor assets.

The base mesh (body group only) is posed from its A-pose to the anatomical position with authored
upper-arm rotations, scaled decimetres to metres and lifted so the feet sit at y=0, which lands the
hip, knee and shoulder on the existing AnatoMotion pivots. MakeHuman bone weights are aggregated onto
the existing AnatoMotion segment rig per limb (top 4), so the surface follows the same movements,
playback, scrub and ghost pose as the muscles. Output follows the existing pack rules: a manifest
(anatomotion/surface.json, in git) and a geometry pack (anatomotion/surface.<sha8>.bin.gz, server
only, never in git or the OTA bundle; upload with Actions > App media upload, only=anatomotion).

Usage: python3 atlas-pipeline/anatomotion_surface_build.py <makehuman-dir> [out-dir]
"""
import gzip, hashlib, json, math, os, struct, sys
from collections import defaultdict

def load_obj(path):
    verts, faces, cur = [], [], None
    for line in open(path):
        if line.startswith('v '):
            verts.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('g '):
            cur = line.split()[1]
        elif line.startswith('f ') and cur in ('body', 'helper-l-eye', 'helper-r-eye', 'helper-upper-teeth'):
            idx = [int(p.split('/')[0]) - 1 for p in line.split()[1:]]
            for i in range(1, len(idx) - 1):
                faces.append((idx[0], idx[i], idx[i + 1]))
    return verts, faces

def rot(axis, deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    if isinstance(axis, (list, tuple)):
        n = math.sqrt(sum(v * v for v in axis)); x, y, z = [v / n for v in axis]
        return [[c + x*x*(1-c), x*y*(1-c) - z*s, x*z*(1-c) + y*s],
                [y*x*(1-c) + z*s, c + y*y*(1-c), y*z*(1-c) - x*s],
                [z*x*(1-c) - y*s, z*y*(1-c) + x*s, c + z*z*(1-c)]]
    if axis == 'x': return [[1,0,0],[0,c,-s],[0,s,c]]
    if axis == 'y': return [[c,0,s],[0,1,0],[-s,0,c]]
    return [[c,-s,0],[s,c,0],[0,0,1]]

def mat_mul(A, B):  # 4x4
    return [[sum(A[i][k] * B[k][j] for k in range(4)) for j in range(4)] for i in range(4)]

def about(head, R):
    M = [[R[i][j] if j < 3 else 0 for j in range(4)] for i in range(3)] + [[0,0,0,1]]
    for i in range(3):
        M[i][3] = head[i] - sum(R[i][k] * head[k] for k in range(3))
    return M

IDENT = [[1 if i == j else 0 for j in range(4)] for i in range(4)]

# Authored anatomical-position pose: adduct the A-pose arms to the sides and bring the hands
# back beside the thighs, palms forward. Everything else already stands in anatomical position.
POSE = {
    'upperarm01.R': [('z', 25), ('x', 15)],
    'upperarm01.L': [('z', -25), ('x', 15)],
    'lowerarm01.R': [('x', 20)],
    'wrist.R': [([-0.2, -1, 0.3], 150)],
    'lowerarm01.L': [('x', 20)],
    'wrist.L': [([0.2, -1, 0.3], -150)],
}

# MakeHuman bone -> AnatoMotion segment index, per limb scene.
def seg_map(limb):
    m = {}
    if limb == 'upper_limb':
        for b in ['root','spine01','spine02','spine03','spine04','spine05','pelvis.R','pelvis.L','breast.R','breast.L','neck01','neck02','neck03','head']:
            m[b] = 0
        m['clavicle.R'] = 1; m['shoulder01.R'] = 1
        m['upperarm01.R'] = 2; m['upperarm02.R'] = 2
        m['lowerarm01.R'] = 3; m['lowerarm02.R'] = 4
        m['wrist.R'] = 5
        for i in (2, 3, 4): m[f'metacarpal{i}.R'] = 5
        m['metacarpal1.R'] = 6
        m['finger1-1.R'] = 7; m['finger1-2.R'] = 8; m['finger1-3.R'] = 8
        for f, base in [(2, 9), (3, 12), (4, 15), (5, 18)]:
            for j in (1, 2, 3): m[f'finger{f}-{j}.R'] = base + j - 1
    elif limb == 'lower_limb':
        for b in ['root','spine04','spine05','pelvis.R','pelvis.L']: m[b] = 0
        m['upperleg01.R'] = 1; m['upperleg02.R'] = 1
        m['lowerleg01.R'] = 2; m['lowerleg02.R'] = 2
        m['foot.R'] = 3; m['toe1-1.R'] = 4; m['toe1-2.R'] = 5
        for f in (2, 3, 4, 5):
            for j in (1, 2, 3): m[f'toe{f}-{j}.R'] = 6
    elif limb == 'trunk':
        m['root'] = 0; m['pelvis.R'] = 0; m['pelvis.L'] = 0
        # spine05 (lowest) to spine01 (highest) spread over L5..T1 segments 1..17 by height in build()
        for i, b in enumerate(['spine05','spine04','spine03','spine02','spine01']):
            m[b] = 1 + i * 4
        m['breast.R'] = 42; m['breast.L'] = 42
        m['clavicle.R'] = 17; m['clavicle.L'] = 17; m['shoulder01.R'] = 17; m['shoulder01.L'] = 17
        m['neck01'] = 17
    elif limb == 'head_neck':
        for b in ['root','spine01','spine02','clavicle.R','clavicle.L','shoulder01.R','shoulder01.L','breast.R','breast.L']:
            m[b] = 0
        m['neck01'] = 3; m['neck02'] = 6; m['neck03'] = 8
        m['head'] = 10; m['jaw'] = 11
    return m

def build(src, out):
    verts, faces = load_obj(os.path.join(src, 'base.obj'))
    skel = json.load(open(os.path.join(src, 'default.mhskel')))
    weights = json.load(open(os.path.join(src, 'default_weights.mhw')))['weights']
    assert skel.get('license') == 'CC0', 'skeleton licence is not CC0'
    head_of = {}
    for name, bone in skel['bones'].items():
        idx = skel['joints'][bone['head']]
        head_of[name] = [sum(verts[i][k] for i in idx) / len(idx) for k in range(3)]
    # posed bone matrices, parents first
    mats = {}
    def bone_mat(name):
        if name in mats: return mats[name]
        bone = skel['bones'][name]
        M = bone_mat(bone['parent']) if bone.get('parent') else IDENT
        for axis, deg in POSE.get(name, []):
            M = mat_mul(M, about(head_of[name], rot(axis, deg)))
        mats[name] = M
        return M
    for name in skel['bones']: bone_mat(name)
    # per-vertex MakeHuman weights
    vw = [defaultdict(float) for _ in verts]
    for bone, pairs in weights.items():
        for vi, w in pairs:
            if vi < len(verts): vw[vi][bone] += w
    # posed, scaled to metres, feet at y=0 (decimetres, centre origin in the source)
    posed = []
    for i, v in enumerate(verts):
        tot = sum(vw[i].values()) or 1.0
        p = [0.0, 0.0, 0.0]
        for bone, w in vw[i].items():
            M = mats.get(bone, IDENT)
            for r in range(3):
                p[r] += (w / tot) * (M[r][0]*v[0] + M[r][1]*v[1] + M[r][2]*v[2] + M[r][3])
        posed.append([p[0] * 0.1, p[1] * 0.1 + 0.815, p[2] * 0.1])  # 3 cm compromise: MakeHuman arm is shorter than BodyParts3D
    # posed MakeHuman joint centres: the surface skeleton rotates about these, not the
    # BodyParts3D pivots, so fingers curl around their own joints.
    def joint_pt(name):
        idx = skel['joints'][skel['bones'][name]['head']]
        pts = [posed[i] for i in idx]
        return [sum(q[k] for q in pts) / len(pts) for k in range(3)]
    PIVOTS = {
        'upper_limb': [[0,1.2,0], joint_pt('clavicle.R'), joint_pt('upperarm01.R'), joint_pt('lowerarm01.R'),
                       joint_pt('lowerarm01.R'), joint_pt('wrist.R'), joint_pt('metacarpal1.R'),
                       joint_pt('finger1-1.R'), joint_pt('finger1-2.R')] +
                      [joint_pt(f'finger{f}-{j}.R') for f in (2,3,4,5) for j in (1,2,3)],
        'lower_limb': [[0,0.9,0], joint_pt('upperleg01.R'), joint_pt('lowerleg01.R'), joint_pt('foot.R'),
                       joint_pt('toe1-1.R'), joint_pt('toe1-2.R'), joint_pt('toe3-1.R')],
        'trunk': [[0,0.9,0]] + [[0, 0.984 + i * 0.026, -0.03] for i in range(17)] +
                 [[-0.02, 1.44 - i * 0.026, -0.04] for i in range(12)] +
                 [[0.02, 1.44 - i * 0.026, -0.04] for i in range(12)] + [[0,1.427,-0.031],[0,1.275,0]],
        'head_neck': [[0,1.42,0],[-0.019,1.44,-0.026],[0.019,1.44,-0.026],
                      joint_pt('neck01'), joint_pt('neck01'), joint_pt('neck02'), joint_pt('neck02'),
                      joint_pt('neck02'), joint_pt('neck03'), joint_pt('neck03'), joint_pt('head'),
                      joint_pt('jaw'), [0,1.511,0.014],[0,1.487,0.002],[0,1.54,0.07],[0,1.553,0.07],
                      [0,1.536,0.07],[0,1.5,0.07],[0,1.624,0.06],[0,1.58,0.08]],
    }
    limbs = {}
    blob = bytearray()
    qlo = [min(p[k] for p in posed) for k in range(3)]
    qhi = [max(p[k] for p in posed) for k in range(3)]
    for limb in ['upper_limb', 'lower_limb', 'trunk', 'head_neck']:
        smap = seg_map(limb)
        keep, remap = [], {}
        for i, p in enumerate(posed):
            agg = defaultdict(float)
            for bone, w in vw[i].items():
                # face bones ride the skull; anything unmapped is dropped from this limb scene
                b = bone
                if limb == 'head_neck' and b not in smap and not b.endswith('.L') and 'arm' not in b and 'leg' not in b and 'finger' not in b and 'toe' not in b and 'foot' not in b and 'wrist' not in b:
                    b = 'head'
                if b in smap: agg[smap[b]] += w
            tot = sum(agg.values())
            if tot < 0.45: continue
            if limb in ('upper_limb', 'lower_limb') and p[0] > 0.03: continue   # right side + centre only
            if limb == 'upper_limb' and not (0.68 < p[1] < 1.46): continue     # arm, shoulder and chest side; no head or pelvis
            if limb == 'upper_limb' and p[0] > -0.17 and p[1] < 1.0: continue  # no abdomen in the arm scene
            if limb == 'lower_limb' and p[1] > 1.04: continue
            if limb == 'trunk' and not (0.86 < p[1] < 1.52): continue
            if limb == 'head_neck' and p[1] < 1.24: continue
            remap[i] = len(keep); keep.append((i, agg, tot))
        tris = [(remap[a], remap[b], remap[c]) for a, b, c in faces if a in remap and b in remap and c in remap]
        used = sorted({x for t in tris for x in t})
        remap2 = {old: new for new, old in enumerate(used)}
        keep = [keep[u] for u in used]
        tris = [(remap2[a], remap2[b], remap2[c]) for a, b, c in tris]
        pos_off = len(blob)
        for i, agg, tot in keep:
            for k in range(3):
                q = round((posed[i][k] - qlo[k]) / (qhi[k] - qlo[k]) * 65535)
                blob += struct.pack('<H', max(0, min(65535, q)))
        idx_off = len(blob)
        it = 'u2' if len(keep) < 65536 else 'u4'
        for t in tris:
            blob += struct.pack('<HHH' if it == 'u2' else '<III', *t)
        skin_off = len(blob)
        for i, agg, tot in keep:
            top = sorted(agg.items(), key=lambda kv: -kv[1])[:4]
            segs = [s for s, _ in top] + [top[0][0]] * (4 - len(top))
            ws = [round(w / tot * 255) for _, w in top] + [0] * (4 - len(top))
            ws[0] += 255 - sum(ws)
            blob += bytes(segs) + bytes(max(0, min(255, w)) for w in ws)
        limbs[limb] = {'pos': pos_off, 'idx': idx_off, 'skin': skin_off,
                       'n': len(keep), 'ni': len(tris) * 3, 'it': it, 'pivots': [[round(x,4) for x in q] for q in PIVOTS[limb]]}
        print(limb, len(keep), 'verts', len(tris), 'tris')
    gz = gzip.compress(bytes(blob), 9, mtime=0)
    sha = hashlib.sha256(gz).hexdigest()
    name = f'surface.{sha[:8]}.bin.gz'
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, name), 'wb') as f: f.write(gz)
    man = {'version': 1, 'bin': name, 'bytes': len(blob), 'gz': len(gz), 'sha256': sha,
           'qlo': qlo, 'qhi': qhi, 'limbs': limbs,
           'credit': 'Body surface: MakeHuman core assets (base mesh, default rig and weights), CC0 1.0. Posed and rigged by StewardMD.'}
    with open(os.path.join(out, 'surface.json'), 'w') as f: json.dump(man, f, indent=1)
    print(name, len(blob), 'raw', len(gz), 'gz', sha)
    return man

if __name__ == '__main__':
    build(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'anatomotion')
