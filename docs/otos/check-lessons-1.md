# Independent medical check: lessons-1

Scope: 24 lesson JSON files (`otos/learn/lessons/en1-*.json`, `en2-*.json`, `en3-*.json`, `enr1-*.json`), 20 `.webp` pictures and 4 `.svg` diagrams.

Checked against: reviewed StewardMD protocols in `kb/clinical-protocols/` (`acute-otitis-media.json`, `acute-otitis-media-adult.json`, `chronic-suppurative-otitis-media.json`, `otitis-externa-and-ear-wax.json`, `bells-palsy.json`, `herpes-zoster.json`, `bppv-vertigo.json`, `acute-vertigo-and-vestibular-neuritis.json`, `meniere-disease.json`, `sudden-hearing-loss.json`), external guidelines and PubMed records opened during this check, and visual inspection of every image with numbered hotspot crosshairs overlaid.

## Summary of checks

- JSON parsing and structure: 24/24 passed (all 72 check questions have 4 options, valid answer key `0` to `3`, non-empty English and Hindi stems and explanations, and hotspot coordinates within `[0, 1]`).
- Style rules: 0 em/en dashes, 0 Devanagari numerals, 0 textbook names inside learner-facing body text, 0 American spellings flagged in lesson text.
- Media dimensions: all 20 `.webp` files match their JSON `w` and `h` fields exactly. All 4 `.svg` diagrams (`en1-tuning-forks.svg`, `en1-tympanogram.svg`, `en3-stroke-or-ear.svg`, `enr1-masking.svg`) were rasterised and checked against `viewBox` coordinates and raw XML.
- Drug doses: all doses across `en2-acute-otitis-media`, `en2-csom-mucosal`, `en2-external-ear-wax-foreign-body`, `en2-om-complications`, `en3-bppv`, `en3-facial-palsy`, `en3-neuritis-meniere` and `en3-sudden-loss` match the reviewed protocols in `kb/clinical-protocols/` word for word.

## Changes made

| File | Field | Was | Now | Source |
|---|---|---|---|---|
| `otos/learn/lessons/en2-om-complications.json` | `why.steps[2]` (`en` and `hi`) | `"above the zygoma (Luc or Citelli abscess)"` (incorrectly placed Citelli abscess above the zygoma) | `"beneath the temporalis muscle near the zygomatic root (Luc abscess), or along the posterior belly of the digastric muscle toward the occipital and posterior neck region (Citelli abscess)"` (and matching Hindi) | Citelli abscess: https://pubmed.ncbi.nlm.nih.gov/28589110/ ; Luc abscess: https://pubmed.ncbi.nlm.nih.gov/31812444/ |
| `otos/learn/lessons/en2-om-complications.json` | `sources` | Missing citations for Citelli and Luc abscesses | Added PubMed citations for PMID `28589110` and PMID `31812444` | As above |
| `otos/learn/lessons/en3-facial-palsy.json` | `why.steps[6]` (`en` and `hi`) and `sources` | Quoted `"94% vs 82%"` 9-month recovery while citing only Engstrom et al. (Lancet Neurol 2008), omitting the trial that produced those figures | Updated to `"94.4% vs 81.6%"` attributed to the Scottish Bell's palsy trial, and added Sullivan et al. (N Engl J Med 2007;357:1598-1605) to `sources` (Engstrom 2008 retained) | https://pubmed.ncbi.nlm.nih.gov/17942873/ |
| `otos/learn/lessons/en3-bppv.json` | `why.steps[2]` (`en` and `hi`) | `"points to the stronger side"` / `"points to the weaker side"` (ambiguous wording risking left/right error) | `"the affected ear is the side with stronger nystagmus"` (geotropic) / `"the affected ear is the side with weaker nystagmus"` (apogeotropic), with matching Hindi | Matches `enr1-canal-variants-bppv.json` and Barany Society / ICVD 2015: https://doi.org/10.3233/VES-150553 |
| `otos/learn/lessons/en1-audiogram.json` | `see.hotspots[2].y` (`Air-conduction curve`) | `0.55` (below the 500 Hz red O circle) | `0.51` (centred on the 500 Hz red O circle) | Pixel measurement on `otos/learn/media/en1-audiogram.webp` |
| `otos/learn/lessons/en1-balance.json` | `see.hotspots[0]` (`Endolymph in canal lumen`) | `x: 0.32, y: 0.55` (on inner bony cutaway wall) | `x: 0.28, y: 0.62` (at endolymph lumen pointer) | Visual grid check on `otos/learn/media/en1-balance.webp` |
| `otos/learn/lessons/en1-external-middle-ear.json` | `see.hotspots[2]` (`Bony canal`) | `x: 0.84, y: 0.45` (in temporal bone above canal) | `x: 0.84, y: 0.54` (inside bony canal lumen) | Visual grid check on `otos/learn/media/en1-external-middle-ear.webp` |
| `otos/learn/lessons/en1-external-middle-ear.json` | `see.hotspots[3]` (`Tympanic membrane`) | `x: 0.935, y: 0.47` (on malleus neck) | `x: 0.945, y: 0.56` (on pearly grey tympanic membrane) | Visual grid check on `otos/learn/media/en1-external-middle-ear.webp` |
| `otos/learn/lessons/en1-external-middle-ear.json` | `see.hotspots[4]` (`Ossicles`) | `x: 0.96, y: 0.36` (on tegmen roof bone) | `x: 0.955, y: 0.455` (on ossicles) | Visual grid check on `otos/learn/media/en1-external-middle-ear.webp` |
| `otos/learn/lessons/en2-acute-otitis-media.json` | `see.hotspots[2]` (`Auditory ossicles`) | `x: 0.35, y: 0.4` (on temporal bone above attic) | `x: 0.31, y: 0.44` (on malleus/incus) | Visual grid check on `otos/learn/media/en2-acute-otitis-media.webp` |
| `otos/learn/lessons/en2-csom-mucosal.json` | `see.hotspots[1]` (`Intact annulus`) | `x: 0.29, y: 0.57` (outside drum rim on canal wall) | `x: 0.25, y: 0.55` (on intact fibrous annulus) | Visual grid check on `otos/learn/media/en2-csom-mucosal.webp` |
| `otos/learn/lessons/en2-om-complications.json` | `see.hotspots[1]` (`Sigmoid sinus thrombosis`) | `x: 0.68, y: 0.42` (on bone above sinus) | `x: 0.68, y: 0.47` (inside dark-red clotted sigmoid sinus) | Visual grid check on `otos/learn/media/en2-om-complications.webp` |

