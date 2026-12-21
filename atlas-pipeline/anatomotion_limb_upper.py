"""AnatoMotion limb file: the upper limb (right side). Runs inside anatomotion_build.py (LIMB=upper)."""
NAME, REGION = 'upper-limb', 'upper_limb'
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
    ('palmaris_brevis', ['GEN:palmaris_brevis'], ['pisiform', 'hamate'], ['mc5']),
    ('abductor_digiti_minimi', ['FJ1466'], ['pisiform'], ['f5_p']),
    ('flexor_digiti_minimi_brevis', ['FJ1470'], ['hamate'], ['f5_p']),
    ('opponens_digiti_minimi', ['FJ1482'], ['hamate'], ['mc5']),
    ('lumbricals', ['FJ1510'], ['hand_soft'], ['finger_phalanges']),
    ('palmar_interossei', ['FJ1511'], ['mc2', 'mc4', 'mc5'], ['proximal_phalanges']),
    ('dorsal_interossei', ['FJ1509'], ['metacarpals'], ['proximal_phalanges']),
]
GROUP['hand_soft'] = ['mc2', 'mc3', 'mc4', 'mc5', 'capitate', 'hamate', 'trapezium']   # soft-tissue ends: nearest hand bones


ZA_REF = ('humerus', 'ZA_Humerus_r')

# Palmaris brevis: no 3D source has it (BodyParts3D and Z-Anatomy both leave it out). It is modelled here as a thin sheet
# lying where the texts put it: from the ulnar border of the palmar aponeurosis (Z-Anatomy) across the palmar surface of
# the proximal hypothenar muscles (abductor and flexor digiti minimi, BodyParts3D) to the skin of the ulnar border of
# the hand. About 1 mm thick, 1.5 mm above the hypothenar muscles, over the proximal 45% of the hypothenar eminence.
def _palmaris_brevis():
    zh, zt, _ = za_part(ZA_REF[1]); off = BONE[ZA_REF[0]]['pos'].mean(0) - weld(zh, zt)[0].mean(0)
    ap, at, _ = za_part('ZA_Palmar_aponeurosis_r'); ap = weld(ap + off, at)[0]
    H = np.concatenate([weld(*load(fj))[0] for fj in ('FJ1466', 'FJ1470')])
    # the hand's own frame: proximal (towards the wrist), palmar (bones -> aponeurosis), ulnar (2nd -> 5th metacarpal)
    mcs = np.concatenate([BONE[k]['pos'] for k in ('mc2', 'mc3', 'mc4', 'mc5')])
    e_p = unit(BONE['capitate']['pos'].mean(0) - BONE['mc3']['pos'][np.argmin(BONE['mc3']['pos'][:, 1])])
    e_m = ap.mean(0) - mcs.mean(0); e_m = unit(e_m - e_p * np.dot(e_m, e_p))
    e_u = BONE['mc5']['pos'].mean(0) - BONE['mc2']['pos'].mean(0); e_u = unit(e_u - e_p * np.dot(e_u, e_p) - e_m * np.dot(e_u, e_m))
    o = mcs.mean(0)
    to = lambda P: np.stack([(P - o) @ e_u, (P - o) @ e_p, (P - o) @ e_m], 1)       # (ulnar, proximal, palmar)
    Hl, Al = to(H), to(ap)
    top, bot = Hl[:, 1].max(), Hl[:, 1].min(); L = top - bot
    tree = cKDTree(Hl[:, :2])
    def height(u, v):
        i = tree.query_ball_point([u, v], 0.005)
        return Hl[i, 2].max() if i else Hl[tree.query([u, v])[1], 2]
    nu, nv = 16, 10
    G = np.zeros((nu, nv, 3))
    for a in range(nu):
        v = top - 0.04 * L - (a / (nu - 1)) * 0.45 * L
        band = Al[np.abs(Al[:, 1] - v) < 0.006]; hb = Hl[np.abs(Hl[:, 1] - v) < 0.004]
        u_ul = hb[:, 0].max()                                                     # ulnar border of the hand at this level
        u_ed = band[:, 0].max() if len(band) else hb[:, 0].min()                  # ulnar edge of the palmar aponeurosis
        u_ed = min(u_ed, u_ul - 0.012)
        for b in range(nv):
            u = u_ed + (u_ul - u_ed) * (b / (nv - 1))
            G[a, b] = [u, v, height(u, v) + 0.0015]
    for _ in range(3):                                                            # even out the surface it rests on
        G[1:-1, 1:-1, 2] = (G[:-2, 1:-1, 2] + G[2:, 1:-1, 2] + G[1:-1, :-2, 2] + G[1:-1, 2:, 2] + 4 * G[1:-1, 1:-1, 2]) / 8
    inner = G.copy(); inner[..., 2] -= 0.001
    back = lambda Q: o + Q[..., 0:1] * e_u + Q[..., 1:2] * e_p + Q[..., 2:3] * e_m
    P = np.concatenate([back(G).reshape(-1, 3), back(inner).reshape(-1, 3)])
    idx = lambda a, b, k: k * nu * nv + a * nv + b
    T = []
    for k, flip in ((0, False), (1, True)):
        for a in range(nu - 1):
            for b in range(nv - 1):
                q = [idx(a, b, k), idx(a + 1, b, k), idx(a + 1, b + 1, k), idx(a, b + 1, k)]
                t1, t2 = [q[0], q[1], q[2]], [q[0], q[2], q[3]]
                T += [t1[::-1], t2[::-1]] if flip else [t1, t2]
    for a in range(nu - 1):                                                       # close the long and short edges
        for b in (0, nv - 1):
            T += [[idx(a, b, 0), idx(a + 1, b, 0), idx(a + 1, b, 1)], [idx(a, b, 0), idx(a + 1, b, 1), idx(a, b, 1)]]
    for b in range(nv - 1):
        for a in (0, nu - 1):
            T += [[idx(a, b, 0), idx(a, b + 1, 1), idx(a, b + 1, 0)], [idx(a, b, 0), idx(a, b, 1), idx(a, b + 1, 1)]]
    return prep(P, np.array(T, np.int64), 3000)
