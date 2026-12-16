# StewardMD Endoscopy Lab | Hands-free clinical reporting
Product and engineering plan · 16 December 2026 · iPhone first · proposed for a supervised pilot

## 1. Product decision

Let the endoscopist describe the view in ordinary English while looking at the existing clinical monitor. StewardMD keeps a short local history, selects a candidate photo when a finding is spoken, builds an editable English report, and shows exactly what needs confirmation. The clinician decides what the photograph shows and signs the report.

Offer two clearly separate choices in Endoscopy Lab, **Practice** and **Clinical reporting**. Keep simulated cases out of the clinical record. Start with diagnostic upper GI endoscopy (OGD), then colonoscopy. Broad equipment coverage is the first objective. ERCP, EUS, bronchoscopy and other procedures need their own validated templates and image requirements.

**Constraints** — iPhone and existing machine first. At most one small active accessory if necessary, no room computer or dedicated server. English default. Prioritise Telugu and Hindi mixed with English next. Add other Indian languages only after testing with native-speaking clinicians. No dependence on internet for capturing images or dictation. Cloud MaiK is optional for drafting.

**Success from the doctor's perspective** — start one verified case, dictate without touching the phone, review the image strip, resolve exceptions and sign. A nurse can operate the controls. The phone stays outside the sterile field and never guides the procedure.

## 2. One workflow across machines

At first setup ask what the room already has. Save an approved room profile including processor and monitor models, firmware, output mode, crop, orientation, latency and last successful test. Recheck the profile at each case. Never promise digital compatibility from a brand name or a USB socket.

| Route | What connects | When to choose it | Main limitation |
|---|---|---|---|
| A. Screen camera | Rear iPhone camera facing existing monitor | Default for accessible displays, including older towers. ₹0 added electronics | Needs stable positioning, clear sightline and acceptable image quality |
| B. Existing local video | Machine or installed recorder already offers a documented feed to the iPhone on approved Wi-Fi | Best zero-additional-hardware digital route | A network port or DICOM export alone does not establish live streaming |
| C. Existing still export | Vendor-approved image export or existing endoscopy archive | Prefer original stills when available. Match them to voice bookmarks for review | May arrive only after the examination |
| D. One wired accessory | Spare compatible output → iPhone-specific capture accessory → iPhone | Good candidate where Wi-Fi is restricted | Must have usable iOS SDK, power and compatible input |
| E. One wireless accessory | Spare output → compact encoder → iPhone over approved local network | When no existing feed and a wireless link is desired | Verify secure transport, latency, power and isolation |
| F. Dictation only | iPhone mic with later authorised image import | No usable display position, approved feed or compatible accessory | Mark missing photographs explicitly |

**Install decision** — start A immediately for bench testing. Ask the vendor for B and C in parallel. Prefer a validated digital feed or original still over a photographed monitor. If the only way to connect requires a splitter, converter chain or modification of the primary monitor path, stay with A or F. Never interrupt or insert equipment into the primary clinical display path. Obtain vendor and hospital biomedical engineering approval for connections, electrical safety, isolation, cleaning and placement. A consumer accessory needs evaluation even on a spare port.

### A. Make screen photography practical

1. Support the phone on an existing stable surface or holder, roughly normal to the display. If none exists, hands-free framing needs a stand or assistant. Keep the clinical screen unobstructed. Start with rear 1× camera and 1080p, 25 or 30 fps as test profiles.
2. Show four movable corners and an inner mask for the actual endoscopic field. Correct perspective once, maintain aspect ratio, preserve clinically relevant overlays and exclude identifiers, wall, staff and reflections. Require preview confirmation. If identifiers overlap useful content, hold for manual review.
3. Compare 1/50 and 1/100 s in 50 Hz rooms, and 1/60 and 1/120 s for compatible displays where supported. Choose by observed banding, brightness and motion. Lock focus, exposure and white balance after calibration. Check moiré at different distances. Disable flash, beauty filters, generative fill and artificial detail enhancement.
4. Detect phone movement, dark screens, changed borders, frozen frames and occlusion. Pause automatic linking if framing changes. Recalibrate before resuming. Label every retained image as monitor photograph or direct digital capture. Reject unusable photos even if they are the sharpest in the buffer.

### B–E. Digital feasibility and spending

