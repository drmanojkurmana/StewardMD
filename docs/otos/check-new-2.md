# Independent medical check: check-new-2

Scope: `otos/learn/lessons/{en3-tinnitus,en3-deaf-child,en3-deafness-prevention,en3-vestibular-schwannoma,en3-sudden-loss,en4-nasal-obstruction,en4-chronic-rhinitis,en4-nose-sinus-tumours,en4-granulomatous}.json`.
For `en3-sudden-loss.json`, only the picture (`learn/media/en3-sudden-loss.webp`) and hotspots were reviewed.

Every picture, SVG diagram, hotspot coordinate, clinical claim, dose, number, side, eponym, Hindi translation, MCQ answer key and source URL was checked independently.

## Changes made

| File | Field | Was | Now | Source |
|---|---|---|---|---|
| `otos/learn/lessons/en4-nose-sinus-tumours.json` | `why.steps[1].en` | `Inverted papilloma is the commonest benign sinonasal tumour, usually on the lateral nasal wall and middle meatus of middle-aged men.` | `Inverted papilloma is the commonest benign epithelial sinonasal tumour, usually on the lateral nasal wall and middle meatus of middle-aged men.` | https://pmc.ncbi.nlm.nih.gov/articles/PMC11524349/ (osteoma is commonest benign paranasal sinus tumour overall; inverted papilloma is commonest benign epithelial sinonasal tumour) |
| `otos/learn/lessons/en4-nose-sinus-tumours.json` | `why.steps[1].hi` | `इनवर्टेड पैपिलोमा सबसे आम सौम्य साइनोनेज़ल ट्यूमर है...` | `इनवर्टेड पैपिलोमा सबसे आम सौम्य उपकला (epithelial) साइनोनेज़ल ट्यूमर है...` | https://pmc.ncbi.nlm.nih.gov/articles/PMC11524349/ |
| `otos/learn/lessons/en4-nose-sinus-tumours.json` | `sources` | 2 sources | Added `J Rhinol 2023` (`PMC11524349`) to support the epithelial qualification | https://pmc.ncbi.nlm.nih.gov/articles/PMC11524349/ |

No other lesson JSONs required factual edits. All 24 MCQ answer keys across the 8 full-check lessons match their stems and explanations. No em dashes, en dashes or Devanagari numerals were found in any of the 9 files.

## Picture and hotspot check

All 7 raster images were rendered with red-circle coordinate overlays and opened visually; the 2 SVG diagrams were verified against their element coordinates.

