"""AnatoMotion limb file: the lower limb (right side). Runs inside anatomotion_build.py (LIMB=lower)."""
NAME, REGION = 'lower-limb', 'lower_limb'

# ---------------------------------------------------------------- skeleton
# seg: rigid body the bone rides on. 0 pelvis (with sacrum and lumbar spine), 1 femur, 2 leg (tibia, fibula, patella),
# 3 foot (tarsals, metatarsals), 4-5 big toe (proximal, distal), 6 toes 2 to 5 (all their phalanges, bend at the MTP joints).
SEGS = ['pelvis', 'femur', 'leg', 'foot', 'hx_p', 'hx_d', 'toes']
PARENT = [-1, 0, 1, 2, 3, 4, 3]
SEG = {s: i for i, s in enumerate(SEGS)}

BONES = [  # key, FJ, seg, label (shown on tap), context?
    ('l1', 'FJ3157', 'pelvis', 'L1 vertebra', 1), ('l2', 'FJ3159', 'pelvis', 'L2 vertebra', 1), ('l3', 'FJ3162', 'pelvis', 'L3 vertebra', 1),
    ('l4', 'FJ3165', 'pelvis', 'L4 vertebra', 1), ('l5', 'FJ3168', 'pelvis', 'L5 vertebra', 1), ('t12', 'FJ3156', 'pelvis', 'T12 vertebra', 1),
    ('sacrum', 'FJ3393', 'pelvis', 'Sacrum', 1),
    ('hip', 'FJ3152', 'pelvis', 'Hip bone', 0),
    ('femur', 'FJ3365', 'femur', 'Femur', 0),
    ('patella', 'FJ3381', 'leg', 'Patella', 0), ('tibia', 'FJ3387', 'leg', 'Tibia', 0), ('fibula', 'FJ3366', 'leg', 'Fibula', 0),
    ('talus', 'FJ3385', 'foot', 'Talus', 0), ('calcaneus', 'FJ3360', 'foot', 'Calcaneus', 0), ('navicular', 'FJ3308', 'foot', 'Navicular', 0),
    ('cuboid', 'FJ3364', 'foot', 'Cuboid', 0), ('cun_med', 'FJ3377', 'foot', 'Medial cuneiform', 0),
    ('cun_int', 'FJ3370', 'foot', 'Intermediate cuneiform', 0), ('cun_lat', 'FJ3373', 'foot', 'Lateral cuneiform', 0),
    ('mt1', 'FJ3351', 'foot', '1st metatarsal', 0), ('mt2', 'FJ3353', 'foot', '2nd metatarsal', 0), ('mt3', 'FJ3355', 'foot', '3rd metatarsal', 0),
    ('mt4', 'FJ3357', 'foot', '4th metatarsal', 0), ('mt5', 'FJ3359', 'foot', '5th metatarsal', 0),
    ('hx_p', 'FJ3310', 'hx_p', 'Proximal phalanx of big toe', 0), ('hx_d', 'FJ3192', 'hx_d', 'Distal phalanx of big toe', 0),
    ('t2_p', 'FJ3319', 'toes', 'Proximal phalanx of 2nd toe', 0), ('t2_m', 'FJ3300', 'toes', 'Middle phalanx of 2nd toe', 0), ('t2_d', 'FJ3189', 'toes', 'Distal phalanx of 2nd toe', 0),
    ('t3_p', 'FJ3320', 'toes', 'Proximal phalanx of 3rd toe', 0), ('t3_m', 'FJ3301', 'toes', 'Middle phalanx of 3rd toe', 0), ('t3_d', 'FJ3190', 'toes', 'Distal phalanx of 3rd toe', 0),
    ('t4_p', 'FJ3321', 'toes', 'Proximal phalanx of 4th toe', 0), ('t4_m', 'FJ3302', 'toes', 'Middle phalanx of 4th toe', 0), ('t4_d', 'FJ3191', 'toes', 'Distal phalanx of 4th toe', 0),
    ('t5_p', 'FJ3324', 'toes', 'Proximal phalanx of little toe', 0), ('t5_m', 'FJ3305', 'toes', 'Middle phalanx of little toe', 0), ('t5_d', 'FJ3195', 'toes', 'Distal phalanx of little toe', 0),
]
BONE = {}
for key, fj, seg, label, ctx in BONES:
    p, t = dag(fj) if ctx else load(fj)
    p, t = prep(p, t, 0 if ctx else (7000 if seg in ('femur', 'leg') or key == 'hip' else 2800))
    BONE[key] = dict(key=key, fj=fj, seg=SEG[seg], label=label, ctx=ctx, pos=p, tri=t)

