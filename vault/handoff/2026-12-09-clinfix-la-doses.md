# ClinFix Phase 2 — Local Anaesthetic Maximum Doses Reconciliation (2026-12-09)

- **Branch:** `add-clinfix`
- **Review status:** `pending_owner_review` across [data-la-doses.json](kb/specialty-kits/src/data-la-doses.json), [tool-la-maxdose.js](narke-models/tool-la-maxdose.js), and [local-anaesthetic-systemic-toxicity.json](kb/clinical-protocols/local-anaesthetic-systemic-toxicity.json) (ships enabled per Phase 2 brief).
- **Single shared table & engine:** [la-doses.js](la-doses.js) is generated from [data-la-doses.json](kb/specialty-kits/src/data-la-doses.json) by [build-specialty-kits.mjs](scripts/build-specialty-kits.mjs) and read by both [specialty-kits.js](specialty-kits.js) (`la-dose`), [tool-la-maxdose.js](narke-models/tool-la-maxdose.js), and [calculators-ext.js](calculators-ext.js) (`la_maxdose`).
- **Standard references & reconciled limits:**
  - Reference standard: UK MHRA/emc SmPC product labels (section 4.2: id 2397, 6621, 13644), BNF / Taylor & McLeod *BJA Educ* 2020;20:34-41 (corrigendum 20:140) Table 1, and US FDA DailyMed Citanest Forte label (`60c8710b-ae55-4fdf-e053-2991aa0adc75`).
  - Weight rule (`weightRule.weightCapKg: null`): use lean (ideal) body weight in obesity; do not apply a separate 70 kg weight cutoff (`dose = min(mg/kg x dosingWeight, maxMg)`).
  - Reconciled single-dose maximums (`50 / 70 / 90 kg`):
    - Lidocaine plain: `3 mg/kg`, max `200 mg` (`150 / 200 / 200 mg`; notes US FDA Xylocaine / ASRA `4.5 mg/kg, max 300 mg`).
    - Lidocaine with adrenaline: `7 mg/kg`, max `500 mg` (`350 / 490 / 500 mg`).
    - Bupivacaine plain & with adrenaline: `2 mg/kg`, max `150 mg` (`100 / 140 / 150 mg`; updated `withAdrenaline` from `2.5` to `2 mg/kg` per UK SmPC 6621 & BJA Educ 2020; notes US FDA Marcaine `175 / 225 mg`).
    - Levobupivacaine: `2 mg/kg`, max `150 mg` (`100 / 140 / 150 mg`).
    - Ropivacaine plain & with adrenaline: `3 mg/kg`, max `200 mg` (`150 / 200 / 200 mg` for field block & 1% lumbar epidural per UK/EU Naropin SmPC; notes `225 to 300 mg` for major brachial plexus block).
    - Prilocaine plain: `6 mg/kg`, max `400 mg` (`300 / 400 / 400 mg`).
    - Prilocaine with adrenaline: `8 mg/kg`, max `600 mg` (`400 / 560 / 600 mg`, DailyMed Citanest Forte).
