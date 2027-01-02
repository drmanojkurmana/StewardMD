"""AnatoMotion limb file: head and neck (cervical spine, skull, jaw, hyoid and larynx, face; right-side muscles).
Runs inside anatomotion_build.py (LIMB=head)."""
NAME, REGION = 'head-neck', 'head_neck'

# ---------------------------------------------------------------- skeleton
# 0 base (T1, T2, manubrium, clavicles, right scapula, left 1st and 2nd ribs); 1-2 right 1st and 2nd ribs (lift in deep
# breathing: scalenes); 3-7 C7 up to C3, 8 axis, 9 atlas, each on the one below; 10 skull; 11 mandible; 12 hyoid (on C4,
# slides up and forward); 13 larynx (on the hyoid); 14-19 soft-tissue points of the face that facial muscles pull
# (right mouth corner, upper lip, lower lip, chin, eyebrow, root of the nose), each a hidden marker on the skull.
SEGS = ['base', 'rib1', 'rib2', 'c7', 'c6', 'c5', 'c4', 'c3', 'axis', 'atlas', 'skull', 'mandible', 'hyoid', 'larynx',
        'mouth', 'lip_up', 'lip_lo', 'chin', 'brow', 'nose']
SEG = {s: i for i, s in enumerate(SEGS)}
PARENT = [-1, 0, 0, 0, 3, 4, 5, 6, 7, 8, 9, 10, SEG['c4'], SEG['hyoid']] + [SEG['skull']] * 6

SKULL = [('frontal', 'FJ3200', 'Frontal bone'), ('occipital', 'FJ3309', 'Occipital bone'), ('sphenoid', 'FJ3394', 'Sphenoid bone'),
         ('ethmoid', 'FJ3199', 'Ethmoid bone'), ('vomer', 'FJ3395', 'Vomer'),
         ('parietal_r', 'FJ3380', 'Right parietal bone'), ('parietal_l', 'FJ3274', 'Left parietal bone'),
         ('temporal_r', 'FJ3386', 'Right temporal bone'), ('temporal_l', 'FJ3281', 'Left temporal bone'),
         ('zygomatic_r', 'FJ3392', 'Right zygomatic bone'), ('zygomatic_l', 'FJ3287', 'Left zygomatic bone'),
         ('maxilla_r', 'FJ3375', 'Right maxilla'), ('maxilla_l', 'FJ3269', 'Left maxilla'),
         ('nasal_r', 'FJ3378', 'Right nasal bone'), ('nasal_l', 'FJ3272', 'Left nasal bone'),
         ('palatine_r', 'FJ3379', 'Right palatine bone'), ('palatine_l', 'FJ3273', 'Left palatine bone'),
         ('lacrimal_r', 'FJ3371', 'Right lacrimal bone'), ('lacrimal_l', 'FJ3265', 'Left lacrimal bone'),
         ('concha_r', 'FJ3369', 'Right inferior nasal concha'), ('concha_l', 'FJ3263', 'Left inferior nasal concha')]
BONES = [('t1', 'FJ3158', 'base', 'T1 vertebra', 0), ('t2', 'FJ3160', 'base', 'T2 vertebra', 0),
         ('manubrium', 'FJ3290', 'base', 'Manubrium of sternum', 0), ('sternum_body', 'FJ3178', 'base', 'Body of sternum', 0),
         ('clavicle', 'FJ3362', 'base', 'Right clavicle', 0), ('clavicle_l', 'FJ3237', 'base', 'Left clavicle', 0),
         ('scapula', 'FJ3384', 'base', 'Right scapula', 0),
         ('lr1', 'FJ3228', 'base', 'Left 1st rib', 0), ('lr2', 'FJ3229', 'base', 'Left 2nd rib', 0), ('lc1', 'FJ3239', 'base', 'Left 1st costal cartilage', 0),
         ('rr1', 'FJ3334', 'rib1', 'Right 1st rib', 0), ('rc1', 'FJ3333', 'rib1', 'Right 1st costal cartilage', 0), ('rr2', 'FJ3336', 'rib2', 'Right 2nd rib', 0),
         ('c7', 'FJ3172', 'c7', 'C7 vertebra', 0), ('c6', 'FJ3170', 'c6', 'C6 vertebra', 0), ('c5', 'FJ3167', 'c5', 'C5 vertebra', 0),
         ('c4', 'FJ3164', 'c4', 'C4 vertebra', 0), ('c3', 'FJ3161', 'c3', 'C3 vertebra', 0), ('axis', 'FJ3177', 'axis', 'Axis (C2)', 0),
         ('atlas', 'FJ3176', 'atlas', 'Atlas (C1)', 0)]
