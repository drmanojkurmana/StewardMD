"""AnatoMotion back and trunk dataset (facts), written from Gray's Anatomy for Students, Moore (Clinically Oriented
Anatomy), Snell (Clinical Anatomy by Regions) and B D Chaurasia (Human Anatomy, Vol 1 and 2). Draft: a sample goes to
Dr. Manoj Kumar. Writes /mnt/project-files/kinetiq/trunk.json in the same shape as upper-limb.json.
Usage: python3 atlas-pipeline/anatomotion_trunk_data.py [out.json]
"""
import json, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else '/mnt/project-files/kinetiq/trunk.json'
MUS = []
def M(id, name, region, group, origin, insertion, nerve, roots, blood, actions, how, clinical, daily, gym, joints, flags=()):
    MUS.append(dict(id=id, name=name, region=region, group=group, origin=origin, insertion=insertion,
                    nerve=dict(name=nerve, roots=roots), blood_supply=blood, actions=actions, how_it_works=how,
                    clinical_link=clinical, movement=dict(daily_life=daily, gym=gym), joints_crossed=joints,
                    check_flags=list(flags)))

# ---------------- abdominal wall
M('rectus_abdominis', 'Rectus abdominis', 'abdomen', 'anterior abdominal wall',
  ['Pubic crest and pubic symphysis'],
  ['Xiphoid process and the 5th to 7th costal cartilages'],
  'Lower six thoracic nerves (thoracoabdominal and subcostal nerves)', 'T7 to T12',
  'Superior and inferior epigastric arteries',
  ['Flexes the trunk (the lumbar spine)', 'Pulls the front of the pelvis up (posterior pelvic tilt)',
   'Compresses the abdomen with the other wall muscles'],
  'A long strap on each side of the midline, held in a sheath and crossed by three tendinous intersections, which give the "six pack".',
  'Separation of the two recti along the linea alba (divarication of recti) is common after pregnancy; the inferior epigastric artery behind it is a landmark for hernias.',
  'Sitting up from lying down.', 'Crunches, hanging leg raises.', ['lumbar spine'])
M('external_oblique', 'External oblique', 'abdomen', 'anterolateral abdominal wall',
  ['Outer surfaces of the lower eight ribs (5th to 12th)'],
  ['Linea alba, pubic tubercle and the front half of the iliac crest (its lower edge forms the inguinal ligament)'],
  'Thoracoabdominal nerves (T7 to T11) and subcostal nerve (T12)', 'T7 to T12',
  'Lower posterior intercostal and subcostal arteries, superior and inferior epigastric arteries, deep circumflex iliac artery',
  ['Flexes the trunk and bends it to the same side', 'Turns the trunk to the opposite side',
   'Compresses the abdomen (coughing, forced breathing out, straining)'],
  'The largest and most superficial flat muscle of the belly. Its fibres run down and forward, like hands in front pockets.',
  'Its aponeurosis forms the inguinal ligament and the superficial inguinal ring, so it is central to inguinal hernia.',
  'Turning to look behind you, coughing.', 'Russian twists, cable wood chops.', ['lumbar spine', 'thoracic spine'])
M('internal_oblique', 'Internal oblique', 'abdomen', 'anterolateral abdominal wall',
  ['Thoracolumbar fascia, front two thirds of the iliac crest and the lateral half of the inguinal ligament'],
  ['Lower borders of the 10th to 12th ribs, linea alba, and pubic crest with pectineal line (conjoint tendon)'],
  'Thoracoabdominal nerves (T7 to T11), subcostal nerve (T12), iliohypogastric and ilioinguinal nerves (L1)', 'T7 to T12, L1',
  'Lower posterior intercostal and subcostal arteries, superior and inferior epigastric arteries, deep circumflex iliac artery',
  ['Flexes the trunk and bends it to the same side', 'Turns the trunk to the same side (with the opposite external oblique)',
   'Compresses the abdomen'],
  'Lies under the external oblique with fibres at right angles to it, running up and forward.',
  'Its lowest fibres with transversus form the conjoint tendon, which backs the superficial inguinal ring; L1 injury in hernia repair weakens it.',
  'Twisting to reach a seat belt.', 'Bicycle crunches, side planks.', ['lumbar spine', 'thoracic spine'])
