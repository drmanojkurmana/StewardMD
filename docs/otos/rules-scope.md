# Nasal endoscopy and laryngoscopy rules (Otos scope module)

Rules S1 to S24 govern the 3D nasal and laryngeal endoscopy views, route steps, orientation conventions, safety limits and finding definitions for `otos/scope/content.json`. All positions are for the RIGHT nasal cavity or patient's RIGHT side as seen by the examiner unless stated otherwise. Left nasal cavity is the exact vertical mirror.

British spelling applies throughout. Do not use em dashes or en dashes.

## Nasal cavity passes and landmarks (order of appearance)

**S1. Pre-procedure nasal preparation.** Explain the test, ask about bleeding tendency, anticoagulants, allergy to local anaesthetic and recent nasal surgery. Spray topical vasoconstrictor and local anaesthetic (for example xylometazoline 0.1% or oxymetazoline 0.05% with topical lidocaine 4%, staying within maximum safe dose 4.5 mg/kg) about 5 to 10 minutes before endoscopy. Seat the patient upright with head slightly forward, supported by the headrest.
*Sources:* `kb/clinical-protocols/epistaxis.json`; AAO-HNSF Epistaxis 2020 (https://pubmed.ncbi.nlm.nih.gov/31910111/).

**S2. Standard three-pass rigid nasal endoscopy (RIGHT cavity).** Commonly taught with a 0-degree or 30-degree rigid endoscope:
- **Pass 1 (`nose-floor`): Nasal floor, inferior meatus and nasopharynx.** Advance gently along the floor medial to the inferior turbinate (watching septum and turbinate) straight back to the choana and nasopharynx. Landmarks in order:
  1. Nasal vestibule (vibrissae) and anterior nasal valve
  2. Anteroinferior septum (Little's area) and floor of nose
  3. Inferior turbinate (lateral wall) and inferior meatus (nasolacrimal duct opening / Hasner's valve lies anteriorly under the inferior turbinate, ~1 cm behind its anterior end)
  4. Posterior nasal septum (vomer) and septal spurs/crests if present
  5. Posterior end of inferior turbinate and choana
  6. Nasopharynx: Eustachian tube opening (torus tubarius curving above and behind it), fossa of Rosenmuller (pharyngeal recess posterosuperior to the torus; check carefully for nasopharyngeal carcinoma), adenoid pad on the posterosuperior wall (large in children, regresses in adults).
- **Pass 2 (`nose-upper`): Sphenoethmoidal recess and superior meatus.** Withdraw to the choana/front and guide gently medial and superior to the middle turbinate (never force through a narrow olfactory cleft). Landmarks in order:
  1. Medial face of middle turbinate and upper nasal septum
  2. Superior turbinate and superior meatus (drains posterior ethmoid cells)
  3. Sphenoethmoidal recess (posteromedial to superior turbinate)
  4. Sphenoid sinus ostium (typically about 1 to 1.5 cm above the posterior choanal arch; see Verify)
- **Pass 3 (`nose-middle`): Middle meatus and ostiomeatal complex.** Withdraw slightly and angle laterally into the space under the middle turbinate (a 30-degree scope helps look laterally). Landmarks in order:
  1. Axilla and anterior border of middle turbinate
  2. Uncinate process (sickle-shaped ridge on lateral wall)
  3. Hiatus semilunaris (crescentic cleft behind uncinate process)
  4. Ethmoid bulla (rounded prominence behind hiatus semilunaris)
  5. Drainage track for frontal sinus (frontal recess), anterior ethmoid cells and maxillary sinus ostium (watch here for mucopus, polyps or fungal debris).
Note: Operators may perform middle meatus before sphenoethmoidal recess; both orders are safe when kept under direct vision.
*Sources:* StatPearls Nasal Physiology (https://www.ncbi.nlm.nih.gov/books/NBK541065/); StatPearls Chronic Rhinosinusitis / Nasal Polyps (https://www.ncbi.nlm.nih.gov/books/NBK499999/); Dhingra & Dhingra 8e (see Verify for exact cm measurements).

**S3. Nasopharynx check.** Always inspect BOTH fossae of Rosenmuller, both Eustachian tube cushions (torus tubarius), the roof (adenoid) and posterior surface of the soft palate. Unilateral middle-ear effusion in an adult requires nasopharyngeal endoscopy to exclude a nasopharyngeal mass blocking the Eustachian tube.
*Sources:* `kb/clinical-protocols/epistaxis.json`; AAO-HNSF OME / adult unilateral OME teaching (see Verify).

**S4. Little's area (Kiesselbach's plexus).** Located on the anteroinferior cartilaginous nasal septum just inside the vestibule. It is the most frequent site of anterior epistaxis. Four arterial branches anastomose here (from both internal and external carotid systems):
1. Anterior ethmoidal artery (ophthalmic artery, internal carotid)
2. Sphenopalatine artery, posterior septal branch (maxillary artery, external carotid)
3. Greater palatine artery (maxillary artery, external carotid)
4. Superior labial artery (facial artery, external carotid)
*Sources:* AAO-HNSF Epistaxis 2020 (https://pubmed.ncbi.nlm.nih.gov/31910111/); `kb/clinical-protocols/epistaxis.json`.

**S5. Woodruff's area (Woodruff's plexus).** Located on the posterolateral nasal wall just inferior to the posterior end of the inferior turbinate. It is a prominent vascular (largely venous/vasocongestive) plexus associated with posterior epistaxis in older, hypertensive or anticoagulated patients. Supplied mainly by the external carotid system (posterior lateral nasal branches of sphenopalatine artery and ascending pharyngeal artery).
*Sources:* AAO-HNSF Epistaxis 2020 (https://pubmed.ncbi.nlm.nih.gov/31910111/); Dhingra & Dhingra 8e (see Verify exact venous vs arterial wording).

**S6. Biopsy warning in the nose and nasopharynx.** Never biopsy a suspected juvenile nasopharyngeal angiofibroma (vascular smooth red-purple lobulated mass in the posterior nose or nasopharynx of an adolescent male with unilateral block and recurrent epistaxis) in clinic or theatre without imaging and embolisation planning; biopsy risks catastrophic haemorrhage. Suspect inverted papilloma for any unilateral polypoid fleshy mass with a papillary surface on the lateral nasal wall.
*Sources:* `kb/clinical-protocols/epistaxis.json`; Dhingra & Dhingra 8e (see Verify).

## Laryngeal orientation: mirror, flexible camera, rigid 70-degree and theatre views

**S7. Why a camera cannot match the indirect mirror view.** Set axes on a sitting patient: +x to the patient's LEFT, +y UP (head), +z ANTERIOR (towards the examiner). A physical **mirror** applies one reflection (determinant -1), reversing front/back relative to the viewer's vertical axis while keeping left/right unreversed across the mirror plane. A **camera or optical lens system without a mirror flip** is a proper 3D rotation (determinant +1): it can rotate the image in-plane, not reflect it. Therefore, an unmirrored camera looking down at the glottis **cannot** place both the anterior commissure at the top (12 o'clock) and the patient's right cord on the viewer's left at the same time.

- **Indirect laryngeal mirror (examiner in front of a sitting patient; 1 reflection, mirrored = true):**
  - Anterior (epiglottis, anterior commissure) = **TOP (12 o'clock)**.
  - Posterior (arytenoids, interarytenoid area) = **BOTTOM (6 o'clock)**.
  - Patient's **RIGHT** vocal fold = **VIEWER'S LEFT**.
  - Patient's **LEFT** vocal fold = **VIEWER'S RIGHT**.
- **Flexible transnasal nasendoscopy (examiner in front of a sitting patient, camera upright, tip flexed 90 degrees down; no mirror, mirrored = false):**
  - Entering the nose looking posteriorly, camera "up" points to the ceiling and camera "right" points to the patient's left. Pitching the tip down 90 degrees turns the lens inferiorly onto the glottis: camera "up" now points **posteriorly** (arytenoids), and camera "right" still points to the **patient's left**.
  - Posterior (arytenoids, interarytenoid area) = **TOP (12 o'clock)**.
  - Anterior (epiglottis, anterior commissure) = **BOTTOM (6 o'clock)**.
  - Patient's **RIGHT** vocal fold = **VIEWER'S LEFT**.
  - Patient's **LEFT** vocal fold = **VIEWER'S RIGHT**.
  - Note: Rolling the scope or camera 180 degrees rotates the image to match the **theatre view** (anterior TOP, patient's RIGHT on viewer's RIGHT). An office video processor can display mirror layout (anterior TOP, patient's RIGHT on viewer's LEFT) **only** if software applies a deliberate horizontal or vertical mirror flip.
- **Rigid 70-degree transoral laryngoscopy (sitting patient):**
  - Orientation depends on the scope's internal prism/lens design and whether the video processor flips the image. An unmirrored side-viewing telescope with the camera upright matches the **flexible camera view** (anterior BOTTOM, patient's RIGHT on viewer's LEFT). A scope with a single-reflection prism or software flip matches the **mirror view** (anterior TOP, patient's RIGHT on viewer's LEFT). Always confirm left/right and anterior/posterior against landmarks (anterior commissure V-apex vs separate posterior arytenoids) and lock the camera horizon before judging side.
*Sources:* University of Iowa Head and Neck Protocols, Transcutaneous Injection Laryngoplasty (anterior commissure at bottom on transnasal laryngoscope orientation); Laryngopedia (right vocal fold on left of screen, anterior commissure at bottom); MSD Manuals, Flexible Laryngoscopy (epiglottis at bottom, arytenoids at top); `otos-models/scope.js` (`VIEWS`).

**S8. Operating room contrast (direct laryngoscopy / microlaryngoscopy).** With a **supine** patient viewed directly from the **head end** (surgeon behind the patient's head looking down the airway; no mirror, mirrored = false):
- Anterior commissure = **TOP (12 o'clock)** (towards ceiling/blade).
- Posterior (arytenoids) = **BOTTOM (6 o'clock)**.
- Patient's **RIGHT** vocal fold = **VIEWER'S RIGHT**.
- Patient's **LEFT** vocal fold = **VIEWER'S LEFT**.
Compared with the **mirror view**, theatre is a horizontal flip (right/left swapped). Compared with the **unmirrored flexible camera view**, theatre is a **180-degree rotation** (both top/bottom and left/right swapped, which preserves handedness). Always confirm orientation against the patient's left/right before documenting the side of a lesion or palsy.

**S9. `otos/scope/content.json` coordinate rule.** All larynx diagrams and `cordR` / `cordL` fields refer to the **PATIENT'S anatomical right and left** (positive `r` = patient's right, positive `a` = anterior, in `otos-models/scope.js`). Screen mapping by view:
- `mirror` (`{ x: -1, y: 1 }`, mirrored = true): `cordR` on **viewer's left**, anterior at **top**.
- `camera` (`{ x: -1, y: -1 }`, mirrored = false): `cordR` on **viewer's left**, anterior at **bottom**.
- `theatre` (`{ x: 1, y: 1 }`, mirrored = false): `cordR` on **viewer's right**, anterior at **top**.

## Vocal fold positions and nerve palsies

**S10. Classic resting positions (distance from midline, approximate).**
- **Median (midline):** 0 mm from midline (normal during phonation).
- **Paramedian:** about 1 to 1.5 mm from midline.
- **Intermediate (cadaveric / neutral):** about 3.5 mm from midline, midway between full adduction and full abduction.
- **Full abduction (lateral):** wide open V-shaped glottis during quiet inspiration and deep sniff.
*Sources:* StatPearls / classic ENT teaching (see Verify exact mm values).

**S11. Motor innervation.**
- Recurrent laryngeal nerve (RLN): supplies all intrinsic laryngeal muscles except the cricothyroid. Posterior cricoarytenoid is the sole abductor. The left RLN loops lower under the aortic arch and has a longer intrathoracic course, so left-sided palsy is more common than right.
- Superior laryngeal nerve (SLN), external branch: supplies the cricothyroid muscle (tenses and lengthens the vocal fold; slight adduction). Internal branch supplies sensation above the vocal folds.
*Sources:* Scott-Brown 8e; Cummings 7e (see Verify).

**S12. Appearance by palsy pattern.**
- **Unilateral RLN palsy (intact SLN):** Affected cord rests **paramedian** (classic Wagner-Grossman teaching: unopposed cricothyroid tone keeps the cord near midline; modern EMG notes synkinesis also shapes long-term position). Fails to abduct on sniff or move on phonation; intact opposite cord crosses or meets near midline. Voice is breathy/weak initially, may compensate well. Airway is usually safe.
- **Bilateral RLN palsy (bilateral abductor palsy):** Both cords lie **median or paramedian**, leaving a very narrow posterior chink. Voice may be surprisingly near-normal, while the airway is critically narrow with inspiratory stridor (especially on exertion or with upper respiratory infection). Airway emergency risk (`redFlag: true`).
- **Unilateral SLN palsy:** Both cords move with breathing, so resting exam can look normal. On a low-to-high **pitch glide**, the affected cord appears shorter, slightly lower and flaccid/bowed, the glottis becomes **oblique**, and the **posterior commissure rotates towards the affected (paralysed) side** because the intact contralateral cricothyroid pulls unevenly.
- **Combined RLN + SLN (high vagal) palsy:** Loss of all intrinsic muscle tone including cricothyroid. Affected cord sits in the **intermediate (cadaveric)** position with a larger glottic gap, severe breathy dysphonia and higher aspiration risk.
*Sources:* AAO-HNSF Hoarseness (Dysphonia) Guideline 2018 (https://pubmed.ncbi.nlm.nih.gov/29494321/); Scott-Brown 8e (see Verify).

## Breathing versus phonation and stroboscopy basics

**S13. Breathing versus phonation.**
- Quiet breathing / deep inspiration ("sniff"): both true vocal folds abduct widely into a crisp V shape; arytenoids rotate laterally; posterior glottic airway is wide.
- Sustained phonation (asking patient to say a comfortable "ee" /i:/): both true vocal folds adduct symmetrically to the midline (`gap: "none"`), false cords stay relaxed laterally, and arytenoids meet without abnormal crowding.
- Always compare quiet breathing, deep sniff, low-to-high pitch glide (checks SLN) and sustained "ee" (checks closure and lesions). Ask the patient to alternate "ee" and sniff to expose subtle vocal fold lag or paresis.

**S14. Videostroboscopy basics.** Vocal folds vibrate faster than the naked eye can resolve (hundreds of cycles per second). Stroboscopy flashes a synchronised light slightly offset from fundamental frequency to create a slow-motion view of the vibratory cycle. Assess five core parameters:
1. **Mucosal wave:** ripple of the superficial lamina propria travelling across the superior vocal fold surface. Normal in healthy pliable tissue; **reduced or absent** (adynamic segment) in scarring, deep cyst, fibrosis or invasive carcinoma.
2. **Amplitude:** maximum lateral excursion of each fold from midline. Reduced in stiffness, mass effect or nerve weakness.
3. **Symmetry:** whether right and left folds mirror each other in timing and shape.
4. **Periodicity (regularity):** cycle-to-cycle uniformity (irregular/aperiodic in masses, acute oedema, scarring, neuromuscular disorders).
5. **Glottic closure:** complete (normal) vs incomplete gap (hourglass with bilateral nodules, posterior chink common physiologically in women, spindle-shaped with atrophy/bowing, irregular with mass or scarring).
*Sources:* StatPearls Functional Voice Disorders (https://www.ncbi.nlm.nih.gov/books/NBK545233/); AAO-HNSF Hoarseness Guideline 2018 (https://pubmed.ncbi.nlm.nih.gov/29494321/).

**S15. Structural lesion locations (junction rule).**
- **Vocal nodules:** almost always **bilateral, symmetric**, pale-grey callous swellings at the **junction of the anterior one-third and posterior two-thirds** of the membranous vocal fold (area of maximal phonatory impact), producing an **hourglass** glottic gap.
- **Vocal polyp:** typically **unilateral**, translucent or haemorrhagic pedunculated/sessile swelling near the anterior-middle junction, sometimes causing an hourglass or incomplete gap.
- **Reinke oedema:** diffuse, bilateral, boggy, pale-translucent fluid swelling along the entire membranous superficial lamina propria (strongly linked to smoking and voice strain).
- **Intracordal cyst:** usually unilateral smooth submucosal fullness (yellowish-white) with markedly reduced/absent mucosal wave directly over the cyst.
- **Posterior contact granuloma:** unilateral or bilateral fleshy mass sitting over the **vocal process of the arytenoid** (posterior glottis), often linked to reflux, chronic throat clearing or intubation trauma.
- **Leukoplakia / glottic carcinoma:** adherent white plaque (`leukoplakia`) or irregular exophytic/ulcerating rough mass (`glottic_carcinoma`) often on the anterior/mid cord; reduced or absent mucosal wave suggests deeper invasion. Persistent hoarseness beyond 4 weeks (or any red flag such as smoker, dysphagia, stridor, neck lump) warrants prompt laryngoscopy.
*Sources:* AAO-HNSF Hoarseness Guideline 2018 (https://pubmed.ncbi.nlm.nih.gov/29494321/).

**S16. Inflammatory and paediatric findings.**
- **Acute laryngitis:** diffuse symmetric erythema and mild oedema of both vocal folds, sometimes sticky mucus strands; avoid prolonged whispering or shouting.
- **Laryngopharyngeal reflux (LPR) changes:** posterior commissure pachydermia/cobblestoning, interarytenoid erythema and arytenoid/postcricoid oedema (often non-specific alone; correlate with symptoms).
- **Laryngomalacia:** most common cause of infant inspiratory stridor. Omega-shaped epiglottis curving tightly inwards, short aryepiglottic folds and redundant arytenoid mucosa prolapsing medially into the glottic inlet on inspiration.

## Safe distance, discomfort and contraindications

**S17. Safe scope distance and tip control.** Keep the scope tip centered in the airspace so it does not scrape the nasal septum, middle turbinate or posterior pharyngeal wall. During laryngoscopy, park the flexible tip just **above the tip/level of the epiglottis** (typically ~1 to 2 cm superior to the vocal folds, never touching the vocal folds or entering the glottis without anaesthesia and indication). Advance slowly under direct vision only; if the screen whites out against mucosa, pause and withdraw slightly until the lumen reappears.
*Sources:* ENT clinical examination standards; StatPearls NBK541065 (https://www.ncbi.nlm.nih.gov/books/NBK541065/).

**S18. Minimising discomfort and vagal/gag reflexes.**
- Use topical vasoconstrictor before passage; apply minimal lidocaine only when needed (avoiding heavy pharyngeal anaesthesia in patients with dysphagia or aspiration risk until swallowing safety is considered).
- Pass along the widest patent nasal floor (do not push past a tight septal spur).
- Ask the patient to breathe calmly through the nose during insertion (lowers the soft palate so the tip turns down smoothly into the oropharynx) and keep their eyes open.
- Never force past resistance; use a finer paediatric scope (about 2.2 to 2.7 mm) when indicated. Stop at once for marked epistaxis, severe pain, vasovagal symptoms or rising respiratory distress.

**S19. Absolute / high-risk contraindication: suspected acute epiglottitis (supraglottitis).**
- **In children:** Do NOT perform clinic laryngoscopy, throat inspection with a tongue depressor, or any distressing manoeuvre. Agitation or touching a cherry-red swollen epiglottis can trigger instant laryngospasm and total airway obstruction. Call senior ENT and paediatric anaesthesia at once; secure the airway in theatre.
- **In adults with stridor, drooling, muffled voice, tripod posture or rapid progression:** Do NOT scope in a standard outpatient clinic. Transfer immediately to a resuscitation bay or operating theatre with senior ENT, senior anaesthesia and difficult-airway / front-of-neck rescue ready. Only experienced airway operators perform careful flexible endoscopy there if the patient is stable enough.
*Sources:* `surgx/protocols/ent-stridor-airway.json`; DAS 2020 Awake Tracheal Intubation (https://pubmed.ncbi.nlm.nih.gov/31729018/); DAS 2015 (https://pubmed.ncbi.nlm.nih.gov/26556848/); NTSP 2012 (https://pubmed.ncbi.nlm.nih.gov/22731935/).

**S20. Other cautions and relative contraindications.** Severe uncontrolled epistaxis or coagulopathy (weigh benefit and risk, use gentle decongestant), uncooperative patient with acute severe airway compromise, severe nasal trauma/CSF leak suspicion (avoid blind or forced nasal passage; consider skull base fracture).

**S21. Red-flag findings in `otos/scope/content.json`.** Mark `redFlag: true` for:
- Nose: septal haematoma (risk of abscess and saddle-nose necrosis; urgent incision and drainage), inverted papilloma (risk of malignancy/recurrence), juvenile nasopharyngeal angiofibroma (never biopsy in clinic), nasopharyngeal carcinoma.
- Larynx: bilateral abductor palsy (airway risk), recurrent respiratory papillomatosis (airway and voice risk), vocal fold leukoplakia (premalignant/dysplasia risk), glottic carcinoma, acute supraglottitis / epiglottitis (airway emergency).

**S22. Epistaxis first aid and referral rule.** For active anterior nosebleeds, sit upright leaning forward and compress the soft lower third of the nose continuously for 10 to 15 minutes before checking. Avoid bilateral septal cautery in one sitting (septal perforation risk).
*Sources:* `kb/clinical-protocols/epistaxis.json`; AAO-HNSF Epistaxis 2020 (https://pubmed.ncbi.nlm.nih.gov/31910111/).

**S23. Hoarseness escalation rule.** Arrange laryngoscopy promptly for persistent dysphonia lasting more than 4 weeks (or earlier with red flags: smoking/alcohol history, dysphagia, odynophagia, haemoptysis, stridor, neck mass, recent neck/chest surgery or professional voice user).
*Sources:* AAO-HNSF Hoarseness Guideline 2018 (https://pubmed.ncbi.nlm.nih.gov/29494321/).

**S24. Decontamination.** Reprocess flexible and rigid endoscopes strictly according to manufacturer and hospital high-level disinfection protocols between every patient.
*Sources:* ENT UK / local infection-prevention policies (see Verify).

## Verify (items to confirm against primary textbook page before clinical sign-off)

- Exact distance from anterior nasal spine/inferior turbinate anterior end to Hasner's valve (~1 cm) and choanal arch to sphenoid ostium (1 to 1.5 cm) in Dhingra 8e / Scott-Brown 8e.
- Exact resting vocal fold offsets from midline (paramedian 1 to 1.5 mm, intermediate/cadaveric ~3.5 mm) in Scott-Brown 8e / Cummings 7e.
- Exact paediatric flexible scope diameters by vendor (commonly 2.2 to 2.7 mm; adult 3.2 to 3.9 mm).
- Exact local institutional camera rotation settings before using `otos` alongside live scopes.
- Exact wording of ENT UK / hospital scope decontamination guideline for your site.
- Any drug dosing: follow `kb/clinical-protocols/epistaxis.json` and `surgx/protocols/ent-stridor-airway.json`; do not invent doses in learner text.