| Lesson | Asset | Hotspots | Verdict |
|---|---|---|---|
| `en3-tinnitus` | `diagrams/en3-tinnitus.svg` (480x360) | 4/4 | Pass. Minor polish: hotspot 1 (`Ear canal and eardrum`, x=0.47, y=0.49) sits at the lateral entrance of the canal (225.6, 176.4); centre of the canal/eardrum is nearer x=0.43. |
| `en3-deaf-child` | `learn/media/en3-deaf-child.webp` (960x717) | 4/4 align to baked-in labels | **Artwork defect (needs regeneration).** Baked-in arrow for `wave I eighth nerve` points to the middle-ear ossicles (malleus/incus), not the cochlear nerve (CN VIII). The `wave V midbrain` arrow points near the ventral/superior midbrain-thalamus junction rather than the dorsal midbrain (inferior colliculus). On the ABR trace, Wave I (~0.9 uV) is drawn taller than Wave III (~0.75 uV) and Wave V (~0.57 uV), whereas Wave V is classically the largest and most persistent peak. Hotspots were left aligned to the baked-in arrows until the image is replaced. |
| `en3-deafness-prevention` | `diagrams/en3-deafness-prevention.svg` (480x360) | 4/4 exact | Pass. All 4 hotspots hit the exact SVG data points (x ticks 64 to 436 step 62 correspond cleanly to 125, 250, 500, 1000, 2000, 4000, 8000 Hz; yellow notch at 4 kHz, recovery at 8 kHz). |
| `en3-vestibular-schwannoma` | `learn/media/en3-vestibular-schwannoma.webp` (960x717) | 5/5 align to baked-in labels | **Artwork defect (needs regeneration).** The tumour sits below the tympanic membrane/ossicles (fused to the middle-ear floor rather than inside the bony petrous internal auditory canal medial to the cochlea). Baked-in `Internal auditory canal` points to the tympanic/middle-ear junction, `Facial nerve` points to an unrelated lower cranial nerve rootlet on the lateral pons/cerebellum, and `Cerebellopontine angle` points to a tip extending inferomedially across the anterior pons. The Verocay body histology inset (hotspot 5) is accurate. Hotspots were left aligned to the baked-in labels until the image is replaced. |
| `en3-sudden-loss` | `learn/media/en3-sudden-loss.webp` (960x720) | 5/5 exact | Pass (picture and hotspots only). Anatomically clean axial view at the pons seen from below (patient's right on viewer's left): diamond fourth ventricle, smooth pons, normal narrow left IAC, widened right IAC with schwannoma bulging into CPA, facial nerve curving anteriorly in front of tumour toward its own canal beside a single coiled cochlea, red AICA loop behind tumour near porus acusticus. All 5 hotspots land accurately on their structures. Minor schematic omission: AICA origin from the basilar artery is cropped out. |
| `en4-nasal-obstruction` | `learn/media/en4-nasal-obstruction.webp` (960x720) | 4/4 exact | Pass. Minor artistic note: the sagittal drawing shows erupted incisors (toddler appearance rather than newborn). The axial CT inset shows unilateral right-sided narrowing (viewer's left), which the hotspot note states clearly. Minor spelling note: `fetal` (US) in hotspot 3 note. |
| `en4-chronic-rhinitis` | `learn/media/en4-chronic-rhinitis.webp` (960x717) | 4/4 exact | Pass. Shrunken pale middle and inferior turbinates, green crusts and roomy cavity are clear and properly pinpointed. Minor artistic quirk: a single large anterior tooth sticks down at bottom right. |
| `en4-nose-sinus-tumours` | `learn/media/en4-nose-sinus-tumours.webp` (960x717) | 4/4 exact | Pass. Coronal T2 MRI (bright CSF confirms T2 weighting), patient's right maxillary sinus/nasal cavity (viewer's left) shows cerebriform stripes, uniformly bright trapped fluid inferolaterally, dark attachment site medially and clear aerated left maxillary sinus. Orientation matches `alt` and `caption`. |
| `en4-granulomatous` | `learn/media/en4-granulomatous.webp` (960x717) | 4/4 exact | Pass. Friable strawberry polyp studded with white dots on septum and accurate histology inset showing thick-walled sporangia packed with endospores. Minor artistic note: composite dual-nostril endoscopic framing. |

## Needs an ENT surgeon

1. **`en4-nose-sinus-tumours.json`, Check Q2 (`carpenter` vs `SCC`)**: The stem describes a 58-year-old carpenter (hardwood dust exposure, classically linked to **ethmoid adenocarcinoma**) with left nasal blockage, proptosis, loose upper molars, cheek numbness and maxillary bone destruction, and keys the answer to `Sinonasal carcinoma (SCC)`. SCC is the commonest maxillary sinus tumour overall, and the `why` notes both SCC and adenocarcinoma, so it was not edited. Consider whether changing the occupation (e.g. heavy smoker) would avoid tripping MBBS students trained on the "carpenter = adenocarcinoma" recall pair.
2. **`en3-deaf-child.webp` and `en3-vestibular-schwannoma.webp` replacement**: Both need artist/generator replacement to fix baked-in anatomical pointer errors (middle-ear ossicles labelled as CN VIII wave I in `en3-deaf-child.webp`; middle-ear tumour position and mislabelled CN VII/IAC/CPA in `en3-vestibular-schwannoma.webp`). `en3-sudden-loss.webp` already provides a clean axial CPA template in this repo.
3. **`en4-granulomatous.json` source coverage**: Existing sources cover rhinosporidiosis (`PMC12105775`, `PMC4439715`) and GPA (`NBK557827`). Consider adding a reviewed guideline or PMC reference for rhinoscleroma (for example `PMC13261613` or `PMC13493878`, both open-access 2026 articles).
4. **`en4-nasal-obstruction.json`, `see.hotspots[2].note`**: Single US spelling (`fetal` instead of British `foetal`); left unchanged as it is not a factual error.
5. **Minor hotspot nudge (`en3-tinnitus.json`)**: Hotspot 1 (`Ear canal and eardrum`, x=0.47, y=0.49) sits at the lateral rim of the canal in the SVG; x=0.43 would centre it on the canal/eardrum.

## Source URL check

23 URLs across the 9 lessons were fetched once (read-only). No dead links were found. Four NCBI URLs returned a reCAPTCHA gate, two PubMed URLs returned HTTP 203 challenge, and one Sage/DOI URL returned HTTP 403; each of those was verified separately by web search (exact title, authors, PMID/PMCID/NBK ID and topic match).

