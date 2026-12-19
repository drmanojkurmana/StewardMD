"""AnatoMotion: build anatomotion/muscles.json (facts + movement roles) for the upper limb.

Facts come from the AnatoMotion upper limb dataset (written from Gray's, Moore, Snell and B D Chaurasia; owner review of
a sample pending), passed in as SRC. This script adds what the app needs on top:
  roles   which movements each muscle powers (1 = main mover, 0.5 = helper), from the dataset's own `actions` lines
  colour  one rich colour per muscle for the 3D view
  owner decisions (2026-12-18): supinator roots shown as mainly C6, with C5 and sometimes C7.
Usage: SRC=/mnt/project-files/kinetiq/upper-limb.json python3 atlas-pipeline/anatomotion_facts.py
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.environ.get('SRC', '/mnt/project-files/kinetiq/upper-limb.json')
d = json.load(open(SRC))

REGION_NAME = {'shoulder_girdle': 'Shoulder girdle', 'shoulder': 'Shoulder', 'arm': 'Arm', 'forearm': 'Forearm', 'hand': 'Hand'}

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
    'palmaris_brevis': {},
    'abductor_digiti_minimi': {'spread': P},
    'flexor_digiti_minimi_brevis': {'fist': A},
    'opponens_digiti_minimi': {'oppose': A},
    'lumbricals': {'tabletop': P, 'fing_ext': A},
    'palmar_interossei': {'close': P, 'tabletop': A},
    'dorsal_interossei': {'spread': P, 'tabletop': A},
}

# Rich, distinct muscle colours (dark studio stage). Neighbours get different hues.
PALETTE = ['#d8283b', '#b31b56', '#e0702a', '#c23a2c', '#9e2a6b', '#e2463f', '#cc5a1f', '#a8213f', '#d34a6a', '#b8462a']

OWNER = {
    'supinator': {'nerve_roots': 'C6 mainly, with C5 and sometimes C7', 'roots_lit': {'C6': 1, 'C5': 0.6, 'C7': 0.3},
                  'drop_flag': True},
}

def roots_lit(s):
    """'C5, C6 (clavicular head mainly C5, C6)' -> {'C5': 1, 'C6': 1}; 'C6 to T1' style ranges expanded."""
    order = ['C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'T1']
    # Bracketed parts are qualifiers ("clavicular head mainly C5, C6"); roots named only as sensory are not lit,
    # because the strip shows motor supply (trapezius: motor is cranial nerve XI).
    head = ';'.join(p for p in s.split(';') if 'sensory' not in p)
    head = re.sub(r'\([^)]*\)', ' ', head)
    out = {}
    for a, b in re.findall(r'\b([CT]\d)\s*(?:to|-|–)\s*([CT]\d)\b', head):
        if a in order and b in order:
            for r in order[order.index(a):order.index(b) + 1]: out[r] = 1
    for r in re.findall(r'\b([CT]\d)\b', head):
        if r in order: out[r] = 1
    return out

muscles = []
for i, m in enumerate(d['muscles']):
    mid = m['id']
    assert mid in ROLES, mid
    for k in ROLES[mid]: assert k in MOVE_IDS, (mid, k)
    nerve = dict(m['nerve'])
    flags = list(m.get('check_flags') or [])
    lit = roots_lit(nerve.get('roots', ''))
    if mid in OWNER:
        o = OWNER[mid]
        nerve['roots'] = o['nerve_roots']; lit = o['roots_lit']
        if o.get('drop_flag'): flags = [f for f in flags if not f.startswith('Root values')]
    roles = ROLES[mid]
    main = [k for k, v in roles.items() if v == P] or list(roles)
    muscles.append(dict(
        id=mid, name=m['name'], region=m['region'], group=m.get('group', ''),
        origin=m['origin'], insertion=m['insertion'],
        nerve=nerve['name'], roots=nerve.get('roots', ''), rootsLit=lit,
        blood=m['blood_supply'], actions=m['actions'], how=m['how_it_works'], clinical=m['clinical_link'],
        daily=m['movement'].get('daily_life', ''), gym=m['movement'].get('gym', ''),
        joints=m.get('joints_crossed', []), roles=roles, move=main[0] if main else None,
        colour=PALETTE[i % len(PALETTE)], notes=flags))

out = dict(version=1, region='upper_limb', title='Upper limb', status='draft',
           statusNote='Written from standard anatomy texts. A sample is waiting for review by Dr. Manoj Kumar.',
           sources=d.get('sources', []), regions=[dict(id=r, name=REGION_NAME[r]) for r in d['regions']],
           moves=[dict(id=a, label=b, region=c) for a, b, c in MOVES], muscles=muscles)
os.makedirs(os.path.join(ROOT, 'anatomotion'), exist_ok=True)
json.dump(out, open(os.path.join(ROOT, 'anatomotion', 'muscles.json'), 'w'), ensure_ascii=False, indent=1)
print('muscles', len(muscles), 'moves', len(MOVES))
# Stop on em-dashes in app text (house rule).
txt = open(os.path.join(ROOT, 'anatomotion', 'muscles.json'), encoding='utf-8').read()
if '\u2014' in txt: print('WARNING: em-dash in muscles.json'); sys.exit(1)