M('transversus_abdominis', 'Transversus abdominis', 'abdomen', 'anterolateral abdominal wall',
  ['Inner surfaces of the 7th to 12th costal cartilages, thoracolumbar fascia, iliac crest and lateral third of the inguinal ligament'],
  ['Linea alba, pubic crest and pectineal line (conjoint tendon)'],
  'Thoracoabdominal nerves (T7 to T11), subcostal nerve (T12), iliohypogastric and ilioinguinal nerves (L1)', 'T7 to T12, L1',
  'Lower posterior intercostal and subcostal arteries, deep circumflex iliac artery, superior and inferior epigastric arteries',
  ['Compresses and supports the abdominal contents', 'Braces the trunk before lifting'],
  'The deepest flat muscle, with fibres running across like a belt. It moves no joint: it tightens the belly like a corset.',
  'The nerves of the anterior abdominal wall run between it and the internal oblique (the plane for a TAP block).',
  'Coughing, straining, lifting a heavy bag.', 'Planks, dead bugs, belly drawing-in.', [])
M('pyramidalis', 'Pyramidalis', 'abdomen', 'anterior abdominal wall',
  ['Front of the pubic body and pubic crest'],
  ['Linea alba, below the umbilicus'],
  'Subcostal nerve', 'T12',
  'Inferior epigastric artery',
  ['Tenses the linea alba'],
  'A small triangle in front of the lower rectus abdominis. It is missing on one or both sides in some people.',
  'A useful landmark at the midline in a lower midline incision.',
  'Works with the abdominal wall when you strain.', 'No direct exercise; works with the abdominal wall.', [],
  ['Absent in about 1 in 5 people (texts give 10 to 25%).'])
M('quadratus_lumborum', 'Quadratus lumborum', 'abdomen', 'posterior abdominal wall',
  ['Iliolumbar ligament and the back of the iliac crest'],
  ['Lower border of the 12th rib and the tips of the transverse processes of L1 to L4'],
  'Anterior rami of T12 and L1 to L4', 'T12, L1 to L4',
  'Lumbar arteries and the subcostal artery',
  ['Bends the trunk to the same side', 'Hitches the hip up on the same side when the trunk is fixed',
   'Holds the 12th rib down so the diaphragm can pull against it in breathing in'],
  'A square sheet between the 12th rib and the iliac crest, in the back wall of the abdomen.',
  'A common source of one-sided low back pain; the quadratus lumborum block is used for pain relief after abdominal surgery.',
  'Hitching one hip to step over something, bending sideways.', 'Side planks, suitcase carries.', ['lumbar spine'])

# ---------------- thorax and breathing
M('diaphragm', 'Diaphragm', 'thorax', 'muscles of breathing',
  ['Sternal part: back of the xiphoid process', 'Costal part: inner surfaces of the lower six costal cartilages and ribs',
   'Lumbar part: crura from L1 to L3 (right crus) and L1 to L2 (left crus), and the arcuate ligaments'],
  ['Central tendon'],
  'Phrenic nerve (motor); sensory also from the lower intercostal nerves at the edge', 'C3, C4, C5',
  'Superior and inferior phrenic arteries, pericardiacophrenic and musculophrenic arteries',
  ['Main muscle of breathing in: the domes move down and the chest gets taller',
   'Raises the pressure in the abdomen (straining, childbirth)'],
  'A dome-shaped sheet between chest and abdomen. When it contracts the central tendon moves down and air is drawn in.',
  '"C3, 4, 5 keeps the diaphragm alive": high neck injury above C3 stops breathing; irritation under the diaphragm refers pain to the shoulder tip (C4).',
  'Every quiet breath, sniffing.', 'Belly breathing, breathing drills.', [],
  ['Right crus L1 to L3, left crus L1 to L2 (most texts).'])
M('external_intercostals', 'External intercostals', 'thorax', 'intercostal muscles',
  ['Lower border of each rib'],
  ['Upper border of the rib below'],
  'Intercostal nerves', 'T1 to T11',
  'Posterior and anterior intercostal arteries',
  ['Lift the ribs in breathing in', 'Keep the intercostal spaces from bulging or sinking'],
  'Eleven thin sheets between the ribs, fibres running down and forward like the external oblique.',
  'The intercostal nerve and vessels run in the groove under each rib, so a chest drain or needle goes just above a rib.',
  'Deep breathing in.', 'Rowing and deep breathing work.', ['costovertebral joints'])
