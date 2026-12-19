"""AnatoMotion: build anatomotion/muscles.json (facts + movement roles) for every limb that has a dataset.

Facts come from the AnatoMotion upper limb dataset (written from Gray's, Moore, Snell and B D Chaurasia; owner review of
a sample pending), passed in as SRC. This script adds what the app needs on top:
  roles   which movements each muscle powers (1 = main mover, 0.5 = helper), from the dataset's own `actions` lines
  colour  one rich colour per muscle for the 3D view
  owner decisions: 2026-12-19 he checked a sample of 10 (9 right); supinator is now his text, deep branch of radial nerve
  (C7, C8), in the dataset itself (it replaces his 2026-12-18 "mainly C6"); latissimus dorsi gains the inferior angle slip.
Usage: SRC=/mnt/project-files/kinetiq/upper-limb.json SRC_LOWER=/mnt/project-files/kinetiq/lower-limb.json \
       python3 atlas-pipeline/anatomotion_facts.py
(the lower limb dataset is written by atlas-pipeline/anatomotion_lower_data.py)
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.environ.get('SRC', '/mnt/project-files/kinetiq/upper-limb.json')
SRC_LOWER = os.environ.get('SRC_LOWER', '/mnt/project-files/kinetiq/lower-limb.json')
d = json.load(open(SRC))
dl = json.load(open(SRC_LOWER))
SRC_TRUNK = os.environ.get('SRC_TRUNK', '/mnt/project-files/kinetiq/trunk.json')   # anatomotion_trunk_data.py
dt = json.load(open(SRC_TRUNK))
SRC_HEAD = os.environ.get('SRC_HEAD', '/mnt/project-files/kinetiq/head-neck.json')     # anatomotion_head_data.py
dh = json.load(open(SRC_HEAD))

REGION_NAME = {'shoulder_girdle': 'Shoulder girdle', 'shoulder': 'Shoulder', 'arm': 'Arm', 'forearm': 'Forearm', 'hand': 'Hand',
               'gluteal': 'Buttock', 'hip_front': 'Front of the hip', 'thigh': 'Thigh', 'leg': 'Leg', 'foot': 'Foot',
               'abdomen': 'Abdominal wall', 'thorax': 'Chest wall and breathing', 'back': 'Deep back', 'pelvic_floor': 'Pelvic floor',
               'neck_front': 'Front and side of the neck', 'hyoid': 'Hyoid and larynx', 'neck_back': 'Back of the neck',
               'jaw': 'Chewing', 'face': 'Face'}
TRUNK_ROOTS = ['C3', 'C4', 'C5', 'C6', 'C7', 'C8'] + ['T%d' % i for i in range(1, 13)] + ['L%d' % i for i in range(1, 6)] + ['S%d' % i for i in range(1, 6)]
LIMBS = [  # id, name, manifest in anatomotion/, nerve roots shown on the strip, its regions
    ('upper_limb', 'Upper limb', 'upper-limb.json', ['C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'T1'], d['regions']),
    ('lower_limb', 'Lower limb', 'lower-limb.json', ['L1', 'L2', 'L3', 'L4', 'L5', 'S1', 'S2', 'S3'], dl['regions']),
    ('trunk', 'Back and trunk', 'trunk.json', TRUNK_ROOTS, dt['regions']),
    ('head_neck', 'Head and neck', 'head-neck.json', ['C%d' % i for i in range(1, 9)] + ['T1', 'T2'], dh['regions']),
]
LIMB_OF = {r: l[0] for l in LIMBS for r in l[4]}

# Movements the 3D arm can show. Each label is what the user sees.
MOVES = [
    ('shrug', 'Shrug', 'shoulder_girdle'), ('depress', 'Shoulder down', 'shoulder_girdle'),
    ('protract', 'Push forward', 'shoulder_girdle'), ('retract', 'Squeeze back', 'shoulder_girdle'),
    ('sh_flex', 'Raise forward', 'shoulder'), ('sh_ext', 'Swing back', 'shoulder'),
    ('sh_abd', 'Raise sideways', 'shoulder'), ('sh_add', 'Bring down to side', 'shoulder'),
    ('sh_medrot', 'Turn arm in', 'shoulder'), ('sh_latrot', 'Turn arm out', 'shoulder'),
    ('el_flex', 'Bend elbow', 'arm'), ('el_ext', 'Straighten elbow', 'arm'),
    ('supinate', 'Turn palm up', 'forearm'), ('pronate', 'Turn palm down', 'forearm'),
    ('wr_flex', 'Bend wrist', 'forearm'), ('wr_ext', 'Lift wrist back', 'forearm'),
    ('wr_raddev', 'Tilt wrist to thumb side', 'forearm'), ('wr_uldev', 'Tilt wrist to little finger side', 'forearm'),
    ('fist', 'Make a fist', 'hand'), ('fing_ext', 'Open the fingers', 'hand'),
    ('pip_flex', 'Bend middle finger joints', 'hand'), ('dip_flex', 'Bend fingertips', 'hand'),
    ('tabletop', 'Knuckles bent, fingers straight', 'hand'),
    ('spread', 'Spread the fingers', 'hand'), ('close', 'Bring the fingers together', 'hand'),
    ('th_flex', 'Bend the thumb', 'hand'), ('th_ext', 'Straighten the thumb out', 'hand'),
    ('th_abd', 'Lift the thumb off the palm', 'hand'), ('th_add', 'Press the thumb to the palm', 'hand'),
    ('oppose', 'Touch thumb to little finger', 'hand'),
    # lower limb (region picks what the camera frames: gluteal = hip, thigh = knee, leg = ankle, foot = toes)
    ('hip_flex', 'Lift the knee', 'gluteal'), ('hip_ext', 'Swing the leg back', 'gluteal'),
    ('hip_abd', 'Lift the leg sideways', 'gluteal'), ('hip_add', 'Bring the leg in', 'gluteal'),
    ('hip_medrot', 'Turn the thigh in', 'gluteal'), ('hip_latrot', 'Turn the thigh out', 'gluteal'),
    ('knee_flex', 'Bend the knee', 'thigh'), ('knee_ext', 'Straighten the knee', 'thigh'),
    ('ankle_df', 'Pull the foot up', 'leg'), ('ankle_pf', 'Point the foot (tiptoe)', 'leg'),
    ('invert', 'Turn the sole in', 'leg'), ('evert', 'Turn the sole out', 'leg'),
    ('toe_flex', 'Curl the toes', 'foot'), ('toe_ext', 'Lift the toes', 'foot'),
    ('hx_flex', 'Bend the big toe', 'foot'), ('hx_ext', 'Lift the big toe', 'foot'),
    # back and trunk (abdomen frames the belly, thorax the rib cage, back the whole spine from behind)
    ('trunk_flex', 'Curl the trunk forward (sit-up)', 'abdomen'), ('trunk_ext', 'Straighten up and arch back', 'back'),
    ('side_bend', 'Bend to the right side', 'back'), ('rot_r', 'Turn the trunk to the right', 'abdomen'),
    ('rot_l', 'Turn the trunk to the left', 'abdomen'), ('inhale', 'Breathe in', 'thorax'),
    ('exhale', 'Breathe out hard', 'thorax'), ('brace', 'Brace the belly (cough, lift)', 'abdomen'),
    ('pf_lift', 'Lift the pelvic floor', 'pelvic_floor'),
    # head and neck (right-side muscles: tilt is to the right; the right sternocleidomastoid turns the face to the left)
    ('neck_flex', 'Bend the head forward', 'neck_front'), ('neck_ext', 'Look up', 'neck_back'),
    ('neck_lat', 'Tilt the head to the right', 'neck_front'), ('head_rot_r', 'Turn the face to the right', 'neck_back'),
    ('head_rot_l', 'Turn the face to the left', 'neck_front'), ('nod_back', 'Tip the head back a little', 'neck_back'),
    ('deep_breath', 'Lift the upper ribs (deep breath in)', 'neck_front'),
    ('jaw_open', 'Open the mouth', 'jaw'), ('jaw_close', 'Bite (close the jaw)', 'jaw'),
    ('jaw_fwd', 'Push the jaw forward', 'jaw'), ('jaw_back', 'Pull the jaw back', 'jaw'),
    ('jaw_left', 'Move the jaw to the left', 'jaw'),
    ('swallow', 'Swallow (hyoid and larynx go up)', 'hyoid'), ('hyoid_down', 'Bring the hyoid and larynx down', 'hyoid'),
    ('smile', 'Smile', 'face'), ('sad', 'Turn the mouth corners down', 'face'), ('lip_up', 'Lift the upper lip', 'face'),
    ('lip_down', 'Pull the lower lip down', 'face'), ('pout', 'Pout (push the lower lip out)', 'face'), ('grin', 'Grin wide', 'face'),
    ('brow_up', 'Raise the eyebrows', 'face'), ('frown', 'Frown', 'face'), ('eyes_shut', 'Close the eyes tightly', 'face'),
    ('purse', 'Purse the lips', 'face'), ('nostrils', 'Flare the nostrils', 'face'),
]
MOVE_IDS = {m[0] for m in MOVES}

P, A = 1, 0.5
ROLES = {
    'pectoralis_major': {'sh_add': P, 'sh_medrot': P, 'sh_flex': A, 'sh_ext': A},
    'pectoralis_minor': {'protract': P, 'depress': P},
    'subclavius': {'depress': A},
    'serratus_anterior': {'protract': P, 'sh_flex': A, 'sh_abd': A},
    'trapezius': {'shrug': P, 'retract': P, 'sh_abd': A, 'sh_flex': A, 'depress': A},
    'latissimus_dorsi': {'sh_ext': P, 'sh_add': P, 'sh_medrot': P, 'depress': A},
    'levator_scapulae': {'shrug': P},
    'rhomboid_major': {'retract': P, 'shrug': A},
    'rhomboid_minor': {'retract': P, 'shrug': A},
    'deltoid': {'sh_abd': P, 'sh_flex': P, 'sh_ext': P, 'sh_medrot': A, 'sh_latrot': A},
    'supraspinatus': {'sh_abd': P},
    'infraspinatus': {'sh_latrot': P},
    'teres_minor': {'sh_latrot': P},
    'subscapularis': {'sh_medrot': P, 'sh_add': A},
    'teres_major': {'sh_medrot': P, 'sh_add': P, 'sh_ext': P},
    'biceps_brachii': {'el_flex': P, 'supinate': P, 'sh_flex': A},
    'coracobrachialis': {'sh_flex': P, 'sh_add': P},
    'brachialis': {'el_flex': P},
    'triceps_brachii': {'el_ext': P, 'sh_ext': A, 'sh_add': A},
    'anconeus': {'el_ext': A},
    'pronator_teres': {'pronate': P, 'el_flex': A},
    'flexor_carpi_radialis': {'wr_flex': P, 'wr_raddev': P},
    'palmaris_longus': {'wr_flex': A},
    'flexor_carpi_ulnaris': {'wr_flex': P, 'wr_uldev': P},
    'flexor_digitorum_superficialis': {'pip_flex': P, 'fist': P, 'wr_flex': A},
    'flexor_digitorum_profundus': {'dip_flex': P, 'fist': P, 'wr_flex': A},
    'flexor_pollicis_longus': {'th_flex': P},
    'pronator_quadratus': {'pronate': P},
    'brachioradialis': {'el_flex': P},
    'extensor_carpi_radialis_longus': {'wr_ext': P, 'wr_raddev': P},
    'extensor_carpi_radialis_brevis': {'wr_ext': P, 'wr_raddev': A},
    'extensor_digitorum': {'fing_ext': P, 'wr_ext': A},
    'extensor_digiti_minimi': {'fing_ext': A},
    'extensor_carpi_ulnaris': {'wr_ext': P, 'wr_uldev': P},
    'supinator': {'supinate': P},
    'abductor_pollicis_longus': {'th_abd': P, 'wr_raddev': A},
    'extensor_pollicis_brevis': {'th_ext': P},
    'extensor_pollicis_longus': {'th_ext': P},
    'extensor_indicis': {'fing_ext': A},
    'abductor_pollicis_brevis': {'th_abd': P, 'oppose': A},
    'flexor_pollicis_brevis': {'th_flex': P, 'oppose': A},
    'opponens_pollicis': {'oppose': P},
    'adductor_pollicis': {'th_add': P},
    'palmaris_brevis': {'fist': A},
    'abductor_digiti_minimi': {'spread': P},
    'flexor_digiti_minimi_brevis': {'fist': A},
    'opponens_digiti_minimi': {'oppose': A},
    'lumbricals': {'tabletop': P, 'fing_ext': A},
    'palmar_interossei': {'close': P, 'tabletop': A},
    'dorsal_interossei': {'spread': P, 'tabletop': A},
    # lower limb
    'gluteus_maximus': {'hip_ext': P, 'hip_latrot': P}, 'gluteus_medius': {'hip_abd': P, 'hip_medrot': A},
    'gluteus_minimus': {'hip_abd': P, 'hip_medrot': P}, 'tensor_fasciae_latae': {'hip_abd': A, 'hip_flex': A, 'hip_medrot': A},
    'piriformis': {'hip_latrot': P}, 'gemellus_superior': {'hip_latrot': P}, 'obturator_internus': {'hip_latrot': P},
    'gemellus_inferior': {'hip_latrot': P}, 'quadratus_femoris': {'hip_latrot': P}, 'obturator_externus': {'hip_latrot': P},
    'iliacus': {'hip_flex': P}, 'psoas_major': {'hip_flex': P},
    'sartorius': {'hip_flex': A, 'hip_latrot': A, 'hip_abd': A, 'knee_flex': A},
    'rectus_femoris': {'knee_ext': P, 'hip_flex': P}, 'vastus_lateralis': {'knee_ext': P}, 'vastus_medialis': {'knee_ext': P},
    'vastus_intermedius': {'knee_ext': P}, 'pectineus': {'hip_add': P, 'hip_flex': A}, 'adductor_longus': {'hip_add': P, 'hip_flex': A},
    'adductor_brevis': {'hip_add': P}, 'adductor_magnus': {'hip_add': P, 'hip_ext': A}, 'gracilis': {'hip_add': P, 'knee_flex': A},
    'biceps_femoris': {'knee_flex': P, 'hip_ext': P}, 'semitendinosus': {'knee_flex': P, 'hip_ext': P},
    'semimembranosus': {'knee_flex': P, 'hip_ext': P},
    'tibialis_anterior': {'ankle_df': P, 'invert': P}, 'extensor_hallucis_longus': {'hx_ext': P, 'ankle_df': A},
    'extensor_digitorum_longus': {'toe_ext': P, 'ankle_df': A}, 'fibularis_tertius': {'ankle_df': A, 'evert': A},
    'fibularis_longus': {'evert': P, 'ankle_pf': A}, 'fibularis_brevis': {'evert': P, 'ankle_pf': A},
    'gastrocnemius': {'ankle_pf': P, 'knee_flex': A}, 'soleus': {'ankle_pf': P}, 'plantaris': {'ankle_pf': A},
    'popliteus': {'knee_flex': A}, 'flexor_hallucis_longus': {'hx_flex': P, 'ankle_pf': A},
    'flexor_digitorum_longus': {'toe_flex': P, 'ankle_pf': A}, 'tibialis_posterior': {'invert': P, 'ankle_pf': A},
    'extensor_digitorum_brevis': {'toe_ext': A}, 'extensor_hallucis_brevis': {'hx_ext': A}, 'abductor_hallucis': {'hx_flex': A},
    'flexor_digitorum_brevis': {'toe_flex': P}, 'abductor_digiti_minimi_foot': {'toe_flex': A}, 'quadratus_plantae': {'toe_flex': A},
    'lumbricals_foot': {'toe_flex': A}, 'flexor_hallucis_brevis': {'hx_flex': P}, 'adductor_hallucis': {'hx_flex': A},
    'flexor_digiti_minimi_brevis_foot': {'toe_flex': A}, 'plantar_interossei': {'toe_flex': A}, 'dorsal_interossei_foot': {'toe_flex': A},
    # back and trunk (right-side muscles: side bend is to the right; the right external oblique, multifidus, rotatores and
    # semispinalis turn the trunk to the left, the right internal oblique to the right)
    'rectus_abdominis': {'trunk_flex': P, 'exhale': A, 'brace': A},
    'external_oblique': {'rot_l': P, 'side_bend': P, 'exhale': P, 'trunk_flex': A, 'brace': A},
    'internal_oblique': {'rot_r': P, 'side_bend': P, 'exhale': A, 'trunk_flex': A, 'brace': A},
    'transversus_abdominis': {'brace': P, 'exhale': P}, 'pyramidalis': {'brace': A},
    'quadratus_lumborum': {'side_bend': P, 'inhale': A},
    'diaphragm': {'inhale': P, 'brace': A}, 'external_intercostals': {'inhale': P},
    'internal_intercostals': {'exhale': P}, 'innermost_intercostals': {'exhale': A}, 'transversus_thoracis': {'exhale': A},
    'levatores_costarum': {'inhale': A}, 'serratus_posterior_superior': {'inhale': A}, 'serratus_posterior_inferior': {'exhale': A},
    'iliocostalis': {'trunk_ext': P, 'side_bend': A}, 'longissimus': {'trunk_ext': P, 'side_bend': A},
    'spinalis': {'trunk_ext': P}, 'semispinalis_thoracis': {'trunk_ext': A, 'rot_l': A},
    'multifidus': {'trunk_ext': P, 'rot_l': A}, 'rotatores': {'rot_l': A, 'trunk_ext': A},
    'interspinales': {'trunk_ext': A}, 'intertransversarii': {'side_bend': A},
    'levator_ani': {'pf_lift': P, 'brace': A}, 'coccygeus': {'pf_lift': A},
    # head and neck
    'sternocleidomastoid': {'neck_lat': P, 'head_rot_l': P, 'neck_flex': P, 'deep_breath': A},
    'scalenus_anterior': {'deep_breath': P, 'neck_lat': A, 'neck_flex': A}, 'scalenus_medius': {'deep_breath': P, 'neck_lat': P},
    'scalenus_posterior': {'deep_breath': P, 'neck_lat': A}, 'longus_colli': {'neck_flex': P}, 'longus_capitis': {'neck_flex': P},
    'platysma': {'sad': A, 'lip_down': A, 'jaw_open': A},
    'digastric': {'jaw_open': P, 'swallow': A}, 'stylohyoid': {'swallow': P}, 'mylohyoid': {'swallow': P, 'jaw_open': A},
    'geniohyoid': {'swallow': P, 'jaw_open': A}, 'sternohyoid': {'hyoid_down': P}, 'sternothyroid': {'hyoid_down': P},
    'thyrohyoid': {'swallow': A, 'hyoid_down': A}, 'omohyoid': {'hyoid_down': P},
    'splenius_capitis': {'neck_ext': P, 'head_rot_r': P, 'neck_lat': A}, 'splenius_cervicis': {'neck_ext': P, 'head_rot_r': A},
    'semispinalis_capitis': {'neck_ext': P, 'nod_back': A}, 'semispinalis_cervicis': {'neck_ext': P, 'head_rot_l': A},
    'longissimus_capitis': {'neck_ext': A, 'head_rot_r': A, 'neck_lat': A}, 'iliocostalis_cervicis': {'neck_ext': A, 'neck_lat': A},
    'rectus_capitis_posterior_major': {'nod_back': P, 'head_rot_r': A}, 'rectus_capitis_posterior_minor': {'nod_back': P},
    'obliquus_capitis_superior': {'nod_back': P, 'neck_lat': A}, 'obliquus_capitis_inferior': {'head_rot_r': P},
    'masseter': {'jaw_close': P, 'jaw_fwd': A}, 'temporalis': {'jaw_close': P, 'jaw_back': P},
    'lateral_pterygoid': {'jaw_fwd': P, 'jaw_open': P, 'jaw_left': P}, 'medial_pterygoid': {'jaw_close': P, 'jaw_fwd': A, 'jaw_left': A},
    'occipitofrontalis': {'brow_up': P}, 'orbicularis_oculi': {'eyes_shut': P}, 'corrugator_supercilii': {'frown': P},
    'procerus': {'frown': A}, 'nasalis': {'nostrils': P}, 'orbicularis_oris': {'purse': P},
    'zygomaticus_major': {'smile': P}, 'zygomaticus_minor': {'lip_up': A, 'smile': A}, 'levator_labii_superioris': {'lip_up': P},
    'levator_anguli_oris': {'smile': A}, 'risorius': {'grin': P}, 'depressor_anguli_oris': {'sad': P},
    'depressor_labii_inferioris': {'lip_down': P}, 'mentalis': {'pout': P},
}

# Rich, distinct muscle colours (dark studio stage). Neighbours get different hues.
PALETTE = ['#d8283b', '#b31b56', '#e0702a', '#c23a2c', '#9e2a6b', '#e2463f', '#cc5a1f', '#a8213f', '#d34a6a', '#b8462a']

OWNER = {
}

def roots_lit(s, order):
    """'C5, C6 (clavicular head mainly C5, C6)' -> {'C5': 1, 'C6': 1}; 'L2 to L4' style ranges expanded (order: the strip)."""
    # Bracketed parts are qualifiers ("clavicular head mainly C5, C6"); roots named only as sensory are not lit,
    # because the strip shows motor supply (trapezius: motor is cranial nerve XI).
    head = ';'.join(p for p in s.split(';') if 'sensory' not in p)
    head = re.sub(r'\([^)]*\)', ' ', head)
    out = {}
    for a, b in re.findall(r'\b([CTLS]\d{1,2})\s*(?:to|-|\u2013)\s*([CTLS]\d{1,2})\b', head):
        if a in order and b in order:
            for r in order[order.index(a):order.index(b) + 1]: out[r] = 1
    for r in re.findall(r'\b([CTLS]\d{1,2})\b', head):
        if r in order: out[r] = 1
    return out

muscles = []
ROOTS_OF = {l[0]: l[3] for l in LIMBS}
for i, m in enumerate(d['muscles'] + dl['muscles'] + dt['muscles'] + dh['muscles']):
    mid = m['id']
    assert mid in ROLES, mid
    for k in ROLES[mid]: assert k in MOVE_IDS, (mid, k)
    nerve = dict(m['nerve'])
    flags = list(m.get('check_flags') or [])
    limb = LIMB_OF[m['region']]
    lit = roots_lit(nerve.get('roots', ''), ROOTS_OF[limb])
    if mid in OWNER:
        o = OWNER[mid]
        nerve['roots'] = o['nerve_roots']; lit = o['roots_lit']
        if o.get('drop_flag'): flags = [f for f in flags if not f.startswith('Root values')]
    roles = ROLES[mid]
    main = [k for k, v in roles.items() if v == P] or list(roles)
    muscles.append(dict(
        id=mid, name=m['name'], limb=limb, region=m['region'], group=m.get('group', ''),
        origin=m['origin'], insertion=m['insertion'],
        nerve=nerve['name'], roots=nerve.get('roots', ''), rootsLit=lit,
        blood=m['blood_supply'], actions=m['actions'], how=m['how_it_works'], clinical=m['clinical_link'],
        daily=m['movement'].get('daily_life', ''), gym=m['movement'].get('gym', ''),
        joints=m.get('joints_crossed', []), roles=roles, move=main[0] if main else None,
        colour=PALETTE[i % len(PALETTE)], notes=flags))

out = dict(version=2, status='draft',
           statusNote='Written from standard anatomy texts. A sample is waiting for review by Dr. Manoj Kumar.',
           sources=list(dict.fromkeys(d.get('sources', []) + dl.get('sources', []) + dt.get('sources', []) + dh.get('sources', []))),
           limbs=[dict(id=a, name=b, pack=c, roots=r) for a, b, c, r, _ in LIMBS],
           regions=[dict(id=r, name=REGION_NAME[r], limb=LIMB_OF[r]) for l in LIMBS for r in l[4]],
           moves=[dict(id=a, label=b, region=c) for a, b, c in MOVES], muscles=muscles)
os.makedirs(os.path.join(ROOT, 'anatomotion'), exist_ok=True)
json.dump(out, open(os.path.join(ROOT, 'anatomotion', 'muscles.json'), 'w'), ensure_ascii=False, indent=1)
print('muscles', len(muscles), 'moves', len(MOVES))
# Stop on em-dashes in app text (house rule).
txt = open(os.path.join(ROOT, 'anatomotion', 'muscles.json'), encoding='utf-8').read()
if '\u2014' in txt: print('WARNING: em-dash in muscles.json'); sys.exit(1)
