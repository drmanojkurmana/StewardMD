# Endoscopy Lab

An endoscopy simulator, in the spirit of the echo lab inside [[Kardia]] (EchoSuite Probe Lab, shown as "Echo Lab"), but
original in look and content. The trainee drives a drawn endoscope through the upper gut (OGD) or the colon, takes the
standard photo set, then marks and grades what they see. Every view is drawn on a canvas from a model of the route: no
photographs, no third-party images.

- **Entry points:** Home tile `endolab` ("Endoscopy Lab", icon `gastroenterology`) · `ENDOLAB.open()`. Tool groups:
  Students section, Learn tab, Medicine branch, the gastro-hepatology specialty pack; search words such as endoscopy,
  colonoscopy, OGD, polyp, Forrest, oesophagitis.
- **Files:** `endolab-loader.js` (the only file at boot: stand-in `ENDOLAB`, flag, loads the rest on first open under
  `SMD_LOADER.during`), `endolab-model.js` (routes, steering, loops, sphincters, comfort, landmarks, cases, scoring;
  pure, node-testable), `endolab-render.js` (Canvas 2D endoscopic view: lumen rings, folds, rugae, vessels, residue,
  blood, retroflexion, lesions by class), `endolab.js` (screens: hub, run, debrief, quick classify), `endolab.css`.
  All root files, so `scripts/build-www.sh` copies them with no change. Cache token `edl1` in the loader and index.html.
- **Flag + default:** `smd_endolab`, default **ON**. Kill switch `localStorage.smd_endolab = "0"` or `?endolab=0`;
  `?endolab=1` forces it on. The Home tile, the ACT handler and the loader read the same rule.
- **Data:** localStorage `smd_endolab_v1` = `{ mode: "coached" | "exam", best: { caseId: percent, drill: n } }`. No
  patient data, nothing sent anywhere.
- **Cases (v1):** diagnostic OGD photo set (9 landmarks incl. cardia in retroflexion); reflux oesophagitis (Los Angeles
  A to D); melaena with a peptic ulcer (Forrest Ia to III, blood lake, wash and suction); screening colonoscopy (caecal
  intubation, loops, position change and abdominal pressure, 6 minute withdrawal, Boston bowel preparation scale);
  polyp hunt (3 to 4 polyps, Paris type and size band, some behind folds). Each run draws a new patient from a seed.
- **Quick classify:** 10 stills across Forrest, Los Angeles and Paris, with the look and the plan after each answer.
- **Model in short:** the lumen sits at `rotate(bend(s), -twist) - tip`. Push advances only when the tip points down the
  lumen; a sphincter needs it centred. Pushing into the wall gives a red-out and costs comfort. Sigmoid and transverse
  colon take a share of each push as loop; pull back with a clockwise twist to reduce it, and pressure or the right
  patient position eases the flexures. Sim time runs 4 times real time, so a 6 minute withdrawal takes 90 seconds.
  `project()` is shared by the renderer and the tap test, so what is drawn is what can be tapped.
- **Scoring:** reach, photo set, detection, classification (Paris 70% class, 30% size band), technique (wall time,
  loop size, missed taps; scaled by distance covered), withdrawal time and all-round inspection, Boston scores.
- **Content status:** `REVIEW = "ai_drafted"`. Overlay carries the small draft mark. Each case and scheme lists its
  references (Forrest 1974, Gralnek ESGE 2021, Lundell 1999, Paris 2003, Ferlitsch ESGE 2024, Lai 2009, Kaminski ESGE
  2017, Rey and Lambert 2001, Bisschops ESGE 2016). Needs a gastroenterologist's review before the mark comes off.
- **Tests:** `test/endolab.test.mjs` (autopilot reaches every target, wall, sphincter, loop, every landmark and finding
  reachable and tappable, scoring, schemes, render smoke against a stand-in 2D context, ES5 and text rules, wiring).
- **Not yet:** device check on a phone, haptics, sound, biopsy and therapy (clips, injection, snare), Barrett's
  (Prague), varices, a lower GI bleed case, landmark photos shown back as thumbnails.
