"""AnatoMotion limb file: back and trunk (spine, rib cage, abdominal wall, diaphragm, pelvic floor; right-side muscles,
the diaphragm whole). Runs inside anatomotion_build.py (LIMB=trunk)."""
NAME, REGION = 'trunk', 'trunk'

# ---------------------------------------------------------------- skeleton
# seg 0 pelvis (both hip bones, sacrum, coccyx); 1-17 one segment per vertebra, L5 up to T1, each on the one below;
# 18-29 right ribs 1-12 and 30-41 left ribs 1-12, each on its own thoracic vertebra (costal cartilages ride with
# their rib); 42 sternum (on T4, tilts forward and up with the ribs); 43 the central tendon of the diaphragm
# (on T10, moves down when the diaphragm contracts).
VERT = [('l5', 'FJ3168', 'L5 vertebra'), ('l4', 'FJ3165', 'L4 vertebra'), ('l3', 'FJ3162', 'L3 vertebra'),
        ('l2', 'FJ3159', 'L2 vertebra'), ('l1', 'FJ3157', 'L1 vertebra'), ('t12', 'FJ3156', 'T12 vertebra'),
        ('t11', 'FJ3155', 'T11 vertebra'), ('t10', 'FJ3154', 'T10 vertebra'), ('t9', 'FJ3175', 'T9 vertebra'),
        ('t8', 'FJ3174', 'T8 vertebra'), ('t7', 'FJ3173', 'T7 vertebra'), ('t6', 'FJ3171', 'T6 vertebra'),
        ('t5', 'FJ3169', 'T5 vertebra'), ('t4', 'FJ3166', 'T4 vertebra'), ('t3', 'FJ3163', 'T3 vertebra'),
        ('t2', 'FJ3160', 'T2 vertebra'), ('t1', 'FJ3158', 'T1 vertebra')]
RIB_R = ['FJ3334', 'FJ3336', 'FJ3338', 'FJ3340', 'FJ3342', 'FJ3344', 'FJ3346', 'FJ3347', 'FJ3348', 'FJ3330', 'FJ3331', 'FJ3332']
RIB_L = ['FJ3228', 'FJ3229', 'FJ3230', 'FJ3231', 'FJ3232', 'FJ3233', 'FJ3234', 'FJ3235', 'FJ3236', 'FJ3225', 'FJ3226', 'FJ3227']
CC_R = ['FJ3333', 'FJ3335', 'FJ3337', 'FJ3339', 'FJ3341', 'FJ3343', 'FJ3345']
CC_L = ['FJ3239', 'FJ3242', 'FJ3245', 'FJ3248', 'FJ3251', 'FJ3254', 'FJ3255']
ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th']

SEGS = ['pelvis'] + [v[0] for v in VERT] + ['rr%d' % i for i in range(1, 13)] + ['lr%d' % i for i in range(1, 13)] + ['sternum', 'dome']
SEG = {s: i for i, s in enumerate(SEGS)}
PARENT = [-1] + list(range(0, 17)) + [SEG['t%d' % i] for i in range(1, 13)] * 2 + [SEG['t4'], SEG['t10']]

BONES = [('hip', 'FJ3152', 'pelvis', 'Right hip bone', 0), ('hip_l', 'FJ3288', 'pelvis', 'Left hip bone', 0),
         ('sacrum', 'FJ3393', 'pelvis', 'Sacrum', 0)]
