# Independent medical check: check-new-3

Scope: `otos/learn/lessons/{en5-dysphagia,en5-oesophagus,en5-laryngitis-palsy,en6-head-neck-trauma,en6-hiv-ent,en6-early-cancer,en2-wax-removal,en6-hypopharynx-cancer}.json`.

Every clinical statement, number, age threshold, side, eponym, Hindi translation, MCQ answer key, picture or SVG hotspot coordinate, and source URL was checked independently.

## Changes made

| File | Field | Was | Now | Source URL |
|---|---|---|---|---|
| `otos/learn/lessons/en5-laryngitis-palsy.json` | `see.alt.en` | `pooled foamy secretions in the left piriform sinus` | `pooled foamy secretions in the piriform sinus on the viewer's left (patient's right)` | Standard laryngoscopy orientation (anterior epiglottis at top, posterior arytenoids at bottom: viewer's left is patient's right) |
| `otos/learn/lessons/en5-laryngitis-palsy.json` | `see.alt.hi` | `बाएँ पाइरीफ़ॉर्म फ़ॉसा में जमा झागदार लार` | `दर्शक की बाईं ओर (मरीज़ के दाएँ) पाइरीफ़ॉर्म फ़ॉसा में जमा झागदार लार` | Standard laryngoscopy orientation (viewer's left is patient's right) |
| `otos/learn/lessons/en6-head-neck-trauma.json` | `review.verify[3]` | `delayed facial palsy ~6%` | `facial palsy ~6%` | https://pubmed.ncbi.nlm.nih.gov/10608536/ |
| `otos/learn/lessons/en6-head-neck-trauma.json` | `why.steps[6].en` | `delayed facial palsy around 6%` | `facial palsy around 6%` | https://pubmed.ncbi.nlm.nih.gov/10608536/ |
| `otos/learn/lessons/en6-head-neck-trauma.json` | `sources` | 5 sources | Added `Dahiya R, Keller JD, Litofsky NS, et al. J Trauma 1999.` (`PMID 10608536`) | https://pubmed.ncbi.nlm.nih.gov/10608536/ |

The other 6 lesson JSONs required no factual text edits. In `en6-head-neck-trauma.json`, `why.steps[6].hi` already read `लगभग 6% चेहरे का पक्षाघात` without calling it delayed, so no Hindi change was needed there. All 24 MCQ answer keys across the 8 lessons match their stems and explanations.

## Picture and hotspot check

All 5 raster images (`learn/media/*.webp`) were rendered with red-circle coordinate overlays and inspected visually. All 3 SVG diagrams (`learn/diagrams/*.svg`) were checked directly against their element coordinates.

