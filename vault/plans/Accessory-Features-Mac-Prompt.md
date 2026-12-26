---
tags: [plan, prompt, accessories, watch, airpods, pencil, ios]
---
# Prompt for Claude Code on the Mac: finish the accessory features

Paste everything below the line into Claude Code on the Mac: repo checkout, Xcode installed, iPhone on USB, Watch paired.

---

You are finishing the 47 accessory features of StewardMD. The web side was built and merged in the cloud, where no full native
build was possible and no device was attached. Your job is what needs this Mac and the devices. Do all of it in one run, do not stop between steps to
ask whether to continue, and report once at the end. The full plan is `vault/plans/Accessory-Features-Mac-Plan.md`. What was built, where it
lives and why is in `vault/modules/Accessories.md`. If a note and the code disagree, the code wins.

## 1. Rules that still apply

1. Read `CLAUDE.md` first, then `vault/modules/Accessories.md` and the note of any module you touch.
2. Doctor use only. No patient or family features.
3. Clinical values only from the latest standard guideline, with its reference beside the value. If none gives a clear value, leave it out and say so.
4. App text says "Reference", never the other word for it. No em-dash. English and Hindi.
5. New content stays `ai_drafted` with the draft mark until a specialist signs it. No diagnosis from a sensor: show the measurement, unit, time and quality.
6. Reuse first. New bedside tools are one row in `LIST` of `accessory-shell.js` plus one file.
7. No patient details in notifications, logs, URLs or team sync. Photos, audio and video stay in memory unless the doctor saves them.
8. Every flag keeps its `"0"` kill switch. Touch targets at least 48 px, light and dark mode, reduced motion respected.
9. Never mark an item done that you did not test on the device it needs. If a device is missing, say so and go on.
10. **Installing wipes app data.** Warn the owner and wait for their yes before the first install. Stage all native work, then install once if you can.
11. Start from the current `origin/main`, read it again before each merge, and keep newer version numbers (loaders, `?v=` tokens, `sw.js`).
12. Do not publish an over-the-air update without the owner's yes. It would also carry other sessions' merged work: list that first.

## 2. Where things stand

**Merged to `main`, in this order.** Check with `gh pr list --state all --search "head:feat/accessory"` before you start; if one is still open, finish it first.

| PR | What | Items |
|---|---|---|
| #3365 | A pause starts at the last compression (web, Watch, iPhone and Wear OS code) | 025 |
| #3366 | Code Blue team, merged log, interruption report, `accessory-flags.js` | 021, 023, 024, 025 |
| #3369 | Bedside tools: counters, timers, pulse, hands, Duty card | 010, 011, 014, 016, 017, 031, 134, 142 (web side) |
| #3370 | Vertigo coach, live crystals, head gestures | 040, 041, 081, 082 (web side) |
| #3371 | Drawing tests | 120 to 128 |
| #3372 | Cranial nerve kit, foot vibration | 092 to 100, 108 (web side) |
| #3373 | Eye tests, pupil | 084 to 087, 090 |
| #3374 | Burn chart, ECG calipers, ICU timeline, wound, alarm and glasses screens, notes | 047, 048, 055, 008, 009, 007 (web side) |

**Open, yours to finish: #3375, branch `feat/accessory-native`.** Watch and Wear OS counters, timers, notes, pulse, hands and Duty; the compressor
switch cue (022); plugins `capacitor-head-motion` and `capacitor-bedside-sensors`. Each branch has a recovery tag `pre-accessory-...` on the commit before it.

**What was checked in the cloud, and what was not.**
- Unit tests for all pure logic, and every new screen in headless Chrome on GitHub (light, dark, 320 px, tablet, Hindi).
- On GitHub's Mac: `swift test` for the package, and a **typecheck only** of the Watch app, the iPhone Code Blue screens and both new plugins, against stand-ins for Capacitor.
- On GitHub: the Wear OS module compiles and its unit tests pass.
- **Never done:** a full Xcode build, linking the plugins into the app, the Android phone app with these changes, any install, any real Watch, AirPods, Pencil, camera, LiDAR, or a second phone.
- Nothing was published over the air by this work.