M('internal_intercostals', 'Internal intercostals', 'thorax', 'intercostal muscles',
  ['Upper border of each rib and its costal cartilage'],
  ['Lower border of the rib above'],
  'Intercostal nerves', 'T1 to T11',
  'Posterior and anterior intercostal arteries',
  ['Pull the ribs down in forced breathing out (side parts)', 'The parts between the cartilages may help lift the ribs'],
  'Lie under the external intercostals, fibres at right angles to them, running up and forward.',
  'The intercostal neurovascular bundle lies between this layer and the innermost intercostals.',
  'Forced breathing out, blowing up a balloon.', 'Breathing out against resistance.', ['costovertebral joints'])
M('innermost_intercostals', 'Innermost intercostals', 'thorax', 'intercostal muscles',
  ['Inner surface of each rib near the costal groove'],
  ['Inner surface of the rib below'],
  'Intercostal nerves', 'T1 to T11',
  'Posterior and anterior intercostal arteries',
  ['Act with the internal intercostals in forced breathing out'],
  'The deepest layer, best seen in the sides of the chest. Some texts treat it as part of the internal intercostals.',
  'The intercostal nerve and vessels lie just outside it, in the costal groove.',
  'Forced breathing out.', 'Breathing out against resistance.', ['costovertebral joints'],
  ['Some texts count it with the internal intercostals.'])
M('transversus_thoracis', 'Transversus thoracis', 'thorax', 'muscles of breathing',
  ['Back of the lower sternum and xiphoid process'],
  ['Inner surfaces of the 2nd to 6th costal cartilages'],
  'Intercostal nerves', 'T2 to T6',
  'Internal thoracic artery',
  ['Pulls the costal cartilages down a little in breathing out'],
  'Thin slips inside the front of the chest wall, fanning up and out from the sternum.',
  'The internal thoracic vessels run in front of it, behind the costal cartilages.',
  'Forced breathing out.', 'Breathing out against resistance.', ['costochondral joints'])
M('levatores_costarum', 'Levatores costarum', 'thorax', 'muscles of breathing',
  ['Tips of the transverse processes of C7 to T11'],
  ['Outer surface of the rib below, between its tubercle and angle'],
  'Dorsal rami of C8 to T11', 'C8, T1 to T11',
  'Posterior intercostal arteries',
  ['Lift the ribs', 'Help bend the spine to the same side'],
  'Twelve small fans on each side of the back of the spine, each lifting the rib below it.',
  'Supplied by dorsal rami, unlike the intercostals, which helps explain back strain pain over the ribs.',
  'Deep breathing in.', 'Deep breathing work.', ['costovertebral joints'])
M('serratus_posterior_superior', 'Serratus posterior superior', 'thorax', 'muscles of breathing',
  ['Ligamentum nuchae and spinous processes of C7 to T3'],
  ['Upper borders of the 2nd to 5th ribs, outside their angles'],
  'Intercostal nerves', 'T2 to T5',
  'Posterior intercostal arteries',
  ['Lifts the upper ribs (thought to help breathing in)'],
  'A thin sheet under the rhomboids, running down and out from the spine to the upper ribs.',
  'Its role in breathing is doubtful; some see it as a sense organ for position.',
  'Deep breathing in.', 'Deep breathing work.', ['costovertebral joints'],
  ['Its role in breathing is debated.'])
M('serratus_posterior_inferior', 'Serratus posterior inferior', 'thorax', 'muscles of breathing',
  ['Spinous processes of T11 to L2 and thoracolumbar fascia'],
  ['Lower borders of the 9th to 12th ribs, near their angles'],
  'Anterior rami of T9 to T12', 'T9 to T12',
  'Posterior intercostal, subcostal and lumbar arteries',
  ['Pulls the lower ribs down and back (thought to help breathing out)'],
  'A thin sheet under latissimus dorsi, running up and out from the spine to the lower ribs.',
  'Its role in breathing is doubtful.',
  'Forced breathing out.', 'Breathing out against resistance.', ['costovertebral joints'],
  ['Its role in breathing is debated.'])

