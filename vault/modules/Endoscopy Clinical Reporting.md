# Endoscopy Clinical Reporting

**Shown in the app as EndoScribe, inside the EndoVision hub (owner, 2026-12-17).** Files and flags keep the
`endoreport` names.

Real OGD and colonoscopy reports from the procedure room: photographs taken from the endoscopy tower's monitor (or a
network video source), dictation into structured findings, review, an A4 PDF, and signing. Separate from
[[Endoscopy Lab]], the simulator, which is unchanged. Plan: `docs/ENDOSCOPY_CLINICAL_REPORTING_PLAN.md`. What still has to be
proved on phones, hardware and in clinic: `docs/ENDOSCOPY_CLINICAL_REPORTING_VALIDATION.md`.

**Status: validation build. Not for clinical use.** Every flag is off by default. `CLINICAL_VALIDATED` in
`endoreport-flags.js` is a code constant (false): every screen, every PDF page and every signature says so until a
reviewed change sets it after validation.

- **Entry point:** a card in the Endoscopy Lab hub ("Clinical reporting"), shown only when `smd_endoreport` is on.
  `ENDOREPORT.open()` does nothing while it is off. No Home tile.
- **Flags (`endoreport-flags.js`, all default off, FLIP-BEFORE-RELEASE):** `smd_endoreport` (`?endoreport=1`),
  `smd_endoreport_cloud` (`?endoreportcloud=1`, offers MaiK wording), `smd_endoreport_net` (`?endoreportnet=1`, offers a
  WebRTC network source). Server: `ENDOREPORT_AI=1` must also be set or `/api/ai/extract` kind `endoscopy-report` answers
  403 before any quota is counted.
- **Tester accounts (2026-12-16, owner asked to test on his phone):** when `drmanojkurmana@gmail.com` or
  `mkkmanojkumar0@gmail.com` is signed in, `smd_endoreport` and `smd_endoreport_cloud` default on for that phone
  (`TESTERS` in `endoreport-flags.js`), and the server lets those verified Firebase emails use the MaiK step without
  `ENDOREPORT_AI` (`ENDO_TESTERS` in `functions/api/ai/_endoscopy-report.js`; env `ENDOREPORT_TESTERS` adds more).
  `smd_endoreport_net` stays off. Every other account keeps the off defaults. The not-for-clinical-use marks stay.
- **Files (root, buildless ES5; `scripts/build-www.sh` copies them as is):**
  - `endoreport-flags.js`, `endoreport-loader.js`: the only files at boot. The loader injects the rest at its token (`V` in `endoreport-loader.js`).
  - `endoreport-model.js`: vocabulary (sites, observations, classifications, interventions), English, Hindi and Telugu
    word lists with transliterations, voice commands (two-word phrases; bare "pause" is not a command), the case
    contract, findings with evidence and history, corrections, contradiction checks, OGD and colonoscopy templates,
    review and blockers, report model, figure numbering, signing and amendment, MaiK payload and reply validation.
    Pure, node-tested.
  - `endoreport-sync.js`: clock with epochs, the 30-second frame ring with pins, scene split (dHash over the centre of
    the view), photo choice around speech onset, image checks (blank, frozen, blocked, blur, glare, exposure, flicker
    bands), screen finding, homography and warp, temporal averaging, shutter advice for 50/60 Hz.
  - `endoreport-capture.js`: the pipeline. Sources: phone camera (getUserMedia), WebRTC (WHEP) on the local network,
    a video element, and (native branch) an external capture device through `local-plugins/capacitor-endo-capture`
    (`Capacitor.Plugins.EndoCapture`, JPEG frames drawn into a canvas that stands in for a video element; offered only
    when the component is present). RTSP is refused with a plain message in every build.
  - `endoreport-voice.js`: Whisper through `SMD_NATIVE` (continuous flush, else a stop/start loop), typed input. Timing is
    "none" unless the native side sends speech times. The native branch adds `timing: true` to startTranscribe: the
    Whisper plugin then reports `clock: "uptime"`, `speechStartMs`, `speechEndMs` and per-segment `t0Ms`/`t1Ms`; the
    module maps uptime to the frame clock through `clockNow` (best of 4 readings, round trip at most 40 ms). Only the
    first sentence of a timed piece is timed. `allowBluetooth` and `inputUID` are opt-in startTranscribe options;
    every other Whisper caller sends exactly what it sent before (tested in `test/endoreport-voice.test.mjs`).
  - `endoreport-store.js`: IndexedDB `smd_endoreport`, AES-GCM per case, case keys wrapped by a master key in the
    Keychain or Keystore (`SMD_SECURE`) or a non-extractable browser key. Blobs are bound to their case. Drafts purge
    after 14 days. Audit log without patient details.
  - `endoreport-pdf.js`: jsPDF A4 report, hospital header, findings with figures, appendix, signature block, draft and
    validation notices on every page, file name without patient details, share sheet.
  - `endoreport.js`, `endoreport.css`: the screens (hub, new case, live capture, finding editor, review, preview, sign,
    amendment, settings).
