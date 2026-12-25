# Endoscopy Clinical Reporting: what must be proved before clinical use

Companion to `docs/ENDOSCOPY_CLINICAL_REPORTING_PLAN.md` and `vault/modules/Endoscopy Clinical Reporting.md`.

The module is a **validation build**. All flags are off by default (`endoreport-flags.js`), the server route is off
unless `ENDOREPORT_AI=1`, and `CLINICAL_VALIDATED` is a code constant set to `false`. Nothing below has been done yet
unless it says so. Nothing in this document is a performance or compatibility claim.

## 1. What has been tested, and how

| Area | How | Result on 2026-12-16 |
|---|---|---|
| Report engine (parsing, corrections, second lesion, negation, Hindi and Telugu word lists, commands, contradictions, sign gating, amendment, MaiK payload and reply checks) | `test/endoreport-model.test.mjs` (node) | 16 of 16 pass |
| Frame clock, 30-second ring, photo choice, image checks, screen finding, perspective, averaging, scene hash | `test/endoreport-sync.test.mjs` (node, synthetic images) | 10 of 10 pass |
| MaiK route: off by default, refuses bad or identifying payloads before quota, drops invented numbers, unrecorded findings, flipped negation, figure mentions, sign-off claims | `test/endoreport-server.test.mjs` (node; the model is a stub, so this tests StewardMD's checks, not MaiK's wording) | 5 of 5 pass |
| Wiring: flags off, nothing loads at boot, hub card hidden, no em-dash, no console logging | `test/endoreport-wiring.test.mjs` | 8 of 8 pass |
| Speech timing contract (native branch): options reach startTranscribe only when chosen, uptime to frame clock mapping, first sentence per piece timed, speech before a stream restart untimed, older builds untimed | `test/endoreport-voice.test.mjs` (node; the Whisper component is a stand-in, so this tests the JavaScript side only) | 10 of 10 pass |
| Capture-device contract (native branch): choice shown only with the component, frames labelled digital, buffer fills, lost feed reported, leaving stops the device | `test/run-endoreport-ui.mjs` section 11 (the component is a harness stand-in that sends the same events) | all checks pass |
| Whole flow in the real app in headless Chrome, with a synthetic tower on a canvas as the camera and replayed timed speech | `test/run-endoreport-ui.mjs` (CI job `endoreport-ui`) | all checks pass |

The replay harness is synthetic. It does not exercise a phone camera filming a real monitor, real flicker, a
microphone, Whisper, AirPods, a network encoder, the Keychain, or printing.

## 2. Native work that is written but not compiled (draft PR)

This container has no Mac, Xcode, Swift compiler or signing identity. The following are in a separate **draft** pull
request and must be compiled, reviewed and run on devices by someone with the owner's Mac:

1. **Whisper speech timing** (`local-plugins/capacitor-whisper`): each flush and final reports when speech started and
   ended, measured from the first audio buffer's host time, plus a `clockNow` call so the app can map that clock onto
   the frame clock. Until this ships, no photograph is chosen automatically; the clinician picks from recent views.
2. **AirPods and headset microphones**: the Whisper audio session opts in to Bluetooth hands-free input only when the
   endoscopy module asks (`allowBluetooth`). Other Whisper users keep today's behaviour.
3. **Input choice**: listing audio inputs (built-in, wired, USB, Bluetooth) and choosing one.
4. **`EndoCapture` plugin** (`local-plugins/capacitor-endo-capture`): lists external video devices that iOS exposes
   (UVC devices on iPadOS 17 and later) and streams downscaled JPEG frames to the app. RTSP decoding is **not**
   implemented: iOS has no built-in RTSP client, and adding one means a third-party library, which needs the owner's
   decision. Android: a stub that answers "unavailable".
5. **Local network permission text** (`NSLocalNetworkUsageDescription`) for WebRTC devices on the hospital network.

## 3. Physical-device testing (before any clinical pilot)

Use synthetic footage or approved de-identified recordings only. Record the device model, iOS version, app build and
date for every run.

- **Phones:** iPhone 15 Pro or later as the reference, plus the oldest iPhone the hospital will issue. One Android phone
  to confirm the module degrades safely (camera and typed entry; no Whisper timing).
- **Camera at the monitor:** three monitor types, two distances, two angles, room lights on and off, 50 Hz mains.
  Check screen finding, the corner calibration, the crop to the round view, flicker bands, glare, and that exposure and
  focus hold when locked. Measure memory and temperature over a 45-minute session.
- **Speech:** five voices, built-in microphone, wired headset, AirPods (after the native change), masks, suction noise,
  background talk, code-switching between English, Hindi and Telugu. Measure word errors on the endoscopy vocabulary and,
  separately, errors in site, count, size, unit, negation, intervention and specimen.
