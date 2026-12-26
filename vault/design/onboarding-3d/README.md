# StewardMD 3D onboarding

The first screens a new doctor sees: who are you, your branch, your eight tools, and everything the app can do. In the app as
`onboard-3d.html` (never edit it by hand), `onboard-3d.js` (the app's side) and the pictures in `onboard-3d/`.

## How the pictures are made
Until 2026-12-27 the phone drew simple models live. Now every place and tool is a full 3D model lit by a path tracer (Blender's Cycles,
from Python, on a computer), the way a camera would see it, and the app shows the finished picture. Each picture has a depth
picture beside it. `src/plates.js` uses it to shift near things more than far things as the phone tilts or a finger moves, to ripple
water and to stir leaves. With no graphics chip the same pictures are drawn flat. No three.js in the page any more.

- `render/` the models and scenes. `k.py` materials, shapes, light; `tex.py` printed pictures and signs; `med.py` hospital equipment; `o.py` furniture,
  trees, room parts; `s_duty.py`, `s_phc.py`, `s_a.py` to `s_e.py` the places; `s_t.py` the tools; `cxr.py` the chest film; `angio.py` the coronary films; `skyart.py` the CT room ceiling.
- `python3 s_t.py 1000 36 [tool ids]` computes tools, `./run.sh a icu final 2200 32` a place, `python3 s_e.py cap 860 26` the capsule opening. Four processor cores: about 1 minute a tool, 4 to 8 a place.
- `NODE_DIR=<folder with sharp> node pack.mjs <folder with the PNGs> 80` writes `onboard-3d/*.webp` and `src/pics.js`.
- `NODE_DIR=<folder with esbuild> node build.mjs` writes the page here and at the root. `node check.mjs` checks every tool of `home.js` has one place, plain words, a picture and a working example.
- `node gen-kits.mjs` refreshes the toolkits from `onboard-persona.js`; `gen.mjs` also redoes the example pictures. A new accented letter needs a new font cut.
- After a change bump `?v=` in `onboard-3d.js` and `index.html`.
- `old3d/` keeps the live models that the pictures replaced.

## The steps
0 welcome (the capsule opens on Get started, or straight to all tools), 1 who are you, 2 specialty (12 common ones, search for all 55; only for PG residents, consultants and own clinic),
3 toolkit, 4 what opens first and slide to save, 5 ready. "What StewardMD can do" is one tap from the welcome, toolkit and ready screens. Try plays the tool's swarm story first,
with haptics, then its working example. The dots of the swarm take their colours and places from the tool's own picture.

## Which room each branch gets
Twelve branches have a room of their own. The rest take the closest one. **The owner has not checked this list.**

| Room | Its own branch | Also used for |
|---|---|---|
| Bedside room | Internal Medicine | every medical branch not named below (Nephrology, Neurology, Gastroenterology, Endocrinology and so on) |
| Operating theatre | General Surgery | Cardiothoracic and Vascular, Neurosurgery, Urology, Surgical Oncology, Plastic, Surgical Gastroenterology, Vascular, Endocrine Surgery |
| Labour room | Obstetrics and Gynaecology | |
| Children's room | Paediatrics | Neonatology, Paediatric Cardiology, Paediatric Surgery |
| Anaesthesia room | Anaesthesiology | |
| Fracture clinic | Orthopaedics | Anatomy, Physical Medicine, Sports Medicine |
| Eye clinic | Ophthalmology | |
| ENT clinic | Otorhinolaryngology | Dentistry and OMFS |
| Emergency bay | Emergency Medicine | Trauma Surgery |
| Intensive care | Critical Care Medicine | Respiratory Medicine |
| CT room | Radiodiagnosis | Nuclear Medicine |
| Cath lab | Cardiology | |
| Laboratory | | Pathology, Microbiology, Pharmacology, Physiology, Biochemistry, Transfusion Medicine, Clinical Immunology, Forensic Medicine |
| Talking room | | Psychiatry |
| Cancer day care | | Medical Oncology, Radiation Oncology, Clinical Haematology, Palliative Medicine |
| Evening clinic | | Family Medicine, Dermatology |
| Health centre | | Community Medicine |
| Big hospital | | Hospital Administration |

Before a branch is chosen: student, medical college; intern, night ward; PG resident, duty room; consultant, big hospital; medical officer, health centre; own clinic, evening clinic.

## Rules in force
No single big building. Monitors show shapes, never numbers. Made-up films, traces and screens say Sample or Example. Crosses are green or white, because the red cross is protected. No person is shown.
No network. No em-dash in app text. ResearchMD untouched. Saved setups from the older version still load (`smd-room-demo`), and the page still fires `smd:onboard3d`.

## Tests
`NODE_DIR=<folder with playwright-core and @sparticuz/chromium> node test/flow.mjs` (real taps, swipes and keys; every example; all 168 toolkits), `node test/run-onboard-3d-ui.mjs` (inside the real app page) and `node --test test/onboard-3d.test.mjs` at the root.

## Credits
- Anatomy (heart, brain, bones, muscles, eye, coronary arteries, chest film): BodyParts3D, © The Database Center for Life Science, CC Attribution 4.0 International. Reduced, coloured, rendered. This line must stay in the built file, and on a screen the user can open (the 3D Anatomy About screen has it).
- Inner ear: StewardMD's own model (`patient/labyrinth-1.glb`). Desk plant: Eric Chadwick, © DGG, CC BY 4.0, with a plant by Rico Cilliers, CC0. Vase, chair and skull: Khronos glTF Sample Assets, CC0.
- Trees grown with ez-tree (MIT, Daniel Greenheck). Sky light: Poly Haven, CC0. Blender itself puts no condition on pictures made with it.
- Font: Atkinson Hyperlegible Next, SIL Open Font License 1.1.
