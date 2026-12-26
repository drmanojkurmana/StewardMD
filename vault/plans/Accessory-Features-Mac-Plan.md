---
tags: [plan, accessories, watch, airpods, pencil, ios, prompt]
---
# Mac session plan: the 47 accessory features StewardMD does not have yet

Checked against `main` at `f746cc81` (2026-12-26). Save this file as `vault/plans/Accessory-Features-Mac-Plan.md`, then paste
everything below the line into Claude Code on the Mac (repo checkout, Xcode installed, iPhone on USB, Watch paired).

---

You are adding the 47 ticked features that the app does not have, or has only in part. Do all of them in one run. Do not stop between packages to ask whether to
continue. Work in the order below, merge each package when its checks pass, and report once at the end.

If something cannot be finished (missing hardware, no licence, a closed API), build what can be built, leave it behind its flag,
and list it in the final report. Never mark an item done that you did not test.

## 1. Rules for every item

1. Read `CLAUDE.md`, then the module note in `vault/modules/` before touching a module. Check facts here against the code. If this
   plan and the code disagree, the code wins.
2. **Doctor use only.** No patient or family features. A patient may be tested by the doctor, on the doctor's phone.
3. **Clinical values:** use the latest standard guideline, with its reference beside the value in the data file. Section 6 has the values
   already checked. For any other value, find the current guideline first. If none gives a clear value, leave it out and say so.
4. In app text say "Reference", never the other word for it. No em-dash. English and Hindi, as in the other modules.
5. New content is `ai_drafted` until a specialist signs it. No diagnosis from a sensor. Show the measurement, its unit, the time and its quality.
6. Reuse first. The table in section 3 says what exists. Do not write a second copy of a calculator, card, timer or drawing.
7. No PHI in notifications, logs, URLs or team sync. Photos, audio and video stay in memory unless the doctor saves them.
   Saved patient data uses the encrypted store the module already has.
8. Each package has its own branch, recovery tag, flag, unit tests and headless UI test. Every flag has a `"0"` kill switch.
9. Touch targets at least 48 px, light and dark mode, reduced motion respected.
10. Installing wipes app data. Stage all the native work, then install once if possible. Warn the owner before installing.

## 2. Start

1. `git fetch origin && git checkout -b feat/accessories origin/main && git tag pre-accessories`
2. Run `npm test` and `swift test --package-path Packages/StewardMDWatchCore`. Note any failure that is already there.
3. Create `accessory-flags.js`, modelled on `endoreport-flags.js`, with the flags named in each package.

## 3. The 47 items: what is missing

33 are new: nothing was found in the app. 14 are partly there: build only the missing part and leave the rest as it is.
Two ticked items were removed because the app has them: 018 Code Blue from the Watch, and 091 Fundoscopy (FundX, behind its access code).

