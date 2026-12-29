/* maik-cards.js - CARD ANSWERS for the offline assistant (owner 2026-12-16: "larger books make it hard to run rag plus model", "no bold or no point wise").
 * A question that names a disease and asks for nothing narrower is answered by laying out its checked card: headings, bold, bullets, source
 * names. The model does not run, so there is no heat and nothing is made up. Anything narrower ("when to start potassium", "in pregnancy",
 * "he is allergic to X") returns null and the model answers as before. Data: kb/cards/names.json + kb/cards/NN.json (medgemma-train
 * lookup/enc_pack.py). The app's own clinical protocol (kb/clinical-protocols, steps in order plus a drug and dose table) always wins over
 * a card: the cards' emergency treatment had holes (hyperkalaemia without insulin, DKA with insulin before fluids). Which names open which
 * protocol is the hand-written list kb/cards/protocols.json; its "_book" names are emergencies with no protocol, whose card treatment is too
 * thin to stand alone: those questions go to the book and the model. ES5. */
(function (root) {
  "use strict";
  var SECT = [
    ["refer", /\b(?:(?:when|who|whom) (?:(?:do|should|must|shall|to) )?(?:(?:i|we|you) )?(?:to )?(?:refer|transfer)(?: (?:him|her|them|the patient|this patient))?|(?:indications|criteria) for referral|referral(?: criteria| indications)?|refer)\b/g],
    ["pitfalls", /\b(?:common )?(?:pitfalls?|mistakes?)(?: (?:(?:that|which) )?(?:(?:should|do|can|must) )?(?:(?:i|we|you|doctors) )?(?:(?:should|must|to|not to) )?(?:avoid|make))?\b/g],
    ["treatment", /\b(?:treat(?:ment|ments|ed|ing)?|rx|tx|mx|mgmt|manage(?:ment|d)?|managing|therapy|therapies|regimen|antibiotics?|drugs?|medicines?|medications?)\b/g],
    ["differentials", /\b(?:differentials?|ddx?|dds)\b(?: diagnos[ei]s)?/g],
    ["diagnosis", /\b(?:diagnos(?:is|e|ed|tic|tics)|dx|investigations?|workup|work up|tests?|ix|labs?)\b/g],
    ["features", /\b(?:clinical (?:features|presentation|picture)|features?|symptoms?|signs?|presentation|presents?)\b/g],
    ["causes", /\b(?:causes?|a?etio?lo?gy|risk factors?|caused)\b/g],
    ["red_flags", /\b(?:red flags?|danger signs?|warning signs?)\b/g],
    ["monitoring", /\b(?:monitor(?:ing)?|follow ?up)\b/g]
  ];
  var DETAIL = /\b(?:details?|detailed|depth|elaborate|essay|everything|full|complete|comprehensive|more)\b/g;
  var FILL = /\b(?:tell|me|about|it|its|this|that|them|these|what|whats|is|are|the|a|an|of|for|in|on|to|and|with|how|do|does|i|we|you|should|can|please|pls|give|show|explain|describe|overview|summary|now|then|ok|okay|so|write|note|notes|initial|first|line|best|latest|current|guidelines?|india|indian|adults?|patients?|cases?|approach|know|want|need)\b/g;
  var HEAD = { causes: "Causes", features: "Clinical features", diagnosis: "Diagnosis", differentials: "Differential diagnosis", treatment: "Treatment", red_flags: "Red flags", monitoring: "Monitoring" };
  var SHORT = ["features", "diagnosis", "treatment", "red_flags"], LONG = ["causes", "features", "diagnosis", "differentials", "treatment", "red_flags", "monitoring"];
  var _names = null, _protos = null, _book = [], _shards = {};

  function norm(s) {
    return String(s || "").toLowerCase().replace(/['’]s?\b/g, "").replace(/\b(in|more|about|explain)(details?|depth|brief)\b/g, "$1 $2").replace(/\bdet(?:ials?|alis|aile?|als?)\b/g, "detail")
      .replace(/aem/g, "em").replace(/oed/g, "ed").replace(/haem/g, "hem").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
  }
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return 99;
    var p = [], i, j, c; for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) { c = [i]; for (j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
    return p[b.length];
  }
  var PATH = /\bpatho(?:gen[a-z]*|phys[a-z]*|logy)\b/g;
  /** {subject, sections[], detail, path}: what is asked about, and which parts. path = how the disease develops, which no card holds. */
  function parse(q) {
    var s = norm(q), sections = [], detail = false, path = false, t0 = s.replace(PATH, " ");
    if (t0 !== s) { path = true; s = t0; }
    SECT.forEach(function (x) { var t = s.replace(x[1], " "); if (t !== s) { sections.push(x[0]); s = t; } });
    var d = s.replace(DETAIL, " "); if (d !== s) { detail = true; s = d; }
    return { subject: s.replace(FILL, " ").replace(/\s+/g, " ").trim(), sections: sections, detail: detail, path: path };
  }
  /** The stored name a subject means, or null. The whole subject must be a disease name: a word left over means a narrower question.
   *  names = {name: card id}, protos = {name: protocol id}. */
  /* "Hepatitis B treatment" got the hepatitis C drugs: one letter apart is another disease when that letter is the type (2026-12-19). */
  function kindOf(s) { return s.split(" ").filter(function (w) { return w.length < 3 || /\d/.test(w) || w === "iii"; }).join(" "); }
  function otherKind(a, b) { return kindOf(a) !== kindOf(b) || (/hypo/.test(a) && /hyper/.test(b)) || (/hyper/.test(a) && /hypo/.test(b)); }
  function match(subject, names, protos) {
    protos = protos || {};
    function has(k) { return !!(names[k] || protos[k]); }
    if (!subject || subject.length < 2) return null;
    if (has(subject)) return subject;
    for (var ws = subject.split(" "), n = 1; n < ws.length; n++) {   // one disease named twice: "pneumonia CAP"
      var a = ws.slice(0, n).join(" "), b = ws.slice(n).join(" ");
      if ((protos[a] && protos[a] === protos[b]) || (names[a] && names[a] === names[b])) return a;
    }
    var bare = subject.replace(/^(?:(?:acute|severe|mild|moderate) )+/, "");
    if (bare !== subject && has(bare)) return bare;
    for (var w = 0, more = [" fever", " disease", " infection", " syndrome"]; w < more.length; w++) if (has(bare + more[w])) return bare + more[w];   // "dengue"
    if (subject.length < 8) return null;
    // One or two letters wrong in a long name; two different diseases equally near means no guess.
    var max = subject.length >= 12 ? 2 : 1, best = 99, key = null, tie = false;
    [names, protos].forEach(function (set) {
      for (var k in set) {
        if (k.charAt(0) !== subject.charAt(0) || Math.abs(k.length - subject.length) > max || otherKind(k, subject)) continue;
        var d = lev(k, subject, max);
        if (d < best) { best = d; key = k; tie = false; }
        else if (d === best && k !== key && !(names[k] && names[k] === names[key]) && !(protos[k] && protos[k] === protos[key])) tie = true;
      }
    });
    return best <= max && !tie ? key : null;
  }
  function lead(t) {   // bold the key words a doctor scans for: up to the first verb, comma or bracket, never through a number range
    var m = /^([A-Z0-9][^:;,.()]{2,70}?)(?=\s*[:;(]|\s*,(?!\d)|\s+[—–-]\s| (?:due|from|with|for|in|is|are|was|were|may|if|to|of at|at|by|as|has|have|had|should|can|must|given|ranging|showed|requiring|started|caused|when|or|and|on)\b|$)/.exec(t);
    return m && m[1].split(" ").length <= 8 && !/^(?:In|For|If|The|With|When|After|As|On|At|A|An)\b/.test(t) ? "**" + m[1] + "**" + t.slice(m[1].length) : t;
  }
  var LINE = ["First line", "Second line", "If there is no response", "Supportive care", "Special situations"];
  function treat(list) {   // [[line, text], ...] in line order
    var out = "", last = -1;
    list.forEach(function (t) { if (t[0] !== last) { out += (last < 0 ? "" : "\n") + "**" + LINE[t[0]] + "**\n"; last = t[0]; } out += "- " + lead(t[1]) + "\n"; });
    return out.trim();
  }
  /* Full book names for the Reference row (owner 2026-12-17): one line per book, no year, no vague "2024 Guideline". */
  var BOOKS = [[/harrison/i, "Harrison's Principles of Internal Medicine"], [/cmdt|current medical diagnosis/i, "Current Medical Diagnosis & Treatment (CMDT)"], [/nelson/i, "Nelson Textbook of Pediatrics"],
    [/\bAPI\b/, "API Textbook of Medicine"], [/sabiston/i, "Sabiston Textbook of Surgery"], [/devita/i, "DeVita, Hellman, and Rosenberg's Cancer: Principles & Practice of Oncology"], [/grainger/i, "Grainger & Allison's Diagnostic Radiology"],
    [/washington/i, "The Washington Manual of Medical Therapeutics"], [/oxford trop/i, "Oxford Handbook of Tropical Medicine"], [/oxford/i, "Oxford Handbook of Clinical Medicine"], [/davidson/i, "Davidson's Principles and Practice of Medicine"],
    [/miller/i, "Miller's Anesthesia"], [/marino/i, "Marino's The ICU Book"], [/braunwald/i, "Braunwald's Heart Disease"], [/parsons/i, "Parsons' Diseases of the Eye"], [/khanna/i, "Illustrated Synopsis of Dermatology and Sexually Transmitted Diseases (Neena Khanna)"],
    [/maheshwari/i, "Essential Orthopaedics (Maheshwari)"], [/williams/i, "Williams Obstetrics"], [/ten teachers/i, "Gynaecology by Ten Teachers"],
    [/mohfw/i, "Standard Treatment Guidelines, Ministry of Health and Family Welfare, India"], [/\bicmr\b/i, "Indian Council of Medical Research (ICMR) guidelines"], [/\biap\b|iapindia/i, "Indian Academy of Pediatrics (IAP) guidelines"]];
  function refs(list) {
    var out = [];
    (list || []).join(";").replace(/standard textbooks:/ig, "").split(";").forEach(function (s) {
      var t = String(s).replace(/\s+/g, " ").trim(), full = "", i;
      for (i = 0; i < BOOKS.length && !full; i++) if (BOOKS[i][0].test(t)) full = BOOKS[i][1];
      if (!full && /^[^()]{4,90}$/.test(t) && /[A-Z]{3,}/.test(t.replace(/\b(?:REPORT|PPP)\b/g, "")) && /\d{4}|guideline/i.test(t)) full = t.replace(/, (\d{4})$/, " $1").replace(/\b(\d{4}) \1$/, "$1");   // a named body: "KDIGO 2024"
      if (full && out.indexOf(full) < 0) out.push(full);
    });
    return out;
  }
  function compose(c, ask) {
    var want = ask.sections.length ? ask.sections : ask.detail ? LONG : SHORT, cap = ask.detail || ask.sections.length ? 12 : 5, out = [], src = [], seen = {};
    for (var i = 0; i < ask.sections.length; i++) if (!c[ask.sections[i]]) return null;   // the card does not hold what was asked: let the book and model try
    var noFirst = c.treatment && !c.treatment.some(function (t) { return t[0] === 0; });
    if (noFirst && ask.sections.indexOf("treatment") >= 0) return null;   // only add-on measures stored: never lay them out as "the treatment"
    want = want.filter(function (k) { return c[k] && !(noFirst && k === "treatment"); });
    if (!want.length) return null;
    out.push(ask.sections.length ? "**" + c.n + "**" : ask.detail ? c.s : (/^.*?[a-z)][.](?=\s[A-Z]|$)/.exec(c.s) || [c.s])[0]);
    (ask.sections.length ? want : ["s"].concat(want)).forEach(function (k) { ((c.src || {})[k] || []).forEach(function (s) { if (!seen[s]) { seen[s] = 1; src.push(s); } }); });
    want.forEach(function (k) { out.push("## " + HEAD[k] + "\n" + (k === "treatment" ? treat(c[k]) : c[k].slice(0, cap).map(function (x) { return "- " + lead(x); }).join("\n"))); });
    if (want.indexOf("treatment") < 0 && !ask.sections.length) out.push("No complete treatment is stored for this condition. Ask for its treatment to search the knowledge base.");
    return { text: out.filter(Boolean).join("\n\n"), refs: refs(src) };
  }
  /* Protocol sections by kind. "features"/"causes"/"differentials" are the card's job, so they are not here. */
  var KIND = { refer: [], pitfalls: ["pitfalls"], treatment: ["immediate", "treatment", "escalate", "special", "pitfalls"], diagnosis: ["recognise", "investigations"], red_flags: ["escalate", "pitfalls"], monitoring: ["monitoring", "disposition"] };
  var PLAIN = ["recognise", "immediate", "treatment", "escalate", "pitfalls"];
  function cell(t) { return String(t || "").replace(/\|/g, "/").replace(/\s+/g, " ").trim(); }
  function drugTable(drugs) { return "## Drugs and doses\n| Drug | Dose | Notes |\n|---|---|---|\n" + drugs.map(function (d) { return "| **" + cell(d.name) + "** | " + cell(d.dose) + " | " + cell(d.notes) + " |"; }).join("\n"); }
  function protoRefs(p) {
    var R = (p.sources || []).map(function (s) { return cell(s.org + ": " + s.title + (s.year && String(s.title).indexOf(s.year) < 0 ? " (" + s.year + ")" : "")); });
    if (!p.review || p.review.status !== "clinician_reviewed") R.push("StewardMD protocol built from the sources above. Clinician review is pending.");
    return R;
  }
  /* "When do I refer": every protocol line about referral, ICU or specialist help, word for word. */
  var REFER = /\b(?:refer(?:ral|red|rals)?\b(?! (?:to as|range))|transfer (?:to|out)|before transfer|(?:admit|admission|move|transfer)\w* to (?:an? |the )?(?:ICU|HDU|PICU|NICU|intensive|higher)|(?:ICU|HDU|PICU|NICU) (?:for|if|admission|referral|review|care)\b|higher cent(?:re|er)|(?:call|involve|inform|discuss with|consult|seek|get|urgent|early|same-day)\b[^.;]{0,40}\b(?:ICU|anaesthe\w+|surg(?:eon|ery|ical)|specialist|nephrolog\w+|cardiolog\w+|neurolog\w+|neurosurg\w+|haematolog\w+|hepatolog\w+|obstetric\w*|urolog\w+|gastroenterolog\w+|ophthalmolog\w+|ENT)\b)/i;
  function composeRefer(p) {
    var L = [], main = false;
    (p.sections || []).forEach(function (s) { if (s.kind !== "recognise" && s.kind !== "prevention") (s.items || []).forEach(function (x) { if (REFER.test(x)) { L.push("- " + lead(x)); if (s.kind === "escalate" || /^(?:refer|admit|ICU|transfer)\b/i.test(x)) main = true; } }); });
    // A stray line alone (dengue: pregnancy; meningitis: audiology) reads as "refer nobody else", so the model answers instead.
    return main ? { text: "**" + p.title + "**\n\nThese are the lines in this protocol that mention referral, ICU or specialist help. They may not cover every reason to refer.\n\n## Referral, ICU and specialist help\n" + L.join("\n"), refs: protoRefs(p) } : null;
  }
  function composeProtocol(p, ask) {
    if (ask.sections.indexOf("refer") >= 0) return ask.sections.length === 1 ? composeRefer(p) : null;
    var kinds = ask.sections.length ? [] : ask.detail ? null : PLAIN, i;
    for (i = 0; i < ask.sections.length; i++) { if (!KIND[ask.sections[i]]) return null; kinds = kinds.concat(KIND[ask.sections[i]]); }
    var secs = (p.sections || []).filter(function (s) { return s.items && s.items.length && (!kinds || kinds.indexOf(s.kind) >= 0); });
    if (!secs.length) return null;
    var out = ["**" + p.title + "**"], drugs = (!ask.sections.length || ask.sections.indexOf("treatment") >= 0) && p.drugs || [];
    if (!ask.sections.length) out.push(p.summary);
    secs.forEach(function (s) { out.push("## " + s.title + "\n" + s.items.map(function (x) { return "- " + lead(x); }).join("\n")); });
    if (drugs.length) out.push(drugTable(drugs));
    return { text: out.filter(Boolean).join("\n\n"), refs: protoRefs(p) };
  }
  /* "He also has chronic kidney disease", asked while a protocol is open: that protocol's own kidney lines and drug rows, word for word. The
   * model invented unsafe advice here ("avoid salbutamol", 2026-12-18). On unless smd_maik_kidney = "0". */
  var KIDNEY_Q = /\b(?:ckd|esrd|(?:chronic |end[- ]stage )?(?:kidney|renal) (?:disease|failure|impairment|insufficiency)|(?:ha?emo|peritoneal )?dialysis)\b/i;
  var KIDNEY = /\b(?:ckd|chronic kidney disease|gfr|egfr|crcl|creatinine clearance|(?:on|receiving|maintenance) (?:ha?emo)?dialysis|(?:renal|kidney) (?:impairment|insufficiency|dysfunction|dos\w+|adjust\w*)|impaired (?:renal|kidney) function|(?:severe|advanced|chronic|end[- ]stage) (?:renal|kidney) (?:failure|disease)|(?:adjust|reduc|avoid|contraindicat)\w*[^.;]{0,40}\b(?:renal|kidney)|(?:renal|kidney)[^.;]{0,25}\b(?:adjust|reduc|avoid)\w*)\b/i;
  var KIDNEY_KIND = ["immediate", "treatment", "escalate", "special", "pitfalls", "monitoring"];
  /* Other things a doctor adds about the patient, answered the same way. skip = protocols about that very thing, or about children. none = what
   * to say when the protocol is silent; without it the model answers. */
  var ALSO = [
    { name: "kidney disease", q: KIDNEY_Q, line: KIDNEY, skip: /kidney/, drug: "kidney disease", none: "Check each drug's label for dosing by eGFR or creatinine clearance before prescribing." },
    { name: "pregnancy", q: /\b(?:pregnan(?:t|cy)|(?:first|second|third|1st|2nd|3rd) trimester|breast-?feeding|lactating)\b/i, line: /(?:^|[^-\w])(?:pregnan(?:t|cy|cies)\b(?! test)|trimester|breast-?feeding|lactation|childbearing|child-bearing)\b/i, skip: /pregnan|gestational|eclamp|partum|ectopic|neonat|paediatric|child|polycystic|jaundice/, drug: "pregnancy or breastfeeding" },
    { name: "liver disease", q: /\b(?:(?:chronic )?liver (?:disease|failure|impairment|dysfunction)|hepatic (?:failure|impairment|dysfunction)|cirrho(?:sis|tic)|cld|dcld)\b/i, line: /\b(?:(?:severe |chronic |advanced )?(?:liver|hepatic) (?:or \w+ )?(?:disease|impairment|dysfunction|insufficiency)|(?:severe|chronic) (?:liver|hepatic) failure|cirrho\w+|child-pugh)\b/i, skip: /liver|hepat|varic|ascites|neonat|paediatric/, drug: "liver disease" }
  ];
  function kidneyOn() { try { return root.localStorage.getItem("smd_maik_kidney") !== "0"; } catch (e) { return true; } }
  function composeAlso(p, a) {
    var items = [], drugs = (p.drugs || []).filter(function (d) { return a.line.test(d.dose || "") || a.line.test(d.notes || ""); });
    (p.sections || []).forEach(function (s) { if (KIDNEY_KIND.indexOf(s.kind) >= 0) (s.items || []).forEach(function (x) { if (a.line.test(x)) items.push(s.kind === "pitfalls" ? "Mistake to avoid: " + x.charAt(0).toLowerCase() + x.slice(1) : x); }); });
    var out = ["**" + p.title + ": " + a.name + "**"], hit = items.length || drugs.length;
    if (!hit && !a.none) return null;
    if (!hit) out.push("This protocol has no advice specific to " + a.name + ". " + a.none);
    else out.push("These are the lines in this protocol that mention " + (a.name === "kidney disease" ? "kidney function" : a.drug) + ". A drug that is not listed here has not been checked for " + a.drug + ".");
    if (items.length) out.push("## " + a.name.charAt(0).toUpperCase() + a.name.slice(1) + " advice in this protocol\n" + items.map(function (x) { return "- " + lead(x); }).join("\n"));
    if (drugs.length) out.push(drugTable(drugs));
    return { text: out.join("\n\n"), refs: protoRefs(p) };
  }
  function getJSON(path) { return root.fetch(path).then(function (r) { if (!r.ok) throw new Error("cards " + r.status); return r.json(); }); }
  function names() { return _names ? Promise.resolve(_names) : getJSON("/kb/cards/names.json").then(function (j) { return (_names = j); }); }
  function protos() {
    return _protos ? Promise.resolve(_protos) : getJSON("/kb/cards/protocols.json").then(function (j) {
      var o = {}; _book = j._book || []; delete j._book; Object.keys(j).forEach(function (id) { j[id].forEach(function (n) { o[parse(n).subject || norm(n)] = id; }); });
      Object.keys(j).forEach(function (id) { j[id].forEach(function (n) { if (!o[norm(n)]) o[norm(n)] = id; }); });   // "nephrotic syndrome in children" as written, or the adult page answers it
      return (_protos = o);
    });
  }
  function none() { return {}; }
  var URGENT_LEAD = {
    hypoglycaemia: "**Check the blood sugar now.** If it is below 70 mg/dL, or cannot be checked at once, treat as low blood sugar (hypoglycaemia).",
    "inpatient-hyperglycaemia": "**First rule out diabetic ketoacidosis (DKA) and the hyperosmolar state (HHS):** check ketones, blood gas, sodium, potassium, kidney function and how alert the patient is. If either is present, ask for \"DKA\" or \"HHS\": the treatment is different from what is below."
  };
  /** The stored disease name inside a question ("dose in dengue shock" -> "dengue shock"), "" when it names none, null before the lists are loaded. */
  /* "He also has chronic kidney disease": a second illness in the patient being discussed, not a new subject. It took over the chat, so
   * "when do I refer" after pneumonia was answered about the kidney (100-chat test, 2026-12-17). */
  var ADDS = /^(?:(?:and|but|also|now|so|if|what if)\s+)*(?:(?:he|she|they)(?:'s|\s+(?:is|has|had|was|have))?\s+(?:also\s+|a\s+|known\s+|case of\s+|with\s+)*|(?:the\s+)?(?:patient|pt)\s+(?:also|is also|has also)\s+)/i;
  function adds(q) { q = String(q || "").trim(); return ADDS.test(q) && q.split(/\s+/).length <= 9; }
  /* "Not very naive, in medical terms": HOW to explain the illness being discussed. The model words it again; a stored page cannot (owner 2026-12-17). */
  var HOW = /\b(?:terms(?! of)|terminology|language|jargon|naive|simpl(?:y|er|e|ify)|layman|technical|rephrase|reword|rewrite|easier|english|hindi|telugu|tamil|kannada|malayalam|marathi|bengali|same (?:topic|thing|question)|i mean|i meant)\b/i;
  function how(q) { q = String(q || "").trim(); return HOW.test(q) && q.split(/\s+/).length <= 14 && !named(q); }
  function disease(q) { var d = named(q); return d && adds(q) ? "" : d; }
  // A sign or complication: "DKA with metabolic acidosis" asks about DKA. It decides only when no illness is named.
  var SOFT = /^(?:hematuria|blood urine|metabolic acidosis|insomnia|sleeplessness|psychosis|acute psychosis|neck pain|hair loss|dic|disseminated intravascular coagulation|sudden loss vision|failure thrive|choking|chronic cough|cancer pain|palliative care)$/;
  function named(q) {
    if (!_names && !_protos) { names().catch(none); protos().catch(none); return null; }
    var w = norm(q).split(" "), n, i, k, soft = "";
    for (n = Math.min(6, w.length); n > 0; n--) for (i = 0; i + n <= w.length; i++) { k = w.slice(i, i + n).join(" "); if (w[i - 1] !== "non" && !(/hepatitis$/.test(k) && /^[a-e]$/.test(w[i + n] || "")) && ((_protos && _protos[k]) || (_names && _names[k]))) { if (!SOFT.test(k)) return k; soft = soft || k; } }   // "non ST elevation MI" is not a STEMI, "acute hepatitis B" is not any acute hepatitis
    if (soft) return soft;
    var p = parse(q), m = p.subject && match(p.subject, _names || {}, _protos || {});   // misspelt
    return m || "";
  }
  /** The protocol id of the illness a message names. Illness names only: the protocols' own search words also hold drugs and tests. */
  function protocolOf(q) { var d = named(q); return (d && _protos && _protos[d]) || ""; }
  /** Every stored name of the same disease ("cap" -> "pneumonia", "community acquired pneumonia", ...). */
  function aliases(name) {
    var out = [name], n = _names && _names[name], p = _protos && _protos[name], k;
    for (k in _protos || {}) if (p && _protos[k] === p) { out.push(k); if (!n && _names && _names[k]) n = _names[k]; }
    for (k in _names || {}) if (n && _names[k] === n && out.indexOf(k) < 0) out.push(k);
    return out;
  }
  /** Knowledge-page ids of a disease, its own name first ("cap" -> ["pneumonia"]). */
  function kbIds(name) {
    var out = []; aliases(name).forEach(function (k) { var id = _names && _names[k]; if (id && out.indexOf(id) < 0) out.push(id); });
    return out;
  }
  /** The disease a conversation is about: the last one the doctor named, looking past every follow-up. "" when there is none. */
  function topic(history, continues) {
    for (var h = history || [], i = h.length - 1, d; i >= 0; i--) {
      d = (i ? disease : named)(h[i] && h[i].q); if (d) return d;
      if (!continues || !continues(h[i].q, h.slice(0, i))) {   // a disease with no stored summary ("measles") still holds the chat
        d = parse(h[i].q).subject || ""; return /[a-z]{4}/.test(d) && d.split(" ").length <= 4 && !/^(?:hello|thanks?|thank you|good )/.test(d) ? d : "";
      }
    }
    return "";
  }
  function card(id) {
    var h = 0, i; for (i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 64;
    var p = _shards[h] ? Promise.resolve(_shards[h]) : getJSON("/kb/cards/" + (h < 10 ? "0" : "") + h + ".json").then(function (j) { _shards = {}; return (_shards[h] = j); });   // one shard kept
    return p.then(function (j) { return j[id] || null; });
  }
  /* Plain "hepatitis B" opens the chronic page, with its limit said first. Named only here: protocolOf() stays empty, so a case of new jaundice is never handed the long-term plan. */
  var HBV = /^(?:hep(?:atitis)? b|hbv)(?: infection)?$/, HBV_PAGE = "chronic hepatitis b";
  var HBV_LEAD = "**For chronic hepatitis B only** (HBsAg positive for 6 months or more). Do not use this plan for new (acute) hepatitis B: that usually needs supportive care only. Get urgent hepatology advice if it is severe or fulminant (encephalopathy, INR above 1.5, rising bilirubin or ascites) or the patient is immunocompromised, where antivirals may be started.\n\n";
  /** {text, id, name} or null. history = [{q}] oldest first; a question with no subject of its own is about the last disease named.
   *  continues(q, earlier) says whether an unmatched earlier question ("duration?") was itself a follow-up, so it is looked past. */
  function answer(question, history, continues, urgent) {
    var ask = parse(question);
    if (urgent) return getJSON("/kb/clinical-protocols/" + urgent + ".json").then(function (d) {
      // "giv imm mx stat": what to do comes first. How to recognise it, discharge and follow-up stay one question away (the whole page was 1,565 words).
      if (!URGENT_LEAD[urgent]) d.sections = (d.sections || []).filter(function (s) { return /^(?:immediate|treatment|escalate|pitfalls)$/.test(s.kind); });
      var t = composeProtocol(d, { sections: [], detail: false }); if (!t) return null;
      return { text: (URGENT_LEAD[urgent] ? URGENT_LEAD[urgent] + "\n\n" : "") + t.text, refs: t.refs, id: urgent, name: d.title, protocol: true };
    }).catch(function () { return null; });
    return Promise.all([names().catch(none), protos().catch(none)]).then(function (all) {
      var N = all[0], P = all[1], plain = HBV.test(ask.subject), key = match(plain ? HBV_PAGE : ask.subject, N, P), h = history || [];
      var also = h.length && adds(question) && kidneyOn() ? ALSO.filter(function (a) { return a.q.test(question); }) : [];
      if (also.length === 1) {   // two at once ("CKD and cirrhosis") is for the model to weigh
        var id0 = P[topic(h, continues)];
        if (id0 && !also[0].skip.test(id0)) return getJSON("/kb/clinical-protocols/" + id0 + ".json").then(function (d) { var k = composeAlso(d, also[0]); return k && { text: k.text, refs: k.refs, id: id0, name: d.title, protocol: true }; });
      }
      if (h.length && (adds(question) || how(question))) return null;   // the model weighs both illnesses
      if (!key && ask.subject) return null;
      if (ask.path && !ask.sections.length) return null;   // only the pathogenesis: the knowledge base and the model answer
      if (!key) { key = topic(h, continues); if (HBV.test(key)) { plain = true; key = HBV_PAGE; } }
      if (!key) return null;
      // "Causes and treatment": the card gives the parts a protocol does not hold, the protocol always gives the treatment.
      var own = P[key] ? ask.sections.filter(function (k) { return !KIND[k]; }) : [], mix = own.length && own.length < ask.sections.length;
      var pAsk = mix ? { sections: ask.sections.filter(function (k) { return !!KIND[k]; }), detail: ask.detail } : ask;
      return (P[key] ? getJSON("/kb/clinical-protocols/" + P[key] + ".json").then(function (d) {
        var t = composeProtocol(d, pAsk), id = N[key]; if (!t) return null;
        var out = { text: t.text, refs: t.refs, id: P[key], name: d.title, protocol: true };
        if (!mix) return out;
        for (var k in P) if (!id && P[k] === P[key] && N[k]) id = N[k];
        return (id ? card(id) : Promise.resolve(null)).then(function (rec) {
          var c = rec && compose(rec, { sections: own, detail: ask.detail }); if (!c) return null;
          out.text = "**" + d.title + "**\n\n" + c.text.replace(/^\*\*[^\n]*\n+/, "") + "\n\n" + t.text.replace(/^\*\*[^\n]*\n+/, "");
          out.refs = c.refs.concat(t.refs.filter(function (x) { return c.refs.indexOf(x) < 0; }));
          return out;
        });
      }) : Promise.resolve(null)).then(function (r) {
        // A protocol that could not be laid out never falls back to the card's treatment.
        var treats = !ask.sections.length || ask.sections.indexOf("treatment") >= 0;
        if (r || !N[key] || (treats && (P[key] || _book.some(function (b) { return N[b] === N[key]; })))) return r;
        return card(N[key]).then(function (rec) { var t = rec && compose(rec, ask); return t ? { text: t.text, refs: t.refs, id: N[key], name: rec.n } : null; });
      }).then(function (r) {
        if (r && plain) r.text = HBV_LEAD + r.text;
        if (r && ask.path) r.text = r.text.replace(/\n\n/, "\n\nHow the disease develops is not in this summary. Ask for its pathogenesis alone to search the knowledge base.\n\n");
        return r;
      });
    }).catch(function () { return null; });   // no card data on this phone: the model answers
  }
  var API = { answer: answer, parse: parse, match: match, compose: compose, composeProtocol: composeProtocol, refs: refs, norm: norm, disease: disease, protocolOf: protocolOf, how: how, aliases: aliases, kbIds: kbIds, topic: topic, urgentLead: URGENT_LEAD };
  root.SMD_MAIK_CARDS = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
