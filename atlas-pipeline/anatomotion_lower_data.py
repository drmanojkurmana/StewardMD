"""AnatoMotion lower limb dataset (facts), written from Gray's Anatomy for Students, Moore (Clinically Oriented Anatomy),
Snell (Clinical Anatomy by Regions) and B D Chaurasia (Human Anatomy, Vol 2). Draft: a sample goes to Dr. Manoj Kumar.
Writes /mnt/project-files/kinetiq/lower-limb.json in the same shape as upper-limb.json.
Usage: python3 atlas-pipeline/anatomotion_lower_data.py [out.json]
"""
import json, sys

OUT = sys.argv[1] if len(sys.argv) > 1 else '/mnt/project-files/kinetiq/lower-limb.json'
MUS = []
def M(id, name, region, group, origin, insertion, nerve, roots, blood, actions, how, clinical, daily, gym, joints, flags=()):
    MUS.append(dict(id=id, name=name, region=region, group=group, origin=origin, insertion=insertion,
                    nerve=dict(name=nerve, roots=roots), blood_supply=blood, actions=actions, how_it_works=how,
                    clinical_link=clinical, movement=dict(daily_life=daily, gym=gym), joints_crossed=joints,
                    check_flags=list(flags)))

# ---------------- gluteal region
M('gluteus_maximus', 'Gluteus maximus', 'gluteal', 'gluteal',
  ['Outer surface of the ilium behind the posterior gluteal line', 'Back of the sacrum and coccyx, and the sacrotuberous ligament'],
  ['Iliotibial tract (most fibres)', 'Gluteal tuberosity of the femur (deep lower fibres)'],
  'Inferior gluteal nerve', 'L5, S1, S2', 'Inferior and superior gluteal arteries',
  ['Extends the hip, strongest from a bent hip (rising from a chair, climbing)', 'Laterally rotates the thigh',
   'Through the iliotibial tract, steadies the extended knee'],
  'The largest muscle of the body. It is quiet in easy walking and works hard when you lift the body up from a bent hip.',
  'Weakness (inferior gluteal nerve injury) makes rising from sitting and climbing stairs hard; the safe injection site is the upper outer quadrant of the buttock.',
  'Standing up from a chair and climbing stairs.', 'Squats, hip thrusts, deadlifts.', ['hip', 'knee'])
M('gluteus_medius', 'Gluteus medius', 'gluteal', 'gluteal',
  ['Outer surface of the ilium between the anterior and posterior gluteal lines'],
  ['Lateral surface of the greater trochanter'],
  'Superior gluteal nerve', 'L4, L5, S1', 'Superior gluteal artery',
  ['Abducts the hip', 'Front fibres medially rotate the thigh', 'Holds the pelvis level when the other foot is off the ground'],
  'A fan on the side of the pelvis. Its main job is to keep the pelvis from dropping to the swinging side as you walk.',
  'Paralysis (superior gluteal nerve injury) gives a positive Trendelenburg sign: the pelvis drops to the opposite side on standing on the affected leg.',
  'Standing on one leg, walking.', 'Side-lying leg raises, banded side steps.', ['hip'])
M('gluteus_minimus', 'Gluteus minimus', 'gluteal', 'gluteal',
  ['Outer surface of the ilium between the anterior and inferior gluteal lines'],
  ['Anterior surface of the greater trochanter'],
  'Superior gluteal nerve', 'L4, L5, S1', 'Superior gluteal artery',
  ['Abducts the hip', 'Medially rotates the thigh', 'Holds the pelvis level in walking (with gluteus medius)'],
  'Lies under gluteus medius and works with it as a hip abductor and pelvis stabiliser.',
  'Shares the Trendelenburg sign with gluteus medius when the superior gluteal nerve is injured.',
  'Walking, standing on one leg.', 'Hip abduction machine.', ['hip'])
M('tensor_fasciae_latae', 'Tensor fasciae latae', 'gluteal', 'gluteal',
  ['Anterior superior iliac spine and the front of the iliac crest'],
  ['Iliotibial tract, which ends on the lateral condyle of the tibia (Gerdy tubercle)'],
  'Superior gluteal nerve', 'L4, L5, S1', 'Superior gluteal artery and lateral circumflex femoral artery',
  ['Tightens the iliotibial tract to steady the extended knee', 'Helps flex, abduct and medially rotate the hip'],
  'A short muscle at the front of the hip that pulls on the long iliotibial band down the side of the thigh.',
  'Tightness of the iliotibial tract causes lateral knee pain in runners (iliotibial band syndrome).',
  'Keeps the knee steady when you stand on one leg.', 'Hip abduction work, lateral lunges.', ['hip', 'knee'])