BONES += [(k, fj, k, lab, 0) for k, fj, lab in VERT]
BONES += [('rr%d' % (i + 1), fj, 'rr%d' % (i + 1), 'Right %s rib' % ORD[i], 0) for i, fj in enumerate(RIB_R)]
BONES += [('lr%d' % (i + 1), fj, 'lr%d' % (i + 1), 'Left %s rib' % ORD[i], 0) for i, fj in enumerate(RIB_L)]
BONES += [('rc%d' % (i + 1), fj, 'rr%d' % (i + 1), 'Right %s costal cartilage' % ORD[i], 0) for i, fj in enumerate(CC_R)]
BONES += [('lc%d' % (i + 1), fj, 'lr%d' % (i + 1), 'Left %s costal cartilage' % ORD[i], 0) for i, fj in enumerate(CC_L)]
BONES += [('manubrium', 'FJ3290', 'sternum', 'Manubrium of sternum', 0), ('sternum_body', 'FJ3178', 'sternum', 'Body of sternum', 0),
          ('xiphoid', 'FJ3153', 'sternum', 'Xiphoid process', 0)]
BONE = {}
for key, fj, seg, label, ctx in BONES:
    p, t = load(fj)
    p, t = prep(p, t, 5000 if seg == 'pelvis' else 2600)
    BONE[key] = dict(key=key, fj=fj, seg=SEG[seg], label=label, ctx=ctx, pos=p, tri=t)
# coccyx: Z-Anatomy (BodyParts3D has none), shifted by the measured Z-Anatomy -> BodyParts3D hip bone offset
_zh, _zt, _ = za_part('ZA_Hip_bone_r'); _off = BONE['hip']['pos'].mean(0) - weld(_zh, _zt)[0].mean(0)
_cp, _ct, _ = za_part('ZA_Coccyx'); _cp, _ct = prep(_cp + _off, _ct, 1500)
BONE['coccyx'] = dict(key='coccyx', fj='ZA_Coccyx', seg=0, label='Coccyx', ctx=0, pos=_cp, tri=_ct)