BONES += [(k, fj, 'skull', lab, 0) for k, fj, lab in SKULL]
BONES += [('mandible', 'FJ3289', 'mandible', 'Mandible', 0), ('hyoid', 'FJ2772', 'hyoid', 'Hyoid bone', 0),
          ('thyroid_cart', 'FJ2808', 'larynx', 'Thyroid cartilage', 0), ('cricoid', 'FJ2440', 'larynx', 'Cricoid cartilage', 0)]
BONE = {}
for key, fj, seg, label, ctx in BONES:
    p, t = load(fj)
    p, t = prep(p, t, 3000 if seg in ('skull', 'mandible', 'base') else 2200)
    BONE[key] = dict(key=key, fj=fj, seg=SEG[seg], label=label, ctx=ctx, pos=p, tri=t)
# teeth: upper set rides with the skull, lower set with the mandible
_tu, _tl = [], []
for p in ATL['parts']:
    if 'tooth' in p['name'].lower() and ' upper ' in ' ' + p['name'].lower() + ' ':
        _tu.append(prep(*dag(p['id']), 0))
    elif 'tooth' in p['name'].lower() and ' lower ' in ' ' + p['name'].lower() + ' ':
        _tl.append(prep(*dag(p['id']), 0))
_p, _t = merge(_tu); BONE['teeth_up'] = dict(key='teeth_up', fj='teeth', seg=SEG['skull'], label='Upper teeth', ctx=0, pos=_p, tri=_t)
_p, _t = merge(_tl); BONE['teeth_lo'] = dict(key='teeth_lo', fj='teeth', seg=SEG['mandible'], label='Lower teeth', ctx=0, pos=_p, tri=_t)