## 3. Steps, in this order

### Step 1. Get the native branch ready
1. `git fetch origin && git checkout feat/accessory-native && git merge origin/main`. Keep the newer token on every conflict.
2. `npm install`. Two local plugins are new: `capacitor-head-motion` and `capacitor-bedside-sensors` (both only Swift, no outside packages).
3. `npm test`. These failed on main before this work, so they are not yours: `anatomotion.test.mjs`, the PocketSteth C++ host suite (needs a compiler
   set up), and a few footer, solid sheet and prep token checks. Anything else is new: fix it.
4. `swift test --package-path Packages/StewardMDWatchCore`, then `bash scripts/watch-check.sh`, `bash scripts/codeblue-ios-check.sh` and `bash scripts/plugins-check.sh`.
5. `cd android && ./gradlew :wear:testDebugUnitTest :wear:assembleDebug`.

### Step 2. Build
1. `npm run sync`. Check that `ios/App/CapApp-SPM/Package.swift` still lists both new plugins after it.
2. Build the App scheme and the StewardMDWatch scheme for a device. Fix what does not compile: this code has only been typechecked against the SDK, never linked.
3. Read the changed texts in `ios/App/App/Info.plist` (camera, microphone, motion) and `ios/StewardMDWatch/Info.plist` (health). Put the health and motion use into the owner's App Store privacy list.
4. Ask the owner before installing. Then install on the iPhone and the Watch, and check that the running bundle is the new one as `CLAUDE.md` says.

### Step 3. Test on devices
Turn on the off-by-default flags in localStorage on the test phone only. Write each result in the report table with the device name and version.

| Package | Test | Passes when |
|---|---|---|
| A1 pause fix (025) | Watch on a manikin or a pillow: compress to 60 s, stop 10 s, start again | The pause reads 10 s, within one compression |
| A team (021, 024) | Three phones, 6-minute drill, one in flight mode for 60 s | "Not linked" shows at once, its timer goes on, and the merged log has every event once, in order |
| A link | Does Bluetooth carry more than two phones? If not, teams use the relay and the screen says so | Written down either way |
| A5, A6 (023, 022) | Each phone speaks only its role; the switch cue in a drill comes before 2 minutes and never replaces the 2-minute cue | Both true. Flags stay off |
| B counters (011, 016, 031) | Metronome at 20, 60, 120 and 180 a minute, on Watch and phone | Within 2 a minute |
| B timers (010) | Three timers, wrist down, screen off, then restart the Watch | All fire, the notification shows only "Timer 2 is due" |
| B notes (014) | Dictate with the phone out of reach, then come back | The note arrives as a draft for review, and is gone from the Watch |
| B Duty (017) | Start duty, walk, end duty | Steps match the Health app. Permission is asked only then |
| B pulse, hands (134, 142) | Each pulse pattern by touch; both hand programmes | The pattern felt is the strip shown. Haptic at each step |
| Wear OS | Counters and timers on a Wear watch, with exact alarms refused and allowed | Same limits as above |
| C plugin | Which AirPods stream? One bud, left and right, and lying on that ear | List by model. The stream stops on a call, in the background and when the bud comes out |
| C vertigo coach (081, 082) | Known poses with a printed protractor, both sides, then each manoeuvre on a colleague | Angles within a few degrees; left and right correct; a moved bud asks to calibrate again |
| C gestures (040, 041) | 30 minutes of normal talking, then 20 deliberate nods, in SURGX and EndoScribe | At most one false action, at least 19 nods seen, nothing ticked. Tune only `P` in `head-gesture.js` |
| D Pencil (120 to 128) | Each test with Pencil and with a finger, on an iPad | Pressure and tilt arrive, the palm is ignored, replay time equals drawing time |
| D, F screen size | Match a bank card, then measure a 50 mm line with a ruler, after a rotation and with Display Zoom | Within 0.5 mm, or it asks to measure again |
| E nerve kit (092 to 100) | Face symmetry on a colleague: neutral, one-sided smile, turned head. Voice recording. Video of the eyes | A turned head is refused; the weaker side is right; recordings are gone after leaving |
| E8 foot (108) | The buzz with and without a case | Same strength each time. Flag stays off |
| F acuity (084, 085) | Ruler on the 6/6 letter at 3 m, iPhone and iPad | 4.36 mm, within 0.1 mm |
| F colour, contrast (086, 087) | Look at every plate with True Tone and Night Shift off | The number is visible to normal eyes and no brightness edge gives it away |
| F5 pupil (090) | Dark irises first. The web view gives no torch on iPhone: use a pen torch, or add the torch to the native plugin | It reads, or says it could not. It never guesses. Flag stays off |
| G burn (047) | Finger and Pencil, front and back | Smooth on the oldest phone you have |
| G2 wound (048) | Printed 10, 25 and 50 cm2 shapes, flat and on a curved bottle, three times each | Error table. Above 10%: "research only" stays |
| G3 calipers (055) | A real paper ECG photographed at an angle, against a ruler | RR within 20 ms, 1 mV pulse within 0.05 mV |
| G4 timeline (008) | A test patient over a day: gas, ventilator and noradrenaline changes, on two phones of one team | The history syncs, an older app version does not lose it, grey where nothing was charted |
| H1 alarms (009) | Record clips as `scripts/alarm-model.md` says | Accuracy table by room, or "not enough recordings yet" |
| H2 glasses (007) | Photo from the glasses, through the photo picker | Values checked by the doctor, then spoken in the glasses. Flag stays off |