M('piriformis', 'Piriformis', 'gluteal', 'short lateral rotators',
  ['Front (pelvic) surface of the sacrum, between the 2nd to 4th sacral foramina'],
  ['Upper border of the greater trochanter'],
  'Nerve to piriformis', 'S1, S2', 'Superior and inferior gluteal arteries',
  ['Laterally rotates the extended thigh', 'Abducts the flexed thigh', 'Holds the head of the femur in the acetabulum'],
  'Passes out through the greater sciatic foramen and divides it into an upper and a lower part, a key landmark of the buttock.',
  'The sciatic nerve may pass through or near it; piriformis syndrome can cause buttock pain spreading down the leg.',
  'Turning the foot out when standing.', 'Clamshells, hip external rotation work.', ['hip'],
  ['Root values: texts give S1, S2 or L5, S1, S2.'])
M('gemellus_superior', 'Gemellus superior', 'gluteal', 'short lateral rotators',
  ['Outer surface of the ischial spine'], ['Tendon of obturator internus, to the greater trochanter'],
  'Nerve to obturator internus', 'L5, S1, S2', 'Inferior gluteal artery',
  ['Laterally rotates the extended thigh', 'Steadies the head of the femur in the acetabulum'],
  'A small slip that joins the tendon of obturator internus above it.',
  'Part of the short rotator group that is cut and repaired in the posterior approach to the hip.',
  'Turning the leg out.', 'Hip external rotation work.', ['hip'])
M('obturator_internus', 'Obturator internus', 'gluteal', 'short lateral rotators',
  ['Inner surface of the obturator membrane and the bone around the obturator foramen'],
  ['Medial surface of the greater trochanter, above the trochanteric fossa'],
  'Nerve to obturator internus', 'L5, S1, S2', 'Internal pudendal and obturator arteries',
  ['Laterally rotates the extended thigh', 'Abducts the flexed thigh', 'Steadies the head of the femur'],
  'Starts inside the pelvis, turns a right angle around the lesser sciatic notch and runs out to the femur.',
  'Forms part of the side wall of the pelvis and of the ischioanal fossa.',
  'Turning the leg out.', 'Hip external rotation work.', ['hip'])
M('gemellus_inferior', 'Gemellus inferior', 'gluteal', 'short lateral rotators',
  ['Upper part of the ischial tuberosity'], ['Tendon of obturator internus, to the greater trochanter'],
  'Nerve to quadratus femoris', 'L4, L5, S1', 'Medial circumflex femoral artery',
  ['Laterally rotates the extended thigh', 'Steadies the head of the femur'],
  'A small slip that joins the tendon of obturator internus below it.',
  'Part of the short rotator group met in the posterior approach to the hip.',
  'Turning the leg out.', 'Hip external rotation work.', ['hip'])
M('quadratus_femoris', 'Quadratus femoris', 'gluteal', 'short lateral rotators',
  ['Lateral border of the ischial tuberosity'], ['Quadrate tubercle on the intertrochanteric crest of the femur'],
  'Nerve to quadratus femoris', 'L4, L5, S1', 'Medial circumflex femoral artery',
  ['Laterally rotates the thigh', 'Steadies the head of the femur'],
  'A flat square muscle below the gemelli; a strong lateral rotator.',
  'The medial circumflex femoral artery runs deep to it, a main supply to the femoral head.',
  'Turning the leg out.', 'Hip external rotation work.', ['hip'])
M('obturator_externus', 'Obturator externus', 'gluteal', 'short lateral rotators',
  ['Outer surface of the obturator membrane and the bone around it'], ['Trochanteric fossa of the femur'],
  'Obturator nerve (posterior branch)', 'L3, L4', 'Obturator and medial circumflex femoral arteries',
  ['Laterally rotates the thigh', 'Steadies the head of the femur'],
  'Runs under the neck of the femur from the front of the pelvis to the trochanteric fossa.',
  'Supplied by the obturator nerve, unlike the other short rotators.',
  'Turning the leg out.', 'Hip external rotation work.', ['hip'])

# ---------------- front of the hip
M('iliacus', 'Iliacus', 'hip_front', 'iliopsoas',
  ['Iliac fossa, iliac crest and the ala of the sacrum'], ['Lesser trochanter of the femur (with the psoas major tendon)'],
  'Femoral nerve', 'L2, L3', 'Iliolumbar artery (iliac branch)',
  ['Flexes the hip', 'With psoas, flexes the trunk on the thigh (sitting up)'],
  'Fills the inside of the iliac bone and joins psoas major as iliopsoas, the main flexor of the hip.',
  'An iliacus haematoma (often on anticoagulants) can press on the femoral nerve.',
  'Lifting the leg to climb a step.', 'Hanging knee raises, sit-ups.', ['hip'])
