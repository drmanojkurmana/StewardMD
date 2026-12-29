# State of the 3D onboarding (read this first)

**2026-12-28, evening: every tool explains itself.** Owner: understanding each tool "less than 3/10", "Old intro had it more", two looks felt broken. Then: no 3D work now, only the flow.
- Part 1, a sample for him: the first three tools run one at a time in the room (README, "One tool at a time"), a doctor's day after them, Neurology in the Medicine ward, no "Another department", no Skip among the roles.
- His answer to the sample: tools must show their wow feature, not only MCQs. Neûron now runs the real Lesion Lab, Guides opens a real protocol, Calculators is the Glasgow Coma Scale. `BEST-FEATURES.md` lists all 54 and waits for his corrections.
- On the loading screen Skip appears only after one minute, and only while the download is unfinished.
- Part 2 waits for his yes: own words for all 54 tools, every specialty mapped to a room, and the steps after the tour in the same look. The older screens still in `src/main.js` (steps 4, 5, 6) go then.

**2026-12-27: rebuilt as live 3D with light worked out beforehand.** Owner: "I want pur 3d models everywhere to look this real ... not as a pictures but 3D model world".
How it works and how to build it: `README.md`. Owner's rules for it:
- Real buildings inside the capsule; Get started shows them; choosing a role goes into the building and its room.
- Each department has its own room; one hospital, one continuous shot, no fade or blur, straight zoom into the building.
- Tool labels never cover a tool (liquid glass labels). A place already made is never thrown away, it is reused.
- The primary health centre stays simple. The superspeciality hospital has a helipad and every department. ONCQIS has chemotherapy, linear accelerator, PET CT and proton rooms.
- The swarm stories and the haptics stay.
Calls made for him to review are listed in the pull request. `REVIEW.md` is still unsigned by a doctor.

Everything below is the history of the version before it.

## Before 2026-12-27

**2026-12-26, owner: "merge ship it, all linked, stronger haptics".** It is in the app now: `onboard-3d.html` and `onboard-3d.js` at the root, hooked into step 10 of `onboard-v2.js`, flag `smd_ob3d`. `build.mjs` writes both copies;
after a change bump `?v=` in `onboard-3d.js` and `index.html`. Haptics go through the app's own engine one step stronger (`src/touch.js`). See `vault/decisions/Decisions.md`.

Two things only the iPhone engine shows, so look there after a change (serve `index.html` without `upgrade-insecure-requests`, or Safari loads nothing from localhost): Safari adds noise to
2D canvas pictures, which stacked see-through clouds turned into speckle (they are computed now); and it does not pass the app's page zoom (Display size, 0.95 on phones) into a frame (`onboard-3d.js` cancels it).

Older decision, now superseded (audit 3, 2026-12-25): CHANGE THE DESIGN FIRST. Not in the app, not merged, not shipped. Owner has not tried it on a phone.
One branch: `claude/keen-dijkstra-8i544v`. Private preview: claude.ai artifact 33c51375-89af-47c0-8658-031cbe1ba41c.

Rules in force: no single big building; each role its own place and sky; tools never float; abstract faceless figures; no invented figure,
dose or source; Sample or Example on anything made up; Tokos emergencies are drills; ResearchMD untouched; old teal to sand gradient kept
on the opening; three.js from `vendor/three` only; no network; no em-dash in app text.

Map: `src/data.js` (places, 52-tool map), `src/tries.js` + `src/try.js` (examples), `src/tools*.js` (objects), `src/worlds.js` (places),
`src/pill.js` (the capsule opening), `src/stage.js` (sky, light, blur), `src/main.js` (steps), `gen.mjs` (app data), `check.mjs` (map check).
Build: `NODE_DIR=<folder with esbuild> node build.mjs`. Tests in `test/` (Playwright): `flow.cjs A|B|C|D|E` (63 checks),
`try1.cjs <part> <of> <height>` (every example, fit), `sizes.cjs`, `con2.cjs` (contrast), `pa.cjs` and `pb.cjs` (speed), `shots2.cjs` (screenshots).

## Audits 3 and 4: done
Ready screen is one cream sheet with the place filling the space above it (no card, no leather, no medal, Replay is a quiet link). Arm and skin block rebuilt in
`src/tools4.js`. Sideways phones have their own two-column layout. File cut from 1048 to 839 KB. `REVIEW.md` is a sign-off checklist by clinical risk.

## Audit 5: done
Skin screen rebuilt (`src/derm.js` paints the mole, the cut face and the surface; `skin()` in `src/tools4.js`): a contact dermoscope stands on the skin and moves
onto the mole at the first tap, five ABCDE signs, a 5 mm scale. `test/try1.cjs` now also fails when a panel covers the title.

