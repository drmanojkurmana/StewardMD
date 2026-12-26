/* MaiK V2 — Deterministic KB Answer Engine  (window.MaiKKB)
 *
 * The retrieval-first brain: answers the ~95% of clinical KNOWLEDGE questions
 * (what-is / features / differentials / investigations / treatment / dose /
 * red-flags / prognosis …) DIRECTLY from the StewardMD Knowledge Base, with
 * citations and a confidence score — NO Gemini, NO network, sub-second.
 *
 * Data sources (all client-side globals already loaded by index.html):
 *   KB_ENRICHMENT.byId[id]  {name,system,class,source,pages, pathophysiology,
 *     clinicalPearls[], additionalDifferentials[], infectionMimics[],
 *     nonInfectiousMimics[], additionalInvestigations[], redFlags[], pitfalls[],
 *     prognosis, severityClassification, references[]}
 *   KB_RAG.treatments[id]   {precedence[], recommendations[{tier,line,
 *     drugRefs[{composition,regimenLabel,dose,route,freq,duration,why}]}], ...}
 *   DX_MGMT[id]             {dx, tx[], ix[]}  (416 management briefs)
 *
 * SAFETY: never fabricates. If the KB lacks the field the question needs, or the
 * topic isn't confidently identified, compose() returns null and the caller falls
 * through to the existing Gemini path. Doses are quoted ONLY from KB_RAG; a drug
 * not in the KB regimen is never given a made-up number. The deterministic engine
 * still owns any diagnosis; this engine only surfaces reference knowledge.
 *
 * Output is markdown in the SAME shape the Gemini path produces (bold lead,
 * bullets, inline page cites, optional @@REFINE:…@@ chips line), so it renders
 * through the unchanged Aurora UI (maikRenderAnswer) with zero UI change.
 */
