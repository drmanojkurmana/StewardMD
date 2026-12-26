---
tags: [module, accessories, watch, airpods, pencil, camera, icu]
---
# Accessories: Watch, AirPods, Pencil, camera and screen tools

Doctor use only. Built from [[Accessory-Features-Mac-Plan]]. What is left for the Mac and for devices: [[Accessory-Features-Mac-Prompt]].
Nothing here has been tested on a real Watch, AirPods, Pencil or iPhone Pro yet, unless [[Accessory-Features-Mac-Prompt]] says so.

## One frame, one list, one flag file

- `accessory-flags.js` (`window.SMD_ACC_FLAGS`): 18 flags. `"0"` always turns one off, `?query=0` does it for one load.
- `accessory-shell.js` (`window.SMD_ACC`): the full-screen frame, the "Bedside tools" list on Home, the language switch, the encrypted store
  (`vault(name)`), share sheet and `toScribe(text)`. A new tool is one row in `LIST` plus `SMD_ACC.add({...})` in its own file. Its files load on first open.
- Browser checks: `test/run-accessory-*.mjs`, all run by `.github/workflows/accessories-ui.yml`.

## What is where

| Items | Files | Opens from | Flag, default |
|---|---|---|---|
| 021 to 025 Code Blue team | `codeblue-team*.js`, `codeblue-report.js` | Live code screen, Team | `smd_code_team` on, `smd_code_prompts` and `smd_code_fatigue` off |
| 010, 011, 014, 016, 031, 134, 142 | `shift-core.js`, `shift-tools.js`, `tokos-newborn.js`, Watch `ShiftViews.swift` and Wear `shift/` (native pull request) | Bedside tools, Watch, Tokós | `smd_watch_shift` on |
| 017 Duty Wrapped | same files; the Watch reads HealthKit | Bedside tools | `smd_duty_wrapped` on |
| 081, 082 vertigo coach, crystals | `head-pose.js`, `otos-live.js` | Otós Labs | `smd_otos_live` off |
| 040, 041 head gestures | `head-gesture.js`, `head-nav.js`, `head-motion.js` | SURGX steps, EndoScribe | `smd_head_motion` off |
| 120 to 128 drawing tests | `ink-capture.js`, `ink-core.js`, `psyche-draw.js`, `screen-scale.js` | Psychē Tests | `smd_pencil_tests` on |
| 092 to 100 nerve kit | `neuron-exam-core.js`, `neuron-exam.js`, `neuron/exam.json` | Neûron Bedside | `smd_neuron_exam` on |
| 108 foot vibration | `foot-vibration.js` | Bedside tools | `smd_vibration_foot` off |
| 084 to 087 eye tests | `eye-exam-core.js`, `eye-exam.js`, `eye-exam-hub.js`, `eye-exam.json` | Ophthalmós Tools, Bedside tools | `smd_eye_exam` on |
| 090 pupil | `eye-exam.js` | same | `smd_pupil` off |
| 047 burn chart | `burn-core.js`, `burn-paint.js` | Bedside tools | `smd_burn_paint` on |
| 048 wound area | `wound-lidar.js`, `capacitor-bedside-sensors` (native pull request) | Bedside tools | `smd_wound_lidar` off |
| 055 ECG calipers | `ecg-calipers.js` | Bedside tools | `smd_ecg_calipers` on |
| 008 ICU timeline | `icu-timeline.js`, `icu-timeline-ui.js` | ICU overview, Bedside tools | `smd_time_machine` on |
| 009 alarm sounds | `alarm-listen.js`, `scripts/alarm-model.md` | Bedside tools | `smd_alarm_listen` off |
| 007 glasses photo | `glasses-monitor.js` | Bedside tools | `smd_glasses` off |

## Rules worth keeping

- **Pause timing.** A pause starts at the last compression, not when the analyser notices it (`AnalyzerTick.lastCompressionAt`). Before the fix
  every detected pause was about 3 s short and the compression fraction read high.
- **Recognition is a tap.** "Arrest recognised" is never estimated. Without it the report says "not recorded".
- **Team link.** The lead owns the clock and the log. Losing the link never stops a local timer. A doubled event is offered for merging, never merged alone.
- **Real size or none.** `screen-scale.js` stores drawn px per mm for this screen after a bank card match. No match, no acuity and no mm.
- **Crystals cleared is not proof.** The vertigo coach shows each position's own angle and gives no pass or fail, because no published tolerance was found.
- **ICU history.** `raw.history` is append-only and changes only, 400 rows each for blood gas, ventilator and infusions. `ICU_TIMELINE.track` runs in
  `notify()` of `icu.js`, so every path that writes the record is covered. A time before `history.since` is unknown, never normal.
- **SOFA-2 on the timeline** is read out of the app's own `sofa2` calculator, one organ at a time. The ICU score panel still uses the older SOFA. Do not mix them on one line.
- **Burn percent and fluids** come only from the `lund_browder` calculator. Redness is painted, never counted.
- **Camera, sound and video** stay in memory. Numbers saved by a tool go through `SMD_ACC.vault`.

## Choices made while building

- Eye, burn, ECG and ICU tools sit in one frame instead of one per module, so Back, language, dark mode and touch sizes are the same everywhere.
- Wound area uses one frozen depth picture instead of the live ARKit mesh: the mesh triangles are about a centimetre wide, the depth points about a millimetre.
- Duty Wrapped reads HealthKit on the Watch, which already has that permission, so the iPhone app needs no new entitlement.
- Colouring the 3D body on the timeline is not built: the flat drawing is used. It needs a new per-organ colour in `atlas3d.js` and a phone to test it.
- Wear OS has the counters and timers, not the team roles.
