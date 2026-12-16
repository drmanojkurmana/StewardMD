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
 * A rotating lesser-known medical fact goes under the full-screen cover for the learning and imaging modules, where the
 * first open is a long download worth reading through, and under the study loader. Bedside tools never get a fact.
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
    ENDOLAB: "scope", endolab: "scope",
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
  if (typeof module !== "undefined" && module.exports) module.exports = { FACTS: FACTS, KINDS: KINDS, MODULE_KIND: MODULE_KIND, ROOT_KIND: ROOT_KIND, kindFor: kindFor, kindOfTokens: kindOfTokens };
  if (typeof window === "undefined") return;
  try { if (localStorage.getItem("smd_loader") === "0") return; } catch (e) {}

  /* ---------------- heart (unchanged): the moon orbits once in two beats; the ECG moves one complex per beat ---------------- */
  var BEAT = 1.2, ORBIT = BEAT * 2, RADIUS = 66, DEPTH = 15, RED = "#e8405a", SINE = "cubic-bezier(.37,0,.63,1)";
  var HEART = "M12 21C5 15.5 2 12 2 8a5 5 0 0 1 10-1.5A5 5 0 0 1 22 8c0 4-3 7.5-10 13z";
  function mask(svg) { var u = "url(\"data:image/svg+xml," + encodeURIComponent(svg) + "\")"; return "-webkit-mask:" + u + " center/100% 100% no-repeat;mask:" + u + " center/100% 100% no-repeat;"; }
  var SHARP = mask("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='" + HEART + "'/></svg>");
  /* Accent colours sit at mid lightness so they read on the light and the dark themes alike. */
  var TEAL = "#1fae9e", AMBER = "#e0a10b", ROSE = "#df4f7c", VIOLET = "#8a78e0", LUNG = "#4aa3d3", CORAL = "#e07568";
  var FADE = "-webkit-mask-image:linear-gradient(90deg,transparent,#000 22%,#000 78%,transparent);mask-image:linear-gradient(90deg,transparent,#000 22%,#000 78%,transparent)";
  var DARK = "body.dark .smd-ld,body.v3-dark .smd-ld";
  var css =
    ".smd-ld{--ld-card:#fff;--ld-edge:rgba(20,30,40,.1);--ld-line:rgba(20,30,40,.12);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px;box-sizing:border-box;width:100%;min-height:min(62vh,460px);padding:24px;text-align:center;animation:smdLdIn .24s .12s both}" +
    DARK + "{--ld-card:#20272d;--ld-edge:rgba(255,255,255,.08);--ld-line:rgba(255,255,255,.12)}" +
    "@media (prefers-color-scheme:dark){html:not([data-theme=light]) body:not(.light) .smd-ld{--ld-card:#20272d;--ld-edge:rgba(255,255,255,.08);--ld-line:rgba(255,255,255,.12)}}" +
    ".smd-ld.nofact{min-height:min(48vh,360px);gap:0}" +
    ".smd-ld-vis{display:flex;flex-direction:column;align-items:center;gap:8px}" +
    /* heart */
    ".smd-ld-stage{width:190px;height:120px;display:flex;align-items:center;justify-content:center}" +
    ".smd-ld-sys{position:relative;width:0;height:0;transform:rotate(-10deg)}" +
    ".smd-ld-earth{position:absolute;left:-33px;top:-33px;width:66px;height:66px;transform:rotate(10deg)}" +
    ".smd-ld-earth i,.smd-ld-m i{display:block;background:linear-gradient(165deg,#ff7087," + RED + " 55%,#c81e43);" + SHARP + "}" +
    ".smd-ld-earth i{width:100%;height:100%}" +
    ".smd-ld-m,.smd-ld-x,.smd-ld-z{position:absolute;left:0;top:0}" +
    ".smd-ld-x{animation:smdLdX " + (ORBIT / 2) + "s " + SINE + " var(--x) infinite alternate}" +
    ".smd-ld-z{animation:smdLdZ " + (ORBIT / 2) + "s " + SINE + " var(--z) infinite alternate}" +
    ".smd-ld-m i{position:absolute;transform:rotate(10deg)}" +
    ".smd-ld-f{animation:smdLdF " + ORBIT + "s linear var(--z) infinite}" +
    ".smd-ld-b{animation:smdLdB " + ORBIT + "s linear var(--z) infinite}" +
    ".smd-ld-beat{width:100%;height:100%;animation:smdLdBeat " + BEAT + "s linear infinite}" +
    ".smd-ld-ecg{width:220px;height:40px;overflow:hidden;color:" + RED + ";" + FADE + "}" +
    ".smd-ld-ecg svg{display:block;animation:smdLdEcg " + BEAT + "s linear infinite}" +
    /* capno and ctg: a monitor trace scrolling left, one period (110 px) per cycle */
    ".smd-ld-tr{width:240px;height:72px;overflow:hidden;" + FADE + "}" +
    ".smd-ld-tr svg{display:block;animation:smdLdEcg var(--d) linear infinite}" +
    /* breath */
    ".smd-ld-lung{width:124px;height:112px;overflow:visible}" +
    ".smd-ld-lung g{transform-box:fill-box;animation:smdLdBr 2s cubic-bezier(.45,0,.55,1) -1s infinite alternate}" +
    ".smd-ld-lung .l{transform-origin:100% 0}.smd-ld-lung .r{transform-origin:0 0}" +
    /* scan and image: a line sweeps down and back, and the shape fills in behind it */
    ".smd-ld-scan{position:relative;width:124px;height:156px}" +
    ".smd-ld-scan.img{width:156px;height:124px}" +
    ".smd-ld-scan svg{position:absolute;left:50%;top:18px;width:62px;height:120px;margin-left:-31px;color:" + TEAL + "}" +
    ".smd-ld-scan.img svg{top:22px;width:104px;height:80px;margin-left:-52px}" +
    ".smd-ld-scan .s0{opacity:.18}" +
    ".smd-ld-scan .s1{opacity:.78;animation:smdLdFill 2.4s cubic-bezier(.45,0,.55,1) -1.2s infinite alternate}" +
    ".smd-ld-scan u{position:absolute;left:12px;right:12px;top:18px;height:2px;border-radius:2px;background:" + TEAL + ";box-shadow:0 0 10px 2px rgba(31,174,158,.55);animation:smdLdLine 2.4s cubic-bezier(.45,0,.55,1) -1.2s infinite alternate}" +
    ".smd-ld-scan.img u{top:22px;animation-name:smdLdLine2}" +
    ".smd-ld-scan b{position:absolute;width:18px;height:18px;border:2.5px solid " + TEAL + ";opacity:.85}" +
    ".smd-ld-scan .tl{left:0;top:0;border-right:0;border-bottom:0;border-radius:8px 0 0 0}" +
    ".smd-ld-scan .tr{right:0;top:0;border-left:0;border-bottom:0;border-radius:0 8px 0 0}" +
    ".smd-ld-scan .bl{left:0;bottom:0;border-right:0;border-top:0;border-radius:0 0 0 8px}" +
    ".smd-ld-scan .br{right:0;bottom:0;border-left:0;border-top:0;border-radius:0 0 8px 0}" +
    /* eye */
    ".smd-ld-eye{width:150px;height:88px;overflow:visible}" +
    ".smd-ld-eye .pu{transform-box:fill-box;transform-origin:center;animation:smdLdPu 2.6s cubic-bezier(.45,0,.55,1) -1.3s infinite alternate}" +
    ".smd-ld-eye .fi{transform-box:fill-box;transform-origin:center;animation:smdLdSpin 14s linear infinite}" +
    /* scope */
    ".smd-ld-scope{position:relative;width:128px;height:128px}" +
    ".smd-ld-scope i{position:absolute;inset:0;border-radius:50%;border:2px solid " + CORAL + ";opacity:0;animation:smdLdRing 2.4s cubic-bezier(.3,0,.7,1) infinite}" +
    ".smd-ld-scope i:nth-child(2){animation-delay:-.6s}.smd-ld-scope i:nth-child(3){animation-delay:-1.2s}.smd-ld-scope i:nth-child(4){animation-delay:-1.8s}" +
    ".smd-ld-scope em{position:absolute;left:50%;top:50%;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;background:radial-gradient(circle,#2a0f0f 35%,rgba(224,117,104,.5) 70%,transparent 72%)}" +
    /* think */
    ".smd-ld-think{position:relative;display:flex;flex-direction:column;align-items:center;gap:18px}" +
    ".smd-ld-spk{position:relative;width:56px;height:56px}" +
    ".smd-ld-spk svg{position:absolute;display:block}" +
    ".smd-ld-spk .a{inset:0;color:" + TEAL + ";animation:smdLdSpk 3.2s cubic-bezier(.45,0,.55,1) infinite}" +
    ".smd-ld-spk .c{right:-14px;top:-8px;width:18px;height:18px;color:" + VIOLET + ";animation:smdLdTw 1.6s ease-in-out -.8s infinite alternate}" +
    ".smd-ld-dots{display:flex;gap:7px}" +
    ".smd-ld-dots i{width:8px;height:8px;border-radius:50%;background:currentColor;opacity:.45;animation:smdLdDot 1.1s ease-in-out infinite}" +
    ".smd-ld-dots i:nth-child(2){animation-delay:.16s}.smd-ld-dots i:nth-child(3){animation-delay:.32s}" +
    /* study */
    ".smd-ld-deck{position:relative;width:132px;height:104px}" +
    ".smd-ld-deck i{position:absolute;left:16px;top:10px;width:96px;height:74px;box-sizing:border-box;padding:14px 12px;border-radius:12px;background:var(--ld-card);border:1px solid var(--ld-edge);box-shadow:0 6px 18px rgba(0,0,0,.12);display:flex;flex-direction:column;gap:8px}" +
    ".smd-ld-deck .c3{transform:translate(10px,9px) rotate(7deg);opacity:.5}" +
    ".smd-ld-deck .c2{transform:translate(5px,4px) rotate(3.5deg);opacity:.8}" +
    ".smd-ld-deck .c1{animation:smdLdDeal 2.8s cubic-bezier(.45,0,.55,1) infinite}" +
    ".smd-ld-deck b{display:block;height:7px;border-radius:4px;background:var(--ld-line)}" +
    ".smd-ld-deck b:first-child{width:46%;background:" + TEAL + ";opacity:.75}.smd-ld-deck b:nth-child(2){width:88%}.smd-ld-deck b:nth-child(3){width:64%}" +
    /* pulse */
    ".smd-ld-pulse{width:38px;height:38px;box-sizing:border-box;border-radius:50%;border:3px solid rgba(128,128,128,.2);border-top-color:" + TEAL + ";animation:smdLdSpin .85s linear infinite}" +
    /* fact */
    ".smd-ld-fact{margin:0;max-width:21em;font-size:19px;line-height:1.36;font-weight:500;letter-spacing:-.012em;opacity:.86;transition:opacity .26s ease;text-wrap:balance}" +
    ".smd-ld-fact.out{opacity:0}" +
    ".smd-ld-fact span{display:inline-block;animation:smdLdWord .42s cubic-bezier(.23,1,.32,1) both;animation-delay:calc(var(--i)*24ms)}" +
    ".smd-ld-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}" +
    ".smd-ld-cover{position:fixed;inset:0;z-index:900;display:flex;align-items:center;justify-content:center;transition:opacity .2s ease}" +
    ".smd-ld-cover.out{opacity:0;pointer-events:none}" +
    ".smd-ld-back{position:absolute;left:12px;top:calc(env(safe-area-inset-top,0px) + 8px);width:44px;height:44px;border:0;border-radius:50%;background:transparent;color:inherit;font:inherit;display:flex;align-items:center;justify-content:center;touch-action:manipulation;-webkit-tap-highlight-color:transparent}" +
    ".smd-ld-back:active{opacity:.5}" +
    "@keyframes smdLdIn{from{opacity:0}to{opacity:1}}" +
    "@keyframes smdLdX{from{transform:translateX(-" + RADIUS + "px)}to{transform:translateX(" + RADIUS + "px)}}" +
    "@keyframes smdLdZ{from{transform:translateY(" + DEPTH + "px) scale(1.2)}to{transform:translateY(-" + DEPTH + "px) scale(.72)}}" +
    "@keyframes smdLdF{0%,24.9%{opacity:1}25%,74.9%{opacity:0}75%,100%{opacity:1}}" +
    "@keyframes smdLdB{0%,24.9%{opacity:0}25%,74.9%{opacity:1}75%,100%{opacity:0}}" +
    "@keyframes smdLdBeat{0%,33%,100%{transform:scale(1)}43%{transform:scale(1.1)}52%{transform:scale(1)}60%{transform:scale(1.05)}72%{transform:scale(1)}}" +
    "@keyframes smdLdEcg{to{transform:translateX(-110px)}}" +
    "@keyframes smdLdBr{from{transform:scale(.93,.95)}to{transform:scale(1.04,1.03)}}" +
    "@keyframes smdLdFill{from{-webkit-clip-path:inset(0 0 100% 0);clip-path:inset(0 0 100% 0)}to{-webkit-clip-path:inset(0);clip-path:inset(0)}}" +
    "@keyframes smdLdLine{from{transform:translateY(0)}to{transform:translateY(120px)}}" +
    "@keyframes smdLdLine2{from{transform:translateY(0)}to{transform:translateY(80px)}}" +
    "@keyframes smdLdPu{from{transform:scale(.62)}to{transform:scale(1.3)}}" +
    "@keyframes smdLdSpin{to{transform:rotate(360deg)}}" +
    "@keyframes smdLdRing{0%{transform:scale(.14);opacity:0}30%{opacity:.85}100%{transform:scale(1);opacity:0}}" +
    "@keyframes smdLdSpk{0%{transform:rotate(0) scale(.9)}50%{transform:rotate(45deg) scale(1.06)}100%{transform:rotate(90deg) scale(.9)}}" +
    "@keyframes smdLdTw{from{opacity:.25;transform:scale(.7)}to{opacity:1;transform:scale(1)}}" +
    "@keyframes smdLdDot{0%,60%,100%{transform:none;opacity:.35}30%{transform:translateY(-6px);opacity:.9}}" +
    "@keyframes smdLdDeal{0%,52%{transform:none;opacity:1}74%{transform:translate(64px,-6px) rotate(14deg);opacity:0}75%{transform:translate(5px,4px) rotate(3.5deg) scale(.96);opacity:0}100%{transform:none;opacity:1}}" +
    "@keyframes smdLdWord{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}" +
    /* Reduced motion: everything holds still. The negative delays above pause each loader on a readable frame. */
    "@media (prefers-reduced-motion:reduce){.smd-ld *{animation-play-state:paused!important}.smd-ld-fact span{animation:none}.smd-ld-scope i{opacity:.5}}";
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
  var LUNGS = '<path d="M62 6v26M62 30l-11 9M62 30l11 9" stroke="currentColor" stroke-opacity=".45" stroke-width="5"/>' +
    '<g class="l"><path fill="' + LUNG + '" fill-opacity=".9" d="M50 26C33 30 16 56 15 78c-1 14 8 20 20 18 11-2 19-10 19-22V31c0-4-1-6-4-5z"/></g>' +
    '<g class="r"><path fill="' + LUNG + '" fill-opacity=".9" d="M74 26c17 4 34 30 35 52 1 14-8 20-20 18-11-2-19-10-19-22V31c0-4 1-6 4-5z"/></g>';
  var STAR = "M12 0c1.2 7 4.8 10.8 12 12-7.2 1.2-10.8 5-12 12-1.2-7-4.8-10.8-12-12C7.2 10.8 10.8 7 12 0z";
  var VIS = {
    heart: function () {
      return '<div class="smd-ld-stage"><div class="smd-ld-sys">' + SYSTEM + '</div></div><div class="smd-ld-ecg">' +
        svg(440, 40, '<path d="' + ECG + '" stroke="currentColor" stroke-width="2"/>') + "</div>";
    },
    breath: function () { return svg(124, 112, LUNGS, "smd-ld-lung"); },
    capno: function () {
      return '<div class="smd-ld-tr" style="--d:2.4s">' + svg(440, 72, '<path d="' + CAPNO + 'z" fill="' + AMBER + '" fill-opacity=".14"/><path d="' + CAPNO + '" stroke="' + AMBER + '" stroke-width="2.5"/>') + "</div>";
    },
    ctg: function () {
      return '<div class="smd-ld-tr" style="--d:2.8s">' + svg(440, 72, '<path d="' + FHR + '" stroke="' + ROSE + '" stroke-width="2"/><path d="M0 40h440" stroke="currentColor" stroke-opacity=".12" stroke-dasharray="3 5"/><path d="' + TOCO + '" stroke="' + VIOLET + '" stroke-width="2"/>') + "</div>";
    },
    scan: function () { return scanBox("", 62, 120, BODY); },
    image: function () { return scanBox(" img", 104, 80, PIC); },
    eye: function () {
      return svg(150, 88, '<path d="M8 44C32 10 118 10 142 44 118 78 32 78 8 44z" stroke="currentColor" stroke-opacity=".5" stroke-width="3"/>' +
        '<circle cx="75" cy="44" r="23" fill="' + TEAL + '"/>' +
        '<circle class="fi" cx="75" cy="44" r="16" stroke="#fff" stroke-opacity=".35" stroke-width="5" stroke-dasharray="1.5 3"/>' +
        '<circle class="pu" cx="75" cy="44" r="9" fill="#0c1a20"/><circle cx="83" cy="36" r="4" fill="#fff" fill-opacity=".85"/>', "smd-ld-eye");
    },
    scope: function () { return '<div class="smd-ld-scope"><i></i><i></i><i></i><i></i><em></em></div>'; },
    think: function () {
      return '<div class="smd-ld-think"><div class="smd-ld-spk"><svg class="a" viewBox="0 0 24 24"><path fill="currentColor" d="' + STAR + '"/></svg>' +
        '<svg class="c" viewBox="0 0 24 24"><path fill="currentColor" d="' + STAR + '"/></svg></div><div class="smd-ld-dots"><i></i><i></i><i></i></div></div>';
    },
    study: function () { var c = "<b></b><b></b><b></b>"; return '<div class="smd-ld-deck"><i class="c3">' + c + '</i><i class="c2">' + c + '</i><i class="c1">' + c + "</i></div>"; },
    pulse: function () { return '<div class="smd-ld-pulse"></div>'; }
  };
  function scanBox(cls, w, h, glyph) {
    var g = svg(w, h, glyph).replace('fill="none"', 'fill="currentColor"');
    return '<div class="smd-ld-scan' + cls + '">' + g.replace("<svg", '<svg class="s0"') + g.replace("<svg", '<svg class="s1"') +
      '<u></u><b class="tl"></b><b class="tr"></b><b class="bl"></b><b class="br"></b></div>';
  }

  var deck = [], fact = "", timer = 0;
  function next() {
    if (!deck.length) {
      deck = FACTS.slice();
      for (var i = deck.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
    }
    return (fact = deck.pop());
  }
  function words(f) {
    return f.split(" ").map(function (w, i) { return '<span style="--i:' + i + '">' + w + "</span>"; }).join(" ");
  }
  function arm() { if (!timer) timer = setTimeout(tick, Math.max(4600, fact.length * 62)); }
  function each(fn) { var a = document.querySelectorAll(".smd-ld-fact"); for (var i = 0; i < a.length; i++) fn(a[i]); return a.length; }
  function tick() {
    timer = 0;
    if (!each(function (el) { el.classList.add("out"); })) return;
    setTimeout(function () {
      var f = next();
      if (each(function (el) { el.innerHTML = words(f); el.classList.remove("out"); })) arm();
    }, 280);
  }
  /* kind: a loader kind or a module name. withFact: show the rotating fact under it (default: only for study). */
  function html(kind, withFact) {
    kind = kindFor(kind);
    if (withFact === undefined) withFact = kind === "study";
    var f = "";
    if (withFact) { if (!timer) next(); arm(); f = '<p class="smd-ld-fact">' + words(fact) + "</p>"; }
    return '<div class="smd-ld smd-ld-' + kind + (withFact ? "" : " nofact") + '" data-no-skel data-kind="' + kind + '"><div class="smd-ld-vis" aria-hidden="true">' + VIS[kind]() + "</div>" + f + "</div>";
  }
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
  function pageColours() {
    var b = getComputedStyle(document.body), h = getComputedStyle(document.documentElement);
    var clear = /^(transparent|rgba\(.*, 0\))$/;
    return { bg: !clear.test(b.backgroundColor) ? b.backgroundColor : !clear.test(h.backgroundColor) ? h.backgroundColor : "#101418", fg: b.color };
  }
  /* One full-screen cover at a time. It stays up until the hold time has passed and no download is pending, so a module
     can open and do its first load behind it. It sits above the modules (z-index 880 to 885). The first caller's kind wins. */
  var active = null;
  function cover(kind) {
    if (active) return active;
    kind = kindFor(kind);
    var col = pageColours(), el = document.createElement("div"), c = { el: el, until: 0, pending: 0, cancelled: false, onBack: null, t: 0 };
    el.className = "smd-ld-cover";
    el.style.background = col.bg; el.style.color = col.fg;
    el.innerHTML = '<button type="button" class="smd-ld-back" aria-label="Back"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg></button><span class="smd-ld-sr" role="status">Loading</span>' + html(kind, !NO_COVER_FACT[kind]);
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