## CI on the draft pull request (checked 2026-12-26, head 30b3d6f7d, run 51871479166): NOT green
Every file in the pull request is inside this folder, and none of the failing tests reads this folder.

| Failure | Cause | Evidence |
|---|---|---|
| unit: `android-touch-action` "cache tokens bumped with -and2" | main | same failure on main `f4b46d7b0` (run 51863974803) and `024322eed` (run 51852671883), and on two other pull requests |
| unit: `prep-sound` "flag-off regression" | main | same |
| unit: `prep-why-chips` "cache-busting" | main | same |
| unit: `clinic-app` "two devices converge through the REAL Drive adapter" | chance | it fails if random encrypted text contains "Bob"; 8 of 750 runs of main's own code did; it passed on this branch's previous head |
| `endoreport-ui` "webSocketDebuggerUrl" | runner | Chrome did not start within 12 s; same error on another pull request (run 51851636100); passes in full locally on 30b3d6f7d |

**Next head `9d3650fd2` (run by GitHub on 2026-12-26): still NOT green.** `clinic-app` and `endoreport-ui` passed, as predicted. The three main failures remain.
`settings-v2-ui` passed its own test, then hit the 20 minute limit while checking out an older commit for its "before" pictures; no assertion failed.
Owner's decision (audit 6): leave main alone, do not fix these three.

The first three began with main commit `024322eed`: the version marker became `prep288-premtrans1`, and those tests accept only `prep` plus digits.
Fixing them means changing main's files or tests, outside this folder, so nothing was touched. `atlas-ui` finished green.

## Audit 6: done
- Smallest iPhone (320 x 568): the 3D skin now shows before and after answering; the five signs sit in two columns.
- The mole carries its measured width (8 mm, computed from its own outline) instead of a loose 5 mm ruler, which could be read as the mole's size. The result line
  says 8 mm is over 6 mm, and that a smaller mole can still be melanoma.
- First opening of the skin made about 3 times quicker. An earlier note said 0.5 s; that counted the script only. The full pause was about 0.9 to 1.2 s.
- A crash was found and fixed before it was ever pushed: opening the skin after the mole had already been painted.
- "Person with a laptop" beside the skin block: the old and new screenshots were searched at raised contrast, and the live screen was listed element by element
  (one picture, the mole; one canvas; one 3D object; no background images). It is not in the product screen, so there was nothing to remove.

## Audit 7: done
- **SknX.** The skin now fills the width and curves like a forearm (no block, no cake); a round sample stands on the pedestal elsewhere. Contact dermoscope: clear cone and
  millimetre ring resting on the mole, white body, focus ring, black eyecup, ribbed handle; it never leaves the mole. Follicles curve, narrow and end in the deep dermis;
  the oil gland opens into the canal through a duct; the small muscle joins below it; sweat glands are coiled with a duct to a pore.
  Mole: two nets of different mesh, uneven thickness and gaps. The blue-grey patch was removed rather than labelled.
- **EndoVision** (picked as the next weakest: its ulcer looked like an eye on a dartboard). Painted stomach view with folds, wet light and an ulcer with a raised vessel;
  drag to bring the opening into the ring, then the scope moves in, then the parts are labelled. The 3D monitor shows the same live picture.
- `test/try1.cjs`: the picture inside the scope window is exempt from the off-screen check, because it is larger than its window on purpose. The window is still checked.
- Next weakest: ThoreX AI (the drawn chest film is crude), then Ward Sync (small object).

## Audit 8: done
- **ThoreX.** The chest film is computed like a real one: for each point it adds up soft tissue, air, bone and blood, then develops it. Right side on the reader's left (marked R),
  right dome higher, aortic knob, pulmonary trunk, left ventricle, hila (left higher), ribs front and back, level collar bones, carina, stomach gas. Heart 13.4 of 29 cm.
  The finding is a hazy patch low in the right lung with a few air-filled branches.
- **Ward Sync.** A ward of eight numbered beds that follows the example: amber for new, green once seen. The list now really holds eight patients (it held five).
- **EndoVision.** The close-up is painted at its own size instead of being enlarged. **SknX.** Opens complete, no fill-in; the mole is clearer under the glass.

## CI on head `d657caa43`: NOT green, nothing of ours
Only `unit-tests` failed, the same 3 of 19,670 as main (`android-touch-action`, `prep-sound`, `prep-why-chips`, broken there since `024322eed`). All others passed.