### Step 4. Small things still to build
1. **3D body on the ICU timeline (008).** Only the flat drawing exists. Add one small function to `atlas3d.js` that colours the parts of six organs by score, keep the flat drawing when 3D fails, and test it on a phone.
2. **Torch for the pupil test (090)**, if the pen torch is not good enough: one method in `capacitor-bedside-sensors`.
3. **Watch wrist motion with the spiral (120)**: only if the Watch and iPad clocks agree within 50 ms. Otherwise leave it out and say so.
4. **Smart glasses SDK (007).** Read Meta's own FAQ and country list first. On 26 December 2026 the FAQ said submissions were not open and did not name India. Do not add the SDK to the release build.
5. **Older app versions and the ICU history**: an old version that saves a shared patient drops `history`. If two versions are in use in one team, say so in the report.

### Step 5. Merge and finish
1. Merge the native pull request when Steps 1 to 3 pass for its parts. Take out or keep behind an off flag whatever failed.
2. Update `vault/modules/Accessories.md` (what was tested, on which device), `vault/Flags.md` and `vault/decisions/Decisions.md`.
3. Ask the owner about the over-the-air update, with the list of everything else it carries.

## 4. Flags

Stay off until a device test and the owner's word: `smd_code_prompts`, `smd_code_fatigue`, `smd_head_motion`, `smd_otos_live`, `smd_vibration_foot`, `smd_pupil`,
`smd_wound_lidar`, `smd_alarm_listen`, `smd_glasses`. The others are on, marked draft.

## 5. For the owner, do not wait for these

1. Hardware: supported AirPods, Watch, iPad with Pencil, iPhone Pro, two more phones for the team drill, a Wear OS watch.
2. Specialist reviews: ENT (vertigo coach), neurology (nerve kit, drawing tests), ophthalmology (eye tests), burns or plastic surgery (burn chart, wound area), intensive care (Code Blue team, timeline), neonatology (newborn heart rate).
3. India: ask an adviser whether the vertigo coach, pupil test, wound area, ICU timeline and alarm sounds count as medical device software under CDSCO rules before real patients.
4. App Store privacy answers for health data and motion.
5. Colour plate licence, if wanted. Alarm recordings. The hospital's written permission before any camera glasses are used near patients.

## 6. Final report

One table: item number, merged or not, flag and default, tested on which device, what is left. Then the owner's list. No other narrative.