GEN = {'palmaris_brevis': _palmaris_brevis}
ART = [('FJ3579', 'Subclavian artery'), ('FJ2268', 'Axillary artery'), ('FJ2271', 'Brachial artery'), ('FJ2277', 'Deep brachial artery'),
       ('FJ2294', 'Radial artery'), ('FJ2310', 'Ulnar artery'), ('FJ2275', 'Common interosseous artery'), ('FJ2266', 'Anterior interosseous artery'),
       ('FJ2279', 'Deep palmar arch'), ('FJ2264', 'Anterior circumflex humeral artery'), ('FJ2291', 'Posterior circumflex humeral artery'),
       ('FJ2343', 'Common palmar digital artery'), ('FJ2344', 'Common palmar digital artery'), ('FJ2345', 'Common palmar digital artery'), ('FJ2370', 'Common palmar digital artery')]
ap, at = merge([prep(*dag(fj), 3000) for fj, _ in ART])
limb_keys = ['clavicle', 'scapula', 'humerus', 'ulna', 'radius', 'scaphoid', 'lunate', 'capitate', 'hamate', 'trapezium', 'mc1', 'mc2', 'mc3', 'mc4', 'mc5',
             'f2_p', 'f3_p', 'f4_p', 'f5_p', 'th_p']
art_chain = [SEG['girdle'], SEG['humerus'], SEG['ulna'], SEG['radius'], SEG['hand'], SEG['mc1'], SEG['th_p'], SEG['f2_p'], SEG['f3_p'], SEG['f4_p'], SEG['f5_p']]