(function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window : (typeof globalThis !== "undefined" ? globalThis : this);

  // ---------------------------------------------------------------- utils ----
  function norm(s) { return String(s == null ? "" : s).toLowerCase().replace(/[^\w\s%+/.-]/g, " ").replace(/\s+/g, " ").trim(); }
  // Canonicalise British/American medical spelling so "ischaemic"≡"ischemic",
  // "oedema"≡"edema", "paediatric"≡"pediatric" all resolve to the same disease.
  var SPELL = [[/aemia/g, "emia"], [/aemic/g, "emic"], [/ischaem/g, "ischem"], [/haemat/g, "hemat"], [/haemo/g, "hemo"], [/anaem/g, "anem"], [/leukaem/g, "leukem"],
    [/oedem/g, "edem"], [/oesophag/g, "esophag"], [/paediatr/g, "pediatr"], [/aetiolog/g, "etiolog"], [/coeliac/g, "celiac"],
    [/diarrhoea/g, "diarrhea"], [/tumour/g, "tumor"], [/gynaec/g, "gynec"], [/orthopaed/g, "orthoped"], [/foetal/g, "fetal"],
    [/caesar/g, "cesar"], [/oestrogen/g, "estrogen"], [/colour/g, "color"], [/dyspnoea/g, "dyspnea"], [/pyrexia/g, "fever"]];
  function medNorm(s) { var x = norm(s); for (var i = 0; i < SPELL.length; i++) x = x.replace(SPELL[i][0], SPELL[i][1]); return x; }
  // Bounded Levenshtein for typo tolerance ("inspidus" -> "insipidus").
  function lev(a, b) {
    a = String(a); b = String(b); var m = a.length, n = b.length;
    if (Math.abs(m - n) > 4) return 9; if (!m) return n; if (!n) return m;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) { var cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1; cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost); }
      for (j = 0; j <= n; j++) prev[j] = cur[j];
    }
    return prev[n];
  }
  function cap(s) { s = String(s || ""); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function arr(x) { return Array.isArray(x) ? x.filter(function (v) { return v != null && String(v).trim(); }) : (x ? [x] : []); }
  function clip(s, n) { s = String(s == null ? "" : s); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s; }
  function bullets(list, n) { return arr(list).slice(0, n || 6).map(function (x) { return "- " + String(x).trim(); }).join("\n"); }
  function nonEmpty(list) { return arr(list).length > 0; }

  // ---- high-value medical abbreviation dictionary (whole-word expansion) ----
  var ABBREV = {
    cap: "community acquired pneumonia", hap: "hospital acquired pneumonia", vap: "ventilator associated pneumonia",
    copd: "chronic obstructive pulmonary disease", ards: "acute respiratory distress syndrome", pe: "pulmonary embolism",
    dvt: "deep vein thrombosis", mi: "myocardial infarction", acs: "acute coronary syndrome", stemi: "st elevation myocardial infarction",
    nstemi: "non st elevation myocardial infarction", chf: "heart failure", hf: "heart failure", af: "atrial fibrillation",
    svt: "supraventricular tachycardia", vt: "ventricular tachycardia", htn: "hypertension", dka: "diabetic ketoacidosis",
    hhs: "hyperosmolar hyperglycemic state", t1dm: "type 1 diabetes mellitus", t2dm: "type 2 diabetes mellitus", dm: "diabetes mellitus",
    aki: "acute kidney injury", ckd: "chronic kidney disease", uti: "urinary tract infection", gn: "glomerulonephritis",
    gi: "gastrointestinal", gib: "gastrointestinal bleeding", ugib: "upper gastrointestinal bleeding", gerd: "gastroesophageal reflux disease",
    ibd: "inflammatory bowel disease", uc: "ulcerative colitis", ibs: "irritable bowel syndrome", ld: "liver disease",
    sbp: "spontaneous bacterial peritonitis", he: "hepatic encephalopathy", sle: "systemic lupus erythematosus",
    ra: "rheumatoid arthritis", oa: "osteoarthritis", tb: "tuberculosis", hiv: "human immunodeficiency virus",
    sah: "subarachnoid hemorrhage", ich: "intracerebral hemorrhage", tia: "transient ischemic attack", cva: "stroke",
    gbs: "guillain barre syndrome", mg: "myasthenia gravis", ms: "multiple sclerosis", sepsis: "sepsis",
    af: "atrial fibrillation", vte: "venous thromboembolism", pud: "peptic ulcer disease", cap_: "community acquired pneumonia",
    hlh: "hemophagocytic lymphohistiocytosis", dic: "disseminated intravascular coagulation", ttp: "thrombotic thrombocytopenic purpura",
    itp: "immune thrombocytopenia", aml: "acute myeloid leukemia", all: "acute lymphoblastic leukemia", cml: "chronic myeloid leukemia",
    cll: "chronic lymphocytic leukemia", ns: "nephrotic syndrome", rpgn: "rapidly progressive glomerulonephritis",
    atn: "acute tubular necrosis", sirs: "systemic inflammatory response syndrome", op: "organophosphate poisoning",
    dm1: "type 1 diabetes mellitus", dm2: "type 2 diabetes mellitus", t1dm: "type 1 diabetes mellitus", t2dm: "type 2 diabetes mellitus",
    gdm: "gestational diabetes mellitus", di: "diabetes insipidus", afib: "atrial fibrillation", cad: "coronary artery disease",
    ihd: "ischemic heart disease", esrd: "end stage renal disease", crf: "chronic renal failure", arf: "acute renal failure",
    lada: "latent autoimmune diabetes in adults", mody: "maturity onset diabetes of the young", osa: "obstructive sleep apnea",
    pcos: "polycystic ovary syndrome", cap: "community acquired pneumonia",
    hfref: "heart failure with reduced ejection fraction", hfpef: "heart failure with preserved ejection fraction", hfmref: "heart failure",
    adhf: "acute decompensated heart failure", ckd5: "chronic kidney disease", asthma: "asthma"
  };
  var WORDLIKE = /^(?:all|he|ms)$/;
  function expandAbbrev(q) {
    return String(q || "").replace(/[A-Za-z][A-Za-z0-9]{1,6}/g, function (w) {
      var lw = w.toLowerCase();
      // "Stop all medicines" was searched as acute lymphoblastic leukaemia (iPhone 2026-12-23): short forms that are also English words expand only in capitals.
      if (WORDLIKE.test(lw) && w !== w.toUpperCase()) return w;
      return (ABBREV[lw] && /^[a-z0-9]+$/.test(lw)) ? ABBREV[lw] : w;
    });
  }

  // ------------------------------------------------------ intent taxonomy ----
  // Order matters — more specific first; "definition" is the catch-all. Stems use
  // a LEADING \b only (no trailing \b) so "investigat"→investigations, "manage"→
  // management, "pathophysiolog"→pathophysiology all match. (The trailing-\b form
  // silently failed on inflected words.)
  var INTENTS = [
    { intent: "dose", re: /\b(dose|dosing|dosage|how much|mg\s*\/\s*kg|loading dose|maintenance dose|max(imum)? dose|what dose|which dose)/ },
    { intent: "treatment", re: /\b(treat|manage|managing|therap|regimen|first[- ]?line|second[- ]?line|drug of choice|antibiotic|empiric|prophylax|de[- ]?escalat|\brx\b|\btx\b)/ },
    { intent: "differential", re: /\b(differential|ddx|d\/dx|causes? of|cause of|etiolog|aetiolog|what causes|reasons? for)/ },
    { intent: "investigation", re: /\b(investigat|work[- ]?up|which tests|what tests|blood test|\blab\b|initial tests|how (to|do i) diagnos|confirm.{0,12}diagnos|diagnostic (test|work))/ },
    { intent: "redflags", re: /\b(red[- ]?flags?|warning signs?|danger signs?|when to (worry|refer|escalate|admit)|alarm (signs|features))/ },
    { intent: "features", re: /\b(symptom|clinical features|features of|presentation|presents|manifestation|signs? of|how does .* present)/ },
    { intent: "pathophysiology", re: /\b(pathophysiolog|pathogenesis|mechanism of|why does .* (happen|develop|occur))/ },
    { intent: "prognosis", re: /\b(prognos|mortality|survival|life expectancy|natural history|outcome of)/ },
    { intent: "pitfalls", re: /\b(pitfall|common mistakes|caveats?|things to avoid)/ },
    { intent: "severity", re: /\b(severity|how severe|grading|classification|staging|stages? of|classify)/ },
    { intent: "definition", re: /\b(what is|what'?s|whats|define|definition of|overview of|tell me about|explain|^about )/ }
  ];
  var FLUID_Q = /\b(fluids?|bolus|crystalloids?|ringer|normal saline|resuscitat)/;
  function classifyIntent(q) {
    var n = norm(q);
    for (var i = 0; i < INTENTS.length; i++) if (INTENTS[i].re.test(n)) return INTENTS[i].intent;
    return "definition";
  }

  // Complexity signals → NOT a single-disease KB lookup → hand to Gemini/web (reasoning mode).
  var COMPLEX_RE = /\b(vs|versus|compare|comparison|difference between|differentiate|why would|why might|reason(ing)? (behind|for)|approach to|synthesi|correlat|interpret|explain (the|why)|walk me through|step[- ]?by[- ]?step|pros and cons|when should i choose|which is better|risk[- ]?benefit)\b/;
  var RECENCY_RE = /\b(latest|recent|newest|new|updated?|current|2023|2024|2025|2026|this year|nowadays)\b/;
  var SOURCEY_RE = /\b(trial|guideline|guidance|recommendation|evidence|study|studies|research|approval|meta.?analysis|rct|consensus|update|publication|landmark)\b/;
  function isComplex(q) {
    var n = norm(q);
    if (COMPLEX_RE.test(n)) return true;
    // "latest / 2025 / recent trial|guideline|approval" → needs current sources → reasoning/web, not canned KB
    if (RECENCY_RE.test(n) && SOURCEY_RE.test(n)) return true;
    if (/\b(clinical trial|\brct\b|meta.?analysis|guideline update|guidelines update|systematic review|newly approved|fda approval)\b/.test(n)) return true;
    // patient vignette / scenario → reasoning
    if (/\bpresent(s|ing)? with\b|\bp\/w\b|\bcase of a\b|\bworkup of a\b/.test(n)) return true;
    if (/\b\d{1,3}[\s-]*(y\/?o|yo|year|yr|m\b|f\b|male|female|man|woman|boy|girl)\b/.test(n) && /\b(present|with|develop|complain|history|admitted|came|brought)\b/.test(n)) return true;
    // "patient with X, Y and Z" (2+ findings) → vignette
    var pm = n.match(/\bpatient (?:with|who)\b(.*)$/);
    if (pm && ((pm[1].match(/,| and | plus /g) || []).length >= 2)) return true;
    // "should I start X or Y first?" / "is this X or Y?" — a choice/comparison → reasoning
    if (/\bor\b/.test(n) && /\b(should i|which|whether|better|prefer|first|instead|rather|choose)\b/.test(n)) return true;
    if (/\bis (this|it) \w+ or \w+/.test(n)) return true;
    return false;
  }

  // --------------------------------------------------- target resolution ----
  // Unified name index across ALL knowledge stores (enrichment + DX_MGMT briefs +
  // treatment bundle), so a disease that lives only in DX_MGMT (e.g. toxicology:
  // paracetamol_poisoning) or only in KB_RAG is still resolvable and answerable.
  var _nameIndex = null; // [{id, key(medNorm name), name}]
  function stores() { return { KE: G.KB_ENRICHMENT, DX: G.DX_MGMT || {}, KR: (G.KB_RAG && G.KB_RAG.treatments) || {} }; }
  function displayName(id, e) { return (e && e.name) || cap(String(id).replace(/_/g, " ")); }
  function buildNameIndex() {
    if (_nameIndex) return _nameIndex;
    _nameIndex = []; var seen = {};
    try {
      var s = stores();
      function add(id, name) { if (!id || seen[id]) return; seen[id] = 1; var key = medNorm(name || String(id).replace(/_/g, " ")); if (key.length >= 4) _nameIndex.push({ id: id, key: key, name: name || cap(String(id).replace(/_/g, " ")) }); }
      if (s.KE && s.KE.byId) Object.keys(s.KE.byId).forEach(function (id) { add(id, s.KE.byId[id] && s.KE.byId[id].name); });
      Object.keys(s.DX).forEach(function (id) { add(id, null); });
      Object.keys(s.KR).forEach(function (id) { add(id, s.KR[id] && s.KR[id].name); });
    } catch (e) {}
    return _nameIndex;
  }
  function lookupStores(id) {
    var s = stores();
    var E = (s.KE && s.KE.byId) ? (s.KE.byId[id] || s.KE.byId[String(id).toLowerCase()] || s.KE.byId[String(id).toUpperCase()]) : null;
    var DX = s.DX[id] || s.DX[String(id).toLowerCase()] || s.DX[String(id).toUpperCase()] || null;
    var Traw = s.KR[id] || s.KR[String(id).toUpperCase()] || s.KR[String(id).toLowerCase()] || null;
    return { E: E, DX: DX, Traw: Traw };
  }
  // Extract the disease phrase from a question by stripping the intent lead-in ("what is X",
  // "treatment of X", "dose of DRUG in X" → the disease after "in/for").
  var LEADIN_RE = /^(what is|what's|whats|define|definition of|overview of|tell me about|explain|about|treatment of|treating|management of|managing|how (to|do i) treat|how to manage|causes? of|differentials? of|ddx of|clinical features of|features of|symptoms of|presentation of|signs? of|investigations? (for|of)|workup of|work up of|red[- ]?flags? (in|of)|warning signs? (of|in)|prognosis of|pathophysiology of|severity of|dose of|dosing of|dosage of|complications? of)\s+/;
  // Colloquial / abbreviation -> canonical KB name, so how doctors + patients actually phrase things
  // resolves to the right topic (each target verified to resolve via the name tier). Whole-phrase match
  // only (not substring), so it never hijacks a longer specific query. Grow this map as gaps surface in
  // the eval (test/maik-eval.test.mjs). NOTE: no general "hypertension" topic exists in the KB yet -> that
  // is a content gap for the symptom/coverage layer, not an alias.
  var MAIK_ALIAS = {
    "tb": "pulmonary tuberculosis", "tuberculosis": "pulmonary tuberculosis", "ptb": "pulmonary tuberculosis", "kochs": "pulmonary tuberculosis",
    "stroke": "acute ischemic stroke", "cva": "acute ischemic stroke", "brain attack": "acute ischemic stroke",
    "heart attack": "acute coronary syndrome", "mi": "acute coronary syndrome", "myocardial infarction": "acute coronary syndrome", "acs": "acute coronary syndrome",
    "ihd": "ischemic heart disease", "cad": "ischemic heart disease", "coronary artery disease": "ischemic heart disease",
    "sugar": "diabetes mellitus", "high sugar": "diabetes mellitus", "dm": "diabetes mellitus", "t1dm": "diabetes mellitus", "t2dm": "diabetes mellitus", "type 1 diabetes": "diabetes mellitus", "type 2 diabetes": "diabetes mellitus",
    "ckd": "chronic kidney disease", "crf": "chronic kidney disease", "kidney failure": "chronic kidney disease", "renal failure": "chronic kidney disease",
    "aki": "acute kidney injury", "arf": "acute kidney injury", "acute renal failure": "acute kidney injury",
    "hypo": "hypoglycemia", "low sugar": "hypoglycemia", "low blood sugar": "hypoglycemia",
    "high cholesterol": "dyslipidemia", "cholesterol": "dyslipidemia", "lipids": "dyslipidemia"
  };
  function diseasePhrase(q) {
    var n = medNorm(expandAbbrev(q));
    if (/\bdos(e|ing|age)\b/.test(n)) { var m = n.match(/\b(?:in|for)\s+([a-z][a-z0-9 \-]{2,})$/); if (m) return m[1].trim(); }   // "dose of DRUG in DISEASE" → DISEASE
    var core = n.replace(LEADIN_RE, "");
    core = core.replace(/\s+\b(in|for|during|with|among)\b\s+.*$/, "").trim();   // drop trailing context ("diabetes in pregnancy" → "diabetes")
    core = core.replace(/\s*\b(rx|tx|mx|mgmt|management|treatment|ddx|dx|dose|dosing|dosage|workup|work[- ]?up|w[-\/ ]?u|ix|investigation|investigations|prognosis|features|symptoms|overview|pep|ppx|prophylaxis|protocol|meds?|medications?|exac|exacerbation|staging|monitoring|complications?|abx|antibiotics?|empiric)\s*$/i, "").trim();   // trailing intent word ("diabetes rx" / "copd exac" → the disease)
    core = core.replace(/^(rx|tx|mx|dx|ddx|mgmt|meds?|prophylaxis|ppx|pep|protocol|workup|w[-\/ ]?u|dose|dosing|dosage|ix)\s+/i, "").trim();   // LEADING intent word ("rx malaria" → "malaria")
    core = core.replace(/\s*\bnot\b.*$/i, "").trim();   // honour a correction ("metabolic acidosis NOT encephalopathy") — drop the negated tail so the guard sees the real topic, not the rejected one
    core = MAIK_ALIAS[core] || core;   // colloquial/abbreviation → canonical KB name ("tb"→pulmonary tuberculosis, "heart attack"→ACS)
    return core;
  }
  // Canonical disease match: prefer an EXACT KB name match, else a "<phrase> <qualifier>" entry
  // (e.g. phrase "diabetes" → "diabetes mellitus"), choosing the SHORTEST such name. This corrects
  // buildPackage's occasional over-specific lexical pick (diabetes → LADA). Returns null if no clean match.
  function bestNameMatch(question) {
    var phrase = diseasePhrase(question);
    if (!phrase || phrase.length < 4) return null;
    var idx = buildNameIndex(), exact = null, pfx = null;
    for (var i = 0; i < idx.length; i++) {
      var it = idx[i]; if (!it.key) continue;
      if (it.key === phrase) { if (!exact || it.key.length < exact.key.length) exact = it; }
      else if (it.key.indexOf(phrase + " ") === 0) { if (!pfx || it.key.length < pfx.key.length) pfx = it; }   // "<phrase> <qualifier>"
    }
    if (exact) return { it: exact, kind: "exact" };
    if (pfx) return { it: pfx, kind: "canonical" };
    // drop leading qualifier words: "type 2 diabetes mellitus" → "diabetes mellitus" (the general entry)
    var words = phrase.split(" ");
    if (words.length > 2) {
      for (var s = 1; s <= 3 && s < words.length - 1; s++) {
        var tail = words.slice(s).join(" ");
        if (tail.length < 5) break;
        for (var j = 0; j < idx.length; j++) { if (idx[j].key === tail) return { it: idx[j], kind: "canonical" }; }
      }
    }
    // typo tolerance — nearest disease name within a small edit distance ("diabetes inspidus"
    // → "diabetes insipidus"). Pruned by first-letter + length so it stays fast over the index.
    var thresh = Math.min(3, Math.floor(phrase.length * 0.22));
    if (thresh >= 1) {
      var fz = null, fzd = 99, c0 = phrase.charCodeAt(0);
      for (var k = 0; k < idx.length; k++) {
        var e = idx[k];
        if (!e.key || e.key.charCodeAt(0) !== c0 || Math.abs(e.key.length - phrase.length) > thresh) continue;
        var d = lev(e.key, phrase);
        if (d < fzd) { fzd = d; fz = e; }
      }
      if (fz && fzd <= thresh) return { it: fz, kind: "fuzzy" };
    }
    return null;
  }
  // Guard against a WEAK lexical match that shares only a common qualifier with the query but differs on
  // the distinctive disease noun — the real "Metabolic Acidosis -> Metabolic Encephalopathy" bug. Fires
  // ONLY when every shared word is a generic qualifier (metabolic/acute/syndrome…) AND the query's own
  // distinctive noun is absent from the matched name. Synonyms (heart attack ↔ myocardial infarction) share
  // no word, so they are never second-guessed; a real match (diabetes ↔ diabetes mellitus) shares the
  // distinctive noun, so it passes. Returns false only for the suspect case. Pure — unit-tested.
  var MATCH_QUAL = { metabolic: 1, acute: 1, chronic: 1, primary: 1, secondary: 1, severe: 1, mild: 1, moderate: 1, syndrome: 1, disease: 1, disorder: 1, failure: 1, deficiency: 1, acquired: 1, congenital: 1, systemic: 1, benign: 1, malignant: 1, essential: 1, type: 1, stage: 1, grade: 1, idiopathic: 1 };
  function matchTrusted(phrase, matchedName) {
    var pw = String(phrase || "").toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 3; });
    var nw = String(matchedName || "").toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 3; });
    if (!pw.length || !nw.length) return true;
    var nset = {}; nw.forEach(function (w) { nset[w] = 1; });
    var shared = pw.filter(function (w) { return nset[w]; });
    if (!shared.length) return true;                                   // no overlap -> synonym/other, trust grounding
    if (shared.some(function (w) { return !MATCH_QUAL[w]; })) return true;   // shares a DISTINCTIVE word -> trust
    var distinctive = pw.filter(function (w) { return !MATCH_QUAL[w] && w.length >= 4; });
    if (!distinctive.length) return true;                             // query is all-qualifiers -> can't judge
    return distinctive.some(function (w) { return nset[w]; });        // trusted only if a distinctive noun matches
  }
  // Resolve the disease the question is about. Prefer a CANONICAL name match on the question's own
  // disease term; then the engine's package (pkg.grounding); then a name-index fallback.
  function resolveTarget(question, pkg) {
    var id = null, name = null, confident = false, match = null, tm = pkg && pkg.topicMatch;
    var bnm = bestNameMatch(question);
    if (bnm) {
      id = bnm.it.id; name = bnm.it.name; confident = true; match = bnm.kind;   // exact/canonical name match — most reliable
    } else if (pkg && pkg.grounding && pkg.grounding.length) {
      id = pkg.grounding[0].diseaseId; name = pkg.grounding[0].name;
      confident = tm ? (tm.matched === true && tm.mode !== "assume") : true; match = "grounding";
    } else if (tm && tm.assume && tm.assume.id) {
      id = tm.assume.id; name = tm.assume.name; confident = false; match = "assume";   // ASSUME tier → not confident
    }
    var s = id ? lookupStores(id) : { E: null, DX: null, Traw: null };
    // Fallback: resolve by unified name index if the package gave us nothing usable.
    if (!s.E && !s.DX && !s.Traw) {
      var qn = medNorm(expandAbbrev(question));
      var idx = buildNameIndex(), best = null;
      for (var i = 0; i < idx.length; i++) {
        var it = idx[i];
        if (qn.indexOf(it.key) >= 0) { if (!best || it.key.length > best.key.length) best = it; }
      }
      if (best) { id = best.id; name = best.name; s = lookupStores(id); confident = false; match = "fallback"; }   // name-index hit is weaker than engine grounding
    }
    if (!s.E && !s.DX && !s.Traw) return null;
    // Reject a weak lexical match that shares only a qualifier with the query (e.g. "metabolic acidosis" ->
    // "metabolic encephalopathy"): better to fall through to limited-material/web than answer the wrong disease.
    if ((match === "grounding" || match === "fallback") && !matchTrusted(diseasePhrase(question), name || displayName(id, s.E))) return null;
    var T = (pkg && pkg.treatment && (pkg.treatment.default || pkg.treatment.recommendations)) ? pkg.treatment : null;
    return {
      id: id, name: name || displayName(id, s.E),
      source: (s.E && s.E.source) || "StewardMD Knowledge Base", pages: (s.E && s.E.pages) || "",
      confident: confident, match: match, E: s.E, T: T, Traw: s.Traw, DX: s.DX
    };
  }

  // ---------------------------------------------------------- citations ------
  function citeSrc(t) {
    // Concise source only (e.g. "Harrison's Principles of Internal Medicine, 22e") — the deep
    // page/chapter detail (t.pages) is intentionally omitted from the footer; it read as noise.
    return (t.E && t.E.source) || (t.DX ? "StewardMD Knowledge Base (Harrison-aligned)" : "StewardMD Knowledge Base");
  }

  // ------------------------------------------------- per-intent composers ----
  // Each returns { text, ok } — ok=false means the KB lacks the field → caller
  // must fall through to Gemini (never fabricate).
  function composeDefinition(t) {
    var E = t.E, dxLine = t.DX && t.DX.dx;
    var lead = dxLine || E.pathophysiology;
    if (!lead) return { ok: false };
    var body = ["**" + t.name + "** — " + clip(String(lead).replace(/\s+/g, " "), 420)];
    var pearls = arr(E.clinicalPearls);
    if (pearls.length) { body.push("\n**Key points**\n" + bullets(pearls, 4)); }
    if (E.pathophysiology && dxLine) body.push("\n**Pathophysiology.** " + clip(E.pathophysiology, 340));
    body.push("\n*" + citeSrc(t) + " · decision-support, verify with local protocol.*");
    return { ok: true, text: body.join("\n") };
  }
  function composeFeatures(t) {
    var E = t.E, pearls = arr(E.clinicalPearls);
    if (!pearls.length) return { ok: false };
    return { ok: true, text: "**Clinical features of " + t.name + "**\n" + bullets(pearls, 7) + "\n\n*" + citeSrc(t) + " · verify clinically.*" };
  }
  function composePatho(t) {
    if (!t.E.pathophysiology) return { ok: false };
    return { ok: true, text: "**Pathophysiology of " + t.name + "**\n\n" + clip(t.E.pathophysiology, 700) + "\n\n*" + citeSrc(t) + ".*" };
  }
  function composeDifferential(t) {
    var E = t.E, ddx = arr(E.additionalDifferentials).concat(arr(E.infectionMimics)).concat(arr(E.nonInfectiousMimics));
    if (!ddx.length) return { ok: false };
    return { ok: true, text: "**Differential diagnosis / mimics of " + t.name + "**\n" + bullets(ddx, 9) + "\n\n*" + citeSrc(t) + " · consider the clinical context.*" };
  }
  function composeInvestigation(t) {
    var ix = (t.DX && arr(t.DX.ix)) || [];
    ix = ix.concat(arr(t.E.additionalInvestigations));
    // dedup
    var seen = {}, out = []; ix.forEach(function (x) { var k = norm(x); if (k && !seen[k]) { seen[k] = 1; out.push(x); } });
    if (!out.length) return { ok: false };
    return { ok: true, text: "**Investigations / workup for " + t.name + "**\n" + bullets(out, 9) + "\n\n*" + citeSrc(t) + ".*" };
  }
  function composeRedFlags(t) {
    if (!nonEmpty(t.E.redFlags)) return { ok: false };
    return { ok: true, text: "**Red flags in " + t.name + "** — escalate if present:\n" + bullets(t.E.redFlags, 6) + "\n\n*" + citeSrc(t) + ".*" };
  }
  function composePitfalls(t) {
    if (!nonEmpty(t.E.pitfalls)) return { ok: false };
    return { ok: true, text: "**Common pitfalls in " + t.name + "**\n" + bullets(t.E.pitfalls, 6) + "\n\n*" + citeSrc(t) + ".*" };
  }
  function composePrognosis(t) {
    if (!t.E.prognosis) return { ok: false };
    return { ok: true, text: "**Prognosis of " + t.name + "**\n\n" + clip(t.E.prognosis, 500) + "\n\n*" + citeSrc(t) + ".*" };
  }
  function composeSeverity(t) {
    if (!t.E.severityClassification) return { ok: false };
    return { ok: true, text: "**Severity / classification of " + t.name + "**\n\n" + clip(t.E.severityClassification, 600) + "\n\n*" + citeSrc(t) + ".*" };
  }
  // Treatment: prefer the package's resolved treatment (precedence-applied), else
  // KB_RAG regimen, else the DX_MGMT tx brief. Emits the actual dosing.
  function regimenLines(recs, maxRec) {
    var out = [];
    arr(recs).slice(0, maxRec || 3).forEach(function (rec) {
      var head = cap(rec.line || rec.tier || "Regimen");
      var drugs = arr(rec.drugRefs).slice(0, 5).map(function (d) {
        var dose = [d.dose, d.route, d.freq, d.duration && ("for " + d.duration)].filter(Boolean).join(" · ");
        return "- **" + (d.regimenLabel || d.composition || d.drug) + "**" + (dose ? " — " + dose : "");
      });
      if (drugs.length) out.push("**" + head + "**\n" + drugs.join("\n"));
    });
    return out.join("\n\n");
  }
  function composeTreatment(t) {
    var parts = [], t2 = t.T, traw = t.Traw, dx = t.DX;
    var precedence = (t2 && t2.precedence) || (traw && traw.precedence);
    // dosing from resolved package
    if (t2 && t2.default && (t2.default.dosing || t2.default.line)) {
      var d = t2.default, dl = [];
      if (d.line) dl.push(clip(d.line, 220));
      arr(d.dosing).slice(0, 6).forEach(function (x) {
        var dose = [x.dose, x.route, x.freq, x.duration && ("for " + x.duration)].filter(Boolean).join(" · ");
        dl.push("- **" + (x.drug || x.label) + "**" + (dose ? " — " + dose : ""));
      });
      if (dl.length) parts.push("**First-line**\n" + dl.join("\n"));
    } else if (traw && traw.recommendations) {
      var rl = regimenLines(traw.recommendations, 3);
      if (rl) parts.push(rl);
    }
    // management steps from the DX_MGMT brief
    if (dx && nonEmpty(dx.tx)) parts.push("**Management**\n" + bullets(dx.tx, 6));
    if (!parts.length) return { ok: false };
    // The evidence order on its own plain line: MaiK's renderer has no single-underscore italics ("_(...)_" showed its
    // underscores) and drops the space after a bold run, so a trailing note ran into the heading.
    var SRC = { icmr: "ICMR", guideline: "guidelines", harrison: "textbook", hospital: "hospital policy" };
    var head = "**Treatment of " + t.name + "**" + (precedence && precedence.length ? "\nEvidence order: " + arr(precedence).map(function (p) { return SRC[String(p).toLowerCase()] || p; }).join(" ▸ ") : "");
    return { ok: true, text: head + "\n\n" + parts.join("\n\n") + "\n\n" + citeSrc(t) + " · doses are standard references, verify locally" };
  }
  // Extract the specific agent the clinician named in a dose query ("dose of amiodarone in AF"
  // → "amiodarone"), stripping the disease/filler words. Returns "" for a generic "dosing in X".
  function askedDrug(qn, diseaseName) {
    var m = qn.match(/dos(?:e|ing|age)\s+(?:of|for)\s+([a-z][a-z0-9\-]{2,}(?:\s+[a-z0-9\-]{2,})?)/) ||
            qn.match(/\b([a-z][a-z0-9\-]{3,})\s+dos(?:e|ing|age)\b/) ||
            qn.match(/how much\s+([a-z][a-z0-9\-]{3,})/);
    if (!m) return "";
    var dn = norm(diseaseName || "");
    var toks = m[1].trim().split(/\s+/).filter(function (x) { return x.length >= 3 && dn.indexOf(x) < 0 && ["the", "for", "in", "of", "adult", "child", "paediatric", "pediatric", "acute", "severe", "chronic"].indexOf(x) < 0; });
    return toks.join(" ");
  }
  // Dose: only quote a dose that is in the KB regimen for the named agent. SAFETY: if the clinician
  // names a specific drug the KB regimen does NOT contain, DEFER (never present a different drug's
  // dose under that query, e.g. "dose of amiodarone" must not show metoprolol). Never invents a number.
  // Dose-safety flags for a chat dose answer: intrinsic drug warnings (QT-prolonging, renal clearance) +
  // a verify-this-patient line. Deterministic (curated lists), so it is node-testable and never wrong for
  // the flagged drugs. The full patient-specific renal/allergy/interaction check lives in the Rx pad.
  var QT_DRUGS = /\b(azithromycin|clarithromycin|erythromycin|ciprofloxacin|levofloxacin|moxifloxacin|ofloxacin|ondansetron|haloperidol|amiodarone|sotalol|quinine|chloroquine|hydroxychloroquine|citalopram|escitalopram|methadone|domperidone|fluconazole)\b/i;
  var RENAL_DRUGS = /\b(vancomycin|gentamicin|amikacin|tobramycin|aminoglycoside|meropenem|imipenem|piperacillin|tazobactam|cefepime|ceftazidime|aciclovir|acyclovir|ganciclovir|valaciclovir|fluconazole|metformin|digoxin|enoxaparin|lithium|gabapentin|pregabalin|colchicine|allopurinol|dabigatran|atenolol)\b/i;
  function doseSafetyNote(drugsText) {
    var s = String(drugsText || ""), out = [];
    var qt = (s.match(new RegExp(QT_DRUGS.source, "ig")) || []); if (qt.length) out.push("QT-prolonging (" + Array.from(new Set(qt.map(function (x) { return x.toLowerCase(); }))).join(", ") + "): avoid other QT-prolongers; check baseline QTc + K⁺/Mg²⁺.");
    var rn = (s.match(new RegExp(RENAL_DRUGS.source, "ig")) || []); if (rn.length) out.push("Renally cleared (" + Array.from(new Set(rn.map(function (x) { return x.toLowerCase(); }))).join(", ") + "): adjust to renal function (CrCl).");
    var note = "\n\n⚠ Safety: " + (out.length ? out.join(" ") + " " : "") + "Verify against THIS patient — renal/hepatic dose, interactions, allergies, pregnancy.";
    return note;
  }
  function composeDose(t, question) {
    var qn = norm(question);
    var refs = [];
    if (t.T && t.T.default && t.T.default.dosing) refs = t.T.default.dosing.map(function (x) { return { name: x.drug || x.label, dose: x.dose, route: x.route, freq: x.freq, duration: x.duration, why: x.why }; });
    if (t.Traw && t.Traw.recommendations) t.Traw.recommendations.forEach(function (r) { arr(r.drugRefs).forEach(function (d) { refs.push({ name: d.regimenLabel || d.composition, dose: d.dose, route: d.route, freq: d.freq, duration: d.duration, why: d.why }); }); });
    if (!refs.length) return { ok: false };
    function drugMatch(r) { return norm(r.name).split(/[ \-()]+/).some(function (w) { return w.length >= 4 && qn.indexOf(w) >= 0; }); }
    var hit = refs.filter(drugMatch);
    var wanted = askedDrug(qn, t.name);
    if (wanted && !hit.length) return { ok: false };            // named drug not in the KB regimen → DEFER (never show a different drug)
    var show = hit.length ? hit : refs;                         // generic "dosing in X" → show the regimen
    var lines = show.slice(0, 5).map(function (r) {
      var dose = [r.dose, r.route, r.freq, r.duration && ("for " + r.duration)].filter(Boolean).join(" · ");
      return "- **" + r.name + "**" + (dose ? " — " + dose : "") + (r.why ? "\n  " + clip(r.why, 140) : "");
    });
    if (!lines.filter(function (l) { return /—/.test(l); }).length) return { ok: false };   // no actual dose figure
    var lead = (wanted && hit.length) ? ("**" + cap(wanted) + " — dosing in " + t.name + "**") : ("**Dosing — " + t.name + "**");
    return { ok: true, text: lead + "\n" + lines.join("\n") + "\n\n" + citeSrc(t) + " · standard references, verify locally" + doseSafetyNote(show.map(function (r) { return r.name; }).join(" ")) };
  }

  var COMPOSERS = {
    definition: composeDefinition, features: composeFeatures, pathophysiology: composePatho,
    differential: composeDifferential, investigation: composeInvestigation, redflags: composeRedFlags,
    pitfalls: composePitfalls, prognosis: composePrognosis, severity: composeSeverity,
    treatment: composeTreatment, dose: composeDose
  };

  // -------------------------------------------------- refine-chip builder ----
  // Offers OTHER intents the KB can answer for this disease → deterministic chips.
  function refineLine(t, intent) {
    var avail = [], E = t.E;
    if (intent !== "treatment" && (t.Traw || (t.DX && nonEmpty(t.DX.tx)) || (t.T && t.T.default))) avail.push("treatment");
    if (intent !== "dose" && (t.Traw || (t.T && t.T.default && t.T.default.dosing))) avail.push("dose");
    if (intent !== "differential" && (nonEmpty(E.additionalDifferentials) || nonEmpty(E.infectionMimics))) avail.push("differentials");
    if (intent !== "investigation" && ((t.DX && nonEmpty(t.DX.ix)) || nonEmpty(E.additionalInvestigations))) avail.push("investigations");
    if (intent !== "redflags" && nonEmpty(E.redFlags)) avail.push("red flags");
    if (intent !== "features" && nonEmpty(E.clinicalPearls)) avail.push("clinical features");
    if (intent !== "definition" && (E.pathophysiology || (t.DX && t.DX.dx))) avail.push("overview");
    avail = avail.slice(0, 4);
    return avail.length ? ("\n\n@@REFINE:" + avail.join(" | ") + "@@") : "";
  }

  // ------------------------------------------------------------ compose ------
  // Returns { text, confidence(0..1), intent, mode, evidence } or null.
  // Router intents that the deterministic KB composer maps onto its own section composers; any router
  // intent NOT covered here (interaction, monitoring, guideline, prevention, emergency…) returns null →
  // Gemini explains. This is generic mapping, not disease-specific.
  var INTENT_ALIAS = { causes: "differential", etiology: "differential", aetiology: "differential", risk_factors: "differential", diagnosis: "investigation", workup: "investigation", classification: "severity", presentation: "features", symptoms: "features", signs: "features", management: "treatment" };
  function compose(question, pkg, opts) {
    try {
      opts = opts || {};
      var resolveQ = opts.concept || question;                      // prefer the semantic router's CANONICAL concept for resolution
      if (!resolveQ) return null;
      if (!opts.intent && isComplex(question)) return null;         // reasoning → Gemini (router-supplied intent bypasses this)
      // The cards hold no fluid rates: "dengue warning signs fluid plan" got the red-flags card (iPhone 2026-12-24). The protocol page answers it.
      if (FLUID_Q.test(norm(question || ""))) return null;
      // A BARE presentation ("fever", "chest pain") -> the symptom first-approach BEFORE the disease KB,
      // else "fever" resolves to a narrow entity (PUO) instead of the general approach a doctor wants.
      // Specific queries ("pyrexia of unknown origin", "dengue fever") are not exact aliases -> fall to KB.
      try {
        var _sxE = (G.MAIK_SYMPTOMS && G.MAIK_SYMPTOMS.compose) ? G.MAIK_SYMPTOMS.compose(resolveQ, true) : null;
        if (_sxE) return { text: _sxE.text, confidence: 0.7, intent: "symptom", mode: "kb-symptom", disease: _sxE.name, evidence: "StewardMD symptom guide (educational — verify)" };
      } catch (e) {}
      var t = resolveTarget(resolveQ, pkg);
      if (!t) {
        // KB-miss: last-chance contained-keyword symptom match before deferring to Gemini/web.
        try {
          var _sx = (G.MAIK_SYMPTOMS && G.MAIK_SYMPTOMS.compose) ? G.MAIK_SYMPTOMS.compose(resolveQ) : null;
          if (_sx) return { text: _sx.text, confidence: 0.7, intent: "symptom", mode: "kb-symptom", disease: _sx.name, evidence: "StewardMD symptom guide (educational — verify)" };
        } catch (e) {}
        return null;
      }
      if (!t.E) t.E = {};                                           // enrichment-absent (e.g. DX_MGMT-only toxicology) → composers stay null-safe
      if (!t.confident) return null;                                // ASSUME / weak → Gemini (it can caveat)
      var intent = opts.intent ? (INTENT_ALIAS[opts.intent] || opts.intent) : classifyIntent(question || resolveQ);
      if (!COMPOSERS[intent]) { if (opts.intent) return null; intent = "definition"; }   // router intent the KB doesn't cover → Gemini
      var composer = COMPOSERS[intent] || composeDefinition;
      var res = composer(t, question || resolveQ);
      if (!res || !res.ok || !res.text) return null;                // KB lacks the field → Gemini
      // confidence calibrated to HOW the disease resolved (the >85% KB gate keys off this):
      //   exact name match 0.95 · canonical (term+qualifier) 0.90 · engine-grounded 0.85 · fuzzy/assume <0.85 (defer)
      var conf = ({ exact: 0.95, canonical: 0.90, fuzzy: 0.87, grounding: 0.85, assume: 0.60, fallback: 0.55 })[t.match] || 0.80;
      if ((intent === "treatment" || intent === "dose") && t.T && t.T.default) conf = Math.min(0.97, conf + 0.02);
      var text = res.text + refineLine(t, intent);
      return { text: text, confidence: conf, intent: intent, mode: "kb-instant", disease: t.name, evidence: citeSrc(t) };
    } catch (e) { return null; }
  }

  // ---- Clinical Dialogue Manager -------------------------------------------
  // Detect an UNDERSPECIFIED broad concept (a term that is the shared head-noun of >=2 answerable KB
  // subtypes, e.g. "meningitis" -> bacterial/viral/tuberculous) and, instead of arbitrarily answering one
  // subtype, prefer a general/umbrella overview (+ subtype chips) or ask ONE clarification. Ontology-
  // driven — learns broadness from the KB name index, no hardcoded disease list. Deterministic, offline.
  function _cdmNorm(s) { return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[()]/g, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim(); }
  var _CDM_NONSUB = { and: 1, or: 1, due: 1, with: 1, the: 1, of: 1, for: 1, a: 1, an: 1, complications: 1, management: 1, paediatric: 1, pediatric: 1, neonatal: 1, acquired: 1, familial: 1, hereditary: 1, primary: 1, secondary: 1, related: 1, associated: 1, induced: 1, disorder: 1, disorders: 1, "in": 1, post: 1, pre: 1 };
  var _CDM_GENERIC = { mellitus: 1, disease: 1, infection: 1, syndrome: 1, disorder: 1 };
  function _cdmBareTerm(q) {
    var n = _cdmNorm(q);
    n = n.replace(/^(what is|whats|define|definition of|overview of|tell me about|explain|about|treatment of|management of|causes of|features of|symptoms of|investigations? for|workup of|prognosis of)\s+/, "");
    n = n.replace(/\s+\b(treatment|management|mgmt|rx|tx|dose|dosing|workup|investigations?|ix|features|symptoms|prognosis|overview|causes|ddx|differential)\b\s*$/g, "");
    return n.trim();
  }
  function _cdmAnswerable(id, e) { var DX = G.DX_MGMT || {}; if (DX[id]) return true; var m = e && e.management; return !!(m && (Array.isArray(m) ? m.length : Object.keys(m).length)); }
  // Chip source is BROADER than "answerable": any subtype the KB has real content for (so "Viral
  // Meningitis" appears even without a management brief). Detection stays on _cdmAnswerable (no new FP).
  function _cdmHasContent(id, e) { if (_cdmAnswerable(id, e)) return true; var KR = (G.KB_RAG && G.KB_RAG.treatments) || {}; if (KR[id]) return true; return !!(e && (e.pathophysiology || (e.clinicalPearls && e.clinicalPearls.length) || (e.additionalDifferentials && e.additionalDifferentials.length) || e.severityClassification)); }
  // Clean chip label = the distinguishing qualifier only. Drop redundant parenthetical abbreviations
  // ("Acute Myeloid Leukaemia (AML)" -> "Acute Myeloid"), the shared term, leftover generic completions
  // and connectives, cap length, capitalise. Generic — works for every disease name.
  function _cdmLabel(name, term) {
    var re = new RegExp("\\b" + term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "ig");
    var q = String(name || "")
      .replace(/\([^)]*\)/g, " ")                                                                // drop parenthetical (usually a redundant abbrev)
      .replace(re, " ")                                                                          // drop the shared term
      .replace(/\b(mellitus|syndromes?|disease[s]?|infections?|disorders?|and|with|including|due|for|the|of)\b/ig, " ")
      .replace(/\s+/g, " ").replace(/^[\s,\-:;]+|[\s,\-:;]+$/g, "").trim();
    var w = q.split(" ").filter(Boolean); if (w.length > 4) q = w.slice(0, 4).join(" ");         // keep chips short
    if (!q) q = String(name || "").replace(/\([^)]*\)/g, " ").trim();                            // fallback if fully stripped
    return q.charAt(0).toUpperCase() + q.slice(1);
  }
  // Build the drill-down / clarification chip list from content-bearing subtype entries (cleaned, deduped).
  function _cdmChips(term, re, umbrellaId) {
    var KE = (G.KB_ENRICHMENT && G.KB_ENRICHMENT.byId) || {}, out = [], seen = {};
    Object.keys(KE).forEach(function (id) {
      if (id === umbrellaId) return;
      var e = KE[id]; if (/:/.test(e.name || "")) return;                                       // skip KB sub-pages ("Diabetes Mellitus: Complications")
      var nm = _cdmNorm(e.name || id.replace(/_/g, " "));
      if (nm === term || !re.test(nm) || !_cdmHasContent(id, e)) return;
      var extra = nm.replace(re, " ").trim().split(" ").filter(Boolean);
      if (!extra.length || _CDM_NONSUB[extra[0]] || (extra.length === 1 && _CDM_GENERIC[extra[0]])) return;
      var label = _cdmLabel(e.name || id.replace(/_/g, " "), term); var key = _cdmNorm(label);
      if (!key || seen[key]) return; seen[key] = 1;
      out.push({ id: id, name: e.name || id.replace(/_/g, " "), label: label, ans: _cdmAnswerable(id, e) });
    });
    out.sort(function (a, b) { return (b.ans - a.ans) || (a.label.length - b.label.length); });   // answerable first, then shortest
    return out.slice(0, 6);
  }
  function clinicalDialogue(question) {
    try {
      var term = _cdmBareTerm(question);
      if (!term || term.length < 4 || term.split(" ").length > 2) return null;                 // not a bare single/two-word concept
      var KE = (G.KB_ENRICHMENT && G.KB_ENRICHMENT.byId) || {};
      var re = new RegExp("(^|\\s)" + term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(\\s|$)");
      var quals = {}, subs = [], umbrellaId = null, umbrellaName = null;
      Object.keys(KE).forEach(function (id) {
        var e = KE[id]; var nm = _cdmNorm(e.name || id.replace(/_/g, " "));
        if (nm === term) { if (!umbrellaId) { umbrellaId = id; umbrellaName = e.name || term; } return; }   // exact bare-term entry = umbrella
        if (!re.test(nm) || !_cdmAnswerable(id, e)) return;
        var extra = nm.replace(re, " ").trim().split(" ").filter(Boolean);
        if (!extra.length) return;
        var q0 = extra[0];
        if (_CDM_NONSUB[q0]) return;                                                            // connective/meta qualifier — not a subtype
        if (extra.length === 1 && _CDM_GENERIC[q0]) { if (!umbrellaId) { umbrellaId = id; umbrellaName = e.name; } return; }   // "diabetes mellitus" = umbrella
        if (!quals[q0]) { quals[q0] = 1; subs.push({ id: id, name: e.name || id.replace(/_/g, " ") }); }
      });
      if (subs.length < 2) return null;                                                         // <2 distinct subtypes → not broad
      if (!umbrellaId) {                                                                        // umbrella fallback: bare/"acute" term entry w/ aliases spanning >=2 subtypes
        Object.keys(KE).some(function (id) {
          var e = KE[id]; var nm = _cdmNorm(e.name || id);
          if (nm !== term && nm !== "acute " + term) return false;
          if ((e.aliases || []).map(_cdmNorm).filter(function (a) { return re.test(a); }).length >= 2) { umbrellaId = id; umbrellaName = e.name; return true; }
          return false;
        });
      }
      var subtypes = _cdmChips(term, re, umbrellaId);
      if (subtypes.length < 2) return null;                                                     // need >=2 distinct labelled subtypes to offer
      // OVERVIEW only when a genuine UMBRELLA entry exists (bare term / term+generic completion / an
      // "acute <term>" entry whose aliases span the subtypes). A loose lexical resolve would pick a
      // SUBTYPE as the "overview" (anaemia -> "Anaemia of chronic disease"), so we do NOT fall back to it:
      // no safe general answer → ASK (the single interrupting path).
      if (umbrellaId) {
        var upkg = { question: umbrellaName || term, grounding: [{ diseaseId: umbrellaId, name: umbrellaName || umbrellaId }], topicMatch: { matched: true, mode: "confident" } };
        var kb = compose(umbrellaName || term, upkg, {});
        if (kb && kb.text) { kb.text = term.charAt(0).toUpperCase() + term.slice(1) + " spans several types; a general overview is below, tap a type to narrow.\n\n" + kb.text; return { mode: "overview", term: term, kb: kb, pkg: upkg, subtypes: subtypes, broad: true }; }
      }
      return { mode: "ask", term: term, subtypes: subtypes, broad: true };
    } catch (e) { return null; }
  }

  // Scope-firewall widening helper (browser): is `term` a KNOWN disease/concept by EXACT or CANONICAL
  // name match? Abbreviations expanded + leading/trailing clinical modifiers stripped by diseasePhrase.
  // Deliberately NO fuzzy/substring tier — the intent firewall must not re-open the "write"->"Writer's
  // cramp" leak. Bare 2-letter abbreviations (ms/pe/ra) are excluded (handled by never-guess, not scope).
  function isKnownConcept(term) {
    try {
      var t = String(term == null ? "" : term).toLowerCase().replace(/[?.!,]+$/g, "").trim();
      if (!t || t.length < 3) return false;
      var b = bestNameMatch(t);
      return !!(b && (b.kind === "exact" || b.kind === "canonical"));
    } catch (e) { return false; }
  }

  /* Knowledge pages an umbrella disease term covers (Edge "pneumonia" card, 2026-10-04): every KB
   * enrichment entry whose name, without a bracketed note, IS the term or ENDS with it as whole words
   * ("Hospital Acquired Pneumonia", "Pneumocystis Pneumonia (PCP)"). The head noun must match, so
   * "fever" would not list "Fever with rash" via a middle word. Same-name duplicates ("Ventilator
   * Associated Pneumonia" / "Ventilator-associated pneumonia") collapse to one. Order: pages with a
   * treatment bundle or management brief first, then the shorter (more general) names.
   * Returns [] for a qualifier-only term ("syndrome", "disease") or one shorter than 4 letters. */
  function kbPages(term) {
    var t = medNorm(String(term || "")).replace(/-/g, " ").replace(/\s+/g, " ").trim();
    if (t.length < 4 || MATCH_QUAL[t] || MATCH_QUAL[t.replace(/s$/, "")] || /^infections?$/.test(t)) return [];
    var s = stores(), by = (s.KE && s.KE.byId) || {}, seen = {}, out = [];
    Object.keys(by).forEach(function (id) {
      var e = by[id], nm = medNorm(String((e && e.name) || id.replace(/_/g, " ")).replace(/\s*\([^)]*\)\s*/g, " ")).replace(/-/g, " ").replace(/\s+/g, " ").trim();
      if (!(nm === t || (nm.length > t.length && nm.slice(-(t.length + 1)) === " " + t))) return;
      if (seen[nm]) return; seen[nm] = 1;
      var rich = (s.KR[id] || s.DX[id]) ? 0 : 1;
      out.push({ id: id, name: (e && e.name) || cap(id.replace(/_/g, " ")), _r: rich, _w: nm.split(" ").length });
    });
    out.sort(function (a, b) { return (a._r - b._r) || (a._w - b._w) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); });
    return out.map(function (x) { return { id: x.id, name: x.name }; });
  }

  /* The words of every Knowledge page name and alias ({ word: 1 }), for the Edge spelling fix
   * (edge-router.js spell: "pneumoniacns" -> "pneumonia"). Built once the KB stores are loaded. */
  var _vocab = null;
  function vocab() {
    if (_vocab) return _vocab;
    var v = {}, idx = buildNameIndex();
    idx.forEach(function (e) { e.key.split(/[^a-z0-9]+/).forEach(function (w) { if (w.length >= 4) v[w] = 1; }); });
    Object.keys(MAIK_ALIAS).forEach(function (k) { (k + " " + MAIK_ALIAS[k]).toLowerCase().split(/[^a-z0-9]+/).forEach(function (w) { if (w.length >= 4) v[w] = 1; }); });
    if (idx.length) _vocab = v;   // not cached while the stores are still empty
    return v;
  }

  var API = {
    compose: compose,
    kbPages: kbPages,
    vocab: vocab,
    clinicalDialogue: clinicalDialogue,
    classifyIntent: classifyIntent,
    isComplex: isComplex,
    expandAbbrev: expandAbbrev,
    resolveTarget: resolveTarget,
    isKnownConcept: isKnownConcept,
    _matchTrusted: matchTrusted,
    _diseasePhrase: diseasePhrase,
    _alias: MAIK_ALIAS,
    _doseSafetyNote: doseSafetyNote,
    _version: "v2.0"
  };
  if (typeof module !== "undefined" && module.exports) module.exports = API;   // node tests
  G.MaiKKB = API;
})();