| Lesson | Asset | Dimensions (actual vs declared) | Hotspots | Verdict |
|---|---|---|---|---|
| `en5-dysphagia` | `learn/diagrams/en5-dysphagia.svg` | 960x540 | 5/5 exact | Pass. Oral bolus, tracheal aspiration fragment, cricopharyngeal ring, stricture gap and tight lower sphincter clamps match the hotspot coordinates. Minor note: uses `<linearGradient id="bg">`. |
| `en5-oesophagus` | `learn/media/en5-oesophagus.webp` | 960x717 vs 960x717 | 4/4 align to baked-in labels | Pass with minor artwork note. Pouch sac, retained barium fluid pool and true anterior oesophageal lumen are accurate. The baked-in `Killian dehiscence` arrow points to the anterior/cricopharyngeal impression beside the pouch neck rather than strictly the posterior pharyngeal wall gap. |
| `en5-laryngitis-palsy` | `learn/media/en5-laryngitis-palsy.webp` | 960x717 vs 960x717 | 4/4 align to baked-in labels | `see.alt` left/right error fixed above (anterior-up view puts the patient's right on the viewer's left). Minor artwork notes: both vocal folds look fairly symmetric with only slight bowing on the viewer's left; hotspot 3 sits at the upper edge of the foamy secretions; the tan horizontal band behind the posterior glottis labelled `Aspiration of thin fluids across glottis` resembles subglottic/tracheal mucosa. |
| `en6-head-neck-trauma` | `learn/diagrams/en6-head-neck-trauma.svg` | 960x540 | 5/5 exact | Pass. Le Fort I, II and III lines, Zone II band and temporal bone CSF leak arrow match their hotspot coordinates. Minor note: uses `<linearGradient id="bg">`. |
| `en6-hiv-ent` | `learn/media/en6-hiv-ent.webp` | 960x717 vs 960x717 | 4/4 align to baked-in labels | Pass with minor artwork note. White plaques, wiped erythematous base and pseudohyphae inset are properly placed. The inset label says `10% KOH / PAS microscopy`, whereas magenta-stained pseudohyphae represent PAS staining (10% KOH is an unstained wet mount). |
| `en6-early-cancer` | `learn/media/en6-early-cancer.webp` | 960x717 vs 960x717 | 5/5 align to image elements | **Artwork defects (needs touch-up or regeneration).** Panel A contains the garbled label `Widespread mucosal & alcohol sites` (should say tobacco & alcohol). On the sagittal cutaway, the pointers for `Piriform sinus`, `Post-cricoid region` and `Posterior pharyngeal wall` are imprecise (`Post-cricoid region` points near the anterior trachea/cricoid rather than posterior to the cricoid lamina). The `MANAGEMENT` box also lists cetuximab and pembrolizumab without stating their recurrent/metastatic or specific-setting role. |
| `en2-wax-removal` | `learn/diagrams/en2-wax-removal.svg` | 960x600 | 5/5 exact | Pass. Flat dark-green SVG with no gradients; pinna pull, superior-wall inflow jet, wax plug, oblique tympanic membrane and kidney tray all match hotspot coordinates. |
| `en6-hypopharynx-cancer` | `learn/media/en6-hypopharynx-cancer.webp` | 960x717 vs 960x717 | 5/5 exact | Pass with minor artwork note. Posterior view looking anteriorly puts the patient's left on the viewer's left, matching hotspots 1 and 2. The baked-in `INTERNAL LARYNGEAL NERVE` label has a second lower pointer line ending on bare mucosa without a visible nerve fibre. |

## Needs an ENT surgeon

1. **`en6-early-cancer.webp` replacement or edit**: Fix the panel A typo (`Widespread mucosal & alcohol sites`), redraw the hypopharyngeal subsite pointer lines (`Piriform sinus`, `Post-cricoid region`, `Posterior pharyngeal wall`), and confirm whether targeted/immunotherapy drugs belong in an MBBS early-detection overview box.
2. **`en6-hiv-ent.webp` inset label**: Change `10% KOH / PAS microscopy` to clarify that the magenta-stained image shows PAS staining while 10% KOH is an unstained wet mount.
3. **`en6-hypopharynx-cancer.webp` pointer line**: Remove or reposition the lower extra pointer line from `INTERNAL LARYNGEAL NERVE` that ends on empty mucosa.
4. **`en5-oesophagus.json` Plummer-Vinson cancer risk wording**: `review.verify[3]` cites `~3 to 16%`, while `why.steps[2].en` cites `4 to 16%` (and literature commonly quotes 3 to 15%). Left unchanged because published series differ; align the verify note and lesson text if desired.
5. **`en5-oesophagus.json` ESPGHAN 2021 pre-removal care**: `PMID 33555169` supports removal within 2 hours for oesophageal button batteries, and also covers honey/sucralfate bridge dosing (children over 1 year, within 12 hours, without delaying removal) and CT imaging before removal when presentation is delayed beyond 12 hours. Consider whether to add this detail.
6. **`en6-early-cancer.json` NICE NG12 age threshold for neck lump**: `why.steps[5].en` groups persistent hoarseness and unexplained neck lump under `aged 45 and over` (exact for NG12 laryngeal cancer, section 1.8.4). Note that NG12 oral cancer (section 1.8.2) lists a persistent unexplained neck lump without specifying age 45+. Left unchanged as a concise MBBS summary; clarify if preferred.
7. **`en5-laryngitis-palsy.json` minor Hindi phrasing**: `why.steps[3].hi` uses `मोटापा (pachydermia)`, which usually means obesity; `मोटापन` or `मोटी सतह` would read more naturally. `why.steps[6].hi` specifies `CT` where the English text says `imaging`. Left unchanged as meaning is clear.
8. **`en2-wax-removal.json` pinna traction cut-off**: Uses 3 years per `docs/otos/rules-ear.md` rule E4 (and notes in `review.verify` that some UK texts use 1 year). Matches repo convention.
9. **Project knowledge graph**: `graphify-out/graph.json` does not exist in this worktree; `/graphify` can build one if needed.