# ---------------- deep back
M('iliocostalis', 'Iliocostalis lumborum and thoracis', 'back', 'erector spinae',
  ['Lumborum: common tendon from the back of the iliac crest, sacrum and lumbar spinous processes', 'Thoracis: angles of the lower six ribs'],
  ['Lumborum: angles of the lower six to nine ribs', 'Thoracis: angles of the upper six ribs and the transverse process of C7'],
  'Dorsal rami of spinal nerves', 'T1 to L5 (segmental)',
  'Posterior intercostal, subcostal and lumbar arteries',
  ['Extends the spine (both sides together)', 'Bends the spine to the same side (one side)'],
  'The outer column of erector spinae, climbing from the pelvis to the ribs in overlapping slips (its neck part is shown with the neck).',
  'Spasm of erector spinae gives the stiff, flat back of acute low back pain.',
  'Standing up straight, lifting from a bend.', 'Back extensions, deadlifts.', ['thoracic spine', 'lumbar spine'])
M('longissimus', 'Longissimus thoracis', 'back', 'erector spinae',
  ['Common tendon of erector spinae', 'Transverse processes of the lumbar vertebrae'],
  ['Transverse processes of all thoracic vertebrae', 'The 2nd to 12th ribs, between their tubercles and angles'],
  'Dorsal rami of spinal nerves', 'T1 to L5 (segmental)',
  'Posterior intercostal, subcostal and lumbar arteries',
  ['Extends the spine (both sides together)', 'Bends the spine to the same side (one side)'],
  'The middle and longest column of erector spinae. Its neck and head parts continue up to the skull and are shown with the neck.',
  'Strained in lifting with a rounded back; it works hardest when you stand back up.',
  'Standing up straight.', 'Back extensions, Romanian deadlifts.', ['thoracic spine', 'lumbar spine'])
M('spinalis', 'Spinalis', 'back', 'erector spinae',
  ['Spinous processes of T11 to L2'],
  ['Spinous processes of T2 to T8'],
  'Dorsal rami of spinal nerves', 'T1 to L2 (segmental)',
  'Posterior intercostal arteries',
  ['Extends the thoracic spine'],
  'The thin inner column of erector spinae, running from spine to spine beside the midline.',
  'Often blended with semispinalis and hard to separate in dissection.',
  'Holding the upper back straight.', 'Back extensions.', ['thoracic spine'])
M('semispinalis_thoracis', 'Semispinalis thoracis', 'back', 'transversospinalis',
  ['Transverse processes of T6 to T10'],
  ['Spinous processes of C6 to T4'],
  'Dorsal rami of spinal nerves', 'T1 to T6 (segmental)',
  'Posterior intercostal arteries',
  ['Extends the thoracic spine', 'Turns the trunk to the opposite side'],
  'The top layer of the transversospinalis group, each slip crossing four to six vertebrae.',
  'Part of the deep back muscles that hold posture of the upper back.',
  'Sitting up tall.', 'Prone Y raises.', ['thoracic spine'])
M('multifidus', 'Multifidus', 'back', 'transversospinalis',
  ['Back of the sacrum, posterior superior iliac spine, mammillary processes of lumbar vertebrae and transverse processes of thoracic vertebrae'],
  ['Spinous processes two to four vertebrae higher'],
  'Dorsal rami of spinal nerves', 'T1 to S3 (segmental)',
  'Lumbar and posterior intercostal arteries',
  ['Steadies each spinal segment as the spine moves', 'Extends the spine', 'Turns the trunk to the opposite side'],
  'Thickest in the lumbar region, filling the groove beside the spinous processes. It works like a set of guy ropes for each vertebra.',
  'It wastes and is replaced by fat on the side of chronic low back pain; it is the target of core stability training.',
  'Every step and bend: it keeps each vertebra steady.', 'Bird dogs, back extensions.', ['thoracic spine', 'lumbar spine'])
M('rotatores', 'Rotatores', 'back', 'transversospinalis',
  ['Transverse processes of the vertebrae'],
  ['Root of the spinous process one or two vertebrae higher'],
  'Dorsal rami of spinal nerves', 'T1 to T12 (segmental)',
  'Posterior intercostal and lumbar arteries',
  ['Steady the vertebrae', 'Help turn the trunk to the opposite side', 'May sense position more than move'],
  'The deepest and shortest transversospinalis muscles, best developed in the thoracic region.',
  'Rich in muscle spindles, so thought to tell the brain how the spine is placed.',
  'Twisting the upper body.', 'Gentle trunk rotations.', ['thoracic spine'])
