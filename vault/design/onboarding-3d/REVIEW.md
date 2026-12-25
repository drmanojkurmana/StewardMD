# For a doctor to check

These lines in `src/tries.js` were written for this prototype (AI drafted). They are standard teaching, but nobody has signed them.
Do not ship them before sign-off. Everything marked `// app` in the file is already in the live onboarding.

| Tool | What to check |
|---|---|
| Anaesthetica | Uses the live ventilator example's numbers, shown as one slider |
| Antibiogram | "Nitrofurantoin is for the bladder only, never for sepsis" beside the app's real percentages |
| Ask MaiK | CrCl 25 with urosepsis: nitrofurantoin does not reach useful blood levels |
| Bedside dosing | 0.4 units/kg/day, half basal, rest split over three meals (the app's own starting rule) |
| Cancer Staging | Colon, AJCC 8, main groups only (I to IV) |
| Dx Patient | Which findings count for lupus, endocarditis, rheumatic fever, reactive arthritis |
| EndoVision | Forrest IIa: visible vessel, not bleeding, treat endoscopically |
| Guides | Adult anaphylaxis order, adrenaline 0.5 mg IM, repeat after 5 minutes (Resuscitation Council UK 2021) |
| ICU and Ward | Noradrenaline 4 mg in 50 mL, 60 kg: rate arithmetic |
| KardiQ X, KardiQ X AI | 300 divided by large boxes; irregular rhythm without P waves fits AF |
| MAiTRI | Pus and fever on day 3: come in now |
| Neonatal | Glucose rate arithmetic; "many units start near 4 to 6 mg/kg/min" |
| Neuron | Right face (forehead spared) and arm weakness with word-finding trouble: left cortex, MCA |
| ONCQIS, OncoTree | Colon cancer path by stage; order of the workup |
| Otos | Weber to the right with Rinne negative on the right: right conductive loss |
| Psyche | Agitation: space, one calm voice, then glucose, oxygen, drugs (NICE NG10) |
| ResearchMD | Sample size for one proportion, 95% confidence, expected 50% |
| Scheme Search | PM-JAY HBP 2022 Tier 1 codes and rates, copied from the app's data |
| SknX AI, ThoreX AI, FundX AI | Wording of the example output |
| Start Case | Prompts for chest pain, breathlessness, fever |
| Syndromes | Cystitis, pyelonephritis, prostatitis lines, shortened from `dxmgmt.js` |
