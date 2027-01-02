# Vertigo and eye movement clinical rules (Otos)

Scope: clinician reference rules backing the vertigo truth table, repositioning manoeuvres, and case bank. All eye directions use the patient's point of view. Review status: `ai_drafted` (awaiting specialist ENT/neuro-otology sign-off).

---

## V1. Direction and torsion conventions
- Always describe nystagmus from the **patient's point of view**, never the examiner's.
- Name nystagmus by its **fast phase**:
  - `patientRight`: fast phase beats towards the patient's right side (to the examiner's left when facing the patient).
  - `patientLeft`: fast phase beats towards the patient's left side (to the examiner's right when facing the patient).
  - `up`: fast phase beats towards the patient's forehead.
  - `down`: fast phase beats towards the patient's chin.
- Name **torsion** by the direction the upper pole (12 o'clock position) of the eye beats:
  - `patientRight`: upper pole rotates towards the patient's right ear.
  - `patientLeft`: upper pole rotates towards the patient's left ear.
- Avoiding clockwise/counter-clockwise labels prevents examiner-view inversion errors.
- **Sources:** Eggers et al., *J Vestib Res* 2019 (Barany Society eye movement definitions, `https://doi.org/10.3233/VES-190658`); von Brevern et al., *J Vestib Res* 2015 (`https://doi.org/10.3233/VES-150553`).

## V2. ICVD / Barany Society BPPV diagnostic framework
- Core clinical features: recurrent attacks of positional vertigo or positional dizziness provoked by lying down or turning over in the supine position.
- Attacks last seconds to less than 1 minute in canalithiasis, or longer than 1 minute in cupulolithiasis.
- Positional nystagmus must match a specific semicircular canal plane and must not be better explained by another disorder (such as vestibular migraine or central positional nystagmus).
- Definitive BPPV diagnosis requires objective observation of positional nystagmus during Dix-Hallpike or supine roll testing, not history alone.
- **Sources:** von Brevern et al., *J Vestib Res* 2015 (`https://pubmed.ncbi.nlm.nih.gov/26756126/`); AAO-HNSF Clinical Practice Guideline: BPPV (Update) 2017 (`https://doi.org/10.1177/0194599816689667`).

## V3. Dix-Hallpike test technique
- Start with the patient sitting upright on the examination couch, positioned so the head will clear the end of the couch when lying flat.
- Warn the patient to expect brief spinning and to keep the eyes open.
- Rotate the patient's head **45 degrees** towards the side being tested (`dixhallpike-R` turns yaw +45 degrees; `dixhallpike-L` turns yaw -45 degrees).
- Quickly lower the patient from sitting to supine with the neck extended about **20 degrees** (head hanging below the horizontal), keeping the tested ear down.
- Support the head firmly; observe the eyes continuously for at least **30 to 60 seconds** for nystagmus latency, direction, torsion, duration, and reversal on sitting up.
- Sit the patient back up, observe for reversal nystagmus, rest briefly, then repeat on the opposite side.
- Use Frenzel goggles or infrared video goggles when available to remove visual fixation.
- **Sources:** AAO-HNSF BPPV Guideline 2017 (`https://doi.org/10.1177/0194599816689667`); repo protocol `kb/clinical-protocols/bppv-vertigo.json`.

## V4. Supine roll test (Pagnini-McClure) technique
- Performed when history suggests BPPV but Dix-Hallpike is negative or shows horizontal nystagmus.
- Start with the patient supine and the head flexed **30 degrees** forward (using a pillow or wedge) to place the horizontal semicircular canals vertically.
- Rapidly turn the head **90 degrees** to one side (`roll-R`: yaw +90; `roll-L`: yaw -90), holding for **30 to 60 seconds** while observing horizontal nystagmus direction, intensity, latency, and duration.
- Return the head to midline, let symptoms settle, then turn **90 degrees** to the opposite side and observe again.
- **Sources:** AAO-HNSF BPPV Guideline 2017 (`https://doi.org/10.1177/0194599816689667`); von Brevern et al., *J Vestib Res* 2015 (`https://doi.org/10.3233/VES-150553`).

## V5. Posterior canal canalithiasis (`pc-canal`)
- Most common form of BPPV (around 85 to 95% of cases). Free-floating otoconia move ampullofugally in the long arm of the posterior canal during Dix-Hallpike, exciting the canal.
- **Side affected:** Lower (downward) ear on positive Dix-Hallpike.
- **Direction (patient's view):** Upbeating vertical (`up`) with torsion upper pole towards the lower/affected ear (`patientRight` on `dixhallpike-R` for right PC; `patientLeft` on `dixhallpike-L` for left PC).
- **Latency:** Brief, typically **1 to 20 seconds** (commonly 1 to 5 seconds).
- **Duration:** Crescendo-decrescendo, resolving within **5 to 60 seconds** (under 1 minute).
- **Fatigue:** Decreases with repeated Dix-Hallpike testing (do not repeat solely to demonstrate fatiguing because it causes distress and makes repositioning harder).
- **Reversal on sitting up:** Frequently reverses transiently (`down`, torsion upper pole towards the opposite/unaffected ear).
- **Sources:** von Brevern et al., *J Vestib Res* 2015 (`https://doi.org/10.3233/VES-150553`); AAO-HNSF BPPV Guideline 2017 (`https://doi.org/10.1177/0194599816689667`).

## V6. Posterior canal cupulolithiasis (`pc-cupula`)
- Otoconia adhere to the cupula of the posterior canal, making it gravity-sensitive.
- **Direction (patient's view):** Upbeating vertical (`up`) with torsion upper pole towards the lower/affected ear (best elicited on half Dix-Hallpike or standard Dix-Hallpike).
- **Latency:** Little or none (**0 to 3 seconds**).
- **Duration:** Persistent, **longer than 1 minute** (continues while head remains in the provoking position).
- **Fatigue:** Minimal or absent.
- **Reversal on sitting up:** May reverse weakly or stop when returning to neutral.
- **Sources:** von Brevern et al., *J Vestib Res* 2015 (`https://doi.org/10.3233/VES-150553`).

## V7. Horizontal canal canalithiasis, geotropic (`hc-geo`)
- Free-floating otoconia in the long arm of the horizontal (lateral) semicircular canal.
- **Direction on supine roll:** Horizontal nystagmus beating **towards the ground** (geotropic) on both sides: `patientRight` on `roll-R`, `patientLeft` on `roll-L`.
- **Latency:** Brief (**0 to 10 seconds**).
- **Duration:** Usually under 1 minute (**10 to 60 seconds**; may persist slightly longer than posterior canal BPPV).
- **Fatigue:** Less fatigable than posterior canal BPPV.
- **Affected side:** The side with the **stronger** nystagmus (and stronger vertigo) per Ewald's second law (ampullopetal flow excites more than ampullofugal inhibits).
- **Dix-Hallpike:** Often negative, though weak horizontal nystagmus may occasionally appear; if seen, proceed directly to the supine roll test.
- **Sources:** von Brevern et al., *J Vestib Res* 2015 (`https://doi.org/10.3233/VES-150553`); AAO-HNSF BPPV Guideline 2017 (`https://doi.org/10.1177/0194599816689667`).

## V8. Horizontal canal apogeotropic variant (`hc-apo`)
- Caused by cupulolithiasis (debris attached to the cupula) or debris in the anterior/short arm near the cupula.
- **Direction on supine roll:** Horizontal nystagmus beating **away from the ground** (apogeotropic, towards the ceiling) on both sides: `patientLeft` on `roll-R`, `patientRight` on `roll-L`.
- **Latency:** Little or none (**0 to 3 seconds**).
- **Duration:** Persistent (**longer than 1 minute**) while the head remains turned.
- **Fatigue:** Absent or minimal.
- **Affected side:** The side with the **weaker** nystagmus (putting the affected ear down causes inhibitory ampullofugal cupular deflection; putting the healthy ear down causes stronger excitatory ampullopetal deflection).
- **Sources:** von Brevern et al., *J Vestib Res* 2015 (`https://doi.org/10.3233/VES-150553`); AAO-HNSF BPPV Guideline 2017 (`https://doi.org/10.1177/0194599816689667`).

## V9. Picking the affected side in horizontal canal BPPV
- **Supine roll test:**
  - **Geotropic (`hc-geo`):** Affected ear = side with **stronger** nystagmus.
  - **Apogeotropic (`hc-apo`):** Affected ear = side with **weaker** nystagmus.
- **Bow and lean test** (used when roll-test asymmetry is unclear):
  - Seat the patient upright; pitch head forward (**bow**, ~90 degrees flexion) and backward (**lean**, ~45 degrees extension).
  - **Geotropic (canalithiasis):** Bow nystagmus beats **towards the affected ear**; lean beats towards the healthy ear.
  - **Apogeotropic (cupulolithiasis):** Bow nystagmus beats **towards the healthy ear**; lean beats **towards the affected ear**.
- **Null point / pseudospontaneous nystagmus:** In cupulolithiasis, turning the head gently 10 to 30 degrees towards the affected side in supine often stops nystagmus transiently (the null point where the cupula aligns with gravity).
- **Sources:** Choung et al., *Laryngoscope* 2006 (`https://pubmed.ncbi.nlm.nih.gov/16954984/`); AAO-HNSF BPPV Guideline 2017 (`https://doi.org/10.1177/0194599816689667`).

## V10. Anterior canal canalithiasis (`ac-canal`)
- Rare (<3% of BPPV). Because the anterior canal shares a functional plane with the **contralateral posterior canal** (RALP: right anterior, left posterior; LARP: left anterior, right posterior), it is most strongly excited by the **contralateral Dix-Hallpike** (affected ear **up**) or straight head-hanging.
- **Direction (patient's view):** Predominantly **downbeating** (`down`) with a subtle torsional component whose upper pole beats **towards the affected (ipsilateral) ear** (`patientRight` for right AC; `patientLeft` for left AC).
- **Latency:** Brief (**1 to 20 seconds**).
- **Duration:** Under 1 minute (**5 to 60 seconds**).
- **Reversal on sitting up:** Often absent or mild upbeating reversal.
- **Differential warning:** Positional downbeating nystagmus is far more often **central** (cerebellar/brainstem) or vestibular migraine than true AC-BPPV. Look carefully for latency, torsion, finite duration, and absence of neurological signs; arrange MRI if any atypical feature exists.
- **Sources:** von Brevern et al., *J Vestib Res* 2015 (`https://doi.org/10.3233/VES-150553`).

## V11. Epley manoeuvre (posterior canal BPPV)
- First-line canalith repositioning procedure for `pc-canal` (single-session success ~80%, >85% after 1 to 2 sessions).
- **For right posterior canal (mirror yaw signs for left):**
  1. Sitting upright, head turned **45 degrees right** (yaw +45, pitch 0).
  2. Quickly lie back to supine with neck extended **20 to 30 degrees** (right Dix-Hallpike; yaw +45, pitch +25). Hold **30 to 60 seconds** (or until nystagmus/vertigo stop).
  3. Rotate head **90 degrees left** to yaw -45 while keeping neck extended (**pitch +25**). Hold **30 to 60 seconds**.
  4. Roll body onto the **left side** (`side-left`) and turn head a further 90 degrees left so the nose points **45 degrees down towards the floor** (head rotated 45 degrees towards the floor relative to the left shoulder). Hold **30 to 60 seconds**.
  5. Keep chin slightly tucked and sit the patient upright (legs over side of couch). Hold **30 to 60 seconds** and guard against sudden imbalance/falls.
- **Sources:** AAO-HNSF BPPV Guideline 2017 (`https://doi.org/10.1177/0194599816689667`); repo protocol `kb/clinical-protocols/bppv-vertigo.json`.

## V12. Semont (liberatory) manoeuvre (posterior canal BPPV)
- Alternative to Epley with comparable efficacy; useful in patients with limited neck rotation (and used for `pc-cupula` as well as `pc-canal`).
- **For right posterior canal (mirror for left):**
  1. Sit on edge of couch, head turned **45 degrees left** (away from affected right ear; yaw -45, pitch 0).
  2. Rapidly lie sideways onto the **affected right side** (`side-right`), keeping head turned 45 degrees up towards the ceiling. Hold **60 seconds** (or until nystagmus settles).
  3. In one brisk continuous swing (keeping head orientation fixed relative to shoulders), move through sitting straight over onto the **unaffected left side** (`side-left`), so the nose now faces **45 degrees down towards the floor**. Hold **60 seconds**.
  4. Slowly return to sitting upright. Guard for transient dizziness/falls.
- **Sources:** AAO-HNSF BPPV Guideline 2017 (`https://doi.org/10.1177/0194599816689667`).

## V13. Gufoni manoeuvre, geotropic variant (`hc-geo`)
- Simple, rapid bedside manoeuvre for geotropic horizontal canal BPPV; effective even when rolling supine is difficult.
- **For right horizontal canal (mirror for left):**
  1. Sit on edge of couch, facing straight ahead (yaw 0, pitch 0).
  2. Briskly lie down onto the **unaffected (left) side** (`side-left`), head neutral relative to trunk (yaw 0, pitch 0). Hold **60 to 120 seconds** until nystagmus stops or subsides.
  3. Quickly rotate the head **45 degrees downward** (nose towards floor, pitch -45 / yaw -45 in supine frame). Hold **120 seconds**.
  4. Slowly sit back up keeping the head turned briefly, then straighten.
- **Sources:** AAO-HNSF BPPV Guideline 2017 (`https://doi.org/10.1177/0194599816689667`); Kim et al., *Neurology* 2012 (`https://pubmed.ncbi.nlm.nih.gov/22592363/`).

## V14. Gufoni manoeuvre, apogeotropic variant (`hc-apo`, nose-up / Appiani)
- Moves debris off the cupula or from the anterior arm into the posterior arm, often converting apogeotropic BPPV to the easier geotropic variant (repeat roll test after the manoeuvre to verify).
- **For right horizontal canal (mirror for left):**
  1. Sit on edge of couch, facing straight ahead (yaw 0, pitch 0).
  2. Briskly lie down onto the **affected (right) side** (`side-right`), head neutral relative to trunk. Hold **60 to 120 seconds**.
  3. Quickly rotate the head **45 degrees upward** (nose towards ceiling). Hold **120 seconds**.
  4. Slowly return to sitting upright. Repeat supine roll test; if converted to geotropic, follow with geotropic Gufoni or barbecue roll.
- **Sources:** AAO-HNSF BPPV Guideline 2017 (`https://doi.org/10.1177/0194599816689667`); Kim et al., *Neurology* 2012 (`https://pubmed.ncbi.nlm.nih.gov/22592363/`).

## V15. Barbecue (Lempert) roll manoeuvre (`hc-geo`)
- Serial 90-degree rotations away from the affected horizontal canal (270 to 360 degrees total).
- **For right horizontal canal (mirror for left):**
  1. Lie **supine** with head turned **90 degrees right** (affected ear down, yaw +90, pitch 0). Hold **30 to 60 seconds**.
  2. Turn head to **midline supine** (yaw 0, pitch 0). Hold **30 to 60 seconds**.
  3. Turn head **90 degrees left** (unaffected ear down, yaw -90, pitch 0). Hold **30 to 60 seconds**.
  4. Roll body **prone** (face down / forehead on hands, pitch 0). Hold **30 to 60 seconds**.
  5. Complete the turn onto the **right side** (or continue supine) and slowly sit up with head level. Hold **30 to 60 seconds**.
- **Sources:** AAO-HNSF BPPV Guideline 2017 (`https://doi.org/10.1177/0194599816689667`); Lempert & Tiel-Wilck, *Neurology* 1996.

## V16. Contraindications, cautions, post-manoeuvre advice, and drug role in BPPV
- **Cautions / relative contraindications:** Severe cervical spondylosis, cervical instability (for example rheumatoid arthritis, Down syndrome), recent neck trauma or surgery, severe spinal stenosis, known or suspected vertebral/carotid artery dissection, acute unstable cardiopulmonary disease, severe retinal detachment (check ophthalmology guidance). Use modified positioning (tilt table, pillow-supported trunk tilt without neck extension) or refer.
- **Post-manoeuvre restrictions:** **Do NOT impose** upright sleeping, cervical collars, or lying restrictions after Epley or other manoeuvres (AAO-HNS strong recommendation against).
- **Vestibular suppressants:** Do **NOT** routinely treat BPPV with antihistamines (meclizine, cinnarizine, promethazine, dimenhydrinate) or benzodiazepines; they do not clear otoconia, delay compensation, and increase falls in older adults.
- **Antiemetics (severe nausea around manoeuvre only):** From repo protocol `kb/clinical-protocols/bppv-vertigo.json`: Prochlorperazine 12.5 mg deep IM once or 5 to 10 mg PO up to three times daily for 1 to 2 days only; or Ondansetron 4 mg IV/PO single dose.
- **Sources:** AAO-HNSF BPPV Guideline 2017 (`https://doi.org/10.1177/0194599816689667`); `kb/clinical-protocols/bppv-vertigo.json`.

## V17. HINTS and HINTS plus eligibility
- **Valid ONLY in the Acute Vestibular Syndrome (AVS):** sudden-onset, **continuous** vertigo/dizziness still present at the bedside, lasting hours to days, accompanied by **spontaneous nystagmus** (and usually nausea, head-motion intolerance, and gait unsteadiness).
- **NOT valid in:**
  - Brief positional vertigo (BPPV): use Dix-Hallpike / supine roll instead.
  - Resolved episodic vertigo / TIA with no active vertigo or nystagmus: a normal head impulse test is expected and **does not** exclude ischaemia.
  - Isolated dizziness without spontaneous nystagmus (perform standing gait/truncal ataxia exam and evaluate non-vestibular causes).
- **Operator requirement:** Must be performed by a trained clinician (GRACE-3 2023). If no trained examiner is available, do not rely on HINTS alone to discharge a suspected AVS stroke.
- **Mnemonic:** **INFARCT** (central/concerning features): **I**mpulse **N**ormal, **F**ast-phase **A**lternating (direction-changing nystagmus), **R**efixation on **C**over **T**est (skew deviation).
- **Sources:** Kattah et al., *Stroke* 2009 (`https://pubmed.ncbi.nlm.nih.gov/19762709/`); Newman-Toker et al., *Acad Emerg Med* 2013 (`https://pubmed.ncbi.nlm.nih.gov/24127701/`); Edlow et al., GRACE-3, *Acad Emerg Med* 2023 (`https://doi.org/10.1111/acem.14728`).

## V18. Head impulse test (HIT) interpretation
- **Technique:** Patient fixates on the examiner's nose. Examiner holds the head firmly and delivers small-amplitude (10 to 20 degrees), high-acceleration, unpredictable horizontal head thrusts to right (`impulse-R`) and left (`impulse-L`).
- **Normal (`impulse: "normal"`):** Eyes stay locked on the target with no catch-up saccade. In a patient with **AVS and spontaneous nystagmus**, a **normal bilateral HIT is a central (stroke) red flag** (classic in PICA stroke, because the peripheral VOR arc is intact).
- **Abnormal (`impulse: "corrective-saccade"`):** Eyes drift off target during the rapid thrust towards the deficient ear, followed by a visible **overt catch-up saccade** back to the nose. Points to peripheral vestibulopathy on the side the head was turned towards (for example right vestibular neuritis gives corrective saccade on `impulse-R`).
- **Trap (AICA stroke):** An **AICA** infarct can produce an ipsilateral corrective saccade (labyrinthine artery ischaemia), mimicking vestibular neuritis. Always complete Nystagmus, Skew, hearing check (HINTS plus), and gait/neurological examination.
- **Covert saccades:** Occur *during* the head thrust and are missed by the naked eye; video HIT (vHIT) detects them.
- **Sources:** Kattah et al., *Stroke* 2009 (`https://pubmed.ncbi.nlm.nih.gov/19762709/`); Halmagyi & Curthoys, *Arch Neurol* 1988.

## V19. Direction-changing gaze-evoked nystagmus (GEN)
- Ask the patient to look centre (`gaze-centre`), ~30 degrees right (`gaze-R`), and ~30 degrees left (`gaze-L`) (avoid extreme lateral gaze which can cause benign end-point nystagmus).
- **Peripheral pattern:** Unidirectional horizontal-torsional nystagmus that keeps the **same fast-phase direction** regardless of gaze (intensity changes per Alexander's law, V22).
- **Central pattern:** **Direction-changing (bidirectional) GEN** (beats `patientRight` on `gaze-R` and `patientLeft` on `gaze-L`), or purely vertical (upbeat/downbeat) or purely torsional spontaneous nystagmus. Indicates brainstem/cerebellar gaze-holding failure (flocculus/paraflocculus/neural integrator).
- **Sources:** Kattah et al., *Stroke* 2009 (`https://pubmed.ncbi.nlm.nih.gov/19762709/`); Edlow et al., GRACE-3 2023 (`https://doi.org/10.1111/acem.14728`).

## V20. Test of skew (alternate cover test)
- Patient fixates straight ahead on the examiner's nose. Alternate covering each eye for 1 to 2 seconds and watch the **uncovered** eye for vertical movement.
- **Normal (`skew: false`):** No vertical shift (mild horizontal refixation is benign phoria).
- **Abnormal (`skew: true`):** Vertical realignment (one eye moves down or up when uncovered) indicating **skew deviation** from otolith-ocular pathway injury in the brainstem or cerebellum (strongly central; high specificity for stroke in AVS).
- **Sources:** Kattah et al., *Stroke* 2009 (`https://pubmed.ncbi.nlm.nih.gov/19762709/`); Edlow et al., GRACE-3 2023 (`https://doi.org/10.1111/acem.14728`).

## V21. HINTS plus (hearing loss)
- Adds a bedside hearing check (finger rub near each ear, followed by 512 Hz Weber/Rinne tuning fork if reduced) to the 3-step HINTS exam.
- **New acute unilateral sensorineural hearing loss** in a patient with AVS raises concern for **AICA stroke** (labyrinthine artery arises from AICA) even if the HIT is abnormal. Sensitivity for posterior circulation stroke reaches ~99% with HINTS plus versus ~95% with HINTS alone (pooled GRACE-3 estimates).
- **Sources:** Newman-Toker et al., *Acad Emerg Med* 2013 (`https://pubmed.ncbi.nlm.nih.gov/24127701/`); Edlow et al., GRACE-3 2023 (`https://doi.org/10.1111/acem.14728`).

## V22. Alexander's law
- In peripheral vestibular nystagmus (for example right vestibular neuritis with left-beating spontaneous nystagmus):
  - **Strongest** when looking in the direction of the **fast phase** (`gaze-L`, away from the damaged right ear).
  - **Moderate** in primary gaze (`gaze-centre`).
  - **Weakest** (but still beating in the **same direction**) when looking away from the fast phase (`gaze-R`, towards the damaged right ear).
- Severity grades: Grade 1 (only when looking towards fast phase), Grade 2 (also in primary gaze), Grade 3 (present in all gaze directions including towards the slow phase).
- Crucial contrast: Alexander's law changes **amplitude**, never **direction**. If direction reverses on opposite gaze, treat as central.
- **Sources:** Strupp et al., *J Vestib Res* 2022 (`https://pmc.ncbi.nlm.nih.gov/articles/PMC9661346/`); Eggers et al., *J Vestib Res* 2019.

## V23. Effect of visual fixation
- **Peripheral vestibular nystagmus** is strongly **suppressed by visual fixation** (may be subtle in bright room light and prominent only with Frenzel goggles, video-oculography, or ophthalmoscopy covering the other eye).
- **Central nystagmus** is typically **poorly suppressed** or unchanged by visual fixation (and occasionally enhanced by fixation).
- Practical rule: removing fixation (Frenzel goggles) unmasks faint spontaneous or positional peripheral nystagmus; failure to suppress supports a central lesion.
- **Sources:** Strupp et al., *J Vestib Res* 2022 (`https://pmc.ncbi.nlm.nih.gov/articles/PMC9661346/`).

## V24. Acute unilateral vestibulopathy / vestibular neuritis (`neuritis`)
- **ICVD / Barany Society 2022 criteria:** Acute or subacute onset of sustained spinning or non-spinning vertigo lasting **at least 24 hours**; spontaneous peripheral unidirectional horizontal-torsional nystagmus beating away from the affected ear (obeys Alexander's law, suppressed by fixation); documented reduced horizontal VOR on the affected side (abnormal HIT or caloric paresis); **no acute hearing loss, tinnitus, or aural fullness**; no central neurological signs (normal skew, no direction-changing GEN, able to sit/stand with mild-to-moderate veering rather than inability to stand).
- **Management (from repo protocol `kb/clinical-protocols/acute-vertigo-and-vestibular-neuritis.json`):**
  - Vestibular suppressants/antiemetics for **maximum 2 to 3 days only** (longer use blocks central compensation): Prochlorperazine 5 to 10 mg PO/IM/IV q8h, or Promethazine 25 mg PO/IM q6 to 8h, or Dimenhydrinate 50 mg PO/IV q6h, or Ondansetron 4 to 8 mg IV/PO q8h.
  - Short oral corticosteroid taper started within 72 hours (no contraindications): Prednisolone 60 mg PO OD for 5 days, then taper by 10 mg/day over next 5 days (total 10 days).
  - Early vestibular rehabilitation exercises once acute vomiting settles.
- **Sources:** Strupp et al., *J Vestib Res* 2022 (`https://pmc.ncbi.nlm.nih.gov/articles/PMC9661346/`); `kb/clinical-protocols/acute-vertigo-and-vestibular-neuritis.json`.

## V25. Labyrinthitis
- Acute continuous vertigo with unidirectional peripheral spontaneous nystagmus and ipsilateral abnormal HIT **plus acute unilateral sensorineural hearing loss** (and often tinnitus).
- **Critical trap:** Always exclude **AICA stroke** first! Perform full HINTS plus, cranial nerves, cerebellar limb/gait testing, and consider urgent MRI-DWI whenever vascular risk factors, focal neurological signs, skew deviation, direction-changing GEN, or severe truncal ataxia exist.
- Treat confirmed viral/idiopathic sudden hearing loss urgently per `kb/clinical-protocols/sudden-hearing-loss.json`: Prednisolone 1 mg/kg/day PO OD (usual max 60 mg/day) for 10 to 14 days then taper (plus proton pump inhibitor and glucose monitoring in diabetics); urgent ENT review for audiometry and MRI IAC.
- **Sources:** AAO-HNS Sudden Hearing Loss Guideline 2019 (`https://doi.org/10.1177/0194599819859885`); `kb/clinical-protocols/sudden-hearing-loss.json`; `kb/clinical-protocols/acute-vertigo-and-vestibular-neuritis.json`.

## V26. Meniere disease
- **ICVD / Barany Society 2015 definite criteria:**
  1. Two or more spontaneous vertigo episodes lasting **20 minutes to 12 hours**.
  2. Audiometrically documented **low-to-medium frequency sensorineural hearing loss** in the affected ear on at least one occasion.
  3. Fluctuating aural symptoms (**hearing, tinnitus, or fullness**) in the affected ear.
  4. Not better accounted for by another vestibular diagnosis.
- **Acute attack (<=72 h max, repo protocol `kb/clinical-protocols/meniere-disease.json`):** Prochlorperazine 5 to 10 mg PO/IM q6 to 8h (or 12.5 mg IM), or Meclizine 25 mg PO q6 to 8h, or Cinnarizine 25 to 50 mg PO TID; add Ondansetron 4 to 8 mg PO/IV for severe vomiting; Lorazepam 0.5 to 1 mg SL/PO q8h for severe acute distress.
- **Prophylaxis:** Low-sodium diet (1,500 to 2,000 mg/day), limit caffeine/alcohol; Betahistine 16 mg PO TID (8 to 16 mg TID, up to 48 mg/day) and/or Hydrochlorothiazide 25 mg + Triamterene 37.5 mg PO OD (avoid triamterene if eGFR <30). Obtain MRI IAC once to exclude vestibular schwannoma.
- **Sources:** Lopez-Escamez et al., *J Vestib Res* 2015 (`https://doi.org/10.3233/VES-150549`); AAO-HNS Meniere's Disease Guideline 2020 (`https://doi.org/10.1177/0194599820909438`); `kb/clinical-protocols/meniere-disease.json`.

## V27. Vestibular migraine
- **ICVD / Barany Society 2022 criteria (Lempert et al.):**
  1. At least 5 episodes with vestibular symptoms of moderate or severe intensity lasting **5 minutes to 72 hours**.
  2. Current or previous history of migraine with or without aura (ICHD-3).
  3. One or more migraine features with **at least 50%** of vestibular episodes: headache (two of unilateral, pulsating, moderate-to-severe, aggravated by activity), photophobia and phonophobia, or visual aura.
  4. Not better accounted for by another vestibular or ICHD-3 diagnosis.
- Hearing is typically normal or shows mild non-progressive changes (unlike progressive fluctuating low-frequency loss in Meniere disease).
- Positional nystagmus during an attack can mimic BPPV or central positional nystagmus.
- **Sources:** Lempert et al., *J Vestib Res* 2022 (`https://pmc.ncbi.nlm.nih.gov/articles/PMC9123861/`).

## V28. Posterior circulation stroke: PICA vs AICA
- **PICA stroke (`central-pica`):** Inferior cerebellum (nodulus, uvula) and/or lateral medulla (Wallenberg syndrome).
  - Classic AVS trap: **normal bilateral HIT** (`impulse: "normal"`).
  - Spontaneous nystagmus is most commonly ipsilesional (about 60% of cases) or contralesional; **direction-changing GEN** is common (>50%).
  - Skew deviation is frequently present. Severe truncal ataxia (unable to sit or walk unaided), dysphagia, hoarseness, Horner syndrome, crossed sensory loss, or headache/neck pain (vertebral dissection) may occur, or vertigo may be **isolated**.
- **AICA stroke (`central-aica`):** Lateral pons, middle cerebellar peduncle, flocculus, and internal auditory (labyrinthine) artery.
  - Because labyrinthine artery infarction damages the inner ear directly, **acute unilateral hearing loss** AND an **ipsilateral abnormal HIT** (`corrective-saccade`) can occur, closely mimicking labyrinthitis or neuritis.
  - Central clues: **skew deviation**, **direction-changing GEN**, ipsilateral facial palsy/numbness, Horner syndrome, limb ataxia, dysarthria, severe gait instability, or vascular risk factors.
- **Sources:** Kattah et al., *Stroke* 2009 (`https://pubmed.ncbi.nlm.nih.gov/19762709/`); Newman-Toker et al., *Acad Emerg Med* 2013 (`https://pubmed.ncbi.nlm.nih.gov/24127701/`); Edlow et al., GRACE-3 2023 (`https://doi.org/10.1111/acem.14728`).

## V29. Central positional nystagmus (`central-positional`)
- Caused by lesions of the cerebellar nodulus, uvula, tonsil, or fourth ventricle/brainstem (stroke, tumour, demyelination, Chiari malformation, or degenerative ataxia).
- **Key red flags separating CPN from BPPV:**
  - **No latency** (immediate onset, 0 seconds).
  - **Pure vertical** (especially **pure downbeat**) or pure torsional vector lacking the expected canal plane alignment.
  - **Persistent** duration (>1 minute) without fatiguing on repeated positioning.
  - **Prominent vomiting** out of proportion to vertigo intensity.
  - Failure to respond to properly executed repositioning manoeuvres, or accompanying central signs (GEN, skew, ataxia).
- **Sources:** Macdonald et al., *Front Neurol* 2017 (`https://doi.org/10.3389/fneur.2017.00141`); Lemos & Strupp, *J Neurol* 2022 (`https://pubmed.ncbi.nlm.nih.gov/35147760/`).

## V30. Caloric test (COWS) and bilateral vestibulopathy
- **Caloric test** evaluates the **horizontal semicircular canal and superior vestibular nerve** independently in each ear at low frequency (~0.002 to 0.004 Hz).
- **Patient supine, head flexed 30 degrees.** Water temperatures typically 30 degrees C (cool) and 44 degrees C (warm) per BSA Recommended Procedure.
- **COWS mnemonic (fast-phase direction):**
  - **C**old **O**pposite: cool irrigation in the right ear -> fast phase `patientLeft`; cool in left ear -> `patientRight`.
  - **W**arm **S**ame: warm irrigation in the right ear -> fast phase `patientRight`; warm in left ear -> `patientLeft`.
- **Jongkees unilateral weakness (canal paresis):**
  - `UW (%) = |((Rw + Rc) - (Lw + Lc))| / (Rw + Rc + Lw + Lc) * 100`
  - Asymmetry **>=25%** (20 to 25% depending on laboratory norms) indicates clinically significant **unilateral peripheral vestibular weakness** on the weaker side.
- **Bilateral vestibulopathy (ICVD / Barany Society 2017, Strupp et al.):**
  - Chronic imbalance/unsteadiness worse in the dark or on uneven ground, plus movement-induced **oscillopsia** (bouncing vision when walking or turning head).
  - Bilaterally reduced or absent angular VOR function: horizontal **vHIT gain <0.6** bilaterally, OR **bilateral caloric sum <6 degrees/s** per ear (warm + cool slow-phase velocity), OR reduced rotational chair gain (<0.1).
  - Common cause: **aminoglycoside ototoxicity** (for example gentamicin). Avoid vestibular suppressants and start vestibular rehabilitation and falls prevention; stop offending ototoxic drugs immediately where safe.
- **Sources:** British Society of Audiology (BSA), Recommended Procedure for the Caloric Test (`https://www.thebsa.org.uk`); Strupp et al., *J Vestib Res* 2017 (`https://pubmed.ncbi.nlm.nih.gov/29074790/`).

## V31. Urgent imaging indications and sensitivity limits of early MRI
- **Immediate/urgent imaging (MRI brain with DWI preferred over CT) is indicated for:**
  - Any central HINTS or HINTS plus sign (normal HIT in AVS, direction-changing GEN, skew deviation, new unilateral hearing loss).
  - Inability to sit or walk unaided (severe truncal ataxia).
  - Focal neurological deficit (diplopia, dysarthria, dysphagia, weakness, numbness, limb ataxia, Horner syndrome).
  - New severe headache or neck pain (vertebral artery dissection).
  - Pure downbeat, immediate-onset, non-fatiguing, or refractory positional nystagmus.
  - Suspected AVS without a HINTS-trained examiner.
- **Non-contrast CT head:** Poor sensitivity for acute posterior fossa ischaemic stroke (often **<30 to 40%** in brainstem/cerebellum; ~10% in some ED series). **Never** use a normal non-contrast CT to rule out stroke in vertigo. CT is primarily for excluding haemorrhage or mass effect before thrombolysis.
- **Early MRI-DWI sensitivity limit:** MRI-DWI performed within **12 to 48 hours** of onset has a **false-negative rate of roughly 12 to 20%** (and higher in very small brainstem lacunes). If clinical suspicion or HINTS plus remains central despite a negative early MRI, admit/manage as posterior circulation stroke and repeat **MRI-DWI after 48 hours**.
- **Spontaneous episodic vertigo with vascular risk factors (suspected TIA):** HINTS does not apply once resolved; arrange same-day **MRI/MRA (or CTA) of head and neck**, ECG, and start antiplatelets per `kb/clinical-protocols/transient-ischaemic-attack.json` (Aspirin 300 mg PO immediately unless contraindicated; DAPT for 21 days if ABCD2 >=4).
- **Sources:** Kattah et al., *Stroke* 2009 (`https://pubmed.ncbi.nlm.nih.gov/19762709/`); Edlow et al., GRACE-3, *Acad Emerg Med* 2023 (`https://doi.org/10.1111/acem.14728`); `kb/clinical-protocols/transient-ischaemic-attack.json`; `kb/clinical-protocols/acute-vertigo-and-vestibular-neuritis.json`.
