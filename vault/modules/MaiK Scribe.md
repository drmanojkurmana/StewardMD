# MaiK Scribe (ambient OPD scribe)

Ambient doctor-patient consultation capture inside **OPD Queue > patient > Assessment**. On-device
Whisper only; consultation audio never leaves the phone.

## Flags
- `smd_opd_maik` — advisory-reasoning kill switch. localStorage ONLY, not in `queue-flags.js` DEFS.
  On by default; off via `localStorage.setItem("smd_opd_maik","off")`.
- `smd_opd_emr` / `smd_opd_emr_write` — gate the EMR overlay and its save buttons.
- `smd_whisper_clinical_dictation`, `smd_voice_tiers`, `smd_voice_tier` — on-device engine + tier.
- 2026-12-16 sheet redesign (voice.js `openDialog`): one mic, a quiet language button, one main button. No Fast/Clinical,
  no Base/Pro/Ultimate, no remove-model row, no debug line (it is in the sheet's `data-sv` and the console).
  `smd_voice_tier_mode` ("manual" = obey `smd_voice_tier`; else automatic by device RAM, cached in
  `smd_voice_tier_auto`); `smd_scribe_lang` (default "en"); `smd_voice_autodl="0"` stops the background download;
  `smd_scribe_flush="1"` turns on continuous decode in the sheet (DEFAULT OFF, unproven on a device). The wait for a
  transcript grows with the recording (`decodeWaitMs`) and never cancels it. Auto language now decodes as "auto" when it
  falls back to the multilingual model (native-bridge `fallbackLanguage`). Layout harness: `test/run-maik-scribe-sheet-ui.mjs`.
  Owner same day: "Give model selection option too on other side opposite to english": a quiet model button sits
  opposite the language button (iOS only, like Settings), Automatic / Standard / Best, saved with the same keys as
  Settings; it reads "Auto · Best" / "Auto · Standard" when automatic.
- `smd_scribe_live` — DEFAULT ON, localStorage only. Live-draft cadence (refineEveryChunks 2 instead
  of 8, plus an idle-speech-triggered refine); OFF restores the original ~2 min cadence byte-identically.
  Cost-guarded independently via `smd_scribe_live_mingap_ms` (default 45000) — see `gatedRefine`.
- `smd_speech_ondevice` (DEFAULT ON since 2026-10-01, owner; "0" = off, Edge A1.2): Fast dictation requests the OS on-device recognizer
  (Android `createOnDeviceSpeechRecognizer` on 12+, iOS `requiresOnDeviceRecognition`); noCloud callers
  require it. With the flag ON the caller's language reaches the recognizer ("hi" -> hi-IN, "te" -> te-IN,
  "en"/"auto" -> the device's; before 2026-10-02 it was always `navigator.language`), and the OPD field
  strip names the engine. **With the kill switch "0":** "Fast · on-device STT" / engine "On-device" is a claim the
  OS recognizers do not guarantee (they may send audio to Apple/Google). See [[Flags]], [[StewardMD Edge]].
- `smd_scribe_reported_gate` — DEFAULT ON, localStorage only ("0" = off). `voice-ambient.js reduce()`
  pulls out clauses that report a reading ("my BP was 150/90", "sugar at home was 300", "BP was 80/50
  before fluids") and merges them as speaker "patient", so they never fill objective vitals. Plain
  dictation with no such clause takes the old code path unchanged. Third person ("his BP is 130/80")
  is not treated as reported. Test: `test/voice-ambient-reported.test.mjs` (2026-10-01, Edge sprint).
- `smd_scribe_feedback` — DEFAULT ON, localStorage only. Correction-feedback ring buffer (see below).
- `smd_scribe_consent` — DEFAULT ON, localStorage only. Per-visit recording consent gate.
- `smd_scribe_clinical` — DEFAULT ON, localStorage only. Wires the clinical modules into the OPD
  scribe: drug-name corrections, structured medicines to the prescription pad, ICD candidates on an
  accepted diagnosis, the medicine safety check, speaker labelling and the specialty picker. OFF
  restores the pre-2026-09-19 behaviour.
- `smd_scribe_review` / `smd_scribe_banner` — DEFAULT ON, localStorage only. The post-consult review
  panel and the persistent recording indicator. Added after the 2026-09-19 audit found both rendering
  unconditionally, so a doctor who wants the previous screen back has a way to get it. OFF restores it
  exactly. `smd_scribe_consent` is deliberately NOT part of this: consent stays.
- `smd_scribe_offline_draft` — DEFAULT ON, localStorage only. No network means the note is drafted by
  the on-device engine and badged "Drafted on this phone" instead of failing.
- `smd_voice_lang_probe` — **DEFAULT OFF** (was ON; flipped 2026-09-20 by the owner's real-iPhone
  report). Auto mode probes the first window on the multilingual weights and routes by what it read,
  instead of opening on the Telugu specialist and staying there. OFF restores the pre-branch capture
  path exactly. Why off: Auto's normal route IS the Telugu specialist, so the probe makes the start
  of every consult pay a SECOND 252MB model load — and on a phone that does not already hold the
  multilingual weights that is a download, not a swap. `localStorage.setItem("smd_voice_lang_probe","1")`.
- `smd_voice_continuous` — DEFAULT OFF, needs a device. Native `flushTranscribe` transcribes without
  stopping the mic, so no audio is lost at a chunk seam. Inert on any binary built before it.
- `smd_voice_one` — DEFAULT ON (2026-12-26), "0" = off. One model, `one-small-q8_0` (`ggml-one-small-1-q8_0.bin`, 264.5 MB), for Auto,
  Hindi, Telugu, Tamil and Kannada, always decoded with `en`. English picked by hand keeps `small-med2` / `turbo-med2`, which hear
  English better. A phone uses it only once the file is there (`oneModelReady`); until then every language keeps its old route.
  Download: by the Scribe sheet, or 15 s after a consultation ends (`prepareOneModel`), only when the phone says it is on Wi-Fi. iPhones and
  iPads never say, so there the sheet points to Settings, Voice models instead (a native Wi-Fi check needs a new build).
  - Measured on practice recordings as INSTALLED apps run it (30 s window, 15 s pieces), words wrong, against the live models:
    Telugu 26.4 (35.9), Hindi 18.1 (17.2), Tamil 45.6 (95), Kannada 44.9 (115), English 16.1 (11.3, so English keeps its own).
    The sealed exam (19.7%) was run on an earlier blend, not on this file.
  - That earlier blend wrote Tamil and Kannada in Telugu letters: test every language (`docs/takn_test.py` on the SSD) after any blend.
  - Cutting at pauses (new builds only): `PauseCut.java` and `PauseCut.swift` must stay the same rule. A cut comes at once at a pause
    of .72 s after 5 s of sound, else at 15 s at the longest pause, else at the quietest moment. `voice-ambient.js` asks once a
    second (`flushAtPause`). Older builds keep the 15 s windows.
  - Trap: the loudness limit must stay below the speech. With steady noise or talk without gaps an earlier version put it
    above the speech and dropped the whole piece (`steady` case in `test/whisper-pause-cut.test.mjs`).
- `smd_voice_hi_model` — DEFAULT OFF. Hindi specialist route. FAILS CLOSED: the weights are not
  published, so `native-bridge.js` carries an empty sha256 placeholder. Publish the file, record the
  real sha256 and byte size, rebuild natively, and only then turn this on.
- `smd_voice_prompt_multi` — DEFAULT OFF, unmeasured. A Latin-script drug-name primer for non-English
  decoding. An English primer was measured to suppress Telugu, which is why this is off.
- `smd_ward_scribe` / `smd_discharge_scribe` — DEFAULT OFF, both need a device and a real record.
  The same engine inside the ward round note (`ward.js`) and a discharge summary section
  (`discharge.js`). Accept-per-note, append-only, never overwrites.
- Server: `SCRIBE_MODEL`, `SCRIBE_CAPS` (Pro-only + time caps), `SCRIBE_SEC_DAY` / `SCRIBE_SEC_WEEK`.
- Server quota (2026-12-12, audit 01-ai P0, ships ON): Scribe refines (`opd-scribe`/`assessment`/
  `translate`) and MaiK Ask turns (`maik-ask-next`/`maik-ask-extract`) draw on their own daily
  counter (`u.scribe`, `_usage.js` type `"scribe"`, env `SCRIBE_DAILY` default 60 for Pro/verified,
  `SCRIBE_DAILY_OTHER` default 15 otherwise, enforced only under `MAIK_ENFORCE_CAPS=1` like every
  per-user cap). OCR/image extraction stays on `ocrDaily` (10). Routing: `isScribeDailyKind` in
  `functions/_ai_usage.js`. Tests: `test/scribe-daily-quota.test.mjs`.

## Key files
- `opd-emr.js` — Scribe UI (`oe-vc-*`), `startVoice`/`stopVoice`, `doRefine` (LLM pass), `_applyRefine`
  (folds into EMR), `scribeAccept*` (doctor-confirm gate).
  - Live draft cadence + cost guard: `scribeLiveOn`, `_liveRefineGate` (pure), `gatedRefine`,
    `maybeIdleRefine` (the "doctor paused speaking" trigger, driven off `onTranscript` growth stalling
    — there is no VAD/silence callback from voice-ambient.js, so this is a client-side heuristic).
  - Post-consult review panel (item 14): `_buildReviewRows` (pure — reads the optional `sources` /
    `ungrounded(Fields)` grounding signal off the opd-scribe extract, see Task 6 in
    `functions/api/ai/_opd-scribe.js`), `reviewPanel`/`reviewRow`, `scribeReview*` actions.
  - Correction feedback log (item 15): `_feedbackPush` (pure ring buffer), `logScribeFeedback`,
    localStorage key `smd_scribe_feedback_log` (cap 200) — field key + accepted/edited/rejected +
    language + timestamp ONLY, never transcript/audio/PHI. Accessor: `window.SMD_SCRIBE_FEEDBACK`.
  - Recording consent + persistent indicator (item 18): `_consentReducer`/`_consentStatus` (pure state
    machine, keyed per visit — `episodeId`/`visitId`/`ticketId`/mrn fallback chain), `askScribeConsent`,
    localStorage key `smd_scribe_consent_visits`; `recordingBanner` (sticky, every tab, not just
    Assessment's orb) with its own elapsed timer (`#oeRecTimer`, ticked by the existing `tickElapsed`).
- **Telugu text limit (2026-12-23):** whisper.cpp stops at `n_text_ctx/2 - 4` pieces per block (220), about 8 s of Telugu.
  `scripts/raise-whisper-text-limit.py` stores 896 instead of 448 in the model file, so no engine change is needed.
  Weights: half vasista22/whisper-telugu-small, half that model trained further on Telugu speech (CC BY 4.0 sets from
  `astaxmjyorewa/indic-asr-ccby`: indicvoices, kathbath, respin). Realistic 15 s blocks: 56.4% to 27.6% wrong words;
  FLEURS single sentences 38.4% to 23.4% (iPhone settings). Do not give this file a long starting word list.
  Upload the file BEFORE shipping the pin. Test: `test/whisper-telugu-update.test.mjs`.
- **Short listening window (plugin, 2026-12-23):** Whisper listens to 30 s even for a 5 s sentence. A model TRAINED for it
  can set `windowPad` (extra 20 ms steps past the speech, 64 or 160) in `WHISPER_MODELS` (`native-bridge.js`); both
  phones then set `audio_ctx`, rounded up to 256. Never set it on an untrained model: it repeats or drops words.
  Used by the two medical English models below. Test: `test/whisper-short-window.test.mjs`.
- **Medical English models (2026-12-23):** English only routes to `small-med2-q8_0` (Android, smaller iPhones) or
  `large-v3-turbo-med2-q5_0` (iPhones with 7 GB or more). Auto and the probe keep the multilingual files. Until the
  new file is on the phone, `standIn` / `small-q8_0` is used. Off switch: `smd_voice_en_med` = "0". Mac exam, medical wrong
  words: small 9.4% to 6.5% (iPhone), 10.9% to 6.8% (Android); Turbo 5.0%. Test: `test/voice-english-medical.test.mjs`.
  2026-12-24: small is now `med2`, level with `med1` (6.6%, 6.7%) but writes nothing on 12 of 12 silent clips (needs PR 3245's native build). Turbo is `med2` too: 5.0% wrong words, drug names clearly wrong 13.1%, silent the same way.
- **Hindi model (2026-12-24):** `hindi-small-q8_0` = `ggml-hindi-small-mix1-q8_0.bin`, trained on Hindi mixed with English medical
  words. Every tier; English words come out in English letters. Off switch: `smd_voice_hi_model` = "0". Mac, Android settings, 320 real
  clinic clips scored by sound: wrong words 75.2% to 22.6%, numbers found 49 to 297 of 369. It wrote English that was not said in 3 of 320.
  Test: `test/voice-hindi-route.test.mjs`.
  No model uses it yet. Test: `test/whisper-short-window.test.mjs`.
- **Android retries (2026-12-23):** whisper.cpp decodes a block again (up to 5 times) when the text looks repetitive, and normal
  Telugu often looks so to it: 51-86 s for a 8-12 s block on a Pixel 9. `whisper_jni.cpp` sets `entropy_thold` 1.8 and one retry
  (`temperature_inc` 0.6). Do not remove the last retry: on noise the model then writes long made-up text. Needs a native build.
  Test: `test/whisper-android-retry.test.mjs`.
- **Drug-name fixer, words that are not one drug (2026-12-23):** classes/diseases/tests are in `scribe-drugfix.js` STOP list so "PCV 38%"/"beta blocker" are not replaced by one drug. Test: `test/scribe-drugfix-not-drugs.test.mjs`.
- `voice-ambient.js` — `SMD_AMBIENT.start`, 15s rolling chunks, `detectScript` Auto re-routing.
- `voice.js` — `SMD_VOICE.listen`, `whisperModel()` tier/language model routing, `isGarbled` guard.
  `cutRepeats` keeps a phrase the model repeats over and over once (2 to 8 words 4+ times, or one word 6+ times);
  phrases with a digit are never cut, because "1 1 1 1" can be a dose.
- `functions/api/ai/_opd-scribe.js` — prompt + `sanitizeScribeOutput` (whitelist; strips Indic script
  from EMR fields, keeps `out.en` intact for the VoiceNote).
- `local-plugins/capacitor-whisper/ios/.../WhisperEngine.swift` — stop-to-transcribe, one
  `whisper_full()` per chunk.

## GOTCHA — decode language vs model (measured, 2026-08-23)

whisper.cpp treats `language:"auto"` as auto-DETECTION (`src/whisper.cpp:6833`). The Telugu
specialist (`telugu-small-q8_0`, from `vasista22/whisper-telugu-small`) is a SINGLE-LANGUAGE
fine-tune, so its detection head is unreliable and a wrong language token makes the decoder emit
**invalid UTF-8** byte-BPE fragments. iOS `String(cString:)` repairs each bad byte to U+FFFD, which
is the on-screen "wall of ◇?" bug.

Measured on the shipped q8_0 weights via `whisper-cli`, same clips, only the `-l` flag changed:

| model | audio | `-l auto` | `-l te` | `-l en` |
|---|---|---|---|---|
| telugu-small-q8_0 | Telugu | valid | **valid** | INVALID (U+FFFD) |
| telugu-small-q8_0 | English | INVALID (U+FFFD) | **valid** (Telugu-script transliteration) | valid |
| small-q8_0 (control) | Telugu | garbage Devanagari `नाको निन्नती…` | – | – |
| small-q8_0 (control) | English | perfect English | – | – |

Conclusions:
1. `auto` on the specialist is UNSTABLE — never use it. `SMD_VOICE.listen()` pins `auto -> te`
   whenever it resolves the specialist. Never pin `en` on the specialist (breaks Telugu).
2. The multilingual model genuinely does mangle Telugu, so Auto cannot simply switch models — the
   "open Auto on the specialist" decision stands.
3. The ggml conversion is NOT at fault: the hosted model's vocab is byte-identical to the known-good
   `small-q8_0` (50257 tokens, 0 diffs). Do not re-investigate the conversion script.

### Known remaining limitation
In **Auto** mode an English-only consult decodes on the specialist as English *transliterated into
Telugu script* (valid UTF-8, but not Latin). `detectScript()` then reads it as Telugu and keeps the
specialist for the rest of the session. The LLM `en` translation still recovers the meaning, but an
English-speaking clinic should tap **EN** rather than Auto. A proper fix would run a detection-only
pass on the multilingual weights for the first chunk, then route. Not done.

## GOTCHA — iOS decoded segment text PER SEGMENT (second, independent cause)

whisper.cpp emits byte-level BPE, so a multi-byte character can straddle a segment boundary.
MEASURED: `whisper_full_get_segment_text()` returned a segment starting with the bare continuation
byte `b9` where `e0 b0 b9` (హ) belongs — the `e0 b0` prefix sits at the end of the previous segment.
`WhisperEngine.swift` decoded EACH segment with `String(cString:)`, whose repairing behaviour turns
both halves into U+FFFD. This is why the very first Telugu letter was destroyed while the next one
survived. Fixed by accumulating raw bytes across all segments and decoding once.

**Android was already correct** (`whisper_jni.cpp` builds a `std::string`, one `NewStringUTF`) — that
is why the bug was iPhone-only. Keep the two in step.
Runnable proof: `xcrun swift local-plugins/capacitor-whisper/ios/segment-decode-check.swift`.
Reaching the device needs `build-www` -> `cap sync` -> native rebuild.

## GOTCHA — garbage in, confabulation out
`scribeExtractPrompt` instructs the LLM to "reconstruct the intended CLINICAL meaning" from garbled
ASR. With a U+FFFD transcript that means it INVENTS a plausible consultation, which `_applyRefine`
folds into EMR fields. `voice.js isGarbled()` now drops any chunk that is >=20% U+FFFD at the source
(the single choke point all Whisper consumers route through), so nothing downstream sees it.
A dropped chunk is silent (console warning only) — an empty VoiceNote is confusing but safe; an
invented history in the chart is not.

## Tests
`test/voice-telugu-decode.test.mjs` (this gotcha), `voice-lang-route`, `voice-tier-routing`,
`voice-ambient-scribe`, `opd-scribe-extract`, `opd-scribe-fixtures`, `scribe-english`,
`opd-scribe-ground-wire`, `voice-scribe-ground`, `ai-scribe-caps`, `run-scribe-ui.mjs` (CDP).
`test/opd-emr-scribe-ux.test.mjs` — items 12/14/15/18 (live-draft cadence gate, review-panel row
building, feedback ring buffer, consent state machine) + a few `_render` smoke checks for the new
recording banner / review panel markup.


## 2026-09-19 build (branch `worktree-scribe-18`)

Eighteen improvements landed together. New pure modules, each Node-tested and injected-dependency
style like `voice-scribe-ground.js`: `scribe-drugfix.js` (unambiguous drug-name correction only),
`scribe-rx.js` (dictated treatment to structured rows plus `toRegimen` for `SMD_RX.open`),
`scribe-icdsug.js`, `scribe-safety.js` (reuses `_analyzeRegimenSafety` + `INTERACTIONS`),
`scribe-speaker.js` (acoustic path dormant until capture supplies per-segment energy/pitch),
`scribe-templates.js` (`SMD_SCRIBETPL`: general, paediatrics, obgyn, surgery follow-up; since
2026-09-25 also orthopaedics, ophthalmology, ent, dermatology, psychiatry and dental, one per
[[Specialty Kits]] kit. Picking a kit chip in the OPD Specialty tab selects the matching template.
**The picker is ONE line since 2026-09-26** (`specialtyPicker()` renders `<select data-oe-inp="scribe-spec">`
plus a "Kit" button that opens the Specialty tab): the old grid of 20+ chips filled the first screen of
the consult and pushed the mic and the note below the fold (owner screenshot). Same templates, same
`smd_scribe_specialty:<author>` key, same `setScribeSpecialty`.
Each new template names only real `VOICE_MAP` keys and asks for what was said, never a grade,
classification or risk level that was not; `test/scribe-templates.test.mjs` enforces both).

Server (`_opd-scribe.js`): a `sources` map quoting the transcript sentence behind every field, plus
`verifySources` and `flagContradictions`, and prompt rules for negation and time. The review panel
never auto-accepts a field the recording does not support.

`verifySources`/`flagContradictions` now RUN in the handler (`attachGrounding`), and the response
carries `ungroundedFields` (+ `contradictions`, which no client reads yet). Grounding is
trustworthy-or-absent: if the reply was truncated, or the model cited fewer than
`GROUND_MIN_COVERAGE` (0.8) of the populated fields, BOTH `sources` and `ungroundedFields` are
withheld, because opd-emr.js reads a field missing from `sources` as "not found in the recording"
and an incomplete map would badge good fields as fabricated. `SCRIBE_GROUND="0"` disables the whole
signal (default on). The opd-scribe reply is generated under `SCRIBE_MAX_OUTPUT_TOKENS` (default
6000), not the 1100-token chat budget that was truncating the final refine, and `parseScribeJson`
keeps the completed fields when a reply is cut instead of returning null.

Quota: a scribe call charges `scribeChargeSec` (`functions/_ai_usage.js`) — `body.sec`, the seconds
of NEW audio since the caller's previous charged call, clamped to 300; absent, a per-kind floor
(`opd-scribe` 45, `assessment` 0, `translate` 15) that can only under-charge. **opd-emr.js does not
send `sec` yet** — see `vault/Roadmap.md`. The negation and time rules are ported
into `maik-local.js` `SCRIBE_SYS`; the `sources` map is NOT ported (the rolling-window merge there
has no equivalent) — that is the open follow-up for on-device drafts.

STILL UNMEASURED: there is still no word-error-rate or clinical-entity benchmark. `voice-benchmark/`
holds a harness and a 500-line synthetic corpus that has never been run on real consult audio. Until
it is, none of the above can be shown to have improved accuracy — only that the pipeline lost less
and guarded more. Run it before enabling the device-gated flags.

i18n: the 24 new ward and discharge scribe strings are registered in the EN catalog and listed in
`docs/wardsynq/i18n-english-fallbacks.json` for all 8 languages. They show English until the
translation pipeline runs over them.


## 2026-09-19 audit and the fixes it forced

A performance and safety audit of the branch above found the work was NOT zero-loss. What it caught,
and what was done, all of it measured rather than argued:

1. **A symptom was being deleted from the note.** `scribe-drugfix` rewrote "no vomiting" to
   "no Ondansetron": "vomiting" is 2 edits from the brand "Vomikind", which resolves unambiguously to
   Ondansetron, so the ambiguity guard never fired. Indian brands are coined from the conditions they
   treat, so this class of collision is structural, not a one-off. Fixed two ways: clinical words are
   never candidates, and an INEXACT match is now accepted only inside a prescribing sentence (a form
   word before, or a dose, unit or frequency after). An exact hit in the app's own table still stands
   alone. Regression test uses the exact failing sentence.
2. **The corrector was 2.8 s of blocking work per refine** on a long consult (O(words x vocabulary),
   vocabulary rebuilt per call). Now cached by list identity, length-bucketed, and memoised across
   refines: 8.3x faster at 15000 words, and proven identical on 160 random transcripts.
3. **The scribe exhausted its own quota and killed the recording.** A flat 120 s per call was
   calibrated to the old 120 s cadence; at the new cadence a 10 minute consult charged 1680 s of an
   1800 s daily cap. Now metered on audio captured (`scribeChargeSec` + the client's `sec` delta):
   10 minutes bills about 600 s, the same as before the cadence changed.
4. **A truncated reply used to lose the ENTIRE extraction** (the loose JSON parser needed a matching
   closing brace), most likely on the authoritative final refine. `parseScribeJson` now salvages every
   completed field, and the output budget was raised so the sources map does not cause the truncation.
5. **Two refines could overlap** at the new cadence and a slower older one could overwrite a newer
   result. Now sequenced; stale results are discarded.
6. **A slow connection counted as offline**, starting a full on-device generation every refine. Now
   only a genuine connectivity failure, and only on a doctor-initiated finish.
7. **A client bug was caught as a network error** and hidden behind that same fallback. The handler
   now sees only transport failures; a code error is logged and surfaced.
8. **The Auto probe threw away the first 4 seconds** of a non-English consult and forced a second
   252 MB model load. Now 1.5 s, and remembered per visit so a restart re-probes nothing.
9. Also: the ward screen closing mid-recording left the mic on; the consent store grew without bound
   and re-prompted clinic patients every time; `smd_scribe_live` read localStorage every second with
   the flag OFF; `smd_scribe_feedback` OFF still wrote review state.

The audit's own caveat stands: the 5-10x low-end-Android multiplier behind item 2 is an estimate from
a Mac baseline, not a device measurement. Confirm on hardware.

## 2026-09-20 — the cloud refine became incremental (`smd_scribe_delta`, **DEFAULT OFF**)

Every refine used to resend the WHOLE growing transcript, so a consult's INPUT cost grew with the
SQUARE of its length. A BACKGROUND refine now sends only the speech since the last call whose result
was actually applied, plus the draft so far (bounded by the field list, not by consult length).

**The FINAL refine (Pause/Stop) is deliberately unchanged**: whole transcript, no prior draft, a fresh
authoritative extraction. That is the safety net that makes the delta path acceptable — do not
"optimise" it.

**DEFAULT OFF since 2026-09-20.** The client half shipped without the SERVER half being deployed:
origin/main's worker has no `delta`/`priorDraft` branch, so against the live API a delta is just a
45-second fragment with no context and each background refine fills a handful of fields instead of
the note. That is what the owner saw as "autofill into the OPD Assessment form is broken".
`localStorage.setItem("smd_scribe_delta","on")` turns it on — do that only once the worker carrying
`mergeScribeDraft` is live.

Wire (`/api/ai/extract`, kind `opd-scribe`):
- FULL (unchanged): `{ transcript: <whole>, sec, specialtyPrompt? }` -> `{ en, emrFields, sources?,
  ungroundedFields?, suggestions, … }`.
- DELTA: `{ transcript: <new speech only>, delta: 1, priorDraft: { emrFields }, sec, specialtyPrompt? }`
  -> the same shape plus `delta: true`, where `emrFields` is the WHOLE merged draft, `en` is the
  translation of the NEW speech only, and grounding (`sources`/`ungroundedFields`) is WITHHELD — a
  citation map covering only the new speech would make opd-emr.js badge every earlier field
  "not found in the recording".

Key code:
- `functions/api/ai/_opd-scribe.js` — `scribeExtractPrompt(t, {priorDraft})` (delta prompt; no
  priorDraft is byte-identical to before) and the pure `mergeScribeDraft(prev, next, {contradictions})`.
- `functions/api/ai/[[path]].js` — the delta branch; `priorDraft` is REQUEST-BODY input so it goes
  through `sanitizeScribeOutput` (whitelist + 2000-char cap) before it reaches a prompt.
- `opd-emr.js` — `scribeDeltaOn`, `_deltaPlan`/`_deltaPrep` (what to send), `_enAccum` (`en`
  accumulates across deltas; a full pass still replaces it), `_draftAccum` (`st.scribeDraft`),
  `_sentUpTo`/`_sentCovered` (advanced ONLY when a result is applied).

Merge rules (a port of `maik-local.js` `scribeMerge`/`mergeText`, duplicated on purpose so the two
engines agree; maik-local is a browser IIFE the Worker cannot import): absent/blank key = "nothing new"
(never a clear); narrative fields ACCUMULATE with token-containment dedupe (so a delta can never
shorten one); `Yes` -> `No` only when `flagContradictions` over the NEW speech shows it is really
negated (a `xDetails` hit flips its `x` sibling); ddx/investigations unioned; latest provisionalDx wins.

MEASURED (`node test/bench/scribe-delta-bench.mjs`, 700 transcript chars/min, a refine every 45 s):
transcript characters sent per consult 14,525 -> 6,650 (5 min), 54,775 -> 13,825 (10 min),
159,000 -> 21,650 (20 min, with today's 8000-char client cap). As a share of the WHOLE prompt the
saving is smaller — 2% / 15% / 27% — because the ~5,200-char instruction preamble is resent on every
call in both modes. That preamble is now the dominant input cost and is the next lever.

Known, accepted: a sentence split across a delta boundary is seen only in its second half by the LIVE
draft (no overlap is sent); the final full pass reads it whole. The deterministic VITALS run is no
longer affected by that seam — `applyScribeResult` re-extracts over the ACCUMULATED
`st.voiceTranscriptEn`, not over the one delta's `en`, so "BP is 140" / "by 90" arriving in two
replies still fills BP (test/opd-emr-scribe-live.test.mjs). `SMD_AI.extract` still slices the
transcript to 8000 chars, so the FINAL refine of a consult longer than ~11 minutes sees only its first
8000 characters — that is pre-existing (reasoning.js) and unchanged here, but it is now the biggest
remaining loss in the path. Tests: `test/opd-scribe-delta.test.mjs`, `test/opd-emr-scribe-delta.test.mjs`.

## 2026-09-20 — the owner's iPhone report, and what actually broke

Three symptoms off one device: autofill into the Assessment form broken, no live transcription while
speaking, no live English translation. Two defaults flipped and two real bugs fixed; both flags still
work when switched on and both keep their tests (opted in).

1. **`smd_scribe_delta` -> OFF** (above). The client wire shipped ahead of the worker. Autofill.
2. **`smd_voice_lang_probe` -> OFF** (above). A second 252MB model load at the start of every Auto
   consult. Live transcription. NOT reproducible in Node — the cost is the model load itself, which
   only exists on a device; the code path is correct, it is the price that is wrong.
3. **The authoritative final refine could be silently skipped.** `doRefine`'s dedupe guard compared
   against the last send of ANY kind, so a Pause/Stop whose transcript had not grown since the previous
   background refine returned without calling the server. That is the COMMON case, not a corner: the
   idle-refine (`LIVE_IDLE_MS`, 4 s of silence) fires exactly when the doctor stops talking, and the
   last 15 s capture window before the Stop tap is usually that same silence. Harmless while every
   refine was a full pass — with `smd_scribe_delta` on it meant no pass EVER read the consult whole.
   Fixed with `_lastFullRefined` + the pure `_dedupeSkip(transcript, isFinal, lastSent, lastFull)`: a
   background tick still dedupes against the last send, a final only against the last FULL pass.
4. **A probe window that ERRORED never set `probeDone`**, so the next window probed again — and again
   — on weights that were failing to load, until the 2-strike clinical breaker dropped the whole
   consult to device STT. `onChunkError` now closes the probe whatever its outcome.

### Autofill completeness (the owner's bar: "EVERY DETAIL ... MUST BE AUTOFILLED")
- `EMR_FIELD_KEYS` grew from 64 to 107 keys and every one of them now has a `VOICE_MAP` target
  (asserted in test/opd-emr-scribe-live.test.mjs, both directions). What was added: `genCondition`,
  the personal-history selects (`maritalStatus`, `childrenCount`, `consanguinity`, `appetite`,
  `bowels`, `micturition` + details), `priorInvestigations`, `familyPsych`/`familyOther`, the
  menstrual/obstetric text fields (`menstrualHistory`, `menstrualDetails`, `obstetricHistory`,
  `pregnancyComplications`, `contraception`, `lactating`, `dysmenorrhoea`, `breastFeeding`,
  `feedingDuration`), the dictated examination fields (`cranialNerves`, `motorSystem`,
  `sensorySystem`, `reflexes`, `plantars`, `gait`, `speech`, `cerebellar`, `jvp`, `skin`, `entExam`,
  `musculoskeletal`, `breastExam`, `teethExam`, `headNeckExam`, `genitalExam`, `perinealExam`,
  `perRectalExam`, `hernialOrifices` + details), and `differentialDx` / `referral` / `lifestyleAdvice`.
- **`<select>` fields used to silently blank.** `putVoiceDom` assigns `el.value`, and a browser drops
  a value no `<option>` carries — so "vegetarian" for Diet, or "sick" for General condition, filled
  NOTHING even though the extractor had said the right thing. `_snapOption` now maps a spoken value
  onto a real option (exact, then a UNIQUE prefix/whole-word match: "Sick" -> "Sick / Poor"). No match
  or two matches = the field stays empty. Never a guess.
- **Deliberately NOT mapped**, with the reason: the obstetric counts, ages and dates
  (`no_of_abortions`, `children_living`, `children_died`, `age_menarche`, `age_menopause`,
  `age_marriage`, `first_delivery_age`, `last_delivery_age`, `LCB`, `IUD`, `still_birth`,
  `neonatal_death`, `molar_pregnancy`, `sterilization`) and the pre-admission dates/hospital — a
  mis-heard number in an obstetric count is a clinical error and the model has no way to say it is
  unsure; `informany_attendant` / `informant_relation` — a person's name, mis-attribution is worse
  than blank; `BMI` / `bsa` — computed from height and weight, never extracted; `waist_cm` /
  `muac_cm` — these need regexes in `voice-vitals.js`, which was outside this session's ownership.

## 2026-09-21 — merged to main, and still NOT device-verified

PR **#1153** (the 18 improvements + the autofill regression fix) and PR **#1173** (a CI-only test
fix) are merged to `main`. The OTA candidate is staged by CI. Going live is the owner pressing
**Push to devices** in `stewardmd.in/admin` → App updates; nothing reaches a phone until then.

**Nothing in this module has ever run on a physical device.** This session could not build one:
Xcode and Google Chrome are both absent from `/Applications` and the Mac is at 99.5% disk (1.2 GB
free of 244 GB), so there is no `xcodebuild`, no `devicectl`, and no headless Chrome for the CDP
harness that `CLAUDE.md` requires for UI claims. The owner declined disk cleanup and chose the OTA
route. Every claim about this module rests on Node tests alone.

**Unverified and load-bearing for the OTA route:** it was never confirmed that the app installed on
the owner's iPhone can receive OTA at all. This note says devices need a native rebuild since
2026-08-24 to carry the updater plugin, and both native `autoUpdate` and JS `isAuto()` default to
off, so the update also needs an explicit tap on the phone. The iPhone dropped off USB before
`ios_webkit_debug_proxy` could be attached to check. If the installed build predates the plugin
re-link, OTA cannot deliver this fix and a native rebuild is the only path — which needs Xcode and
disk space.

### A main-branch bug found while merging (not caused by this branch)
`home.js:7058` read the engine through a bare global inside a try/catch:
`window.SMD_MAIK_ENGINE && SMD_MAIK_ENGINE.effective ? SMD_MAIK_ENGINE.effective() : null`.
Where `SMD_MAIK_ENGINE` is not also an implicit global the bare reference throws, the catch swallows
it, `_eff` stays null, and the next line sends the question to `maikRunResearch` — the cloud path —
even though the doctor selected an on-device engine. That violates the hard Local AI policy, and it
was live on `main`: `test/maik-router-scope.test.mjs` was red at `origin/main`, the test having been
written for this exact regression. It entered with `91006578d` (2026-09-21, "Research mode
on-device"). Fixed by qualifying all three references with `window.`.

### CI gotcha this session paid for
`test/opd-emr-scribe-live.test.mjs` unrefs every timer so the real modules' polling intervals cannot
hold the process open, then built its own `await` on that same patched global. With no unref'd timer
left to keep the loop alive, node can resolve the event loop while the promise is still pending, and
the parent test is cancelled along with every later test in the file (`cancelledByParent`,
"Promise resolution is still pending but the event loop has already resolved"). It passed locally
every run and only failed on CI. A test that patches the global timer must build its own ticks on
the captured real `setTimeout`.

## 2026-09-26: the cloud fallback has its own credit (`STT_FALLBACK_CREDITS_ON`, default ON)
Dictation on the phone (Whisper / native STT / Web Speech) stays free and unlimited. The cloud
recorder fallback in `voice.js` (MediaRecorder -> `/api/ai/transcribe`) is charged per second of
audio (Rs 0.02/s, so about Rs 6 for 5 minutes) against a monthly wallet: Free Rs 10, Pro accounts
Rs 50, Clinician / Clinician Pro Rs 100 (`functions/_stt_fallback.js`). Checked before the model call,
spent only on success. Charged seconds = max(client `durationMs`, audio bytes / 16,000): the byte
floor stops a client shrinking its charge. Exhausted = 402 `stt-fallback-exhausted`, which
`reasoning.js` keeps distinct from the Pro-upsell 402 and `voice.js` / `opd-emr.js` explain in one
sentence. Owners exempt. Tests: `test/stt-fallback*.test.mjs`, `test/run-stt-fallback-ui.mjs`.

- **No general word hint for the small medical English model (2026-12-25):** `noHint` in `WHISPER_MODELS`. It learned those words, and sending them cost about 10% of the time of every block. Exam without the hint: Android words 6.8% (6.7%), medicines clearly wrong 17.5% (17.7%); iPhone 6.3% (6.6%) and 16.5% (16.3%). Stand-in models still get the hint, and so does any screen that passes its own.
- **Brand names for misheard medicines (2026-12-24):** `scribe-drugsuggest.js`, shown as "Check these drug names" after Stop. A word is
  looked at only when it is not ordinary English (`data/scribe/ordinary-words.json`, words from the app's own text), not a known
  medicine, and the text around it is prescribing. Names come from the drug database already downloaded to the phone
  (`SMD_OFFLINEDB.query`); without that download nothing is shown. Suggest only: a pick changes the text sent for drafting, never the
  recording. Off with `smd_scribe_clinical` = "off". Tests: `test/scribe-drugsuggest.test.mjs`, `test/opd-emr-scribe-clinical.test.mjs`.
- **English medical words in English letters (owner 2026-12-24):** `voice-med-english.js` turns "బ్లడ్" into "blood" and "ஹார்ட்டுக்கு"
  into "heartக்கு" in finished on-device Telugu and Tamil speech (`dropGarbled` in `voice.js`). A list of medical words written by
  hand, so everyday words stay. Training a model to do this made it less accurate; converting afterwards costs nothing. Off switch:
  `smd_voice_med_english` = "0". Test: `test/voice-med-english.test.mjs`.

## Mai-Voice V2 Live (2026-12-30)
A second live dictation model beside Mai-Voice Mini, for English, Hindi, Telugu, Tamil and Kannada in one file. Nothing changes until a
doctor picks it (Settings > Voice models, the Scribe sheet, MaiK's mic, the OPD voice model list).
- **Model:** SraVaani-1.0-live (ARTPARK, IISc; MIT), trained further by us, 4-bit, 259 MB in 19 parts plus an index at
  `models.stewardmd.in/voice/mai-voice-v2-live-v1/`. Upload: `scripts/host-mai-voice-v2-live.sh`. Each part is checked by SHA-256 and saved in IndexedDB.
- **Engine:** `mai-voice-v2-live.js`, our own WebGPU code. onnxruntime-web was tried first: on the processor it was too slow, on the graphics
  chip iOS closed the page at 2,048 MB. Do not go back to it without measuring memory on a phone.
- **Switch:** `smd_mai_voice_mini_use` holds "1" (Mini), "v2" (V2 Live) or "0", so only one is on. `SMD_VOICE.live` lists both, `livePick()` is the one in use.
- **Shown only on 8 GB iPhones** (`autoTier() === "ultimate"`) with WebGPU. Smaller iPhones and Android are NOT tested. Widen it in `v2Api()` in
  `voice.js` after a measured run on such a phone.
- **If iOS closes the app for memory while it listens**, `smd_mai_voice_v2_live_busy` stays set, and the next launch turns the model off and says so.
- **Measured inside the app on an iPhone 15 Pro (iOS 27.3), recorded clips fed in place of the microphone:** 10 of 10 clips gave the same text as the Mac;
  5 minutes of live dictation with no error, longest gap between updates 2.5 s.
- **Memory, same phone, one reading 40 s into dictation:** page 751 to 828 MB, against 436 to 525 MB without the model. With the graphics process it adds about 350 to 400 MB.
  Measure signed in or with `smd_ob3d` = "0": the signed-out 3D welcome adds about 750 MB (it made the first readings, up to 1,551 MB, too high).
- **Words wrong per 100 on our 725 practice clips, live path (letters in brackets):** English 14.4 (8.7), Hindi 14.5 (6.4), Telugu 29.8 (11.3),
  Tamil 33.0 (11.2), Kannada 36.0 (12.4). It writes numbers as words and adds no punctuation, so doses must be read back by the doctor.
- Not tested: a real microphone in a clinic, dictated doses. Tests: `test/mai-voice-v2-live.test.mjs`.

## Mai-Voice V2.2 (2027-01-02)
Updated weights on the same 19-part WebGPU engine (`mai-voice-v2-live.js`, display name `Mai-Voice V2.2`), published to `models.stewardmd.in/voice/mai-voice-v2.2-live-v1/` (IndexedDB `smd_mai_voice_v2_2_live_v1`, old V2.0 cache deleted after download finishes).
- **Source checkpoint:** `v22_final_soup.pt` (`0.55:0.65` V2.1 `soup6_final` + `0.45:0.35` V2.2 spontaneous `QAT=aq4` polish).
- **Official Race Test (same 725 clips, `[70,13]` live, `beam=4`, `lang` mask, `med_trie.json`):**
  - `q5` (`358 MB`): EN `13.52` (`12.85` ITN) | HI `14.47` | TE `27.63` | TA `30.56` | KN `33.64` | avg `23.963` | numbers `93/130` | bleed `0`.
  - `aq4` (`304 MB`, `v22_soupA.pt`): EN `13.40` (`12.74` ITN) | HI `14.31` | TE `27.78` | TA `31.09` | KN `33.77` | avg `24.070` (beats V2.1 `aq4` `24.164`) | numbers `93/130` | bleed `0`.
  - `q4s` (`278 MB`): EN `13.59` (`12.93` ITN) | HI `14.81` | TE `28.59` | TA `31.05` | KN `33.77` | avg `24.360` | numbers `93/130` | bleed `0`.
- **All modules:** `SMD_VOICE.listen()` and `SMD_AMBIENT.start()` already route MaiK Ask, MaiK Scribe sheet, OPD EMR, Ward, Discharge, CliniX, Code Blue, PG Log, Prescription, Clinical Reasoning, Specialty Kits, and Settings. `endoreport-voice.js` now also checks `SMD_VOICE.livePick()` first when a live model is picked and installed, with silent fallback to Whisper or Apple live if startup fails.
- **Same safety guards:** off until picked, 8 GB iPhone WebGPU guard unchanged, automatic shutoff if iOS closes the app for memory. Doctors must still check every dose.

## 2027-01-02: after the scribe
- **Evidence badges were wrong.** The server names evidence by scribe key (`cc`), the review panel by form field
  (`Chief_complaints_duration`), so with grounding on every correct line read "Not found in the recording".
  `_groundByField` translates once, in `_applyRefine`.
- **Telugu / Hindi evidence works.** `sanitizeScribeOutput` stripped native script from `sources` too, which emptied
  the quotes and switched the check off. Quotes now keep their script; EMR fields are still English only.
- The English translation is capped at 16000 characters, not 6000, so a vital spoken late is still extracted.
- Every form field now has a line in the WardSynQ note (`migrate-assessment.js FIELDS`); only 12 did.
- WardSynQ: each dictated medicine has **Order**, which opens Medications (tab id `meds`) searched and prefilled.
  The doctor still picks the product, sees the safety check and prescribes.
- NOT on wardsynq.com: a browser has no on-device Whisper and consult audio must not leave the device. Owner decision.
- Still no accuracy figure on real consults, and no physical-phone run of this change.
