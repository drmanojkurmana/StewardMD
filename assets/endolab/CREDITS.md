# Endoscopy Lab mucosa tiles: Reference

The tiles in this folder (sq_albedo, sq_height, sq_palisade, ga_albedo, ga_height) are made from crops of real
endoscopy photographs in the HyperKvasir dataset (Z-line class), de-lit and made seamless by texture synthesis.
No patient text, dates or device marks are in any tile.

- Dataset: HyperKvasir, labelled images. https://osf.io/mh9sj
- Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: cropped, de-lit, tiled, resized.
- Reference: Borgli H, Thambawita V, Smedsrud PH, et al. HyperKvasir, a comprehensive multi-class image and video
  dataset for gastrointestinal endoscopy. Sci Data 2020;7:283. doi:10.1038/s41597-020-00622-y
- Source images used for each tile are listed in SOURCES.json.

The newer squamous tiles (`tex-sq-albedo.jpg`, `tex-sq-height.jpg`) are quilted seamlessly from clean squamous mucosa
crops in HyperKvasir (`z-line` class, CC BY 4.0). The newer gastric tiles (`tex-ga-albedo.jpg`, `tex-ga-height.jpg`)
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
cropped to the octagonal frame bounding square and resized to 384x384. No frames outside the body or patient text are
included. Frame indices, lumen centres and segment boundaries are recorded in rc.json.

- Dataset: REAL-Colon, video 001-011. https://doi.org/10.25452/figshare.plus.22202866
- Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: withdrawal frames selected, cropped, resized.
- Reference: Biffi et al. 2024, Figshare, doi:10.25452/figshare.plus.22202866
- Details are recorded under "realcolon" in SOURCES.json.

## Real-video OGD

The og-*.jpg files are real upper GI endoscopy frames extracted from five HyperKvasir labelled videos (`67e7ae14`, `3e3a7ac0`, `7940116d`, `e3f6787b` pre-Lugol, and `e8e36826` without scope shaft), ordered top-down from the upper oesophagus through the Z-line into the gastric body. Each frame is cropped strictly inside the octagonal mask to remove all corner overlays and device text, then resized to 384x384. Frame source IDs, timestamps, lumen centres and segment boundaries are recorded in og.json.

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