| Lesson | URL | Result |
|---|---|---|
| `en3-tinnitus` | `https://www.nice.org.uk/guidance/ng155` | 200 OK (NICE NG155 overview) |
| `en3-tinnitus` | `https://pubmed.ncbi.nlm.nih.gov/25273878/` | 203 bot check; verified via search (Tunkel et al. 2014, AAO-HNSF Tinnitus CPG) |
| `en3-deaf-child` | `https://www.jcih.org/JCIH_2019_Executive_Summary.pdf` | 200 OK (PDF, 164 KB+) |
| `en3-deaf-child` | `https://www.who.int/publications/i/item/world-report-on-hearing` | 200 OK (redirects to ISBN item page, World report on hearing) |
| `en3-deaf-child` | `https://adip.depwd.gov.in/` | 200 OK (ARJUN, ADIP & RVY portal) |
| `en3-deafness-prevention` | `https://www.who.int/news-room/questions-and-answers/item/deafness-and-hearing-loss-safe-listening` | 200 OK (WHO Safe listening Q&A) |
| `en3-deafness-prevention` | `https://www.who.int/campaigns/world-hearing-day` | 200 OK (World Hearing Day) |
| `en3-deafness-prevention` | `https://www.who.int/news-room/fact-sheets/detail/deafness-and-hearing-loss` | 200 OK (WHO Deafness fact sheet) |
| `en3-deafness-prevention` | `https://www.pib.gov.in/PressReleasePage.aspx?PRID=1702290` | 200 OK (PIB NPPCD release, 595 districts, verified via search) |
| `en3-deafness-prevention` | `https://ncd.mohfw.gov.in/` | 200 OK (NCD Programme) |
| `en3-vestibular-schwannoma` | `https://pubmed.ncbi.nlm.nih.gov/31504802/` | 203 bot check; verified via search (Goldbrunner et al. 2020, EANO VS guideline) |
| `en3-vestibular-schwannoma` | `https://bestpractice.bmj.com/topics/en-gb/731` | 200 OK (BMJ Best Practice, Vestibular schwannoma) |
| `en3-sudden-loss` | `https://doi.org/10.1177/0194599819859885` | 403 Forbidden (automated fetch); verified via search (Chandrasekhar et al. 2019, AAO-HNSF SSNHL update) |
| `en4-nasal-obstruction` | `https://www.ncbi.nlm.nih.gov/books/NBK507724/` | reCAPTCHA gate; verified via search (StatPearls Choanal Atresia) |
| `en4-nasal-obstruction` | `https://pmc.ncbi.nlm.nih.gov/articles/PMC11169106/` | 200 OK (Neonatal Nasal Obstruction, IJOHNS 2024) |
| `en4-nasal-obstruction` | `https://pmc.ncbi.nlm.nih.gov/articles/PMC3349486/` | 200 OK (Transnasal Endoscopic Repair for Bilateral Choanal Atresia) |
| `en4-chronic-rhinitis` | `https://pmc.ncbi.nlm.nih.gov/articles/PMC12570286/` | 200 OK (Vasomotor Rhinitis, Cureus 2025) |
| `en4-chronic-rhinitis` | `https://www.ebm-guidelines.com/dtk/ebmaz/avaa?p_artikkeli=ebm00862` | 200 OK (Atrophic rhinitis and ozaena, Duodecim) |
| `en4-nose-sinus-tumours` | `https://pmc.ncbi.nlm.nih.gov/articles/PMC7193386/` | 200 OK (malignant transformation of inverted papilloma; confirms Re et al. 2017 = 9%, 5 to 10% range) |
| `en4-nose-sinus-tumours` | `https://pmc.ncbi.nlm.nih.gov/articles/PMC7357654/` | 200 OK (SCC arising from sinonasal inverted papilloma) |
| `en4-nose-sinus-tumours` | `https://pmc.ncbi.nlm.nih.gov/articles/PMC11524349/` | 200 OK (newly added; confirms "most common benign epithelial tumor of the sinonasal tract") |
| `en4-granulomatous` | `https://pmc.ncbi.nlm.nih.gov/articles/PMC12105775/` | reCAPTCHA gate; verified via search (Krishnamoorthi 2025, Rhinosporidiosis, Trop Parasitol) |
| `en4-granulomatous` | `https://pmc.ncbi.nlm.nih.gov/articles/PMC4439715/` | reCAPTCHA gate; verified via search (Nasal rhinosporidiosis with atypical presentation, JPBS 2015) |
| `en4-granulomatous` | `https://www.ncbi.nlm.nih.gov/books/NBK557827/` | reCAPTCHA gate; verified via search (StatPearls Granulomatosis with Polyangiitis) |