| No. | Item | What to build | Package |
|---|---|---|---|
| 021 | Code Blue Hive Mind | New (events already carry `sourceDeviceId`) | A |
| 022 | Rescuer fatigue | New (2-minute switch cue exists) | A |
| 023 | AirPods prompts for each role | Missing: separate prompts for each role. Have: one voice for all | A |
| 024 | Code log | Missing: one log merged from several devices. Have: single timeline, PDF sheet | A |
| 025 | Interruption analysis | Missing: correct pause times (**see A1**), per-pause report, time to first compression. Have: pause count and total | A |
| 031 | Newborn heart rate by tapping | New | B |
| 010 | Multi-patient timers | Missing: several named timers. Have: one stopwatch | B |
| 011 | Respiratory rate by tapping | New | B |
| 016 | Manual drip counter | Missing: tap to count drops on the Watch. Have: `iv_drip` calculator on the phone | B |
| 014 | Voice notes from the Watch | New on the Watch (MaiK Scribe on the phone) | B |
| 017 | Duty Wrapped | New | B |
| 134 | Guess the Pulse | New | B |
| 142 | Hand hygiene coach | Missing: the Watch coach. Have: CliniX picture and station | B |
| 081 | Vertigo coach | Missing: live head angles from AirPods. Have: steps and holds in Otós | C |
| 082 | Live Crystals | Missing: live AirPods motion driving the model. Have: crystal physics and 3D inner ear | C |
| 040 | Scrubbed navigation | New | C |
| 041 | EndoScribe photo by head gesture | Missing: the head gesture. Have: voice and button | C |
| 120 | Archimedes spiral | New | D |
| 121 | Handwriting | New | D |
| 122 | Pencil pressure | New for tests (`PencilPlugin` handles squeeze and double tap) | D |
| 123 | Clock drawing | Missing: replay, order and pauses. Have: Psychē `clock`, final picture only | D |
| 124 | Trail making | Missing: Pencil drawing, lifts. Have: Psychē `trail`, by tapping | D |
| 125 | Line bisection | New | D |
| 126 | Cancellation tasks | New | D |
| 127 | Copying and tracing | New | D |
| 128 | Cognitive records | Missing: records for the new Pencil tests. Have: Psychē Clinic keeps results | D |
| 092 | Cranial nerve kit | New (CliniX teaches each nerve) | E |
| 093 | Smell and sensation | New | E |
| 094 | Eye movements | New | E |
| 095 | Optokinetic drum | New | E |
| 096 | Visual exercises | New | E |
| 097 | Facial nerve | New | E |
| 098 | Voice and swallowing | New | E |
| 099 | Accessory nerve | New | E |
| 100 | Tongue movement | New | E |
| 108 | Diabetic foot vibration | New, research | E |
| 084 | Distance acuity | New (only a Snellen to logMAR converter) | F |
| 085 | Near vision | New | F |
| 086 | Colour vision | New | F |
| 087 | Contrast sensitivity | New | F |
| 090 | Pupillometry | New, research | F |
| 047 | Burn chart | Missing: painting on a body. Have: `lund_browder`, typed numbers | G |
| 048 | LiDAR wound area | New, research (`capacitor-fundx-depth` already runs ARKit) | G |
| 055 | ECG calipers | Missing: photo straightening, grid calibration, ms and mV. Have: simple calipers in `codeblue-ecg.js` | G |
| 008 | Patient Time Machine | New, **needs a history log first, see G4** | G |
| 009 | Alarm Shazam | New, research (alarm cards in `narke/vent/learn.json`) | H |
| 007 | Smart glasses | New, prototype only | H |

## 4. Packages

### A. Code Blue team (021 to 025)
Flags: `smd_code_team`, `smd_code_fatigue`. Note: `vault/modules/Code Blue.md`. Code: `Packages/StewardMDWatchCore`, Wear OS copy in
`android/wear/.../codeblue/`.

**A1. Fix pause timing first (025).** `CompressionAnalyzer` waits `pauseTimeout` (3 s) before it reports a pause, and
`CodeBlueModel.append(.pauseStart)` stamps the time of that report. So each detected pause is logged about 3 s short, and the compression
fraction reads high.
- Add the time of the last compression to `AnalyzerTick` and stamp `.pauseStart` with it. Handle a pause that crosses the start of the code.
- Do the same in the Kotlin copy. Keep the "estimate" wording.
- Test: compressions stop at 60.0 s and restart at 70.0 s. The pause must read 10 s, within one compression interval, not 7 s.

**A2. Interruption report (025).** For each pause: start, length, and what was logged around it (rhythm check, shock, airway). Add the longest
pause, the compression fraction, and the time from "arrest recognised" to the first compression. Recognition is a tap. If nobody tapped it, show
"not recorded". Never estimate it.

**A3. Code log (024).** Merge events from several devices into one timeline, ordered on the lead's clock, with the role shown. Duplicate taps (same
kind, two devices, within 5 s) are offered for merging, never merged silently. Feed the existing `codeblue-sheet.js` PDF.
- `CodeEventKind` is a plain Codable enum: an older app cannot decode a new case. Add a tolerant decoder with an `unknown` case before adding
  kinds, and send new kinds only to devices that announced support.

**A4. Hive Mind (021).** One phone leads. Others join by QR or a 6-digit code and pick a role: compressor 1, compressor 2, airway, drugs, defibrillator,
recorder.
- Watches do not talk to each other. Each Watch talks to its own iPhone, and the iPhones talk.
- Build on the pairing, encryption and transports of `kardia-sync.js`, `kardia-sync-ble.js` and `kardia-sync-relay.js`. Use a separate protocol id and
  session type. Do not change SyncProbe behaviour. Confirm that BLE handles more than two devices. If not, use the relay for teams and say so on screen.
- The lead owns the clock. Losing the link must never stop a local timer or metronome. Show "not linked" at once and merge on return.
- No patient name or ID enters the session.

**A5. AirPods prompts (023).** Each phone speaks only its own role's prompts through `SpeechOutput` and `CueEngine`. Prompts come from the existing cue
list. No new drug or dose wording. Default: drills only.

