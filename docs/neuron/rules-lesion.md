# Neûron Lesion Lab: the rules the model uses

Status: AI draft, waiting for approval. Code: neuron-models/lesion.js. Check table: check-lesion.md.

1. All sides are the patient's own. The patient's right is on the left of every section, as on a scan.
2. Motor fibres and the vibration and position path cross in the lower medulla. Pain fibres cross in the cord within two segments of entry.
3. Lower face: driven by the opposite side of the brain. Forehead: driven by both. A lesion of the nerve or its nucleus weakens the whole face on its own side.
4. Upper motor neuron lesion, late: stiff, brisk jerks, plantar up. First hours in a brain lesion: floppy, jerks reduced, plantar already up. First days in a severe cord lesion: floppy, jerks absent, plantar silent, retention.
5. A pyramidal lesion weakens arm extensors and leg flexors most (one grade more than their opposites).
6. Root shares: shoulder C5 (C6); biceps C5, C6; triceps C7 (C8); wrist up C6, C7; fingers up C7, C8; grip C8, T1; finger spread and thumb T1, C8; thigh up L1 to L3; knee straight L3, L4; knee bend L5, S1; hip out L5 (L4, S1); foot up L4, L5; big toe L5; foot in L4, L5; foot out L5, S1; foot down S1, S2.
7. Jerks: biceps C5, C6; supinator C6 (C5); triceps C7 (C8); knee L3, L4; ankle S1.
8. Language sits in the left hemisphere and lasting neglect follows right-sided lesions. This is a simplification: it holds for nearly all right-handed people.
9. Radial nerve lesions are at the spiral groove, ulnar at the elbow, median at the wrist, peroneal at the neck of the fibula.
10. Left out on purpose: gait, tremor, coma, brain death, Opalski and other rare variants, partial recoveries.

Pictures: the sections and the face are original line art. The body is the CC0 MakeHuman figure made for Anaesthetica (narke/derm), coloured by dermatome after Keegan and Garrett (1948).

Rebuild after a content change: `node tools/neuron-diagrams.mjs` (lesson pictures), `node tools/tokos-learn-index.mjs neuron/learn` (lesson index; it also rewrites docs/tokos/competency-coverage.md, so restore that file), then bump `nrnN` in neuron-loader.js and index.html.
