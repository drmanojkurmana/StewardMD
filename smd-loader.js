/* StewardMD loaders (smd-loader.js). ES5.
 * One loader per kind of wait, so each module shows something that fits it (owner 2026-12-16: "Using same loading
 * animation everywhere is not fine"):
 *   heart   KardiQ X: a beating heart with a small heart circling it, over a scrolling ECG (the original loader)
 *   breath  ThoreX: lungs that breathe in and out
 *   capno   Anaesthetica (Narke): a scrolling capnography trace
 *   ctg     Tokos: a scrolling CTG, fetal heart rate over contractions
 *   scan    RadioAnatome and 3D Anatomy: a scan line passes over a body outline that fills in behind it
 *   image   SknX, figures and the image library: a scan line over a picture frame
 *   eye     Ophthalmos and FundX: an eye whose pupil widens and narrows
 *   scope   Endoscopy Lab: rings moving out of a lumen, as if the scope moves forward
 *   think   MaiK and ResearchMD: a turning sparkle over three typing dots
 *   study   PrepNucleus and CliniX: a deck of cards, the top card dealt away
 *   pulse   everything else, bedside tools included: a small spinner and nothing to read
 * Look (owner 2026-12-16, "classic premium"): each instrument sits on a faintly tinted dial with a hairline ring and a
 * slowly turning tick ring, in one muted accent per module; serif type for the line under it; the cover is warm
 * off-white (or the app's dark) with a back arrow in a hairline circle. No glow, no glass, no progress bars.
 * Touch (a delight layer only, loading never waits for it): the heart races and throws small hearts, the lungs breathe
 * in while held, the traces speed up, the scan line follows a finger, the eye looks at it, the scope travels in, the
 * sparkle twirls, the deck deals a card, the spinner turns into a check. Reduced motion: all still, no touch effects.
 * A rotating line goes under the full-screen cover for the learning and imaging modules, where the first open is a long
 * download worth reading through, and under the study loader: a lesser-known medical fact, or now and then (about one
 * in four) a funny one. The spinner never gets a line or a hint: a bedside tool should open straight to work.
 * skeletons.js uses html(kind) for "Loading..." placeholders alone on a screen, choosing the kind from the module the
 * placeholder sits in (contextKind); the module loaders (kardia, prep, narke, tokos, endolab, lazy boot) use
 * during(p, module) while their scripts download, and home.js uses hold(ms, onBack, isOpen, module).
 * The motion is CSS transform and opacity, so it keeps turning while the main thread is parsing scripts.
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

  var KINDS = ["heart", "breath", "capno", "ctg", "scan", "image", "eye", "scope", "think", "study", "pulse"];
  /* The full-screen cover shows a fact for every kind but these: a bedside tool should open straight to work. */
  var NO_COVER_FACT = { pulse: 1 };
  /* Module names as callers pass them: the window global (home.js modHold, the module loaders) or the lazy-boot block. */
  var MODULE_KIND = {
    KARDIA: "heart", KARDIOX: "heart", kardia: "heart", kardiox: "heart",
    THOREX: "breath", thorex: "breath",
    NARKE: "capno", narke: "capno",
    TOKOS: "ctg", tokos: "ctg",
    ATLAS: "scan", atlas: "scan",
    SKNX: "image", sknx: "image", fig_viewer: "image",
    OPHTHALMOS: "eye", ophthalmos: "eye", FUNDX: "eye", fundx: "eye",
    ENDOLAB: "scope", endolab: "scope", ENDOREPORT: "scope", endoreport: "scope",
    research: "think", RESEARCH: "think",
    PREP: "study", prep: "study", CLINIX: "study", clinix: "study"
  };
  /* A placeholder inside one of these module roots takes that module's loader. Exact ids and root classes only, so a
     class that merely shares a prefix in another module (ward.js has tx- classes) never moves a loader. */
  var ROOT_KIND = {
    kardioxRoot: "heart",
    thorexRoot: "breath",
    smdNarke: "capno", "nrk-root": "capno",
    smdTokos: "ctg", "tok-root": "ctg",
    smdAtlas: "scan", atlasSheet: "scan", "atlas-overlay": "scan", "a3d-overlay": "scan",
    sknxRoot: "image", smdImgLib: "image",
    smdOphthalmos: "eye", "oph-overlay": "eye", fundxRoot: "eye",
    edlSheet: "scope", "edl-overlay": "scope",
    researchMD: "think", smdMaikAsk: "think",
    smdPrep: "study", "pn-root": "study", clinixRoot: "study"
  };
  function isKind(k) { return KINDS.indexOf(k) >= 0; }
  function kindFor(name) { return isKind(name) ? name : (name && MODULE_KIND[name]) || "pulse"; }
  /* tokens: an element's id and class names, nearest element first. "" when none belongs to a known module root. */
  function kindOfTokens(tokens) {
    for (var i = 0; i < tokens.length; i++) if (tokens[i] && Object.prototype.hasOwnProperty.call(ROOT_KIND, tokens[i])) return ROOT_KIND[tokens[i]];
    return "";
  }
  if (typeof module !== "undefined" && module.exports) module.exports = { FACTS: FACTS, JOKES: JOKES, nextLine: nextLine, KINDS: KINDS, MODULE_KIND: MODULE_KIND, ROOT_KIND: ROOT_KIND, kindFor: kindFor, kindOfTokens: kindOfTokens };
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
    eye: "#178275", scope: "#bd5c4b", think: "#6e5ca6", study: "#2c7463", pulse: "#178275" };
  var VIOLET = "#6e5ca6";
  /* What a touch does, said in one quiet line. The spinner has none: a bedside tool opens straight to work. */
  var HINT = { heart: "Tap the heart, and it races.", breath: "Press and hold to breathe in.", capno: "Tap the trace to change its pace.",
    ctg: "Tap the traces to change their pace.", scan: "Drag the line down the body.", image: "Drag the line through the picture.",
    eye: "Move your finger, and it follows.", scope: "Tap to travel further in.", think: "Tap the sparkle.", study: "Tap to deal the next card." };
  var FADE = "-webkit-mask-image:linear-gradient(90deg,transparent,#000 20%,#000 80%,transparent);mask-image:linear-gradient(90deg,transparent,#000 20%,#000 80%,transparent)";
  var LIGHT_SEL = ".smd-ld-cover";
  var COVER_DARK = "background:#0f1418;color:#e8edf0;--ld-card:#1b2329;--ld-edge:rgba(255,255,255,.09);--ld-line:rgba(255,255,255,.16)";
  var css =
    ".smd-ld{--ld-card:#fff;--ld-edge:rgba(58,48,36,.13);--ld-line:rgba(39,49,60,.14);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;box-sizing:border-box;width:100%;min-height:min(62vh,480px);padding:24px 20px;text-align:center}" +
    ".smd-ld.dk{--ld-card:#1b2329;--ld-edge:rgba(255,255,255,.09);--ld-line:rgba(255,255,255,.16)}" +
    ".smd-ld.nofact{min-height:min(48vh,360px)}" +
    /* the stage: the instrument on its dial. Staggered entrance: the instrument, then the line, then the hint. */
    ".smd-ld-st{position:relative;flex:none;width:220px;height:220px;display:flex;align-items:center;justify-content:center;touch-action:manipulation;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;cursor:pointer;animation:smdLdUp .7s " + EASE + " both}" +
    ".smd-ld-st.drag{touch-action:none}" +
    ".smd-ld-dial{position:absolute;left:50%;top:50%;width:220px;height:220px;margin:-110px 0 0 -110px;color:var(--ld-acc);pointer-events:none}" +
    ".smd-ld-dial svg{display:block;width:100%;height:100%;overflow:visible}" +
    ".smd-ld-dial .tk{transform-box:fill-box;transform-origin:center;animation:smdLdSpin 60s linear infinite}" +
    ".smd-ld-vis{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px}" +
    ".smd-ld-fact{margin:0;max-width:20.5em;min-height:4.35em;font-family:" + SERIF + ";font-size:17.5px;line-height:1.45;font-weight:400;letter-spacing:-.002em;opacity:.88;text-wrap:balance;transition:opacity .3s ease;animation:smdLdUp .7s " + EASE + " .09s both}" +
    ".smd-ld-fact.out{opacity:0}" +
    ".smd-ld-hint{margin:-8px 0 0;font-family:" + SERIF + ";font-style:italic;font-size:14px;line-height:1.4;opacity:.58;min-height:1.4em;animation:smdLdUp .7s " + EASE + " .18s both}" +
    ".smd-ld.nofact .smd-ld-hint{margin-top:-4px}" +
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
    /* pulse: a small spinner, nothing to read; a tap turns it into a check for a moment */
    ".smd-ld-pl{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;width:120px;height:108px}" +
    ".smd-ld-sw{position:relative;width:46px;height:46px;transition:transform .6s " + SPRING + "}" +
    ".smd-ld-sp{position:absolute;inset:0;box-sizing:border-box;border-radius:50%;border:3px solid rgba(128,128,128,.22);border-top-color:var(--ld-acc);animation:smdLdSpin .85s linear infinite;transition:border-color .35s ease}" +
    ".smd-ld-ck{position:absolute;inset:0;width:46px;height:46px}" +
    ".smd-ld-ck path{stroke:var(--ld-acc);stroke-dasharray:34;stroke-dashoffset:34;transition:stroke-dashoffset .5s " + EASE + " .12s}" +
    ".smd-ld-ok{font-family:" + SERIF + ";font-style:italic;font-size:18px;line-height:1.2;opacity:0;transform:translateY(5px);transition:opacity .4s ease .1s,transform .5s " + SPRING + " .1s}" +
    ".smd-ld-pl.done .smd-ld-sw{transform:scale(1.12)}" +
    ".smd-ld-pl.done .smd-ld-sp{animation:none;border-color:var(--ld-acc)}" +
    ".smd-ld-pl.done .smd-ld-ck path{stroke-dashoffset:0}" +
    ".smd-ld-pl.done .smd-ld-ok{opacity:.85;transform:none}" +
    /* the full-screen cover: warm off-white, or the app's dark, with a back arrow in a hairline circle */
    ".smd-ld-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}" +
    LIGHT_SEL + "{position:fixed;inset:0;z-index:900;display:flex;align-items:center;justify-content:center;padding:max(env(safe-area-inset-top,0px),60px) 0 env(safe-area-inset-bottom,0px);box-sizing:border-box;overflow:auto;background:#faf9f6;color:#27313c;--ld-card:#fff;--ld-edge:rgba(58,48,36,.13);--ld-line:rgba(39,49,60,.14);transition:opacity .2s ease}" +
    ".smd-ld-cover.dk{" + COVER_DARK + "}" +
    ".smd-ld-cover.out{opacity:0;pointer-events:none}" +
    ".smd-ld-cover .smd-ld{min-height:0}" +
    ".smd-ld-cover .smd-ld-fact{font-size:19.5px;max-width:19.5em}" +
    ".smd-ld-back{position:absolute;left:16px;top:calc(env(safe-area-inset-top,0px) + 10px);width:44px;height:44px;box-sizing:border-box;border:1px solid var(--ld-edge);border-radius:50%;background:var(--ld-card);color:inherit;font:inherit;padding:0;box-shadow:0 4px 14px rgba(16,24,32,.06);display:flex;align-items:center;justify-content:center;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform .4s " + SPRING + "}" +
    ".smd-ld-back:active{transform:scale(.92)}" +
    "@media (min-height:700px) and (min-width:380px){.smd-ld-cover .smd-ld-st{margin:12px 0}.smd-ld-cover .smd-ld-dial,.smd-ld-cover .smd-ld-vis{transform:scale(1.1)}}" +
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
    "@keyframes smdLdSpin{to{transform:rotate(360deg)}}" +
    "@keyframes smdLdRing{0%{transform:scale(.14);opacity:0}30%{opacity:.85}100%{transform:scale(1);opacity:0}}" +
    "@keyframes smdLdSpk{0%{transform:rotate(0) scale(.9)}50%{transform:rotate(45deg) scale(1.06)}100%{transform:rotate(90deg) scale(.9)}}" +
    "@keyframes smdLdTwirl{0%{transform:rotate(0) scale(1)}55%{transform:rotate(205deg) scale(1.34)}100%{transform:rotate(360deg) scale(1)}}" +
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
  /* The dial behind every instrument: a faint tinted disc, a hairline ring, an inner ring and a slowly turning tick ring. */
  var DIAL = '<i class="smd-ld-dial" aria-hidden="true"><svg viewBox="0 0 220 220" fill="none">' +
    '<circle cx="110" cy="110" r="98" fill="currentColor" fill-opacity=".065" stroke="currentColor" stroke-opacity=".18"/>' +
    '<circle cx="110" cy="110" r="87" stroke="currentColor" stroke-opacity=".1"/>' +
    '<circle class="tk" cx="110" cy="110" r="106" stroke="currentColor" stroke-opacity=".32" stroke-width="6" stroke-dasharray="1.2 17.3"/></svg></i>';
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
    study: function () { var c = "<b></b><b></b><b></b>"; return '<div class="smd-ld-deck"><i class="c3">' + c + '</i><i class="c2">' + c + '</i><i class="c1">' + c + "</i></div>"; },
    pulse: function () {
      return '<div class="smd-ld-pl"><div class="smd-ld-sw"><div class="smd-ld-sp"></div><svg class="smd-ld-ck" viewBox="0 0 46 46" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M14 24l6.5 6.5L33 17"/></svg></div>' +
        '<span class="smd-ld-ok">Ready</span></div>';
    }
  };
  function scanBox(cls, w, h, glyph, top, box) {
    var g = svg(w, h, glyph).replace('fill="none"', 'fill="currentColor"');
    return '<div class="smd-ld-sc' + cls + '" data-top="' + top + '" data-h="' + h + '" data-box="' + box + '">' + g.replace("<svg", '<svg class="s0"') + g.replace("<svg", '<svg class="s1"') +
      '<u></u><b class="tl"></b><b class="tr"></b><b class="bl"></b><b class="br"></b></div>';
  }

  /* The line under the loader: a fact, or now and then a funny line (nextLine, above). */
  var lines = {}, fact = "", timer = 0;
  function next() { return (fact = nextLine(lines, Math.random)); }
  function arm() { if (!timer) timer = setTimeout(tick, Math.max(6000, fact.length * 55)); }
  function each(fn) { var a = document.querySelectorAll(".smd-ld-fact"); for (var i = 0; i < a.length; i++) fn(a[i]); return a.length; }
  function tick() {
    timer = 0;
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
  /* kind: a loader kind or a module name. withFact: show the rotating line under it (default: only for study). The
     spinner never shows one, whatever the caller asks. */
  function html(kind, withFact) {
    kind = kindFor(kind);
    if (withFact === undefined) withFact = kind === "study";
    if (kind === "pulse") withFact = false;
    var f = "", hint = HINT[kind];
    if (withFact) { if (!timer) next(); arm(); f = '<p class="smd-ld-fact">' + fact + "</p>"; }
    /* The root carries smd-ld-<kind>, so no inner part may use a class of that form (scan, eye, scope, think, pulse). */
    return '<div class="smd-ld smd-ld-' + kind + (withFact ? "" : " nofact") + (pageDark() ? " dk" : "") + '" data-no-skel data-kind="' + kind + '" style="--ld-acc:' + ACCENT[kind] + '">' +
      '<div class="smd-ld-st' + (kind === "scan" || kind === "image" || kind === "eye" ? " drag" : "") + '" data-ld="' + kind + '">' + DIAL +
      '<div class="smd-ld-vis" aria-hidden="true">' + VIS[kind]() + "</div></div>" + f +
      (hint ? '<p class="smd-ld-hint" aria-hidden="true">' + hint + "</p>" : "") + "</div>";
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
    pulse: function (stage, s) {
      var p = stage.querySelector(".smd-ld-pl"); p.classList.add("done");
      clearTimeout(s.doneT); s.doneT = setTimeout(function () { p.classList.remove("done"); }, 1700);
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
    var stage = stageOf(e); if (!stage) return;
    /* The instrument is for touching: a tap on it never reaches the screen behind. */
    e.stopPropagation();
    if (reducedMotion()) return;
    var s = stateOf(stage); if (TAP[s.kind]) TAP[s.kind](stage, s);
  }, true);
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
    var el = document.createElement("div"), c = { el: el, until: 0, pending: 0, cancelled: false, onBack: null, t: 0 };
    el.className = "smd-ld-cover" + (pageDark() ? " dk" : "");
    el.innerHTML = '<button type="button" class="smd-ld-back" aria-label="Back"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg></button><span class="smd-ld-sr" role="status">Loading</span>' + html(kind, !NO_COVER_FACT[kind]);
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
    setTimeout(function () { if (c.el.parentNode) c.el.parentNode.removeChild(c.el); }, 220);
  }
  function settle(c) {
    clearTimeout(c.t);
    if (c.pending) return;
    var left = c.until - Date.now();
    if (left <= 0) hide(c); else c.t = setTimeout(function () { settle(c); }, left);
  }
  /* Keep the cover up for at least ms. onBack runs if the person taps back, to close the module opened behind it.
     isOpen lets the cover leave at once if that module opens and then closes behind it (a back swipe).
     kind: a loader kind or the module's name (KARDIOX, THOREX...). */
  function hold(ms, onBack, isOpen, kind) {
    var c = cover(kind);
    c.until = Math.max(c.until, Date.now() + ms);
    if (onBack) c.onBack = onBack;
    if (isOpen && !c.poll) {
      var seen = false, check = function () { if (active !== c) return; if (isOpen()) seen = true; else if (seen) hide(c); };
      setTimeout(check, 0);
      c.poll = setInterval(check, 150);
    }
    settle(c);
  }
  /* Keep the cover up while p is pending, plus a moment for the module's first paint. The result passes straight through,
     so the caller opens the module behind the cover. After a back tap the result never arrives and nothing opens. */
  function during(p, kind) {
    var c = cover(kind);
    c.pending++;
    return p.then(function (v) {
      if (c.cancelled) return new Promise(function () {});
      c.pending--;
      c.until = Math.max(c.until, Date.now() + 700);
      settle(c);
      return v;
    }, function (e) { c.pending--; hide(c); throw e; });
  }
  window.SMD_LOADER = { html: html, during: during, hold: hold, kindFor: kindFor, contextKind: contextKind, kinds: KINDS.slice() };
})();