**A6. Rescuer fatigue (022), drills only.** Show a "consider switching" cue when compression rate falls steadily or becomes uneven against that person's own
first 30 s. It only comes earlier than the 2-minute switch cue, and never replaces or delays it. Do not claim to measure depth or tiredness.

**Done when:** three devices run a 6-minute drill, one is put in flight mode for 60 s, and the merged log has every event once, in order.

### B. Watch on shift (010, 011, 014, 016, 017, 031, 134, 142)
Flag: `smd_watch_shift`, plus `smd_duty_wrapped`. Pure logic goes in `StewardMDWatchCore` with tests. Screens go in `ios/StewardMDWatch/`. Add routes to
`AppRouter`. Port 010, 011, 016 and 031 to Wear OS.

- **B1. One tap counter (`TapRate`)** for 011, 016 and 031. It uses the time between taps: `60 x (taps - 1) / (last - first)`. It shows the
  observation time, ignores double taps under a limit suited to each use, has undo, and gives no number until there are enough taps.
- **B2. Respiratory rate (011).** Default is a full 60 s count. A shorter count is labelled "estimate". Save to the open ICU patient only after Confirm.
- **B3. Newborn heart rate (031).** Tap along to the stethoscope. Show the rate and which band it is in (section 6). Always show that ECG is the
  fast, accurate method, and that ECG should be used once compressions start. Open it from neonatal Code Blue and from Tokós.
- **B4. Drip counter (016).** Choose the set's drop factor, printed on its packet, with no default. Rate in mL/h = drops per minute x 60 / drop factor. Show
  the target from `iv_drip` beside it when one was calculated. State that it is a count, not a pump.
- **B5. Multi-patient timers (010).** Up to 8 named timers. The label is a bed or task and never leaves the devices. Notifications say "Timer 2 is due", not the label.
  Use `ResusAlerts`, so alerts arrive with the wrist down. Store end times, not counters, so a restart loses nothing.
- **B6. Voice notes (014).** Watch dictation goes to the phone as a draft in MaiK Scribe, for the patient chosen on the phone. Nothing is filed until the
  doctor reviews it. Queue when the phone is away, encrypted, and delete from the Watch after delivery.
- **B7. Duty Wrapped (017).** The doctor's own steps, floors and highest heart rate between "Start duty" and "End duty", as a share card.
  - This needs HealthKit read access on the iPhone. `ios/StewardMDWatch/Info.plist` now says "No health data is read or stored": change that text,
    and list the change for App Store privacy answers.
  - Data stays on the phone. No patient counts or hospital name on the card. Ask permission only on first use.
- **B8. Guess the Pulse (134).** Patterns: normal, slow, fast, irregularly irregular, regular with ectopics, regularly irregular. The Watch or phone taps, the
  doctor answers, then sees the rhythm strip drawn by the app's ECG code. Pulse shape (slow-rising and so on) is out: haptics cannot show it honestly.
- **B9. Hand hygiene (142).** Step-by-step WHO rub or wash with a haptic at each step. It scores time and steps confirmed. Movement
  recognition stays experimental and never says hands are clean.

**Done when:** each counter is within 2 per minute of a metronome at 20, 60, 120 and 180 per minute, and three timers fire with the wrist down.

### C. AirPods motion (081, 082, 040, 041)
Flags: `smd_head_motion`, `smd_otos_live` (default off).

**C1. Plugin `local-plugins/capacitor-head-motion`** (iOS only, using `CMHeadphoneMotionManager`). Methods: `status()`, `start({hz})`, `stop()`. Event `motion`:
gravity, attitude, rotation rate, sensor location, timestamp. Event `connection`. Copy the package layout of an existing local plugin.
- Update `NSMotionUsageDescription`: its text covers only shake-to-report and FundX.
- Check supported models at run time, never from a list. Data does not reach a watchOS app. On Android hide these features.
- Stop the stream when the screen closes, a call starts or the app goes to the background.

**C2. Pure files.** `head-pose.js` (calibration and angles) and `head-gesture.js` (nod and shake), both tested in Node.
- An AirPod sits at a different angle in every ear. Calibrate with two poses: looking straight ahead, then chin down. Two gravity vectors give the rotation from bud to
  head. Match the axes at the top of `otos-models/vertigo.js`, and test left and right with known poses.
- **Gravity cannot see a head turn while the patient sits upright.** For the sitting turn use yaw from attitude, zeroed at calibration, and warn
  that it drifts. Once the patient is lying, gravity gives the turn.