GROUP = {
    'skull_all': [k for k, _, _ in SKULL], 'cervical': ['c3', 'c4', 'c5', 'c6', 'c7'], 'cervical_up': ['axis', 'c3', 'c4'],
    'cervical_low': ['c5', 'c6', 'c7'], 'thoracic_up': ['t1', 't2'], 'sternum_up': ['manubrium'],
    'skull_back': ['occipital', 'temporal_r'], 'skull_side': ['temporal_r', 'parietal_r', 'frontal', 'sphenoid'],
    'cheek': ['zygomatic_r', 'maxilla_r'], 'maxilla': ['maxilla_r'],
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
R_SLIDE = 0.573                                                                   # 1 degree slides about 1 cm
def slide(c, d, u=None):
    """A joint that moves point c along direction d (a turn about an axis R_SLIDE away): (pivot, axis)."""
    d = unit(d); u = unit(np.cross(d, X) if u is None else u)
    if np.linalg.norm(np.cross(d, X)) < 1e-3 and u is None: u = unit(np.cross(d, Z))
    u = unit(u - d * np.dot(u, d)); p = np.asarray(c) - R_SLIDE * u
    return p, orient(np.cross(u, d), p, c, d)

def body_of(key):
    P = lm(key); return P[P[:, 2] > np.percentile(P[:, 2], 62)]
J = {}
for k in ('c7', 'c6', 'c5', 'c4', 'c3', 'axis'):
    B = body_of(k); low = B[B[:, 1] < B[:, 1].min() + 0.003]
    pv = np.array([0.0, low[:, 1].mean(), B[:, 2].mean()]); up = pv + 0.1 * Y
    J['v_' + k] = dict(seg=k, pivot=pv, dofs={'flex': orient(X, pv, up, Z), 'lat': orient(Z, pv, up, -X),
                                            'rot': orient(Y, pv, pv + 0.1 * Z, -X)})
# atlas turns on the dens (most of head turning); the skull nods and tilts on the atlas
At = lm('atlas'); ac = At.mean(0)
dens = lm('axis')[np.argmax(lm('axis')[:, 1])]
J['aa'] = dict(seg='atlas', pivot=np.array([0, ac[1], dens[2]]), dofs={'rot': orient(Y, np.array([0, ac[1], dens[2]]), ac + 0.1 * Z, -X)})
ao = np.array([0, At[:, 1].max(), ac[2]])
J['ao'] = dict(seg='skull', pivot=ao, dofs={'flex': orient(X, ao, ao + 0.1 * Y, Z), 'lat': orient(Z, ao, ao + 0.1 * Y, -X)})
# jaw: opening turns about an axis through both rami near the mandibular foramina (this moves the condyles forward as in
# life); protrusion slides it forward; a side shift turns it about the opposite condyle
Md = lm('mandible')
cond_r = Md[(Md[:, 0] < 0)][np.argmax(Md[(Md[:, 0] < 0)][:, 1])]; cond_l = Md[(Md[:, 0] > 0)][np.argmax(Md[(Md[:, 0] > 0)][:, 1])]
chin = Md[np.argmax(Md[:, 2])]
ram = (cond_r + cond_l) / 2 + np.array([0, -0.025, -0.004])
J['tmj'] = dict(seg='mandible', pivot=ram, dofs={'open': orient(X, ram, chin, -Y)})
_pp, _pa = slide(chin, Z, Y)
J['tmj_p'] = dict(seg='mandible', pivot=_pp, dofs={'prot': _pa})
J['tmj_s'] = dict(seg='mandible', pivot=cond_l, dofs={'side': orient(Y, cond_l, chin, X)})          # positive: chin to the left
# hyoid slides up and forward in swallowing; the larynx rises further towards it
Hy = lm('hyoid'); hc = Hy.mean(0); _hp, _ha = slide(hc, unit(Y + 0.35 * Z), X)
J['hy'] = dict(seg='hyoid', pivot=_hp, dofs={'elev': _ha})
Lx = lm('thyroid_cart'); lc = Lx.mean(0); _lp, _la = slide(lc, Y, X)
J['lx'] = dict(seg='larynx', pivot=_lp, dofs={'elev': _la})
# right 1st and 2nd ribs lift on their heads (scalenes in deep breathing)
for k, s in (('rr1', 'rib1'), ('rr2', 'rib2')):
    P = lm(k); vc = lm('t1' if k == 'rr1' else 't2').mean(0)
    dv = np.linalg.norm(P - vc, axis=1); head = P[dv < dv.min() + 0.008].mean(0)
    ax = unit(np.array([-1, 0, -0.35])); mid = P[np.argmax(np.linalg.norm(np.cross(P - head, ax), axis=1))]
    J[s] = dict(seg=s, pivot=head, dofs={'elev': orient(ax, head, mid, Y)})

# ---------------------------------------------------------------- muscles
MUSCLES = [
    # front and side of the neck
    ('sternocleidomastoid', ['ZA:ZA_Sternocleidomastoid_muscle_r'], ['manubrium', 'clavicle'], ['temporal_r', 'occipital']),
    ('scalenus_anterior', ['ZA:ZA_Scalenus_anterior_muscle_r'], ['c3', 'c4', 'c5', 'c6'], ['rr1']),
    ('scalenus_medius', ['ZA:ZA_Scalenus_medius_muscle_r'], ['axis', 'c3', 'c4', 'c5', 'c6', 'c7'], ['rr1']),
    ('scalenus_posterior', ['ZA:ZA_Scalenus_posterior_muscle_r'], ['c4', 'c5', 'c6'], ['rr2']),
    ('longus_colli', ['ZA:ZA_Longus_colli_muscle_r'], ['t1', 't2', 'c5', 'c6', 'c7'], ['atlas', 'axis', 'c3', 'c4']),
    ('longus_capitis', ['ZA:ZA_Longus_capitis_muscle_r'], ['c3', 'c4', 'c5', 'c6'], ['occipital']),
    ('platysma', ['ZA:ZA_Platysma_r'], ['clavicle'], ['mandible']),
    # hyoid and larynx
    ('digastric', ['ZA:ZA_Anterior_belly_of_digastric_muscle_r', 'ZA:ZA_Posterior_belly_of_digastric_muscle_r',
                   'ZA:ZA_Intermediate_tendon_of_digastric_muscle_r'], ['temporal_r'], ['mandible']),
    ('stylohyoid', ['ZA:ZA_Stylohyoid_muscle_r'], ['temporal_r'], ['hyoid']),
    ('mylohyoid', ['ZA:ZA_Mylohyoid_muscle_r'], ['mandible'], ['hyoid']),
    ('geniohyoid', ['ZA:ZA_Geniohyoid_muscle_r'], ['mandible'], ['hyoid']),
    ('sternohyoid', ['ZA:ZA_Sternohyoid_muscle_r'], ['manubrium', 'clavicle'], ['hyoid']),
    ('sternothyroid', ['ZA:ZA_Sternothyroid_muscle_r'], ['manubrium'], ['thyroid_cart']),
    ('thyrohyoid', ['ZA:ZA_Thyrohyoid_muscle_r'], ['thyroid_cart'], ['hyoid']),
    ('omohyoid', ['ZA:ZA_Omohyoid_muscle_r'], ['scapula'], ['hyoid']),
    # back of the neck
    ('splenius_capitis', ['ZA:ZA_Splenius_capitis_muscle_r'], ['c7', 't1', 't2'], ['skull_back']),
    ('splenius_cervicis', ['ZA:ZA_Splenius_colli_muscle_r'], ['t1', 't2'], ['atlas', 'axis', 'c3']),
    ('semispinalis_capitis', ['FJ1538'], ['t1', 't2', 'c4', 'c5', 'c6', 'c7'], ['occipital']),
    ('semispinalis_cervicis', ['ZA:ZA_Semispinalis_colli_muscle_r'], ['t1', 't2'], ['axis', 'c3', 'c4', 'c5']),
    ('longissimus_capitis', ['ZA:ZA_Longissimus_capitis_muscle_r'], ['t1', 't2', 'c4', 'c5', 'c6', 'c7'], ['temporal_r']),
    ('iliocostalis_cervicis', ['ZA:ZA_Iliocostalis_colli_muscle_r'], ['rr1', 'rr2', 't1'], ['c4', 'c5', 'c6']),
    ('rectus_capitis_posterior_major', ['FJ1589'], ['axis'], ['occipital']),
    ('rectus_capitis_posterior_minor', ['FJ1590'], ['atlas'], ['occipital']),
    ('obliquus_capitis_superior', ['ZA:ZA_Obliquus_superior_capitis_muscle_r'], ['atlas'], ['occipital']),
    ('obliquus_capitis_inferior', ['ZA:ZA_Obliquus_inferior_capitis_muscle_r'], ['axis'], ['atlas']),
    # chewing
    ('masseter', ['ZA:ZA_Superficial_part_of_masseter_r', 'ZA:ZA_Deep_part_of_masseter_r'], ['zygomatic_r', 'maxilla_r'], ['mandible']),
    ('temporalis', ['ZA:ZA_Temporalis_muscle_r'], ['skull_side'], ['mandible']),
    ('lateral_pterygoid', ['ZA:ZA_Superior_head_of_lateral_pterygoid_muscle_r', 'ZA:ZA_Inferior_head_of_lateral_pterygoid_muscle_r'], ['sphenoid'], ['mandible']),
    ('medial_pterygoid', ['ZA:ZA_Medial_pterygoid_muscle_r'], ['sphenoid', 'palatine_r', 'maxilla_r'], ['mandible']),
    # face (insertions are skin: the hidden markers of the mouth, lips, chin, eyebrow and nose)
    ('occipitofrontalis', ['ZA:ZA_Frontalis_muscle_r'], ['frontal'], ['m_brow']),
    ('orbicularis_oculi', ['ZA:ZA_Orbital_part_of_orbicularis_oculi_r', 'ZA:ZA_Palpebral_part_of_orbicularis_oculi_r'], ['frontal', 'maxilla_r', 'lacrimal_r'], ['frontal', 'maxilla_r']),
    ('corrugator_supercilii', ['ZA:ZA_Corrugator_supercilii_r'], ['frontal'], ['m_brow']),
    ('procerus', ['ZA:ZA_Procerus_muscle_r'], ['nasal_r'], ['m_nose']),
    ('nasalis', ['ZA:ZA_Nasalis_muscle_r'], ['maxilla_r'], ['maxilla_r']),
    ('orbicularis_oris', ['ZA:ZA_Orbicularis_oris_muscle_r'], ['maxilla_r', 'mandible'], ['m_mouth']),
    ('zygomaticus_major', ['ZA:ZA_Zygomaticus_major_muscle_r'], ['zygomatic_r'], ['m_mouth']),
    ('zygomaticus_minor', ['ZA:ZA_Zygomaticus_minor_muscle_r'], ['zygomatic_r'], ['m_lip_up']),
    ('levator_labii_superioris', ['ZA:ZA_Levator_labii_superioris_r'], ['maxilla_r'], ['m_lip_up']),
    ('levator_anguli_oris', ['ZA:ZA_Levator_anguli_oris_r'], ['maxilla_r'], ['m_mouth']),
    ('risorius', ['ZA:ZA_Risorius_muscle_r'], ['mandible'], ['m_mouth']),
    ('depressor_anguli_oris', ['ZA:ZA_Depressor_anguli_oris_r'], ['mandible'], ['m_mouth']),
    ('depressor_labii_inferioris', ['ZA:ZA_Depressor_labii_inferioris_r'], ['mandible'], ['m_lip_lo']),
    ('mentalis', ['ZA:ZA_Mentalis_muscle_r'], ['mandible'], ['m_chin']),
]
ZA_REF = ('mandible', 'ZA_Mandible')
# Z-Anatomy -> BodyParts3D offset (measured on the mandible) for the facial markers built below
_zm, _zt, _ = za_part('ZA_Mandible'); _off = BONE['mandible']['pos'].mean(0) - weld(_zm, _zt)[0].mean(0)
def _za(name, n=6000):
    p, t, _ = za_part(name); return prep(p + _off, t, n)

# Facial markers: the soft-tissue point each facial muscle pulls, as a small hidden patch on its own segment.
def _patch(P, T, sel, key, seg, label):
    keep = np.zeros(len(P), bool); keep[sel] = True
    tt = T[keep[T].all(1)]
    if not len(tt): tt = T[keep[T].any(1)]
    u = np.unique(tt); rm = -np.ones(len(P), np.int64); rm[u] = np.arange(len(u))
    BONE[key] = dict(key=key, fj='marker', seg=SEG[seg], label=label, ctx=0, pos=P[u], tri=rm[tt], hide=1)
    return P[u].mean(0)
_oo, _ot = _za('ZA_Orbicularis_oris_muscle_r')
_mc = _patch(_oo, _ot, np.argsort(_oo[:, 0])[:max(30, len(_oo) // 25)], 'm_mouth', 'mouth', 'Corner of the mouth (modiolus)')
_up = _oo[:, 1] > np.median(_oo[:, 1]); _lo = ~_up
_iu = np.where(_up)[0]; _il = np.where(_lo)[0]
_lu = _patch(_oo, _ot, _iu[np.argsort(-_oo[_iu, 2])[:max(30, len(_iu) // 6)]], 'm_lip_up', 'lip_up', 'Upper lip')
_ll = _patch(_oo, _ot, _il[np.argsort(-_oo[_il, 2])[:max(30, len(_il) // 6)]], 'm_lip_lo', 'lip_lo', 'Lower lip')
_me, _mt = _za('ZA_Mentalis_muscle_r')
_cn = _patch(_me, _mt, np.argsort(_me[:, 1])[:max(30, len(_me) // 5)], 'm_chin', 'chin', 'Skin of the chin')
_fr, _ft = _za('ZA_Frontalis_muscle_r')
_bw = _patch(_fr, _ft, np.argsort(_fr[:, 1])[:max(30, len(_fr) // 12)], 'm_brow', 'brow', 'Skin of the eyebrow')
_pr, _pt = _za('ZA_Procerus_muscle_r')
_ns = _patch(_pr, _pt, np.argsort(-_pr[:, 1])[:max(30, len(_pr) // 5)], 'm_nose', 'nose', 'Skin between the eyebrows')
# each marker slides the way its muscles pull it
def _sj(seg, c, dofs):
    out = {}
    piv = None
    for name, d in dofs.items():
        p, a = slide(c, d); out[name] = a; piv = p if piv is None else piv
    # all dofs of one marker share the first pivot: recompute their axes about that pivot
    for name, d in dofs.items():
        r = c - piv; a = unit(np.cross(r, unit(d)))
        out[name] = orient(a, piv, c, unit(d))
    J[seg] = dict(seg=seg, pivot=piv, dofs=out)
_lat = -X                                                                         # the right side of the face is at x < 0
_sj('mouth', _mc, {'smile': unit(Y * 0.8 + _lat * 0.6 - Z * 0.3), 'down': unit(-Y * 0.9 + _lat * 0.3), 'wide': unit(_lat - Z * 0.3)})
_sj('lip_up', _lu, {'up': unit(Y + 0.2 * _lat)})
_sj('lip_lo', _ll, {'down': unit(-Y + 0.2 * _lat), 'out': unit(Z + 0.2 * Y)})
_sj('chin', _cn, {'up': unit(Y + 0.3 * Z)})
_sj('brow', _bw, {'up': Y, 'down_in': unit(-Y * 0.6 - _lat * 0.8)})
_sj('nose', _ns, {'down': -Y})

# ---------------------------------------------------------------- arteries
ART = [('FJ1931', 'unused')]                                                      # replaced below
_art_names = {}
def _find(pat):
    import re as _re
    return [(p['id'], p['name']) for p in ATL['parts'] if _re.search(pat, p['name'], _re.I)]
ART = []
for pat in (r'^right common carotid artery$', r'^right external carotid artery$', r'^right internal carotid artery$',
            r'^right facial artery$', r'^right lingual artery$', r'^right superficial temporal artery$', r'^right occipital artery$',
            r'^right vertebral artery$', r'^right maxillary artery$', r'^right superior thyroid artery$'):
    ART += _find(pat)[:1]
ap, at = merge([prep(*dag(fj), 1500) for fj, _ in ART])
limb_keys = ['t1', 'manubrium', 'clavicle', 'c7', 'c6', 'c5', 'c4', 'c3', 'axis', 'atlas', 'mandible', 'hyoid'] + [k for k, _, _ in SKULL]
art_chain = [SEG['base'], SEG['c7'], SEG['c6'], SEG['c5'], SEG['c4'], SEG['c3'], SEG['axis'], SEG['atlas'], SEG['skull'], SEG['mandible']]

# ---------------------------------------------------------------- nerves (Z-Anatomy, right side)
ZA_OFFSET = _off
# Digastric: the intermediate tendon is held to the hyoid by a fibrous sling, so it rides the hyoid (swallowing lifts
# both bellies with it) and the muscle's length runs mastoid notch -> tendon -> digastric fossa.
_dgt, _dgtt, _ = za_part('ZA_Intermediate_tendon_of_digastric_muscle_r')
VIA = {'digastric': ((_dgt + _off).mean(0), 'hyoid')}
EXTRA = {'digastric': ('hyoid', 0.014)}
NERVES = [(k, l, [p + '_r' for p in ps], m, par) for k, l, ps, m, par in [
    ('facial', 'Facial nerve (CN VII)', ['Facial_nerve_VII'], 'facial nerve', None),
    ('v3', 'Mandibular nerve, motor part (CN V3)', ['Motor_root_of_trigeminal_nerve', 'Trigeminal_nerve_V', 'Anterior_division_of_mandibular_nerve'], 'CN V3|masseteric|pterygoid|deep temporal', None),
    ('mylohyoid', 'Nerve to mylohyoid', ['Nerve_to_mylohyoid_muscle'], 'mylohyoid', 'v3'),
    ('hypoglossal', 'Hypoglossal nerve (CN XII), carrying C1', ['Hypoglossal_nerve_XII'], 'hypoglossal', None),
    ('accessory', 'Spinal accessory nerve (CN XI)', ['Accessory_nerve_XI'], 'accessory nerve', None)]]
ART_LABEL = 'Arteries of the head and neck'
CREDIT = ['Bones, teeth, two neck muscles and arteries: BodyParts3D, (c) The Database Center for Life Science, licensed under '
          'CC BY 4.0. Smoothed, recoloured, rigged and animated by StewardMD.',
          'Muscles of the neck, jaw and face: Z-Anatomy (Lluis Vinent Juanico, Gauthier Kervyn), CC BY-SA 4.0, built on BodyParts3D.']
MARKS = dict(ao=ao, jaw=ram, chin=chin, hyoid=hc, mouth=_mc, brow=_bw)