M('psoas_major', 'Psoas major', 'hip_front', 'iliopsoas',
  ['Sides of the bodies of T12 to L5 and their discs', 'Transverse processes of the lumbar vertebrae'],
  ['Lesser trochanter of the femur (with iliacus)'],
  'Anterior rami of the lumbar nerves', 'L1, L2, L3', 'Lumbar arteries',
  ['Flexes the hip', 'Flexes the trunk on the thigh', 'Bends the lumbar spine to the same side'],
  'Runs from the lumbar spine over the brim of the pelvis to the femur, joining the trunk to the leg.',
  'The psoas sign (pain on extending the hip) points to an inflamed retrocaecal appendix or a psoas abscess.',
  'Lifting the knee when you walk upstairs.', 'Leg raises, hanging knee raises.', ['hip'],
  ['Root values: texts give L1, L2, L3 or L1 to L3 with L4.'])

# ---------------- thigh: front
M('sartorius', 'Sartorius', 'thigh', 'anterior thigh',
  ['Anterior superior iliac spine'], ['Upper medial surface of the tibia (pes anserinus)'],
  'Femoral nerve', 'L2, L3', 'Muscular branches of the femoral artery',
  ['Flexes, abducts and laterally rotates the hip', 'Flexes the knee'],
  'The longest muscle of the body. It crosses the thigh like a strap and puts the leg in the cross-legged sitting position.',
  'Forms the lateral border of the femoral triangle and the roof of the adductor canal.',
  'Sitting cross-legged.', 'Hip flexion and rotation drills.', ['hip', 'knee'])
M('rectus_femoris', 'Rectus femoris', 'thigh', 'anterior thigh (quadriceps)',
  ['Straight head: anterior inferior iliac spine', 'Reflected head: groove above the acetabulum'],
  ['Base of the patella, then the tibial tuberosity through the patellar ligament'],
  'Femoral nerve', 'L2, L3, L4', 'Lateral circumflex femoral artery',
  ['Extends the knee', 'Flexes the hip'],
  'The only part of quadriceps that crosses the hip, so it both kicks the leg forward and straightens the knee.',
  'Often strained in sprinters and footballers; the knee jerk (L3, L4) tests the quadriceps.',
  'Kicking a ball.', 'Squats, leg extensions.', ['hip', 'knee'])
M('vastus_lateralis', 'Vastus lateralis', 'thigh', 'anterior thigh (quadriceps)',
  ['Greater trochanter, intertrochanteric line and the lateral lip of the linea aspera'],
  ['Patella and the tibial tuberosity through the patellar ligament'],
  'Femoral nerve', 'L2, L3, L4', 'Lateral circumflex femoral artery',
  ['Extends the knee'],
  'The largest part of quadriceps, on the outer side of the thigh.',
  'A common site for intramuscular injection in infants and for muscle biopsy.',
  'Getting up from a chair.', 'Squats, leg press.', ['knee'])
M('vastus_medialis', 'Vastus medialis', 'thigh', 'anterior thigh (quadriceps)',
  ['Intertrochanteric line, spiral line and the medial lip of the linea aspera'],
  ['Patella and the tibial tuberosity through the patellar ligament'],
  'Femoral nerve', 'L2, L3, L4', 'Femoral artery and descending genicular artery',
  ['Extends the knee', 'Lower oblique fibres pull the patella medially and keep it in its groove'],
  'Forms the teardrop bulge above the inner side of the knee; its lowest fibres hold the patella in line.',
  'Weakness lets the patella slip laterally (patellar maltracking); it wastes early after knee injury.',
  'Locking the knee straight.', 'Terminal knee extensions, squats.', ['knee'])
M('vastus_intermedius', 'Vastus intermedius', 'thigh', 'anterior thigh (quadriceps)',
  ['Front and lateral surfaces of the upper two thirds of the femoral shaft'],
  ['Deep surface of the quadriceps tendon to the patella and tibial tuberosity'],
  'Femoral nerve', 'L2, L3, L4', 'Lateral circumflex femoral artery',
  ['Extends the knee'],
  'Lies deep to rectus femoris on the front of the femur.',
  'Its lowest fibres (articularis genus) lift the suprapatellar bursa during extension.',
  'Straightening the knee.', 'Squats, leg extensions.', ['knee'])

# ---------------- thigh: inner side
M('pectineus', 'Pectineus', 'thigh', 'medial thigh',
  ['Pecten pubis (pectineal line of the pubis)'], ['Pectineal line of the femur, below the lesser trochanter'],
  'Femoral nerve (sometimes also the obturator nerve)', 'L2, L3', 'Medial circumflex femoral and obturator arteries',
  ['Adducts the hip', 'Flexes the hip'],
  'A flat muscle in the floor of the femoral triangle, between the hip flexors and the adductors.',
  'Forms part of the floor of the femoral triangle.',
  'Bringing the legs together.', 'Adductor machine.', ['hip'],
  ['Double nerve supply in some texts (femoral and obturator).'])