- If the bud moves or drops out, stop, say so, and ask to calibrate again.

**C3. Vertigo coach and Live Crystals (081, 082): one Otós screen.** Live angles against each step in `otos/vertigo/manoeuvres.json`, a hold timer that runs only
inside tolerance, and the existing `otos-labyrinth.mjs` view driven by `settle()` with live gravity.
- **Do not use "crystals cleared" as proof of correct technique.** In a simulated-sensor test, crystals still cleared with the third or fourth position 10 to
  50 degrees short. Judge every position by its own angle.
- Take tolerances from a published reference. If there is none, show the angle and target without pass or fail.
- The screen says: "Model of where crystals would move. It does not see the patient's ear." The doctor watches the eyes and the patient, not the phone.
- Show the module's cautions for neck disease and other contraindications before starting. Voice prompts let the doctor look away from the phone.
- The patient uses one clean AirPod. Test whether one bud streams, on either side, and whether it survives lying on that ear.

**C4. Head gestures (040, 041).** Two deliberate nods within 1.5 s mean next or take photo. Two shakes mean back. Each gives a sound. A 1 s lock follows each action.
- SURGˣ: move between the steps of an open procedure in `surgx-screens.js`. It never ticks a safety check or signs anything.
- EndoScribe: call the same function as the spoken photo command, so it pins the frame from before the nod. EndoScribe stays a
  validation build with its flags off.

**Done when:** 30 minutes of normal talking and looking around gives at most one false action, and 20 deliberate nods give at least 19.

### D. Apple Pencil tests (120 to 128)
Flag: `smd_pencil_tests`. Home: Psychē Tests, through `host._tests.add`. Neûron Bedside links to them and copies nothing.

- **D1. `ink-capture.js`:** records x, y, time, pressure, tilt and pen lifts from pointer events, including coalesced events. Works with a finger, but says pressure is
  Pencil only. Real size in mm depends on F1.
- **D2. `ink-core.js`** (pure): path length, speed, lifts, pauses, size, smoothness, distance from a template.
- **D3. Tests:** spiral (120), sentence and loops for size and shrinking (121), pressure curve (122), line bisection with signed error (125), target
  cancellation with a map of misses by side (126), copying and tracing (127). Draw original layouts.
- **D4. Extend, do not replace:** `clock` gains replay, order and pauses (123). `trail` gains a Pencil mode that logs lifts and errors (124).
- **D5. Records (128):** use `host._clinic.addTest`. Compare the same person, hand and device over time.
- Never add MoCA, MMSE, or any licensed form, card or norm. No cut-off and no diagnosis. Watch wrist motion with the spiral is optional: add it only if clocks
  can be matched within 50 ms.

**Done when:** a synthetic spiral with a 5 Hz wobble reads 5 Hz within 0.5 Hz, and replay matches the recorded time.

### E. Cranial nerve kit (092 to 100) and foot vibration (108)
Flags: `smd_neuron_exam`, `smd_vibration_foot` (default off). New files `neuron-exam.js`, `neuron-exam.css`, `neuron/exam.json`, opened from Neûron Bedside.

- **E1. The kit (092):** nerves I to XII. Each component is Normal, Abnormal, Not tested or Cannot test. **The note always lists what was not tested.** Copy, or send to
  the ICU or Scribe draft after review. Findings can open the Lesion Lab, marked as teaching.
- **E2. Smell and face feeling (093):** each nostril alone with a familiar, non-irritant smell. Face map for V1, V2 and V3, both sides.
- **E3. Eye movements (094):** a moving H target, and an optional video kept in memory. The doctor records the finding.
- **E4. Optokinetic drum (095):** stripes with speed, width and direction. Warn about photosensitive epilepsy and nausea. No flashing. Stop on one tap.
- **E5. Visual exercises (096):** edge awareness, tracking and reaction time. For practice, not a visual field test.
- **E6. Facial nerve (097):** rest, raise brows, close eyes, smile, puff cheeks. Use the bundled MediaPipe face landmarker to show left against right as a ratio.
  The doctor chooses the grade. Fix the camera distance and say when head turn spoils the reading.
- **E7. Voice, swallowing, accessory nerve, tongue (098 to 100):** short recordings, comparison between visits and a finding form. The app never says that
  swallowing is safe.
- **E8. Foot vibration (108), research:** repeat a fixed Core Haptics pattern at fixed sites with catch trials. Record phone model, case on or off, and pressure
  position. A phone is not a 128 Hz fork: say so, show no cut-off, and place the 128 Hz fork and 10 g monofilament steps beside it.