- **Photo timing:** at least 200 time-labelled events (the plan's bench set): speak, move away at once, delay the
  transcript, then check that the proposed photograph shows the view held when speech began. Report first-choice and
  top-three usable rates, abstentions, and how often no usable frame existed.
- **Recovery and isolation:** kill the app mid-case, lock the phone, switch apps, lose the video feed, start a second
  patient. Confirm the patient check appears, nothing from one case reaches another, and stale preview is blanked.
- **Storage:** confirm the master key is in the Keychain (`SMD_SECURE`), that nothing is in the camera roll, iCloud
  backup or logs, and that wiping removes every report.
- **PDF and printing:** print on the hospital's printers; check that photographs are legible, nothing is cut off,
  page headers and the draft and validation notices appear on every page.

## 4. Hardware capture adapters

No tower, encoder or capture card has been tested. Do not list any as supported until it has passed section 3 on that
exact model and firmware. Record results in a compatibility table with limitations:

| Source | Status |
|---|---|
| Phone camera at the monitor | Built; untested on a phone |
| WebRTC (WHEP) device on the local network | Built behind `smd_endoreport_net`; no device tested |
| RTSP device | Not supported in this build (refused with a message) |
| USB capture card (UVC) on iPad | Native plugin drafted, not compiled, not tested |
| Vendor SDKs (for example wireless encoders) | Not started; needs the owner's decision |

## 5. Clinical validation and governance

- GI lead review of the OGD and colonoscopy templates, the required fields and photo checklist against ESGE measures.
- Hospital privacy, biomedical and regulatory review; intended use kept narrow (clinician-directed documentation).
  Assess under India's MDR and CDSCO software guidance; do not assume an exemption. Map DPDP obligations at launch.
- Patient notice and consent wording for photographs and audio; a manual path when recording is declined.
- MaiK: turn on `ENDOREPORT_AI` only after the privacy review accepts the minimised payload. Every suggestion stays
  something the clinician copies in.
- Shadow pilot after approval: 30 OGD and 30 colonoscopy cases across at least three operators, with the existing report
  authoritative. Review every discrepancy.

## 6. Switching it on

Tester accounts (owner's own, listed in `endoreport-flags.js` and `functions/api/ai/_endoscopy-report.js`) already have
the module and the MaiK step on, for device testing only. That is not a clinical switch-on; for everyone else:

1. Device testing (section 3) passed and written up.
2. Clinical sign-off (section 5).
3. A reviewed code change sets `CLINICAL_VALIDATED = true` and flips the flag defaults, with the evidence linked in
   `vault/decisions/Decisions.md`.
4. Ship by the usual native release (the draft PR's native changes need a new binary, not only an over-the-air update).

## 7. Signing builds

Installable iOS test builds need the owner's Mac, Xcode and the Apple developer signing identity; none of these are
available in the build container, so no signed build was produced. Android debug builds need the Android SDK, which is
also not in the container.

## EndoScribe erp8 integrity checks

Run `node --test test/endoreport*.mjs` and, with Playwright and Chromium available, `node test/endoreport-integrity.cjs` from the repository root.

The isolated browser test uses a credited REAL-Colon image and synthetic report data. It checks capture, rejection after a case switch, PDF creation, refusal of missing figures, encrypted photo retrieval, stale draft rejection, rollback on a duplicate key, and the original image after deleting an amendment. It exercises storage directly. It does not verify native identity confirmation.

Local replay sampled eight authorized clips at five frames per second. Across 1,850 frames, 370 simulated speech onsets produced 326 automatic proposals and 44 manual selections. A second check sampled 101 approved still images, with 99 proposals and two manual selections. These counts measure selection behavior only. There were no clinician-labeled onset matches or measured speech recognition results. No personal footage was added to the repository.

Existing reports that lost photo access before erp8 require separate review. Keep related amendments and exported copies until the originals have been checked. The update does not reconstruct missing images. Routine report deletion, device wipe and draft retention still apply.

Physical device, native audio, tower capture, clinical and governance checks above remain open. Keep clinical validation disabled.

## ERP9 matching and tower checks

Local replay used 1,850 frames from eight authorized clips at five frames per second. At 370 simulated speech onsets the matcher proposed 221 views and deferred 149 to manual review. The previous build proposed 326. Each of 101 separately sampled stills required manual review because a single frame cannot establish a stable scene. These are proposal counts. No clinician-labeled matches or reference transcripts were available to calculate accuracy.

The Chromium integrity harness mocks two native inputs, checks that a missing input fails, delivers a credited REAL-Colon JPEG over the selected input and disconnects it. It verifies that the earlier frame cannot be reused. The iOS plugin passed Swift parsing only. Physical capture, audio synchronization, disconnect recovery, supported adapters and end-to-end clinical accuracy still require validation. Android native capture remains unsupported.