M('adductor_longus', 'Adductor longus', 'thigh', 'medial thigh',
  ['Body of the pubis, below the pubic crest'], ['Middle third of the linea aspera'],
  'Obturator nerve (anterior branch)', 'L2, L3, L4', 'Profunda femoris artery and obturator artery',
  ['Adducts the hip', 'Helps flex the hip'],
  'The most forward adductor; its edge forms the medial border of the femoral triangle.',
  'Groin strain in footballers usually tears this muscle.',
  'Squeezing the knees together when riding.', 'Adductor machine, Copenhagen planks.', ['hip'])
M('adductor_brevis', 'Adductor brevis', 'thigh', 'medial thigh',
  ['Body and inferior ramus of the pubis'], ['Pectineal line and upper part of the linea aspera'],
  'Obturator nerve', 'L2, L3, L4', 'Profunda femoris artery and obturator artery',
  ['Adducts the hip', 'Helps flex the hip'],
  'Lies behind pectineus and adductor longus; the two branches of the obturator nerve lie in front of and behind it.',
  'A landmark for finding the branches of the obturator nerve.',
  'Bringing the legs together.', 'Adductor machine.', ['hip'])
M('adductor_magnus', 'Adductor magnus', 'thigh', 'medial thigh',
  ['Adductor part: inferior ramus of the pubis and ramus of the ischium', 'Hamstring part: ischial tuberosity'],
  ['Adductor part: gluteal tuberosity, linea aspera and medial supracondylar line', 'Hamstring part: adductor tubercle of the femur'],
  'Adductor part: obturator nerve; hamstring part: tibial part of the sciatic nerve', 'L2, L3, L4',
  'Profunda femoris artery and obturator artery',
  ['Adducts the hip', 'Adductor part flexes the hip; hamstring part extends it'],
  'A large triangular sheet with two parts and two nerves. The femoral artery passes through the gap in it (adductor hiatus).',
  'The adductor hiatus is where the femoral artery becomes the popliteal artery.',
  'Holding the legs together, climbing.', 'Wide stance squats, adductor machine.', ['hip'],
  ['Root values: hamstring part L4; some texts give L2 to L4 for the whole muscle.'])
M('gracilis', 'Gracilis', 'thigh', 'medial thigh',
  ['Body and inferior ramus of the pubis'], ['Upper medial surface of the tibia (pes anserinus)'],
  'Obturator nerve (anterior branch)', 'L2, L3', 'Profunda femoris and medial circumflex femoral arteries',
  ['Adducts the hip', 'Flexes the knee', 'Medially rotates the leg'],
  'A long thin strap on the inner thigh, the only adductor that crosses the knee.',
  'Often used as a muscle or tendon graft (for example in cruciate ligament repair) because it can be spared.',
  'Bringing the legs together.', 'Adductor machine.', ['hip', 'knee'])

# ---------------- thigh: back (hamstrings)
M('biceps_femoris', 'Biceps femoris', 'thigh', 'posterior thigh (hamstrings)',
  ['Long head: ischial tuberosity', 'Short head: lateral lip of the linea aspera'],
  ['Head of the fibula'],
  'Long head: tibial part of the sciatic nerve; short head: common fibular part', 'L5, S1, S2',
  'Perforating branches of the profunda femoris artery',
  ['Flexes the knee', 'Laterally rotates the leg when the knee is bent', 'Long head extends the hip'],
  'The lateral hamstring. Its two heads have two different parts of the sciatic nerve.',
  'Hamstring strains often involve its long head; its tendon guides you to the common fibular nerve behind it.',
  'Bending the knee, walking.', 'Leg curls, Romanian deadlifts.', ['hip', 'knee'])
M('semitendinosus', 'Semitendinosus', 'thigh', 'posterior thigh (hamstrings)',
  ['Ischial tuberosity'], ['Upper medial surface of the tibia (pes anserinus)'],
  'Tibial part of the sciatic nerve', 'L5, S1, S2', 'Perforating branches of the profunda femoris artery',
  ['Extends the hip', 'Flexes the knee', 'Medially rotates the leg when the knee is bent'],
  'A medial hamstring with a long cord-like tendon in its lower half.',
  'Its tendon is a common graft for anterior cruciate ligament reconstruction.',
  'Walking, running.', 'Leg curls, Nordic curls.', ['hip', 'knee'])
M('semimembranosus', 'Semimembranosus', 'thigh', 'posterior thigh (hamstrings)',
  ['Ischial tuberosity'], ['Back of the medial condyle of the tibia'],
  'Tibial part of the sciatic nerve', 'L5, S1, S2', 'Perforating branches of the profunda femoris artery',
  ['Extends the hip', 'Flexes the knee', 'Medially rotates the leg when the knee is bent'],
  'The deeper medial hamstring, flat and membranous above.',
  'A Baker (popliteal) cyst often arises from the bursa between it and the medial head of gastrocnemius.',
  'Walking, running.', 'Leg curls, Romanian deadlifts.', ['hip', 'knee'])