**Done when:** a kit with four nerves skipped lists those four as not tested in the note, in both languages.

### F. Eye tests (084 to 087, 090)
Flags: `smd_eye_exam`, `smd_pupil` (default off). **Do not edit `ophthalmos*` files:** they are synced copies pinned by hash. Create `eye-exam.js`,
`eye-exam.css` and `eye-exam.json`, and push the tools into `OPHTHALMOS._tools` after it loads.

- **F1. Real screen size, `screen-scale.js`.** The doctor matches a box to a bank or ID card (85.60 mm wide). Store pixels per mm for that device. The app scales
  screens to 95%, so measure the drawn size, not the CSS size. Recheck after rotation or zoom. Without calibration, show no acuity.
- **F2. Distance and near acuity (084, 085).** Draw letters by geometry: height = `2 x distance x tan(2.5 arcmin)` for 6/6. That is 8.73 mm at 6 m, 4.36 mm at
  3 m and 0.58 mm at 40 cm. Offer tumbling E and number optotypes for patients who do not read English. Record each eye, distance, glasses and pinhole. Use the
  `logmar` conversion already in the app. Hide lines the screen cannot draw sharply.
- **F3. Colour vision (086).** Do not copy Ishihara or any published plate. Either license plates, or generate original dot plates along standard confusion lines, labelled "screening aid, not
  validated". Warn about True Tone, Night Shift and low brightness.
- **F4. Contrast (087).** Original letters in falling contrast. An 8-bit screen has a floor: stop there and say so. Not a Pelli-Robson score.
- **F5. Pupillometry (090), research.** Rear camera and torch, 5 s. Show the size as a ratio of the iris, percent change and time to smallest. No mm without a scale in view.
  No "NPi" name. Dark irises are common in India: test them first, and report "could not read" rather than guess.

**Done when:** the 6/6 letter at 3 m measures 4.36 mm within 0.1 mm with a ruler, on an iPhone and an iPad.

### G. Burns, wounds, ECG, ICU (047, 048, 055, 008)
Flags: `smd_burn_paint`, `smd_wound_lidar` (default off), `smd_ecg_calipers`, `smd_time_machine`.

- **G1. Burn chart (047).** Paint a front and back body with finger or Pencil, one colour per depth. Convert painted area to percent of each region and pass it to the
  existing `lund_browder` compute, so the chart and fluid maths stay in one place. Superficial burn (redness only) is painted but not counted. Cite the reference.
  Every region stays editable by number.
- **G2. LiDAR area (048), research.** iPhone Pro only. The doctor outlines the wound on the ARKit mesh and the app sums the triangles in cm2. Compare with a printed shape on a
  curved bottle. If the error is above 10%, show "research only" and no trend. Do not turn it into a burn percentage by itself.
- **G3. ECG calipers (055).** New `ecg-calipers.js`, no AI, so outside the KardiQ X access code. Photo or PDF, four-corner straightening (reuse the homography in
  `endoreport-sync.js`), then calibration on the grid: the doctor marks 5 large boxes and confirms 25 or 50 mm/s and 5, 10 or 20 mm/mV. `estimatePxPerMm` may
  suggest a value but not set it. Two draggable lines with a magnifier, in ms and mV. Interval names are chosen by the doctor.
- **G4. Patient Time Machine (008).** **The ICU state cannot be replayed today:** `STATE.vitals` and `STATE.labs.trends` keep dated rows, but `STATE.abg` and `STATE.ventilator` are single objects
  that are overwritten, and `STATE.infusions` has no start, stop or rate history.
  1. Add an append-only history for ABG, ventilator settings and infusions, encrypted and synced like the rest of the patient. Record only changes. Cap it and test old records.
  2. `icu-timeline.js` (pure): the patient's state at any time, using only values already charted then. A value older than the limit is "missing", not carried on.
     Never use a later value for an earlier time.
  3. Organ scores: use the app's `sofa2` (JAMA 2025) and name the version on screen. The ICU auto-score is still the older SOFA, so do not mix them on one line.
  4. Screen: a 72 h slider, six organ systems, drug starts and stops as markers, the 3D body coloured through a new small `ATLAS3D` function. Give a flat drawing when 3D fails.
  5. Grey means no data. Text beside each organ gives the score, value and time. It never says which organ "caused" the illness.
  History starts on the day this ships. Say so, rather than showing an empty past as normal.

