# AnatoScale Provenance

Asset inventory, SHA-256 digests, and verbatim credits for the AnatoScale multi-scale 3D viewer inside RadioAnatome.

## Credits

- Anatomy meshes: `BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 Japan`
- Organs and whole body (`glb-*`): `Organ models adapted from Z-Anatomy (based on BodyParts3D), CC BY-SA 4.0`. Built by `atlas-pipeline/anatoscale_organs.py`, installed by `anatoscale_organs_pack.mjs`. The skin outline, jejunum, ileum, rectum and nine small muscles are carried over from the earlier BodyParts3D packs, fitted onto the new skeleton.
- Molecular coordinate sets: `Molecular coordinate sets built from wwPDB entries (CC0), cited per structure.`

## Pack Summary

- Source: Z-Anatomy FBX files (CardioVascular41, VisceralSystem100, SkeletalSystem100, MuscularSystem100, NervousSystem100, Joints100, LymphoidOrgans100) for the models; `learnyourbiology-atlas-models-clean` for the molecules
- Output directory: `atlas/anatoscale/`
- Total packs: 26 (4 whole body GLBs, 6 regional organ GLBs, 16 molecular JSON files)
- Named muscles: 201
- Total raw bytes: 33,934,826 (32.36 MiB)
- Total gzip bytes: 22,484,901 (21.44 MiB)

## Asset Table

