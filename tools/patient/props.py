#!/usr/bin/env python3
"""The stool and the reflex hammer of the Neuron exam: designed in 3D Builds ("Exam stool and reflex hammer"), exported as triangles with smooth normals
(props-normals.npz, millimetres; the stool Z up, the hammer with its head at the origin and its handle along -Z), written as one GLB in metres, y up.
  python3 tools/patient/props.py props-normals.npz raw.glb ; gltf-transform meshopt raw.glb neuron/people/props.glb --level high"""
import sys, json, struct
import numpy as np, fast_simplification
D = np.load(sys.argv[1]); MAT = {'stool-vinyl': ([0.055, 0.215, 0.225], 0.48, 0), 'stool-chrome': ([0.78, 0.80, 0.82], 0.16, 1), 'stool-dark': ([0.025, 0.028, 0.032], 0.55, 0), 'hammer-rubber': ([0.020, 0.021, 0.024], 0.62, 0), 'hammer-metal': ([0.80, 0.82, 0.84], 0.14, 1), 'hammer-grip': ([0.045, 0.200, 0.210], 0.58, 0)}
KEEP = {'stool-vinyl': 0.5, 'stool-chrome': 0.4, 'stool-dark': 0.3, 'hammer-rubber': 0.5, 'hammer-metal': 0.6, 'hammer-grip': 0.5}
J = {'asset': {'version': '2.0', 'generator': 'props.py'}, 'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [], 'materials': [], 'accessors': [], 'bufferViews': [], 'buffers': []}; B = b''
def add(a, ct, ty, tgt, mm=False):
    global B
    J['bufferViews'].append({'buffer': 0, 'byteOffset': len(B), 'byteLength': a.nbytes, 'target': tgt}); q = {'bufferView': len(J['bufferViews']) - 1, 'componentType': ct, 'count': a.size if ty == 'SCALAR' else len(a), 'type': ty}
    if mm: q['min'], q['max'] = a.min(0).tolist(), a.max(0).tolist()
    J['accessors'].append(q); B += a.tobytes() + b'\0' * (-a.nbytes % 4); return len(J['accessors']) - 1
for k, (col, ro, me) in MAT.items():
    P, N = D[k + '_pos'].reshape(-1, 3).astype(float), D[k + '_nrm'].reshape(-1, 3).astype(float); u, inv = np.unique(np.round(P, 3), axis=0, return_inverse=True); F = inv.reshape(-1, 3); F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    V, T = fast_simplification.simplify(u.astype('f4'), F.astype('i4'), target_reduction=1 - KEEP[k], agg=3); fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); fl = np.linalg.norm(fn, axis=1); T, fn = T[fl > 1e-9], fn[fl > 1e-9] / fl[fl > 1e-9][:, None]
    # smooth across gentle bends, sharp over 38 degrees
    C = T.ravel(); face = np.repeat(np.arange(len(T)), 3); order = np.argsort(C, kind='stable'); st = np.searchsorted(C[order], np.arange(len(V) + 1)); nn = np.zeros((len(C), 3)); w = np.linalg.norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), axis=1)
    for v in range(len(V)):
        c = order[st[v]:st[v + 1]]; f = face[c]; ok = fn[f] @ fn[f].T > 0.79; nn[c] = ok @ (fn[f] * w[f][:, None])
    nn /= np.linalg.norm(nn, axis=1)[:, None] + 1e-12; X = np.c_[V[C], nn]; key, ix, iv = np.unique(np.round(X, 3), axis=0, return_index=True, return_inverse=True); X = X[ix]; sw = lambda a: np.c_[a[:, 0], a[:, 2], -a[:, 1]] if k.startswith('stool') else a
    pos = (sw(X[:, :3]) / 1000).astype('<f4'); nr = sw(X[:, 3:]).astype('<f4'); J['materials'].append({'name': k, 'pbrMetallicRoughness': {'baseColorFactor': col + [1], 'roughnessFactor': ro, 'metallicFactor': me}}); i = add(iv.ravel().astype('<u4'), 5125, 'SCALAR', 34963)
    J['meshes'].append({'name': k, 'primitives': [{'attributes': {'POSITION': add(pos, 5126, 'VEC3', 34962, True), 'NORMAL': add(nr, 5126, 'VEC3', 34962)}, 'indices': i, 'material': len(J['materials']) - 1}]}); J['nodes'].append({'name': k, 'mesh': len(J['meshes']) - 1}); J['scenes'][0]['nodes'].append(len(J['nodes']) - 1); print(k, len(pos), 'corners', len(T), 'triangles')
J['buffers'].append({'byteLength': len(B)}); j = json.dumps(J).encode(); j += b' ' * (-len(j) % 4); open(sys.argv[2], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(B)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(B), 0x004E4942) + B)
