# AnatoMotion body surface — provenance and licence

Owner route, 2026-12-25: CC0 MakeHuman render for body + hands (face micro-motion is a later own shoot).
Licence research: no lawful CC photo library exists for this; see the Phase 3 licence report kept with the
project notes. No photo dataset, stock frames, SMPL/SMPL-X/MANO/AMASS, Z-Anatomy skin, community assets,
textures, or competitor assets are used.

## Assets used (core only, verified CC0 per file)

Downloaded 2026-12-25 from the official MakeHuman repository
(https://github.com/makehumancommunity/makehuman, master):

| File | Source path | Licence evidence | sha256 |
|---|---|---|---|
| base.obj | makehuman/data/3dobjs/base.obj | header: "This asset was explicitly released as CC0 in september 2020", copyright Data Collection AB, Joel Palmius, Jonas Hauquier | 8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c |
| default.mhskel | makehuman/data/rigs/default.mhskel | `"license": "CC0"`, copyright Data Collection AB, Joel Palmius, Jonas Hauquier | 99f179bce0aa850b45d4191a1d0d234c5851f881c057439470ded3bddf729a24 |
| default_weights.mhw | makehuman/data/rigs/default_weights.mhw | `"license": "CC0"` | 0f3641d651ae3d00ad6b4ccee43142edb109d3bd909d27d9e4139ef1beed8625 |
| LICENSE.ASSETS.md | repository root | CC0 1.0 Universal text | f6089cba01cb570a24712b41ab8a586ccd3cc5ef53dc266ca50b95c288956d2c |

CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/ — commercial use, modification and
redistribution allowed, no attribution required. Attribution is shown anyway in About AnatoMotion:
"Body surface: MakeHuman core assets (base mesh, default rig and weights), CC0 1.0, posed and rigged
by StewardMD."

Only the `body` group plus the CC0 eye and upper-teeth helper groups of base.obj are used. No skin
texture, hair, clothes or community asset is used; the surface is one plain skin material.

## What StewardMD did to it

`atlas-pipeline/anatomotion_surface_build.py`: posed the A-pose mesh into anatomical position with
authored upper-arm/forearm/wrist rotations (palm forward, thumb lateral), scaled decimetres to metres,
aggregated the MakeHuman bone weights onto the existing AnatoMotion segment rig per limb scene
(upper limb, lower limb, trunk, head/neck), and recorded the posed MakeHuman joint centres so the
surface skeleton rotates fingers about their own joints. The same authored clinical movements drive it
(neck, shoulder, elbow, wrist, trunk and breathing, hip/knee/ankle, fist/hook/power/precision grips,
thumb opposition, finger spread), with the same playback scrub, reverse, speed and ghost pose.

Known limits, stated plainly: MakeHuman proportions differ a little from the BodyParts3D rig (the arm is
shorter), so the skin sits close to, not exactly on, the muscle layer; the chosen muscle is ghosted over
the skin. Face micro-motion is not in this pack; existing facial markers stay as they are.

## Pack rules

Manifest `anatomotion/surface.json` is in git. Geometry `surface.<sha8>.bin.gz` follows the existing pack
rules: server only on R2 through the signed-in bank route, cached on the phone, never in git and never in
the OTA bundle. Upload (owner step, from a checkout that has the pack file in `anatomotion/`):
`npm run build:www`, then `node tools/upload-app-media.mjs --yes --only anatomotion`, then
`node tools/upload-app-media.mjs --check --only anatomotion`. Until that upload, the Body surface toggle
says plainly that it is not available yet and nothing else changes.