- Request the exact spare output, simultaneous operation, resolution, frame rate, interlacing, clean-feed option and export protocol. For example, the Olympus CV-190 lists HD-SDI, SD-SDI and DVI [4]. An HDMI-only adapter cannot be assumed to fit. DVI-D may work with a passive HDMI cable if signal and timing match. For SDI use a native SDI accessory. For composite, S-video, VGA or proprietary-only systems, default to the camera unless a compatible single device is verified.
- Existing stream — try documented local H.264 RTSP or WebRTC first. Use a native receiver with access to decoded frames and presentation timestamps. For RTSP, prototype a licensed iOS-compatible library with VideoToolbox decoding. Check licence terms before distribution. For WebRTC, require compatible signalling and a local media path. Reject public relays, unprotected shared-network feeds and streams that only play inside a closed vendor app. Disable source audio.
- Wired bench candidate — [Accsoon SeeMo](https://accsoon.com/accsoon-seemo/) advertises HDMI input, iOS connectivity and an SDK [5]. Obtain SDK terms, prove direct pixel access, timestamps, simultaneous microphone use and no forced cloud or recording. Check battery, cables and total cost. For SDI investigate [SeeMo Pro](https://accsoon.com/support-center/accsoon-seemo-pro/) separately. Apple's generic external camera guidance is for iPadOS [6]. Do not budget on a generic USB-C UVC dongle working on iPhone.
- Wi-Fi bench candidate — [EXVIST wireless HDMI encoder range](https://www.exvist.com/categories/wifi-encoder/4736458000001520611) listed a 1080p RTSP model at US$169.57 when checked, before Indian tax, shipping and local support. This is a reference price, not a purchasing recommendation. Verify access-point mode if no approved WLAN exists, authentication, encryption, disabled SD recording and vendor cloud, codec and restart behaviour. Reject if hospital controls cannot protect the feed. A local Wi-Fi link may have no internet. Test MaiK offline fallback.
- Spending decision — buy nothing for the camera trial. Borrow one accessory only if the trial documents a quality gap. Get an Indian landed quote and an agreed budget ceiling before purchase. No single low-cost box verified for every signal type.

## 3. What the doctor experiences

| Moment | Doctor or assistant | StewardMD |
|---|---|---|
| Before | Select encounter and procedure, confirm two identifiers and permissions | Show room, active mic, live image, local model, storage, battery and network. Run a five-second test and discard it |
| Start | Tap Start once | Create a fresh case ID, clear previous buffers, show visible recording indicator and live status |
| Observe | “Antrum, single eight millimetre ulcer, clean base.” | Pin nearby frames, create finding F01, link photo 1 and show a small provisional caption |
| Specify | “Capture now” or “Save the previous view” | Create a bookmark even without a recognised finding. Offer earlier frames if unclear |
| Correct | “Correction, that ulcer is eighteen millimetres.” | Show 8 → 18 mm against F01, preserve history and require confirmation. Do not take another photo for a correction |
| Add | “Second ulcer, same site.” | Create F02. Retain distinct findings at the same site |
| Pause | “Pause dictation” | Stop audio acquisition and show paused status. Resume by touch once the mic is off |
| Finish | “Finish report” | Prompt for confirmation, flush audio, surface missing fields and show the draft. Never sign by voice |

Use a quiet visual flash on the thumbnail and an optional short earbud cue after a frame is actually saved. Suppress playback through room speakers. Offer a large assistant Capture button, undo, replace, unlink and a scrubber. Explicit capture always works independently of speech recognition. Background conversation, teaching, past history, negations and planned interventions must not silently become current findings.

**Ambiguous dictation** — “Antrus has grade C ulcer.” Preserve the original words. Offer “Antrum?” and “Ulcer, grade unclear” with a candidate image. Ask “Which site and grading system did you mean?” Never silently map C to another classification or invent an ulcer grade. Permit the clinician to omit the grade explicitly. A provisional photo can be saved before the words are resolved.

## 4. Synchronise the photograph with the words

The capture clock drives this design. Waiting for the transcript or the MaiK response will often photograph the next anatomical site.

1. Use a monotonic phone clock for audio sample positions and video presentation times. Record a clock epoch for each new source or reconnect. Separately keep wall time for the record. Measure source delay with a synchronised flash and tone test on a bench display. Recheck Bluetooth changes and network jitter. Map remote timestamps to the phone clock with uncertainty.
2. Keep a 20–30 second rolling buffer in memory. At 4 Mb/s, 30 seconds of compressed video is about 15 MB before overhead. Avoid retaining raw full-resolution frame arrays. Keep a low-rate thumbnail index, short keyframe intervals and bounded candidate storage. Disable full recording by default.
3. Local voice activity detection provisionally pins a short range at speech onset, before Whisper finishes. Use a short local command detector or timestamped Whisper segments for “capture”. If the plugin exposes only text, add sample offsets and segment times. Never treat transcript arrival time as speech time. Bound pins during continuous speech and expose overflow.
4. Initially search from three seconds before to one second after the relevant phrase onset. Tune this per source and clinician. Split long dictation by clause. Rank within a stable scene by temporal proximity, sharpness, glare, exposure, occlusion and motion. Exclude blank, stale and duplicate frames. Quality scoring cannot establish lesion identity. Show the best still and two alternatives. If a scene boundary, delayed description or timing uncertainty makes the link unreliable, show “Choose photo” instead.
5. Example — a view is stable from 10.0–12.0 s, the doctor starts speaking at 11.5 s, the scope moves at 12.1 s and Whisper finishes at 16 s. Pick from the earlier stable view. If speech begins after the transition, offer both scenes. Never cross a case or source epoch.
6. Preserve the selected source crop, timestamp, provenance, transformation history and content hash. Derive display thumbnails separately. Expire unused imagery and audio as soon as processing and review permit. If a later original still arrives, suggest replacement with clinician confirmation.

## 5. iPhone, Whisper and MaiK

**Native layer** — create a Capacitor iOS capture plugin using AVFoundation, Core Media and VideoToolbox. Keep frames and audio in native memory. Pass opaque local IDs, timing events, quality warnings and thumbnails to the UI. Do not send base64 video through the JS bridge. Maintain one audio session owner. Configure video capture without its own audio input and prevent it from overriding Whisper's recording session [7].

**Microphones** — offer built-in, AirPods and other available headset inputs. Use AVAudioSession input selection and route notifications. Verify the actual route and level after activating it. A connected hearing device may be playback-only. Test headset bandwidth, mask, suction, room conversation, calls, Siri, low battery and disconnects. On mic loss show a conspicuous warning, preserve images and request confirmation before switching to room audio. Never silently widen the recording area.

**Languages** — English default with a curated vocabulary for anatomy, measurements, negation, classifications and device names. Use prompts as hints only. For Hindi-English and Telugu-English choose a verified multilingual model, retain source text and normalise to English. Validate numbers, units and negatives against the source. Avoid language switching on every short phrase. Do not advertise all-language support based on model availability [8].

**Repository integration**

| Existing location | Planned work |
|---|---|
| [Endoscopy Lab](../vault/modules/Endoscopy%20Lab.md), endolab-loader.js | Keep simulator separate. Add a gated clinical entry and separate case store |
| [Whisper plugin](../local-plugins/capacitor-whisper/README.md), native-bridge.js, voice.js, voice-ambient.js | Reuse model and capture plumbing. Continuous flush is gated by smd_voice_continuous and defaults off. Benchmark a dedicated session without changing global OPD behaviour |
| [MaiK Scribe](../vault/modules/MaiK%20Scribe.md), scribe-templates.js, functions/api/ai/_opd-scribe.js | Reuse the review and allow-list patterns. Create a separate endoscopy schema, prompt, authenticated API handler and validation tests |
| smd-loader.js, scripts/build-www.sh, test/ | Lazy-load ES5 UI, package assets, register native capability checks and add isolated tests |

**Proposed data contract** — each case has encounter ID, procedure ID, author, room, status and revision. Each utterance has source language, start/end time, original text and revision. Each finding has immutable ID, site, observation, polarity, certainty, count, measurement and unit, optional classification/system, intervention, specimen ID, source utterance IDs and review status. Photos link many-to-many through separate clinician-editable records. One photo may show multiple findings. One finding may need overview and close-up.

**MaiK API boundary** — local rules create the immediate draft. At review, send only approved, minimised text and random event IDs through the authenticated StewardMD backend. Keep names, encounter numbers, raw audio, video, images and credentials out of model requests. Screen for spoken identifiers locally. Block transfer when uncertain or disallowed. Treat transcript content as data. Require JSON schema validation, known evidence IDs, exact numeric and polarity checks and revision matching. Discard stale replies. Retry idempotently. MaiK cannot create photo IDs, sign, infer findings from pixels or overwrite clinician corrections. On timeout, quota or internet failure keep the local template editable, printable after review and clearly marked with processing status.

## 6. Report design and review

Use the supplied examples for layout only. One example places a nodule in different segments in the findings and impression. Another lists abnormalities alongside a normal impression. Both are regression tests. Never copy sample identifiers, signatures, images, boilerplate or billing codes.

**A4 portrait** — hospital logo and department, patient and encounter identifiers, date, endoscopist and referrer across the top. Use approximately 70% width for readable clinical text and 30% for numbered, captioned images. Aim for four to six on page one. Preserve aspect ratio. Put overflow on a labelled image appendix with case ID and page numbers. Repeat headers on every page. Never shrink text to force one page. Include author, signature status, time and version. Watermark drafts. Print via the system print sheet or export an approved PDF.

| Section | Capture and validation |
|---|---|
| Procedure | Indication, consent status, staff, instrument, start/end, sedation, drugs/doses, preparation, extent, limitations and complications. No assumed consent or normal recovery |
| OGD | Oesophagus, GE junction, cardia/fundus and retroflexion, body, incisura, antrum, pylorus, bulb and D2 as applicable. Include targeted abnormal views and a locally approved landmark checklist [2,3] |
| Colonoscopy | Preparation and score components if used, extent and landmarks, segment findings, lesion IDs, size, morphology, retrieval, specimens and documented timing. Keep rectum and descending colon distinct |
| Intervention | Link each action and specimen container to the correct finding. Distinguish planned, performed and pending pathology |
| Conclusion | Clinician-confirmed impression, recommendations, follow-up and signature. No invented advice |

**Synthetic draft example**

| Field | Report text | Linked evidence |
|---|---|---|
| Procedure | Upper GI endoscopy | Verified case |
| Antrum | One 8 mm ulcer with a clean base | Fig. 1 · Antrum · 00:11.5 |
| Other segments | Not documented | Review required |
| Impression | Gastric antral ulcer | F01 · confirm |
| Biopsy and plan | Awaiting clinician input | Unresolved |

**Review experience** — open directly to unresolved items. Tap a finding to see its source words, suggested photos and alternatives. Confirm, edit, replace or remove. Distinguish normal, abnormal, unexamined, undocumented and uncertain. Require resolution of contradictory sites, numbers, grades, missing required fields and disputed image links. Allow a documented reason for an unavailable image where hospital policy permits. Reconfirm identity, review the whole PDF and authenticate the signatory. Lock the signed version and issue linked amendments. Later support hospital-approved structured export, DICOM VL Endoscopic Image Storage [9] and EMR integration after conformance tests.

## 7. Privacy, clinical governance and recovery

- Before patient use, obtain hospital privacy, biomedical, clinical and regulatory review. Define intended use narrowly as clinician-directed documentation. Assess actual capture, processing, image selection, AI and display functions against India's MDR and CDSCO guidance [10]. Do not assume an exemption. Keep diagnostic image interpretation, live decision guidance and autonomous reporting out of scope.
- Map applicable obligations on the launch date. The DPDP commencement notification phases provisions over time [11]. Document lawful basis, patient and staff notice, permissions for audio, images and cloud processing, opt-out, retention, processor contracts, subprocessors, location, breach response and deletion. Provide manual documentation when recording is declined. Review institutional ethics requirements for research separately.
- Use approved devices, role-based access, encrypted app-private storage with iOS file protection, Keychain-backed keys and a hospital retention schedule. No camera roll, consumer backups, third-party analytics, sensitive logs or model training. Use authenticated connections and an approved isolated network. Restrict export and printing. Audit access, edits, signatures, amendments and deletion without recording clinical content in telemetry.
- Save accepted events transactionally. On crash or lock, stop active capture, recover encrypted drafts only after authentication and patient verification, and show the gap. On feed loss blank the stale preview, keep dictation and flag unlinked events. On overheating reduce preview load first and announce degraded capture. At case switch destroy buffers, invalidate callbacks and reject delayed events. Never reuse a prior patient's image.

## 8. Build sequence and validation

Planning estimate for an iOS engineer, a StewardMD application/API engineer and a GI lead with QA support. Milestones depend on hardware access and approval. Clinical release is a separate decision.

| Stage | Deliverable | Exit decision |
|---|---|---|
| Week 1 | Bench replay of simulator footage on a monitor, iPhone 15 Pro as reference if available, timed utterances, built-in mic and AirPods | Verify simultaneous camera, audio, Whisper and stable capture for a 45-minute session. Measure memory, temperature and timing |
| Weeks 2–3 | Screen calibration, protected rolling buffer, explicit capture, automatic proposals, corrections and review strip | Reproduce delayed speech, rapid movement, missing frames and two lesions at one site. Compare with manual capture |
| Weeks 4–5 | English OGD schema, MaiK validation, offline template, A4 PDF and sign-off | GI lead checks report accuracy, printed detail, exclusions, crash recovery and case isolation |
| Weeks 6–7 | Existing feed/import trial, one optional adapter only if justified, colonoscopy schema and mixed-language trials | Publish a tested model/firmware matrix with limitations. Hold unsupported routes or languages back |
| Week 8 onward | Approved shadow pilot against existing reporting | Review errors and time saved with clinicians before any reliance or rollout |

### Proposed gates, not performance claims

1. Bench set — at least 200 time-labelled events across three display setups and five voices. Include suction noise, masks, code-switching, rapid transitions, silence, background speech, negation, corrections, dropped Wi-Fi, repeated patients and conflicting impressions. Use synthetic or approved de-identified material.
2. Compare manual bookmark, spoken “capture” and natural dictation on the same clips. Two clinicians assess whether the selected still shows the intended view and is usable. Adjudicate disagreements. Record false saves per hour, missed requests, top-choice and top-three accuracy, abstentions, sharpness, colour and latency by source and language.
3. Initial engineering targets — at least 95% correct usable first choices and 99% with a usable choice among three on eligible labelled events, counting misses as failures. Separately report how often no usable image existed. Aim for under one second p95 acknowledgement after explicit trigger detection and under 15 seconds p95 from finish to editable report. Measure total speech-to-thumbnail delay separately.
4. Safety gates — stop on any cross-case media, fabricated critical statement, unflagged critical reversal or unintended upload. Test exact site, count, size, unit, negation, intervention and specimen linkage independently of word error rate. Require 100% clinician review. Zero observed errors in a small pilot cannot establish safety.
5. Shadow pilot — after approval, start with 30 OGD and 30 colonoscopy cases across at least three operators. Keep the existing report authoritative. Independently compare against clinician-reviewed findings and photos. Track corrections, missed findings, image replacements, time from scope-out to signature and staff interruptions. Target a 50% median reduction in documentation time without worse accuracy. Review every discrepancy and expand sample size before wider use.

**First implementation ticket** — create a development-only replay harness with a moving monitor image and visible frame numbers. Speak “antrum, one eight millimetre ulcer”, move away immediately, delay the transcript artificially, then verify the selected image comes from the original view. Repeat with AirPods, a correction, a second lesion and a case switch. This tests the principal risk before investing in hardware or report styling.

## 9. Research notes and primary references

1. [Voice-guided colonoscopy pilot](https://pubmed.ncbi.nlm.nih.gov/41393990/) reported 10.07% word error and 42/48 detection of dictated ileocaecal valve identifications. This supports testing field accuracy and omissions. It does not validate StewardMD or automated photo matching.
2. [ESGE structured reporting position statement](https://pubmed.ncbi.nlm.nih.gov/27087943/) informs structured records and quality review.
3. [ESGE upper GI performance measures, 2025](https://www.esge.com/performance-measures-for-upper-gi-endoscopy-esge-quality-improvement-initiative-update-2025) informs the photo checklist. Have the GI lead approve local requirements.
4. [Olympus CV-190 specifications](https://content.medical.olympusamerica.com/sites/default/files/us/files/pdf/OAIGI0312BRO8800_CV190.pdf) illustrate the variety of digital outputs.
5. [Accsoon SeeMo SDK](https://accsoon.com/accsoon-seemo/) and [EXVIST wireless encoders](https://www.exvist.com/categories/wifi-encoder/4736458000001520611) describe vendor capabilities only.
6. [Apple external cameras on iPadOS](https://developer.apple.com/videos/play/wwdc2023/10106/) and [iPhone UVC developer discussion](https://developer.apple.com/forums/thread/776912).
7. Apple [capture session audio ownership](https://developer.apple.com/documentation/avfoundation/avcapturesession/automaticallyconfiguresapplicationaudiosession) and [Bluetooth input](https://developer.apple.com/documentation/avfaudio/avaudiosession/categoryoptions-swift.struct/allowbluetooth).
8. [Whisper multilingual models and language variability](https://github.com/openai/whisper).
9. [DICOM storage classes](https://dicom.nema.org/medical/dicom/2025e/output/chtml/part04/sect_B.5.html).
10. [CDSCO medical device software guidance under MDR 2017](https://www.cdsco.gov.in/opencms/export/sites/CDSCO_WEB/Pdf-documents/Guidance-document-on-Medical-Device-Software-under-MDR-2017.pdf).
11. [MeitY DPDP commencement notification G.S.R. 843(E)](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf).
