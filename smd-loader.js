/* StewardMD loaders (smd-loader.js). ES5.
 * One set of loaders per place in the app, so each module shows something that fits it (owner 2026-12-16: "Using same
 * loading animation everywhere is not fine"; 2026-12-17: "use every loader i gave to you appropriately at fitting
 * locations"). Every loader the owner gave is used: the 10 classic looks (Dec 16 zip) and the 48 drawings of
 * StewardMD-Specialty-Loaders.html (A Auscultation, B Aperture, C Signature, and the five styles Pen stroke, Focus,
 * Pointillism, Layers and In motion, each drawn for 9 specialties) = 58 looks. Each place shows its looks in turn:
 *   heart    KardiQ X: classic beating heart over an ECG + the 5 cardiology drawings
 *   breath   ThoreX: classic lungs + the 5 pulmonology drawings
 *   capno    Anaesthetica (Narke): classic capnography trace
 *   ctg      Tokos: classic CTG + the 5 obstetrics and 5 gynaecology drawings
 *   scan     RadioAnatome and 3D Anatomy: classic scan line over a body
 *   image    SknX, figures and the image library: classic scan line over a frame
 *   eye      Ophthalmos and FundX: classic eye
 *   scope    Endoscopy Lab and its reports: classic scope, B Aperture, the 5 endoscopy and 5 gastroenterology drawings
 *   think    MaiK and ResearchMD: classic sparkle over typing dots
 *   study    PrepNucleus and learning screens: classic deck of cards, C Signature
 *   clinix   CliniX: classic deck + the 5 neurology drawings
 *   surgery  SURGx: the 5 surgery drawings
 *   pulse    everything else, OPD, ward and bedside tools: A Auscultation + the 5 medicine drawings
 * Nothing turns in a circle (owner 2026-12-17: "No rotation sun like circle its ugly"): the turning tick ring, the
 * spinner, the sparkle's spin and the small heart that circled the big one are gone. Classic look: hairline drawings in one muted accent per module, serif type
 * for the line, a warm off-white (or the app's dark) cover with a back arrow in a hairline circle.
 * Every loader carries a line (owner 2026-12-17: "should have the quote or whatever fact with it"): a lesser-known
 * medical fact, or now and then (about one in four) a funny one.
 * Dismissal is fast (owner 2026-12-20: "loaders go away faster"): no artificial minimum once ready. Touch and hold
 * any loader (owner same day) pauses dismissal, the animation and the fact rotation so the line can be read;
 * release resumes and dismisses after a short grace if ready. A swipe cancels the hold before it engages.
 * Touch (a delight layer only, loading never waits for it): the heart races, the lungs breathe in while held, the traces
 * speed up, the scan line follows a finger, the eye looks at it, the scope travels in, the deck deals a card, and the
 * specialty drawings quicken. Reduced motion: all still, no touch effects.
 * skeletons.js uses html(kind) for "Loading..." placeholders alone on a screen, choosing the kind from the module the
 * placeholder sits in (contextKind); the module loaders (kardia, prep, narke, tokos, endolab, lazy boot) use
 * during(p, module) while their scripts download, and home.js uses hold(ms, onBack, isOpen, module).
 * The motion is CSS transform, opacity and stroke, so it keeps moving while the main thread is parsing scripts.
 * Kill switch: localStorage smd_loader=0 (every caller then falls back to what it did before). */
