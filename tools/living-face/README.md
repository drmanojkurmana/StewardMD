# How the living patient is made

Authoring only; nothing in this folder ships. Python 3 with numpy, numba, scipy, opencv, pillow and bpy (Blender as a module), and Node.

Run in an empty work folder:

1. `ict.py` reads a clone of ICT-FaceKit (MIT) and writes `ict.npz`. Set `R` at the top to the clone's `FaceXModel` folder.
2. `build.py` mixes the three people, cuts the mesh and packs `out/morphs-1.bin` and `out/<who>-1.bin`. The mixes are at the top. A new person is a new row of weights.
3. `skin.py <who>` paints the skin, its relief, the mask and the creases; `eye.py` paints the irises and the sclera. All of it is code, no photographs.
4. `dump.mjs <who>` writes the smoothed head with the eyes open and shut, then `ao.py <who>` works out the shade in the folds with Blender Cycles.
5. The pictures are turned into webp (quality 80 to 91) and go to `/living-face/` with the packed files. Raise `V` in `living-exam.js` and the `?v=` in the two imports of `living-face.mjs` and in `ASSET.url`.

To look at it: serve the repository and open `tools/living-face/view.html?who=arjun&cam=face&s={"w":{"mouthSmile_L":1}}` (one picture), `try.html?k=n` (the whole screen with a bare host) or `sheet.html?js=["set('cn3','L')"]` (many signs in one picture).

Conventions: right and left are the patient's. An eye's x is plus to the patient's right, y is plus up, t plus is intorsion. Lids follow the gaze by themselves. In the head's own space one unit is a centimetre and x is plus to the patient's LEFT.