## Source URL check

All 28 unique URLs in the original 8 lessons, plus newly added `PMID 10608536`, were checked (read-only). All 4 NICE and NCBI Books URLs returned HTTP 200. All 24 PubMed URLs returned HTTP 203 bot challenge to plain HTTP requests, so every PMID was verified via the public NCBI E-utilities `esummary` API (exact authors, year, journal and title match). No dead or wrong URLs were found.

| Lesson | URL | Result |
|---|---|---|
| `en5-dysphagia` | `https://pubmed.ncbi.nlm.nih.gov/32644600/` | Verified via E-utilities (Azer SA, Kanugula AK, Kshirsagar RK. Dysphagia. StatPearls 2023) |
| `en5-dysphagia` | `https://www.nice.org.uk/guidance/ng12` | HTTP 200 OK (NICE NG12 overview; updated 15 April 2026) |
| `en5-oesophagus` | `https://pubmed.ncbi.nlm.nih.gov/31164915/` | Verified via E-utilities (Chirica M et al. Esophageal emergencies: WSES guidelines. World J Emerg Surg 2019) |
| `en5-oesophagus` | `https://pubmed.ncbi.nlm.nih.gov/26862844/` | Verified via E-utilities (Birk M et al. ESGE foreign body guideline. Endoscopy 2016) |
| `en5-oesophagus` | `https://pubmed.ncbi.nlm.nih.gov/33555169/` | Verified via E-utilities (Mubarak A et al. ESPGHAN Button Battery Position Paper. JPGN 2021) |
| `en5-oesophagus` | `https://pubmed.ncbi.nlm.nih.gov/32773454/` | Verified via E-utilities (Vaezi MF et al. ACG Achalasia guideline. Am J Gastroenterol 2020) |
| `en5-oesophagus` | `https://pubmed.ncbi.nlm.nih.gov/29763172/` | Verified via E-utilities (Nesheiwat Z, Antunes C. Zenker Diverticulum. StatPearls 2023) |
| `en5-oesophagus` | `https://pubmed.ncbi.nlm.nih.gov/30855890/` | Verified via E-utilities (Kassama Z, Goosenberg E. Plummer-Vinson Syndrome. StatPearls 2026) |
| `en5-laryngitis-palsy` | `https://pubmed.ncbi.nlm.nih.gov/29494321/` | Verified via E-utilities (Stachler RJ et al. AAO-HNSF Hoarseness CPG Update 2018) |
| `en5-laryngitis-palsy` | `https://pubmed.ncbi.nlm.nih.gov/30521292/` | Verified via E-utilities (Aboul Hosn O, Sutton AE. Acute Laryngitis. StatPearls 2026) |
| `en5-laryngitis-palsy` | `https://pubmed.ncbi.nlm.nih.gov/39216888/` | Verified via E-utilities (Medhi R, Akhtar H, Shunyu NB. BMJ Case Rep 2024) |
| `en6-head-neck-trauma` | `https://pubmed.ncbi.nlm.nih.gov/32525254/` | Verified via E-utilities (Madsen AS et al. BJS Open 2020) |
| `en6-head-neck-trauma` | `https://pubmed.ncbi.nlm.nih.gov/29101988/` | Verified via E-utilities (Schroeder JW et al. ACR Penetrating Neck Injury. J Am Coll Radiol 2017) |
| `en6-head-neck-trauma` | `https://pubmed.ncbi.nlm.nih.gov/29763191/` | Verified via E-utilities (Sutton AE, Lewison CS. Laryngotracheal Trauma. StatPearls 2026) |
| `en6-head-neck-trauma` | `https://pubmed.ncbi.nlm.nih.gov/32965833/` | Verified via E-utilities (Gharooni-Dowrani B, Jenzer AC. Maxillary Fracture. StatPearls 2026) |
| `en6-head-neck-trauma` | `https://pubmed.ncbi.nlm.nih.gov/38440600/` | Verified via E-utilities (Ostrowska M et al. Indian J Otolaryngol Head Neck Surg 2024) |
| `en6-head-neck-trauma` | `https://pubmed.ncbi.nlm.nih.gov/10608536/` | Newly added; verified via E-utilities (Dahiya R et al. J Trauma 1999;47(6):1079-83) |
| `en6-hiv-ent` | `https://pubmed.ncbi.nlm.nih.gov/24470939/` | Verified via E-utilities (Iacovou E et al. Infect Dis Rep 2012) |
| `en6-hiv-ent` | `https://pubmed.ncbi.nlm.nih.gov/31424866/` | Verified via E-utilities (McKinney R, Coddington N, Brizuela M. Oral Candidiasis. StatPearls 2026) |
| `en6-hiv-ent` | `https://pubmed.ncbi.nlm.nih.gov/32119478/` | Verified via E-utilities (Rathee M, Jain P. Oral Hairy Leukoplakia. StatPearls 2023) |
| `en6-early-cancer` | `https://pubmed.ncbi.nlm.nih.gov/33128420/` | Verified via E-utilities (Warnakulasuriya S et al. WHO OPMD consensus. Oral Dis 2021) |
| `en6-early-cancer` | `https://pubmed.ncbi.nlm.nih.gov/34891214/` | Verified via E-utilities (Walsh T et al. Cochrane Database Syst Rev 2021) |
| `en6-early-cancer` | `https://www.ncbi.nlm.nih.gov/books/NBK304356/` | HTTP 200 OK; verified via search (IARC Monographs Volume 100E, Betel Quid and Areca Nut) |
| `en6-early-cancer` | `https://pubmed.ncbi.nlm.nih.gov/28891406/` | Verified via E-utilities (Pynnonen MA et al. AAO-HNSF Neck Mass CPG 2017) |
| `en2-wax-removal` | `https://pubmed.ncbi.nlm.nih.gov/28045591/` | Verified via E-utilities (Schwartz SR et al. AAO-HNSF Cerumen Impaction CPG Update 2017, full guideline S1-S29) |
| `en2-wax-removal` | `https://www.nice.org.uk/guidance/ng98/chapter/recommendations` | HTTP 200 OK (NICE NG98 Recommendations, section 1.2) |
| `en6-hypopharynx-cancer` | `https://pubmed.ncbi.nlm.nih.gov/27841124/` | Verified via E-utilities (Pracy P et al. UK National Multidisciplinary Guidelines. J Laryngol Otol 2016) |
| `en6-hypopharynx-cancer` | `https://www.nice.org.uk/guidance/ng12/chapter/recommendations-organised-by-site-of-cancer` | HTTP 200 OK (NICE NG12 recommendations by site) |
| `en6-hypopharynx-cancer` | `https://pubmed.ncbi.nlm.nih.gov/16978405/` | Verified via E-utilities (Novacek G. Plummer-Vinson syndrome. Orphanet J Rare Dis 2006) |
