# For a doctor to check

52 examples. 18 reuse the live onboarding (marked `// app` in `src/tries.js`); 34 have new, AI-drafted wording. **No doctor has signed any of the 34.**
Do not ship before sign-off.

How each was checked on 2026-12-25. **Search** = the point was confirmed in web search extracts of the source; the full guideline pages were blocked from
the build machine, so nobody has read them in full. **App data** = compared with the app's own files. **Arithmetic** = recalculated. **Unchecked** = standard
teaching, no source opened.

## New wording with clinical content (24)

| Tool | What it says | Checked how |
|---|---|---|
| AnatoMotion | Brachialis does most of elbow flexion; triceps lengthens | Unchecked |
| Antibiogram | E. coli, urine: ceftriaxone 31% (1,27,657), pip-tazo 68% (2,12,732), meropenem 84% (1,85,634), nitrofurantoin 85% (3,01,254); 40 to 53 sources, 2011 to 2025 | App data, recomputed, exact match |
| Antibiogram | "Nitrofurantoin is for the bladder only, never for sepsis" | App data (`dxmgmt.js`: inadequate for pyelonephritis, poor tissue levels) |
| Ask MaiK | CrCl 25 with urosepsis: nitrofurantoin does not reach useful blood levels | App data (`dxmgmt.js`: avoid if CrCl under 30 to 45) |
| Bedside dosing | 0.4 units/kg/day, half basal, rest over three meals | App data for the range (`insulin-engine.js`, 0.3 to 0.5); the half split is unchecked |
| Cancer Staging | Colon main groups: T1-2 N0 I, T3-4 N0 II, N1-2 III, M1 IV (AJCC 8) | Search, part (T4 N0 is II, nodes III, M1 IV); T3 N0 not shown. AJCC version 9 exists: decide which to teach |
| Colleagues | New murmur with fever for 6 days: endocarditis? | Unchecked |
| Dx Patient | Which of 5 findings count for lupus, endocarditis, rheumatic fever, reactive arthritis | Unchecked |
| EndoVision | Forrest IIa: visible vessel, not bleeding, high risk, usually treated through the scope | Search (ESGE 2021, recommendation 6) |
| FundX AI | Exudates and a haemorrhage "fit moderate retinopathy" | Unchecked; example output, not a model result |
| Guides | Adult anaphylaxis: call for help and lie flat; adrenaline 0.5 mg IM; high flow oxygen; at 5 minutes adrenaline again with IV fluids | Search (Resuscitation Council UK 2021 algorithm). "Remove the trigger" not seen in the extracts |
| ICU and Ward | Noradrenaline 4 mg in 50 mL, 60 kg: 0.28 mcg/kg/min is 12.6 mL/hour | Arithmetic |
| KardiQ X | Rate is 300 divided by large boxes; over 100 fast, under 60 slow | Arithmetic; cut-offs unchecked |
| KardiQ X AI | Irregular with no clear P waves fits atrial fibrillation | Unchecked; drawn strip |
| MAiTRI | Pus and fever on day 3: come in now | Unchecked |
| Neonatal | 100 mL/kg/day of 10% dextrose is 6.9 mg/kg/min | Arithmetic. The target range was removed: no source |
| Neûron | Right face with forehead spared, right arm, word-finding trouble: left cortex, middle cerebral territory | Unchecked |
| ONCQIS, OncoTree | Colon cancer path by stage; order of the workup | Unchecked |
| Otós | Weber right, Rinne negative right: right conductive loss | Unchecked |
| Psychē | One person speaks, talk first | Search (NICE NG10). Glucose, oxygen and drug checks are unchecked and labelled "usual practice" |
| SknX AI, ThoreX AI | Example output wording; ABCDE signs | Unchecked; drawn pictures |
| Start Case | Prompts for chest pain, breathlessness, fever | Unchecked |
| Syndromes | Cystitis, pyelonephritis, prostatitis lines | App data (`dxmgmt.js`), shortened |

## New wording without clinical advice (10)

AgentConnect, CME Credits, Documents, Hospital, Ward Sync, RadioAnatome (labels from the app's atlas), ResearchMD (Cochran formula,
arithmetic checked), Review content, Scheme Search (SG017A Rs 25,000, SG039A Rs 38,900, SE020: exact match with `central_pmjay_hbp2022.sql`), Specialty Kits.
Example patients and numbers only.

## Reused from the live onboarding, but look again

- **Vancomycin infusion time (live app, please check).** The live onboarding says a loading dose runs "over at least" 1 hour per gram (2,500 mg in 2.5 hours, about
  17 mg/min) and shows the 2020 consensus as the source. Search found that consensus for the dose (20 to 35 mg/kg, maximum 3 g, critically ill) but not for this rate.
  The FDA label links 10 mg/min or less with fewer reactions, which is over 4 hours for 2,500 mg. The prototype now gives no time. The live app was NOT changed.
- **Sodium.** 10 in 24 hours, 8 if high risk: confirmed by search (US panel 2013; UK Society for Endocrinology 2022). The European 2014 text itself was not seen.
- **Insulin in DKA.** 0.1 units/kg/hour, 50 units in 50 mL: confirmed by search (JBDS March 2023; 2024 consensus).
- **Tokós.** Lowest point after the contraction peak: confirmed by search (FIGO 2015). "Recurrent" changed to FIGO's word "repetitive" here only.
