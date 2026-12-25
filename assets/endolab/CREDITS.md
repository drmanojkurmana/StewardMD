# Endoscopy Lab mucosa tiles: Reference

The tiles sq_albedo, sq_height, ga_albedo and ga_height are made from crops of real
endoscopy photographs in the HyperKvasir dataset (Z-line class), de-lit and made seamless by texture synthesis.
No patient text, dates or device marks are in any tile.

- Dataset: HyperKvasir, labelled images. https://osf.io/mh9sj
- Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: cropped, de-lit, tiled, resized.
- Reference: Borgli H, Thambawita V, Smedsrud PH, et al. HyperKvasir, a comprehensive multi-class image and video
  dataset for gastrointestinal endoscopy. Sci Data 2020;7:283. doi:10.1038/s41597-020-00622-y
- Source images used for each tile are listed in SOURCES.json.

The squamous tiles (`tex-sq-albedo.jpg`, `tex-sq-height.jpg`) and the palisade tile (`sq_palisade.jpg`) are AI-generated
teaching textures made with Google Gemini from text prompts, not real patients; their colour is matched to the earlier
HyperKvasir tiles. The gastric body fold tile (`tex-rugae.jpg`) the duodenal tile (`tex-duo.jpg`) and the colonic vessel tile (`tex-colon.jpg`) are also AI-generated Gemini teaching textures. The newer gastric tiles (`tex-ga-albedo.jpg`, `tex-ga-height.jpg`)
are quilted seamlessly from clean gastric mucosa crops in GastroHUN:

- Dataset: GastroHUN, an Endoscopy Dataset of Complete Systematic Screening Protocol for the Stomach.
  https://doi.org/10.6084/m9.figshare.27308133
- Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: cropped, de-lit, quilted, resized.
- Reference: Bravo D, Gomez M, Frias J, et al. GastroHUN an endoscopy dataset of complete systematic screening
  protocol for the stomach. Sci Data 2025;12:102. doi:10.1038/s41597-025-04401-5
- Source images used for each tile are listed in SOURCES.json.

## Real photos (Real photo button)

The ph-*.jpg files are real endoscopy photographs from HyperKvasir, shown unchanged except for a centre crop that
removes the scope-position box and device text, and resizing. They are chosen by sharpness, with near-duplicates
removed; the HyperKvasir class of each is kept (for example esophagitis-a, esophagitis-b-d, z-line, pylorus,
retroflex-stomach, polyps, cecum, ileum, retroflex-rectum). Same dataset, licence and reference as above; the source
file of each photo is listed under "photos" in SOURCES.json.

## Real-video colon

The rc-*.jpg files are withdrawal frames from one complete real colonoscopy in the REAL-Colon dataset (video 001-011),
cropped to the octagonal frame bounding square and resized to 448x448. No frames outside the body or patient text are
included. Frame indices, lumen centres and segment boundaries are recorded in rc.json, the measured motion between frames in
rc-flow.json. Polyps in the colon cases are computer-drawn on these frames; they are not findings of the patient filmed.

- Dataset: REAL-Colon, video 001-011. https://doi.org/10.25452/figshare.plus.22202866
- Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: withdrawal frames selected, cropped, resized.
- Reference: Biffi et al. 2024, Figshare, doi:10.25452/figshare.plus.22202866
- Details are recorded under "realcolon" in SOURCES.json.

## Real-video OGD