| Group | ID | Packed file | Raw bytes | Gz bytes | SHA-256 (gz) | Geometry | Credit / Source |
|---|---|---|---:|---:|---|---|---|
| Whole body GLB | `body` | `glb-body.55f26b65.bin.gz` | 6483496 | 4353498 | `55f26b65d8b3e69bcbbf38096c08a7e21da3389dd15216930f6d0d417ddf87ff` | 26 parts, 468702 triangles | Adapted from Z-Anatomy (based on BodyParts3D), CC BY-SA 4.0 |
| Whole body GLB | `body_extra` | `glb-body_extra.34b14ddc.bin.gz` | 946976 | 703518 | `34b14ddc822fab406acc6709539f373609a4b755feaf4272c3be37b75f7b6f9d` | 7 parts, 78349 triangles | Adapted from Z-Anatomy (based on BodyParts3D), CC BY-SA 4.0 |
| Whole body GLB | `vessels` | `glb-vessels.3910e130.bin.gz` | 2003924 | 1465509 | `3910e130b0ee0895d0a3d72e958bf8617912004379b7147deec683a81bb15b4e` | 4 parts, 161078 triangles | Adapted from Z-Anatomy (based on BodyParts3D), CC BY-SA 4.0 |
| Whole body GLB | `muscles` | `glb-muscles.860bcf20.bin.gz` | 5136020 | 2708428 | `860bcf2095094ce413994a5050baa04886c11a9694f4121bda0d765eaa737d53` | 1 parts, 232416 triangles | Adapted from Z-Anatomy (based on BodyParts3D), CC BY-SA 4.0 |
| Organ GLB | `brain` | `glb-brain.2419d7d1.bin.gz` | 3206884 | 2504035 | `2419d7d1eb96628816cbaa7aeadea371fd500a67e61e11e02bf6ccc39be1b369` | 51 parts, 261493 triangles | Adapted from Z-Anatomy (based on BodyParts3D), CC BY-SA 4.0 |
| Organ GLB | `heart` | `glb-heart.074b5070.bin.gz` | 2001092 | 1588819 | `074b5070e0bad226aa75500fe51c17201896fbb66b45c735eab62cb989ba765e` | 72 parts, 147159 triangles | Adapted from Z-Anatomy (based on BodyParts3D), CC BY-SA 4.0 |
| Organ GLB | `lungs` | `glb-lungs.0a9f0d88.bin.gz` | 2373660 | 1797716 | `0a9f0d889d069be834224e1ff25d2b4fd5d334138ec05681c1816caee9383150` | 49 parts, 188074 triangles | Adapted from Z-Anatomy (based on BodyParts3D), CC BY-SA 4.0 |
| Organ GLB | `liver` | `glb-liver.abe285b0.bin.gz` | 1117744 | 869363 | `abe285b07a731e2969175a8b40752db58d16dba297074da4c721bb86668d69eb` | 21 parts, 85680 triangles | Adapted from Z-Anatomy (based on BodyParts3D), CC BY-SA 4.0 |
| Organ GLB | `gut` | `glb-gut.f6a6060c.bin.gz` | 2478232 | 1992944 | `f6a6060c93ff9ad7985ef58d0ebf2c01f22ba15e44e815ab801d1a99a9505166` | 34 parts, 195258 triangles | Adapted from Z-Anatomy (based on BodyParts3D), CC BY-SA 4.0 |
| Organ GLB | `organ` | `glb-organ.6126a633.bin.gz` | 1200916 | 938573 | `6126a633ca714433dc3d2fa0c83e71152f5c07dd7f69d0321da3a5392c84e310` | 22 parts, 92037 triangles | Adapted from Z-Anatomy (based on BodyParts3D), CC BY-SA 4.0 |
| Molecule JSON | `albuterol` | `mol-albuterol.b515aec9.bin.gz` | 344022 | 168890 | `b515aec96b5589d5ecb3b8dfe30f1fdbdd9364d7caa63fb87d094edeb259313a` | 6,852 tris (cut/primary) | PDB 7DHI (human beta-2 adrenergic receptor with salbutamol and the Gs protein). Nanobody left out. |
| Molecule JSON | `amlodipine` | `mol-amlodipine.f0ad2967.bin.gz` | 459405 | 228694 | `f0ad296747164b31e8609890d7fb7f4ab69ddbf31465cdf755f434b294289f2f` | 14,080 tris (cut/primary) | PDB 7JPX: rabbit Cav1.1 alpha-1S with amlodipine (6UB), cryo-EM 2.9 A. Chain A only. |
| Molecule JSON | `apixaban` | `mol-apixaban.917c3091.bin.gz` | 165580 | 82212 | `917c3091eecdd7c4968655fbf81885e887cc46a44a9981bb81d95f631e05419d` | 5,932 tris (cut/primary) | PDB 2P16 (human factor Xa with apixaban). Heavy chain A and light chain L. |
| Molecule JSON | `gabapentin` | `mol-gabapentin.1bf8bb31.bin.gz` | 799467 | 421729 | `1bf8bb31ee22ea13f7aabd8eb5939ff2fadd7b50759e03229e40ac6796e5b1f8` | 25,000 tris (cut/primary) | PDB 8FD7: human Cav1.2 alpha-1C (K), beta-3 (C), alpha-2-delta-1 (D) with gabapentin (GBN), cryo-EM 3.1 A. |
| Molecule JSON | `ibuprofen` | `mol-ibuprofen.da2c2701.bin.gz` | 386550 | 196475 | `da2c27012e73df13fadee9afdc7e4093cbfb0ffaa15308f8e5a0f313453fbd2f` | 13,638 tris (cut/primary) | PDB 4PH9 (mouse COX-2 with ibuprofen) and 3HS5 (with arachidonic acid), chains A and B. |
| Molecule JSON | `levothyroxine` | `mol-levothyroxine.b5b3f27e.bin.gz` | 151852 | 73771 | `b5b3f27e4f5216ba982b4d4584914358f04e0c5ee75c5cb9815b84088991972e` | 5,424 tris (cut/primary) | PDB 1XZX (human TR beta with T3) and 1Y0X (with T4), superposed by C-alpha. |
| Molecule JSON | `lisinopril` | `mol-lisinopril.c2c5138e.bin.gz` | 263421 | 132308 | `c2c5138e923ba0d5837e4f56732625a47480be69a44909f7aa0c3be96b067739` | 9,548 tris (cut/primary) | PDB 1O86: human testis ACE (the same as the C-domain of the ACE on blood-vessel walls) with lisinopril. |
| Molecule JSON | `metformin` | `mol-metformin.49a55490.bin.gz` | 1182041 | 602347 | `49a55490e3474c83e6397db30d725856c37e55148417d2eaa14e78f736cd66e8` | 42,000 tris (cut/primary) | PDB 8ZSL: pig complex I (from the respirasome) with metformin and CoQ10. |
| Molecule JSON | `methotrexate` | `mol-methotrexate.f0e5bffd.bin.gz` | 186820 | 86176 | `f0e5bffd620a6ed1c5208959d94fe12e3b3f6470975d80952319ea606f90fe18` | 6,444 tris (cut/primary) | PDB 1U72 (human DHFR with methotrexate and NADPH) and 4M6K (with folate), chain A. |
| Molecule JSON | `mito` | `mol-mito.85531dae.bin.gz` | 929087 | 563271 | `85531dae74143f9274fc339c1d7c50beb1160b7ebfb49293fd3c163431d0d3aa` | 69,600 tris (cut/primary) | PDB 5XTH (human respirasome), 8GS8 (human Complex II), 8H9S (human ATP synthase), 3ZCF (human cytochrome c); OPM orientations for 8GS8 and 8H9S. |
| Molecule JSON | `nucleosome-1kx5` | `mol-nucleosome-1kx5.b7515636.bin.gz` | 288549 | 101743 | `b7515636bb09dff967295d8ffe68e17e4f42ad37bed1cbe8a7ebe171f5c21467` | 13,607 atoms | PDB 1KX5 (Davey et al. 2002, 1.9 Å nucleosome core particle) |
| Molecule JSON | `oct1` | `mol-oct1.5929058d.bin.gz` | 612631 | 298713 | `5929058dc096224314d7a1ef5454a224e6736d9cab3b507740174581a99f4717` | 11,512 tris (cut/primary) | PDB 8SC4 (human OCT1 with metformin, open to the cell) and 8JTS (open to the blood), superposed by C-alpha. |
| Molecule JSON | `sertraline` | `mol-sertraline.cbc1b366.bin.gz` | 271897 | 135305 | `cbc1b366fe58abd2663a8e23a91512f94ed0f68c7a7b1dee207c1cf56f509616` | 10,016 tris (cut/primary) | PDB 6AWO (human SERT with sertraline) and 7LIA (with serotonin), superposed by C-alpha. Chain A only. |
| Molecule JSON | `statin` | `mol-statin.fc1313bb.bin.gz` | 587404 | 301081 | `fc1313bb7f3325095d3d13d3973d203f33dadf42bfa6d11021df32bc02bee54e` | 20,820 tris (cut/primary) | PDB 1HWK (human HMG-CoA reductase with atorvastatin) and 1DQA (with HMG, CoA and NADP+), superposed by C-alpha. |
| Molecule JSON | `tamsulosin` | `mol-tamsulosin.fd73bbd7.bin.gz` | 217686 | 104799 | `fd73bbd723716d2ccee6830101c166685fa4380e9ac3ca1349ae2ccf1ca1dbe8` | 7,632 tris (cut/primary) | PDB 7YMJ (human alpha1A-AR with tamsulosin) and 7YMH (with noradrenaline), receptor chain A only. |
| Molecule JSON | `warfarin` | `mol-warfarin.bcab0df7.bin.gz` | 139470 | 64984 | `bcab0df763005a883568601b9f66bd969d4d3aac1bd7314488f9e137c651a417` | 4,870 tris (cut/primary) | PDB 6WV3 (human VKOR with warfarin) and 6WV5 (with a vitamin K1 adduct), VKOR residues 1-155 only. |
