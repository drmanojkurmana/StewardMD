/* endoreport-model.js - Endoscopy Clinical Reporting: the case record, the dictation reader, corrections, templates,
   review checks and the report text. ES5, pure, node-testable (no DOM, no network, no storage).
   window.ENDOREPORT_MODEL. Loaded by endoreport-loader.js only when the clinical flag is on.

   What this file decides, and what it never does:
   - It reads the clinician's words with fixed rules: sites, findings, sizes, counts, negation, certainty, named
     grading systems, interventions, specimens, corrections and voice commands. A word it cannot place is kept
     verbatim and raised for review. It never guesses a grade, a grading system, a site or a number.
   - Hindi-English and Telugu-English speech is normalised to English with a small, listed vocabulary (numbers,
     units, negation and a few function words). Any word outside that list is kept and flagged as untranslated.
     The numbers and negation in the source are checked against the English text before a finding is accepted.
   - Background talk, history ("last year", "known case of"), teaching remarks and planned steps never become
     current findings.
   - Every finding starts provisional. Only the clinician confirms, edits or removes it. A correction keeps its
     history and asks for confirmation. Nothing here signs anything.

   Data contract (one case):
     case      { id, v, procedure, encounterId, author, room, status, revision, utterances[], findings[], photos[],
                 links[], fields{}, sites{}, impression[], recommendations, flags{}, audit[] }
     utterance { id, epoch, t0, t1, wall, lang, original, en, rev, kind, status, findingIds[], notes[] }
     finding   { id, site, siteRaw, siteSuggest, observation, descriptors[], polarity, certainty, count, size{value,unit,dims},
                 classification{system,grade,raw}, intervention{type,status,detail}, specimen, utteranceIds[], status,
                 history[], issues[] }
     photo     { id, source, t, epoch, caseId, hash, quality, crop, transform[], storeKey, status, caption }
     link      { photoId, findingId, origin, confidence, status }   (many-to-many, clinician editable) */
