# Otoscopy rules (Otos ear module)

Rules E1 to E28 govern the 3D ear view, procedural drawing coordinates, examination technique and finding definitions for `otos/ear/findings.json`. All positions are for the RIGHT ear as seen by the examiner looking straight down the canal. The LEFT ear is the exact mirror across the 12 to 6 o'clock vertical axis.

Use plain hyphens only in identifiers and ranges written with `to`. British spelling applies throughout.

## Canal anatomy and examination technique

**E1. Adult external auditory canal (EAC).** Total length is about 25 mm from conchal bowl to tympanic membrane. The lateral one-third (about 8 mm) is cartilaginous and contains hair follicles, sebaceous glands and ceruminous glands. The medial two-thirds (about 16 mm) is bony (tympanic part of temporal bone) with thin, hairless, very sensitive skin closely bound to periosteum. The narrowest point is the isthmus at the cartilaginous-bony junction.
*Sources:* StatPearls, Anatomy, Head and Neck, Ear Tympanic Membrane (https://www.ncbi.nlm.nih.gov/books/NBK448117/); Dhingra & Dhingra 8e (chapter on anatomy of ear; see Verify).

**E2. Canal bends (adult).** The adult canal follows a gentle S-shaped course. The cartilaginous lateral portion runs medially, slightly upwards and backwards; the bony medial portion runs medially, downwards and forwards. Without traction on the pinna, the tympanic membrane is partly hidden by the anterior and inferior canal walls.
*Sources:* Dhingra & Dhingra 8e; Scott-Brown 8e (see Verify).

**E3. Infant and young child EAC.** In a newborn, the canal is much shorter (about 12 to 15 mm) and predominantly cartilaginous; the bony canal is represented mainly by the tympanic ring (annulus tympanicus). The canal runs more horizontally and slightly downwards from lateral to medial, and reaches roughly 90% of adult length by around 10 years of age.
*Sources:* Dhingra & Dhingra 8e; Scott-Brown 8e (see Verify).

**E4. Pinna traction.** Straighten the cartilaginous canal gently before inserting the speculum:
- Adults and children aged 3 years and older: pull the pinna upwards and backwards (superiorly and posteriorly).
- Infants and children under 3 years: pull the pinna downwards and backwards (inferiorly and posteriorly).
Release traction or stop at once if the patient feels sharp pain or pulls away.
*Sources:* AAO-HNSF Acute Otitis Media / Otitis Externa guidance; standard clinical exam texts (see Verify for exact age cut-off phrasing across texts).

**E5. Speculum choice.** Choose the largest speculum that enters the outer cartilaginous canal comfortably without pain or blanching the skin, to maximise light and field of view. Typical outer diameters: infant under 1 year about 2.5 mm; toddler/young child 3.0 to 3.5 mm (range 2.5 to 4 mm); adult 4.0 to 5.0 mm. Never force the speculum past the isthmus into the bony canal.
*Sources:* AAO-HNSF Acute Otitis Externa 2014 (https://pubmed.ncbi.nlm.nih.gov/24492208/); AAO-HNSF Cerumen Impaction 2017 (https://pubmed.ncbi.nlm.nih.gov/28045632/); see Verify for brand-specific tip sizes.

**E6. Bracing the hand.** Hold the otoscope like a pen (or inverted hammer grip for younger children who may move suddenly) and rest the ulnar border of the hand or little finger firmly against the patient's cheek or temple. If the head moves unexpectedly, the otoscope moves with the head rather than stabbing the bony canal or drum. Examine the less painful or asymptomatic ear first.
*Sources:* Standard ENT clinical examination teaching (Dhingra 8e; see Verify).

## Tympanic membrane geometry and landmarks (RIGHT ear)

**E7. Drum size and shape.** The tympanic membrane is roughly oval, about 9 to 10 mm tall and 8 to 9 mm wide (about 1 cm overall). Its thickness is around 0.1 mm centrally in the pars tensa (verify exact figure).
*Sources:* StatPearls NBK448117 (https://www.ncbi.nlm.nih.gov/books/NBK448117/).

**E8. Oblique tilt.** The drum faces downwards, forwards and laterally, forming an angle of about 55 degrees with the floor (deep axis) of the external auditory canal. Because of this tilt, the posterosuperior part of the drum lies closest to the examiner and the anteroinferior part lies deepest. In infants, the drum sits even more obliquely (more horizontal), making the umbo and cone of light harder to see.
*Sources:* StatPearls NBK448117 (https://www.ncbi.nlm.nih.gov/books/NBK448117/); Dhingra & Dhingra 8e (see Verify for infant angle).

**E9. Clock-face and unit coordinate convention (RIGHT ear).** As seen by the examiner:
- 12 o'clock: superior
- 3 o'clock: anterior (towards the patient's nose)
- 6 o'clock: inferior
- 9 o'clock: posterior (towards the patient's occiput)
- `r = 0`: umbo (centre of the pars tensa)
- `r = 1`: fibrous tympanic annulus (outer rim)
For the LEFT ear, mirror every clock position across the 12 to 6 axis (`clockL = (12 - clockR) mod 12`; e.g. 5 becomes 7, 1 becomes 11, 10.5 becomes 1.5).

**E10. Pars tensa and pars flaccida.**
- Pars tensa forms most of the drum below the anterior and posterior malleolar folds. It has three layers (outer stratified squamous epithelium, middle fibrous lamina propria, inner respiratory mucosa).
- Pars flaccida (Shrapnell's membrane) is the small triangular slack area superior to the lateral process of the malleus, centred around 12 o'clock (`r = 0.72 to 1.0`), occupying the notch of Rivinus. It lacks the middle fibrous layer and is therefore the usual site of attic retraction pockets and acquired cholesteatoma.
*Sources:* StatPearls NBK448117 (https://www.ncbi.nlm.nih.gov/books/NBK448117/).

**E11. Malleus landmarks (RIGHT ear).**
- Lateral (short) process: bright white small knob projecting laterally at `clockR = 1.0`, `r = 0.62`. It is the most reliable landmark when the drum is scarred, retracted or inflamed.
- Anterior and posterior malleolar folds: fine pale ridges running from the lateral process to the annulus around `2.2` o'clock and `10.8` o'clock.
- Handle (manubrium) of malleus: pale yellowish-white bar running downwards and backwards from the lateral process (`clockR = 1.0`, `r = 0.62`) to the umbo (`r = 0`). On the LEFT ear it points towards 11 o'clock.
- Umbo: slightly depressed central tip of the malleus handle at `r = 0`, anchoring the conical drum inward.
*Sources:* StatPearls NBK448117 (https://www.ncbi.nlm.nih.gov/books/NBK448117/).

**E12. Cone of light (light reflex).** Because the normal drum is concave and tilted obliquely, otoscope light reflects back as a sharp white triangle with its apex at the umbo:
- RIGHT ear: anteroinferior quadrant, pointing to **5 o'clock** (4 to 5 o'clock; `clockR = 5.0`, `r = 0.05 to 0.85`).
- LEFT ear: anteroinferior quadrant, pointing to **7 o'clock** (7 to 8 o'clock).
The light reflex is a secondary sign only; loss alone does not diagnose middle-ear disease if contour, translucency and mobility are normal.
*Sources:* StatPearls NBK448117 (https://www.ncbi.nlm.nih.gov/books/NBK448117/).

**E13. Annulus.** The thickened white fibrocartilaginous ring sits at `r = 1.0` around the pars tensa (deficient superiorly at the notch of Rivinus). Distinguish a central perforation (residual drum or annulus intact all around) from a marginal perforation (annulus breached) and an attic perforation (in pars flaccida).
*Sources:* StatPearls NBK448117 (https://www.ncbi.nlm.nih.gov/books/NBK448117/); CSOM protocol (`kb/clinical-protocols/chronic-suppurative-otitis-media.json`).

**E14. Visible ossicles behind a normal translucent drum.** In the posterosuperior quadrant (RIGHT ear around `10.0 to 10.5` o'clock, `r = 0.50 to 0.72`), the long process of the incus and sometimes the incudostapedial joint, stapes tendon or chorda tympani can be glimpsed faintly through a healthy translucent drum.
*Sources:* StatPearls NBK448117 (https://www.ncbi.nlm.nih.gov/books/NBK448117/).

**E15. Four quadrants.** Draw one line down the handle of the malleus through the umbo, and a second line perpendicular to it across the umbo.
- Anterosuperior (AS): 12 to 3 o'clock on the right ear (Eustachian tube orifice lies deep to this quadrant).
- Anteroinferior (AI): 3 to 6 o'clock on the right ear (cone of light).
- Posteroinferior (PI): 6 to 9 o'clock on the right ear (common site for myringotomy and grommet insertion to avoid ossicles).
- Posterosuperior (PS): 9 to 12 o'clock on the right ear (incus, stapes, round window niche; highest risk of ossicular erosion or retraction).
*Sources:* StatPearls NBK448117 (https://www.ncbi.nlm.nih.gov/books/NBK448117/).

## Pneumatic otoscopy

**E16. Technique and interpretation.** Use an airtight speculum tip to create a seal in the outer canal and squeeze the bulb gently (positive then negative pressure) while watching drum movement, especially in the posterosuperior quadrant:
- Normal mobility: brisk inward movement on positive pressure and outward return on release.
- Reduced or absent mobility: strongly indicates middle-ear effusion (OME), AOM with fluid, severe retraction or adhesive otitis. Do not perform forceful insufflation over a known large perforation or acute severe pain.
- Increased (hypermobile) mobility: thin healed monomeric scar (neotympanum) or ossicular discontinuity.
- Positive Brown sign: blanching of a vascular retrotympanic mass (glomus tympanicum) on positive pneumatic pressure.
*Sources:* AAO-HNSF OME Clinical Practice Guideline Update 2016 (https://doi.org/10.1177/0194599815623467); AAP AOM Guideline 2013 (https://pubmed.ncbi.nlm.nih.gov/23439909/).

## Visual features by finding (colour, position, translucency, light reflex, mobility, landmarks)

**E17. Normal drum.** Pearly grey, high translucency (0.85), slight concavity (bulge 0), sharp 5 o'clock cone of light (right), crisp lateral process, handle, umbo and annulus, normal pneumatic mobility, faint incus behind PS quadrant.

**E18. Acute otitis media (bulging drum).** Distinct convex bulging of pars tensa (bulge +0.85) is the single most specific sign of AOM over OME or viral redness. Colour shifts to cloudy erythematous red-yellow or white-yellow (pus behind drum), translucency drops sharply (0.05), radial and handle vessels engorged, light reflex absent, mobility absent or severely reduced, malleus handle foreshortened or obscured by surrounding bulge.
*Sources:* AAP AOM Guideline 2013 (https://pubmed.ncbi.nlm.nih.gov/23439909/); NICE NG91 2018/2022 (https://www.nice.org.uk/guidance/ng91).

**E19. Otitis media with effusion (amber), air bubbles and glue ear.**
- OME amber: translucent to semi-opaque dull amber-yellow drum (translucency 0.45), mild retraction (bulge -0.25), horizontal meniscus/fluid level often visible, light reflex distorted or absent, malleus handle looks prominent and slightly more horizontal/shortened, mobility markedly reduced or absent.
- Air bubbles: thin serous fluid behind a semi-translucent amber-grey drum showing distinct round glistening air-fluid bubbles behind the pars tensa; mobility reduced.
- Glue ear: opaque dull grey-blue or yellow-grey thick drum (translucency 0.15), retracted (-0.35), absent light reflex, absent mobility, no bubbles, prominent lateral process.
*Sources:* AAO-HNSF OME Guideline 2016 (https://doi.org/10.1177/0194599815623467).

**E20. Perforations (central small, central subtotal, marginal, traumatic).**
- Central small: sharp dry or moist round defect in pars tensa (often AI or PI quadrant) with intact drum rim and annulus all around; middle-ear mucosa visible pink-pale through defect. Pneumatic mobility is reduced or not reliably assessed because pressure leaks.
- Central subtotal: large kidney-shaped defect sparing only a narrow rim of fibrous annulus; malleus handle may hang free or be foreshortened; promontory and round window niche may be visible.
- Marginal: defect reaches and erodes the annulus, typically posterosuperior (9 to 11 o'clock right). Unsafe pattern associated with squamous ingrowth and cholesteatoma.
- Traumatic: ragged slit-like or triangular tear in pars tensa (commonly anteroinferior), sharp everted edges with a small rim of dried blood or clot; surrounding drum usually healthy grey.
*Sources:* Cochrane Topical Antibiotics for CSOM 2020 (https://doi.org/10.1002/14651858.cd013051.pub2); `kb/clinical-protocols/chronic-suppurative-otitis-media.json`.

**E21. Attic retraction with cholesteatoma and adhesive otitis.**
- Attic cholesteatoma: deep pocket or bone erosion in pars flaccida (11.5 to 12.5 o'clock, `r = 0.85`) filled with pearly white or waxy yellow keratin scales and often scant foul discharge or granulation; pars tensa may be intact or retracted; mobility reduced or absent.
- Adhesive otitis media (Sade grade IV): severely retracted, atrophic drum draped tightly onto the promontory and incudostapedial joint; malleus handle looks very prominent and foreshortened horizontally; absent light reflex; absent mobility.
*Sources:* `kb/clinical-protocols/chronic-suppurative-otitis-media.json`; Dhingra & Dhingra 8e (see Verify for Sade grading details).

**E22. Tympanosclerosis.** Well-demarcated chalky white crescentic or horseshoe plaques within the fibrous layer of the pars tensa (calcification/hyalinisation after past infection or grommet). Drum around plaques may be clear; mobility normal to slightly reduced depending on plaque size and ossicular involvement.

**E23. Haemotympanum and bullous myringitis.**
- Haemotympanum: dark blue-black or deep plum-red opaque intact drum (translucency 0.05), absent light reflex, absent mobility. Think basal skull fracture (look for Battle sign, CSF otorrhoea) or barotrauma/bleeding disorder.
- Bullous myringitis: intact erythematous drum bearing one or more tense clear or haemorrhagic fluid-filled blisters (bullae) on the outer surface of the pars tensa (often posteroinferior or central), causing severe ear pain; mobility absent or reduced.

**E24. Grommet (ventilation tube) in place.** Small blue, white or translucent flange tube seated firmly through the anteroinferior or posteroinferior pars tensa (away from ossicles, e.g. `clockR = 4.5`, `r = 0.55`). Surrounding drum is healthy pearly grey or mildly scarred; patent central lumen dark.

**E25. Canal conditions (wax, otitis externa, otomycosis, foreign body, exostoses).**
- Wax (cerumen): amber-brown to dark brown-black plug in outer canal partly or fully obscuring the drum; painless unless pushed against drum or wet.
- Acute otitis externa: swollen, erythematous, narrowed canal walls with scant moist debris; exquisite tragal or pinna tenderness; drum often partly obscured. Always consider necrotising (malignant) otitis externa in elderly, diabetic or immunocompromised patients with severe deep pain, canal-floor granulation or facial palsy.
- Otomycosis (*Aspergillus niger*): white fluffy fungal mat studded with black spore dots ("wet newspaper" look) filling the canal.
- Otomycosis (*Candida*): thick creamy-white cheesy plaques adhering to moist red canal skin without black spores.
- Foreign body: discrete non-organic or organic object (bead, insect, cotton bud tip) or button battery (corrosive emergency!) obstructing view of the canal/drum.
- Exostoses ("surfer's ear"): smooth, pale, broad-based bony swellings from anterior and posterior deep bony canal walls narrowing the lumen bilaterally (distinct from a single pedunculated osteoma).
*Sources:* AAO-HNSF Acute Otitis Externa 2014 (https://pubmed.ncbi.nlm.nih.gov/24492208/); AAO-HNSF Cerumen Impaction 2017 (https://pubmed.ncbi.nlm.nih.gov/28045632/); `kb/clinical-protocols/otitis-externa-and-ear-wax.json`.

**E26. Glomus tympanicum.** Pulsatile red or bluish-red vascular mass sitting behind an INTACT drum, classically arising inferiorly over the cochlear promontory ("rising sun" sign, e.g. `clockR = 5.5`, `r = 0.55`). Blanches on positive pneumatic pressure (Brown sign). Never biopsy or myringotomise in clinic.

**E27. Aural granulation or polyp.** Fleshy pink-red soft friable mass protruding into the canal or resting on the drum margin, often obscuring an underlying perforation, attic cholesteatoma or retained foreign body. In an elderly diabetic with severe pain and canal-floor granulation, suspect necrotising otitis externa or canal carcinoma.

**E28. Schwartze sign and herpes zoster oticus.**
- Schwartze sign ("flamingo pink" blush): faint salmon-pink hyperaemic blush visible through an intact, otherwise normal pearly drum over the promontory (`clockR = 4.0 to 5.0`, `r = 0.35`) during active otospongiotic otosclerosis. Normal mobility (or stiffened ossicular chain clinically).
- Herpes zoster oticus (Ramsay Hunt syndrome): painful grouped clear-to-crusted vesicles on the conchal bowl, outer canal skin and sometimes anterior tongue/palate, with an intact or mildly injected drum; inspect carefully for ipsilateral lower motor neurone facial nerve (CN VII) palsy.

## Verify (items to confirm against primary textbook page before clinical sign-off)

- Exact adult and infant canal curvature angles in degrees (Dhingra 8e / Scott-Brown 8e).
- Exact newborn canal length range (12 to 15 mm) and age when adult length is reached (~9 to 10 years).
- Exact drum tilt angle in infants versus adults (commonly cited as ~55 degrees in adults, more oblique in newborns).
- Exact drum central thickness (~0.1 mm) and Sade retraction grades I to IV phrasing.
- Speculum outer diameters by manufacturer (Welch Allyn vs Heine: typically 2.5, 3, 4, 5 mm).
- Exact age cut-off for switching pinna traction from down-and-back to up-and-back (3 years is the standard clinical teaching; some UK sources use 1 year).
- Any drug dosing: consult `kb/clinical-protocols/chronic-suppurative-otitis-media.json`, `kb/clinical-protocols/otitis-externa-and-ear-wax.json` and `kb/clinical-protocols/acute-otitis-media.json`. Do not invent doses in otoscopy teaching cards.