# ---------------- leg: front
M('tibialis_anterior', 'Tibialis anterior', 'leg', 'anterior leg',
  ['Lateral condyle and upper half of the lateral surface of the tibia', 'Interosseous membrane'],
  ['Medial and plantar surfaces of the medial cuneiform and the base of the 1st metatarsal'],
  'Deep fibular nerve', 'L4, L5', 'Anterior tibial artery',
  ['Dorsiflexes the ankle', 'Inverts the foot', 'Holds up the medial arch'],
  'Lies just lateral to the shin. It lifts the front of the foot so the toes clear the ground when you walk.',
  'Weakness (deep or common fibular nerve injury) gives foot drop with a high-stepping gait.',
  'Clearing the toes in walking.', 'Toe raises (heel walking), resisted dorsiflexion.', ['ankle', 'subtalar'])
M('extensor_hallucis_longus', 'Extensor hallucis longus', 'leg', 'anterior leg',
  ['Middle half of the anterior surface of the fibula', 'Interosseous membrane'],
  ['Base of the distal phalanx of the big toe'],
  'Deep fibular nerve', 'L5, S1', 'Anterior tibial artery',
  ['Extends the big toe', 'Dorsiflexes the ankle'],
  'Lifts the big toe; its tendon stands out on the top of the foot.',
  'Testing big toe extension checks the L5 root.',
  'Lifting the big toe.', 'Toe raises.', ['ankle', 'big_toe_mtp', 'big_toe_ip'],
  ['Root values: texts give L5 or L5, S1.'])
M('extensor_digitorum_longus', 'Extensor digitorum longus', 'leg', 'anterior leg',
  ['Lateral condyle of the tibia', 'Upper three quarters of the anterior surface of the fibula', 'Interosseous membrane'],
  ['Middle and distal phalanges of the 2nd to 5th toes through the extensor expansions'],
  'Deep fibular nerve', 'L5, S1', 'Anterior tibial artery',
  ['Extends the 2nd to 5th toes', 'Dorsiflexes the ankle'],
  'Lifts the four small toes; its four tendons fan out on the top of the foot.',
  'Paralysed with tibialis anterior in foot drop.',
  'Lifting the toes.', 'Toe raises.', ['ankle', 'toe_mtp'])
M('fibularis_tertius', 'Fibularis tertius', 'leg', 'anterior leg',
  ['Lower third of the anterior surface of the fibula'], ['Dorsal surface of the base of the 5th metatarsal'],
  'Deep fibular nerve', 'L5, S1', 'Anterior tibial artery',
  ['Dorsiflexes the ankle', 'Everts the foot'],
  'A small lower part of extensor digitorum longus that goes to the 5th metatarsal; it is absent in some people.',
  'Sometimes absent, so it should not be relied on as a landmark.',
  'Lifting the outer edge of the foot.', 'Toe raises.', ['ankle', 'subtalar'])

# ---------------- leg: outer side
M('fibularis_longus', 'Fibularis longus', 'leg', 'lateral leg',
  ['Head and upper two thirds of the lateral surface of the fibula'],
  ['Base of the 1st metatarsal and the medial cuneiform (its tendon crosses the sole)'],
  'Superficial fibular nerve', 'L5, S1, S2', 'Fibular and anterior tibial arteries',
  ['Everts the foot', 'Plantarflexes the ankle', 'Supports the arches of the foot'],
  'Its tendon passes behind the lateral malleolus and under the foot like a sling.',
  'Fibular tendon injury follows ankle sprains; weak eversion is part of common fibular nerve palsy.',
  'Balancing on uneven ground.', 'Banded eversion, single-leg balance work.', ['ankle', 'subtalar'],
  ['Root values: texts give L5, S1 or L5, S1, S2.'])
M('fibularis_brevis', 'Fibularis brevis', 'leg', 'lateral leg',
  ['Lower two thirds of the lateral surface of the fibula'], ['Tuberosity on the base of the 5th metatarsal'],
  'Superficial fibular nerve', 'L5, S1, S2', 'Fibular artery',
  ['Everts the foot', 'Plantarflexes the ankle'],
  'Lies under fibularis longus; its tendon runs behind the lateral malleolus to the 5th metatarsal.',
  'An inversion injury can pull off the base of the 5th metatarsal where this tendon attaches.',
  'Catching the foot when the ankle rolls in.', 'Banded eversion.', ['ankle', 'subtalar'],
  ['Root values: texts give L5, S1 or L5, S1, S2.'])