# ---------------------------------------------------------------- nerves (Z-Anatomy, right side)
_BP = ['Roots_of_brachial_plexus', 'Superior_trunk_of_brachial_plexus', 'Middle_trunk_of_brachial_plexus', 'Inferior_trunk_of_brachial_plexus',
       'Anterior_division_of_superior_trunk_of_brachial_plexus', 'Posterior_division_of_superior_trunk_of_brachial_plexus',
       'Anterior_division_of_middle_trunk_of_brachial_plexus', 'Posterior_division_of_middle_trunk_of_brachial_plexus',
       'Anterior_division_of_inferior_trunk_of_brachial_plexus', 'Posterior_division_of_inferior_trunk_of_brachial_plexus',
       'Posterior_cord_of_brachial_plexus']
NERVES = [(k, l, [p + '_r' for p in ps], m, par) for k, l, ps, m, par in [
    ('plexus', 'Brachial plexus', _BP, 'brachial plexus', None),
    ('musculocutaneous', 'Musculocutaneous nerve', ['Musculocutaneous_nerve'], 'musculocutaneous', 'plexus'),
    ('axillary', 'Axillary nerve', ['Axillary_nerve', 'Muscular_branches_of_axillary_nerve'], 'axillary', 'plexus'),
    ('radial', 'Radial nerve', ['Radial_nerve', 'Muscular_branches_of_radial_nerve'], 'radial', 'plexus'),
    ('radial_deep', 'Deep branch of the radial nerve', ['Deep_branch_of_radial_nerve', 'Posterior_interosseous_nerve_of_forearm'], 'deep branch of (the )?radial|posterior interosseous', 'radial'),
    ('median', 'Median nerve', ['Median_nerve', 'Muscular_branches_of_median_nerve'], 'median', 'plexus'),
    ('ain', 'Anterior interosseous nerve', ['Anterior_interosseous_nerve_of_forearm'], 'anterior interosseous', 'median'),
    ('ulnar', 'Ulnar nerve', ['Ulnar_nerve', 'Muscular_branches_of_ulnar_nerve'], 'ulnar', 'plexus'),
    ('ulnar_deep', 'Deep branch of the ulnar nerve', ['Deep_branch_of_ulnar_nerve'], 'deep branch of (the )?ulnar', 'ulnar'),
    ('ulnar_sup', 'Superficial branch of the ulnar nerve', ['Superficial_branch_of_ulnar_nerve'], 'superficial branch of (the )?ulnar', 'ulnar'),
    ('suprascapular', 'Suprascapular nerve', ['Suprascapular_nerve'], 'suprascapular', 'plexus'),
    ('subscapular', 'Upper and lower subscapular nerves', ['Superior_subscapular_nerve', 'Inferior_subscapular_nerve'], 'subscapular nerve', 'plexus'),
    ('thoracodorsal', 'Thoracodorsal nerve', ['Thoracodorsal_nerve'], 'thoracodorsal', 'plexus'),
    ('lat_pectoral', 'Lateral pectoral nerve', ['Lateral_pectoral_nerve'], 'lateral pectoral', 'plexus'),
    ('med_pectoral', 'Medial pectoral nerve', ['Medial_pectoral_nerve'], 'medial pectoral', 'plexus'),
    ('subclavius', 'Nerve to subclavius', ['Subclavian_nerve'], 'subclavius', 'plexus'),
    ('long_thoracic', 'Long thoracic nerve', ['Long_thoracic_nerve'], 'long thoracic', None),
    ('dorsal_scapular', 'Dorsal scapular nerve', ['Dorsal_scapular_nerve'], 'dorsal scapular', None),
    ('accessory', 'Spinal accessory nerve (CN XI)', ['Accessory_nerve_XI'], 'accessory nerve', None)]]
NERVE_CHAIN = [SEG['trunk']] + art_chain
ART_LABEL = 'Arteries of the upper limb'
CREDIT = ['Bones, muscles and arteries: BodyParts3D, (c) The Database Center for Life Science, licensed under CC BY 4.0. '
          'Smoothed, recoloured, rigged and animated by StewardMD.',
          'Latissimus dorsi: Z-Anatomy (Lluis Vinent Juanico, Gauthier Kervyn), CC BY-SA 4.0, built on BodyParts3D.']
MARKS = dict(gh=gh, gh_r=gh_r, elbow=elbow, wrist=wrist, sc=sc, ac=ac)
