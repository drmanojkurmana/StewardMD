# PocketSteth pictures (assets/pocketsteth/*.webp)
Drawn from the shared 3D patient (patient/man-exam-1.glb, a made-up person, MakeHuman CC0; see tools/patient/README.md).
`body.html?who=man-exam&view=chest|sitting|supine|side` in Chrome with a clear background; camera calls are in render-jobs.json.
Chest: 1280x1120, cropped to x 0.10-0.90, y 0.14-0.86. The site positions in pocketsteth.js are fractions of that crop, set from the
notch, the nipple line (4th space) and the midline, so they must be placed again if the crop or camera changes.