- **Server:** `functions/api/ai/_endoscopy-report.js` (payload check, identifier screen, prompt, reply sanitiser that
  drops unknown IDs, invented numbers, unrecorded findings, flipped negation, figure mentions and sign-off claims);
  route branch in `functions/api/ai/[[path]].js`; meter `endo_report` (40 a day) in `functions/_ai_usage.js`.
- **Safety rules in code:** no voice signing; automatic photo links are proposals; no automatic photo choice without
  measured speech timing (the clinician picks from recent views instead); patient re-check after leaving the app or
  after a crash; signing needs the app lock (`SMD_APPLOCK.confirmIdentity`), a ticked patient confirmation and a preview
  of the current revision; signed reports are frozen and change only by amendment; MaiK text is a suggestion the
  clinician copies in.
- **Tests:** `test/endoreport-model.test.mjs`, `test/endoreport-sync.test.mjs`, `test/endoreport-server.test.mjs`,
  `test/endoreport-wiring.test.mjs`; browser replay `test/run-endoreport-ui.mjs` (CI job `endoreport-ui`): a synthetic
  tower on a canvas stands in for the camera.
- **Not in this build (draft PR):** the native capture plugin (`local-plugins/capacitor-endo-capture`), Whisper speech
  timing, AirPods and headset routing, external microphone choice, local-network permission text. All need the owner's
  Mac to compile and a phone to test.

## Capture screen (2026-12-18, PR #3129)
- Phone camera: the monitor is found by itself (`findScreen` in `endoreport-sync.js`, driven by `detectTick` in `endoreport.js`): three matching sightings lock it, then it keeps tracking every 1.5 s. Only the screen area is kept in the 30 s buffer. "Adjust screen" sets corners by hand, "Use the whole picture" stops the search, "Find the screen again" restarts it.
- `findScreen` floods the room in from the frame edge and keeps what it cannot reach (black panel plus picture). The old version took the bright picture's diagonal extremes, a square INSIDE the round endoscope image, which cut its edges off. Dark room fallback: a box around the whole picture, never inside it.
- On-camera: REC badge, one instruction line (where to point, hold still, recording the monitor screen only, or the one picture problem after 1.5 s), outline with the room dimmed, big round shutter.
- Dictation: Whisper writes the report (more accurate on medical words, takes the endoscopy vocabulary prompt). Apple live recognition only when a build has no Whisper.

## erp8 report integrity

The store rejects writes over signed cases. Signing uses a separate snapshot and checks that each retained photo can be decrypted. The original signed case stays unchanged during amendment. The new draft and independently encrypted photos commit together with fresh keys. PDF creation stops if a figure cannot be loaded or embedded.

Speech parsing preserves decimal measurements. Frame selection requests review for unreliable timing and quality. Pending captures are discarded when the source or case changes. See the validation document for replay counts, test commands and limits.

## ERP9 dictation and matching

The parser accepts mixed spoken and numeric decimal parts. Invalid times, unsupported views and multiple findings at one speech onset require manual matching. A lost feed clears buffered frames and starts a new clock epoch. Native input selection and saved calibration are device-specific. The iOS bridge rejects a missing selected device. The Android plugin does not offer native external input.