The og-*.jpg files are real upper GI endoscopy frames extracted from five HyperKvasir labelled videos (`67e7ae14`, `3e3a7ac0`, `7940116d`, `e3f6787b` pre-Lugol, and `e8e36826` without scope shaft), ordered top-down from the upper oesophagus through the Z-line into the gastric body. og-239 onward are the second part of the duodenum from two more HyperKvasir labelled videos (`654acacf` optimal view, `f8b700d2` pylorus), same crop (made by scripts/endolab-realogd-d2.py). og-273 to og-296 (the pharynx and upper oesophageal sphincter, segments `pharynx` and `uos`) are NOT real frames: they are crops of one AI-generated teaching image, with the oesophageal opening warped open step by step and the real HyperKvasir frame og-000 (CC BY 4.0) placed in it (scripts/endolab-pharynx-frames.py); the image shows a healthy hypopharynx, made with Google Gemini using the Wikimedia Commons photo "Larynx endo 2" (original uploader Samir at English Wikipedia, CC BY-SA 3.0, https://commons.wikimedia.org/wiki/File:Larynx_endo_2.jpg) as anatomy reference; not a real patient. Changes: cropped to leave out the generator mark, cut into a far-to-near zoom on the sphincter slit, resized (made by scripts/endolab-pharynx-frames.py). These pharynx frames are shared under the same CC BY-SA 3.0 licence. og-297 to og-372 are real HyperKvasir frames (CC BY 4.0, https://osf.io/mh9sj/): og-297 to og-300 from labelled video `f8b700d2` (looking down the antrum), og-301 to og-311 zoomed from labelled pylorus image `6fac5186-de95-42bd-b13e-ff7c240a8422`, og-312 to og-332 from labelled video `89893d3f` (through the pylorus and beyond), og-333 to og-372 from labelled video `16963978` (retroflexion, turning round the shaft). Changes: cropped inside the octagonal mask, sharpest frames picked, resized (made by scripts/endolab-pylorus-retro-frames.py). No freely licensed real pharynx footage was found. Each frame is cropped strictly inside the octagonal mask to remove all corner overlays and device text, then resized to 384x384. Frame source IDs, timestamps, lumen centres and segment boundaries are recorded in og.json.

- Dataset: HyperKvasir, labelled videos. https://osf.io/mh9sj
- Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: clean segments selected, cropped inside the octagon, resized.
- Reference: Borgli H, Thambawita V, Smedsrud PH, et al. HyperKvasir, a comprehensive multi-class image and video dataset for gastrointestinal endoscopy. Sci Data 2020;7:283. doi:10.1038/s41597-020-00622-y
- Details are recorded under "realogd" in SOURCES.json.

## Real lesion patches (decals)

The decal-*.png files are lesion patches (8 colorectal polyps across Paris types, 6 LA grade A/B oesophagitis breaks, and 6 LA grade C/D confluent oesophagitis breaks) cut from HyperKvasir labelled images, rotated to orient along the lumen axis, masked with a 20 to 24% soft feathered alpha edge, resized to a 256 px longest side, and indexed to stay under 60 KB. No corner text, instruments, or green scope boxes are included. Metadata is recorded in decals.json.

- Dataset: HyperKvasir, labelled images (`polyps`, `esophagitis-a`, `esophagitis-b-d`). https://osf.io/mh9sj
- Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: rotated, cropped, feathered alpha mask applied, resized, palette-indexed.
- Reference: Borgli H, Thambawita V, Smedsrud PH, et al. HyperKvasir, a comprehensive multi-class image and video dataset for gastrointestinal endoscopy. Sci Data 2020;7:283. doi:10.1038/s41597-020-00622-y
- Source images used for each patch are listed under "decals" in SOURCES.json.

## Lesion approach clips (lx-*.jpg, lx.json)

The `lx-<key>-NN.jpg` files are short far-to-near approach clips (216 frames across 10 lesion classes: `la-A`, `la-B`, `la-C`, `la-D`, `f-Ia`, `f-Ib`, `f-IIa`, `f-IIb`, `f-IIc`, `f-III`, plus duodenal bulb versions `f-Ia-bulb`, `f-Ib-bulb`, `f-IIa-bulb`, `f-IIb-bulb`, `f-IIc-bulb`, `f-III-bulb`), cropped inside the endoscopic view with all captions, logos, timers, arrows, stars, and instruments removed, resized to 384x384, and indexed with lesion centres and radii in `lx.json`.

- HyperKvasir (`la-D`, `f-Ib`, `f-IIa`): Borgli H, Thambawita V, Smedsrud PH, et al. Sci Data 2020;7:283. doi:10.1038/s41597-020-00622-y (https://osf.io/mh9sj, CC BY 4.0). Changes: clean frames/stills selected, cropped inside the octagon, push-in cropped where noted, resized.
- PMC11147669 (`la-B`): Yang Y, Zhang X, Wu K, Zhou C, Huang X. A novel endoscopic approach for the treatment of hiatal hernia combined with refractory gastroesophageal reflux disease. Endoscopy 2024. doi:10.1055/a-2318-3222 (CC BY 4.0). Changes: clean follow-up frames selected, cropped inside the frame, resized.
- PMC12263303 (`f-Ia`): Saegusa M, Fukuchi T, Kondo S, Iwase S, Maeda S. Successful hemostasis of spurting gastric ulcer bleeding using self-assembling peptide gel. Endoscopy 2025;57(S 01):E768-E769. doi:10.1055/a-2627-3791 (CC BY 4.0). Changes: pre-treatment frames selected, cropped to the octagon, resized.
- AI-generated teaching video (`la-C`: the first 1.5 s of a Muse video made from our Gemini la-C image, 10 frames, scope corners filled from the nearby wall).
- AI-generated teaching images (`la-A`, `f-IIb`, `f-IIc`, `f-III` and the six `-bulb` clips; `lx-f-Ia-bulb-loop-00..03.jpg` are four Gemini edits of the bulb Ia image at points of one heartbeat, played as a live spurt where video does not play; `lx-f-IIb-bulb-wash.mp4` is an AI-generated teaching video of the bulb IIb image being washed (6 s, made with Muse from that image with HyperKvasir CC BY 4.0 frames as style references; plays once when you wash, the clot stays); `lx-f-Ia-bulb-spurt.mp4` is an AI-generated teaching video of the same ulcer (6.5 s pulsatile loop, made from the bulb Ia image; scope corners filled from the still), the live spurt by default; `lx-f-Ib-bulb-loop-00..02.jpg` likewise show a slow ooze): made with Google Gemini from text prompts with real endoscopy frames as style reference, reviewed for anatomy, LA grade and Forrest class; not real patients. Changes: cropped around the lesion, gentle push-in, resized.

## Earlier look (Lab home: Look > Earlier look)

Files ending `-v1` (and `tex-flat.jpg`, a plain grey tile) keep the textures and lesion clips from before the December 2026 update so both can be compared in the app: `tex-sq-albedo-v1.jpg`, `tex-sq-height-v1.jpg`, `sq_palisade-v1.jpg` (HyperKvasir, CC BY 4.0, credited above), `lx-la-A-v1-*` (HyperKvasir), `lx-la-C-v1-*` (PMC12202123, Tsai MC et al., Endoscopy 2025, doi:10.1055/a-2615-6258, CC BY 4.0) and `lx-f-IIb-v1-*` (PMC12202128, Al Alawi S et al., Endoscopy 2025, doi:10.1055/a-2610-3096, CC BY 4.0). Changes as described for their originals.

## EndoVision photo atlas

The 954 atlas-*.webp teaching images come from [HyperKvasir](https://osf.io/mh9sj/),
Borgli et al., Scientific Data 7, 283 (2020), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Copies were cropped to reduce overlays, resized to at most 640 pixels, stripped of metadata
and encoded as WebP. SOURCES.json records the original filenames and crop rectangles.
Labels describe the original images. Individual crops still need clinical review.

### Therapeutic mucosa texture (edl67)

`tex-mucosa67.jpg` combines a synthetic Nano Banana texture generated with Antigravity and fine surface detail extracted from `rc-078.jpg`. The generator did not report a model version. The REAL-Colon frame comes from video 001-011, credited above under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Dataset](https://doi.org/10.25452/figshare.plus.22202866). We filtered and blended the detail, matched tile edges and compressed the result as a 512 px JPEG. This texture is for simulated views only.

### 3D view tissue colours (edl72)

The tissue colours of the 3D view are averages fitted to the REAL-Colon and HyperKvasir frames credited above
(`scripts/endolab-tissue-fit.py`). The wet film, crease and pit patterns are made in code.

`wall-colon.jpg`, `wall-gastric.jpg`, `wall-squamous.jpg` and `wall-duodenum.jpg` hold the surface detail of real mucosa, made by
`scripts/endolab-wall-tiles.py` from HyperKvasir photos and video frames already in this folder (the `atlas-polyps`, `atlas-cecum`,
`atlas-ulcerative-colitis-grade-0-1`, `atlas-pylorus`, `atlas-retroflex-stomach`, `atlas-z-line`, `ph-zline` and `og-239` to
`og-271` files the script lists). [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), Borgli et al. 2020, credited above.
Changes: lighting and glints removed, patches cut and joined into seamless tiles, contrast raised. No AI was used.
The 3D larynx wears `og-280.jpg`, the AI-made throat picture described above. So do the lips of the closed upper sphincter.
The 3D ulcers wear the AI-made duodenal bulb pictures described above (`lx-f-Ia-bulb-04.jpg`, `lx-f-Ib-bulb-04.jpg`, `lx-f-IIa-bulb-04.jpg`, `lx-f-IIb-bulb-04.jpg`, `lx-f-IIc-bulb-04.jpg`, `lx-f-III-bulb-04.jpg`), and the crater follows their outline.
