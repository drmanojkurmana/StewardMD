# Independent medical check: lessons-2

Scope: 26 lesson files (`otos/learn/lessons/en4-*.json`, `en5-*.json`, `en6-*.json`, `enr2-*.json`), their 25 `.webp` images and 1 `.svg` diagram (`otos/learn/diagrams/enr2-fungal-sinusitis.svg`). Every image was rendered with numbered crosshairs and opened directly to verify hotspot positions and left/right orientation.

Note: `graphify-out/graph.json` is not present in this repo (`/graphify` can build one if needed).

## Summary

- 26 of 26 JSON files parse cleanly with no em dashes, no en dashes, no Devanagari digits, valid check-question keys and valid hotspot bounds.
- 25 of 25 `.webp` image dimensions match the JSON `w` and `h` fields; the 5 SVG hotspots in `enr2-fungal-sinusitis.json` match `enr2-fungal-sinusitis.svg` coordinates exactly.
- 10 lesson files received minimal in-place factual, Hindi spelling or hotspot coordinate fixes (22 replacements total).
- 4 embedded raster image issues cannot be corrected in JSON and are listed below for image replacement or ENT review.

## Changes made

| File | Field | Was | Now | Source |
|---|---|---|---|---|
| `otos/learn/lessons/en4-epistaxis.json` | `see.hotspots[0]` (`Little's area`) | `x: 0.24, y: 0.4` (landed on hard palate/maxilla above incisor root) | `x: 0.17, y: 0.34` (on the arterial plexus in the circular inset) | Visual inspection of `otos/learn/media/en4-epistaxis.webp` |
| `otos/learn/lessons/en4-epistaxis.json` | `see.hotspots[2]` (`Lean forward and breathe by mouth`) | `x: 0.64, y: 0.56` (landed on the child's elbow) | `x: 0.67, y: 0.46` (on the upper leaning torso beneath the mouth) | Visual inspection of `otos/learn/media/en4-epistaxis.webp` |
| `otos/learn/lessons/en4-nasal-trauma-foreign-body.json` | `why.steps[2].hi` | Retrobulbar haemorrhage note omitted emergency lateral canthotomy (present in `en`) | Added `; आपात लेटरल कैंथोटॉमी ज़रूरी` to match `en` | Parity with `en` text in the same file |
| `otos/learn/lessons/en4-nasal-trauma-foreign-body.json` | `check[0].why` (`en` and `hi`) | Said frontal sinuses "are not yet developed in a 3-year-old" | Said frontal sinuses "are rarely pneumatised enough to cause clinically significant sinusitis in a 3-year-old" (early pneumatisation begins around ages 2 to 3, radiographically distinct around 4 to 6) | [StatPearls: Frontal Sinus](https://www.ncbi.nlm.nih.gov/books/NBK554524/) (URL added to `sources`) |
| `otos/learn/lessons/en4-nose-sinus-anatomy.json` | `see.hotspots[0]` (`Cribriform plate`) | `x: 0.45, y: 0.21` (in frontal lobe brain tissue above the plate) | `x: 0.46, y: 0.26` (on the cribriform plate bone) | Visual inspection of `otos/learn/media/en4-nose-sinus-anatomy.webp` |
| `otos/learn/lessons/en4-nose-sinus-anatomy.json` | `see.hotspots[4]` (`Sphenoid sinus`) | `x: 0.21, y: 0.39` (on the clivus/bone posterior to the sella) | `x: 0.29, y: 0.39` (inside the sphenoid sinus cavity) | Visual inspection of `otos/learn/media/en4-nose-sinus-anatomy.webp` |
| `otos/learn/lessons/en4-nose-sinus-anatomy.json` | `why.steps[6]` (`en` and `hi`) | Grouped posterior ethmoidal artery with the arteries meeting at Little's area | Clarified four arteries classically meet at Little's area (anterior ethmoidal, septal branch of sphenopalatine, greater palatine, superior labial); posterior ethmoidal mainly supplies the upper posterior septum | [StatPearls: Nasal Cavity](https://www.ncbi.nlm.nih.gov/books/NBK541065/) (URL added to `sources`) |
| `otos/learn/lessons/en4-rhinosinusitis-polyps.json` | `check[2].why` (`en` and `hi`) | "Four to eight weeks is still within the acute category." | Qualified: "still acute under EPOS 2020 (AAO-HNS classifies 4 to 12 weeks as subacute)." | EPOS 2020 and `kb/clinical-protocols/acute-rhinosinusitis.json` (AAO-HNSF 2025) |
| `otos/learn/lessons/en4-sinusitis-complications.json` | `see.hotspots[1]` (`Forehead swelling`) | `x: 0.52, y: 0.14` (in dark air at the skin margin) | `x: 0.47, y: 0.14` (centre of the forehead swelling) | Visual inspection of `otos/learn/media/en4-sinusitis-complications.webp` |
| `otos/learn/lessons/en4-sinusitis-complications.json` | `see.hotspots[2]` (`Posterior table (intracranial risk)`) | `x: 0.3, y: 0.26` (anterior right frontal lobe/superior orbit, lateral to sinus) | `x: 0.38, y: 0.24` (posterior wall of the frontal sinus) | Visual inspection of `otos/learn/media/en4-sinusitis-complications.webp` |
| `otos/learn/lessons/en4-sinusitis-complications.json` | `see.hotspots[3]` (`Orbit`) | `x: 0.53, y: 0.39` (on the sphenoid wing/posterior lateral wall edge) | `x: 0.52, y: 0.3` (inside the left globe/orbit) | Visual inspection of `otos/learn/media/en4-sinusitis-complications.webp` |
| `otos/learn/lessons/en5-deep-neck.json` | `why.steps[1].hi`, `check[0].why.hi` | `मायोहायॉइड` (missing `ल` in mylohyoid) | `माइलोहायॉइड` | Anatomical spelling (`mylohyoid`) |
| `otos/learn/lessons/en5-tonsillitis-quinsy.json` | `why.steps[1]` (`en` and `hi`) | "FeverPAIN adds rapid onset (3 days or less) and severe inflammation." (implies a 6-item score) | Stated all 5 FeverPAIN items explicitly (fever in past 24 hours, purulence, rapid attendance 3 days or less, severely inflamed tonsils, no cough or coryza) | `kb/clinical-protocols/acute-pharyngitis.json` and [NICE NG84](https://www.nice.org.uk/guidance/ng84/chapter/recommendations) |
| `otos/learn/lessons/en6-neck-lump.json` | `see.hotspots[0]` (`Level IB (submandibular)`) | `x: 0.39, y: 0.25` (landed on Level IA submental patch) | `x: 0.48, y: 0.23` (on the submandibular node cluster beneath the mandible) | Visual inspection of `otos/learn/media/en6-neck-lump.webp` |
| `otos/learn/lessons/en6-salivary.json` | `see.hotspots[1].note.hi` | `मायोहायॉइड` | `माइलोहायॉइड` | Anatomical spelling (`mylohyoid`) |
| `otos/learn/lessons/en6-salivary.json` | `check[0].why` (`en` and `hi`) | Said Stensen's duct has "a shorter downward path" than Wharton's duct | Corrected to "drains roughly horizontally along Stensen's duct (about 5 to 7 cm, not shorter than Wharton's roughly 5 cm duct)" | [StatPearls: Anatomy, Head and Neck, Parotid Gland / Submandibular Duct](https://www.ncbi.nlm.nih.gov/books/NBK538340/) (duct length: Stensen 5 to 7 cm, Wharton about 5 cm) |
| `otos/learn/lessons/enr2-endoscopic-sinus-anatomy.json` | `see.hotspots[4]` (`Lamina papyracea`) | `x: 0.61, y: 0.33` (inside the left orbit lateral to the bone) | `x: 0.58, y: 0.34` (on the medial orbital wall bone) | Visual inspection of `otos/learn/media/enr2-endoscopic-sinus-anatomy.webp` |

All 5 moved hotspot images were re-rendered with the new coordinates and visually re-checked.

## Needs an ENT surgeon

### Image defects requiring replacement or graphic edits
1. `otos/learn/media/en4-sinusitis-complications.webp`: Axial head CT is shifted to the left with a wide blank margin on the right, and the cavity under hotspot 1 ("Opacified frontal sinus") appears mostly aerated (black) on the right side rather than fully opacified. Replace with a centred, clearly opacified frontal sinus CT matching Pott's puffy tumour.
2. `otos/learn/media/en5-tonsillitis-quinsy.webp`: The embedded leader line labelled "Oedematous uvula" points to the left palatine tonsil instead of the uvula (the JSON hotspot is correctly placed on the uvula). Fix the graphic arrow.
3. `otos/learn/media/en6-neck-lump.webp`: Several embedded leader lines point to wrong regions: "Level IB: Submandibular" points to the submental (IA) patch, "Level VA/VB" lines cross anteriorly over the SCM into the thyroid/cricoid area, and "Level IV: Lower jugular" points to the lower midline neck. Replace or redraw the leader lines before release.
4. `otos/learn/media/enr2-sleep-apnoea.webp`: The middle embedded arrow from "Hypertrophic tonsils" points to the narrowed airway gap above the uvula rather than a tonsil. Minor cosmetic issue; JSON hotspots are correctly placed.

### Disputed, nuanced or guideline-dependent clinical points (left unchanged)
1. `en4-epistaxis.json`: First-aid compression is stated as 10 to 15 minutes (AAO-HNS 2020 minimum is 5 minutes; both are mentioned). Confirm which duration local teaching wants emphasised. Also note topical tranexamic acid (500 mg) evidence remains mixed (NoPAC 2021, PMID 33612282, showed no reduction in packing).
2. `en4-nose-sinus-anatomy.json`: Nasolacrimal duct opening distance behind the anterior end of the inferior turbinate is listed in `review.verify` as about 1 cm (some textbooks cite 1 to 1.5 cm). Not stated inside learner text.
3. `en4-rhinitis.json`: Topical decongestant limit is stated as 3 to 5 days, matching `kb/clinical-protocols/allergic-rhinitis.json`. Some ENT UK patient leaflets allow up to 7 days.
4. `en5-hoarse-voice.json` (`spot[0]`): Mentions hoarseness for "3 weeks or more" in a smoker over 45. NICE NG12 specifies "persistent and unexplained" hoarseness aged 45 and over without a fixed 3-week cutoff, while AAO-HNS 2018 sets 4 weeks. Confirm whether to align to a single threshold.
5. `en5-pharynx-anatomy.json`: Inferior border of the oropharynx ("tip of epiglottis or hyoid") and palatine tonsil crypt count ("12 to 15" in Dhingra vs 10 to 30 in some StatPearls/histology references) vary by textbook. Sinus of Morgagni contents include the ascending palatine artery and the palatine branch of the ascending pharyngeal artery; both are commonly taught.
6. `en5-deep-neck.json`: Inferior extent of the true retropharyngeal space is stated as "around T1 to T6", matching published anatomical variation (texts vary between T1 to T2 and T2 to T6).
7. `en6-oral-cancer.json`: AJCC 8th edition T staging text matches the 5 mm and 10 mm DOI thresholds; note that a tumour >4 cm with DOI >10 mm (no cortical bone or extrinsic muscle/skin invasion) is T3, which learners sometimes confuse with T4a.
8. `enr2-endoscopic-sinus-anatomy.json`: Keros type II (4 to 7 mm) is listed as commonest, matching Keros (1962) and most international CT series; some Indian regional series report type I more often.
9. `enr2-sleep-apnoea.json`: STOP-Bang neck circumference cutoff uses `>40 cm` (original Chung 2008 / `kb/clinical-protocols/obstructive-sleep-apnoea.json`). Some clinics use sex-adjusted cutoffs (43 cm men, 41 cm women). Hypoglossal nerve stimulation BMI `<40` matches the June 2023 FDA label expansion (PMA P130008/S090).
10. `enr2-vocal-cord-palsy.json`: States that in isolated unilateral SLN palsy the posterior commissure rotates towards the paralysed side. Classic laryngoscopy teaching supports this, though some dynamic studies describe variable skew during alternating pitch tasks.
11. `en5-adenoids.json` (`spot[0]`): Lists bifid uvula and notched posterior hard palate for submucous cleft palate; adding zona pellucida (Calnan's triad) is optional for MBBS level.
12. `en6-larynx-cancer.json` and `en6-nasopharyngeal-cancer.json`: All clinical facts, T-staging rules, Trotter's triad and primary treatment modalities match AJCC 8th edition, NICE NG12 and standard ENT textbooks. All 78 check-question answer keys across the 26 lessons are clinically sound.

## Checks performed

- Structural and JSON check on all 26 files (`node`): 26 OK, 0 failed.
- Verified against repo protocols: `kb/clinical-protocols/epistaxis.json`, `allergic-rhinitis.json`, `acute-rhinosinusitis.json`, `acute-pharyngitis.json`, `croup.json`, `obstructive-sleep-apnoea.json`, `foreign-body-aspiration.json`, `surgx/protocols/ent-epistaxis.json`, `ent-deep-neck-infection.json`, `ent-stridor-airway.json`, `ent-post-tonsillectomy-haemorrhage.json`, `ent-foreign-body.json`.
- Web sources checked: NCBI/PubMed/StatPearls (Kiesselbach's plexus, Stensen's vs Wharton's duct length, SLN palsy commissure rotation, frontal sinus pneumatisation, beta-2 transferrin sensitivity/specificity, sinus of Morgagni, retropharyngeal space extent, palatine tonsil crypts, salivary gland malignancy rates, Keros classification, Bent and Kuhn / EPOS 2020, Radkowski 1996, NoPAC 2021 PMID 33612282, ECMM/ISHAM 2019 mucormycosis, AJCC 8th edition oral cavity DOI), NICE NG12, AAO-HNS Paradise criteria, FDA PMA P130008/S090.
- All 25 `.webp` images and 1 `.svg` diagram opened with hotspot crosshairs overlaid; 5 edited images re-rendered and re-inspected after updating coordinates.