**Done when:** a test patient with a creatinine rise at hour 30 shows no kidney change at hour 29, and a missing bilirubin shows grey.

### H. Research prototypes (009, 007)
Flags: `smd_alarm_listen`, `smd_glasses`, both default off, testers only.

- **H1. Alarm Shazam (009).** iOS SoundAnalysis with a custom Core ML model, all on the phone, only while the screen is open.
  1. Build a recorder that labels device, model and alarm, and stores a few seconds. Warn if speech is heard, and delete that clip.
  2. The owner records alarms on switched-on, unattached equipment. Do not take manufacturers' sounds from the internet.
  3. Train and test on different rooms and devices. Report the results per alarm. Build the screen with top guesses, "not sure", and a link to the existing alarm card.
  Many devices share the same tones, so the result may only be the device type or priority. If so, ship that. It never replaces looking at the patient and the alarm display.
- **H2. Smart glasses (007).** Meta's toolkit 1.0 exists, but reports in October and November 2026 say apps cannot yet be published to the public. Check Meta's own FAQ and country list
  first. India was not confirmed.
  - Ray-Ban Meta glasses have no display, so they can only take a photo and speak. An overlay needs Ray-Ban Display.
  - Prototype: a photo from the glasses goes to `icu-monitor-parser.js`, the phone shows the values, the doctor confirms, and the glasses speak them. No automatic charting.
  - Get the hospital's permission before any camera use near patients. Do not add the SDK to the release build.

**Done when:** H1 has a written accuracy table or a clear "not enough recordings yet", and H2 has a working tester build or the exact reason it is blocked.

## 5. Order, shipping and flags

1. A1 (the pause fix) goes first, alone, because it corrects something already in use.
2. Then A, B, C, D, E, F, G, H. Shared files come before their users: `TapRate`, `capacitor-head-motion`, `ink-capture.js`, `screen-scale.js`.
3. For each package: unit tests, headless UI test, `scripts/build-www.sh`, check that every new file is in `www/`, native build, on-device test, pull request, merge.
4. Off by default until the owner says otherwise: C3, C4, A5, A6, E8, F5, G2, H1, H2. Everything else is on, marked draft.
5. After merging: update the module notes, `vault/Flags.md`, `vault/Home.md` and `vault/decisions/Decisions.md`.

## 6. Clinical values already checked

| Used in | Value | Reference |
|---|---|---|
| A | Adult compressions 100 to 120 per minute | AHA 2025, Part 7, Adult Basic Life Support |
| A | Change compressor about every 2 minutes, or after about 5 cycles of 30:2 | Same |
| A | Compression fraction at least 60% (weak recommendation, 2b) | Same |
| A | Pulse check no longer than 10 s. Pauses around a shock as short as possible, no number given | Same |
| B3 | Ventilate if the newborn is gasping, apnoeic or persistently below 100 per minute despite initial steps, within 60 s of birth | AHA and AAP 2025, Part 5, Neonatal Resuscitation |
| B3 | Compressions if still below 60 per minute despite 30 s of ventilation that moves the chest | Same |
| B3 | ECG is fast and accurate. Auscultation is a reasonable alternative. Use ECG during compressions | Same |
| B9 | Hand rub 20 to 30 s. Hand wash 40 to 60 s | WHO, How to Handrub and How to Handwash |
| G4 | SOFA-2 | Ranzani et al., JAMA 2025;334(23):2090-2103, already in `calculators-ext.js` |

These came from reading the guideline pages through a summarising tool. Open the page and confirm the wording before it goes into the app. Not yet looked up:
Epley angles and holds, burn depth rules, respiratory rate counting rules, foot screening steps.

## 7. Owner's part

Do not wait for these. Build around them and list them at the end.

1. Hardware tests: supported AirPods, Watch, iPad with Pencil, iPhone Pro, two more phones for the team drill.
2. Specialist reviews: ENT (C3), neurology (E), ophthalmology (F), burns or plastic surgery (G1, G2), intensive care (A, G4), neonatology (B3).
3. India regulation: ask an adviser whether C3, F5, G2, G4 and H1 count as medical device software under CDSCO rules before they are switched on for real patients.
4. App Store privacy answers for health data and motion.
5. Colour plate licence, if wanted. Alarm recordings. Hospital permission for glasses.

## 8. Final report

One table: item number, merged or not, flag and default, tested on which device, what is left. Then the owner's list from section 7. No other narrative.