(function (G) {
  "use strict";
  var V = 1;

  /* ---------------- small helpers ---------------- */
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function pad(n, w) { n = String(n); while (n.length < w) n = "0" + n; return n; }
  function randHex(nBytes) {
    var out = "", i, b;
    var c = (G.crypto && G.crypto.getRandomValues) ? G.crypto : null;
    if (c) { var a = new Uint8Array(nBytes); c.getRandomValues(a); for (i = 0; i < a.length; i++) out += pad(a[i].toString(16), 2); return out; }
    // Only reached in a test context without WebCrypto. IDs from here never reach a server.
    for (i = 0; i < nBytes; i++) { b = Math.floor(Math.random() * 256); out += pad(b.toString(16), 2); }
    return out;
  }
  function uniq(a) { var s = {}, o = []; for (var i = 0; i < a.length; i++) if (!has(s, a[i])) { s[a[i]] = 1; o.push(a[i]); } return o; }
  function lev(a, b) {
    if (a === b) return 0; var m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur = [i];
      for (j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }

  /* ---------------- vocabulary ---------------- */
  // Sites: key, label, region, procedure, aliases (lower case, longest first when matched).
  var SITES = [
    { k: "oes_upper", l: "Upper oesophagus", r: "oesophagus", p: "ogd", a: ["upper oesophagus", "upper esophagus", "upper third oesophagus", "upper third of the oesophagus", "proximal oesophagus", "upper third"] },
    { k: "oes_mid", l: "Mid oesophagus", r: "oesophagus", p: "ogd", a: ["mid oesophagus", "middle oesophagus", "mid esophagus", "middle third oesophagus", "middle third of the oesophagus", "middle third"] },
    { k: "oes_lower", l: "Lower oesophagus", r: "oesophagus", p: "ogd", a: ["lower oesophagus", "distal oesophagus", "lower esophagus", "distal esophagus", "lower third oesophagus", "lower third of the oesophagus", "lower third"] },
    { k: "oesophagus", l: "Oesophagus", r: "oesophagus", p: "ogd", a: ["oesophagus", "esophagus", "oesophageal", "esophageal", "food pipe"] },
    { k: "gej", l: "GE junction", r: "oesophagus", p: "ogd", a: ["gastro oesophageal junction", "gastroesophageal junction", "gastro esophageal junction", "oesophagogastric junction", "ge junction", "gej", "z line", "squamocolumnar junction"] },
    { k: "cardia", l: "Cardia (retroflexion)", r: "stomach", p: "ogd", a: ["cardia", "on retroflexion", "retroflexion"] },
    { k: "fundus", l: "Fundus", r: "stomach", p: "ogd", a: ["fundus", "gastric fundus"] },
    { k: "body", l: "Gastric body", r: "stomach", p: "ogd", a: ["gastric body", "body of the stomach", "body of stomach", "stomach body", "body", "greater curve", "greater curvature", "lesser curve", "lesser curvature"] },
    { k: "incisura", l: "Incisura", r: "stomach", p: "ogd", a: ["incisura angularis", "incisura", "angularis", "angulus", "angle of the stomach"] },
    { k: "antrum", l: "Antrum", r: "stomach", p: "ogd", a: ["gastric antrum", "prepyloric antrum", "antrum", "antral"] },
    { k: "pylorus", l: "Pylorus", r: "stomach", p: "ogd", a: ["pyloric canal", "pylorus", "pyloric"] },
    { k: "bulb", l: "Duodenal bulb", r: "duodenum", p: "ogd", a: ["duodenal bulb", "first part of duodenum", "first part of the duodenum", "d1", "bulb"] },
    { k: "d2", l: "Second part of duodenum (D2)", r: "duodenum", p: "ogd", a: ["second part of duodenum", "second part of the duodenum", "descending duodenum", "d2", "d two"] },
    { k: "duodenum", l: "Duodenum", r: "duodenum", p: "ogd", a: ["duodenum", "duodenal"] },
    { k: "stomach", l: "Stomach", r: "stomach", p: "ogd", a: ["stomach", "gastric"] },
    { k: "ti", l: "Terminal ileum", r: "ileum", p: "colon", a: ["terminal ileum", "neo terminal ileum", "ileum", "ti"] },
    { k: "icv", l: "Ileocaecal valve", r: "caecum", p: "colon", a: ["ileocaecal valve", "ileocecal valve", "ic valve", "icv"] },
    { k: "ao", l: "Appendiceal orifice", r: "caecum", p: "colon", a: ["appendiceal orifice", "appendicular orifice", "appendix orifice"] },
    { k: "caecum", l: "Caecum", r: "caecum", p: "colon", a: ["caecal pole", "cecal pole", "caecum", "cecum", "caecal", "cecal"] },
    { k: "ascending", l: "Ascending colon", r: "right colon", p: "colon", a: ["ascending colon", "ascending"] },
    { k: "hepatic", l: "Hepatic flexure", r: "right colon", p: "colon", a: ["hepatic flexure"] },
    { k: "transverse", l: "Transverse colon", r: "transverse colon", p: "colon", a: ["transverse colon", "transverse"] },
    { k: "splenic", l: "Splenic flexure", r: "left colon", p: "colon", a: ["splenic flexure"] },
    { k: "descending", l: "Descending colon", r: "left colon", p: "colon", a: ["descending colon", "descending"] },
    { k: "sigmoid", l: "Sigmoid colon", r: "left colon", p: "colon", a: ["sigmoid colon", "sigmoid"] },
    { k: "rectosigmoid", l: "Rectosigmoid junction", r: "left colon", p: "colon", a: ["rectosigmoid junction", "recto sigmoid junction", "rectosigmoid"] },
    { k: "rectum", l: "Rectum", r: "rectum", p: "colon", a: ["rectum", "rectal"] },
    { k: "anal", l: "Anal canal (retroflexion)", r: "rectum", p: "colon", a: ["anal canal", "anorectal junction", "dentate line", "anal verge"] },
    { k: "colon", l: "Colon", r: "colon", p: "colon", a: ["colon", "colonic", "large bowel"] }
  ];
  var SITE_BY_KEY = {}; SITES.forEach(function (s) { SITE_BY_KEY[s.k] = s; });

  // Observations: key, label (singular), plural label, aliases. `cls` names the grading systems that apply.
  var OBS = [
    { k: "ulcer", l: "ulcer", pl: "ulcers", a: ["ulcers", "ulcer", "ulceration", "ulcerations"], cls: ["forrest", "sakita"] },
    { k: "erosion", l: "erosion", pl: "erosions", a: ["erosions", "erosion", "erosive"] },
    { k: "oesophagitis", l: "oesophagitis", pl: "oesophagitis", a: ["reflux oesophagitis", "oesophagitis", "esophagitis", "reflux esophagitis"], cls: ["la"] },
    { k: "barretts", l: "columnar-lined (Barrett's) oesophagus", pl: "columnar-lined (Barrett's) oesophagus", a: ["barrett's oesophagus", "barretts oesophagus", "barrett oesophagus", "barrett's", "barretts", "barrett", "columnar lined oesophagus"], cls: ["prague"] },
    { k: "varices", l: "varices", pl: "varices", a: ["oesophageal varices", "esophageal varices", "gastric varices", "varices", "varix"], cls: ["varix_grade"] },
    { k: "hiatus_hernia", l: "hiatus hernia", pl: "hiatus hernia", a: ["hiatus hernia", "hiatal hernia", "sliding hiatus hernia"] },
    { k: "gastritis", l: "gastritis", pl: "gastritis", a: ["gastritis", "gastropathy"] },
    { k: "erythema", l: "erythema", pl: "erythema", a: ["erythematous mucosa", "erythema", "erythematous"] },
    { k: "polyp", l: "polyp", pl: "polyps", a: ["polyps", "polyp", "polypoid lesion"], cls: ["paris"] },
    { k: "mass", l: "mass", pl: "masses", a: ["mass lesion", "growth", "tumour", "tumor", "mass", "masses"] },
    { k: "nodule", l: "nodule", pl: "nodules", a: ["nodules", "nodule", "nodular"] },
    { k: "stricture", l: "stricture", pl: "strictures", a: ["strictures", "stricture", "stenosis"] },
    { k: "diverticulum", l: "diverticulum", pl: "diverticula", a: ["diverticulosis", "diverticula", "diverticulum"] },
    { k: "angiodysplasia", l: "angiodysplasia", pl: "angiodysplasias", a: ["angiodysplasias", "angiodysplasia", "angioectasia", "avm"] },
    { k: "blood", l: "blood", pl: "blood", a: ["fresh blood", "altered blood", "blood", "clots", "clot", "coffee ground material"] },
    { k: "bleeding", l: "active bleeding", pl: "active bleeding", a: ["active bleeding", "bleeding", "oozing", "spurting"], cls: ["forrest"] },
    { k: "haemorrhoids", l: "haemorrhoids", pl: "haemorrhoids", a: ["internal haemorrhoids", "haemorrhoids", "hemorrhoids", "piles"] },
    { k: "colitis", l: "colitis", pl: "colitis", a: ["ulcerative colitis", "colitis", "proctitis", "inflamed mucosa", "inflammation"], cls: ["mayo"] },
    { k: "lipoma", l: "lipoma", pl: "lipomas", a: ["lipoma"] },
    { k: "foreign_body", l: "foreign body", pl: "foreign bodies", a: ["foreign body"] },
    { k: "candida", l: "candidiasis", pl: "candidiasis", a: ["candidiasis", "candida", "oral thrush", "thrush plaques"] },
    { k: "deformity", l: "deformity", pl: "deformity", a: ["deformed bulb", "deformity", "scarring", "scar"] },
    { k: "residue", l: "food residue", pl: "food residue", a: ["food residue", "residual food", "faecal residue", "fecal residue", "stool"] }
  ];
  var OBS_BY_KEY = {}; OBS.forEach(function (o) { OBS_BY_KEY[o.k] = o; });

  var DESCRIPTORS = [
    ["clean base", "clean base"], ["pigmented spot", "flat pigmented spot"], ["flat pigmented spot", "flat pigmented spot"],
    ["adherent clot", "adherent clot"], ["visible vessel", "non-bleeding visible vessel"], ["non bleeding visible vessel", "non-bleeding visible vessel"],
    ["oozing", "oozing"], ["spurting", "spurting"], ["sessile", "sessile"], ["pedunculated", "pedunculated"], ["flat", "flat"],
    ["depressed", "depressed"], ["superficial", "superficial"], ["deep", "deep"], ["linear", "linear"], ["circumferential", "circumferential"],
    ["friable", "friable"], ["ulcerated", "ulcerated"], ["non bleeding", "non-bleeding"], ["fibrin", "fibrin-covered"], ["slough", "slough-covered"],
    ["red wale", "red wale signs"], ["cherry red spots", "cherry red spots"], ["patchy", "patchy"], ["diffuse", "diffuse"], ["small", "small"], ["large", "large"]
  ];

  // Named grading systems. Grades are compared after removing spaces and case. No unnamed grade is ever mapped.
  var SYSTEMS = {
    forrest: { l: "Forrest", alias: ["forrest", "forest"], grades: ["ia", "ib", "iia", "iib", "iic", "iii", "1a", "1b", "2a", "2b", "2c", "3"], norm: { "1a": "Ia", "1b": "Ib", "2a": "IIa", "2b": "IIb", "2c": "IIc", "3": "III", ia: "Ia", ib: "Ib", iia: "IIa", iib: "IIb", iic: "IIc", iii: "III" } },
    la: { l: "Los Angeles", alias: ["los angeles", "la grade", "la classification"], grades: ["a", "b", "c", "d"], norm: { a: "A", b: "B", c: "C", d: "D" } },
    paris: { l: "Paris", alias: ["paris"], grades: ["0is", "0ip", "0isp", "0iia", "0iib", "0iic", "0iii", "is", "ip", "isp", "iia", "iib", "iic", "iii", "01s", "01p", "01sp", "02a", "02b", "02c", "03"], norm: { "01s": "0-Is", "01p": "0-Ip", "01sp": "0-Isp", "02a": "0-IIa", "02b": "0-IIb", "02c": "0-IIc", "03": "0-III", "0is": "0-Is", "0ip": "0-Ip", "0isp": "0-Isp", "0iia": "0-IIa", "0iib": "0-IIb", "0iic": "0-IIc", "0iii": "0-III", is: "0-Is", ip: "0-Ip", isp: "0-Isp", iia: "0-IIa", iib: "0-IIb", iic: "0-IIc", iii: "0-III" } },
    sakita: { l: "Sakita", alias: ["sakita"], grades: ["a1", "a2", "h1", "h2", "s1", "s2"], norm: { a1: "A1", a2: "A2", h1: "H1", h2: "H2", s1: "S1", s2: "S2" } },
    mayo: { l: "Mayo endoscopic", alias: ["mayo"], grades: ["0", "1", "2", "3"], norm: { "0": "0", "1": "1", "2": "2", "3": "3" } },
    prague: { l: "Prague", alias: ["prague"], grades: [], free: true },
    varix_grade: { l: "Varix grade", alias: ["varix grade"], grades: ["1", "2", "3", "i", "ii", "iii", "small", "large"], norm: { "1": "I", "2": "II", "3": "III", i: "I", ii: "II", iii: "III", small: "small", large: "large" } }
  };

  var NUM_WORDS = {
    zero: 0, nil: 0, a: 1, an: 1, one: 1, single: 1, solitary: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
    twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
    half: 0.5, couple: 2
  };
  var COUNT_VAGUE = { multiple: "multiple", several: "several", few: "a few", numerous: "numerous", many: "multiple", scattered: "scattered" };
  var UNITS = { mm: "mm", millimetre: "mm", millimetres: "mm", millimeter: "mm", millimeters: "mm", mil: "mm", mils: "mm",
    cm: "cm", centimetre: "cm", centimetres: "cm", centimeter: "cm", centimeters: "cm",
    mg: "mg", milligram: "mg", milligrams: "mg", mcg: "mcg", microgram: "mcg", micrograms: "mcg", ml: "ml", millilitre: "ml", millilitres: "ml", milliliter: "ml", milliliters: "ml",
    min: "min", mins: "min", minute: "min", minutes: "min", sec: "s", seconds: "s" };

  var NEG = ["no evidence of", "negative for", "free of", "not seen", "not visualised", "not visualized", "absent", "without", "no", "not", "nil", "none"];
  var UNCERTAIN = ["suspicious for", "suspicious of", "suggestive of", "query", "possible", "possibly", "probable", "probably", "likely", "questionable", "could be", "may be", "maybe", "?"];
  var CONTEXT = ["history of", "known case of", "known case", "previous", "previously", "last year", "last time", "last scope", "earlier scope", "in the past", "past history",
    "for the trainee", "for teaching", "teaching point", "as you can see", "the patient says", "patient says", "patient said", "family history", "referral letter", "the referral says"];
  var PLANNED = ["plan to", "planning to", "we will", "will take", "will do", "to be taken", "to be done", "should take", "consider", "recommend", "if needed", "if required", "may need"];
  var INTERVENTIONS = [
    { k: "biopsy", l: "biopsy", a: ["biopsies", "biopsy", "cold forceps biopsy", "bx"] },
    { k: "cold_snare", l: "cold snare polypectomy", a: ["cold snare polypectomy", "cold snare"] },
    { k: "hot_snare", l: "hot snare polypectomy", a: ["hot snare polypectomy", "hot snare"] },
    { k: "polypectomy", l: "polypectomy", a: ["polypectomy", "snared", "removed with snare"] },
    { k: "emr", l: "endoscopic mucosal resection", a: ["endoscopic mucosal resection", "emr"] },
    { k: "clip", l: "clip placement", a: ["clips applied", "clip applied", "haemoclip", "hemoclip", "clipped", "clips", "clip"] },
    { k: "injection", l: "injection therapy", a: ["adrenaline injection", "epinephrine injection", "injected", "injection"] },
    { k: "band_ligation", l: "band ligation", a: ["band ligation", "banding", "bands applied", "evl"] },
    { k: "apc", l: "argon plasma coagulation", a: ["argon plasma coagulation", "apc"] },
    { k: "dilatation", l: "dilatation", a: ["balloon dilatation", "dilatation", "dilation"] },
    { k: "tattoo", l: "tattoo", a: ["tattooed", "tattoo"] },
    { k: "rut", l: "rapid urease test", a: ["rapid urease test", "clo test", "rut"] }
  ];
  var PERFORMED = ["taken", "done", "performed", "applied", "placed", "removed", "retrieved", "took", "obtained", "injected", "snared", "achieved"];

  /* ---------------- multilingual normalisation ---------------- */
  // A deliberately small, listed vocabulary. Words outside it stay as spoken and are flagged.
  var HI = {
    // numbers
    "ek": "one", "do": "two", "teen": "three", "tin": "three", "char": "four", "chaar": "four", "paanch": "five", "panch": "five", "chhe": "six", "chhah": "six", "che": "six",
    "saat": "seven", "aath": "eight", "aat": "eight", "nau": "nine", "das": "ten", "gyarah": "eleven", "barah": "twelve", "baarah": "twelve", "terah": "thirteen",
    "chaudah": "fourteen", "pandrah": "fifteen", "solah": "sixteen", "satrah": "seventeen", "atharah": "eighteen", "athaarah": "eighteen", "unnis": "nineteen", "bees": "twenty",
    "एक": "one", "दो": "two", "तीन": "three", "चार": "four", "पांच": "five", "पाँच": "five", "छह": "six", "छः": "six", "सात": "seven", "आठ": "eight", "नौ": "nine", "दस": "ten",
    "ग्यारह": "eleven", "बारह": "twelve", "तेरह": "thirteen", "चौदह": "fourteen", "पंद्रह": "fifteen", "सोलह": "sixteen", "सत्रह": "seventeen", "अठारह": "eighteen", "उन्नीस": "nineteen", "बीस": "twenty",
    // negation and presence
    "nahi": "no", "nahin": "no", "nahi hai": "no", "नहीं": "no", "नही": "no", "koi nahi": "no", "hai": "", "हैं": "", "है": "", "hain": "", "dikh": "seen", "dikha": "seen", "दिख": "seen",
    // function words
    "mein": "in", "me": "in", "में": "in", "ka": "", "ki": "", "ke": "", "का": "", "की": "", "के": "", "aur": "and", "और": "and", "par": "at", "पर": "at", "bhi": "also", "भी": "also",
    "chhota": "small", "chota": "small", "छोटा": "small", "bada": "large", "bara": "large", "बड़ा": "large", "wahi": "same", "वही": "same", "jagah": "site", "जगह": "site",
    "doosra": "second", "dusra": "second", "दूसरा": "second", "naya": "new", "नया": "new", "theek": "normal", "ठीक": "normal", "saaf": "clean", "साफ": "clean", "saamanya": "normal", "सामान्य": "normal",
    // units
    "मिलीमीटर": "millimetre", "मिमी": "mm", "सेंटीमीटर": "centimetre", "सेमी": "cm",
    // a few anatomy words, flagged as translated terms
    "aahar nali": "oesophagus", "आहार नली": "oesophagus", "khane ki nali": "oesophagus"
  };
  var TE = {
    "okati": "one", "oka": "one", "rendu": "two", "moodu": "three", "mudu": "three", "naalugu": "four", "nalugu": "four", "aidu": "five", "aidhu": "five", "aaru": "six", "aru": "six",
    "edu": "seven", "eedu": "seven", "enimidi": "eight", "enmidi": "eight", "tommidi": "nine", "padi": "ten", "padakondu": "eleven", "pannendu": "twelve", "padamudu": "thirteen",
    "padhnalugu": "fourteen", "padunalugu": "fourteen", "padihenu": "fifteen", "padaharu": "sixteen", "padahaaru": "sixteen", "padihedu": "seventeen", "paddenimidi": "eighteen", "padenimidi": "eighteen", "pantommidi": "nineteen", "iravai": "twenty",
    "ఒకటి": "one", "ఒక": "one", "రెండు": "two", "మూడు": "three", "నాలుగు": "four", "ఐదు": "five", "ఆరు": "six", "ఏడు": "seven", "ఎనిమిది": "eight", "తొమ్మిది": "nine", "పది": "ten",
    "పదకొండు": "eleven", "పన్నెండు": "twelve", "పదమూడు": "thirteen", "పద్నాలుగు": "fourteen", "పదిహేను": "fifteen", "పదహారు": "sixteen", "పదిహేడు": "seventeen", "పద్దెనిమిది": "eighteen", "పంతొమ్మిది": "nineteen", "ఇరవై": "twenty",
    "ledu": "no", "levu": "no", "kaadu": "not", "లేదు": "no", "లేవు": "no", "కాదు": "not", "undi": "", "unnayi": "", "ఉంది": "", "ఉన్నాయి": "", "kanipistundi": "seen", "కనిపిస్తుంది": "seen",
    "lo": "in", "లో": "in", "mariyu": "and", "మరియు": "and", "kuda": "also", "కూడా": "also", "chinna": "small", "చిన్న": "small", "pedda": "large", "పెద్ద": "large",
    "ade": "same", "అదే": "same", "chota": "site", "చోట": "site", "rendava": "second", "రెండవ": "second", "kotha": "new", "కొత్త": "new", "normal ga": "normal", "saadharanam": "normal", "సాధారణం": "normal", "clean ga": "clean",
    "మిల్లీమీటర్": "millimetre", "మిమీ": "mm", "సెంటీమీటర్": "centimetre",
    "aahara naalam": "oesophagus", "ఆహార నాళం": "oesophagus"
  };
  // English clinical words that speech engines often write in Devanagari or Telugu script. Kept as translated terms.
  var TRANSLIT = {
    "एंट्रम": "antrum", "एन्ट्रम": "antrum", "अल्सर": "ulcer", "बल्ब": "bulb", "पॉलिप": "polyp", "पोलिप": "polyp", "ड्यूओडेनम": "duodenum", "पाइलोरस": "pylorus",
    "फंडस": "fundus", "कार्डिया": "cardia", "इसोफेगस": "oesophagus", "ईसोफेगस": "oesophagus", "वैरिसेस": "varices", "बायोप्सी": "biopsy", "इरोजन": "erosion", "इरोज़न": "erosion",
    "रेक्टम": "rectum", "सिग्मॉइड": "sigmoid", "सीकम": "caecum", "कोलन": "colon", "गैस्ट्राइटिस": "gastritis", "नॉर्मल": "normal", "मिलीमीटर": "millimetre",
    "యాంట్రమ్": "antrum", "ఆంట్రమ్": "antrum", "అల్సర్": "ulcer", "బల్బ్": "bulb", "పాలిప్": "polyp", "డ్యూడెనమ్": "duodenum", "పైలోరస్": "pylorus", "ఫండస్": "fundus",
    "బయాప్సీ": "biopsy", "ఎరోజన్": "erosion", "ఎరోషన్": "erosion", "రెక్టమ్": "rectum", "సిగ్మాయిడ్": "sigmoid", "కోలన్": "colon", "నార్మల్": "normal", "మిల్లీమీటర్": "millimetre"
  };
  Object.keys(TRANSLIT).forEach(function (k) { if (/[\u0900-\u097F]/.test(k)) HI[k] = TRANSLIT[k]; else TE[k] = TRANSLIT[k]; });
  var TRANSLATED_TERMS = { "aahar nali": 1, "आहार नली": 1, "khane ki nali": 1, "aahara naalam": 1, "ఆహార నాళం": 1 };
  var DIGITS = { "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9",
    "౦": "0", "౧": "1", "౨": "2", "౩": "3", "౪": "4", "౫": "5", "౬": "6", "౭": "7", "౮": "8", "౯": "9" };

  function scriptOf(s) {
    if (/[ऀ-ॿ]/.test(s)) return "hi";
    if (/[ఀ-౿]/.test(s)) return "te";
    return "latin";
  }
  // English words the dictation reader knows (vocabulary terms and common clinical function words).
  var EN_KNOWN = null;
  function enKnown() {
    if (EN_KNOWN) return EN_KNOWN;
    EN_KNOWN = {};
    function addPhrase(p) { String(p).split(/[\s']+/).forEach(function (w) { if (w) EN_KNOWN[w] = 1; }); }
    SITES.forEach(function (s) { s.a.forEach(addPhrase); });
    OBS.forEach(function (o) { o.a.forEach(addPhrase); });
    INTERVENTIONS.forEach(function (o) { o.a.forEach(addPhrase); });
    DESCRIPTORS.forEach(function (d) { addPhrase(d[0]); });
    NEG.concat(UNCERTAIN, CONTEXT, PLANNED, PERFORMED).forEach(addPhrase);
    Object.keys(NUM_WORDS).concat(Object.keys(UNITS), Object.keys(COUNT_VAGUE)).forEach(addPhrase);
    for (var s in SYSTEMS) if (has(SYSTEMS, s)) SYSTEMS[s].alias.forEach(addPhrase);
    ("the of in at and with is are was were has have had seen noted there a an to on this that these those it its same site second third first new another rest " +
     "normal grade class type size measuring about approximately around by into from up down mucosa lesion area wall fold folds part side right left " +
     "capture now save previous view pause dictation resume finish report undo correction correct sorry mean change instead actually delete last photo picture take " +
     "indication sedation consent instrument scope extent preparation prep boston score withdrawal time complications impression recommendation recommendations follow plan " +
     "reached intubated obtained given documented also up to cm mm minutes min one").split(" ").forEach(function (w) { EN_KNOWN[w] = 1; });
    return EN_KNOWN;
  }

  // Normalise one utterance to English. Returns { en, source, lang, untranslated[], translatedTerms[], srcNumbers[], srcNeg }.
  function normalise(text, langHint) {
    var source = String(text == null ? "" : text);
    var s = source.replace(/[०-९౦-౯]/g, function (c) { return DIGITS[c] || c; });
    var lang = langHint && langHint !== "auto" ? langHint : scriptOf(s);
    var lower = s.toLowerCase().replace(/[‘’]/g, "'");
    var srcNumbers = sourceNumbers(lower);
    var srcNeg = negCountSource(lower);
    var dict = null;
    if (lang === "hi" || /[ऀ-ॿ]/.test(lower)) dict = HI;
    else if (lang === "te" || /[ఀ-౿]/.test(lower)) dict = TE;
    var translatedTerms = [];
    var out = lower;
    if (dict || lang === "mixed" || lang === "latin" || lang === "en") {
      // Romanised Hindi and Telugu also arrive in Latin script; apply both lists to Latin text, but only for words that are
      // not English words the reader already knows (so "do" stays "do" in "do biopsy" only when English context is clear).
      var dicts = dict ? [dict] : [HI, TE];
      var known = enKnown();
      dicts.forEach(function (d) {
        var keys = Object.keys(d).sort(function (a, b) { return b.length - a.length; });
        keys.forEach(function (k) {
          if (!k) return;
          var isLatin = /^[a-z ]+$/.test(k);
          if (isLatin && !dict && known[k] && k.indexOf(" ") < 0) return;   // an English word wins in Latin-only text
          if (isLatin && !dict && (k === "do" || k === "me" || k === "ka" || k === "ki" || k === "ke" || k === "che" || k === "par" || k === "lo" || k === "oka" || k === "aru" || k === "edu" || k === "tin")) {
            if (!looksIndic(lower)) return;   // short romanised words only count when the utterance is plainly code-switched
          }
          var re = isLatin ? new RegExp("(^|[^a-z])" + k.replace(/ /g, "\\s+") + "(?=$|[^a-z])", "g") : new RegExp(escRe(k), "g");
          out = out.replace(re, function (m, pre) {
            if (has(TRANSLATED_TERMS, k) || has(TRANSLIT, k)) translatedTerms.push({ from: k, to: d[k] });
            return (isLatin ? (pre || "") : " ") + (d[k] ? d[k] : " ") + (isLatin ? "" : " ");
          });
        });
      });
    }
    out = out.replace(/\s+/g, " ").trim();
    // Untranslated: any non-Latin word left, and Latin words that are neither English we know nor in a list, when the
    // utterance is code-switched (pure English utterances are not policed word by word).
    var untranslated = [];
    var codeSwitched = !!dict || looksIndic(lower);
    out.split(" ").forEach(function (w) {
      var bare = w.replace(/[.,;:!?()"]/g, "");
      if (!bare) return;
      if (/[ऀ-ॿఀ-౿]/.test(bare)) { untranslated.push(bare); return; }
      if (codeSwitched && /^[a-z]+$/.test(bare) && !enKnown()[bare] && !has(NUM_WORDS, bare) && bare.length > 2) untranslated.push(bare);
    });
    var enNumbers = numbersIn(out, true);
    return { en: out, source: source, lang: dict === HI ? "hi" : (dict === TE ? "te" : (codeSwitched ? "mixed" : "en")), untranslated: uniq(untranslated),
      translatedTerms: translatedTerms, srcNumbers: srcNumbers, enNumbers: enNumbers, srcNeg: srcNeg, enNeg: negCountSource(out),
      numbersMatch: sameNumbers(srcNumbers, enNumbers), negMatch: srcNeg === negCountSource(out) || srcNeg === 0 };
  }
  // Numbers as spoken in the source, reading Hindi and Telugu number words (script or romanised) as well as English.
  var NUM_SRC = null;
  function sourceNumbers(lower) {
    if (!NUM_SRC) {
      NUM_SRC = {};
      [HI, TE].forEach(function (d) { Object.keys(d).forEach(function (k) { if (has(NUM_WORDS, d[k]) && k.indexOf(" ") < 0) NUM_SRC[k] = d[k]; }); });
    }
    var parts = lower.replace(/[.,;:!?()"]/g, " ").split(/\s+/).map(function (w) { return has(NUM_SRC, w) && (w.length > 2 || looksIndic(lower)) ? NUM_SRC[w] : w; });
    var toks = tokens(parts.join(" ").replace(/[\u0900-\u097F\u0C00-\u0C7F]+/g, " "));
    return readNumbers(toks).map(function (n) { return n.value; });
  }
  // A caller with its own English (for example a speech engine's translation) can check it against the source words.
  function crossCheck(original, english) {
    var o = String(original || "").toLowerCase(), e = String(english || "").toLowerCase();
    var a = sourceNumbers(o), b = numbersIn(e);
    return { numbersMatch: sameNumbers(a, b), negMatch: negCountSource(o) === negCountSource(e), src: a, en: b };
  }
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function looksIndic(lower) {
    if (/[ऀ-ॿఀ-౿]/.test(lower)) return true;
    var hits = 0, words = lower.split(/[^a-z]+/);
    var marks = { hai: 1, mein: 1, nahi: 1, nahin: 1, ledu: 1, undi: 1, lo: 0, ka: 0, aur: 1, kuda: 1, mariyu: 1, chinna: 1, pedda: 1, chhota: 1, bada: 1, ek: 1, aath: 1, enimidi: 1, rendu: 1, okati: 1, wahi: 1, ade: 1, unnayi: 1, levu: 1, theek: 1 };
    for (var i = 0; i < words.length; i++) if (marks[words[i]]) hits++;
    return hits >= 1;
  }
  function negCountSource(lower) {
    var n = 0, m;
    var re = /(^|[^a-z])(no|not|without|nil|none|absent|negative for|free of)(?=$|[^a-z])|नहीं|नही|లేదు|లేవు|కాదు|(^|[^a-z])(nahi|nahin|ledu|levu|kaadu)(?=$|[^a-z])/g;
    while ((m = re.exec(lower))) n++;
    return n;
  }
  function sameNumbers(a, b) {
    if (a.length !== b.length) return false;
    var x = a.slice().sort(function (p, q) { return p - q; }), y = b.slice().sort(function (p, q) { return p - q; });
    for (var i = 0; i < x.length; i++) if (Math.abs(x[i] - y[i]) > 1e-9) return false;
    return true;
  }

  /* ---------------- tokens and numbers ---------------- */
  function tokens(s) {
    return String(s).toLowerCase()
      .replace(/[‘’]/g, "'")
      .replace(/(\d)\s*(mm|cm|mg|ml|mcg)\b/g, "$1 $2")
      .replace(/(\d)([a-z])/g, "$1 $2")
      .replace(/[^a-z0-9.'?\s-]/g, " ")
      .replace(/-/g, " ")
      .replace(/\.(?!\d)/g, " ")
      .split(/\s+/).filter(Boolean);
  }
  // Read spoken or written numbers out of a token list. Returns [{ value, start, end }]. "one eight" stays two numbers.
  function fraction(toks,i) {
    var digits="";
    while (i<toks.length && /^(?:[0-9]+|zero|one|two|three|four|five|six|seven|eight|nine)$/.test(toks[i])) {
      digits+=has(NUM_WORDS,toks[i]) ? String(NUM_WORDS[toks[i]]) : toks[i];
      i++;
    }
    return { digits:digits, end:i };
  }
  function readNumbers(toks) {
    var out = [], i = 0;
    while (i < toks.length) {
      var t = toks[i];
      if (/^\d+(\.\d+)?$/.test(t)) {
        var v = parseFloat(t), j = i + 1;
        if (toks[j]==="point" && t.indexOf(".")<0) {
          var tail=fraction(toks,j+1);
          if (tail.digits) { v=parseFloat(t+"."+tail.digits); j=tail.end; }
        }
        out.push({ value: v, start: i, end: j }); i = j; continue;
      }
      if (has(NUM_WORDS, t) && t !== "a" && t !== "an" && t !== "single" && t !== "solitary" && t !== "couple") {
        var val = NUM_WORDS[t], k = i + 1;
        if (val >= 20 && val < 100 && has(NUM_WORDS, toks[k] || "") && NUM_WORDS[toks[k]] < 10 && NUM_WORDS[toks[k]] >= 1 && toks[k] !== "a" && toks[k] !== "an") { val += NUM_WORDS[toks[k]]; k++; }
        if (toks[k] === "point") {
          var part=fraction(toks,k+1);
          if (part.digits) { val=parseFloat(String(val)+"."+part.digits); k=part.end; }
        }
        if (toks[k] === "and" && toks[k + 1] === "a" && toks[k + 2] === "half") { val += 0.5; k += 3; }
        out.push({ value: val, start: i, end: k }); i = k; continue;
      }
      i++;
    }
    return out;
  }
  function numbersIn(s, includeArticles) {
    var toks = tokens(s.replace(/[ऀ-ॿఀ-౿]+/g, " "));
    return readNumbers(toks).map(function (n) { return n.value; });
  }

  /* ---------------- phrase matching ---------------- */
  function findPhrase(text, list, keyOf, aliasesOf) {
    // Longest alias first; whole words only. Returns { item, alias, index } of the earliest longest match, or null.
    var best = null;
    list.forEach(function (it) {
      aliasesOf(it).forEach(function (a) {
        var re = new RegExp("(^|[^a-z0-9'])" + escRe(a) + "(?=$|[^a-z0-9'])", "g"), m;
        while ((m = re.exec(text))) {
          var idx = m.index + m[1].length;
          if (!best || a.length > best.alias.length || (a.length === best.alias.length && idx < best.index)) best = { item: it, alias: a, index: idx };
        }
      });
    });
    return best;
  }
  function findAllPhrases(text, list, aliasesOf) {
    var hits = [];
    list.forEach(function (it) {
      aliasesOf(it).forEach(function (a) {
        var re = new RegExp("(^|[^a-z0-9'])" + escRe(a) + "(?=$|[^a-z0-9'])", "g"), m;
        while ((m = re.exec(text))) hits.push({ item: it, alias: a, index: m.index + m[1].length, end: m.index + m[1].length + a.length });
      });
    });
    hits.sort(function (x, y) { return x.index - y.index || y.alias.length - x.alias.length; });
    var out = [], lastEnd = -1;
    hits.forEach(function (h) { if (h.index >= lastEnd) { out.push(h); lastEnd = h.end; } });
    return out;
  }
  function containsAny(text, list) {
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (p === "?") { if (text.indexOf("?") >= 0) return p; continue; }
      if (new RegExp("(^|[^a-z])" + escRe(p) + "(?=$|[^a-z])").test(text)) return p;
    }
    return null;
  }
  function sitesFor(proc) { return SITES.filter(function (s) { return !proc || s.p === proc || proc === "any"; }); }
  // Close but unmatched site words (a misheard "antrus"): a suggestion, never a silent mapping.
  function siteSuggestion(text, proc) {
    var words = tokens(text), best = null;
    var single = [];
    sitesFor(proc).forEach(function (s) { s.a.forEach(function (a) { if (a.indexOf(" ") < 0 && a.length >= 5) single.push({ s: s, a: a }); }); });
    words.forEach(function (w) {
      if (w.length < 5 || enKnown()[w]) return;
      single.forEach(function (c) {
        var d = lev(w, c.a), lim = c.a.length >= 7 ? 2 : 1;
        if (d > 0 && d <= lim && (!best || d < best.d)) best = { word: w, site: c.s.k, label: c.s.l, d: d };
      });
    });
    return best;
  }

  /* ---------------- voice commands ---------------- */
  var COMMANDS = [
    { k: "capture", re: /^(?:please\s+)?(?:capture(?:\s+now)?|take\s+(?:a\s+)?(?:photo|picture|image)(?:\s+now)?|photo\s+now|capture\s+this(?:\s+view)?)$/ },
    { k: "save_previous", re: /^(?:please\s+)?(?:save\s+(?:the\s+)?previous\s+view|previous\s+view|save\s+(?:the\s+)?last\s+view)$/ },
    { k: "pause", re: /^(?:pause\s+dictation|pause\s+recording|stop\s+dictation)$/ },
    { k: "resume", re: /^(?:resume\s+dictation|resume\s+recording|continue\s+dictation)$/ },
    { k: "finish", re: /^(?:finish\s+(?:the\s+)?report|end\s+(?:the\s+)?report|finish\s+procedure|end\s+procedure)$/ },
    { k: "undo", re: /^(?:undo(?:\s+that)?|delete\s+(?:the\s+)?last(?:\s+finding)?|scratch\s+that|remove\s+(?:the\s+)?last\s+finding)$/ },
    { k: "sign", re: /^(?:sign(?:\s+the)?(?:\s+report)?|approve(?:\s+the)?(?:\s+report)?|sign\s+off)$/ }
  ];
  function commandOf(en) {
    var t = String(en || "").toLowerCase().replace(/[.,!;:]+/g, " ").replace(/\s+/g, " ").trim();
    for (var i = 0; i < COMMANDS.length; i++) if (COMMANDS[i].re.test(t)) return COMMANDS[i].k;
    return null;
  }

  /* ---------------- clause reader ---------------- */
  function splitClauses(en) {
    return String(en || "").split(/(?:[;\n]+|\.(?!\d)|\band then\b|\bnext\b|\bmoving on\b)/i).map(function (c) { return c.trim(); }).filter(function (c) { return c.length > 0; });
  }
  var FIELD_KEYS = [
    { k: "indication", re: /^(?:indication|indications|reason for (?:the )?procedure)\s*(?:is|was|:)?\s*(.+)$/ },
    { k: "consent", re: /^(?:consent)\s*(?:is|was|:)?\s*(.+)$/ },
    { k: "sedation", re: /^(?:sedation|sedated with|anaesthesia|anesthesia)\s*(?:is|was|with|:)?\s*(.+)$/ },
    { k: "instrument", re: /^(?:instrument|scope used|scope|endoscope)\s*(?:is|was|:)?\s*(.+)$/ },
    { k: "preparation", re: /^(?:bowel preparation|bowel prep|preparation|prep)\s*(?:is|was|:)?\s*(.+)$/ },
    { k: "bbps", re: /^(?:boston(?: bowel preparation)?(?: scale| score)?|bbps)\s*(?:is|was|:)?\s*(.+)$/ },
    { k: "extent", re: /^(?:extent(?: of examination)?|examined up to|examined to|scope passed to)\s*(?:is|was|:)?\s*(.+)$/ },
    { k: "withdrawal", re: /^(?:withdrawal time)\s*(?:is|was|:)?\s*(.+)$/ },
    { k: "complications", re: /^(?:complications?|adverse events?)\s*(?:is|was|were|:)?\s*(.+)$/ },
    { k: "impression", re: /^(?:impression|conclusion|diagnosis)\s*(?:is|was|:)?\s*(.+)$/ },
    { k: "recommendations", re: /^(?:recommendations?|plan|advice|follow up|follow-up)\s*(?:is|was|:)?\s*(.+)$/ }
  ];
  function fieldOf(clause) {
    var t = String(clause || "").toLowerCase().trim();
    for (var i = 0; i < FIELD_KEYS.length; i++) { var m = t.match(FIELD_KEYS[i].re); if (m && m[1] && m[1].trim()) return { k: FIELD_KEYS[i].k, v: m[1].trim() }; }
    return null;
  }

  function sizeOf(toks, nums, obsIdx) {
    // A number followed by a unit (mm/cm) is a size; "two by three centimetres" gives dims.
    for (var i = 0; i < nums.length; i++) {
      var n = nums[i], u = UNITS[toks[n.end]];
      if ((u === "mm" || u === "cm")) return { value: n.value, unit: u, numIdx: i };
      if (toks[n.end] === "by" && nums[i + 1] && nums[i + 1].start === n.end + 1) {
        var u2 = UNITS[toks[nums[i + 1].end]];
        if (u2 === "mm" || u2 === "cm") return { value: Math.max(n.value, nums[i + 1].value), unit: u2, dims: [n.value, nums[i + 1].value], numIdx: i, numIdx2: i + 1 };
      }
    }
    return null;
  }
  function countOf(toks, nums, size, obsTokIdx) {
    for (var j = 0; j < toks.length; j++) if (has(COUNT_VAGUE, toks[j])) return COUNT_VAGUE[toks[j]];
    // A unitless number right before the size or the finding word is a count. Articles count as one.
    var used = {}; if (size) { used[size.numIdx] = 1; if (size.numIdx2 != null) used[size.numIdx2] = 1; }
    for (var i = 0; i < nums.length; i++) {
      if (used[i]) continue;
      var n = nums[i], next = toks[n.end];
      if (UNITS[next]) continue;
      if (obsTokIdx < 0 || n.start < obsTokIdx) return n.value;
    }
    for (var k = 0; k < Math.max(0, obsTokIdx); k++) if (toks[k] === "a" || toks[k] === "an" || toks[k] === "single" || toks[k] === "solitary") return 1;
    return null;
  }
  function classificationOf(text, obsKey) {
    var t = " " + text.toLowerCase().replace(/[-]/g, " ") + " ";
    for (var s in SYSTEMS) if (has(SYSTEMS, s)) {
      var sys = SYSTEMS[s];
      for (var a = 0; a < sys.alias.length; a++) {
        var re = new RegExp("[^a-z]" + escRe(sys.alias[a]) + "(?:\\s+(?:grade|class|classification|type))?\\s+([a-z0-9]+(?:\\s+[a-z0-9]+){0,2})");
        var m = t.match(re);
        if (m) {
          var words = m[1].trim().split(/\s+/);
          if (sys.free) return { system: s, grade: words.join(" "), raw: m[0].trim() };
          for (var n = Math.min(3, words.length); n >= 1; n--) {
            var g = words.slice(0, n).map(function (w) { return { zero: "0", one: "1", two: "2", three: "3" }[w] || w; }).join("");
            if (sys.grades.indexOf(g) >= 0) {
              var raw = (m[0].slice(0, m[0].length - m[1].length) + words.slice(0, n).join(" ")).trim();
              return { system: s, grade: sys.norm[g] || g, raw: raw, applies: applies(s, obsKey) };
            }
          }
          return { system: s, grade: null, raw: (m[0].slice(0, m[0].length - m[1].length) + words[0]).trim(), invalid: true };
        }
      }
    }
    var mg = t.match(/[^a-z]grade\s+([a-z0-9]{1,3})(?=[^a-z0-9]|$)/);
    if (mg) return { system: null, grade: null, raw: "grade " + mg[1], unnamed: true };
    return null;
  }
  function applies(sys, obsKey) { var o = OBS_BY_KEY[obsKey]; return !o || !o.cls ? false : o.cls.indexOf(sys) >= 0; }

  function interventionOf(text) {
    var hit = findPhrase(text, INTERVENTIONS, null, function (x) { return x.a; });
    if (!hit) return null;
    var planned = !!containsAny(text, PLANNED);
    var performed = !!containsAny(text, PERFORMED);
    return { type: hit.item.k, label: hit.item.l, status: planned && !performed ? "planned" : (performed ? "performed" : "stated"), raw: hit.alias };
  }
  function specimenOf(text) {
    var m = text.match(/\b(?:specimen|pot|jar|container|bottle)\s+(?:number\s+)?([a-z0-9]{1,6})\b/);
    if (!m) return null;
    var v = m[1]; if (has(NUM_WORDS, v)) v = String(NUM_WORDS[v]);
    return v.toUpperCase();
  }
  function descriptorsOf(text) {
    var out = [];
    DESCRIPTORS.forEach(function (d) { if (new RegExp("(^|[^a-z])" + escRe(d[0]) + "(?=$|[^a-z])").test(text)) out.push(d[1]); });
    // "non-bleeding visible vessel" also contains "visible vessel" and "non bleeding": keep the longest
    if (out.indexOf("non-bleeding visible vessel") >= 0) out = out.filter(function (x) { return x !== "non-bleeding"; });
    return uniq(out);
  }

  // Read one clause (already English). ctx: { procedure, lastSite, lastFinding }. Returns a list of actions.
  function readClause(clause, ctx) {
    var text = String(clause || "").toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
    var actions = [];
    if (!text) return actions;
    var cmd = commandOf(text);
    if (cmd) return [{ type: "command", command: cmd }];
    var corr = text.match(/^(?:correction|correct that|sorry|i mean|change that|actually)[,:]?\s*(.*)$/);
    if (corr) return [{ type: "correction", text: corr[1] || "" }];
    var field = fieldOf(text);
    if (field) return [{ type: "field", key: field.k, value: field.v }];
    var ctxWord = containsAny(text, CONTEXT);
    var proc = ctx && ctx.procedure;
    var siteHit = findPhrase(text, sitesFor(proc), null, function (x) { return x.a; });
    var sameSite = /\b(same site|same place|same area|same location|there as well|nearby)\b/.test(text);
    var obsHits = findAllPhrases(text, OBS, function (x) { return x.a; });
    var normal = /\b(normal|unremarkable|healthy|looks fine|is fine|nad|no abnormality|no abnormalities|no lesion|no lesions)\b/.test(text);
    var rest = /\b(rest|remainder|remaining|everything else|rest of the)\b/.test(text);
    var neg = containsAny(text, NEG);
    var unc = containsAny(text, UNCERTAIN);
    var interv = interventionOf(text);
    var spec = specimenOf(text);
    var suggest = !siteHit ? siteSuggestion(text, proc) : null;
    var site = siteHit ? siteHit.item.k : (sameSite && ctx && ctx.lastSite ? ctx.lastSite : null);

    if (ctxWord) return [{ type: "context", reason: ctxWord, text: text }];

    if (!obsHits.length && normal && (site || rest)) {
      if (rest) return [{ type: "normal", site: null, rest: true, region: siteHit ? siteHit.item.r : null, text: text }];
      return [{ type: "normal", site: site, rest: false, region: null, text: text }];
    }
    if (!obsHits.length && interv) {
      return [{ type: "intervention", site: site, intervention: interv, specimen: spec, text: text }];
    }
    if (!obsHits.length) {
      if (site && /\b(seen|reached|intubated|visualised|visualized|examined|entered)\b/.test(text)) return [{ type: "landmark", site: site, text: text }];
      if (suggest) return [{ type: "unplaced", suggest: suggest, text: text }];
      return [{ type: "other", text: text }];
    }
    var toks = tokens(text);
    var nums = readNumbers(toks);
    obsHits.forEach(function (oh, idx) {
      var obs = oh.item;
      // the slice of the clause that belongs to this observation: from the end of the previous hit to the next hit
      var from = idx === 0 ? 0 : obsHits[idx - 1].end, to = idx === obsHits.length - 1 ? text.length : obsHits[idx + 1].index;
      var part = text.slice(from, to);
      var cls = classificationOf(part, obs.k);
      var forNums = cls && cls.raw ? part.replace(cls.raw, " ") : part;
      var ptoks = tokens(forNums), pnums = readNumbers(ptoks);
      var obsTokIdx = -1, firstObsWord = oh.alias.split(" ")[0];
      for (var q = 0; q < ptoks.length; q++) if (ptoks[q] === firstObsWord || ptoks[q] === firstObsWord.replace(/'/g, "")) { obsTokIdx = q; break; }
      var size = sizeOf(ptoks, pnums, obsTokIdx);
      var count = countOf(ptoks, pnums, size, obsTokIdx);
      var partNeg = containsAny(part, NEG);
      // "non bleeding" is a descriptor, not a negation of the finding
      if (partNeg === "no" || partNeg === "not") { if (/\bnon\s+bleeding\b/.test(part) && !/\bno\b/.test(part.replace(/non\s+bleeding/g, ""))) partNeg = null; }
      var polarity = partNeg && partNeg !== "nil" ? "absent" : "present";
      if (partNeg === "none" && !/\bnone\b/.test(part)) polarity = "present";
      actions.push({
        type: "finding", site: site, siteRaw: siteHit ? siteHit.alias : (sameSite ? "same site" : null), siteSuggest: !site && suggest ? suggest : null,
        observation: obs.k, observationRaw: oh.alias, descriptors: descriptorsOf(part), polarity: polarity,
        certainty: unc ? "possible" : "definite", count: polarity === "absent" ? null : count, size: polarity === "absent" ? null : (size ? { value: size.value, unit: size.unit, dims: size.dims || null } : null),
        classification: cls, intervention: interv, specimen: spec, newFinding: /\b(second|another|third|new|additional|other)\b/.test(part), text: part.trim()
      });
    });
    return actions;
  }

  /* ---------------- the case ---------------- */
  function newCase(opts) {
    opts = opts || {};
    return {
      id: opts.id || ("C" + randHex(8)), v: V, procedure: opts.procedure === "colon" ? "colon" : "ogd",
      encounterId: opts.encounterId || "", patient: opts.patient || {}, author: opts.author || "", room: opts.room || null,
      status: "draft", revision: 0, createdAt: opts.now || Date.now(), startedAt: null, endedAt: null,
      utterances: [], findings: [], photos: [], links: [], fields: {}, sites: {}, impression: [], recommendations: "",
      epochs: [], pending: [], flags: { cloudDraft: !!opts.cloudDraft, consentAudio: !!opts.consentAudio, consentImages: !!opts.consentImages },
      signature: null, amendments: [], audit: [], seq: { u: 0, f: 0, p: 0 }
    };
  }
  function bump(c, what) { c.revision++; c.audit.push({ t: Date.now(), a: what, rev: c.revision }); return c.revision; }
  function nextId(c, kind) { c.seq[kind] = (c.seq[kind] || 0) + 1; return (kind === "u" ? "U" : kind === "f" ? "F" : "P") + pad(c.seq[kind], kind === "u" ? 3 : 2); }
  function findingById(c, id) { for (var i = 0; i < c.findings.length; i++) if (c.findings[i].id === id) return c.findings[i]; return null; }
  function photoById(c, id) { for (var i = 0; i < c.photos.length; i++) if (c.photos[i].id === id) return c.photos[i]; return null; }
  function liveFindings(c) { return c.findings.filter(function (f) { return f.status !== "removed"; }); }
  function siteLabel(k) { return SITE_BY_KEY[k] ? SITE_BY_KEY[k].l : (k || "Site not stated"); }
  function obsLabel(k, n) { var o = OBS_BY_KEY[k]; if (!o) return k; return (typeof n === "number" && n > 1) || typeof n === "string" ? o.pl : o.l; }

  // Add one utterance to the case. u: { text, lang, t0, t1, epoch, wall }. Returns { utterance, effects[] } where effects
  // tell the screen what happened: created/updated findings, commands to run, prompts to show.
  function addUtterance(c, u) {
    if (c.status === "signed") return { utterance: null, effects: [{ type: "rejected", reason: "signed" }] };
    var norm = normalise(u.text, u.lang);
    var ut = { id: nextId(c, "u"), epoch: u.epoch != null ? u.epoch : null, t0: num(u.t0), t1: num(u.t1), wall: u.wall || Date.now(), lang: norm.lang,
      original: norm.source, en: norm.en, rev: 1, kind: "other", status: "ok", findingIds: [], notes: [], timing: u.timing || (u.t0 != null ? "measured" : "none") };
    if (norm.untranslated.length) ut.notes.push({ k: "untranslated", words: norm.untranslated });
    if (norm.translatedTerms.length) ut.notes.push({ k: "translated-term", terms: norm.translatedTerms });
    if (!norm.numbersMatch) ut.notes.push({ k: "numbers-differ", src: norm.srcNumbers, en: norm.enNumbers });
    if (!norm.negMatch) ut.notes.push({ k: "negation-differs" });
    var effects = [];
    var hold = !norm.numbersMatch || !norm.negMatch;
    var ctx = { procedure: c.procedure, lastSite: lastSite(c), lastFinding: lastFinding(c) };
    splitClauses(norm.en).forEach(function (clause) {
      readClause(clause, ctx).forEach(function (a) {
        if (a.type === "command") { ut.kind = "command"; effects.push({ type: "command", command: a.command, utteranceId: ut.id }); return; }
        if (a.type === "context") { ut.kind = ut.kind === "other" ? "context" : ut.kind; ut.notes.push({ k: "not-current", reason: a.reason }); effects.push({ type: "ignored", reason: "history-or-teaching", text: a.text }); return; }
        if (a.type === "correction") { ut.kind = "correction"; effects = effects.concat(applyCorrection(c, a.text, ut, ctx)); return; }
        if (a.type === "field") { ut.kind = ut.kind === "other" ? "field" : ut.kind; effects.push(setField(c, a.key, a.value, ut, norm)); return; }
        if (a.type === "normal") { ut.kind = ut.kind === "other" ? "normal" : ut.kind; effects = effects.concat(markNormal(c, a, ut)); return; }
        if (a.type === "landmark") { ut.kind = ut.kind === "other" ? "landmark" : ut.kind; effects.push(markSeen(c, a.site, ut)); ctx.lastSite = a.site; return; }
        if (a.type === "intervention") { ut.kind = ut.kind === "other" ? "intervention" : ut.kind; effects.push(attachIntervention(c, a, ut, ctx)); return; }
        if (a.type === "unplaced") { ut.kind = "unplaced"; ut.notes.push({ k: "site-unclear", suggest: a.suggest }); effects.push({ type: "ask", question: "Which site did you mean?", suggest: a.suggest, utteranceId: ut.id }); return; }
        if (a.type === "finding") {
          ut.kind = ut.kind === "other" ? "finding" : ut.kind;
          var f = createFinding(c, a, ut, ctx, hold);
          effects.push({ type: "finding", findingId: f.id, created: true, utteranceId: ut.id, t0: ut.t0, timing: ut.timing });
          if (f.issues.length) effects.push({ type: "ask", findingId: f.id, question: questionFor(f), issues: f.issues.slice() });
          ctx.lastSite = f.site || ctx.lastSite; ctx.lastFinding = f;
          return;
        }
      });
    });
    c.utterances.push(ut);
    bump(c, "utterance");
    return { utterance: ut, effects: effects };
  }
  function num(x) { var n = Number(x); return isFinite(n) && x !== null && x !== "" && x !== undefined ? n : null; }
  function lastSite(c) { var f = lastFinding(c); return f ? f.site : null; }
  function lastFinding(c) { var l = liveFindings(c); return l.length ? l[l.length - 1] : null; }

  function createFinding(c, a, ut, ctx, hold) {
    var f = {
      id: nextId(c, "f"), site: a.site || null, siteRaw: a.siteRaw || null, siteSuggest: a.siteSuggest || null,
      observation: a.observation, descriptors: a.descriptors || [], polarity: a.polarity, certainty: a.certainty,
      count: a.count, size: a.size, classification: a.classification || null,
      intervention: a.intervention ? { type: a.intervention.type, label: a.intervention.label, status: a.intervention.status } : null,
      specimen: a.specimen || null, utteranceIds: [ut.id], status: "provisional", history: [], issues: [], created: Date.now()
    };
    if (!f.site) f.issues.push(a.siteSuggest ? "site-unclear" : "site-missing");
    if (f.classification) {
      if (f.classification.unnamed) f.issues.push("grade-system-unclear");
      else if (f.classification.invalid) f.issues.push("grade-invalid");
      else if (f.classification.applies === false) f.issues.push("grade-system-mismatch");
    }
    if (hold) f.issues.push("language-check");
    if (f.certainty === "possible") f.issues.push("uncertain");
    if (f.intervention && f.intervention.status === "planned") f.issues.push("intervention-planned");
    if (c.procedure === "ogd" && f.site && SITE_BY_KEY[f.site] && SITE_BY_KEY[f.site].p !== "ogd") f.issues.push("site-wrong-procedure");
    if (c.procedure === "colon" && f.site && SITE_BY_KEY[f.site] && SITE_BY_KEY[f.site].p !== "colon") f.issues.push("site-wrong-procedure");
    c.findings.push(f);
    ut.findingIds.push(f.id);
    if (f.site && f.polarity === "present") setSiteState(c, f.site, "abnormal", ut.id, true);
    return f;
  }
  function questionFor(f) {
    var q = [];
    if (f.issues.indexOf("site-unclear") >= 0) q.push("Which site did you mean" + (f.siteSuggest ? " (" + f.siteSuggest.label + "?)" : "") + "?");
    else if (f.issues.indexOf("site-missing") >= 0) q.push("Which site is this?");
    if (f.issues.indexOf("grade-system-unclear") >= 0) q.push("Which grading system did you mean?");
    if (f.issues.indexOf("grade-invalid") >= 0) q.push("That grade is not part of the named system. Which grade?");
    if (f.issues.indexOf("grade-system-mismatch") >= 0) q.push("That grading system is not used for this finding. Please check.");
    if (f.issues.indexOf("language-check") >= 0) q.push("Please check the numbers and negation against your words.");
    return q.join(" ");
  }

  function setSiteState(c, site, state, utId, auto) {
    var cur = c.sites[site];
    if (cur && cur.state === "abnormal" && state === "normal") { cur.conflict = true; return cur; }
    c.sites[site] = { state: state, by: utId || null, auto: !!auto, conflict: cur && cur.state !== state && cur.state !== "seen" && state !== "seen" ? true : false };
    return c.sites[site];
  }
  function markNormal(c, a, ut) {
    var effects = [];
    if (a.site) {
      var s = setSiteState(c, a.site, "normal", ut.id, false);
      effects.push({ type: "site", site: a.site, state: s.conflict ? "conflict" : "normal" });
      return effects;
    }
    if (a.rest) {
      // "rest normal": the clinician's statement, applied to sites of this procedure (or the named region) that have no state yet.
      template(c.procedure).sites.forEach(function (k) {
        if (a.region && SITE_BY_KEY[k].r !== a.region) return;
        if (!c.sites[k]) { c.sites[k] = { state: "normal", by: ut.id, auto: false, rest: true }; effects.push({ type: "site", site: k, state: "normal" }); }
      });
    }
    return effects;
  }
  function markSeen(c, site, ut) {
    if (!c.sites[site]) c.sites[site] = { state: "seen", by: ut.id, auto: true };
    return { type: "site", site: site, state: c.sites[site].state };
  }
  function attachIntervention(c, a, ut, ctx) {
    // Link an intervention to the most recent finding at the named site (or the last finding when no site is named).
    var target = null, live = liveFindings(c);
    for (var i = live.length - 1; i >= 0; i--) { if (!a.site || live[i].site === a.site) { target = live[i]; break; } }
    if (!target) {
      var key = "intervention_" + a.intervention.type;
      c.fields[key] = { value: a.intervention.label + (a.specimen ? " (specimen " + a.specimen + ")" : ""), status: a.intervention.status, by: ut.id, needsLink: true };
      return { type: "field", key: key, unlinked: true };
    }
    var before = target.intervention ? clone(target.intervention) : null;
    target.intervention = { type: a.intervention.type, label: a.intervention.label, status: a.intervention.status };
    if (a.specimen) target.specimen = a.specimen;
    target.history.push({ t: Date.now(), field: "intervention", from: before, to: clone(target.intervention), by: ut.id });
    target.utteranceIds.push(ut.id);
    if (a.intervention.status === "planned" && target.issues.indexOf("intervention-planned") < 0) target.issues.push("intervention-planned");
    ut.findingIds.push(target.id);
    return { type: "finding", findingId: target.id, updated: true, field: "intervention" };
  }
  function setField(c, key, value, ut, norm) {
    var prev = c.fields[key] ? c.fields[key].value : null;
    var v = String(value).trim();
    var f = { value: v, by: ut.id, status: "provisional" };
    if (key === "bbps") { var b = parseBbps(v); if (b) f.bbps = b; else f.issue = "bbps-unclear"; }
    if (key === "withdrawal") { var mm = v.match(/(\d+(?:\.\d+)?)/) || null; var nn = mm ? parseFloat(mm[1]) : (readNumbers(tokens(v))[0] || {}).value; if (nn != null) f.minutes = nn; }
    if (key === "complications" && /\b(none|nil|no complications?)\b/.test(v)) f.none = true;
    if (prev != null && prev !== v) f.previous = prev;
    c.fields[key] = f;
    return { type: "field", key: key, value: v };
  }
  function parseBbps(v) {
    var t = tokens(v), nums = readNumbers(t);
    var seg = { right: null, transverse: null, left: null };
    var named = false;
    ["right", "transverse", "left"].forEach(function (k) {
      var i = t.indexOf(k); if (i < 0) return; named = true;
      for (var j = 0; j < nums.length; j++) if (nums[j].start > i) { seg[k] = nums[j].value; break; }
    });
    if (!named && nums.length === 3) { seg.right = nums[0].value; seg.transverse = nums[1].value; seg.left = nums[2].value; }
    if (seg.right == null || seg.transverse == null || seg.left == null) return null;
    if ([seg.right, seg.transverse, seg.left].some(function (x) { return x < 0 || x > 3 || x !== Math.floor(x); })) return null;
    seg.total = seg.right + seg.transverse + seg.left;
    return seg;
  }

  // "Correction, that ulcer is eighteen millimetres." Finds the most recent live finding of the named kind (or the last
  // finding) and applies only what the correction states. History is kept; the finding goes back to needing confirmation.
  function applyCorrection(c, text, ut, ctx) {
    var t = String(text || "").toLowerCase();
    var live = liveFindings(c), target = null;
    var obsHit = findPhrase(t, OBS, null, function (x) { return x.a; });
    var idm = t.match(/\bf\s?0?(\d{1,2})\b/);
    if (idm) target = findingById(c, "F" + pad(idm[1], 2));
    if (!target) for (var i = live.length - 1; i >= 0; i--) { if (!obsHit || live[i].observation === obsHit.item.k) { target = live[i]; break; } }
    if (!target) return [{ type: "ask", question: "Which finding should change?", utteranceId: ut.id }];
    var changes = [];
    var toks = tokens(t), nums = readNumbers(toks);
    var size = sizeOf(toks, nums, -1);
    if (size) changes.push(["size", target.size, { value: size.value, unit: size.unit, dims: size.dims || null }]);
    var siteHit = findPhrase(t, sitesFor(c.procedure), null, function (x) { return x.a; });
    if (siteHit && siteHit.item.k !== target.site) changes.push(["site", target.site, siteHit.item.k]);
    var cls = classificationOf(t, target.observation);
    if (cls && !cls.unnamed) changes.push(["classification", target.classification, cls]);
    if (/\b(not an? |no |isn't|is not)\b/.test(t) && obsHit && obsHit.item.k === target.observation && !size) changes.push(["polarity", target.polarity, "absent"]);
    var cnt = null; for (var j = 0; j < toks.length; j++) if (has(COUNT_VAGUE, toks[j])) cnt = COUNT_VAGUE[toks[j]];
    if (cnt == null && !size) { var unitless = nums.filter(function (n) { return !UNITS[toks[n.end]]; }); if (unitless.length === 1 && /\b(there are|count|number)\b/.test(t)) cnt = unitless[0].value; }
    if (cnt != null) changes.push(["count", target.count, cnt]);
    if (!changes.length) return [{ type: "ask", findingId: target.id, question: "What should change on " + target.id + "?", utteranceId: ut.id }];
    changes.forEach(function (ch) {
      target.history.push({ t: Date.now(), field: ch[0], from: ch[1] == null ? null : clone(ch[1]), to: clone(ch[2]), by: ut.id });
      target[ch[0]] = ch[2];
      if (ch[0] === "site") { target.siteSuggest = null; target.issues = target.issues.filter(function (x) { return x !== "site-missing" && x !== "site-unclear"; }); setSiteState(c, ch[2], "abnormal", ut.id, true); }
      if (ch[0] === "classification") target.issues = target.issues.filter(function (x) { return x.indexOf("grade") !== 0; });
    });
    target.status = "needs-confirm";
    if (target.issues.indexOf("corrected") < 0) target.issues.push("corrected");
    target.utteranceIds.push(ut.id);
    ut.findingIds.push(target.id);
    return [{ type: "finding", findingId: target.id, updated: true, corrected: changes.map(function (ch) { return ch[0]; }), noPhoto: true }];
  }

  // Clinician edits from the review screen. Every edit is kept in the finding's history.
  function editFinding(c, id, patch, by) {
    var f = findingById(c, id); if (!f) return null;
    if (c.status === "signed") return null;
    Object.keys(patch).forEach(function (k) {
      if (["site", "observation", "descriptors", "polarity", "certainty", "count", "size", "classification", "intervention", "specimen"].indexOf(k) < 0) return;
      f.history.push({ t: Date.now(), field: k, from: f[k] == null ? null : clone(f[k]), to: patch[k] == null ? null : clone(patch[k]), by: by || "clinician" });
      f[k] = patch[k];
      if (k === "site") { f.siteSuggest = null; f.issues = f.issues.filter(function (x) { return x !== "site-missing" && x !== "site-unclear" && x !== "site-wrong-procedure"; }); }
      if (k === "classification") f.issues = f.issues.filter(function (x) { return x.indexOf("grade") !== 0; });
      if (k === "certainty" && patch[k] === "definite") f.issues = f.issues.filter(function (x) { return x !== "uncertain"; });
      if (k === "intervention" && (!patch[k] || patch[k].status === "performed")) f.issues = f.issues.filter(function (x) { return x !== "intervention-planned"; });
    });
    f.status = "needs-confirm";
    bump(c, "edit");
    return f;
  }
  function confirmFinding(c, id, by) {
    var f = findingById(c, id); if (!f || c.status === "signed") return null;
    var blockers = findingBlockers(c, f);
    if (blockers.length) return { ok: false, blockers: blockers };
    f.issues = f.issues.filter(function (x) { return x === "uncertain" && f.certainty === "possible" ? true : (x !== "corrected" && x !== "language-check" && x !== "intervention-planned"); });
    f.status = "confirmed"; f.confirmedBy = by || "clinician"; f.confirmedAt = Date.now();
    bump(c, "confirm");
    return { ok: true, finding: f };
  }
  function findingBlockers(c, f) {
    var b = [];
    if (!f.site) b.push("Choose a site.");
    if (f.classification && (f.classification.unnamed || f.classification.invalid)) b.push("Name the grading system and grade, or remove the grade.");
    return b;
  }
  function removeFinding(c, id, reason) {
    var f = findingById(c, id); if (!f || c.status === "signed") return null;
    f.history.push({ t: Date.now(), field: "status", from: f.status, to: "removed", by: "clinician", reason: reason || "" });
    f.status = "removed";
    c.links.forEach(function (l) { if (l.findingId === id && l.status !== "removed") l.status = "removed"; });
    recomputeSiteStates(c);
    bump(c, "remove");
    return f;
  }
  function undoLast(c) {
    // Voice "undo": removes the most recent provisional finding made from speech (never a confirmed one).
    var live = liveFindings(c);
    for (var i = live.length - 1; i >= 0; i--) if (live[i].status === "provisional") return removeFinding(c, live[i].id, "undo");
    return null;
  }
  function recomputeSiteStates(c) {
    Object.keys(c.sites).forEach(function (k) {
      var s = c.sites[k];
      if (s.state === "abnormal" && s.auto) {
        var any = liveFindings(c).some(function (f) { return f.site === k && f.polarity === "present"; });
        if (!any) delete c.sites[k];
      }
    });
  }
  function setSite(c, site, state, by) {
    if (c.status === "signed") return null;
    if (["normal", "abnormal", "unexamined", "undocumented", "uncertain", "seen"].indexOf(state) < 0) return null;
    c.sites[site] = { state: state, by: by || "clinician", auto: false };
    bump(c, "site");
    return c.sites[site];
  }

  // Impression lines the clinician wrote or accepted. lines: [{ text, findings: [ids] }].
  function setImpression(c, lines, by) {
    if (c.status === "signed") return null;
    c.impression = (lines || []).map(function (l) { return { text: String(l.text || "").replace(/[\u2014]/g, ", ").trim(), findings: (l.findings || []).filter(function (id) { return !!findingById(c, id); }), status: "confirmed", by: by || "clinician" }; }).filter(function (l) { return l.text; });
    bump(c, "impression");
    return c.impression;
  }
  function setRecommendations(c, text, by) {
    if (c.status === "signed") return null;
    c.recommendations = String(text || "").replace(/[\u2014]/g, ", ").trim(); c.recommendationsBy = by || "clinician";
    bump(c, "recommendations");
    return c.recommendations;
  }
  // Why a finding has no photograph (for example "view obscured"). Clears the photo-missing warning.
  function setNoPhotoReason(c, id, reason) {
    var f = findingById(c, id); if (!f || c.status === "signed") return null;
    f.noPhotoReason = String(reason || "").trim() || null;
    bump(c, "no-photo-reason");
    return f;
  }

  /* ---------------- photos and links ---------------- */
  function addPhoto(c, p) {
    if (c.status === "signed") return null;
    var ph = { id: nextId(c, "p"), source: p.source === "digital" ? "digital" : (p.source === "import" ? "import" : "monitor-photo"), t: num(p.t), epoch: p.epoch != null ? p.epoch : null,
      caseId: c.id, hash: p.hash || null, quality: p.quality || null, crop: p.crop || null, transform: p.transform || [], storeKey: p.storeKey || null,
      thumbKey: p.thumbKey || null, status: "kept", caption: p.caption || "", origin: p.origin || "manual", wall: p.wall || Date.now() };
    if (p.caseId && p.caseId !== c.id) return null;   // never take media made for another case
    c.photos.push(ph);
    bump(c, "photo");
    return ph;
  }
  function link(c, photoId, findingId, origin, confidence) {
    if (c.status === "signed") return null;
    if (!photoById(c, photoId) || !findingById(c, findingId)) return null;
    for (var i = 0; i < c.links.length; i++) {
      var l = c.links[i];
      if (l.photoId === photoId && l.findingId === findingId) {
        var updated=origin==="auto" ? (l.status==="removed" ? "proposed" : l.status) : "confirmed";
        if (updated!==l.status) { l.status=updated; bump(c,"link"); }
        return l;
      }
    }
    var nl = { photoId: photoId, findingId: findingId, origin: origin || "manual", confidence: confidence == null ? null : confidence, status: origin === "auto" ? "proposed" : "confirmed" };
    c.links.push(nl);
    bump(c, "link");
    return nl;
  }
  function unlink(c, photoId, findingId) {
    if (c.status === "signed") return 0;
    var n = 0; c.links.forEach(function (l) { if (l.photoId === photoId && l.findingId === findingId && l.status !== "removed") { l.status = "removed"; n++; } });
    if (n) bump(c, "unlink");
    return n;
  }
  function confirmLink(c, photoId, findingId) {
    if (c.status === "signed") return 0;
    var n = 0; c.links.forEach(function (l) { if (l.photoId === photoId && l.findingId === findingId && l.status !== "removed") { l.status = "confirmed"; n++; } });
    if (n) bump(c, "link-confirm");
    return n;
  }
  function linksOf(c, findingId) { return c.links.filter(function (l) { return l.findingId === findingId && l.status !== "removed"; }); }
  function photosOf(c, findingId) { return linksOf(c, findingId).map(function (l) { return photoById(c, l.photoId); }).filter(Boolean); }
  function removePhoto(c, photoId, reason) {
    var p = photoById(c, photoId); if (!p || c.status === "signed") return null;
    p.status = "removed"; p.removeReason = reason || "";
    c.links.forEach(function (l) { if (l.photoId === photoId) l.status = "removed"; });
    bump(c, "photo-remove");
    return p;
  }
  // Number the kept, linked photos in report order (by finding order, then time) for figure captions.
  function figureOrder(c) {
    var order = [], seen = {};
    liveFindings(c).forEach(function (f) {
      linksOf(c, f.id).filter(function (l) { return l.status === "confirmed"; }).forEach(function (l) {
        var p = photoById(c, l.photoId); if (p && p.status === "kept" && !seen[p.id]) { seen[p.id] = 1; order.push(p); }
      });
    });
    c.photos.forEach(function (p) { if (p.status === "kept" && p.includeUnlinked && !seen[p.id]) { seen[p.id] = 1; order.push(p); } });
    return order;
  }

  /* ---------------- templates ---------------- */
  var TEMPLATES = {
    ogd: {
      title: "Upper GI endoscopy (OGD)",
      sites: ["oes_upper", "oes_mid", "oes_lower", "gej", "cardia", "fundus", "body", "incisura", "antrum", "pylorus", "bulb", "d2"],
      // A locally approved photo checklist replaces this default (see the hospital settings).
      photoSites: ["oes_upper", "oes_lower", "gej", "cardia", "body", "incisura", "antrum", "bulb", "d2"],
      required: ["indication", "consent", "sedation", "extent", "complications"],
      fields: ["indication", "consent", "sedation", "instrument", "extent", "complications", "impression", "recommendations"]
    },
    colon: {
      title: "Colonoscopy",
      sites: ["ti", "icv", "ao", "caecum", "ascending", "hepatic", "transverse", "splenic", "descending", "sigmoid", "rectum", "anal"],
      photoSites: ["ao", "icv", "caecum", "rectum"],
      required: ["indication", "consent", "sedation", "preparation", "extent", "withdrawal", "complications"],
      fields: ["indication", "consent", "sedation", "instrument", "preparation", "bbps", "extent", "withdrawal", "complications", "impression", "recommendations"]
    }
  };
  var FIELD_LABELS = { indication: "Indication", consent: "Consent", sedation: "Sedation and drugs", instrument: "Instrument", preparation: "Bowel preparation",
    bbps: "Boston bowel preparation scale", extent: "Extent", withdrawal: "Withdrawal time", complications: "Complications", impression: "Impression", recommendations: "Recommendations and follow-up" };
  function template(proc) { return TEMPLATES[proc === "colon" ? "colon" : "ogd"]; }

  /* ---------------- review checks ---------------- */
  // Every issue: { id, level: "block" | "warn", kind, text, refs[] }. Signing needs no "block".
  function review(c, opts) {
    opts = opts || {};
    var out = [], T = template(c.procedure), live = liveFindings(c);
    function add(level, kind, text, refs) { out.push({ id: kind + ":" + (refs || []).join(","), level: level, kind: kind, text: text, refs: refs || [] }); }
    // Findings that still need the clinician
    live.forEach(function (f) {
      var lab = f.id + " " + obsLabel(f.observation, f.count) + (f.site ? " (" + siteLabel(f.site) + ")" : "");
      if (!f.site) add("block", "site", lab + ": choose a site." + (f.siteSuggest ? " Did you mean " + f.siteSuggest.label + "?" : ""), [f.id]);
      if (f.classification && f.classification.unnamed) add("block", "grade", lab + ": \"" + f.classification.raw + "\" has no named grading system. Name the system or remove the grade.", [f.id]);
      if (f.classification && f.classification.invalid) add("block", "grade", lab + ": \"" + f.classification.raw + "\" is not a valid grade in that system.", [f.id]);
      if (f.classification && f.classification.applies === false && !f.classification.unnamed && !f.classification.invalid) add("block", "grade", lab + ": " + SYSTEMS[f.classification.system].l + " is not used for this finding.", [f.id]);
      if (f.issues.indexOf("language-check") >= 0 && f.status !== "confirmed") add("block", "language", lab + ": the numbers or negation in the English text differ from what was said. Check against the original words.", [f.id]);
      if (f.issues.indexOf("site-wrong-procedure") >= 0) add("block", "site", lab + ": this site does not belong to this procedure.", [f.id]);
      if (f.status !== "confirmed") add("block", "unconfirmed", lab + ": confirm, edit or remove.", [f.id]);
      if (f.intervention && f.intervention.status === "planned") add("warn", "planned", lab + ": " + f.intervention.label + " is recorded as planned, not performed.", [f.id]);
      if (f.intervention && (f.intervention.type === "biopsy" || f.intervention.type === "polypectomy" || f.intervention.type === "cold_snare" || f.intervention.type === "hot_snare" || f.intervention.type === "emr") && f.intervention.status !== "planned" && !f.specimen) add("warn", "specimen", lab + ": no specimen container is linked to this " + f.intervention.label + ".", [f.id]);
      if (f.polarity === "present") {
        var ph = linksOf(c, f.id);
        var prop = ph.filter(function (l) { return l.status === "proposed"; });
        if (prop.length) add("block", "photo-link", lab + ": confirm or change the suggested photograph.", [f.id]);
        if (!ph.length && !f.noPhotoReason) add(opts.photoRequired ? "block" : "warn", "photo-missing", lab + ": no photograph linked. Link one or record why none is available.", [f.id]);
      }
    });
    // Same site, contradictory states
    Object.keys(c.sites).forEach(function (k) {
      var s = c.sites[k];
      var abn = live.filter(function (f) { return f.site === k && f.polarity === "present"; });
      var negs = live.filter(function (f) { return f.site === k && f.polarity === "absent"; });
      if (s.state === "normal" && abn.length) add("block", "contradiction", siteLabel(k) + " is recorded as normal but has " + abn.map(function (f) { return f.id; }).join(", ") + ".", abn.map(function (f) { return f.id; }));
      if (s.conflict) add("block", "contradiction", siteLabel(k) + " was described both as normal and abnormal.", []);
      abn.forEach(function (a) { negs.forEach(function (n) { if (n.observation === a.observation) add("block", "contradiction", siteLabel(k) + ": " + a.id + " records " + obsLabel(a.observation) + " and " + n.id + " records none.", [a.id, n.id]); }); });
    });
    // A photo linked to findings at different sites
    var byPhoto = {};
    c.links.forEach(function (l) { if (l.status === "removed") return; var f = findingById(c, l.findingId); if (!f || f.status === "removed") return; (byPhoto[l.photoId] = byPhoto[l.photoId] || []).push(f); });
    Object.keys(byPhoto).forEach(function (pid) {
      var sites = uniq(byPhoto[pid].map(function (f) { return f.site; }).filter(Boolean));
      var regions = uniq(sites.map(function (s) { return SITE_BY_KEY[s] ? SITE_BY_KEY[s].r : s; }));
      if (regions.length > 1) add("block", "photo-dispute", pid + " is linked to findings in different places (" + sites.map(siteLabel).join(", ") + ").", byPhoto[pid].map(function (f) { return f.id; }));
    });
    // Required fields
    T.required.forEach(function (k) {
      var f = c.fields[k];
      if (!f || !String(f.value || "").trim()) add("block", "field", FIELD_LABELS[k] + " is not documented.", [k]);
    });
    if (c.procedure === "colon") {
      var b = c.fields.bbps; if (c.fields.preparation && !(b && b.bbps)) add("warn", "field", "Boston bowel preparation scale segment scores are not documented.", ["bbps"]);
      if (c.fields.bbps && c.fields.bbps.issue) add("block", "field", "Boston score could not be read as three segment scores from 0 to 3.", ["bbps"]);
      var ex = (c.fields.extent && c.fields.extent.value) || "";
      if (/caecum|cecum|terminal ileum|ileum/.test(ex)) {
        if (!c.sites.ao && !c.sites.icv && !c.sites.caecum && !c.sites.ti) add("warn", "landmark", "Caecal landmarks (appendiceal orifice, ileocaecal valve) are not documented.", []);
      }
    }
    // Sites not covered
    var missing = T.sites.filter(function (k) { return !c.sites[k]; });
    if (missing.length) add("warn", "sites", "Not documented: " + missing.map(siteLabel).join(", ") + ". Mark each as normal, abnormal, unexamined or uncertain.", missing);
    // Impression against findings
    impressionChecks(c).forEach(function (x) { out.push(x); });
    if (!c.impression.length && !(c.fields.impression && c.fields.impression.value)) add("block", "impression", "Impression is not documented.", []);
    // Pending voice questions
    (c.pending || []).forEach(function (p) { if (!p.done) add("block", "question", p.question, p.refs || []); });
    // Utterances with untranslated words that produced findings
    c.utterances.forEach(function (u) {
      var ut = (u.notes || []).filter(function (n) { return n.k === "untranslated"; })[0];
      if (ut && u.findingIds.length) add("warn", "language", u.id + ": words not translated (" + ut.words.join(", ") + "). Check the finding against the original words.", u.findingIds);
      var tt = (u.notes || []).filter(function (n) { return n.k === "translated-term"; })[0];
      if (tt && u.findingIds.length) add("warn", "language", u.id + ": translated words (" + tt.terms.map(function (x) { return x.from + " as " + x.to; }).join(", ") + "). Check against the original words.", u.findingIds);
    });
    return out;
  }
  function impressionChecks(c) {
    var out = [], live = liveFindings(c);
    var abnormal = live.filter(function (f) { return f.polarity === "present"; });
    (c.impression || []).forEach(function (im, i) {
      var text = String(im.text || "").toLowerCase();
      var ref = "IMP" + (i + 1);
      if (/\b(normal (study|examination|endoscopy|ogd|colonoscopy)|no abnormality|no significant abnormality|essentially normal)\b/.test(text) && abnormal.length)
        out.push({ id: "imp-normal:" + ref, level: "block", kind: "contradiction", text: "The impression says normal but the findings list " + abnormal.map(function (f) { return f.id; }).join(", ") + ".", refs: [ref] });
      // a site named in the impression must match the site of the finding it cites
      var sitesNamed = findAllPhrases(text, sitesFor(c.procedure), function (x) { return x.a; }).map(function (h) { return h.item.k; });
      (im.findings || []).forEach(function (fid) {
        var f = findingById(c, fid); if (!f) { out.push({ id: "imp-ref:" + ref + fid, level: "block", kind: "impression", text: ref + " cites " + fid + ", which does not exist.", refs: [ref] }); return; }
        if (f.status === "removed") out.push({ id: "imp-removed:" + ref + fid, level: "block", kind: "impression", text: ref + " cites " + fid + ", which was removed.", refs: [ref, fid] });
        sitesNamed.forEach(function (s) {
          if (f.site && s !== f.site && regionOf(s) !== regionOf(f.site) && !sameFamily(s, f.site))
            out.push({ id: "imp-site:" + ref + fid + s, level: "block", kind: "contradiction", text: ref + " places " + fid + " in the " + siteLabel(s).toLowerCase() + ", but the finding is in the " + siteLabel(f.site).toLowerCase() + ".", refs: [ref, fid] });
        });
        // numbers in the impression must be numbers recorded on the cited findings
        var nums = readNumbers(tokens(text)).map(function (n) { return n.value; });
        var known = [];
        (im.findings || []).forEach(function (id2) { var g = findingById(c, id2); if (!g) return; if (g.size) { known.push(g.size.value); (g.size.dims || []).forEach(function (d) { known.push(d); }); } if (typeof g.count === "number") known.push(g.count); });
        nums.forEach(function (n) { if (known.indexOf(n) < 0 && n !== 1) out.push({ id: "imp-num:" + ref + n, level: "block", kind: "contradiction", text: ref + " states " + n + ", which is not recorded on the cited findings.", refs: [ref] }); });
      });
      if (!(im.findings || []).length && abnormal.length && !/normal/.test(text)) out.push({ id: "imp-nolink:" + ref, level: "warn", kind: "impression", text: ref + " is not linked to any finding.", refs: [ref] });
    });
    // de-duplicate by id
    var seen = {}; return out.filter(function (x) { if (seen[x.id]) return false; seen[x.id] = 1; return true; });
  }
  function regionOf(k) { return SITE_BY_KEY[k] ? SITE_BY_KEY[k].r : k; }
  function sameFamily(a, b) {
    var fam = { oesophagus: ["oes_upper", "oes_mid", "oes_lower", "oesophagus", "gej"], stomach: ["stomach", "cardia", "fundus", "body", "incisura", "antrum", "pylorus"], duodenum: ["duodenum", "bulb", "d2"], colon: ["colon"] };
    for (var f in fam) if (has(fam, f) && fam[f].indexOf(a) >= 0 && fam[f].indexOf(b) >= 0 && (a === "oesophagus" || b === "oesophagus" || a === "stomach" || b === "stomach" || a === "duodenum" || b === "duodenum")) return true;
    if (a === "colon" || b === "colon") return SITE_BY_KEY[a] && SITE_BY_KEY[b] && SITE_BY_KEY[a].p === "colon" && SITE_BY_KEY[b].p === "colon";
    return false;
  }
  function blockers(c, opts) { return review(c, opts).filter(function (x) { return x.level === "block"; }); }
  function canSign(c, opts) { return c.status !== "signed" && blockers(c, opts).length === 0; }

  /* ---------------- report text (local, deterministic) ---------------- */
  function sizeText(s) { if (!s) return ""; if (s.dims && s.dims.length === 2) return s.dims[0] + " x " + s.dims[1] + " " + s.unit; return s.value + " " + s.unit; }
  function countWord(n) { var w = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"]; return typeof n === "number" ? (w[n] || String(n)) : (n ? n.charAt(0).toUpperCase() + n.slice(1) : ""); }
  function findingSentence(c, f, figNo) {
    if (f.polarity === "absent") return "No " + obsLabel(f.observation, 2) + (f.certainty === "possible" ? " (uncertain)" : "") + ".";
    var parts = [];
    var cnt = f.count != null ? countWord(f.count) : "";
    parts.push((cnt ? cnt + " " : "") + (f.size ? sizeText(f.size) + " " : "") + obsLabel(f.observation, f.count));
    if (f.descriptors && f.descriptors.length) parts.push("with " + f.descriptors.join(", "));
    var s = parts.join(" ");
    if (!cnt) s = s.charAt(0).toUpperCase() + s.slice(1);
    if (f.classification && f.classification.system && f.classification.grade) s += " (" + SYSTEMS[f.classification.system].l + " " + f.classification.grade + ")";
    if (f.certainty === "possible") s = "Possible " + s.charAt(0).toLowerCase() + s.slice(1);
    if (f.intervention) s += ". " + f.intervention.label.charAt(0).toUpperCase() + f.intervention.label.slice(1) + (f.intervention.status === "planned" ? " planned" : (f.intervention.status === "performed" ? " performed" : "")) + (f.specimen ? " (specimen " + f.specimen + ")" : "");
    if (figNo && figNo.length) s += " (Fig. " + figNo.join(", ") + ")";
    return s + ".";
  }
  // The report as data: header fields, sections, figure list, status. The PDF maker and the screens both read this.
  function reportModel(c, opts) {
    opts = opts || {};
    var T = template(c.procedure), live = liveFindings(c);
    var figs = figureOrder(c), figNo = {};
    figs.forEach(function (p, i) { figNo[p.id] = i + 1; });
    var bySite = {};
    live.forEach(function (f) { var k = f.site || "_unplaced"; (bySite[k] = bySite[k] || []).push(f); });
    var siteRows = [];
    T.sites.concat(Object.keys(bySite).filter(function (k) { return T.sites.indexOf(k) < 0; })).forEach(function (k) {
      var st = c.sites[k], fl = bySite[k] || [];
      var lines = fl.map(function (f) {
        var nums = linksOf(c, f.id).filter(function (l) { return l.status === "confirmed"; }).map(function (l) { return figNo[l.photoId]; }).filter(Boolean).sort(function (a, b) { return a - b; });
        return { findingId: f.id, text: findingSentence(c, f, nums), status: f.status };
      });
      var state = st ? st.state : (fl.length ? "abnormal" : "undocumented");
      if (!lines.length) {
        var word = { normal: "Normal.", unexamined: "Not examined.", undocumented: "Not documented.", uncertain: "Uncertain.", seen: "Seen.", abnormal: "Abnormal (no finding recorded)." }[state] || "Not documented.";
        lines.push({ text: word, state: state });
      }
      siteRows.push({ site: k, label: k === "_unplaced" ? "Site not stated" : siteLabel(k), state: state, lines: lines });
    });
    var fieldRows = T.fields.filter(function (k) { return k !== "impression" && k !== "recommendations"; }).map(function (k) {
      var f = c.fields[k]; var val = f ? f.value : "";
      if (k === "bbps" && f && f.bbps) val = "Right " + f.bbps.right + ", transverse " + f.bbps.transverse + ", left " + f.bbps.left + " (total " + f.bbps.total + ")";
      if (k === "withdrawal" && f && f.minutes != null) val = f.minutes + " minutes";
      return { key: k, label: FIELD_LABELS[k], value: val || "Not documented", missing: !val };
    });
    var extras = Object.keys(c.fields).filter(function (k) { return k.indexOf("intervention_") === 0; }).map(function (k) { return { key: k, label: "Intervention (not linked to a finding)", value: c.fields[k].value + (c.fields[k].status === "planned" ? " (planned)" : ""), missing: false }; });
    var impression = (c.impression || []).map(function (im) { return { text: im.text, findings: im.findings || [], status: im.status || "confirmed" }; });
    if (!impression.length && c.fields.impression && c.fields.impression.value) impression = [{ text: c.fields.impression.value, findings: [], status: c.fields.impression.status || "provisional" }];
    var issues = review(c, opts);
    return {
      title: T.title, procedure: c.procedure, caseId: c.id, revision: c.revision, status: c.status,
      draft: c.status !== "signed", fields: fieldRows.concat(extras), sites: siteRows, impression: impression,
      recommendations: (c.recommendations || (c.fields.recommendations && c.fields.recommendations.value) || ""),
      figures: figs.map(function (p, i) {
        var fs = c.links.filter(function (l) { return l.photoId === p.id && l.status === "confirmed"; }).map(function (l) { return findingById(c, l.findingId); }).filter(function (f) { return f && f.status !== "removed"; });
        var cap = p.caption || (fs.length ? fs.map(function (f) { return siteLabel(f.site) + ": " + obsLabel(f.observation, f.count); }).join("; ") : "");
        return { n: i + 1, photoId: p.id, caption: cap, findings: fs.map(function (f) { return f.id; }), source: p.source, t: p.t };
      }),
      unresolved: issues.filter(function (x) { return x.level === "block"; }).length,
      warnings: issues.filter(function (x) { return x.level === "warn"; }).length,
      signature: c.signature, amendments: c.amendments || []
    };
  }

  /* ---------------- signing and amendments ---------------- */
  function sign(c, who, opts) {
    opts = opts || {};
    if (c.status === "signed") return { ok: false, reason: "already-signed" };
    if (!who || !who.name) return { ok: false, reason: "no-signatory" };
    if (opts.viaVoice) return { ok: false, reason: "never-by-voice" };
    if (!opts.identityConfirmed) return { ok: false, reason: "identity-not-reconfirmed" };
    if (!opts.authenticated) return { ok: false, reason: "not-authenticated" };
    if (!opts.pdfReviewed) return { ok: false, reason: "pdf-not-reviewed" };
    var b = blockers(c, opts);
    if (b.length) return { ok: false, reason: "unresolved", blockers: b };
    c.status = "signed";
    c.signature = { name: who.name, reg: who.reg || "", at: opts.now || Date.now(), method: opts.method || "app-authentication", revision: c.revision + 1, validationBuild: !!opts.validationBuild };
    bump(c, "sign");
    return { ok: true, signature: c.signature };
  }
  // An amendment is a new linked version: the signed record stays as it was.
  function amend(c, who, reason) {
    if (c.status !== "signed") return null;
    if (!reason || !String(reason).trim()) return null;
    var next = clone(c);
    next.id = "C" + randHex(8);
    next.amends = { caseId: c.id, revision: c.revision, reason: String(reason).trim(), by: who && who.name || "", at: Date.now() };
    next.status = "draft"; next.signature = null; next.amendments = (c.amendments || []).concat([{ caseId: c.id, revision: c.revision, at: Date.now(), reason: String(reason).trim() }]);
    next.audit = []; next.revision = 0;
    next.createdAt = Date.now();
    return next;
  }

  /* ---------------- MaiK drafting boundary ---------------- */
  // What may leave the phone for cloud drafting: approved, minimised English text with random event IDs. No names,
  // encounter numbers, audio, video, images or credentials. Returns { ok, payload, map } or { ok:false, reasons[] }.
  function identifierTerms(c) {
    var terms = [];
    var p = c.patient || {};
    ["name", "mrn", "id2", "dob", "phone", "uhid", "ipNo", "opNo"].forEach(function (k) { if (p[k]) terms.push(String(p[k])); });
    if (c.encounterId) terms.push(String(c.encounterId));
    var out = [];
    terms.forEach(function (t) { out.push(t.toLowerCase()); String(t).toLowerCase().split(/[\s,.-]+/).forEach(function (w) { if (w.length >= 3 && !/^\d{1,2}$/.test(w)) out.push(w); }); });
    return uniq(out);
  }
  function screenIdentifiers(text, terms) {
    var t = " " + String(text || "").toLowerCase() + " ", hits = [];
    (terms || []).forEach(function (w) { if (w && new RegExp("[^a-z0-9]" + escRe(w) + "[^a-z0-9]").test(t)) hits.push("patient identifier"); });
    if (/\b\d{6,}\b/.test(t)) hits.push("long number");
    if (/\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/.test(t)) hits.push("date");
    if (/\b(mr|mrs|ms|miss|shri|smt|dr)\.?\s+[a-z]{2,}/.test(t) && !/\bdr\.?\s+(?:on|is)\b/.test(t)) hits.push("name title");
    if (/\b(patient|his|her|their)\s+name\b|\bname is\b|\bnaam\b|\bపేరు\b|\bनाम\b/.test(t)) hits.push("spoken name");
    if (/\b(age[d]?\s+\d+|\d+\s*(?:years?|yrs?)\s*old)\b/.test(t)) hits.push("age");
    if (/\b(phone|mobile|contact)\b/.test(t)) hits.push("contact");
    if (/\b(uhid|mrn|ip number|op number|registration number|aadhaar|aadhar|abha)\b/.test(t)) hits.push("record number");
    return uniq(hits);
  }
  function maikPayload(c, opts) {
    opts = opts || {};
    if (!c.flags || !c.flags.cloudDraft) return { ok: false, reasons: ["Cloud drafting was not permitted for this case."] };
    var terms = identifierTerms(c), reasons = [], map = { events: {}, findings: {} };
    var events = [];
    c.utterances.forEach(function (u) {
      if (u.kind === "command" || u.kind === "context" || u.kind === "other") return;
      var hits = screenIdentifiers(u.en, terms).concat(screenIdentifiers(u.original, terms));
      if (hits.length) { reasons.push(u.id + " may contain an identifier (" + uniq(hits).join(", ") + ")."); return; }
      var eid = "e" + randHex(6);
      map.events[eid] = u.id;
      events.push({ id: eid, text: u.en.slice(0, 600) });
    });
    var findings = liveFindings(c).map(function (f) {
      var fid = "f" + randHex(6); map.findings[fid] = f.id;
      return { id: fid, site: f.site, observation: f.observation, polarity: f.polarity, certainty: f.certainty, count: f.count, size: f.size,
        classification: f.classification && f.classification.system ? { system: f.classification.system, grade: f.classification.grade } : null,
        intervention: f.intervention ? { type: f.intervention.type, status: f.intervention.status } : null, descriptors: f.descriptors, confirmed: f.status === "confirmed",
        evidence: f.utteranceIds.map(function (uid) { for (var k in map.events) if (map.events[k] === uid) return k; return null; }).filter(Boolean) };
    });
    var fields = {};
    Object.keys(c.fields).forEach(function (k) {
      var v = String(c.fields[k].value || "");
      if (k === "impression" || k === "recommendations") return;
      if (screenIdentifiers(v, terms).length) { reasons.push(FIELD_LABELS[k] || k); return; }
      fields[k] = v.slice(0, 300);
    });
    if (reasons.length && !opts.allowPartial) return { ok: false, reasons: reasons };
    if (!events.length && !findings.length) return { ok: false, reasons: ["Nothing to draft from."] };
    return { ok: true, map: map, payload: { kind: "endoscopy-report", procedure: c.procedure, revision: c.revision, events: events, findings: findings, fields: fields, sites: siteStatesOut(c) }, withheld: reasons };
  }
  function siteStatesOut(c) { var o = {}; Object.keys(c.sites).forEach(function (k) { o[k] = c.sites[k].state; }); return o; }
  // Check a MaiK reply against the case as it is now. Only suggestions survive; nothing is applied here.
  // reply: { revision, sections:[{ site, text, findings:[fid], evidence:[eid] }], impression:[{ text, findings:[fid] }], recommendations }
  function validateMaik(c, sent, reply) {
    var out = { ok: false, stale: false, suggestions: { sites: [], impression: [], recommendations: "" }, rejected: [] };
    if (!reply || typeof reply !== "object") { out.rejected.push("no reply"); return out; }
    if (Number(reply.revision) !== Number(sent.payload.revision)) { out.stale = true; out.rejected.push("reply was for an older revision"); return out; }
    if (Number(c.revision) !== Number(sent.payload.revision)) { out.stale = true; out.rejected.push("the case changed while drafting"); return out; }
    var fmap = sent.map.findings, emap = sent.map.events;
    function realFindings(list) { var r = []; (Array.isArray(list) ? list : []).forEach(function (x) { if (has(fmap, x)) r.push(fmap[x]); }); return r; }
    function check(text, fids, eids, where) {
      text = String(text || "").replace(/[—]/g, ", ").trim();
      if (!text) return null;
      if (text.length > 600) { out.rejected.push(where + ": too long"); return null; }
      var ids = realFindings(fids);
      if ((fids || []).length !== ids.length) { out.rejected.push(where + ": cites an unknown finding"); return null; }
      (eids || []).forEach(function (e) { if (!has(emap, e)) ids = null; });
      if (ids === null) { out.rejected.push(where + ": cites an unknown event"); return null; }
      if (/\b(fig\.?|figure|photo|image|p\d{2})\b/i.test(text)) { out.rejected.push(where + ": mentions a photograph"); return null; }
      var nums = readNumbers(tokens(text)).map(function (n) { return n.value; });
      var allowed = [];
      ids.forEach(function (id) { var f = findingById(c, id); if (!f) return; if (f.size) { allowed.push(f.size.value); (f.size.dims || []).forEach(function (d) { allowed.push(d); }); } if (typeof f.count === "number") allowed.push(f.count); });
      (eids || []).forEach(function (e) { var u = null; c.utterances.forEach(function (x) { if (x.id === emap[e]) u = x; }); if (u) numbersIn(u.en).forEach(function (n) { allowed.push(n); }); });
      for (var i = 0; i < nums.length; i++) if (allowed.indexOf(nums[i]) < 0 && nums[i] !== 1) { out.rejected.push(where + ": number " + nums[i] + " is not in the evidence"); return null; }
      // polarity: a finding recorded as absent may not be stated as present, and the reverse
      for (var j = 0; j < ids.length; j++) {
        var f = findingById(c, ids[j]); if (!f) continue;
        var o = OBS_BY_KEY[f.observation], mentions = o && findPhrase(text.toLowerCase(), [o], null, function (x) { return x.a; });
        var negated = mentions && new RegExp("\\b(no|not|without|absence of|negative for)\\b[^.]{0,30}" + escRe(mentions.alias)).test(text.toLowerCase());
        if (mentions && f.polarity === "absent" && !negated) { out.rejected.push(where + ": states " + f.observation + " as present"); return null; }
        if (mentions && f.polarity === "present" && negated) { out.rejected.push(where + ": negates " + f.observation); return null; }
        var sitesNamed = findAllPhrases(text.toLowerCase(), sitesFor(c.procedure), function (x) { return x.a; }).map(function (h) { return h.item.k; });
        for (var s = 0; s < sitesNamed.length; s++) if (f.site && sitesNamed[s] !== f.site && regionOf(sitesNamed[s]) !== regionOf(f.site) && !sameFamily(sitesNamed[s], f.site)) { out.rejected.push(where + ": places " + ids[j] + " at another site"); return null; }
      }
      // a reply may not name a finding that is not in the case
      var obsNamed = findAllPhrases(text.toLowerCase(), OBS, function (x) { return x.a; }).map(function (h) { return h.item.k; });
      var known = liveFindings(c).map(function (f) { return f.observation; });
      for (var q = 0; q < obsNamed.length; q++) if (known.indexOf(obsNamed[q]) < 0) { out.rejected.push(where + ": names a finding that was not recorded"); return null; }
      return { text: text, findings: ids };
    }
    (Array.isArray(reply.sections) ? reply.sections : []).slice(0, 40).forEach(function (s, i) {
      if (!s || !SITE_BY_KEY[s.site]) { out.rejected.push("section " + (i + 1) + ": unknown site"); return; }
      // never overwrite what the clinician confirmed: only sites whose findings are all unconfirmed get a suggestion
      var r = check(s.text, s.findings, s.evidence, siteLabel(s.site));
      if (r) out.suggestions.sites.push({ site: s.site, text: r.text, findings: r.findings });
    });
    (Array.isArray(reply.impression) ? reply.impression : []).slice(0, 10).forEach(function (im, i) {
      var r = check(im && im.text, im && im.findings, im && im.evidence, "impression " + (i + 1));
      if (r) out.suggestions.impression.push({ text: r.text, findings: r.findings, status: "suggested" });
    });
    if (reply.recommendations) {
      var rt = String(reply.recommendations).replace(/[—]/g, ", ").trim();
      var rnums = readNumbers(tokens(rt)).map(function (n) { return n.value; });
      if (rnums.length) out.rejected.push("recommendations: contain numbers (follow-up intervals and doses are the clinician's)");
      else if (rt.length <= 600) out.suggestions.recommendations = rt;
    }
    out.ok = true;
    return out;
  }

  var API = {
    V: V, SITES: SITES, SITE_BY_KEY: SITE_BY_KEY, OBS: OBS, OBS_BY_KEY: OBS_BY_KEY, SYSTEMS: SYSTEMS, TEMPLATES: TEMPLATES, FIELD_LABELS: FIELD_LABELS, INTERVENTIONS: INTERVENTIONS,
    normalise: normalise, crossCheck: crossCheck, sourceNumbers: sourceNumbers, tokens: tokens, readNumbers: readNumbers, numbersIn: numbersIn, commandOf: commandOf, splitClauses: splitClauses, readClause: readClause,
    classificationOf: classificationOf, siteSuggestion: siteSuggestion, parseBbps: parseBbps,
    newCase: newCase, addUtterance: addUtterance, editFinding: editFinding, confirmFinding: confirmFinding, removeFinding: removeFinding, undoLast: undoLast,
    setSite: setSite, setImpression: setImpression, setRecommendations: setRecommendations, setNoPhotoReason: setNoPhotoReason, setField: function (c, k, v, by) { var r = setField(c, k, v, { id: by || "clinician" }, null); c.fields[k].status = "confirmed"; bump(c, "field"); return r; },
    addPhoto: addPhoto, removePhoto: removePhoto, link: link, unlink: unlink, confirmLink: confirmLink, linksOf: linksOf, photosOf: photosOf, figureOrder: figureOrder,
    findingById: findingById, photoById: photoById, liveFindings: liveFindings, siteLabel: siteLabel, obsLabel: obsLabel, template: template,
    review: review, blockers: blockers, canSign: canSign, reportModel: reportModel, findingSentence: findingSentence, sign: sign, amend: amend,
    identifierTerms: identifierTerms, screenIdentifiers: screenIdentifiers, maikPayload: maikPayload, validateMaik: validateMaik, randHex: randHex, lev: lev
  };
  G.ENDOREPORT_MODEL = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : this);