# ---------------- leg: back
M('gastrocnemius', 'Gastrocnemius', 'leg', 'posterior leg (superficial)',
  ['Lateral head: lateral surface of the lateral condyle of the femur', 'Medial head: popliteal surface above the medial condyle'],
  ['Back of the calcaneus through the calcaneal (Achilles) tendon'],
  'Tibial nerve', 'S1, S2', 'Sural arteries (from the popliteal artery)',
  ['Plantarflexes the ankle', 'Flexes the knee'],
  'The rounded calf muscle. It crosses the knee too, so it is strongest when the knee is straight.',
  'The ankle jerk tests S1; Achilles tendon rupture gives a positive Thompson test.',
  'Pushing off when walking, running, jumping.', 'Standing calf raises.', ['knee', 'ankle'])
M('soleus', 'Soleus', 'leg', 'posterior leg (superficial)',
  ['Back of the head and upper fibula', 'Soleal line and medial border of the tibia', 'Tendinous arch between them'],
  ['Back of the calcaneus through the calcaneal (Achilles) tendon'],
  'Tibial nerve', 'S1, S2', 'Posterior tibial, fibular and sural arteries',
  ['Plantarflexes the ankle', 'Keeps the body from falling forward when standing'],
  'A flat broad muscle under gastrocnemius. It works all day in standing and pumps venous blood back up the leg.',
  'The calf muscle pump: poor pumping with immobility helps clots form in the deep veins.',
  'Standing still, walking.', 'Seated calf raises.', ['ankle'])
M('plantaris', 'Plantaris', 'leg', 'posterior leg (superficial)',
  ['Lower lateral supracondylar line of the femur and the oblique popliteal ligament'],
  ['Back of the calcaneus, beside the calcaneal tendon'],
  'Tibial nerve', 'S1, S2', 'Sural arteries',
  ['Weakly helps gastrocnemius plantarflex the ankle and flex the knee'],
  'A small belly with a very long thin tendon; it is missing in some people.',
  'Its tendon is used as a graft; its rupture can mimic a calf tear.',
  'Pushing off in walking.', 'Calf raises (helper).', ['knee', 'ankle'])
M('popliteus', 'Popliteus', 'leg', 'posterior leg (deep)',
  ['Lateral surface of the lateral condyle of the femur', 'Lateral meniscus'],
  ['Back of the tibia above the soleal line'],
  'Tibial nerve', 'L4, L5, S1', 'Inferior genicular arteries',
  ['Unlocks the extended knee by laterally rotating the femur on the tibia', 'Weakly flexes the knee'],
  'A small deep muscle behind the knee. It turns the key that unlocks a fully straightened knee.',
  'Pulls the lateral meniscus back during flexion, which protects it from being trapped.',
  'Starting to bend the knee from standing straight.', 'Leg curls (start of the movement).', ['knee'])
M('flexor_hallucis_longus', 'Flexor hallucis longus', 'leg', 'posterior leg (deep)',
  ['Lower two thirds of the back of the fibula', 'Interosseous membrane'],
  ['Base of the distal phalanx of the big toe'],
  'Tibial nerve', 'S2, S3', 'Fibular artery',
  ['Flexes the big toe', 'Helps plantarflex the ankle', 'Supports the medial arch'],
  'Gives the final push-off from the big toe in walking.',
  'Its tendon can be pinched behind the ankle in dancers (posterior ankle impingement).',
  'Pushing off from the big toe.', 'Toe curls, calf raises.', ['ankle', 'big_toe_mtp', 'big_toe_ip'],
  ['Root values: texts give S2, S3 or L5, S1, S2.'])
M('flexor_digitorum_longus', 'Flexor digitorum longus', 'leg', 'posterior leg (deep)',
  ['Back of the tibia below the soleal line'],
  ['Bases of the distal phalanges of the 2nd to 5th toes'],
  'Tibial nerve', 'S2, S3', 'Posterior tibial artery',
  ['Flexes the 2nd to 5th toes', 'Helps plantarflex the ankle', 'Supports the arches'],
  'Curls the four small toes so they grip the ground.',
  'Its tendons cross with flexor hallucis longus in the sole (the knot of Henry).',
  'Gripping the ground with the toes.', 'Towel curls with the toes.', ['ankle', 'toe_mtp'],
  ['Root values: texts give S2, S3 or L5, S1, S2.'])
M('tibialis_posterior', 'Tibialis posterior', 'leg', 'posterior leg (deep)',
  ['Interosseous membrane and the adjoining backs of the tibia and fibula'],
  ['Tuberosity of the navicular, with slips to the cuneiforms, cuboid and bases of the 2nd to 4th metatarsals'],
  'Tibial nerve', 'L4, L5', 'Posterior tibial artery',
  ['Inverts the foot', 'Plantarflexes the ankle', 'Main support of the medial arch'],
  'The deepest calf muscle. Its tendon runs behind the medial malleolus to hold up the arch.',
  'Tibialis posterior tendon dysfunction is the commonest cause of acquired flat foot in adults.',
  'Holding the arch when standing and walking.', 'Single-leg heel raises, banded inversion.', ['ankle', 'subtalar'],
  ['Root values: texts give L4, L5 or L5, S1.'])