(function () {
  "use strict";
  var FACTS = [
    "Ciguatera poisoning can reverse temperature sense: cold objects feel burning hot.",
    "Neuromyelitis optica can present as weeks of intractable hiccups from an area postrema lesion.",
    "Arnold's reflex: touching the ear canal can trigger a cough through the auricular branch of the vagus.",
    "In superior canal dehiscence, loud sounds can cause vertigo. This is the Tullio phenomenon.",
    "Anton syndrome: patients with cortical blindness deny being blind and confabulate what they see.",
    "Some hemiplegic patients move the paralysed arm only when they yawn: parakinesia brachialis oscitans.",
    "Gelastic seizures, bouts of mirthless laughter, classically point to a hypothalamic hamartoma.",
    "Witzelsucht is compulsive, inappropriate joking after orbitofrontal damage.",
    "Dream enactment in REM sleep behaviour disorder can precede Parkinson disease by a decade or more.",
    "Capgras delusion: the belief that someone close has been replaced by an identical impostor.",
    "Cotard delusion: a patient may insist they are dead or that their organs have rotted.",
    "Alice in Wonderland syndrome, distorted size and perception, is linked to migraine and Epstein-Barr virus.",
    "Foreign accent syndrome can appear after a stroke, with no exposure to that accent.",
    "Frey syndrome: after parotid surgery, severed nerves regrow into sweat glands, so eating causes facial sweating.",
    "Crocodile tears: after facial palsy, salivary fibres can regrow to the lacrimal gland, so eating brings tears.",
    "Marcus Gunn jaw winking: a ptotic eyelid lifts when the jaw moves.",
    "Hutchinson sign: zoster on the tip of the nose warns of eye involvement through the nasociliary nerve.",
    "Long QT triggers differ by gene: swimming in LQT1, a sudden alarm in LQT2, rest or sleep in LQT3.",
    "Commotio cordis: a chest blow during the upstroke of the T wave can cause VF in a structurally normal heart.",
    "Fever can unmask a Brugada pattern and trigger dangerous arrhythmia.",
    "Takotsubo is named after a Japanese octopus trap, the shape of the ballooned left ventricle.",
    "Pulse oximetry drifts towards 85% in significant methaemoglobinaemia, whatever the true saturation.",
    "Standard pulse oximeters read carboxyhaemoglobin as oxyhaemoglobin, so CO poisoning can show a normal SpO2.",
    "Biotin supplements can distort streptavidin immunoassays and mimic thyroid disease on paper.",
    "EDTA can clump platelets in the tube, creating a thrombocytopenia that does not exist.",
    "The hook effect: an extremely high hormone level can read falsely low, as with giant prolactinomas.",
    "Very high white counts can consume glucose in the tube and fake hypoglycaemia.",
    "Purple urine bag syndrome: tryptophan metabolites become indigo and indirubin in an infected alkaline catheter.",
    "Propofol can turn urine green through its phenolic metabolites.",
    "Carotenaemia yellows the skin but spares the sclera, unlike jaundice.",
    "Silver exposure can leave permanent slate-grey skin, a condition called argyria.",
    "Blue diaper syndrome: a tryptophan transport defect produces urine that stains nappies blue.",
    "Auto-brewery syndrome: gut fungi ferment carbohydrates into enough ethanol to intoxicate.",
    "Mad honey from rhododendron nectar contains grayanotoxin and can cause bradycardia and hypotension.",
    "Scombroid mimics an allergy: bacteria convert histidine in spoiling fish into histamine.",
    "Neurolathyrism, a spastic paraparesis, comes from the ODAP toxin in grass pea, known in India as khesari dal.",
    "Encephalopathy outbreaks in Muzaffarpur were tied to litchi toxins in undernourished children who skipped dinner.",
    "Polar bear liver holds enough vitamin A to cause severe hypervitaminosis in those who eat it.",
    "Kuru spread through funerary cannibalism among the Fore people of Papua New Guinea.",
    "Fatal familial insomnia is a prion disease that targets the thalamus and abolishes sleep.",
    "Mycobacterium leprae still cannot be grown in standard culture. It is propagated in armadillos and mouse footpads.",
    "Tropheryma whipplei, the cause of Whipple disease, was first cultured in 2000, nearly a century after its description.",
    "People who lack the Duffy antigen on red cells are largely resistant to Plasmodium vivax.",
    "Loa loa, the African eye worm, can be seen crawling across the conjunctiva.",
    "Naegleria fowleri reaches the brain through the cribriform plate after water enters the nose.",
    "The Bombay blood group, which lacks H antigen, was first described in Mumbai in 1952.",
    "Rh-null blood lacks all Rh antigens. Only a few dozen people are known to have had it.",
    "A tetragametic chimera can carry two DNA profiles and fail a maternity test for their own child.",
    "Fetal cells can persist in a mother's body for decades after pregnancy: fetal microchimerism.",
    "A female fetus holds its peak number of oocytes, about 6 to 7 million, at around 20 weeks of gestation.",
    "In fibrodysplasia ossificans progressiva, even a biopsy can trigger new bone in soft tissue.",
    "Loss of Nav1.7 (SCN9A) causes a lifelong inability to feel pain. Gain of function causes burning erythromelalgia.",
    "PHOX2B mutations cause congenital central hypoventilation: breathing fails when the child sleeps.",
    "The Lazarus sign: a brain-dead patient may raise the arms through a spinal reflex.",
    "Anna B\u00e5genholm survived a core temperature of 13.7 °C after being trapped under ice in 1999.",
    "Exenatide is derived from a peptide in Gila monster venom.",
    "Captopril was designed from a peptide in the venom of the Brazilian pit viper Bothrops jararaca.",
    "Eptifibatide was modelled on a protein from the venom of the southeastern pygmy rattlesnake.",
    "Sirolimus came from a soil bacterium on Easter Island, known locally as Rapa Nui.",
    "Cisplatin was found when platinum electrodes unexpectedly stopped E. coli from dividing.",
    "Warfarin takes its name from the Wisconsin Alumni Research Foundation and began as a rat poison.",
    "Metformin traces back to galegine from French lilac, a herbal remedy in medieval Europe.",
    "Penicillin was so scarce in the early 1940s that it was recovered from patients' urine and reused.",
    "The discoverers of insulin sold the patent to the University of Toronto for one dollar each.",
    "Werner Forssmann passed a catheter into his own heart in 1929, then walked to X-ray to prove it.",
    "Barry Marshall drank a culture of Helicobacter pylori in 1984 to show it causes gastritis.",
    "Dilip Mahalanabis used oral rehydration in 1971 refugee camps and cut cholera deaths from about 30% to under 4%.",
    "Ronald Ross proved mosquito transmission of malaria while working in Secunderabad in 1897.",
    "Sushruta's forehead flap for nasal reconstruction reached Europe through a 1794 report from India.",
    "Yellapragada Subbarow's team developed methotrexate and the first synthesis of folic acid.",
    "John Snow, of the Broad Street pump, also gave chloroform to Queen Victoria in childbirth.",
    "Tu Youyou found the key to extracting artemisinin in a 4th century Chinese text on fevers.",
    "Armand Trousseau, who described migratory thrombophlebitis in cancer, recognised the sign in himself.",
    "The Sister Mary Joseph nodule is named after a surgical assistant to William Mayo who noticed it.",
    "James Lind's 1747 scurvy trial on HMS Salisbury is among the earliest controlled trials.",
    "Intravenous lipid rescue for local anaesthetic toxicity began with experiments in rats.",
    "The body makes roughly 2 million red cells every second.",
    "The cornea has no blood vessels and takes most of its oxygen from the air.",
    "The stapes, about 3 mm long, is the smallest named bone in the body.",
    "Cerebrospinal fluid is replaced about three to four times a day.",
    "Photic sneezing, the ACHOO syndrome, affects up to a third of people and is autosomal dominant.",
    "Exploding head syndrome: an imagined loud bang at sleep onset, harmless and classified as a parasomnia.",
    "Uhthoff phenomenon: a hot bath can temporarily worsen vision in multiple sclerosis.",
    "The last natural case of smallpox was Ali Maow Maalin, in Somalia in 1977. He later worked on polio eradication.",
    "Guinea worm has no drug or vaccine, yet it is close to eradication through safe water and behaviour change.",
    "Thalidomide, once withdrawn for birth defects, is now a treatment for myeloma and leprosy reactions.",
    "The idea of lithium for mania came from John Cade's 1949 experiments on guinea pigs."
  ];

  /* Funny lines, mixed quietly into the facts (owner 2026-12-16): about one in four, never two in a row. */
  var JOKES = [
    "I told my heart a joke. It skipped a beat. Literally. Please send an ECG.",
    "Your lungs called. 20,000 breaths a day and not one holiday. They want a raise.",
    "Loading\u2026 unlike a hospital lift, this will actually arrive.",
    "Propofol can turn urine green. Nobody warns the patient. Everybody panics.",
    "Flashcards: because reading the chapter once and feeling confident was never an option.",
    "If this takes long, blame the Wi-Fi. Doctors blame everything on electrolytes anyway.",
    "Study tip: the mitochondria is the powerhouse of the cell. There. One mark secured.",
    "Please wait. Even mitochondria need a moment to make ATP.",
    "Anaesthetists: paid to put you to sleep, praised when you wake up.",
    "Endoscopy: the only job where going with the flow is a professional skill.",
    "Please hold. The anaesthetist is checking the capnograph, as always.",
    "Warfarin began as a rat poison. Medicine has a sense of humour.",
    "Your heart beats about 100,000 times a day. It has never once asked for applause.",
    "Somewhere, a stethoscope is around the wrong neck.",
    "Your pupils are adjusting. They do this all day without being asked.",
    "A CT scanner spins a whole X-ray tube around you and still calls it a slice."
  ];
  function shuffle(a, rnd) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  /* The next line under a loader. st keeps two shuffled piles, so nothing repeats until its pile has run out. */
  function nextLine(st, rnd) {
    var joke = !st.joke && rnd() < 0.3, k = joke ? "j" : "f";
    if (!st[k] || !st[k].length) st[k] = shuffle(joke ? JOKES : FACTS, rnd);
    st.joke = joke;
    return st[k].pop();
  }

  /* A kind is a place in the app (a module, or "pulse" for everything else). Each place has its own set of looks, and
     shows the next one each time it loads, so every look the owner gave is used where it fits (owner 2026-12-17:
     "Use every loader i gave to you appropriately at fitting locations ... use all of this and previous loaders"). */
  var KINDS = ["heart", "breath", "capno", "ctg", "scan", "image", "eye", "scope", "think", "study", "clinix", "surgery", "pulse"];
  /* The 10 classic premium looks (2026-12-16; its rotating spinner was dropped 2026-12-17, "No rotation sun like circle"),
     and the 48 of StewardMD-Specialty-Loaders.html: A Auscultation, B Aperture, C Signature, then five styles
     (D pen, E focus, F dots, G layers, H motion), each drawn for nine specialties. */
  var CLASSIC = ["heart", "breath", "capno", "ctg", "scan", "image", "eye", "scope", "think", "study"];
  var STYLES = ["pen", "focus", "dots", "layers", "motion"];
  var SPECS = ["surgery", "medicine", "gyn", "obs", "endo", "gastro", "neuro", "cardio", "pulmo"];
  function styled(spec) { return STYLES.map(function (st) { return st + "-" + spec; }); }
  var LOOKS = CLASSIC.concat(["ausc", "aperture", "signature"]);
  SPECS.forEach(function (sp) { LOOKS = LOOKS.concat(styled(sp)); });
  var SLOT_LOOKS = {
    heart: ["heart"].concat(styled("cardio")),                                   // KardiQ X, Kardia
    breath: ["breath"].concat(styled("pulmo")),                                  // ThoreX
    capno: ["capno"],                                                            // Anaesthetica
    ctg: ["ctg"].concat(styled("obs"), styled("gyn")),                           // Tokos (obstetrics and gynaecology)
    scan: ["scan"],                                                              // RadioAnatome, 3D Anatomy
    image: ["image"],                                                            // SknX, figures, image library
    eye: ["eye"],                                                                // Ophthalmos, FundX
    scope: ["scope", "aperture"].concat(styled("endo"), styled("gastro")),       // Endoscopy Lab, endoscopy reports
    think: ["think"],                                                            // MaiK, ResearchMD
    study: ["study", "signature"],                                               // PrepNucleus
    clinix: ["study"].concat(styled("neuro")),                                   // CliniX (bedside examination teaching)
    surgery: styled("surgery"),                                                  // SURGx
    pulse: ["ausc"].concat(styled("medicine"))                                   // everything else: OPD, ward, bedside tools
  };
  /* Module names as callers pass them: the window global (home.js modHold, the module loaders) or the lazy-boot block. */
  var MODULE_KIND = {
    KARDIA: "heart", KARDIOX: "heart", kardia: "heart", kardiox: "heart",
    THOREX: "breath", thorex: "breath",
    NARKE: "capno", narke: "capno",
    TOKOS: "ctg", tokos: "ctg",
    OTOS: "scope", otos: "scope", NEURON: "think", neuron: "think", PSYCHE: "think", psyche: "think", OSTEON: "scope", osteon: "scope",
    ATLAS: "scan", atlas: "scan", ANATOMOTION: "scan", anatomotion: "scan",
    SKNX: "image", sknx: "image", fig_viewer: "image",
    OPHTHALMOS: "eye", ophthalmos: "eye", FUNDX: "eye", fundx: "eye",
    ENDOLAB: "scope", endolab: "scope", ENDOREPORT: "scope", endoreport: "scope",
    research: "think", RESEARCH: "think",
    PREP: "study", prep: "study", CLINIX: "clinix",
    SURGX: "surgery", surgx: "surgery"
  };
  /* A placeholder inside one of these module roots takes that module's loader. Exact ids and root classes only, so a
     class that merely shares a prefix in another module (ward.js has tx- classes) never moves a loader. */
  var ROOT_KIND = {
    kardioxRoot: "heart",
    thorexRoot: "breath",
    smdNarke: "capno", "nrk-root": "capno",
    smdTokos: "ctg", "tok-root": "ctg",
    smdNeuron: "think", "nrn-root": "think", smdPsyche: "think", "psy-root": "think", smdOsteon: "scope", "ost-root": "scope", smdOtos: "scope", "ots-root": "scope",
    smdAtlas: "scan", atlasSheet: "scan", "atlas-overlay": "scan", "a3d-overlay": "scan", amRoot: "scan", "am-root": "scan",
    sknxRoot: "image", smdImgLib: "image",
    smdOphthalmos: "eye", "oph-overlay": "eye", fundxRoot: "eye",
    edlSheet: "scope", "edl-overlay": "scope",
    researchMD: "think", smdMaikAsk: "think",
    smdPrep: "study", "pn-root": "study", clinixRoot: "clinix",
    surgxRoot: "surgery"
  };
  function isKind(k) { return KINDS.indexOf(k) >= 0; }
  function kindFor(name) { return isKind(name) ? name : (name && MODULE_KIND[name]) || "pulse"; }
  /* tokens: an element's id and class names, nearest element first. "" when none belongs to a known module root. */
  function kindOfTokens(tokens) {
    for (var i = 0; i < tokens.length; i++) if (tokens[i] && Object.prototype.hasOwnProperty.call(ROOT_KIND, tokens[i])) return ROOT_KIND[tokens[i]];
    return "";
  }
  if (typeof module !== "undefined" && module.exports) module.exports = { TIMING: { duringGrace: 150, holdCap: 900, openGrace: 250, releaseGrace: 350, holdEngage: 280, exitFade: 200 }, FACTS: FACTS, JOKES: JOKES, nextLine: nextLine, KINDS: KINDS, LOOKS: LOOKS, SLOT_LOOKS: SLOT_LOOKS, MODULE_KIND: MODULE_KIND, ROOT_KIND: ROOT_KIND, kindFor: kindFor, kindOfTokens: kindOfTokens };
  if (typeof window === "undefined") return;
  try { if (localStorage.getItem("smd_loader") === "0") return; } catch (e) {}

  /* ---------------- classic premium (owner 2026-12-16, "classic-premium-loaders"): each loader is an instrument on a
     quiet tinted dial, in one muted accent per module, with serif type for the line under it. Calm at rest, alive when
     touched: touch is a delight layer only, so loading never waits for it and ignoring it changes nothing. ---------------- */
  var BEAT = 1.2, ORBIT = BEAT * 2, RADIUS = 66, DEPTH = 15, SINE = "cubic-bezier(.37,0,.63,1)";
  var SPRING = "cubic-bezier(.34,1.4,.64,1)", EASE = "cubic-bezier(.22,1,.36,1)";
  var SERIF = "Georgia,'Iowan Old Style','Times New Roman',serif";
  var HEART = "M12 21C5 15.5 2 12 2 8a5 5 0 0 1 10-1.5A5 5 0 0 1 22 8c0 4-3 7.5-10 13z";
  function mask(svg) { var u = "url(\"data:image/svg+xml," + encodeURIComponent(svg) + "\")"; return "-webkit-mask:" + u + " center/100% 100% no-repeat;mask:" + u + " center/100% 100% no-repeat;"; }
  var SHARP = mask("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='" + HEART + "'/></svg>");
  /* One muted jewel accent per kind. Mid lightness, so each reads on the light and the dark themes. */
  var ACCENT = { heart: "#cf3f57", breath: "#3f7fa8", capno: "#b57d14", ctg: "#bc4f76", scan: "#4c6f9e", image: "#b45f42",
    eye: "#178275", scope: "#bd5c4b", think: "#6e5ca6", study: "#2c7463", clinix: "#ab3824", surgery: "#2e7a5c", pulse: "#ab3824" };
  var VIOLET = "#6e5ca6";
  /* What a touch does, said in one quiet line. The spinner has none: a bedside tool opens straight to work. */
  var HINT = { heart: "Tap the heart, and it races.", breath: "Press and hold to breathe in.", capno: "Tap the trace to change its pace.",
    ctg: "Tap the traces to change their pace.", scan: "Drag the line down the body.", image: "Drag the line through the picture.",
    eye: "Move your finger, and it follows.", scope: "Tap to travel further in.", think: "Tap the sparkle.", study: "Tap to deal the next card.",
    x: "Tap it, and it quickens." };
  var FADE = "-webkit-mask-image:linear-gradient(90deg,transparent,#000 20%,#000 80%,transparent);mask-image:linear-gradient(90deg,transparent,#000 20%,#000 80%,transparent)";
  var LIGHT_SEL = ".smd-ld-cover";
  var COVER_DARK = "background:#0f1418;color:#e8edf0;--ld-card:#1b2329;--ld-edge:rgba(255,255,255,.09);--ld-line:rgba(255,255,255,.16)";
  var css =
    ".smd-ld{--ld-card:#fff;--ld-edge:rgba(58,48,36,.13);--ld-line:rgba(39,49,60,.14);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;box-sizing:border-box;width:100%;min-height:min(62vh,480px);padding:24px 20px;text-align:center}" +
    ".smd-ld.dk{--ld-card:#1b2329;--ld-edge:rgba(255,255,255,.09);--ld-line:rgba(255,255,255,.16)}" +
    /* the stage: the instrument on its dial. Staggered entrance: the instrument, then the line, then the hint. */
    ".smd-ld-st{position:relative;flex:none;width:210px;height:200px;display:flex;align-items:center;justify-content:center;touch-action:manipulation;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;cursor:pointer;animation:smdLdUp .7s " + EASE + " both}" +
    ".smd-ld-st.drag{touch-action:none}" +
    ".smd-ld{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}" +
    ".smd-ld.held *{animation-play-state:paused!important}" +
    ".smd-ld.held .smd-ld-st{transform:scale(.98)}" +
    ".smd-ld-st{transition:transform .25s " + SPRING + "}" +
    ".smd-ld-vis{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px}" +
    ".smd-ld-fact{margin:0;max-width:20.5em;min-height:4.35em;font-family:" + SERIF + ";font-size:17.5px;line-height:1.45;font-weight:400;letter-spacing:-.002em;opacity:.88;text-wrap:balance;transition:opacity .3s ease;animation:smdLdUp .7s " + EASE + " .09s both}" +
    ".smd-ld-fact.out{opacity:0}" +
    ".smd-ld-hint{margin:-8px 0 0;font-family:" + SERIF + ";font-style:italic;font-size:14px;line-height:1.4;opacity:.58;min-height:1.4em;animation:smdLdUp .7s " + EASE + " .18s both}" +
    /* heart: the moon orbits once in two beats; the ECG moves one complex per beat */
    ".smd-ld-hs{position:relative;width:190px;height:112px;display:flex;align-items:center;justify-content:center}" +
    ".smd-ld-sys{position:relative;width:0;height:0;transform:rotate(-10deg)}" +
    ".smd-ld-earth{position:absolute;left:-33px;top:-33px;width:66px;height:66px;transform:rotate(10deg)}" +
    ".smd-ld-earth i,.smd-ld-m i{display:block;background:linear-gradient(165deg,#e26076,#cf3f57 55%,#a92c44);" + SHARP + "}" +
    ".smd-ld-earth i{width:100%;height:100%}" +
    ".smd-ld-m,.smd-ld-x,.smd-ld-z{position:absolute;left:0;top:0}" +
    ".smd-ld-x{animation:smdLdX " + (ORBIT / 2) + "s " + SINE + " var(--x) infinite alternate}" +
    ".smd-ld-z{animation:smdLdZ " + (ORBIT / 2) + "s " + SINE + " var(--z) infinite alternate}" +
    ".smd-ld-m i{position:absolute;transform:rotate(10deg)}" +
    /* owner 2026-12-17, "No rotation sun like circle": the small heart no longer circles the big one */
    ".smd-ld-hs .smd-ld-m{display:none}" +
    ".smd-ld-f{animation:smdLdF " + ORBIT + "s linear var(--z) infinite}" +
    ".smd-ld-b{animation:smdLdB " + ORBIT + "s linear var(--z) infinite}" +
    ".smd-ld-beat{width:100%;height:100%;animation:smdLdBeat " + BEAT + "s linear infinite}" +
    ".smd-ld-ecg{width:200px;height:40px;overflow:hidden;color:var(--ld-acc);" + FADE + "}" +
    ".smd-ld-ecg svg{display:block;animation:smdLdEcg " + BEAT + "s linear infinite}" +
    ".smd-ld-burst{position:absolute;left:50%;top:50%;width:13px;height:13px;margin:-6.5px 0 0 -6.5px;z-index:3;pointer-events:none;background:var(--ld-acc);" + SHARP + "animation:smdLdBurst .95s cubic-bezier(.17,.84,.44,1) forwards}" +
    /* capno and ctg: a monitor trace scrolling left, one period (110 px) per cycle, faded at both ends */
    ".smd-ld-tr{width:196px;height:72px;overflow:hidden;color:var(--ld-acc);" + FADE + "}" +
    ".smd-ld-tr svg{display:block;animation:smdLdEcg var(--d) linear infinite}" +
    /* breath: press and hold to breathe in, let go to breathe out */
    ".smd-ld-lung{width:124px;height:112px;overflow:visible}" +
    ".smd-ld-lung g{transform-box:fill-box;animation:smdLdBr 1.8s cubic-bezier(.45,0,.55,1) -.9s infinite alternate;transition:transform 1.1s cubic-bezier(.45,0,.3,1)}" +
    ".smd-ld-lung .l{transform-origin:100% 0}.smd-ld-lung .r{transform-origin:0 0}" +
    ".smd-ld-lung.man g{animation:none;transform:scale(.96,.97)}" +
    ".smd-ld-lung.man.in g{transform:scale(1.17,1.12);transition-duration:1.9s}" +
    /* scan and image: a line sweeps down and back, the shape fills in behind it; a finger can take the line */
    ".smd-ld-sc{position:relative;width:124px;height:156px;color:var(--ld-acc)}" +
    ".smd-ld-sc.img{width:156px;height:124px}" +
    ".smd-ld-sc svg{position:absolute;left:50%;top:18px;width:62px;height:120px;margin-left:-31px}" +
    ".smd-ld-sc.img svg{top:22px;width:104px;height:80px;margin-left:-52px}" +
    ".smd-ld-sc .s0{opacity:.15}" +
    ".smd-ld-sc .s1{opacity:.82;animation:smdLdFill 2.4s cubic-bezier(.45,0,.55,1) -1.2s infinite alternate}" +
    ".smd-ld-sc u{position:absolute;left:12px;right:12px;top:18px;height:2px;border-radius:2px;background:var(--ld-acc);text-decoration:none;animation:smdLdLine 2.4s cubic-bezier(.45,0,.55,1) -1.2s infinite alternate}" +
    ".smd-ld-sc u:after{content:'';position:absolute;right:-6px;top:50%;width:11px;height:11px;margin-top:-5.5px;box-sizing:border-box;border-radius:50%;background:var(--ld-card);border:2px solid var(--ld-acc)}" +
    ".smd-ld-sc.img u{top:22px;animation-name:smdLdLine2}" +
    ".smd-ld-sc.man .s1,.smd-ld-sc.man u{animation:none}" +
    ".smd-ld-sc b{position:absolute;width:18px;height:18px;border:2px solid var(--ld-acc);opacity:.75}" +
    ".smd-ld-sc .tl{left:0;top:0;border-right:0;border-bottom:0;border-radius:8px 0 0 0}" +
    ".smd-ld-sc .tr{right:0;top:0;border-left:0;border-bottom:0;border-radius:0 8px 0 0}" +
    ".smd-ld-sc .bl{left:0;bottom:0;border-right:0;border-top:0;border-radius:0 0 0 8px}" +
    ".smd-ld-sc .br{right:0;bottom:0;border-left:0;border-top:0;border-radius:0 0 8px 0}" +
    /* eye: the pupil widens and narrows; the iris follows a finger */
    ".smd-ld-ey{width:150px;height:88px;overflow:visible}" +
    ".smd-ld-ey .ir{transition:transform .2s " + EASE + "}" +
    ".smd-ld-ey .pu{transform-box:fill-box;transform-origin:center;animation:smdLdPu 2.6s cubic-bezier(.45,0,.55,1) -1.3s infinite alternate}" +
    /* scope: rings move out of the lumen; a tap travels further in */
    ".smd-ld-sco{position:relative;width:128px;height:128px;transition:transform .8s " + SPRING + "}" +
    ".smd-ld-sco.zoom{transform:scale(1.32)}" +
    ".smd-ld-sco i{position:absolute;inset:0;border-radius:50%;border:2px solid var(--ld-acc);opacity:0;animation:smdLdRing 2.4s cubic-bezier(.3,0,.7,1) infinite}" +
    ".smd-ld-sco i:nth-child(2){animation-delay:-.6s}.smd-ld-sco i:nth-child(3){animation-delay:-1.2s}.smd-ld-sco i:nth-child(4){animation-delay:-1.8s}" +
    ".smd-ld-sco em{position:absolute;left:50%;top:50%;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:#33181a}" +
    /* think: a slowly turning sparkle over three typing dots; a tap twirls it */
    ".smd-ld-thk{display:flex;flex-direction:column;align-items:center;gap:20px}" +
    ".smd-ld-tw{display:block}" +
    ".smd-ld-tw.go{animation:smdLdTwirl 1s cubic-bezier(.34,1.3,.64,1)}" +
    ".smd-ld-spk{display:block;width:54px;height:54px;color:var(--ld-acc);animation:smdLdSpk 3.2s cubic-bezier(.45,0,.55,1) infinite}" +
    ".smd-ld-dots{display:flex;gap:7px}" +
    ".smd-ld-dots i{width:8px;height:8px;border-radius:50%;background:currentColor;opacity:.4;animation:smdLdDot 1.1s ease-in-out infinite}" +
    ".smd-ld-dots i:nth-child(2){animation-delay:.16s}.smd-ld-dots i:nth-child(3){animation-delay:.32s}" +
    /* study: a deck deals itself; a tap deals the next card */
    ".smd-ld-deck{position:relative;width:132px;height:104px}" +
    ".smd-ld-deck i{position:absolute;left:16px;top:10px;width:96px;height:74px;box-sizing:border-box;padding:14px 12px;border-radius:12px;background:var(--ld-card);border:1px solid var(--ld-edge);box-shadow:0 6px 18px rgba(16,24,32,.08);display:flex;flex-direction:column;gap:8px}" +
    ".smd-ld-deck .c3{transform:translate(10px,9px) rotate(7deg);opacity:.55}" +
    ".smd-ld-deck .c2{transform:translate(5px,4px) rotate(3.5deg);opacity:.82}" +
    ".smd-ld-deck .c1{animation:smdLdDeal 2.8s cubic-bezier(.45,0,.55,1) infinite}" +
    ".smd-ld-deck .c1.go{animation:smdLdDealNow .9s cubic-bezier(.45,0,.55,1)}" +
    ".smd-ld-deck b{display:block;height:7px;border-radius:4px;background:var(--ld-line)}" +
    ".smd-ld-deck b:first-child{width:46%;background:var(--ld-acc);opacity:.8}.smd-ld-deck b:nth-child(2){width:88%}.smd-ld-deck b:nth-child(3){width:64%}" +
    /* The specialty looks (StewardMD-Specialty-Loaders.html): line drawings in ink with the module's accent. Plain
       transforms on SVG parts, so transform origins are in the drawing's own units. */
    ".smd-ld-nw{display:block;width:132px;height:132px;overflow:visible}" +
    ".smd-ld-trace{stroke-dasharray:27 73;animation:smdLdDraw 2.3s linear infinite}" +
    ".smd-ld-blade{transform-origin:0 0;animation:smdLdBlade 2.4s cubic-bezier(.65,0,.35,1) infinite}" +
    ".smd-ld-silk{animation:smdLdWave 2.2s ease-in-out infinite;animation-delay:calc(var(--i) * 85ms - 1.6s)}" +
    ".smd-ld-pen{stroke-dasharray:100;animation:smdLdInk 3.1s ease-in-out -1.6s infinite}" +
    ".smd-ld-lens{animation:smdLdLook 2.7s ease-in-out -1.35s infinite}" +
    ".smd-ld-pd{stroke-dasharray:.1 6.15;animation:smdLdRoll 1.6s linear infinite}" +
    ".smd-ld-layer{animation:smdLdLift 2.6s cubic-bezier(.65,0,.35,1) -1.3s infinite}" +
    ".smd-ld-act{transform-origin:var(--o);animation:smdLdOp 2.1s ease-in-out -1s infinite}" +
    /* the full-screen cover: warm off-white, or the app's dark, with a back arrow in a hairline circle */
    ".smd-ld-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}" +
    LIGHT_SEL + "{position:fixed;inset:0;z-index:900;display:flex;align-items:center;justify-content:center;padding:max(env(safe-area-inset-top,0px),60px) 0 env(safe-area-inset-bottom,0px);box-sizing:border-box;overflow:auto;background:#faf9f6;color:#27313c;--ld-card:#fff;--ld-edge:rgba(58,48,36,.13);--ld-line:rgba(39,49,60,.14);transition:opacity .2s ease}" +
    ".smd-ld-cover.dk{" + COVER_DARK + "}" +
    ".smd-ld-cover.out{opacity:0;pointer-events:none}" +
    ".smd-ld-cover .smd-ld{min-height:0}" +
    ".smd-ld-cover .smd-ld-fact{font-size:19.5px;max-width:19.5em}" +
    ".smd-ld-back{position:absolute;left:16px;top:calc(env(safe-area-inset-top,0px) + 10px);width:44px;height:44px;box-sizing:border-box;border:1px solid var(--ld-edge);border-radius:50%;background:var(--ld-card);color:inherit;font:inherit;padding:0;box-shadow:0 4px 14px rgba(16,24,32,.06);display:flex;align-items:center;justify-content:center;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform .4s " + SPRING + "}" +
    ".smd-ld-back:active{transform:scale(.92)}" +
    "@media (min-height:700px) and (min-width:380px){.smd-ld-cover .smd-ld-st{margin:12px 0}.smd-ld-cover .smd-ld-vis{transform:scale(1.1)}}" +
    "@keyframes smdLdDraw{to{stroke-dashoffset:-100}}" +
    "@keyframes smdLdBlade{0%,100%{transform:rotate(-8deg) scale(.84)}50%{transform:rotate(13deg) scale(1.85)}}" +
    "@keyframes smdLdWave{0%,70%,100%{transform:translateY(0)}35%{transform:translateY(-9px);stroke:var(--ld-acc)}}" +
    "@keyframes smdLdInk{0%{stroke-dashoffset:98}46%,62%{stroke-dashoffset:0}100%{stroke-dashoffset:-98}}" +
    "@keyframes smdLdLook{0%,100%{transform:translate(-32px,10px)}50%{transform:translate(32px,-10px)}}" +
    "@keyframes smdLdRoll{to{stroke-dashoffset:-25}}" +
    "@keyframes smdLdLift{0%,100%{transform:translate(0,0)}50%{transform:translate(var(--x),var(--y))}}" +
    "@keyframes smdLdOp{0%,100%{transform:none}48%{transform:var(--m)}}" +
    "@keyframes smdLdUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}" +
    "@keyframes smdLdX{from{transform:translateX(-" + RADIUS + "px)}to{transform:translateX(" + RADIUS + "px)}}" +
    "@keyframes smdLdZ{from{transform:translateY(" + DEPTH + "px) scale(1.2)}to{transform:translateY(-" + DEPTH + "px) scale(.72)}}" +
    "@keyframes smdLdF{0%,24.9%{opacity:1}25%,74.9%{opacity:0}75%,100%{opacity:1}}" +
    "@keyframes smdLdB{0%,24.9%{opacity:0}25%,74.9%{opacity:1}75%,100%{opacity:0}}" +
    "@keyframes smdLdBeat{0%,33%,100%{transform:scale(1)}43%{transform:scale(1.1)}52%{transform:scale(1)}60%{transform:scale(1.05)}72%{transform:scale(1)}}" +
    "@keyframes smdLdEcg{to{transform:translateX(-110px)}}" +
    "@keyframes smdLdBurst{0%{transform:translate(0,0) scale(.4) rotate(0);opacity:0}16%{opacity:1}100%{transform:translate(var(--bx),var(--by)) scale(var(--bs)) rotate(var(--br));opacity:0}}" +
    "@keyframes smdLdBr{from{transform:scale(.93,.95)}to{transform:scale(1.04,1.03)}}" +
    "@keyframes smdLdFill{from{-webkit-clip-path:inset(0 0 100% 0);clip-path:inset(0 0 100% 0)}to{-webkit-clip-path:inset(0);clip-path:inset(0)}}" +
    "@keyframes smdLdLine{from{transform:translateY(0)}to{transform:translateY(120px)}}" +
    "@keyframes smdLdLine2{from{transform:translateY(0)}to{transform:translateY(80px)}}" +
    "@keyframes smdLdPu{from{transform:scale(.62)}to{transform:scale(1.3)}}" +
    "@keyframes smdLdRing{0%{transform:scale(.14);opacity:0}30%{opacity:.85}100%{transform:scale(1);opacity:0}}" +
    "@keyframes smdLdSpk{0%,100%{transform:scale(.86);opacity:.7}50%{transform:scale(1.08);opacity:1}}" +
    "@keyframes smdLdTwirl{0%{transform:scale(1)}45%{transform:scale(1.4)}100%{transform:scale(1)}}" +
    "@keyframes smdLdDot{0%,60%,100%{transform:none;opacity:.32}30%{transform:translateY(-6px);opacity:.85}}" +
    "@keyframes smdLdDeal{0%,52%{transform:none;opacity:1}74%{transform:translate(64px,-6px) rotate(14deg);opacity:0}75%{transform:translate(5px,4px) rotate(3.5deg) scale(.96);opacity:0}100%{transform:none;opacity:1}}" +
    "@keyframes smdLdDealNow{0%{transform:none;opacity:1}38%{transform:translate(74px,-8px) rotate(15deg);opacity:0}39%{transform:translate(5px,4px) rotate(3.5deg) scale(.96);opacity:0}100%{transform:none;opacity:1}}" +
    /* Reduced motion: everything holds still, with no entrance and no touch effects. The negative delays above pause each
       loader on a readable frame. */
    "@media (prefers-reduced-motion:reduce){.smd-ld *{animation-play-state:paused!important}.smd-ld-st,.smd-ld-fact,.smd-ld-hint{animation:none}.smd-ld-sco i{opacity:.5}.smd-ld-fact,.smd-ld-lung g,.smd-ld-sco,.smd-ld-ey .ir{transition:none}}";
  var st = document.createElement("style"); st.textContent = css;
  (document.head || document.documentElement).appendChild(st);

  /* heart: the moon leads and four smaller hearts trail it. Plain 2D on purpose: WebKit left nested preserve-3d rotations frozen. */
  var FRONT = "", BACK = "";
  [[20, 1], [15, 0.55], [12, 0.38], [9, 0.24], [6, 0.13]].forEach(function (m, k) {
    var lag = k * ORBIT / 22, h = m[0] / 2;
    var vars = "--x:" + (lag - ORBIT * 1.25).toFixed(3) + "s;--z:" + (lag - ORBIT).toFixed(3) + "s";
    var moon = '<div class="smd-ld-x"><div class="smd-ld-z"><i style="width:' + m[0] + "px;height:" + m[0] + "px;left:" + (-h) + "px;top:" + (-h) + "px;opacity:" + m[1] + '"></i></div></div>';
    FRONT += '<div class="smd-ld-m smd-ld-f" style="' + vars + '">' + moon + "</div>";
    BACK += '<div class="smd-ld-m smd-ld-b" style="' + vars + '">' + moon + "</div>";
  });
  var SYSTEM = BACK + '<div class="smd-ld-earth"><div class="smd-ld-beat"><i></i></div></div>' + FRONT;
  function repeat(s, n) { var o = ""; for (var i = 0; i < n; i++) o += s; return o; }
  var ECG = "M0 24" + repeat("h18q6-6 12 0h10l3 3 4-22 4 26 3-7h10q10-10 20 0h26", 4);
  function svg(w, h, body, cls) { return '<svg' + (cls ? ' class="' + cls + '"' : "") + ' width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" fill="none" stroke-linejoin="round" stroke-linecap="round">' + body + "</svg>"; }
  /* capno: flat inspiration, sharp upstroke, a slowly rising plateau, then a sharp fall. 110 px a breath. */
  var CAPNO = "M0 58" + repeat("h22l5-26l40-5l5 31h38", 4);
  /* ctg: fetal heart rate with its beat-to-beat variability, and a contraction once a period on the toco line. */
  var FHR = "M0 22" + repeat("q5.5-5 11 0" + repeat("t11 0", 9), 4);
  var TOCO = "M0 64" + repeat("h24q31-34 62 0h24", 4);
  /* A simple standing body for the scan, and a picture glyph for image screens. */
  var BODY = '<circle cx="31" cy="11" r="9"/><path d="M19 24q12-4 24 0l7 30q1 5-4 5l-3-13-1 24 3 34q0 4-4 4h-6l-4-30-4 30h-6q-4 0-4-4l3-34-1-24-3 13q-5 0-4-5z"/>';
  var PIC = '<rect x="3" y="3" width="98" height="74" rx="10" fill="none" stroke="currentColor" stroke-width="5"/><circle cx="32" cy="27" r="9"/><path d="M10 70l26-28 18 18 14-13 26 23z"/>';
  var STAR = "M12 0c1.2 7 4.8 10.8 12 12-7.2 1.2-10.8 5-12 12-1.2-7-4.8-10.8-12-12C7.2 10.8 10.8 7 12 0z";
  var uid = 0;
  var VIS = {
    heart: function () {
      return '<div class="smd-ld-hs"><div class="smd-ld-sys">' + SYSTEM + '</div></div><div class="smd-ld-ecg">' +
        svg(440, 40, '<path d="' + ECG + '" stroke="currentColor" stroke-width="2"/>') + "</div>";
    },
    breath: function () {
      var id = "smdLdG" + (++uid);
      return svg(124, 112, '<defs><linearGradient id="' + id + 'a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6b9fc0"/><stop offset="1" stop-color="#4c87ad"/></linearGradient>' +
        '<linearGradient id="' + id + 'b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4c87ad"/><stop offset="1" stop-color="#386f94"/></linearGradient></defs>' +
        '<path d="M62 6v26M62 30l-11 9M62 30l11 9" stroke="currentColor" stroke-opacity=".4" stroke-width="5"/>' +
        '<g class="l"><path fill="url(#' + id + 'a)" d="M50 26C33 30 16 56 15 78c-1 14 8 20 20 18 11-2 19-10 19-22V31c0-4-1-6-4-5z"/></g>' +
        '<g class="r"><path fill="url(#' + id + 'b)" d="M74 26c17 4 34 30 35 52 1 14-8 20-20 18-11-2-19-10-19-22V31c0-4 1-6 4-5z"/></g>', "smd-ld-lung");
    },
    capno: function () {
      return '<div class="smd-ld-tr" style="--d:2.4s">' + svg(440, 72, '<path d="' + CAPNO + 'z" fill="currentColor" fill-opacity=".12"/><path d="' + CAPNO + '" stroke="currentColor" stroke-width="2.5"/>') + "</div>";
    },
    ctg: function () {
      return '<div class="smd-ld-tr" style="--d:2.8s">' + svg(440, 72, '<path d="' + FHR + '" stroke="currentColor" stroke-width="2"/><g style="color:initial"></g><path d="M0 40h440" stroke="#888" stroke-opacity=".3" stroke-dasharray="3 5"/><path d="' + TOCO + '" stroke="' + VIOLET + '" stroke-width="2"/>') + "</div>";
    },
    scan: function () { return scanBox("", 62, 120, BODY, 18, 156); },
    image: function () { return scanBox(" img", 104, 80, PIC, 22, 124); },
    eye: function () {
      var id = "smdLdG" + (++uid);
      return svg(150, 88, '<defs><radialGradient id="' + id + '" cx=".42" cy=".38" r=".75"><stop offset="0" stop-color="#2b9c8c"/><stop offset="1" stop-color="#12685e"/></radialGradient></defs>' +
        '<path d="M8 44C32 10 118 10 142 44 118 78 32 78 8 44z" stroke="currentColor" stroke-opacity=".45" stroke-width="3"/>' +
        '<g class="ir"><circle cx="75" cy="44" r="23" fill="url(#' + id + ')"/><circle class="pu" cx="75" cy="44" r="9" fill="#0c1a20"/>' +
        '<circle cx="83" cy="36" r="4" fill="#fff" fill-opacity=".85"/></g>', "smd-ld-ey");
    },
    scope: function () { return '<div class="smd-ld-sco"><i></i><i></i><i></i><i></i><em></em></div>'; },
    think: function () {
      return '<div class="smd-ld-thk"><span class="smd-ld-tw"><svg class="smd-ld-spk" viewBox="0 0 24 24"><path fill="currentColor" d="' + STAR + '"/></svg></span>' +
        '<div class="smd-ld-dots"><i></i><i></i><i></i></div></div>';
    },
    study: function () { var c = "<b></b><b></b><b></b>"; return '<div class="smd-ld-deck"><i class="c3">' + c + '</i><i class="c2">' + c + '</i><i class="c1">' + c + "</i></div>"; }
  };
  function scanBox(cls, w, h, glyph, top, box) {
    var g = svg(w, h, glyph).replace('fill="none"', 'fill="currentColor"');
    return '<div class="smd-ld-sc' + cls + '" data-top="' + top + '" data-h="' + h + '" data-box="' + box + '">' + g.replace("<svg", '<svg class="s0"') + g.replace("<svg", '<svg class="s1"') +
      '<u></u><b class="tl"></b><b class="tr"></b><b class="bl"></b><b class="br"></b></div>';
  }

  /* The specialty drawings, as the owner drew them: [base, detail, motion origin, motion]. */
  var SPEC = {
    surgery: ["M18 82L34 56 61 29 71 39 44 66Z M34 56L44 66 M42 49L51 58 M47 44L56 53", "M61 29L76 14 88 12Q87 26 71 39Z", "61px 29px", "rotate(-15deg)"],
    medicine: ["M21 15Q10 12 13 32T32 53Q51 52 53 31T43 15 M32 53V66C32 92 78 92 78 66V51 M65 38a13 13 0 1 0 26 0a13 13 0 1 0 -26 0", "M73 38a5 5 0 1 0 10 0a5 5 0 1 0 -10 0", "78px 38px", "scale(1.65)"],
    gyn: ["M45 84V71C45 58 29 54 31 33Q50 21 69 33C71 54 55 58 55 71V84 M31 33C9 12 4 43 13 44 M69 33C91 12 96 43 87 44 M12 49a7 5 -32 1 0 12 -7a7 5 -32 1 0 -12 7 M88 49a7 5 32 1 1 -12 -7a7 5 32 1 1 12 7", "M41 39Q50 35 59 39L50 56Z", "50px 42px", "scale(.72)"],
    obs: ["M47 10C10 10 5 73 39 85C73 97 95 58 78 29Q68 10 47 10Z", "M41 34a10 10 0 1 0 20 0a10 10 0 1 0 -20 0 M42 42C17 59 43 86 63 63Q69 55 61 54L50 58 45 54 M44 46L54 50 64 44", "48px 49px", "rotate(12deg)"],
    endo: ["M27 15L45 22 34 51 16 44Z M24 49L20 60C9 91 80 99 80 62V50 M23 29L39 35 M31 22L35 24 M29 39L31 40", "M74 50V34H86V50Z M75 24L71 17 M81 23V13 M87 24L92 18", "80px 50px", "rotate(-25deg)"],
    gastro: ["M39 11V25C39 40 23 39 24 55C25 65 15 59 12 75L23 80Q27 69 36 74C72 94 97 44 78 26C64 14 53 36 50 23V11", "M37 53Q46 65 59 55T70 38", "54px 49px", "translate(-5px,7px) scale(.83)"],
    neuro: ["M47 77Q31 91 24 74Q9 69 16 53Q5 39 22 30Q23 14 38 16Q49 8 50 24V73Q49 76 47 77Z M53 77Q69 91 76 74Q91 69 84 53Q95 39 78 30Q77 14 62 16Q51 8 50 24 M22 30Q33 30 32 40 M78 30Q67 30 68 40 M24 74Q22 60 34 62 M76 74Q78 60 66 62", "M20 51H34L41 42 48 61 56 36 63 51H80", "50px 51px", "scale(1.12,.5)"],
    cardio: ["M50 83C38 74 7 50 13 30Q23 5 50 27Q77 5 87 30C93 50 62 74 50 83Z", "M18 49H36L42 41 49 64 56 32 62 49H82", "50px 49px", "scale(1,.48)"],
    pulmo: ["M45 13V36L32 48 M55 13V36L68 48 M32 48L24 49 M68 48L76 49", "M39 29C29 14 7 60 14 77Q19 86 39 73Q47 69 39 29Z M61 29C71 14 93 60 86 77Q81 86 61 73Q53 69 61 29Z", "50px 49px", "scale(1.12,1.09)"]
  };
  function nsvg(body, vb, extra) { return '<svg class="smd-ld-nw" viewBox="' + (vb || "0 0 100 100") + '" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" ' + (extra || 'stroke-width="3"') + ">" + body + "</svg>"; }
  var STETH = "M24 14 C7 8 12 51 33 51 S59 8 42 14 M33 51 V67 C33 94 79 94 79 67 V51";
  var SPECIAL = {
    ausc: function () {
      return nsvg('<path pathLength="100" d="' + STETH + '"/><path class="smd-ld-trace" pathLength="100" d="' + STETH + '" stroke="var(--ld-acc)" stroke-width="4.2"/>' +
        '<path d="M23 14l3 1m17-1-3 1" stroke-width="6"/><circle cx="79" cy="40" r="11"/><circle cx="79" cy="40" r="4" fill="var(--ld-acc)" stroke="none"/>', null, 'stroke-width="3.3"');
    },
    aperture: function () {
      var id = "smdLdA" + (++uid), b = "";
      for (var i = 0; i < 8; i++) b += '<g transform="rotate(' + i * 45 + ')"><path class="smd-ld-blade" fill="' + (i === 1 ? "var(--ld-acc)" : "currentColor") + '" stroke="none" d="M-5.7 -11 L3.4 -11 L65 -72.6 H-5.7 Z"/></g>';
      return nsvg('<defs><clipPath id="' + id + '"><circle r="40"/></clipPath></defs><g clip-path="url(#' + id + ')">' + b + "</g>", "-50 -50 100 100", 'stroke-width="0"');
    },
    signature: function () {
      var b = "";
      for (var i = 0; i < 8; i++) b += '<path class="smd-ld-silk" style="--i:' + i + '" d="M' + (71 + i * 0.6).toFixed(1) + " " + (17 + i * 3.6).toFixed(1) + " C 37 " + (1 + i * 4) + " 5 " + (34 + i * 3.5).toFixed(1) + " 49 " + (40 + i * 3.5).toFixed(1) + " S 64 " + (87 + i * 3.6).toFixed(1) + " " + (23 + i * 0.6).toFixed(1) + " " + (64 + i * 3.6).toFixed(1) + '"/>';
      return nsvg(b, null, 'stroke-width="2.45"');
    }
  };
  /* look: "pen-cardio" and the like (STYLES x SPECS). */
  function styledLook(look) {
    var k = look.split("-"), st = k[0], d = SPEC[k[1]];
    function mark(attrs) { return '<path pathLength="100" d="' + d[0] + '" ' + (attrs || "") + '/><path pathLength="100" d="' + d[1] + '" ' + (attrs || "") + "/>"; }
    if (st === "pen") return nsvg(mark('opacity=".14"') + mark('class="smd-ld-pen"'));
    if (st === "focus") {
      var id = "smdLdF" + (++uid);
      return nsvg('<defs><clipPath id="' + id + '"><circle class="smd-ld-lens" cx="50" cy="50" r="24"/></clipPath></defs>' + mark('opacity=".38"') +
        '<g clip-path="url(#' + id + ')" stroke="var(--ld-acc)" stroke-width="4.6">' + mark() + "</g>");
    }
    if (st === "dots") return nsvg(mark('class="smd-ld-pd" stroke-width="3.6"'));
    if (st === "layers") return nsvg('<g stroke-width="1.6"><g class="smd-ld-layer" style="--x:-6px;--y:6px" opacity=".36">' + mark() + '</g><g class="smd-ld-layer" style="--x:6px;--y:-6px" stroke="var(--ld-acc)">' + mark() + "</g>" + mark() + "</g>");
    return nsvg('<path d="' + d[0] + '"/><path class="smd-ld-act" style="--o:' + d[2] + ";--m:" + d[3] + '" d="' + d[1] + '" stroke="var(--ld-acc)"/>');
  }
  function lookVis(look) { return VIS[look] ? VIS[look]() : SPECIAL[look] ? SPECIAL[look]() : styledLook(look); }
  /* Each place shows its looks in turn, one more each time it loads, remembered across opens. */
  var forced = null;
  function pickLook(kind) {
    if (forced) return forced;
    var set = SLOT_LOOKS[kind], i = 0;
    try { i = (parseInt(localStorage.getItem("smd_ld_turn_" + kind), 10) + 1) || 0; } catch (e) {}
    i = i % set.length;
    try { localStorage.setItem("smd_ld_turn_" + kind, String(i)); } catch (e) {}
    return set[i];
  }

  /* The line under the loader: a fact, or now and then a funny line (nextLine, above). */
  var lines = {}, fact = "", timer = 0, factDue = 0, factLeft = 0, heldCount = 0;
  function next() { return (fact = nextLine(lines, Math.random)); }
  function arm(ms) {
    if (timer || heldCount) return;
    var wait = ms || Math.max(6000, fact.length * 55);
    factDue = Date.now() + wait;
    timer = setTimeout(tick, wait);
  }
  function pauseFacts() {
    if (timer) { factLeft = Math.max(400, factDue - Date.now()); clearTimeout(timer); timer = 0; }
  }
  function resumeFacts() { if (!heldCount) arm(factLeft || 0); factLeft = 0; }
  function each(fn) { var a = document.querySelectorAll(".smd-ld-fact"); for (var i = 0; i < a.length; i++) fn(a[i]); return a.length; }
  function tick() {
    timer = 0;
    if (heldCount) return;
    if (!each(function (el) { el.classList.add("out"); })) return;
    setTimeout(function () {
      var f = next();
      if (each(function (el) { el.textContent = f; el.classList.remove("out"); })) arm();
    }, 300);
  }
  /* Light or dark follows the page behind, whatever class the app uses for its theme. */
  function rgbOf(c) { var m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(c || ""); return m && (m[4] === undefined || +m[4] > 0.5) ? [+m[1], +m[2], +m[3]] : null; }
  function pageDark() {
    try {
      var c = rgbOf(getComputedStyle(document.body).backgroundColor) || rgbOf(getComputedStyle(document.documentElement).backgroundColor);
      if (!c) { var t = rgbOf(getComputedStyle(document.body).color); return !!t && (t[0] + t[1] + t[2]) / 3 > 140; }
      return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) < 110;
    } catch (e) { return false; }
  }
  /* kind: a loader kind or a module name. Every loader carries a line, a fact or now and then a funny one (owner
     2026-12-17: "should have the quote or whatever fact with it"); withFact is kept for old callers and ignored.
     look: one of LOOKS, to show that one (the preview and the tests); otherwise the place shows its next look. */
  function html(kind, withFact, look) {
    kind = kindFor(kind);
    if (LOOKS.indexOf(look) < 0) look = pickLook(kind);
    var hk = CLASSIC.indexOf(look) >= 0 ? look : "x";
    if (!timer) next(); arm();
    /* The root carries smd-ld-<kind>, so no inner part may use a class of that form (scan, eye, scope, think, pulse). */
    return '<div class="smd-ld smd-ld-' + kind + (pageDark() ? " dk" : "") + '" data-no-skel data-kind="' + kind + '" data-look="' + look + '" style="--ld-acc:' + ACCENT[kind] + '">' +
      '<div class="smd-ld-st' + (hk === "scan" || hk === "image" || hk === "eye" ? " drag" : "") + '" data-ld="' + hk + '">' +
      '<div class="smd-ld-vis" aria-hidden="true">' + lookVis(look) + '</div></div><p class="smd-ld-fact">' + fact + "</p>" +
      '<p class="smd-ld-hint" aria-hidden="true">' + HINT[hk] + ' Hold to pause.</p></div>';
  }

  /* ---------------- touch: one set of listeners on the document serves every loader, inline or full screen ---------------- */
  function reducedMotion() { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function setRate(root, rate) {
    if (!root || !root.getAnimations) return;
    try { root.getAnimations({ subtree: true }).forEach(function (a) { a.playbackRate = rate; }); } catch (e) {}
  }
  function stageOf(e) { var t = e.target; return t && t.closest ? t.closest(".smd-ld-st") : null; }
  function stateOf(stage) { return stage._ld || (stage._ld = { kind: stage.getAttribute("data-ld"), root: stage.parentNode }); }
  function say(s, text, ms) {
    var h = s.root.querySelector(".smd-ld-hint"); if (!h) return;
    clearTimeout(s.hintT); h.textContent = text;
    if (ms) s.hintT = setTimeout(function () { h.textContent = HINT[s.kind]; }, ms);
  }
  var TAP = {
    heart: function (stage, s) {
      var vis = stage.querySelector(".smd-ld-vis"), host = stage.querySelector(".smd-ld-hs");
      setRate(vis, 2.3); say(s, "A little tachycardia, briefly.", 2600);
      clearTimeout(s.raceT); s.raceT = setTimeout(function () { setRate(vis, 1); }, 2500);
      for (var k = 0; k < 11; k++) {
        var b = document.createElement("span"), a = k / 11 * Math.PI * 2 + (Math.random() - 0.5) * 0.5, d = 58 + Math.random() * 42;
        b.className = "smd-ld-burst";
        b.setAttribute("style", "--bx:" + Math.round(Math.cos(a) * d) + "px;--by:" + Math.round(Math.sin(a) * d * 0.82 - 12) + "px;--bs:" + (0.7 + Math.random() * 0.8).toFixed(2) + ";--br:" + Math.round((Math.random() - 0.5) * 70) + "deg");
        host.appendChild(b);
        setTimeout((function (el) { return function () { if (el.parentNode) el.parentNode.removeChild(el); }; })(b), 1000);
      }
    },
    capno: function (stage, s) { s.fast = !s.fast; setRate(stage.querySelector(".smd-ld-tr"), s.fast ? 2.6 : 1); say(s, s.fast ? "Running faster. Tap again to settle it." : HINT[s.kind]); },
    scope: function (stage, s) {
      var sc = stage.querySelector(".smd-ld-sco"); s.zoom = !s.zoom;
      sc.classList.toggle("zoom", s.zoom); setRate(sc, s.zoom ? 2.3 : 1);
      say(s, s.zoom ? "Further in. Tap again to pull back." : HINT.scope);
    },
    think: function (stage, s) {
      var w = stage.querySelector(".smd-ld-tw"); w.classList.remove("go"); void w.offsetWidth; w.classList.add("go");
      say(s, "Still thinking. Brighter, though.", 1800);
    },
    study: function (stage, s) {
      var c = stage.querySelector(".c1"); s.n = (s.n || 1) + 1;
      c.classList.remove("go"); void c.offsetWidth; c.classList.add("go");
      setTimeout(function () { c.classList.remove("go"); }, 950);
      say(s, "Card " + s.n + ". Tap to deal again.");
    },
    x: function (stage, s) {
      var vis = stage.querySelector(".smd-ld-vis");
      setRate(vis, 2.3); say(s, "Quicker, for a moment.", 2600);
      clearTimeout(s.raceT); s.raceT = setTimeout(function () { setRate(vis, 1); }, 2500);
    }
  };
  TAP.ctg = TAP.capno;
  function scanAt(stage, s, e) {
    var box = stage.querySelector(".smd-ld-sc"), r = box.getBoundingClientRect();
    var top = +box.getAttribute("data-top"), h = +box.getAttribute("data-h"), all = +box.getAttribute("data-box");
    s.p = clamp(((e.clientY - r.top) / r.height * all - top) / h, 0, 1);
    box.classList.add("man");
    box.querySelector("u").style.transform = "translateY(" + (s.p * h).toFixed(1) + "px)";
    var f = box.querySelector(".s1"), cut = "inset(0 0 " + ((1 - s.p) * 100).toFixed(1) + "% 0)";
    f.style.webkitClipPath = cut; f.style.clipPath = cut;
  }
  function scanRelease(stage, s) {
    clearTimeout(s.resumeT);
    s.resumeT = setTimeout(function () {
      /* Hand the line back to the sweep where the finger left it. */
      var box = stage.querySelector(".smd-ld-sc"), u = box.querySelector("u"), f = box.querySelector(".s1"), d = (-(s.p || 0.5) * 2.4).toFixed(2) + "s";
      box.classList.remove("man"); u.style.transform = ""; f.style.webkitClipPath = ""; f.style.clipPath = "";
      u.style.animationDelay = d; f.style.animationDelay = d;
    }, 3400);
  }
  function look(stage, e) {
    var eye = stage.querySelector(".smd-ld-ey"), iris = eye.querySelector(".ir"), r = eye.getBoundingClientRect();
    var gx = e ? clamp((e.clientX - (r.left + r.width / 2)) / (r.width / 2), -1, 1) * 16 : 0;
    var gy = e ? clamp((e.clientY - (r.top + r.height / 2)) / (r.height / 2), -1, 1) * 7.5 : 0;
    iris.style.transform = "translate(" + gx.toFixed(1) + "px," + gy.toFixed(1) + "px)";
  }
  function breathe(stage, s, on) {
    var lung = stage.querySelector(".smd-ld-lung");
    if (on) {
      if (s.holding) return; s.holding = true; clearTimeout(s.settleT);
      lung.classList.add("man"); requestAnimationFrame(function () { lung.classList.add("in"); });
      say(s, "Breathing in. Let go to breathe out.");
    } else {
      if (!s.holding) return; s.holding = false; lung.classList.remove("in");
      say(s, "And out, slowly.", 1600);
      s.settleT = setTimeout(function () { lung.classList.remove("man"); }, 1150);
    }
  }
  document.addEventListener("pointerdown", function (e) {
    var stage = stageOf(e); if (!stage || reducedMotion()) return;
    var s = stateOf(stage);
    if (s.kind === "breath" || s.kind === "scan" || s.kind === "image") {
      try { stage.setPointerCapture(e.pointerId); } catch (x) {}
      s.down = true;
      if (s.kind === "breath") breathe(stage, s, true); else { clearTimeout(s.resumeT); scanAt(stage, s, e); }
    } else if (s.kind === "eye") look(stage, e);
  }, true);
  document.addEventListener("pointermove", function (e) {
    var stage = stageOf(e); if (!stage || reducedMotion()) return;
    var s = stateOf(stage);
    if (s.kind === "eye") look(stage, e);
    else if (s.down && (s.kind === "scan" || s.kind === "image")) scanAt(stage, s, e);
  }, true);
  function up(e) {
    var stage = stageOf(e); if (!stage) return;
    var s = stateOf(stage); if (!s.down) { if (s.kind === "eye" && e.pointerType !== "mouse") look(stage, null); return; }
    s.down = false;
    if (s.kind === "breath") breathe(stage, s, false); else scanRelease(stage, s);
  }
  document.addEventListener("pointerup", up, true);
  document.addEventListener("pointercancel", up, true);
  document.addEventListener("pointerout", function (e) {
    var stage = stageOf(e); if (!stage || (e.relatedTarget && stage.contains(e.relatedTarget))) return;
    var s = stateOf(stage); if (s.kind === "eye") look(stage, null);
  }, true);
  document.addEventListener("click", function (e) {
    if (Date.now() - lastHeldEnd < 400 && loaderOf(e)) { e.stopPropagation(); e.preventDefault(); return; }
    var stage = stageOf(e); if (!stage) return;
    /* The instrument is for touching: a tap on it never reaches the screen behind. */
    e.stopPropagation();
    if (reducedMotion()) return;
    var s = stateOf(stage); if (TAP[s.kind]) TAP[s.kind](stage, s);
  }, true);

  /* ---------------- touch and hold: pause dismissal, animation and fact rotation ----------------
     Pressing a loader blocks dismissal at once; holding 280ms engages the pause (pressed state, hint,
     animations frozen, fact timer frozen). Moving more than 12px before it engages cancels it, so a
     PrepReels swipe-up still swipes. Once engaged the gesture is ours: no scroll, no swipe, no tap delight.
     Release resumes everything; a ready cover then dismisses after a 350ms grace to finish reading. */
  var press = null, lastHeldEnd = 0;
  function loaderOf(e) { var t = e.target; return t && t.closest ? t.closest(".smd-ld") : null; }
  function blockDismiss(on) { if (active && press && active.el.contains(press.root)) active.held = on; }
  function engage() {
    if (!press || press.engaged) return;
    press.engaged = true; heldCount++;
    press.root.classList.add("held");
    press.root.setAttribute("aria-label", "Loading paused. Release to continue.");
    pauseFacts();
    var stage = press.root.querySelector(".smd-ld-st");
    if (stage) say(stateOf(stage), "Held. Release to continue.");
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (x) {}
  }
  function endPress(e, cancelled) {
    if (!press || (e && e.pointerId !== press.id)) return;
    var was = press.engaged, root = press.root;
    clearTimeout(press.t); blockDismiss(false); press = null;
    if (was) {
      heldCount = Math.max(0, heldCount - 1); lastHeldEnd = Date.now();
      root.classList.remove("held"); root.removeAttribute("aria-label");
      var stage = root.querySelector(".smd-ld-st");
      if (stage) { var s = stateOf(stage); say(s, HINT[s.kind] + " Hold to pause."); }
      resumeFacts();
      if (active && !cancelled) { active.until = Math.min(active.until, Date.now() + 350); settle(active); }
      else if (active) settle(active);
    } else if (active) settle(active);
  }
  document.addEventListener("pointerdown", function (e) {
    var root = loaderOf(e); if (!root || press) return;
    if (e.target.closest && e.target.closest(".smd-ld-back")) return;
    press = { id: e.pointerId, root: root, x: e.clientX, y: e.clientY, engaged: false,
      t: setTimeout(engage, 280) };
    blockDismiss(true);
  }, true);
  document.addEventListener("pointermove", function (e) {
    if (!press || e.pointerId !== press.id) return;
    if (press.engaged) { e.preventDefault(); e.stopPropagation(); return; }
    if (Math.abs(e.clientX - press.x) + Math.abs(e.clientY - press.y) > 12) endPress(e, true);
  }, true);
  document.addEventListener("pointerup", function (e) {
    var was = press && press.engaged;
    endPress(e, false);
    if (was) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  document.addEventListener("pointercancel", function (e) { endPress(e, true); }, true);
  document.addEventListener("contextmenu", function (e) { if (loaderOf(e)) e.preventDefault(); }, true);
  /* The kind for a placeholder: an explicit data-smd-loader on it or an ancestor, else the module root it sits in. */
  function contextKind(el) {
    for (var n = el; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
      var k = n.getAttribute("data-smd-loader");
      if (k && isKind(k)) return k;
      var t = [n.id]; for (var i = 0; i < n.classList.length; i++) t.push(n.classList[i]);
      if ((k = kindOfTokens(t))) return k;
    }
    return "pulse";
  }
  /* One full-screen cover at a time. It stays up until the hold time has passed and no download is pending, so a module
     can open and do its first load behind it. It sits above the modules (z-index 880 to 885). The first caller's kind wins. */
  var active = null;
  function cover(kind) {
    if (active) return active;
    kind = kindFor(kind);
    var el = document.createElement("div"), c = { el: el, until: 0, pending: 0, cancelled: false, onBack: null, t: 0, held: false };
    el.className = "smd-ld-cover" + (pageDark() ? " dk" : "");
    el.innerHTML = '<button type="button" class="smd-ld-back" aria-label="Back"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg></button><span class="smd-ld-sr" role="status">Loading</span>' + html(kind);
    document.body.appendChild(el);
    el.firstChild.addEventListener("click", function () {
      c.cancelled = true; hide(c);
      if (c.onBack) try { c.onBack(); } catch (e) {}
    });
    return (active = c);
  }
  function hide(c) {
    clearTimeout(c.t); clearInterval(c.poll);
    if (active === c) active = null;
    c.el.classList.add("out");
    setTimeout(function () { if (c.el.parentNode) c.el.parentNode.removeChild(c.el); }, 200);
  }
  function settle(c) {
    clearTimeout(c.t);
    if (c.pending || c.held) return;
    var left = c.until - Date.now();
    if (left <= 0) hide(c); else c.t = setTimeout(function () { settle(c); }, left);
  }
  /* Keep the cover up for at least ms. onBack runs if the person taps back, to close the module opened behind it.
     isOpen lets the cover leave at once if that module opens and then closes behind it (a back swipe).
     kind: a loader kind or the module's name (KARDIOX, THOREX...). */
  function hold(ms, onBack, isOpen, kind) {
    var c = cover(kind);
    /* Faster (owner 2026-12-20): ms is a ceiling, not a minimum to sit through. Cap at 900ms, and once the
       module behind is open, leave after a 250ms grace whatever ms asked for (home.js asks 2400). */
    c.until = Math.max(c.until, Date.now() + Math.min(ms || 0, 900));
    if (onBack) c.onBack = onBack;
    if (isOpen && !c.poll) {
      var seen = false, check = function () { if (active !== c) return; if (isOpen()) { if (!seen) { seen = true; c.until = Math.min(c.until, Date.now() + 250); settle(c); } } else if (seen) hide(c); };
      setTimeout(check, 0);
      c.poll = setInterval(check, 150);
    }
    settle(c);
  }
  /* Keep the cover up while p is pending, plus 150ms for the module's first paint (was 700ms). The result passes straight through,
     so the caller opens the module behind the cover. After a back tap the result never arrives and nothing opens. */
  function during(p, kind) {
    var c = cover(kind);
    c.pending++;
    return p.then(function (v) {
      if (c.cancelled) return new Promise(function () {});
      c.pending--;
      c.until = Math.max(c.until, Date.now() + 150);
      settle(c);
      return v;
    }, function (e) { c.pending--; hide(c); throw e; });
  }
  window.SMD_LOADER = { html: html, during: during, hold: hold, kindFor: kindFor, contextKind: contextKind, kinds: KINDS.slice(),
    looks: LOOKS.slice(), slotLooks: SLOT_LOOKS,
    /* force(look): every loader shows that look until force(null). For the preview page and the UI tests only. */
    force: function (look) { forced = LOOKS.indexOf(look) >= 0 ? look : null; } };
})();