## Audit 9 (new desktop session, 2026-12-26): done
- **Order changed.** Seen at full size, the weakest hero was Neûron, not Hospital: its brain was a noise pattern with an eye-like swirl and no real gyrus, on a screen that asks where the lesion is.
- **Neûron.** Real cortex, cerebellum and brainstem from the app's own atlas (BodyParts3D, CC BY 4.0). The lesion lights the lower motor strip and the back of the inferior frontal gyrus, stays above
  the Sylvian fissure, and stays dark until the answer. Position measured from the named gyri, not guessed.
- **Documents.** The stamp used to cover the word "consent" in the subtitle; the tests cannot see 3D objects, so they passed. Fixed, and the seal is a teal tick (it was a white cross on red).
- **Hospital.** A cutaway of three floors that follows the example: 12 chairs and token 25, 3 ICU beds with bed 3 flagged, 8 ward beds with 3 new. The tapped floor lights up.
- **Review content.** The example's own draft line on a sloped desk; approving signs and seals it, sending it back adds a comment flag.
- **EndoVision and SknX, zoomed.** Two things noted as fixed were not: the ulcer base had square blocks (a grid in the painter's noise, not compression) and the mole's network looked like cracked
  earth. Both repainted. The skin's fill-in really is gone.
- Known and left: on the smallest iPhone (320 x 568) several finished examples, Neûron among them, hide the 3D object for lack of room, so the lit lesion is not seen there.
- Known and left: `test/try1.cjs` cannot see an object that covers text. Look at the pictures.
- Checked on this build: 63 of 63 flow checks; 52 examples at 4 sizes with no problem; 63 layout screens with no problem; lowest text contrast 4.53; new objects looked at on the lowest picture quality.

## Owner's correction, 2026-12-26: the opening must look like a capsule. Done
The opening was two thick letter frames with an S across them; nobody read it as a pill. It is now a real two-part capsule (`src/pill.js`): a clear glass half with the place inside, a glossy amber
half with a rolled lip, a locking ring and the SMD mark as its imprint. A tap twists it, the halves slide apart and the place grows out. All six places fit inside. The lamp in a place is scaled
with the place, because the night ward was washed out behind clear glass. Do not go back to the letter shapes.

## Audit 10 (2026-12-26): done
- **Capsule, place size.** Looked at full phone size: the place was small and high and the amber half ruled the picture. The place is now 11% larger and lower, the join sits lower, and the imprint
  follows the round end (it used to hang off it). The capsule leans less (.23, was .36) because the tall rooms came through the glass when they grew.
- **KardiQ X.** The real heart from the app's own atlas (BodyParts3D, CC BY 4.0): hollow chamber walls, leaflets of all four valves with chordae, papillary muscles, great vessels, coronaries and
  cardiac veins (`src/heart.js`, data from `bake-heart.mjs`). It beats at the rate on the slider, atria first. On the first slide the front lifts away along one frontal cut and the four valves show.
- **Labels.** Three on each side, real page text. Each points to a spot the bake measured to be in plain sight through the whole swing; the bake stops if one is not. They hide when the heart is turned
  away or there is no room (375 x 667 and smaller, sideways phones).
- True limits: the left atrium lies behind the cut and is not labelled open; leaflets do not open and close (the atlas has one position, moving them would be invention); a fine join line shows
  round the ascending aorta, where two atlas parts meet; the trimmed vessel ends are ours.
- Checked on this build: 63 of 63 flow checks; 52 finished examples at 320 x 568, 375 x 667, 667 x 375 and 390 x 844 with no problem; 63 layout screens with no problem; lowest text contrast 4.53.
  Opening KardiQ X on this Mac, processor slowed 4 times: longest pause 71 ms the first time, then 20 to 25 (the toy: 19 to 21).
- `bake-mesh.mjs` holds the steps both bakes share. `src/brain.js` came out byte for byte the same.
- **Tokós** (asked for by the owner, same day). The clay figure holding a bundle is gone. In its place a CTG monitor (`src/ctg.js`): sloped desk unit, ultrasound and tocometer transducers in the colour of
  the trace each records, paper with heart rate on the left and contractions on the right, newest at the slot. Screen, paper and the question draw the same ten minutes (`ctgAt` in `kit.js`);
  the red lag lines appear on the screen after the answer. The atlas is an adult male and the app has no licensed fetus or pregnant uterus, so none was drawn.
- Next weakest: RadioAnatome (small object, slice hangs in the air).

## Owner's correction, 2026-12-26 (evening): bring back the swarm stories. Done
The owner: everything cool in the live onboarding had gone and "everything looks like a mcq". That was right: the Try screens had replaced the app's own swarm stories with quizzes. **Do not flatten them again.**
- **Try now plays the tool's own story first**, from `onboard-story.js` and `onboard-tales.js` (`story-in.mjs` reads them at build time and never edits them; it stops if they change). PrepNucleus plays its
  full ten-scene intro with haptics. 49 of 52 tools have a story; AnatoMotion, EndoVision and CME Credits have none and open their example at once. Skip and Escape lead to the example.
- **Mixed in** (`src/story.js`): the 3D object comes apart into the dots, the page's sky turns to night behind them, and at the end the dots gather into the next object.
- **Fits any screen:** the shape takes the space the text leaves; sideways it stands beside the text.
- **Haptics:** the app's own `SMD_HAPTICS` when present. In a browser, vibration on Android; on an iPhone only a switch tick, not confirmed by anyone yet.
- **Real phone, for the first time** (Pixel 9, Chrome, larger display size, 329 x 641): 60 frames a second at the best picture level on every screen measured, longest pause 142 ms (opening the toolkit).
  It showed a bug the emulator missed: after an answer the 3D object vanished on compact screens, because the space was not measured again when the sheet kept its height. Fixed. The story itself was not timed on the phone.

## CI on head `f38837394`: 3 of 19,670 fail, none ours (names read from the log)
`android-touch-action` "cache tokens bumped with -and2", `prep-sound` "flag-off regression", `prep-why-chips` "cache-busting". GitHub tests this branch merged with today's main; main's `024322eed`
brings the failures. On this branch by itself the three files pass (27 of 27). Every changed file is inside this folder and no test reads it. Main is left alone (owner's decision).

## Rating: 8 of 10 (design). Not ready to ship.
The heart is no longer a toy. Tokós is a real machine and the stories are back. Still 8: RadioAnatome is weak, no doctor has signed, and only one real phone has been measured.

## Owner-only blockers (work goes on without them)
1. The owner tries it on their own phones (`#speed` at the end of the link shows live frames).
2. A doctor's signature on `REVIEW.md`, and the owner's decision on the live vancomycin infusion time at its top.

## Open
1. URGENT, live app: vancomycin infusion time, `onboard-demos.js` lines 821 and 824. Top of `REVIEW.md`. Do not change it without the owner's word.
2. A doctor signs `REVIEW.md`. Nobody has. Owner-only blocker.
3. Speed on an older or cheaper phone. The Pixel 9 holds 60.
4. Owner decides whether it goes into the app, behind an off switch. Nothing is merged or shipped.

## The app's own tools inside the sheet (28 Dec 2026)

`src/own-tools.js` opens the real screen of a tool inside the sheet, instead of an example of ours. One entry per tool:
`box` (the id of the tool's own root, so its styles and code work unchanged), `load`, `go` (opens the right screen), `css` (what to hide, kept inside the box),
`h` (tallest it needs), `say` (the steps: `t` what to do, `on` the control to touch, `ms` how long to look, `pre`, `v`, `type`, `play`, `when`, `see`), `close`, `keep`
(the tool's saved settings, put back when it closes). Nothing medical is written there. Psyche's reminder is switched off, or the tour would set a real alarm.

- Real screens: Otos, Tokos, Anaesthetica, Osteon, Psyche, CliniX, EndoVision, KardiQ X (its Echo Lab page in a frame, only the two free views). Neuron has its own code in `labs.js`.
- RadioAnatome is recorded (`src/levels.js`), because its 3D body comes from the server. AnatoMotion keeps our arm with the tool's facts, because its 3D pack opens only after sign-in.
- `src/real-tools.js` is something else: the sizes of the baked table models.
- All the files these tools need are already in the phone bundle. `scripts/build-www.sh` now keeps two small files (0.2 MB) that it used to drop.

## Every specialty, and the steps after the tour (29 Dec 2026)

- The app knows 56 specialties (`onboard-tales.js`). 16 are the first list; "More specialties" opens all of them, A to Z. `ALSO` in `src/data.js` gives each of the other 40 the closest existing room; toolkits come from the app's own list through `kits.mjs`, which stops if a specialty has no room. No specialty leads back to the older steps.
- The older steps still run in two cases: a phone that cannot draw the 3D, and Skip after a minute of waiting. They, the setup, the Pro step, sign-in and registration now have the start-up screen's green, glass panels, cream buttons and the same type (`onboard-flow.js`, off with `smd_ob_teal` = "0").
- After the tour the setup shows the role and specialty in one line with Change, and does not ask them again.
- `test/run-onboard-3d-ui.mjs` presses on through the walk and the story, so it finishes on a slow machine.
