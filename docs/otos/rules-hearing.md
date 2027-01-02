# Hearing truth tables and rules (Otos)

Clinical and audiological rules used to build and validate the Otos hearing cases and reasoning engine. Numbers follow published guidelines and standard references listed under each rule. No em dashes or en dashes are used in this document.

---

## Audiogram axes and symbols

### H1. Audiogram axes and scaling
- The horizontal axis plots pure-tone frequency in Hz on a logarithmic (octave) scale, usually 250, 500, 1000, 2000, 4000 and 8000 Hz for air conduction (AC), and 250 to 4000 Hz for bone conduction (BC). 125 Hz is optional for AC; inter-octave frequencies (750, 1500, 3000, 6000 Hz) are added when adjacent octave thresholds differ by 20 dB or more.
- The vertical axis plots hearing threshold in dB HL increasing downwards (typically -10 dB HL at the top to 120 dB HL at the bottom).
- Aspect ratio convention: 1 octave on the horizontal axis equals 20 dB on the vertical axis.
- **Source:** British Society of Audiology (BSA), *Recommended Procedure: Pure-tone air-conduction and bone-conduction threshold audiometry with and without masking*, August 2018 (https://www.thebsa.org.uk/wp-content/uploads/2018/11/OD104-32-Recommended-Procedure-Pure-Tone-Audiometry-August-2018-FINAL.pdf).

### H2. Audiogram symbols (ISO/ASHA convention and BSA difference)
Indian ENT departments and most audiometers follow ISO/ASHA symbols; BSA 2018 differs for unmasked BC and masked AC.

| Measurement | Right unmasked | Right masked | Left unmasked | Left masked |
|---|---|---|---|---|
| Air conduction (AC) | Red `O` | Red triangle (upwards) | Blue `X` | Blue square |
| Bone conduction (BC), ISO/ASHA | Red `<` | Red `[` | Blue `>` | Blue `]` |
| Bone conduction (BC), BSA 2018 | Triangle (not ear-specific) | `[` (placed left of vertical line) | Triangle (not ear-specific) | `]` (placed right of vertical line) |
| No response at audiometer limit | Symbol with downward arrow pointing right | Same | Symbol with downward arrow pointing left | Same |

- Join AC thresholds with continuous lines. Join BC thresholds with broken (dashed) lines. Do not draw lines to a "no response" symbol.
- In Otos `cases.json`, `130` dB HL is a sentinel representing "no response" (dead ear), not a measured threshold.
- **Source:** BSA Pure-Tone Audiometry Recommended Procedure, 2018 (https://www.thebsa.org.uk/wp-content/uploads/2018/11/OD104-32-Recommended-Procedure-Pure-Tone-Audiometry-August-2018-FINAL.pdf); ASHA/ISO audiometric symbol conventions (exact ISO document number in Verify list).

---

## Pure-tone procedure

### H3. Threshold search (modified Hughson-Westlake)
- Start with the better-hearing ear (if known) at 1000 Hz. Present a familiarisation tone at a clearly audible level (commonly 40 dB HL if normal hearing is suspected, or 30 dB above estimated threshold).
- **Down 10, up 5:** after a response, decrease intensity by 10 dB until no response occurs. After no response, increase intensity by 5 dB until a response occurs.
- Repeat the ascending runs. The threshold is the lowest level at which the patient responds on at least half of the ascending presentations (minimum 2 of 2, 2 of 3, or 2 of 4).
- Typical frequency order: 1000 Hz, 2000 Hz, 4000 Hz, 8000 Hz, 500 Hz, 250 Hz, then retest 1000 Hz (if it differs by more than 5 dB, re-establish).
- **Source:** BSA Pure-Tone Audiometry Recommended Procedure, 2018 (https://www.thebsa.org.uk/wp-content/uploads/2018/11/OD104-32-Recommended-Procedure-Pure-Tone-Audiometry-August-2018-FINAL.pdf).

---

## Pure-tone average, grades and air-bone gap

### H4. Pure-tone average (PTA)
- **4-frequency PTA (PTA4):** arithmetic mean of AC thresholds at 500, 1000, 2000 and 4000 Hz. Used by the World Health Organization (WHO) to grade hearing loss in the better ear.
- **3-frequency PTA (PTA3):** arithmetic mean of AC thresholds at 500, 1000 and 2000 Hz (speech frequencies). Often used clinically and in older surgical outcome reporting and Indian disability calculations. State which PTA is used when quoting a value.
- **Source:** WHO, *World Report on Hearing*, 2021 (https://www.who.int/publications/i/item/world-report-on-hearing).

### H5. WHO 2021 grades of hearing loss (current)
Graded on **better-ear PTA4** (500, 1000, 2000 and 4000 Hz):

| Grade | Category | Better-ear PTA4 (dB HL) |
|---|---|---|
| 0 | Normal hearing | < 20 |
| 1 | Mild | 20 to < 35 |
| 2 | Moderate | 35 to < 50 |
| 3 | Moderately severe | 50 to < 65 |
| 4 | Severe | 65 to < 80 |
| 5 | Profound | 80 to < 95 |
| 6 | Complete or total (deaf) | >= 95 |
| Separate | Unilateral | < 20 in better ear and >= 35 in worse ear |

- **Source:** WHO, *World Report on Hearing*, 2021, ISBN 978-92-4-002048-1 (https://www.who.int/publications/i/item/world-report-on-hearing).

### H6. Older WHO scale (1991/1997, legacy reference only)
Kept because older Indian textbooks and legacy reports still quote it. Always label which scale is being used.
Graded on **better-ear PTA4** (500, 1000, 2000 and 4000 Hz):

| Grade | Category | Better-ear PTA4 (dB HL) |
|---|---|---|
| 0 | No impairment | <= 25 |
| 1 | Slight impairment | 26 to 40 |
| 2 | Moderate impairment | 41 to 60 |
| 3 | Severe impairment | 61 to 80 |
| 4 | Profound impairment (including deafness) | >= 81 |

- **Source:** WHO 1991/1997 grades of hearing impairment, summarised in WHO/PMC literature (https://www.ncbi.nlm.nih.gov/pmc/articles/ or PubMed summary; exact original WHO/PDH/97.3 URL in Verify list).

### H7. Air-bone gap (ABG) and hearing-loss type
- `ABG = AC - BC` at the same frequency (dB). In properly calibrated audiometry, AC should never be better than BC by more than 5 dB (small negative values reflect normal 5 dB test-retest variance or a third-window lesion).
- **10 dB rule (masking trigger):** an unmasked BC threshold better than AC of either ear by >= 10 dB requires BC masking (BSA Rule 2).
- **Clinical significance:** an ABG >= 15 dB at a single frequency, or >= 10 dB across three or more frequencies (or mean ABG >= 15 dB over 500, 1000 and 2000 Hz), indicates a clinically meaningful conductive component.
- **Classification by ear:**
  - Normal: AC <= 20 dB HL (WHO 2021; <= 25 dB HL on legacy scales) and ABG < 15 dB.
  - Conductive: BC normal, AC elevated, significant ABG.
  - Sensorineural (SNHL): both BC and AC elevated with ABG < 15 dB (typically <= 10 dB).
  - Mixed: BC elevated above normal AND significant ABG (AC worse than BC by >= 15 dB).
- **Source:** BSA 2018 (https://www.thebsa.org.uk/wp-content/uploads/2018/11/OD104-32-Recommended-Procedure-Pure-Tone-Audiometry-August-2018-FINAL.pdf); standard otology definitions (see Verify list for exact FDA/ASHA citation).

---

## Tuning fork tests (512 Hz)

### H8. Choice of tuning fork
- The **512 Hz** fork is standard for clinical screening. Lower forks (128, 256 Hz) produce strong tactile vibration that patients confuse with hearing. Higher forks (1024, 2048 Hz) decay too quickly.
- **Source:** Standard ENT textbook teaching (Dhingra, *Diseases of Ear, Nose and Throat & Head and Neck Surgery*, 8th ed.; exact page in Verify list).

### H9. Rinne test (512 Hz)
- Compare air conduction (tines held 2 cm opposite external auditory meatus, aligned in the plane of the canal) with bone conduction (base placed firmly on mastoid cortex behind the pinna).
- **Rinne positive (AC > BC):** normal ear or sensorineural hearing loss (provided the ear has usable hearing).
- **Rinne negative (BC > AC):** conductive hearing loss, or a false negative in a dead ear (see H12).
- **Threshold at which Rinne turns negative:** at 512 Hz, Rinne typically becomes negative once the ABG exceeds about 15 to 20 dB (some textbooks cite 15 dB at 256 Hz and 25 to 30 dB or 30 to 45 dB for consistent negativity at 512 Hz; see Verify list). In Otos cases with a clear unilateral or bilateral conductive loss at 500 Hz, an ABG >= 20 dB at 500 Hz is read as negative unless the ear is dead (false negative).
- **Source:** Standard ENT teaching (Dhingra 8e; Scott-Brown 8e; exact edition pages and sensitivity meta-analysis in Verify list).

### H10. Weber test (512 Hz)
- Base of vibrating 512 Hz fork placed firmly on the midline (forehead, vertex, or upper central incisors).
- **Normal or symmetrical loss:** heard in the **centre** (midline) or equally in both ears.
- **Unilateral conductive loss:** lateralises to the **worse** (diseased) ear. A 3 to 5 dB ABG can cause lateralisation.
- **Unilateral sensorineural loss:** lateralises to the **better** (unaffected) ear.
- **Mixed loss:** if one ear has a conductive component, Weber tends toward the ear with the larger ABG; if cochlear reserve differs sharply between ears, the better cochlea pulls the sound toward it. Clinical prediction depends on the balance of BC asymmetry and ABG at 500 Hz.
- **Bilateral conductive loss:** lateralises to the ear with the larger conductive gap (worse AC) if asymmetric; stays central if truly symmetric.
- **Bilateral sensorineural loss:** lateralises to the ear with better cochlear reserve (lower BC threshold) if asymmetric; stays central if symmetric.
- **Source:** Standard ENT teaching (Dhingra 8e; Scott-Brown 8e; exact pages in Verify list).

### H11. Absolute bone conduction (ABC) test (512 Hz)
- Modified Schwabach test. The patient's external auditory canal is occluded by pressing the tragus inward to exclude ambient room noise, and the examiner occludes their own canal similarly (assuming normal examiner hearing).
- Fork base is placed on the patient's mastoid until the patient signals silence, then immediately moved to the examiner's mastoid.
- **ABC normal (not reduced):** normal ear or conductive hearing loss.
- **ABC reduced:** sensorineural hearing loss (or mixed loss).
- **Source:** Standard ENT teaching (Dhingra 8e; Scott-Brown 8e; exact pages in Verify list).

### H12. False negative Rinne (dead ear)
- Occurs in severe to profound unilateral SNHL (a "dead ear") with normal or much better hearing in the opposite ear.
- When the vibrating fork is placed on the mastoid of the dead ear, sound crosses the skull via bone conduction (IA approx 0 dB) and stimulates the healthy contralateral cochlea. Air conduction on the dead ear is inaudible.
- The patient therefore reports `BC > AC` (appears negative), mimicking conductive loss.
- **Clue:** the **Weber test lateralises to the good (contralateral) ear**, contradicting a true conductive loss. Masking the good ear (e.g. Barany noise box) eliminates the perceived mastoid sound.
- **Source:** Standard ENT teaching (Dhingra 8e; Scott-Brown 8e; exact pages in Verify list).

---

## Interaural attenuation and masking

### H13. Interaural attenuation (IA)
Minimum conservative values used in clinical masking (BSA 2018):
- **Supra-aural or circum-aural headphones (AC):** **40 dB**.
- **Insert earphones (AC):** **55 dB** (higher in practice, often 60 to 70+ dB at low frequencies; BSA uses 55 dB as a conservative minimum).
- **Bone conduction (BC):** **0 dB** (skull vibrates as a unit, stimulating both cochleae nearly equally).
- **Source:** BSA Pure-Tone Audiometry Recommended Procedure, 2018 (https://www.thebsa.org.uk/wp-content/uploads/2018/11/OD104-32-Recommended-Procedure-Pure-Tone-Audiometry-August-2018-FINAL.pdf).

### H14. When to mask (BSA 2018 Rules 1, 2 and 3)
Let `IA = 40 dB` for supra-aural earphones and `IA = 55 dB` for insert earphones.
- **Rule 1 (AC masking, interaural AC difference):** mask the non-test ear (NTE) for AC when `|AC_right - AC_left| >= IA`. Test the worse ear while masking the better ear.
- **Rule 2 (BC masking, air-bone gap):** mask the NTE for BC at any frequency where the unmasked BC threshold is better than the AC threshold of either ear by **10 dB or more** (`AC - BC_unmasked >= 10 dB`).
- **Rule 3 (AC masking, hidden asymmetry):** when Rule 1 does not apply, mask for AC if the BC threshold of one ear is better than the unmasked AC threshold of the opposite ear by **>= IA** (`AC_TE - BC_NTE >= IA`). This catches cases where a conductive loss in the NTE masks cross-hearing.
- **Source:** BSA Pure-Tone Audiometry Recommended Procedure, 2018 (https://www.thebsa.org.uk/wp-content/uploads/2018/11/OD104-32-Recommended-Procedure-Pure-Tone-Audiometry-August-2018-FINAL.pdf).

### H15. The plateau method (in steps)
Used with narrow-band noise (NBN) calibrated in effective masking (dB EM) in the NTE:
1. Obtain unmasked AC thresholds for both ears and unmasked BC threshold.
2. Identify frequencies needing masking (H14). Place the masking earphone over the NTE (and keep the test ear unoccluded when testing BC).
3. Set the initial masking level in the NTE at its AC threshold (plus the occlusion effect if testing BC at 250, 500 or 1000 Hz, plus 5 to 10 dB safety margin depending on protocol).
4. Re-establish the test-ear pure-tone threshold (down 10, up 5).
5. Increase masking in the NTE by **10 dB** steps (BSA notes **5 dB** steps may be used when a shortened plateau is suspected). After each step, re-establish the test-ear threshold.
6. If the test-ear threshold rises with the masking noise, you were **undermasking** (shadowing the NTE). Keep raising the masker.
7. When the test-ear threshold stays unchanged (within +/- 5 dB, or exact same level in strict BSA criteria) across **three consecutive masking levels** (a 20 to 30 dB window of masking noise), the plateau is reached. Record that level as the true masked threshold.
8. If the threshold rises again after a plateau, you have entered **overmasking** (noise crossing back to the test ear).
- **Source:** BSA Pure-Tone Audiometry Recommended Procedure, 2018 (https://www.thebsa.org.uk/wp-content/uploads/2018/11/OD104-32-Recommended-Procedure-Pure-Tone-Audiometry-August-2018-FINAL.pdf).

### H16. Minimum effective masking (MEM), occlusion effect and overmasking (XUM)
- **Occlusion effect (OE):** covering the NTE canal with a supra-aural earphone boosts BC sound at low frequencies (typical rough clinical values: 15 dB at 250 Hz, 10 to 15 dB at 500 Hz, 5 dB at 1000 Hz, 0 dB at 2000 and 4000 Hz; insert earphones placed deeply reduce OE markedly).
- **Minimum effective masking (MEM):** lowest NBN level in the NTE that prevents cross-hearing:
  - For AC: `MEM_AC = AC_TE - IA + ABG_NTE` (with effective safety margin, often +10 dB).
  - For BC: `MEM_BC = BC_TE + ABG_NTE + OE` (since BC IA is 0 dB; note `AC_NTE = BC_NTE + ABG_NTE`).
- **Maximum usable masking / overmasking threshold (XUM):** level above which masking noise in the NTE crosses the skull by air-to-bone transmission and elevates the test-ear cochlea:
  - `XUM = BC_TE + IA`
- **Undermasking:** masker < MEM (NTE hears the tone, producing a shadow curve).
- **Overmasking:** masker >= XUM (masker crosses to test ear, giving an artificially worse threshold).
- **Source:** Standard clinical masking formulas (Liden et al. / Hood; BSA 2018 concepts; exact OE table by transducer in Verify list).

### H17. The masking dilemma (Naunton's dilemma)
- Occurs when `MEM >= XUM`, leaving no safe plateau.
- Classic scenario: **moderate to severe bilateral conductive hearing loss** with large bilateral ABGs (for example, AC 50 to 60 dB HL and BC 0 to 10 dB HL bilaterally). With supra-aural phones (`IA = 40 dB`), noise loud enough to mask the NTE (`>= AC_NTE + margin`) crosses the skull and overmasks the test ear (`>= BC_TE + 40`).
- **Management:** switch from supra-aural headphones to **insert earphones** (raises IA to >= 55 dB, often 60 to 70 dB at low frequencies, restoring a plateau). If still unresolved, consider Sensorineural Acuity Level (SAL) testing, tuning fork tests, or relying on unmasked BC with clinical context and CT/surgical correlation.
- **Source:** Naunton (1957/1960); standard audiology references (exact citation in Verify list).

---

## Tympanometry (226 Hz probe tone)

### H18. Normative ranges (adults vs children, 226 Hz probe)
Use a **1000 Hz** probe tone in infants under 6 months of age because cartilaginous ear canals invalidate 226 Hz admittance measures.

| Parameter | Adults | Children (approx. 7 months to 12 years) |
|---|---|---|
| Ear canal volume (ECV / Vea) | 0.9 to 2.0 mL (cm3) | 0.4 to 1.0 mL (toddlers); 0.6 to 1.4 mL (school-age) |
| Static admittance (Ytm / peak compliance, Sa) | 0.3 to 1.6 mL (mmho) | 0.2 to 1.0 mL (mmho) |
| Tympanometric peak pressure (TPP) | -50 to +50 daPa (strict); up to -100 daPa often accepted | -150 to +50 daPa (wider paediatric allowance) |

- Note: values vary slightly between manufacturers and populations (Margolis & Heller norms; BSA vs ASHA).
- **Source:** BSA Tympanometry and Acoustic Reflex Thresholds guidance portal (https://www.thebsa.org.uk/resources/); ASHA/Margolis & Heller paediatric and adult normative summaries (exact PDF year and edition in Verify list).

### H19. Jerger tympanogram types

| Type | Shape | Peak pressure (daPa) | Static admittance (mL / mmho) | ECV | Classic causes |
|---|---|---|---|---|---|
| A | Normal bell curve | Normal (-100 to +50; strict -50 to +50) | Normal (adult 0.3 to 1.6; child 0.2 to 1.0) | Normal | Normal middle ear, SNHL |
| As | Shallow peak | Normal | Low (< 0.3 adult; < 0.2 child) | Normal | Otosclerosis, tympanosclerosis, malleus fixation |
| Ad | Deep / tall peak | Normal | High (> 1.6 adult; > 1.0 child) | Normal | Ossicular discontinuity, monomeric/atrophic eardrum |
| B (normal ECV) | Flat / rounded, no peak | None (null) | Flat / very low | Normal | Otitis media with effusion (OME), haemotympanum, middle-ear mass |
| B (high ECV) | Flat, no peak | None (null) | Flat | High (> 2.0 adult; > 1.4 child) | Tympanic membrane perforation, patent grommet (ventilation tube) |
| B (low ECV) | Flat, no peak | None (null) | Flat | Low (< 0.9 adult; < 0.4 to 0.6 child) | Impacted wax, probe tip against canal wall |
| C | Normal height, shifted left | Negative (< -100 adult; < -150 child, commonly <= -150 to -200) | Normal | Normal | Eustachian tube dysfunction (ETD), early or resolving OME |

- **Source:** Jerger (1970); BSA Guidance portal (https://www.thebsa.org.uk/resources/).

---

## Stapedial (acoustic) reflex

### H20. Acoustic reflex patterns
Pathway: sound in stimulus ear -> cochlea -> CN VIII -> cochlear nucleus -> superior olivary complex -> bilateral CN VII -> stapedius muscle. Normal reflex thresholds are about 70 to 100 dB HL (pure tone).

| Condition | Pattern | Mechanism |
|---|---|---|
| Otosclerosis | **Absent** (both ipsilateral and contralateral on the fixed side; early disease may show biphasic "on-off" dip) | Fixed stapes footplate cannot move when stapedius contracts |
| Conductive middle-ear loss (OME, perforation, ossicular break) | **Absent** when probe is in the affected ear; absent or elevated when stimulus is delivered to it | Mechanical attenuation and/or inability to alter compliance |
| Facial nerve palsy **proximal** to stapedius branch | **Absent** when probe is in the paralysed ear (both ipsi and contra) | Efferent CN VII limb interrupted before stapedius |
| Facial nerve palsy **distal** to stapedius branch | **Present** | Nerve to stapedius spared |
| Cochlear hearing loss (mild to moderate) | **Present** at normal or **reduced sensation level** (< 60 dB SL above PTA: Metz recruitment) | Loudness recruitment causes reflex to trigger near threshold |
| Retrocochlear lesion (e.g. vestibular schwannoma) | **Absent**, **elevated**, or shows **abnormal decay** (>= 50% amplitude drop within 10 s at 10 dB SL, tested at 500 or 1000 Hz) | Impaired synchronous firing and rapid neural fatigue in CN VIII |
| Superior semicircular canal dehiscence (SCDS) | **Present** despite an apparent low-frequency ABG | Middle ear and ossicles are normal; gap is from a third inner-ear window |

- **Source:** Standard audiology and neurotology references; SCDS reflex finding verified in Barany Society / NIH review literature (https://pubmed.ncbi.nlm.nih.gov/33522990/).

---

## Classic audiometric patterns and definitions

### H21. Carhart notch (otosclerosis)
- A dip in **bone-conduction** thresholds, classically sharpest at **2000 Hz** (approximately **15 dB** deep; smaller dips may appear at 500 and 1000 Hz).
- It is a **mechanical artifact**, not true cochlear loss, caused by loss of the inertial ossicular component of BC at middle-ear resonance when the stapes is fixed.
- Typically resolves ("over-closure") after successful stapedotomy/stapedectomy.
- **Source:** Carhart (1950); standard ENT textbook teaching (Dhingra 8e; Scott-Brown 8e; exact citation in Verify list).

### H22. Noise-induced hearing loss (NIHL) notch
- Bilateral (occasionally asymmetric) sensorineural dip centered between **3000 and 6000 Hz**, classically deepest at **4000 Hz**, with **recovery at 8000 Hz**.
- Reflects outer hair cell damage in the basal turn of the cochlea, amplified by external ear canal resonance around 2000 to 4000 Hz.
- With continued heavy exposure over years, the notch widens and deepens to involve adjacent frequencies.
- **Source:** Standard ENT and occupational audiology teaching (exact NIOSH/AAO-HNS guideline citation in Verify list).

### H23. Presbycusis
- Bilateral, symmetrical, progressive **high-frequency sloping SNHL** (typically affecting 2000, 4000 and 8000 Hz first, sparing low frequencies early).
- Normal tympanogram (Type A), usually preserved acoustic reflexes for mild-moderate loss, and speech discrimination proportional to high-frequency loss (occasionally worse in neural presbycusis).
- **Source:** Standard ENT teaching (Dhingra 8e; Scott-Brown 8e; exact page in Verify list).

### H24. Meniere disease pattern
- Unilateral, fluctuating **low- to medium-frequency SNHL** (typically 250, 500 and 1000 Hz, "rising" or up-sloping curve early; may flatten or involve high frequencies late).
- Barany Society / ICVD 2015 definite criteria require: two or more spontaneous vertigo episodes lasting 20 minutes to 12 hours; audiometrically documented low- to medium-frequency SNHL in one ear before, during or after vertigo; fluctuating aural symptoms (hearing, tinnitus or fullness); not better explained by another vestibular diagnosis.
- **Source:** Barany Society / ICVD consensus criteria, *Journal of Vestibular Research*, 2015 (https://pubmed.ncbi.nlm.nih.gov/25882471/; DOI: 10.3233/VES-150549).

### H25. Sudden sensorineural hearing loss (SSNHL)
- Sensorineural hearing loss of **>= 30 dB** affecting **at least 3 consecutive frequencies**, developing within **72 hours**.
- Compare with a prior audiogram if available; otherwise compare with the contralateral ear (assuming it was normal).
- ENT emergency: exclude conductive loss at the bedside (otoscopy, 512 Hz tuning forks), screen for central posterior circulation stroke signs, start corticosteroids promptly (within 14 days, ideally within 72 hours) and arrange MRI of internal auditory canals (IAC) to exclude vestibular schwannoma.
- **Source:** AAO-HNS, *Clinical Practice Guideline: Sudden Hearing Loss (Update)*, 2019 (https://doi.org/10.1177/0194599819859885); repo protocol `kb/clinical-protocols/sudden-hearing-loss.json`.

### H26. Superior semicircular canal dehiscence (SCDS)
- Third-mobile-window lesion of the bony roof of the superior semicircular canal.
- Audiogram can show a **low-frequency ABG** (pseudo-conductive hearing loss) with **negative/supranormal BC thresholds** (for example -5 or -10 dB HL at 250 to 1000 Hz) because energy shunts away through the dehiscence while BC is enhanced.
- **Tympanometry is Type A** and **acoustic reflexes remain present**, separating it from otosclerosis.
- Confirmed by high-resolution temporal bone CT reconstructed in Poschl and Stenvers planes alongside symptoms (autophony, Tullio phenomenon, Hennebert sign, pulsatile tinnitus) and enhanced VEMPs.
- **Source:** Barany Society SCDS diagnostic criteria, *Journal of Vestibular Research*, 2021 (https://pubmed.ncbi.nlm.nih.gov/33522990/).

### H27. Auditory neuropathy spectrum disorder (ANSD)
- Site of lesion: inner hair cells, ribbon synapse, or auditory nerve (CN VIII), causing neural desynchrony.
- **Otoacoustic emissions (OAEs): PRESENT** (normal outer hair cell function).
- **Cochlear microphonic (CM):** present and reverses polarity when stimulus polarity switches from rarefaction to condensation.
- **Auditory brainstem response (ABR): ABSENT or severely abnormal.**
- **Acoustic reflexes:** usually absent or markedly elevated.
- **Speech discrimination:** disproportionately poor compared with pure-tone thresholds, especially in noise.
- **Source:** NIH/NCBI clinical audiology reviews on ANSD (exact AAP/JCIH guideline URL in Verify list).

### H28. Speech discrimination score (SDS) and rollover
- **SDS** (also called Word Recognition Score, WRS) is the percentage of monosyllabic phonetically balanced words repeated correctly at a comfortable suprathreshold level (commonly 30 to 40 dB SL above speech reception threshold).
  - Normal / conductive loss: typically 90 to 100%.
  - Cochlear SNHL: mild to moderate drop, roughly matching the pure-tone loss.
  - Retrocochlear / neural loss (vestibular schwannoma, ANSD): disproportionately poor SDS compared with pure-tone thresholds.
- **Performance-intensity (PI-PB) rollover:** as presentation intensity rises above the peak score (`PBmax`), the score paradoxically falls to `PBmin`.
- **Jerger-Jerger rollover index:** `(PBmax - PBmin) / PBmax`. An index **>= 0.45** (some sources quote >= 0.40) suggests retrocochlear pathology.
- **Source:** Jerger & Jerger (1971) rollover index described in standard audiology reviews (exact original citation in Verify list).

---

## Testing a real patient with a phone and headphones (otos-hearcheck.js)

### H34. Setting zero
- **AirPods and EarPods on an iPhone or iPad:** no listener. Zero comes from Apple's ResearchKit tables for each model: dBFS for 0 dB HL = RETSPL - (dB SPL of a -30 dBFS tone at full volume + change at half volume + 30). AirPods 1 use the AirPods 2 numbers. ResearchKit repeats one RETSPL set for AirPods 1, AirPods 4 and Pro 3, and one sensitivity set for Pro 2 and AirPods 4, so those models are less certain.
- The volume is always half (8 presses of 16) and never changes. The app cannot read it, so when both ears come out raised alike (each average 20 dB or worse, within 10 dB of each other) the result first asks for a volume check.
- **Any other headphones, and all headphones on Android:** a listener aged 18 to 35 with normal hearing takes the test first; their threshold becomes 0 dB. Up to three listeners are averaged. Zero is measured in the right ear and used for both. A setup may ask for one volume change at the most, then it either works or says the headphones cannot be used.
- **Sources:** ResearchKit, BSD licence, https://github.com/ResearchKit/ResearchKit (ORKdBHLToneAudiometryAudioGenerator.m and its tables). Masalski et al. 2014 (https://doi.org/10.2196/jmir.2798) and 2016 (https://doi.org/10.2196/jmir.4987).

### H35. Loudness limits
- No tone is offered above 80 dB HL or above 3 dB below digital full scale, and none is more than 20 dB louder than the one before it at that pitch. Apple models at half volume reach 60 to 75 dB HL. A tone not heard at the limit is plotted "not heard" at that level. The softest tone is 10 dB HL, so 10 means 10 or better.

### H36. The search, its length and reliability
- 1000, 2000, 4000, 8000 and 500 Hz in each ear, right first (BSA starts with the better ear; this saves a question). 1000 Hz is repeated in the first ear only (BSA 2018). 250 Hz is not tested: room noise makes it unreliable on a screen.
- Each threshold is found by a Bayesian search (every answer updates the likeliest level) and reported as the 5 dB step heard at least half the time (BSA 2018). It is not the BSA staircase. In simulation both ears take about 4 minutes; 98% of points fall within 5 dB for an average listener and 90% for a poor one. This is simulation, not a trial on patients.
- About one presentation in eight is silent. Taps on a third or more of those, a 1000 Hz repeat that differs by more than 10 dB, or a threshold that will not settle marks the test for repeating. BSA asks for 5 dB at the repeat; the shorter search has more scatter. These cut-offs are app choices.

### H37. When to refer
- Sudden loss (over 3 days or less) in the past 30 days: seen by ENT or an emergency department within 24 hours (NICE NG98, 1.1.2).
- Asymmetry of 15 dB or more at any 2 adjacent tones of 500, 1000, 2000, 4000 and 8000 Hz: with a confirmed sensorineural loss, MRI is considered (NICE NG98, 1.3.2).
- **Source:** https://www.nice.org.uk/guidance/ng98/chapter/Recommendations

### H38. What it cannot do
- Air conduction only, no masking. An ear difference of 40 dB or more may be cross-hearing (H13), so the worse ear can be worse than plotted.
- Per-ear bands use the WHO 2021 cut-offs (H5); WHO grades a person by the better ear.
- AirPods Pro 2 with an iPhone have Apple's own calibrated Hearing Test: 86.5% of thresholds within 10 dB of clinic audiometry in 25 adults (Kruger et al. 2026, https://doi.org/10.1002/ohn.70194). Our own test has no such validation yet.

---

## Verify (facts or exact citations to double-check before clinician sign-off)
- **ISO/ASHA symbol standard number** (e.g. ANSI S3.21 / ISO 8253-1 exact clause for masked/unmasked AC/BC symbols).
- **WHO 1991/1997 primary PDF URL** (`WHO/PDH/97.3` was not opened directly; ranges checked via secondary PMC summary).
- **FDA/ASHA exact ABG cutoff wording** (10 dB vs 15 dB definitions in *Cummings* 7e; exact page numbers not opened).
- **Dhingra 8e and Scott-Brown 8e exact page numbers** for 512 Hz Rinne gap threshold (15 to 20 dB vs 25 to 30 dB vs 30 to 45 dB), Weber, ABC, Carhart notch, presbycusis.
- **BSA Tympanometry and Acoustic Reflex Thresholds** current publication year and exact PDF URL (resources portal opened, direct PDF link shifted between 2013/2014 and newer updates).
- **Margolis & Heller** normative table publication year and exact adult/child ECV and static admittance percentile bounds.
- **Occlusion effect** numeric table (250/500/1000 Hz) for supra-aural vs insert earphones from BSA 2018 Appendix.
- **Naunton (1957 vs 1960)** exact journal reference for masking dilemma.
- **Jerger (1970)** and **Jerger & Jerger (1971)** exact journal volumes/pages; confirm 0.45 vs 0.40 rollover threshold in repo's target Indian ENT standard.
- **Carhart (1950)** exact journal reference.
- **NIOSH/AAO-HNS** NIHL guideline citation for 4 kHz notch diagnostic criteria.
- **ANSD** primary guideline citation (e.g. Roush et al. / NHS Newborn Hearing Screening Programme ANSD guideline).
- **Otos engine tie-breaker** for tuning fork predictions (`expect` in `cases.json`) in borderline cases (e.g. conductive gap exactly 15 dB vs 20 dB at 500 Hz, and mixed-loss Weber dominance).