GROUP = {
    'lumbar_spine': ['t12', 'l1', 'l2', 'l3', 'l4', 'l5'],
    'metatarsals': ['mt1', 'mt2', 'mt3', 'mt4', 'mt5'], 'lateral_metatarsals': ['mt3', 'mt4', 'mt5'],
    'toe_phalanges': ['t%d_%s' % (i, s) for i in range(2, 6) for s in 'pmd'],
    'toe_middle': ['t2_m', 't3_m', 't4_m', 't5_m'], 'toe_distal': ['t2_d', 't3_d', 't4_d', 't5_d'], 'toe_proximal': ['t2_p', 't3_p', 't4_p', 't5_p'],
    'sole_mid': ['cuboid', 'cun_lat', 'cun_int', 'mt2', 'mt3', 'mt4'],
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
Fm = lm('femur'); ftop = Fm[Fm[:, 1] > Fm[:, 1].max() - 0.06]
fhead = ftop[ftop[:, 0] > np.percentile(ftop[:, 0], 60)]                          # the head points to the midline (+x)
hipc, hip_r = sphere_fit(fhead)
fd = Fm[Fm[:, 1] < Fm[:, 1].min() + 0.03]; xm = np.median(fd[:, 0])
c_lat, _ = sphere_fit(fd[fd[:, 0] < xm]); c_med, _ = sphere_fit(fd[fd[:, 0] >= xm])
knee = (c_lat + c_med) / 2
Tb = lm('tibia'); Fb = lm('fibula')
mmal = Tb[Tb[:, 1] < Tb[:, 1].min() + 0.006].mean(0); lmal = Fb[Fb[:, 1] < Fb[:, 1].min() + 0.006].mean(0)
ankle = (mmal + lmal) / 2 + np.array([0, 0.012, 0])                               # the axis runs just above the malleolar tips
heel = lm('calcaneus').mean(0)
mt_heads = {k: ends(lm(k), heel)[1] for k in ('mt1', 'mt2', 'mt3', 'mt4', 'mt5')}
toe_tip = ends(lm('hx_d'), heel)[1]
ta = lm('talus'); talus_head = ends(ta, heel)[1]
sole = lm('calcaneus')[np.argmin(lm('calcaneus')[:, 1])]
J['hip'] = dict(seg='femur', pivot=hipc, dofs={
    'flex': orient(X, hipc, knee, Z), 'abd': orient(Z, hipc, knee, -X),
    'lrot': orient(knee - hipc, hipc, knee + 0.05 * Z, -X)})
J['knee'] = dict(seg='leg', pivot=knee, dofs={'flex': orient(c_med - c_lat, knee, ankle, -Z),
                                              'lrot': orient(knee - ankle, knee, ankle + 0.05 * Z, -X)})
J['ankle'] = dict(seg='foot', pivot=ankle, dofs={'df': orient(lmal - mmal, ankle, mt_heads['mt2'], Y)})
J['subtalar'] = dict(seg='foot', pivot=talus_head, dofs={'inv': orient(unit(talus_head - heel), talus_head, sole + 0.0 * Y, X)})
hx_base = ends(lm('hx_p'), heel)[0]; hx_ip = (ends(lm('hx_p'), heel)[1] + ends(lm('hx_d'), heel)[0]) / 2
mtp1 = (mt_heads['mt1'] + hx_base) / 2
J['mtp1'] = dict(seg='hx_p', pivot=mtp1, dofs={'flex': orient(X, mtp1, toe_tip, -Y)})
J['ip1'] = dict(seg='hx_d', pivot=hx_ip, dofs={'flex': orient(X, hx_ip, toe_tip, -Y)})
mtp = np.mean([(mt_heads['mt%d' % i] + ends(lm('t%d_p' % i), heel)[0]) / 2 for i in (2, 3, 4, 5)], 0)
t_tip = np.mean([ends(lm('t%d_d' % i), heel)[1] for i in (2, 3, 4, 5)], 0)
J['mtp'] = dict(seg='toes', pivot=mtp, dofs={'flex': orient(mt_heads['mt2'] - mt_heads['mt5'], mtp, t_tip, -Y)})

# ---------------------------------------------------------------- muscles
# id (= dataset id), meshes (BodyParts3D FJ, right side picked by position; ZA: Z-Anatomy), origin bones, insertion bones.
MUSCLES = [
    ('gluteus_maximus', ['FJ1418'], ['hip', 'sacrum'], ['femur']),
    ('gluteus_medius', ['FJ1419'], ['hip'], ['femur']),
    ('gluteus_minimus', ['FJ1420'], ['hip'], ['femur']),
    ('tensor_fasciae_latae', ['FJ1438'], ['hip'], ['tibia']),
    ('piriformis', ['FJ1428'], ['sacrum'], ['femur']),
    ('gemellus_superior', ['FJ1417'], ['hip'], ['femur']),
    ('obturator_internus', ['FJ1426'], ['hip'], ['femur']),
    ('gemellus_inferior', ['FJ1416'], ['hip'], ['femur']),
    ('quadratus_femoris', ['FJ1432'], ['hip'], ['femur']),
    ('obturator_externus', ['FJ1425'], ['hip'], ['femur']),
    ('iliacus', ['FJ1422'], ['hip'], ['femur']),
    ('psoas_major', ['FJ1431'], ['lumbar_spine'], ['femur']),
    ('sartorius', ['FJ1434'], ['hip'], ['tibia']),
    ('rectus_femoris', ['FJ1433'], ['hip'], ['patella', 'tibia']),
    ('vastus_lateralis', ['FJ1442'], ['femur'], ['patella', 'tibia']),
    ('vastus_medialis', ['FJ1443'], ['femur'], ['patella', 'tibia']),
    ('vastus_intermedius', ['FJ1441'], ['femur'], ['patella', 'tibia']),
    ('pectineus', ['FJ1427'], ['hip'], ['femur']),
    ('adductor_longus', ['FJ1402'], ['hip'], ['femur']),
    ('adductor_brevis', ['FJ1401'], ['hip'], ['femur']),
    ('adductor_magnus', ['FJ1403', 'FJ1404'], ['hip'], ['femur']),
    ('gracilis', ['FJ1421'], ['hip'], ['tibia']),
    ('biceps_femoris', ['FJ1395', 'FJ1444'], ['hip', 'femur'], ['fibula']),
    ('semitendinosus', ['FJ1436'], ['hip'], ['tibia']),
    ('semimembranosus', ['FJ1435'], ['hip'], ['tibia']),
    ('tibialis_anterior', ['FJ1439'], ['tibia'], ['cun_med', 'mt1']),
    ('extensor_hallucis_longus', ['FJ1408'], ['fibula'], ['hx_d']),
    ('extensor_digitorum_longus', ['FJ1406'], ['tibia', 'fibula'], ['toe_middle', 'toe_distal']),
    ('fibularis_tertius', ['FJ1411'], ['fibula'], ['mt5']),
    ('fibularis_longus', ['FJ1410'], ['fibula', 'tibia'], ['cun_med', 'mt1']),
    ('fibularis_brevis', ['FJ1409'], ['fibula'], ['mt5']),
    ('gastrocnemius', ['FJ1394', 'FJ1397'], ['femur'], ['calcaneus']),
    ('soleus', ['FJ1437'], ['tibia', 'fibula'], ['calcaneus']),
    ('plantaris', ['FJ1429'], ['femur'], ['calcaneus']),
    ('popliteus', ['FJ1430'], ['femur'], ['tibia']),
    ('flexor_hallucis_longus', ['FJ1415'], ['fibula'], ['hx_d']),
    ('flexor_digitorum_longus', ['FJ1414'], ['tibia'], ['toe_distal']),
    ('tibialis_posterior', ['FJ1440'], ['tibia', 'fibula'], ['navicular', 'cun_med']),
    ('extensor_digitorum_brevis', ['ZA:ZA_Extensor_digitorum_brevis_r'], ['calcaneus'], ['toe_proximal']),
    ('extensor_hallucis_brevis', ['FJ1407'], ['calcaneus'], ['hx_p']),
    ('abductor_hallucis', ['FJ1400'], ['calcaneus'], ['hx_p']),
    ('flexor_digitorum_brevis', ['FJ1413'], ['calcaneus'], ['toe_middle']),
    ('abductor_digiti_minimi_foot', ['FJ1390'], ['calcaneus'], ['t5_p']),
    ('quadratus_plantae', ['FJ1412'], ['calcaneus'], ['sole_mid']),
    ('lumbricals_foot', ['FJ1383', 'FJ1385', 'FJ1387', 'FJ1389'], ['sole_mid'], ['toe_proximal']),
    ('flexor_hallucis_brevis', ['FJ1393', 'FJ1396'], ['cuboid', 'cun_lat'], ['hx_p']),
    ('adductor_hallucis', ['FJ1398', 'FJ1445'], ['mt2', 'mt3', 'mt4'], ['hx_p']),
    ('flexor_digiti_minimi_brevis_foot', ['FJ1391'], ['mt5'], ['t5_p']),
    ('plantar_interossei', ['FJ1384', 'FJ1386', 'FJ1388'], ['lateral_metatarsals'], ['toe_proximal']),
    ('dorsal_interossei_foot', ['ZA:ZA_Dorsal_interossei_muscles_of_foot_r'], ['metatarsals'], ['toe_proximal']),
]
ZA_REF = ('femur', 'ZA_Femur_r')
MUSCLES = [(m, f + ['FJ1405'], o, i) if m == 'gastrocnemius' else (m, f, o, i) for m, f, o, i in MUSCLES]   # its belly + the calcaneal tendon

# Tendons that wrap a joint: a straight origin-insertion line would cut through bone and get the length change wrong.
# Quadriceps run over the front of the femoral condyles (the patella slides there); the long toe flexors run under
# the metatarsal heads.
_fd = Fm[(Fm[:, 1] < knee[1] + 0.05) & (Fm[:, 1] > knee[1] - 0.005)]
trochlea = _fd[_fd[:, 2] > _fd[:, 2].max() - 0.005].mean(0)
def _under_head(k):
    P = lm(k); hd = P[np.linalg.norm(P - mt_heads[k], axis=1) < 0.012]
    return hd[hd[:, 1] < hd[:, 1].min() + 0.003].mean(0) - np.array([0, 0.004, 0])
VIA = {m: (trochlea, 'femur') for m in ('rectus_femoris', 'vastus_lateralis', 'vastus_medialis', 'vastus_intermedius')}
VIA['flexor_hallucis_longus'] = (_under_head('mt1'), 'foot')
VIA['flexor_digitorum_longus'] = ((_under_head('mt2') + _under_head('mt3')) / 2, 'foot')

# ---------------------------------------------------------------- arteries
ART = [('FJ3567', 'External iliac artery'), ('FJ2143', 'Femoral artery'), ('FJ2158', 'Lateral circumflex femoral artery'),
       ('FJ2057', 'Lateral circumflex femoral artery'), ('FJ2170', 'Popliteal artery'), ('FJ2130', 'Anterior tibial artery'),
       ('FJ2172', 'Posterior tibial artery'), ('FJ2055', 'Dorsalis pedis artery'), ('FJ2133', 'Arcuate artery'),
       ('FJ2136', 'Deep plantar artery'), ('FJ2164', 'Medial plantar artery'), ('FJ2159', 'Lateral plantar artery')]
ap, at = merge([prep(*dag(fj), 3000) for fj, _ in ART])
limb_keys = ['hip', 'femur', 'tibia', 'fibula', 'patella', 'talus', 'calcaneus', 'navicular', 'cuboid', 'cun_med', 'cun_int', 'cun_lat',
             'mt1', 'mt2', 'mt3', 'mt4', 'mt5', 'hx_p', 't2_p', 't3_p', 't4_p', 't5_p']
art_chain = [SEG['pelvis'], SEG['femur'], SEG['leg'], SEG['foot'], SEG['hx_p'], SEG['toes']]

# ---------------------------------------------------------------- nerves (Z-Anatomy, right side)
NERVES = [(k, l, [p + '_r' for p in ps], m, par) for k, l, ps, m, par in [
    ('femoral', 'Femoral nerve', ['Femoral_nerve'], 'femoral nerve', None),
    ('obturator', 'Obturator nerve', ['Obturator_nerve', 'Anterior_branch_of_obturator_nerve', 'Posterior_branch_of_obturator_nerve'], 'obturator nerve', None),
    ('sup_gluteal', 'Superior gluteal nerve', ['Superior_gluteal_nerve'], 'superior gluteal', None),
    ('piriformis', 'Nerve to piriformis', ['Nerve_to_piriformis_muscle'], 'nerve to piriformis', None),
    ('quadratus_femoris', 'Nerve to quadratus femoris', ['Nerve_to_quadratus_femoris_muscle'], 'quadratus femoris', None),
    ('sciatic', 'Sciatic nerve', ['Sciatic_nerve'], 'sciatic', None),
    ('tibial', 'Tibial nerve', ['Tibial_nerve'], 'tibial nerve', 'sciatic'),
    ('med_plantar', 'Medial plantar nerve', ['Medial_plantar_nerve'], 'medial plantar', 'tibial'),
    ('lat_plantar', 'Lateral plantar nerve', ['Lateral_plantar_nerve'], 'lateral plantar', 'tibial'),
    ('common_fibular', 'Common fibular nerve', ['Common_fibular_nerve'], 'common fibular', 'sciatic'),
    ('deep_fibular', 'Deep fibular nerve', ['Deep_fibular_nerve', 'Muscular_branches_of_deep_fibular_nerve'], 'deep fibular', 'common_fibular'),
    ('sup_fibular', 'Superficial fibular nerve', ['Superficial_fibular_nerve'], 'superficial fibular', 'common_fibular')]]
ART_LABEL = 'Arteries of the lower limb'
CREDIT = ['Bones, muscles and arteries: BodyParts3D, (c) The Database Center for Life Science, licensed under CC BY 4.0. '
          'Smoothed, recoloured, rigged and animated by StewardMD.',
          'Extensor digitorum brevis and dorsal interossei of the foot: Z-Anatomy (Lluis Vinent Juanico, Gauthier Kervyn), '
          'CC BY-SA 4.0, built on BodyParts3D.']
MARKS = dict(hip=hipc, hip_r=hip_r, knee=knee, ankle=ankle)
