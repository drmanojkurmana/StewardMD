# Mascot packs (downloadable PrepNucleus buddies)

A pack is one character's animations, downloaded on the phone only when the student picks the character in
PrepNucleus > Menu > Study buddy (`prep-mascot-pack.js`). It lives in the public R2 bucket `stewardmd-public-media`,
served at `https://media.stewardmd.in/mascots/<id>/<version>/`.

## Make one

From an image-generator delivery (`<Name>-PrepNucleus-All-11-Actions` zip: `NN-<action>/` folders): unzip it into an empty folder,
then `python3 -I tools/mascot/spec-from-sheets.py <Name> <unzipped dir> <sources dir>` writes `tools/mascot/<name>.json`
and copies the sheets; continue at step 3. Gemini share links: download the zips in headless Chrome (Playwright).


1. Sprite sheets from the image generator: one sheet per action, an even grid, flat background, same camera.
   The prompts the owner used for Gojo: `~/Desktop/Gojo-Mascot-Frame-Prompts.md` (outside the repo).
2. A spec like `gojo.json`: per action the sheet, its grid (cols, rows) or explicit cell boxes, the alignment rule,
   the frame time, and which frames hold (`hold`), loop (`loop`) or form the sleep loop (`loopFrom`/`loopTo`).
   Optional per action: `beat` (frame, 1-based, where its haptic lands; default the first `hold` frame),
   `keyEdge` / `keyCorner` (0 for clean sheets; the defaults skip cell borders and frame numbers).
   Alignment: `sheet` (one camera for the whole sheet: keeps jumps and sits), `row` (the generator re-zoomed row by
   row: each row from its standing frame), `frame` (every frame on its own shoes).
   Check a sheet's real grid first; the generator's file names are often wrong ("25 frames" holding 20):
   the gaps between frames show the grid.
3. Build: `uv run --with pillow python tools/mascot/pack.py tools/mascot/<id>.json --src <sheets dir> --out <dir> --report`
   (macOS 14+ for the Vision cut-out, `brew install webp` for cwebp).
4. Test: `PACK=<dir> CHROME=<chrome> node test/run-prep-mascot-pack-ui.mjs` (serves the pack same-origin).
5. Upload: `node tools/mascot/upload.mjs <dir>` (wrangler login). It refuses to overwrite a key with different bytes:
   a changed pack is a new `version` in the spec and in `PACKS` in `prep-mascot-pack.js`.
6. Add the character to `PACKS` in `prep-mascot-pack.js` (name, line, version, approxBytes = manifest `bytes`).

## From a video (best: real motion, 24 fps)

One locked-camera take on a flat green screen, every action back to a neutral pose between (prompts:
`~/Desktop/Gojo-Video-Prompts.md`). The spec gets a `video` block (crop that keeps the generator's watermark out, scale
for the phone) and per action the 1-based video `frames` [first, last]; `key: "green"` (key on g - max(r, b), not the
flat-colour key: a filmed screen is shaded), `despill`, `rt` (the video's own timing, no speed-up or held peak),
`pingpong` for loops that do not join end to start. All actions share idle's shoe anchor (one camera).

    uv run --with pillow python -I tools/mascot/video-sheets.py tools/mascot/gojo.json <video.mp4> <work>
    uv run --with pillow python tools/mascot/pack.py <work>/spec.json --src <work> --out <pack> --report

Gojo v3 (2026-11-29): 20 s video at 0.5 scale (figure ~390 px tall, above the ~340 device px it is drawn at),
11 actions, 386 frames, 19.5 MB, SSIM >= 0.998. No sleep yet (the video's is a 1 s yawn): the player then stays in idle.

## Quality (owner 2026-11-29: "best quality possible compression, no compromise in quality of character")

Frames keep the generator's own pixels (no resize; the phone scales once, on screen). Encoder chosen by measuring
the encoded atlas against the lossless one, both laid on the app background (#071318):

| cwebp setting | idle (16 fr) | power (25 fr) | SSIM | PSNR |
|---|---|---|---|---|
| lossless | 774 KB | 2583 KB | 1.0000 | exact |
| **near-lossless 60 (chosen)** | **515 KB** | **1633 KB** | **0.998 to 0.999** | **50 to 53 dB** |
| lossy q95, sharp YUV | 314 KB | 961 KB | 0.996 to 0.998 | 47 to 49 dB |
| lossy q85, sharp YUV | 201 KB | 657 KB | 0.991 to 0.996 | 41 to 44 dB |

Near-lossless is the lossless WebP format (decodes everywhere WebP does) with per-pixel changes of a level or two,
below what the eye sees. Gojo v1: 12 actions, 229 frames, 8.2 MB. Tanjiro v1: 11 actions, 275 frames, 4.7 MB.
Nine 512 px characters: 16 to 36 MB each. Every action of every pack: SSIM >= 0.997.
See-through pixels are unmixed from the sheet background (v2), so glows are clean on light and dark themes. Resolution is the sheet's own: ask the generator for big cells (Gojo's were
320 to 560 px; Tanjiro's 204 px cells are soft on a 3x screen).
