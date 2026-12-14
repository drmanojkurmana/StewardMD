# Ask MaiK in Ward Sync: plan (2026-12-14)

Owner ask: "add ask maik to Ward Sync also like it can summarise all reports or ask specific, write a plan,
and also make sure no PHI is sent to ask maik".

## Where
`ghis-ward.js` patient drawer (the Ward Sync screen doctors use: GHIS ward list, then a patient with
Medicines, Radiology and Labs). Not `ward.js` (WardSynQ workstation, no route in the app).

## What the doctor gets
An "Ask MaiK" button in the patient drawer header opens a sheet with:
1. **Summarise all reports** (one tap): labs with trends and abnormal flags, culture and sensitivity,
   radiology impressions, current medicines, then "Needs attention".
2. **Quick asks**: Explain abnormal labs · Cultures and antibiotics · Radiology in plain words ·
   Plan for today (a draft management plan, advisory only).
3. **Ask anything** box (typed or voice), with follow-up turns (last 3 turns kept, like ICU Ask MaiK).
4. **What MaiK sees**: a collapsible preview of the exact de-identified text that will be sent.
Answers carry the usual "Advisory only, the clinician decides" and are never written back to GHIS.

## Data, and no PHI
Reuse what the drawer already loads: `fetchLabTests` + lab detail, `fetchImaging` (text only), GHIS meds.
One new pure function `buildDeidPacket(patient, labs, imaging, meds)` is the ONLY thing that feeds MaiK:
- Dropped entirely: name, patient ID, episode/UHID/IP number, bed, ward, unit, doctor and staff names,
  hospital name, phone numbers, addresses.
- Age becomes a band ("60-69"); sex kept.
- Dates become relative days ("Day 0" = admission or first report, "Day +3"), times kept to the hour.
- Free text (radiology reports, culture narratives, typed question) goes through `SMD_redactPHI`
  PLUS an exact-match scrub of this patient's own known identifiers (every name token, IDs, bed),
  which we hold, so it catches what a regex would miss.
- **Fail closed**: before sending, scan the final payload for any known identifier token. If one
  survives, nothing is sent and the doctor sees "Could not remove all identifiers, not sent".
- Same pipeline as ICU Ask MaiK (`StewardRAG.buildPackage` then `SMD_AI.explainGrounded`), so the hard
  Local policy holds (Local engine never silently calls the cloud). No new endpoint.
- Nothing about the question or answer is logged with identifiers.

## Flag
`smd_ward_askmaik` (owner chooses default), rides the Ask MaiK master switch like ICU.

## Tests (before any merge)
- Unit `test/ward-askmaik-deid.test.mjs`: names, IDs, bed, doctor names, phone numbers and dates
  planted in labs, radiology text, culture narrative and the typed question never appear in the
  packet; fail-closed blocks a payload with a surviving identifier; age band and relative days correct.
- Headless: demo hospital (`demo-hospital.js`), open patient, Ask MaiK, Summarise; intercept the
  outgoing AI request and assert no identifier from the demo patient is in it.
- Phone: owner checks Summarise + one free question on a real GHIS patient.

## Ship
Web-only (ES5, `?v=` token, sw CACHE), so OTA after merge. No native build.