All 6 modified `.webp` hotspot overlays were re-rendered and inspected visually to confirm each crosshair sits on its target structure.

## Artwork and SVG defects (not changed in JSON)

These problems are baked into the image or SVG files and require graphic replacement or redrawing. They were left untouched because this job covers the lesson JSON files.

1. **`otos/learn/diagrams/en1-tuning-forks.svg` (clinical safety error, high priority)**: in both the left Rinne panel and the right ABC panel, the bone-conduction tuning fork is drawn backwards. Its two vibrating tines point into the ear canal/pinna while the round base (stem) sticks out backwards into empty space. For bone conduction, the base must rest firmly on the mastoid cortex behind the pinna, with the tines pointing away.
2. **`otos/learn/media/en2-cholesteatoma.webp`**: baked-in label `"Scutum erosion"` points to the tegmen tympani (attic roof bone) rather than the scutum (sharp lateral attic wall). Also uses American spelling `"Keratinizing"` in the image.
3. **`otos/learn/media/en2-otosclerosis.webp`**: baked-in label `"Oval window"` points to the vestibule/superior otic capsule above the stapes footplate rather than the oval window aperture where the footplate sits.
4. **`otos/learn/media/en3-sudden-loss.webp`**: baked-in label `"Internal auditory canal"` points to the tumour mass, and `"Facial nerve"` points to a nerve exiting lower on the anterior/lateral brainstem rather than the CN VII segment along the tumour. Consequently hotspots 2 (`0.38, 0.41`) and 3 (`0.41, 0.50`) do not sit cleanly on separate anatomical landmarks (hotspot 2 sits near the middle ear/promontory and hotspot 3 sits on the tumour mass). Redraw the graphic with clear separation of IAC, CN VII, CN VIII and vestibular schwannoma before moving those hotspots.
5. **`otos/learn/media/enr1-cochlear-implant.webp`**: anatomical distortion in the generated illustration. It draws a separate coiled cochlea and an extra three-chambered cavity above it, with the electrode array entering that upper cavity instead of coiling inside the scala tympani of the single cochlea.
6. **`otos/learn/media/enr1-mastoid-surgery.webp`**: on the axial CT slice, the baked-in arrow labelled `"ossicular erosion"` points medially toward the posterior petrous surface/IAC region rather than the epitympanum/ossicles. Hotspot 2 (`0.29, 0.51`) follows that arrow and should be relocated only after the image label/arrow is corrected.
7. **`otos/learn/media/en3-bppv.webp` and `otos/learn/media/enr1-canal-variants-bppv.webp` (same image)**: in the Epley step 3 drawing, the patient's head faces sideways/upward rather than 45 degrees downward toward the floor (the JSON caption already corrects this). Hotspot 5 (`0.5, 0.78`) sits in the gap between steps 2 and 3.
8. **`otos/learn/media/en1-audiogram.webp`**: legend and left plot label `[` (masked right BC) as `"Bone conduction (Unmasked)"`. Standard ISO/ASHA uses `<` for unmasked right BC and `[` for masked right BC (already clarified in the lesson caption).
9. **`otos/learn/media/enr1-reflex-oae-abr.webp`**: schematic draws Wave I taller than Wave V (in typical adult click ABR, Wave V is the most prominent peak). Minor schematic point; latencies (`I ~1.5 ms`, `III ~3.5 ms`, `V ~5.5 ms`) are accurate.
10. Minor cosmetic artwork issues: duplicated `"Bent stereocilia (depolarisation)"` label in `en1-inner-ear-hearing.webp` / `en3-sensorineural-loss.webp`; duplicated `"Low risk of bone erosion"` box in `en2-csom-mucosal.webp`; `"Scala Tympani"` / `"Scala tympani"` duplicate label in `en3-neuritis-meniere.webp`.