# ---------------- foot: top
M('extensor_digitorum_brevis', 'Extensor digitorum brevis', 'foot', 'dorsum of foot',
  ['Upper surface of the calcaneus and the inferior extensor retinaculum'],
  ['Tendons of extensor digitorum longus to the 2nd to 4th toes'],
  'Deep fibular nerve', 'L5, S1', 'Dorsalis pedis artery (lateral tarsal branch)',
  ['Extends the 2nd to 4th toes'],
  'A small soft bulge on the outer top of the foot, in front of the ankle.',
  'Its bulk is checked when testing the deep fibular nerve (L5, S1); it can be mistaken for swelling.',
  'Lifting the toes.', 'Toe raises.', ['toe_mtp'])
M('extensor_hallucis_brevis', 'Extensor hallucis brevis', 'foot', 'dorsum of foot',
  ['Upper surface of the calcaneus (with extensor digitorum brevis)'], ['Base of the proximal phalanx of the big toe'],
  'Deep fibular nerve', 'L5, S1', 'Dorsalis pedis artery',
  ['Extends the big toe at the metatarsophalangeal joint'],
  'The medial slip of extensor digitorum brevis, going to the big toe.',
  'The dorsalis pedis pulse is felt next to its tendon.',
  'Lifting the big toe.', 'Toe raises.', ['big_toe_mtp'])

# ---------------- foot: sole
M('abductor_hallucis', 'Abductor hallucis', 'foot', 'sole (1st layer)',
  ['Medial process of the calcaneal tuberosity', 'Flexor retinaculum and plantar aponeurosis'],
  ['Medial side of the base of the proximal phalanx of the big toe'],
  'Medial plantar nerve', 'S1, S2', 'Medial plantar artery',
  ['Abducts the big toe', 'Helps flex the big toe', 'Supports the medial arch'],
  'Forms the soft medial border of the sole.',
  'The tibial nerve and its plantar branches pass deep to it (tarsal tunnel).',
  'Balancing on the inside of the foot.', 'Short foot exercise.', ['big_toe_mtp'], ['Root values: texts give S1, S2 or S2, S3 (medial plantar nerve).'])

M('flexor_digitorum_brevis', 'Flexor digitorum brevis', 'foot', 'sole (1st layer)',
  ['Medial process of the calcaneal tuberosity and the plantar aponeurosis'],
  ['Middle phalanges of the 2nd to 5th toes'],
  'Medial plantar nerve', 'S1, S2', 'Medial and lateral plantar arteries',
  ['Flexes the 2nd to 5th toes at the middle joints', 'Supports the arches'],
  'Lies in the middle of the sole just under the plantar aponeurosis.',
  'Its tendons split to let the flexor digitorum longus tendons pass, like the hand.',
  'Gripping the ground with the toes.', 'Towel curls.', ['toe_mtp'], ['Root values: texts give S1, S2 or S2, S3 (medial plantar nerve).'])

M('abductor_digiti_minimi_foot', 'Abductor digiti minimi (foot)', 'foot', 'sole (1st layer)',
  ['Medial and lateral processes of the calcaneal tuberosity and the plantar aponeurosis'],
  ['Lateral side of the base of the proximal phalanx of the little toe'],
  'Lateral plantar nerve', 'S2, S3', 'Lateral plantar artery',
  ['Abducts and flexes the little toe', 'Supports the lateral arch'],
  'Forms the soft lateral border of the sole.',
  'Entrapment of the nerve to it (Baxter nerve) is a cause of heel pain.',
  'Balancing on the outer edge of the foot.', 'Toe spreading drills.', ['toe_mtp'])
M('quadratus_plantae', 'Quadratus plantae', 'foot', 'sole (2nd layer)',
  ['Medial and lateral sides of the plantar surface of the calcaneus'],
  ['Lateral border of the flexor digitorum longus tendon'],
  'Lateral plantar nerve', 'S2, S3', 'Medial and lateral plantar arteries',
  ['Straightens the pull of flexor digitorum longus so the toes flex in line'],
  'Pulls on the long flexor tendon from the side, correcting its oblique pull.',
  'Also called flexor accessorius.',
  'Curling the toes evenly.', 'Toe curls.', [])
M('lumbricals_foot', 'Lumbricals (foot)', 'foot', 'sole (2nd layer)',
  ['Tendons of flexor digitorum longus (1st from one tendon, 2nd to 4th from two neighbouring tendons)'],
  ['Medial sides of the extensor expansions of the 2nd to 5th toes'],
  '1st: medial plantar nerve; 2nd to 4th: lateral plantar nerve', 'S2, S3', 'Plantar metatarsal arteries',
  ['Flex the metatarsophalangeal joints', 'Extend the interphalangeal joints'],
  'Four small worm-like muscles, like those of the hand, that keep the toes straight while the knuckles bend.',
  'Weak intrinsic muscles lead to claw toes.',
  'Keeping the toes flat while pushing off.', 'Short foot exercise.', ['toe_mtp'])