M('interspinales', 'Interspinales', 'back', 'short segmental muscles',
  ['Upper surface of a spinous process'],
  ['Lower surface of the spinous process above'],
  'Dorsal rami of spinal nerves', 'L1 to L5 (segmental)',
  'Lumbar and posterior intercostal arteries',
  ['Help extend the spine', 'Steady the spine'],
  'Short pairs between neighbouring spinous processes, best seen in the neck and lower back.',
  'Absent in much of the thoracic spine in most people.',
  'Standing up straight.', 'Back extensions.', ['lumbar spine'])
M('intertransversarii', 'Intertransversarii', 'back', 'short segmental muscles',
  ['Transverse process of a vertebra'],
  ['Transverse process of the vertebra above'],
  'Dorsal and anterior rami of spinal nerves', 'L1 to L5 (segmental)',
  'Lumbar arteries',
  ['Help bend the spine to the same side', 'Steady the spine'],
  'Small slips between neighbouring transverse processes, best seen in the neck and lower back.',
  'Like the rotatores, they are thought to act mainly as position sensors.',
  'Bending sideways.', 'Side bends.', ['lumbar spine'])

# ---------------- pelvic floor
M('levator_ani', 'Levator ani', 'pelvic_floor', 'pelvic floor',
  ['Back of the pubic body, tendinous arch of the obturator fascia and the ischial spine'],
  ['Perineal body, anococcygeal body, coccyx and the walls of the prostate or vagina, rectum and anal canal'],
  'Nerve to levator ani (S4) and branches of the pudendal nerve', 'S3, S4',
  'Inferior gluteal, internal pudendal and inferior vesical arteries',
  ['Supports the pelvic organs', 'Lifts the pelvic floor and helps keep urine and stool in (puborectalis sling)',
   'Resists the rise in abdominal pressure in coughing and straining'],
  'A thin bowl-shaped sheet (pubococcygeus and iliococcygeus, with the puborectalis sling) that forms most of the pelvic floor.',
  'Stretched or torn in childbirth, a cause of prolapse and stress incontinence; pelvic floor (Kegel) exercises strengthen it.',
  'Holding in urine when you cough or sneeze.', 'Pelvic floor (Kegel) exercises.', [],
  ['Some texts give S2 to S4.'])
M('coccygeus', 'Coccygeus', 'pelvic_floor', 'pelvic floor',
  ['Ischial spine and sacrospinous ligament'],
  ['Lower sacrum and the side of the coccyx'],
  'Anterior rami of S4 and S5', 'S4, S5',
  'Inferior gluteal and internal pudendal arteries',
  ['Supports the pelvic organs', 'Pulls the coccyx forward after defecation or childbirth'],
  'A small triangle behind levator ani, lying on the sacrospinous ligament.',
  'Completes the back of the pelvic floor; tension here can cause coccyx pain.',
  'Supports the pelvic organs when you stand.', 'Pelvic floor exercises.', ['sacrococcygeal joint'],
  ['Some texts give S3, S4.'])

for m in MUS:
    for k in ('origin', 'insertion', 'actions'):
        assert m[k], (m['id'], k)
assert len({m['id'] for m in MUS}) == len(MUS)
out = dict(feature='AnatoMotion', stage='trunk', version=1, date='2026-12-19', status='draft',
           sources=["Gray's Anatomy for Students / Gray's Anatomy (41st ed.)", 'Moore, Clinically Oriented Anatomy',
                    'Snell, Clinical Anatomy by Regions', 'B D Chaurasia, Human Anatomy (Vol 1)', 'B D Chaurasia, Human Anatomy (Vol 2)'],
           notes='Root values follow the common textbook values; lines where texts disagree are flagged in check_flags.',
           regions=['abdomen', 'thorax', 'back', 'pelvic_floor'], count=len(MUS), muscles=MUS)
txt = json.dumps(out, ensure_ascii=False, indent=1)
assert '\u2014' not in txt
open(OUT, 'w').write(txt)
print('trunk muscles', len(MUS), '->', OUT)
