# EndoVision (Endoscopy Lab): where it stands, 18 December 2026

Read this first, then `vault/modules/Endoscopy Lab.md` for how each part works. It is a working simulator, not a finished
one. No gastroenterologist has reviewed it, and it has not been tested on a real phone.

## State

- OTA v1030 (18 December) has the moving real wall for OGD and colon, with Real view on for every new case (PR 3139).
- Merged after that, cache token `edl62`: look round the throat, closed oesophageal opening, upper oesophagus centred.
  **No OTA has been published for `edl62`.** The owner approves each OTA separately.
- No iOS store build has been made for this work. The owner asked for "merge and OTA only".

## What is not perfect, and why

| Gap | Why | What would fix it |
|---|---|---|
| The whole throat (8 to 19 cm) is one AI-made picture, zoomed and warped | No openly licensed real throat footage was found. The YouTube and Instagram clips the owner sent show no open licence, two PMC papers are non-commercial only, ResearchGate and Laryngopedia could not be read | A consented, de-identified throat clip the owner has rights to, or written permission from a video's author |
| At about 17 cm the opening is flat dark red with no detail for a moment | Showing the oesophagus inside a narrow gap looked like an eye with a pupil, so it stays plain until the gap is wide | Real footage of the sphincter opening |
| At about 20 cm a faint double edge shows | Two video frames 2 seconds apart (og-001 and og-010) are blended. The frames between were blurred or went backwards | A longer clean clip of the upper oesophagus |
| At about 22 cm the right wall is much closer than the left | The scope was pointing that way in the source video | The same |
| The far corners of og-000 to og-020 are mirrored wall | The video picture is an octagon, so those corners have no pixels. They only come into view when the tip is steered far over | The same |
| 46 of the 263 colon frames start with a dissolve, not movement | The source withdrawal was cut where it showed stool, jets, red-out or blur | A cleaner withdrawal video under CC BY, CC BY-SA or CC0 |
| Colon polyps are raised from the wall by the shader, not filmed | Each run places different polyps, at depths where the source video has none | Clinical review first, then licensed polyp clips |
| Lesion close-ups cross-fade between pictures, and many are AI-made (listed in `CREDITS.md`) | Licensed video was not found for every Forrest and Los Angeles grade | Licensed clips for each grade |
| Retroflexion past 90 degrees plays frames back | The source clips cover only part of a turn | A full retroflexed turn on video |
| Clinical text and pictures are still marked as draft | `REVIEW = "ai_drafted"`: no specialist has signed it off | A gastroenterologist's review |
| Speed, heat and touch on a phone are unknown | Checked only on the iOS Simulator and in a headless run. Installing on the owner's iPhone wipes app data, so it needs their yes each time | A device test on an iPhone and an older Android phone |
| The swallow every 7 seconds was not seen on the simulator | It is short and no screenshot caught it | Watch the opening at 12 to 15 cm for 10 seconds |

## Rules to keep

- Only CC BY, CC BY-SA and CC0 material ships. AI pictures are labelled in `assets/endolab/CREDITS.md`.
- The owner's own teaching videos are for measuring only. Never ship them and never feed them to an AI tool.
- App text: British spelling, no em dashes, "Reference" and not "Source".
- Do not call it 10/10, and do not drop the draft mark, before the clinical review and a phone test.

## How to work on it

1. Rebuilding frames, in this order:
   - `python3 scripts/endolab-oes-recrop.py <3e3a7ac0 video>`. HyperKvasir labelled videos are on the owner's SSD under
     `stewardmd/hyperkvasir-videos/labeled-videos`. Running the `ship` step of `endolab-realogd.py` undoes this step.
   - `python3 scripts/endolab-pharynx-frames.py <picture>`. The throat picture `gem-hypopharynx.png` is only on the
     owner's Mac, in `Downloads/gemini-out/pharynx-ref`. It is not in git.
   - `python3 scripts/endolab-flow.py`, always last. Skipping it leaves the movement wrong.
2. Change the `edlNN-and2` token in both `endolab-loader.js` and `index.html` when any lab file changes after a release.
3. Tests: `node --test --experimental-test-module-mocks --experimental-sqlite test/endo*.test.mjs test/android-touch-action.test.mjs`
4. Pictures: `node test/serve.mjs . 8995`, then `node test/run-endolab-view.mjs <folder>`. It pushes from 8 to 26 cm, fails
   on a sudden jump or if the drawn wall shows, and saves a picture at each depth. Look at the pictures too.
5. On a simulator the app runs its downloaded OTA. Turn off `native-ota.js` in the test copy or you see the old version.
6. `test/ai-medium-deepseek.test.mjs` can fail in CI on timing. It is not part of the lab; run the job again.

## Next, in order

1. Ask the owner for a yes, then publish the OTA for `edl62`.
2. Phone test.
3. Gastroenterologist's review of the throat, polyps, lesions and text.
4. Real throat footage.
