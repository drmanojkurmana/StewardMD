# PocketSteth murmur check

Connects the StewardMD-trained Dual Bayesian ResNet murmur model to PocketSteth
(CliniX). Owner order 2026-12-26: "Connect this model to pocketsteth in my app".

## What the doctor sees

In PocketSteth review, under the trace: a **Murmur check** card.

- **Check for murmur** — checks the recording on screen.
- **Check all sites** — latest recording per site in the current sitting
  (aortic / pulmonary / tricuspid / mitral), pooled decision plus per-site lines.
- Result in plain language: "Murmur heard by the model" / "No murmur detected" /
  "Uncertain. Record again in a quiet room", with a confidence word.
- Standing copy: decision support only, not a diagnosis; no lesion or severity;
  a clear result does not rule out heart disease; confirm with echocardiography.
- Quality gate first (too short / too quiet / clipping) with a plain next step.
  No raw errors or codes in the UI.

## How it runs

- `pocketsteth-murmur.js` is lazy-loaded on first tap; nothing slows PocketSteth open.
- Native plugin gains `getSamples({id})` (iOS + Android): raw mono samples from the
  encrypted-on-device store, int16 base64, capped at 60 s. Recordings never leave
  the phone; there is no upload path in this feature.
- Preprocessing in JS matches `heart-murmur-model/src/preprocess.py` exactly:
  resample to 4 kHz (Kaiser windowed-sinc, matching SciPy `resample_poly`),
  STFT 25 ms / 10 ms hop, periodic Hann, 64-bin HTK mel 10–2000 Hz,
  `log(mel + 0.01)`, 4 s windows at 1 s hop, max 8 evenly spaced per recording,
  time-pool ×8 → `(50, 64)`. Standardisation is inside the ONNX graph.
- Aggregation: mean per-window pa/pb over all windows/sites;
  pa < 0.475 → Absent, else pb > 0.525 → Unknown, else Present
  (validation-calibrated thresholds, never argmax). Max mean prob < 0.5 → Uncertain.
- Inference: onnxruntime-web WASM in the WebView (vendored runtime, same loader
  shape as `kardiox-ort.js`), single pass, ~10 ms/window.

## Model delivery (77 MB, never bundled, never in git)

Same pattern as KardiQ X (`kardiox-model-manager.js`): the ONNX file downloads
once on first murmur check from `https://models.stewardmd.in/pocketsteth/dbres_fp16.onnx`
(R2 bucket `stewardmd-models`), size + SHA-256 verified, cached via
`@capacitor/filesystem` under `pocketsteth-models/`, deletable to free space.
Web streams from the host with no persistent cache.

Pinned in `pocketsteth-murmur.js`: 76,966,462 bytes,
SHA-256 `86fb297a319cbc2a864c33c31d4b6656c9860b95bbbf10fd54b91e1c1ca86a6d`.

### Owner step remaining: upload the model to R2

Until this runs, the card shows a plain "could not start, check your connection"
message and PocketSteth itself is unaffected.

```bash
wrangler login   # or export CLOUDFLARE_API_TOKEN with R2 Storage: Edit
bash scripts/host-pocketsteth-model.sh /path/to/dbres_fp16.onnx
curl -sIL https://models.stewardmd.in/pocketsteth/dbres_fp16.onnx
# expect HTTP 200, content-length: 76966462
```

The custom domain is already attached to the bucket (Whisper/KardioX use it).

## Model and honest metrics

- Architecture: Dual Bayesian ResNet (two Bayesian ResNet50 heads), MIT code.
- Weights: trained by StewardMD on CirCor DigiScope (942 patients, 3,163
  recordings, patient-level 70/15/15 split). **Paediatric, Brazilian,
  digital-stethoscope data.** Adult Indian phone-microphone accuracy is not yet
  established; retrain on adult echo-confirmed recordings before any stronger claim.
- Held-out test, 140 patients, 8-window: MC10 sensitivity 73.1%, specificity
  78.8%, weighted accuracy 0.727, AUROC 0.940. Single-pass ONNX (what the app
  actually runs): sensitivity 65.4%, specificity 78.8%, weighted 0.684.
- Output is murmur triage only: present / absent / uncertain. No lesion, timing,
  grade, severity or EF. Echocardiography remains required.
- CDSCO SaMD classification is needed before any diagnostic claim.

## Attribution

- CirCor DigiScope Phonocardiogram Dataset, ODC Attribution License v1.0:
  Oliveira, J., et al. (2022). The CirCor DigiScope Phonocardiogram Dataset
  (version 1.0.3). PhysioNet. https://doi.org/10.13026/tshs-mw03
- Dual Bayesian ResNet architecture: Walker et al., PhysioNet Challenge 2022, MIT.

## Verification done / not done

Done: JS mel windows match Python `preprocess.py` exactly at 4 kHz
(max abs diff 1.4e-6 on a real CirCor recording); 48 kHz resample log-mel
correlation 0.99999999 vs SciPy (mean abs diff 0.0004; also verified at
44.1 / 16 / 8 kHz); JS mel → ONNX probabilities identical to the Python
pipeline on 3 real recordings; unit tests `test/pocketsteth-murmur.test.mjs`;
existing PocketSteth tests still pass.

Not done: **not phone-verified.** Native `getSamples` (Swift/Java), the 77 MB
download on a real device, WASM inference in the WebView, and the card on a real
screen all need the next store build (PocketSteth recording already needs one)
plus Push to devices / OTA for the JS. Test on phone: record 10–20 s at mitral,
open review, tap Check for murmur, watch the one-time download, confirm a result
card and that aeroplane-mode re-check works from cache.