GROUP = {
    'lumbar': ['l1', 'l2', 'l3', 'l4', 'l5'], 'thoracic': ['t%d' % i for i in range(1, 13)],
    'lower_thoracic': ['t7', 't8', 't9', 't10', 't11', 't12'], 'upper_lumbar': ['l1', 'l2', 'l3'],
    'ribs_r': ['rr%d' % i for i in range(1, 13)], 'ribs_r_up': ['rr%d' % i for i in range(1, 12)], 'ribs_r_low': ['rr%d' % i for i in range(2, 13)],
    'ribs_r_5_12': ['rr%d' % i for i in range(5, 13)], 'ribs_r_1_6': ['rr%d' % i for i in range(1, 7)], 'ribs_r_7_12': ['rr%d' % i for i in range(7, 13)], 'ribs_r_2_5': ['rr2', 'rr3', 'rr4', 'rr5'],
    'ribs_r_9_12': ['rr9', 'rr10', 'rr11', 'rr12'], 'ribs_r_10_12': ['rr10', 'rr11', 'rr12'],
    'ribs_7_12_both': ['rr%d' % i for i in range(7, 13)] + ['lr%d' % i for i in range(7, 13)] + ['rc7', 'lc7'],
    'cart_r_5_7': ['rc5', 'rc6', 'rc7'], 'cart_r_2_6': ['rc2', 'rc3', 'rc4', 'rc5', 'rc6'],
    'sternum_all': ['manubrium', 'sternum_body', 'xiphoid'], 'sternum_low': ['sternum_body', 'xiphoid'],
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

def body_of(key):
    """the vertebral body: the front part of the vertebra"""
    P = lm(key); return P[P[:, 2] > np.percentile(P[:, 2], 62)]

J = {}
# Each vertebra turns on the disc below it: pivot at the centre of its body's lower surface.
# flex: bends forward; lat: bends to the right side; rot: turns the front of the body to the right.
for i, (k, _, _) in enumerate(VERT):
    B = body_of(k); low = B[B[:, 1] < B[:, 1].min() + 0.004]
    pv = np.array([0.0, low[:, 1].mean(), B[:, 2].mean()])
    up = pv + 0.1 * Y
    J['v_' + k] = dict(seg=k, pivot=pv, dofs={'flex': orient(X, pv, up, Z), 'lat': orient(Z, pv, up, -X),
                                            'rot': orient(Y, pv, pv + 0.1 * Z, -X)})

# Ribs turn on their joints with the vertebra (head and tubercle). The axis runs along the neck for the upper ribs
# (pump handle: the front end and sternum go forward and up) and swings towards the line from head to front end for
# the lower ribs (bucket handle: the side of the rib goes out and up).
RIBF = {}
for side, sgn in (('r', -1), ('l', 1)):
    for n in range(1, 13):
        k = '%sr%d' % (side, n); P = lm(k); vc = lm('t%d' % n).mean(0)
        dv = np.linalg.norm(P - vc, axis=1)
        head = P[dv < dv.min() + 0.008].mean(0)
        front = P[np.argmax(P[:, 2])] if n < 11 else P[np.argmax(np.linalg.norm(P - head, axis=1))]
        neck = unit(np.array([sgn, 0, -0.35]))                                       # lateral and a little backwards
        w = np.clip((n - 3) / 6, 0, 1) * 0.65
        ax = unit((1 - w) * neck + w * unit(front - head))
        mid = P[np.argmax(np.linalg.norm(np.cross(P - head, ax), axis=1))]           # the point that swings most
        RIBF[k] = (head, front)
        J[k] = dict(seg=k, pivot=head, dofs={'elev': orient(ax, head, mid, Y)})
# the sternum rides forward and up on the upper ribs (pivot at the 2nd rib heads, transverse axis)
st_pv = (RIBF['rr2'][0] + RIBF['lr2'][0]) / 2
J['stern'] = dict(seg='sternum', pivot=st_pv, dofs={'elev': orient(X, st_pv, lm('xiphoid').mean(0), Z)})

# diaphragm: the central tendon is carried by a segment that turns about a transverse axis far behind it, so a small
# angle moves it straight down (about 2 cm for 1 degree)
_dp, _dt, _ = za_part('ZA_Diaphragm'); DIA, DIA_T = prep(_dp + _off, _dt, 9000)   # the same mesh the muscle uses
_top = DIA[DIA[:, 1] > DIA[:, 1].max() - 0.025]
_tc = _top.mean(0)
_sel = np.where(np.linalg.norm((DIA - _tc)[:, [0, 2]], axis=1) < 0.06)[0]
_sel = _sel[DIA[_sel, 1] > DIA[:, 1].max() - 0.035]
_keep = np.zeros(len(DIA), bool); _keep[_sel] = True
_tt = DIA_T[_keep[DIA_T].all(1)]; _u = np.unique(_tt); _rm = -np.ones(len(DIA), np.int64); _rm[_u] = np.arange(len(_u))
BONE['central_tendon'] = dict(key='central_tendon', fj='ZA_Diaphragm', seg=SEG['dome'], label='Central tendon of diaphragm', ctx=0,
                              pos=DIA[_u], tri=_rm[_tt], hide=1)
dome_pv = _tc - np.array([0, 0, 1.15])
J['dome'] = dict(seg='dome', pivot=dome_pv, dofs={'desc': orient(X, dome_pv, _tc, -Y)})

# ---------------------------------------------------------------- muscles
# id (= dataset id), meshes (BodyParts3D FJ, right side picked by position; W: kept whole; ZA: Z-Anatomy), origin bones,
# insertion bones.
MUSCLES = [
    # abdominal wall
    ('rectus_abdominis', ['ZA:ZA_Rectus_abdominis_muscle_r'], ['hip'], ['cart_r_5_7', 'xiphoid']),
    ('external_oblique', ['D:FJ1452'], ['ribs_r_5_12'], ['hip']),
    ('internal_oblique', ['ZA:ZA_Internal_abdominal_oblique_muscle_r'], ['hip'], ['ribs_r_10_12']),
    ('transversus_abdominis', ['ZA:ZA_Transversus_abdominis_muscle_r'], ['ribs_r_7_12'], ['hip']),
    ('pyramidalis', ['ZA:ZA_Pyramidalis_muscle_r'], ['hip'], ['hip']),
    ('quadratus_lumborum', ['ZA:ZA_Quadratus_lumborum_muscle_r'], ['hip'], ['rr12', 'upper_lumbar']),
    # thorax and breathing
    ('diaphragm', ['ZA:ZA_Diaphragm'], ['ribs_7_12_both', 'xiphoid', 'upper_lumbar'], ['central_tendon']),
    ('external_intercostals', ['FJ1451'], ['ribs_r_1_6'], ['ribs_r_7_12']),
    ('internal_intercostals', ['FJ1455'], ['ribs_r_7_12'], ['ribs_r_1_6']),
    ('innermost_intercostals', ['FJ1454'], ['ribs_r_7_12'], ['ribs_r_1_6']),
    ('transversus_thoracis', ['FJ1461'], ['sternum_low'], ['cart_r_2_6']),
    ('levatores_costarum', ['FJ1462', 'FJ1463'], ['thoracic'], ['ribs_r']),
    ('serratus_posterior_superior', ['FJ1542'], ['t1', 't2', 't3'], ['ribs_r_2_5']),
    ('serratus_posterior_inferior', ['FJ1541'], ['t11', 't12', 'l1', 'l2'], ['ribs_r_9_12']),
    # deep back
    ('iliocostalis', ['FJ1527', 'FJ1528'], ['hip', 'sacrum'], ['ribs_r']),
    ('longissimus', ['FJ1535'], ['sacrum', 'lumbar'], ['thoracic', 'ribs_r_up']),
    ('spinalis', ['FJ1544'], ['t11', 't12', 'l1', 'l2'], ['t2', 't3', 't4', 't5', 't6', 't7', 't8']),
    ('semispinalis_thoracis', ['FJ1540'], ['lower_thoracic'], ['t1', 't2', 't3', 't4', 't5', 't6']),
    ('multifidus', ['ZA:ZA_Multifidus_lumborum_muscle_r', 'ZA:ZA_Multifidus_thoracis_muscle_r'], ['sacrum', 'lumbar'], ['thoracic', 'lumbar']),
    ('rotatores', ['FJ1522', 'FJ1525'], ['lumbar', 'lower_thoracic'], ['t1', 't2', 't3', 't4', 't5', 't6']),
    ('interspinales', ['FJ1550', 'FJ1551'], ['l5', 'l4', 'l3'], ['l2', 'l1', 't12', 't11']),
    ('intertransversarii', ['FJ1547', 'FJ1548'], ['l5', 'l4'], ['l2', 'l1']),
    # pelvic floor
    ('levator_ani', ['FJ2549', 'FJ2550'], ['hip'], ['coccyx']),
    ('coccygeus', ['FJ2547'], ['hip'], ['sacrum', 'coccyx']),
]
ZA_REF = ('hip', 'ZA_Hip_bone_r')

# Lines of pull for the flat muscles, where the centroid of each attachment says little about the action:
# the external oblique pulls the lower ribs towards the front midline; the internal oblique pulls the lower ribs towards
# the back of the iliac crest and thoracolumbar fascia; an intercostal is shown by one fibre in the 6th space, at the side
# of the chest (external: down and forward from the 6th rib to the 7th; internal and innermost: up and forward).
def _near(pos, keys, r=0.012):
    d = mind(pos, bone_points(bones_of(keys))); return pos[d < max(r, np.percentile(d, 4))]
def _att_ext_oblique(pos):
    O = attach_ends(pos, bones_of(['ribs_r_5_12']), None)
    I = pos[pos[:, 0] > np.percentile(pos[:, 0], 97)].mean(0)                     # the most medial edge, at the linea alba side
    return O, bones_of(['ribs_r_5_12']), I, ['hip']
def _att_int_oblique(pos):
    P = _near(pos, ['hip']); O = P[P[:, 2] < np.percentile(P[:, 2], 12)].mean(0)    # back of the crest, thoracolumbar fascia
    return O, ['hip'], attach_ends(pos, bones_of(['ribs_r_10_12']), None), bones_of(['ribs_r_10_12'])
def _fibre(upper, lower, down):
    # one intercostal fibre at the side of the chest, running forward from the rib it starts on (origin)
    U = lm(upper); L = lm(lower)
    if down:                                                                      # external: down and forward, upper rib -> lower rib
        a = U[np.argmin(U[:, 0])]
        b = L[np.argmin(np.linalg.norm(L - (a + np.array([0, -0.03, 0.03])), axis=1))]
        return a, [upper], b, [lower]
    a = L[np.argmin(L[:, 0])]                                                     # internal: up and forward, lower rib -> upper rib
    b = U[np.argmin(np.linalg.norm(U - (a + np.array([0, 0.03, 0.03])), axis=1))]
    return a, [lower], b, [upper]
ATTACH = {'external_oblique': _att_ext_oblique, 'internal_oblique': _att_int_oblique,
          'external_intercostals': lambda pos: _fibre('rr6', 'rr7', True),
          'internal_intercostals': lambda pos: _fibre('rr6', 'rr7', False),
          'innermost_intercostals': lambda pos: _fibre('rr6', 'rr7', False)}


# ---------------------------------------------------------------- arteries
ART = [('FJ1931', 'Descending thoracic aorta'), ('FJ1932', 'Abdominal aorta'), ('FJ1961', 'Posterior intercostal arteries'),
       ('FJ1937', 'Internal thoracic artery'), ('FJ1936', 'Superior epigastric artery'), ('FJ3604', 'Inferior epigastric artery'),
       ('FJ1969', 'Musculophrenic artery'), ('FJ1967', 'Subcostal artery'), ('FJ3632', 'Lumbar arteries'), ('FJ3565', 'Common iliac artery')]
ap, at = merge([prep(*dag(fj), 1500) for fj, _ in ART])
limb_keys = ['hip', 'sacrum'] + [v[0] for v in VERT] + ['rr%d' % i for i in range(1, 13)] + ['sternum_body', 'xiphoid']
art_chain = [SEG['pelvis']] + [SEG[v[0]] for v in VERT] + [SEG['rr%d' % i] for i in range(1, 13)] + [SEG['sternum']]

# ---------------------------------------------------------------- nerves (Z-Anatomy, right side)
ZA_OFFSET = _off
NERVES = [(k, l, [p + '_r' for p in ps], m, par) for k, l, ps, m, par in [
    ('intercostal', 'Intercostal and subcostal nerves', ['Intercostal_nerves'], 'intercostal|thoracoabdominal|subcostal|lower six thoracic', None),
    ('iliohypogastric', 'Iliohypogastric nerve', ['Iliohypogastric_nerve'], 'iliohypogastric', None),
    ('ilioinguinal', 'Ilioinguinal nerve', ['Ilio_inguinal_nerve'], 'ilioinguinal|ilio-inguinal', None),
    ('pudendal', 'Pudendal nerve', ['Pudendal_nerve'], 'pudendal', None)]]
ART_LABEL = 'Arteries of the trunk wall'
CREDIT = ['Bones, muscles and arteries: BodyParts3D, (c) The Database Center for Life Science, licensed under CC BY 4.0. '
          'Smoothed, recoloured, rigged and animated by StewardMD.',
          'Diaphragm, coccygeus, rectus abdominis, internal oblique, transversus abdominis, pyramidalis, quadratus lumborum and '
          'multifidus: Z-Anatomy (Lluis Vinent Juanico, Gauthier Kervyn), CC BY-SA 4.0, built on BodyParts3D.']
MARKS = dict(l3=J['v_l3']['pivot'], t8=J['v_t8']['pivot'], dome=_tc)