M('flexor_hallucis_brevis', 'Flexor hallucis brevis', 'foot', 'sole (3rd layer)',
  ['Plantar surfaces of the cuboid and lateral cuneiform'],
  ['Both sides of the base of the proximal phalanx of the big toe, through two sesamoid bones'],
  'Medial plantar nerve', 'S1, S2', 'Medial plantar artery',
  ['Flexes the big toe at the metatarsophalangeal joint'],
  'Has two heads, each with a sesamoid bone in its tendon under the head of the 1st metatarsal.',
  'Sesamoiditis and sesamoid fractures cause pain under the big toe joint.',
  'Pushing off from the big toe.', 'Toe curls, calf raises.', ['big_toe_mtp'], ['Root values: texts give S1, S2 or S2, S3 (medial plantar nerve).'])

M('adductor_hallucis', 'Adductor hallucis', 'foot', 'sole (3rd layer)',
  ['Oblique head: bases of the 2nd to 4th metatarsals', 'Transverse head: plantar ligaments of the 3rd to 5th metatarsophalangeal joints'],
  ['Lateral side of the base of the proximal phalanx of the big toe'],
  'Deep branch of the lateral plantar nerve', 'S2, S3', 'Lateral plantar artery',
  ['Adducts the big toe', 'Helps hold the transverse arch'],
  'Two heads, oblique and transverse, that pull the big toe towards the 2nd toe.',
  'Its pull adds to the deformity in hallux valgus (bunion).',
  'Keeping the forefoot together.', 'Short foot exercise.', ['big_toe_mtp'])
M('flexor_digiti_minimi_brevis_foot', 'Flexor digiti minimi brevis (foot)', 'foot', 'sole (3rd layer)',
  ['Base of the 5th metatarsal'], ['Lateral side of the base of the proximal phalanx of the little toe'],
  'Superficial branch of the lateral plantar nerve', 'S2, S3', 'Lateral plantar artery',
  ['Flexes the little toe at the metatarsophalangeal joint'],
  'A small muscle under the 5th metatarsal.',
  'Part of the lateral group supplied by the lateral plantar nerve.',
  'Gripping with the little toe.', 'Toe curls.', ['toe_mtp'])
M('plantar_interossei', 'Plantar interossei', 'foot', 'sole (4th layer)',
  ['Medial sides of the 3rd to 5th metatarsals'],
  ['Medial sides of the bases of the proximal phalanges of the 3rd to 5th toes'],
  'Lateral plantar nerve', 'S2, S3', 'Plantar metatarsal arteries',
  ['Adduct the 3rd to 5th toes towards the 2nd toe', 'Flex the metatarsophalangeal joints'],
  'Three small muscles between the metatarsals that bring the toes together (PAD: plantar adduct).',
  'In the foot the axis of toe movement is the 2nd toe, not the 3rd finger as in the hand.',
  'Keeping the toes together.', 'Toe squeezes.', ['toe_mtp'])
M('dorsal_interossei_foot', 'Dorsal interossei (foot)', 'foot', 'sole (4th layer)',
  ['Facing sides of the 1st to 5th metatarsals (each with two heads)'],
  ['Bases of the proximal phalanges: both sides of the 2nd toe, lateral sides of the 3rd and 4th toes'],
  'Lateral plantar nerve', 'S2, S3', 'Dorsal metatarsal arteries',
  ['Abduct the 2nd to 4th toes away from the line of the 2nd toe', 'Flex the metatarsophalangeal joints'],
  'Four bipennate muscles between the metatarsals that spread the toes (DAB: dorsal abduct).',
  'The 1st dorsal interosseous space is where the dorsalis pedis artery dives into the sole.',
  'Spreading the toes.', 'Toe spreading drills.', ['toe_mtp'])

for m in MUS:
    for k in ('origin', 'insertion', 'actions'):
        assert m[k], (m['id'], k)
assert len({m['id'] for m in MUS}) == len(MUS)
out = dict(feature='AnatoMotion', stage='lower_limb', version=1, date='2026-12-19', status='draft',
           sources=["Gray's Anatomy for Students / Gray's Anatomy (41st ed.)", 'Moore, Clinically Oriented Anatomy',
                    'Snell, Clinical Anatomy by Regions', 'B D Chaurasia, Human Anatomy (Vol 2)'],
           notes='Root values follow the common textbook values; lines where texts disagree are flagged in check_flags.',
           regions=['gluteal', 'hip_front', 'thigh', 'leg', 'foot'], count=len(MUS), muscles=MUS)
txt = json.dumps(out, ensure_ascii=False, indent=1)
assert '\u2014' not in txt
open(OUT, 'w').write(txt)
print('lower limb muscles', len(MUS), '->', OUT)