## Verified clean

- `otos/learn/diagrams/en1-tympanogram.svg` and all 5 hotspots match Jerger curves accurately.
- `otos/learn/diagrams/en3-stroke-or-ear.svg` and all 5 hotspots are accurate: head thrust toward patient's right (viewer left) produces eyes drifting toward patient's left (viewer right) and green catch-up saccades pointing back viewer-left for abnormal HIT; eyes remain locked on target for normal HIT; direction-changing gaze-evoked nystagmus and vertical skew deviation are drawn correctly.
- `otos/learn/diagrams/enr1-masking.svg` and all 5 hotspots match the Hood plateau curve and insert-earphone headroom accurately.
- `en1-audiogram.json` PTA4 arithmetic (`(40 + 45 + 50 + 45) / 4 = 45 dB HL`, WHO 2021 moderate) and all 3 check keys verified.
- `enr1-reflex-oae-abr.json` ABR calculation (`I = 1.5 ms`, `V = 6.6 ms`, `I-V = 5.1 ms` prolonged) and acoustic reflex decay criteria (`>= 50%` drop within `10 s` at `10 dB SL`, `500` or `1000 Hz`) verified.
- `enr1-cochlear-implant.json` NICE TA566 criteria (`>= 80 dB HL` at 2+ frequencies among `0.5, 1, 2, 3, 4 kHz` bilaterally; adult Arthur Boothroyd word test phoneme score `< 50%` at `70 dBA`) verified.
- `en3-sensorineural-loss.json` PI-PB rollover index (`>= 0.45`, Jerger and Jerger 1971 for PAL PB-50 word lists) verified.
- `enr1-mastoid-surgery.json` second genu facial nerve position (`inferior and medial` to horizontal semicircular canal) and facial recess boundaries (`fossa incudis`, `CN VII`, `chorda tympani`) verified.
- `en2-om-complications.json` statement that meningitis is the most common overall intracranial complication of otitis media verified (note some CSOM/cholesteatoma surgical series report brain abscess more frequently locally).
- `en1-tuning-forks.json` Weber lateralisation threshold (`3 to 5 dB`) matches textbook/biophysical sources (5 dB is the standard exam benchmark).

## Needs an ENT surgeon

1. **`en1-tympanogram.json` and `en2-glue-ear.json` (adult ECV normal range)**: lessons state `0.9 to 2.0 mL`. Depending on reference instrument and population, guidelines quote `0.6 to 1.5 mL`, `0.6 to 2.0 mL` or `0.6 to 2.5 mL` (BSA guidance varies by age and device; child values also differ between toddlers and school-age). Confirm the exact adult and child ECV range to standardise across Otós.
2. **`en1-external-middle-ear.json` (pinna traction switch age)**: states `3 years` (standard teaching in India/US). Some UK texts cite `1 year`. Confirm preferred house rule.
3. **`en1-tuning-forks.json` (minimum ABG for negative Rinne)**: states `15 to 20 dB`. Textbooks vary from `15 to 20 dB` to `25 to 30 dB` at 512 Hz. Confirm preferred range.
4. **`en2-otosclerosis.json` (`why.steps[4]`, `"over-closure"`)**: lesson describes disappearance of the Carhart notch after stapes surgery as `('over-closure')`. Strictly, over-closure refers to postoperative AC improving beyond preoperative BC; the two concepts are closely linked, so confirm whether the wording should be tightened.
5. **`en1-tympanogram.json` (`spot[1]`, congenital fixation)**: notes Type A tympanogram in a child with a large low-frequency ABG suggests SCDS or congenital fixation. Congenital ossicular fixation commonly produces Type As rather than Type A (though Type A can occur). Confirm intended phrasing.
6. **`en2-om-complications.json` (commonest intracranial complication)**: meningitis is listed as commonest overall. Confirm whether a brief qualifier noting high local incidence of brain abscess in cholesteatoma/CSOM series in India is wanted.
7. **`en2-cholesteatoma.json` and `en2-otosclerosis.json` (`sources`)**: these still carry placeholder textbook notes asking for exact chapter/page citations and specific NICE/ENT UK guideline URLs. Add exact verified links/pages after review.
8. **`en3-sensorineural-loss.json` (`PI-PB rollover index >= 0.45`)**: confirm whether to specify `PAL PB-50` word lists, as NU-6 lists use lower cutoffs (`0.25 to 0.35`).
9. **`enr1-masking.json` (BSA 2018 plateau definition)**: lesson states `"three consecutive masking levels (20 to 30 dB window) within 5 dB"` (in `review.verify`) and `"three unchanged steps"` (in body text). Confirm exact wording against the full BSA 2018 PDF table.
10. **Image replacements**: approve redrawing `en1-tuning-forks.svg` (backwards bone-conduction fork) first, then `enr1-cochlear-implant.webp`, `en2-cholesteatoma.webp`, `en2-otosclerosis.webp`, `en3-sudden-loss.webp` and `enr1-mastoid-surgery.webp`.
