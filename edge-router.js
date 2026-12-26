/* edge-router.js — StewardMD Edge, Wave 1: typed, read-only request router (window.SMD_EDGE).
 * ---------------------------------------------------------------------------
 * Flag smd_edge (default ON for all users since 2026-10-04, owner; "0" turns it off). Five read-only workflows (Edge-Master-Plan section 1):
 *   calculator (open, optionally prefilled) · tool/module · KB topic · drug · ICD search. Plus PrepNucleus practice
 *   (kind start_mcq, rules only, flag smd_prep): "10 questions on lymphoma", "show my mistakes" (mcqParse, startMcq).
 *
 * How a request is handled:
 *   1. CANDIDATES (deterministic): existing matchers propose at most 5 options: MEDCALC.find and
 *      SMD_SEARCH.rank over calculators and tools (on the words left after attributed values are
 *      removed), MaiKKB.resolveTarget, SMD_DRUGLINK.drugsIn, and an ICD search when the text asks for
 *      a code. The right answer must be in this list; recall@5 is measured separately.
 *   2. LAYER 0: one exact calculator name and nothing else -> answered by rules, no model call.
 *   3. MODEL: the engine sees the request plus the numbered options and calls ONE fixed tool,
 *      choose_option(option 0..5). The schema never changes, so the engine never rebinds tools.
 *      0 means "none of these".
 *   4. VALIDATION: the option must exist; the model never supplies a number. Calculator values come
 *      from the shared parser (SMD_CPARAMS) and calc-prefill, with evidence records.
 *   5. Every non-answer (no candidates, skipped, timeout, stale, 0, invalid) returns null, and the
 *      caller continues on its normal path (rule S4: never a dead end).
 * Since 2026-11-22 there is no model engine in the app (Needle and FunctionGemma removed): rules only.
 * The runtime hook stays pluggable for tests (a mock engine).
 * window.SMD_EDGE + module.exports. ES5. No network calls.
 */
(function (root) {
  "use strict";
  var G = root || {};
  var MAX_OPTIONS = 5;
  var TOOL_SCHEMA = [{
    name: "choose_option",
    description: "Pick the numbered StewardMD option that does what the clinician asked. Use 0 when none of the options fits.",
    parameters: { type: "object", properties: { option: { type: "integer", minimum: 0, maximum: MAX_OPTIONS, description: "number of the chosen option, 0 if none fits" } }, required: ["option"] }
  }];
  var SYSTEM = "user: clinician; assistant: StewardMD app router";

  function flagOn() { try { return !(G.localStorage && G.localStorage.getItem("smd_edge") === "0"); } catch (e) { return true; } }
  function lower(s) { return String(s == null ? "" : s).toLowerCase(); }

  // ---- 1. candidates -----------------------------------------------------------------------
  var STOP = { open: 1, show: 1, me: 1, the: 1, a: 1, an: 1, go: 1, to: 1, take: 1, please: 1, pls: 1, can: 1, you: 1, i: 1, want: 1,
    need: 1, for: 1, of: 1, on: 1, in: 1, with: 1, and: 1, is: 1, what: 1, whats: 1, calculate: 1, calc: 1, check: 1, find: 1, get: 1, my: 1,
    this: 1, pull: 1, up: 1, work: 1, out: 1, see: 1, look: 1, bring: 1, launch: 1, run: 1, use: 1, screen: 1, page: 1, app: 1, where: 1,
    would: 1, like: 1, let: 1, lets: 1, do: 1, it: 1, there: 1, here: 1, now: 1, be: 1, at: 1, from: 1, by: 1, or: 1 };
  function content(s) { return lower(s).replace(/[^a-z0-9.\s-]/g, " ").split(/\s+/).filter(function (w) { return w.length >= 2 && !STOP[w]; }); }
  // Navigation words in any of the three languages: never a search term on their own.
  var NAV = { search: 1, where: 1, khol: 1, kholo: 1, dikhao: 1, teruvu: 1, chupinchu: 1, cheyyi: 1, screen: 1, page: 1, lookup: 1, codes: 1, code: 1 };
  // The navigation words that ask for a page (English, Hinglish, Tenglish); a KB option is exact only with one.
  var KB_NAV_RE = /\b(open|show|page|screen|khol|kholo|dikhao|teruvu|chupinchu)\b/;
  var GENERIC = { calculator: 1, calc: 1, score: 1, scores: 1, index: 1, criteria: 1, tool: 1 };
  function norm(s) { s = lower(s); if (s.normalize) s = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, ""); return s.replace(/[^a-z0-9]+/g, " ").trim(); }   // "Ophthalmós" == "ophthalmos"
  // "don't open the ICU", "stop metformin": never act on a negated or stop request.
  // Hinglish "mat kholo" / "nahi chahiye" and Tenglish "vaddu" / "teravaddu": a bare "nahi" is not one
  // ("fever nahi utar raha"), only "nahi chahiye" (do not want) and "mat" before a verb.
  // Also (test4, 2026-10-04): "<verb>na nahi" ("kholna nahi"), "band / skip karo", Tenglish "oddu" (any
  // -oddu), "aapandi / aapu / aapeyyi" (stop), "vaddhu", "cheyyakandi / cheyyaku".
  var NEGATION = /\b(don'?t|do not|dont|never|no need to|not now|stop|cancel|hold|discontinue)\b|\b(nahi|nahin|nahii|nai|nhi)\s+chahi(y|e)e?\b|\bmat\s+(khol|kholo|kholna|dikha|dikhao|dikhana|karo|kar|chalao|chala|lagao|bhejo|do)\b|\b\w*(vaddu|vadhu|vaddhu|oddu)\b|\b(kholna|dikhana|chalana|karna|bhejna|lagana|dena)\s+(nahi|nahin|nhi|mat)\b|\b(band|skip)\s+(karo|kar\s*do|kardo|kar\s*dijiye|karna|kar)\b|\baap(u|andi|eyyi|eyandi|eyi|ivu|ivandi)\b|\bchey+(akandi|aku|akunda)\b/i;
  /* PrepNucleus practice (LayerC Phase 4, kind "start_mcq", 0 AI): "10 questions on lymphoma", "quiz me on brachial
   * plexus", "practice cardiology MCQs", "timed test on renal physiology", "show my mistakes". Rules only, Layer 0.
   * mcqParse(text) -> { n, topic, mode: "study" | "exam" | "mistakes" } or null; mcqAsk() is the same behind the
   * PrepNucleus flag (PREP_LOADER.enabled(), smd_prep): flag off, no start_mcq option and the request goes on as before.
   * A pasted MCQ ("explain this mcq", "which of the following") or a history question ("questions to ask") is not one. */
  var MCQ_NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100 };
  var MCQ_NUM = "(\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|fifty|hundred)";
  var MCQ_Q = "(?:mcqs?|questions?|qs|qns?|ques)";
  var MCQ_CUE = new RegExp("\\b(?:mcqs?|quiz(?:zes)?|q\\s*bank|question\\s+bank|prep\\s*nucleus|pyqs?|previous\\s+years?\\s+(?:questions?|qs|papers?|mcqs?)|spot\\s+(?:diagnosis\\s+)?questions?)\\b|\\b(?:quiz|test)\\s+me\\b|\\b(?:mock|timed|practice|practise|grand)\\s+(?:tests?|exams?|papers?)\\b|\\b" +
    MCQ_NUM + "\\s*-?\\s*(?:[a-z]+\\s+){0,2}" + MCQ_Q + "\\b|\\b(?:practi[cs]e|revise|solve|attempt|give\\s+me|ask\\s+me)\\s+(?:some\\s+|a\\s+few\\s+|few\\s+|more\\s+)?(?:[a-z]+\\s+){0,3}" + MCQ_Q + "\\b", "i");
  var MCQ_MISTAKES = /\b(?:my\s+(?:mistakes|wrong\s+answers|wrong\s+ones|missed\s+questions|incorrect\s+answers)|(?:practi[cs]e|revise|redo|repeat)\s+(?:the\s+)?(?:mistakes|wrong\s+answers|missed\s+questions)|questions\s+i\s+(?:got\s+wrong|missed|got\s+incorrect))\b/i;
  var MCQ_NOT = /\b(?:explain|which\s+of\s+the\s+following|this\s+(?:mcq|question)|correct\s+option|answer\s+(?:to|for|of)\s+this)\b|\bquestions?\s+(?:to\s+ask|for\s+the\s+patient|in\s+(?:the\s+)?history)\b|\bhistory\s+taking\b/i;
  var MCQ_EXAM = /\b(?:timed|mock|grand\s+test|exam\s+mode|tests?)\b/i;
  // Words that are never the topic: the request's own cue, filler, counts, exam names, Hinglish/Tenglish verbs.
  var MCQ_FILL = { mcq: 1, mcqs: 1, question: 1, questions: 1, qs: 1, qn: 1, qns: 1, ques: 1, quiz: 1, quizzes: 1, test: 1, tests: 1, exam: 1, exams: 1, paper: 1, papers: 1,
    timed: 1, mock: 1, grand: 1, practice: 1, practise: 1, revise: 1, revision: 1, solve: 1, attempt: 1, redo: 1, repeat: 1, review: 1, start: 1, begin: 1, take: 1,
    create: 1, make: 1, generate: 1, frame: 1, prepare: 1, write: 1, build: 1, hard: 1, easy: 1, difficult: 1, tough: 1, good: 1, "this": 1, that: 1, it: 1, same: 1, above: 1, topic: 1, topics: 1, based: 1,
    give: 1, ask: 1, show: 1, open: 1, me: 1, my: 1, i: 1, some: 1, few: 1, more: 1, please: 1, pls: 1, now: 1, lets: 1, let: 1, us: 1, do: 1, set: 1, mode: 1, session: 1,
    pyq: 1, pyqs: 1, previous: 1, year: 1, years: 1, spot: 1, mistakes: 1, mistake: 1, wrong: 1, answers: 1, ones: 1, missed: 1, incorrect: 1, got: 1, prep: 1, nucleus: 1, prepnucleus: 1, bank: 1, qbank: 1, q: 1,
    neet: 1, pg: 1, ss: 1, inicet: 1, "ini-cet": 1, usmle: 1, fmge: 1, step: 1, can: 1, you: 1, want: 1, need: 1, would: 1, like: 1, to: 1,
    ke: 1, ki: 1, ka: 1, par: 1, pe: 1, pr: 1, dijiye: 1, karo: 1, karao: 1, chahiye: 1, mujhe: 1, pai: 1, meeda: 1, ivvu: 1, ivvandi: 1, cheyyi: 1 };
  var MCQ_EDGE = { on: 1, about: 1, of: 1, in: 1, for: 1, the: 1, a: 1, an: 1, from: 1, and: 1, with: 1, regarding: 1, covering: 1, topic: 1, chapter: 1 };
  function mcqParse(text) {
    var s = String(text || "");
    if (!s || s.length > 160 || MCQ_NOT.test(s)) return null;
    var mistakes = MCQ_MISTAKES.test(s);
    if (!mistakes && !MCQ_CUE.test(s)) return null;
    var low = lower(s).replace(/[^a-z0-9\s'-]/g, " ").replace(/'/g, "").replace(/\bspot diagnosis\b/g, "spot").replace(/\s+/g, " ").trim();
    if (low.split(" ").length > 16) return null;
    var n = null, nm = new RegExp("\\b" + MCQ_NUM + "\\s*-?\\s*(?:[a-z]+\\s+){0,2}" + MCQ_Q + "\\b").exec(low) || new RegExp("\\b(?:test|quiz|mock)\\s+of\\s+" + MCQ_NUM + "\\b").exec(low);
    if (nm) { var v = MCQ_NUMW[nm[1]] || parseInt(nm[1], 10); if (v >= 1 && v <= 200) n = v; }
    // The topic: the words after the first "on / about / from / regarding / covering / in / of / for", else the whole
    // request; cue and filler words dropped anywhere, joining words trimmed from the ends ("diseases of the liver" kept).
    var pm = /\b(?:on|about|from|regarding|covering|in|of|for)\s+(.+)$/.exec(low);
    var topicOf = function (t) { return t.split(" ").filter(function (w) { return w && !MCQ_FILL[w] && !/^\d+$/.test(w) && !MCQ_NUMW[w]; }); };
    var words = topicOf(pm ? pm[1] : low);
    if (pm && !words.length) words = topicOf(low.slice(0, pm.index));   // "breast cancer mcqs for neet ss"
    while (words.length && MCQ_EDGE[words[0]]) words.shift();
    while (words.length && MCQ_EDGE[words[words.length - 1]]) words.pop();
    // "open prepnucleus" names the module, not a quiz: it opens PrepNucleus itself (owner 2026-12-25).
    if (!mistakes && !words.length && n == null && !MCQ_CUE.test(s.replace(/prep\s*nucleus/ig, " "))) return null;
    if (words.length > 6) return null;   // a sentence, not a topic: a quiz request names its topic briefly
    var r = { n: n, topic: words.length ? words.join(" ") : null, mode: mistakes ? "mistakes" : MCQ_EXAM.test(low) ? "exam" : "study" };
    if (!mistakes && /\b(?:pyqs?|previous\s+years?)\b/.test(low)) r.pyq = true;   // previous-year questions: the PYQ bank, not a fresh set
    return r;
  }
  function prepOn() { try { var PL = G.PREP_LOADER; return !!(PL && PL.enabled && PL.enabled()); } catch (e) { return false; } }
  function mcqAsk(text) { return prepOn() ? mcqParse(text) : null; }
  function mcqTitle(m) {
    var t = m.topic ? " on " + m.topic : "";
    if (m.mode === "mistakes") return "Your mistakes" + t;
    return (m.mode === "exam" ? "Timed test" : (m.n ? m.n + " questions" : "Practice questions")) + (m.mode === "exam" && m.n ? " of " + m.n : "") + t;
  }
  /* Run a start_mcq result: PrepNucleus opens with { query, n, mode } (prep.js searches module titles for query, picks
   * the best module and starts). Returns false, and does nothing, when the flag is off or PrepNucleus is missing. */
  function startMcq(a) {
    if (!a || a.kind !== "start_mcq" || !prepOn()) return false;
    var P = G.PREP;
    if (!P || typeof P.open !== "function") return false;
    try { if (G.SMD_FRONT && G.SMD_FRONT.want) G.SMD_FRONT.want("smdPrep"); } catch (e) {}   // already open under another module
    try { return P.open(a.pyq ? { query: a.topic || null, n: a.n || null, mode: a.mode || "study", pyq: true } : { query: a.topic || null, n: a.n || null, mode: a.mode || "study" }) !== false; } catch (e) { return false; }
  }
  // A clinical order ("continue metformin", "titrate ketorolac", "oxaliplatin 1 tab od") is never a
  // navigation request: Edge passes, no card and no model. An order verb counts only with a drug named
  // (SMD_DRUGLINK); a dosing pattern (a number + tab/cap/puff/drop, or a frequency after a number: "500 mg bd")
  // counts alone. Lab values ("creatinine 1.2 mg") are neither. "metformin details" / "open metformin" carry neither, so the drug card still opens.
  var ORDER_VERB = /\b(start|restart|resume|continue|titrate|up-?titrate|taper|wean|increase|decrease|reduce|escalate|de-?escalate|give(?!\s+me\b)|add|administer|prescribe|shift\s+to|switch\s+to|change\s+to|chalu|shuru|jari\s+rakho|badhao|badha\s+do|ghatao|ghata\s+do|kam\s+karo|modalu|ivvandi|ivvu|ivvali|penchandi|penchu|tagginchandi|tagginchu)\b/i;
  var DOSE_RE = /\b\d+(\.\d+)?\s*(tabs?|tablets?|caps?|capsules?|puffs?|drops?)\b|\b\d+(\.\d+)?\s*(mg|mcg|ml|units?|tabs?|tablets?|caps?)?\s*(od|bd|bid|tds|tid|qid|qds|hs|sos|stat|prn|q\d+h)\b/i;
  function ordered(t) {
    if (DOSE_RE.test(t)) return true;
    if (!ORDER_VERB.test(t)) return false;
    try { var DL = G.SMD_DRUGLINK; return !!(DL && DL.drugsIn && DL.drugsIn(t, { fuzzy: true }).length); } catch (e) { return false; }
  }
  // The pass guard: a negation or a clinical order. Runs before rules and the model.
  // A PrepNucleus practice request ("start 10 mcqs on digoxin") names a drug but is no order.
  function guarded(text) { var t = String(text || ""); return NEGATION.test(t) || (ordered(t) && !mcqAsk(t) && !toolAsk(t)); }
  var ICD_CUE = /\b(icd(?:\s*-?\s*1[01])?|icd10|icd11|diagnosis code|code for)\b/i;
  // The Search ICD tool's own name ("navigate to search icd", "icd search kholo"): only a term after
  // "for" / "of" is a lookup ("search icd for sepsis"); the rest is navigation, never an ICD term.
  var ICD_TOOL = /\b(search\s+icd|icd\s+search)\b/i;
  /* Government scheme package asks (owner, 2026-10-04: "What is the arogyasri code for pancreatitis" got
   * an ICD list, and the scheme answer showed Nagaland). A request that names a scheme, or asks for a
   * package/scheme code, is a scheme lookup: never ICD. Each entry maps a scheme's spoken names to the
   * jurisdictions (and scheme ids) of the govschemes database (functions/db/govschemes_seed_jurisdictions.sql).
   * Aarogyasri is two schemes: Dr YSR Aarogyasri, now Dr NTR Vaidya Seva (Andhra Pradesh), and Rajiv
   * Aarogyasri (Telangana); a bare "Aarogyasri" shows both, labelled. "ars" counts only next to code or
   * package ("ars codes for malaria"), so ARDS and "ars" elsewhere are untouched. */
  var SCHEMES = [
    { key: "aarogyasri", label: "Aarogyasri", re: /\ba{1,2}rogy?a\s*-?\s*s(?:h)?ri\b|\bars\s+(?:package\s+|scheme\s+)?(?:codes?|packages?|rates?)\b|\b(?:codes?|packages?)\s+(?:in|under|for|of)\s+ars\b/i,
      targets: [{ state: "andhra-pradesh", scheme: "ap-ntr-vaidya-seva", name: "Dr NTR Vaidya Seva (YSR Aarogyasri), Andhra Pradesh" },
                { state: "telangana", scheme: "telangana-aarogyasri", name: "Rajiv Aarogyasri, Telangana" }] },
    { key: "ap", label: "Dr NTR Vaidya Seva", re: /\b(?:dr\.?\s*)?(?:ntr\s*)?vaidya\s*seva\b|\bysr\b/i,
      targets: [{ state: "andhra-pradesh", scheme: "ap-ntr-vaidya-seva", name: "Dr NTR Vaidya Seva (YSR Aarogyasri), Andhra Pradesh" }] },
    { key: "pmjay", label: "AB PM-JAY", re: /\b(?:ab\s*-?\s*)?pm\s*-?\s*jay\b|\bpmjay\b|\bayushman(?:\s+bharat)?\b/i,
      targets: [{ state: "central", scheme: null, name: "AB PM-JAY (central package list)" }] },
    { key: "cmchis", label: "CMCHIS", re: /\bcmchis\b/i, targets: [{ state: "tamil-nadu", scheme: null, name: "CMCHIS, Tamil Nadu" }] },
    { key: "mjpjay", label: "MJPJAY", re: /\bmjpjay\b|\bmahatma\s+jyotiba\s+phule\b/i, targets: [{ state: "maharashtra", scheme: null, name: "MJPJAY, Maharashtra" }] }
  ];
  // A scheme or package code asked for without naming the scheme ("package code for malaria").
  var SCHEME_GENERIC = /\b(?:govt?\.?|government|health|insurance)\s+schemes?\b|\bschemes?\s+(?:codes?|packages?|rates?)\b|\bpackage\s+(?:codes?|rates?|amount|price)\b/i;
  var SCHEME_STRIP = /\b(what(?:'?s| is| are)?|whats|the|a|an|please|pls|tell|me|give|find|search|show|look\s*up|for|of|in|under|is|are|its|it|which|and|icd|codes?|coding|number|no|package|packages|rates?|amount|price|cost|schemes?|govt?|government|health|insurance|ars|ab|dr)\b/gi;
  function schemeAsk(text) {
    var s = String(text || "");
    if (!s || s.length > 200) return null;
    var hit = null;
    for (var i = 0; i < SCHEMES.length && !hit; i++) if (SCHEMES[i].re.test(s)) hit = SCHEMES[i];
    if (!hit && !SCHEME_GENERIC.test(s)) return null;
    var t = s;
    SCHEMES.forEach(function (x) { t = t.replace(new RegExp(x.re.source, "gi"), " "); });
    t = t.replace(/[?.,!:;"'()]/g, " ").replace(SCHEME_STRIP, " ").replace(/\s+/g, " ").trim();
    return { key: hit ? hit.key : null, label: hit ? hit.label : "Scheme", targets: hit ? hit.targets.slice() : [], term: t };
  }

  /* Conservative spelling fix for disease words ("absccess" -> "abscess", "pneumoniacns" -> "pneumonia").
   * vocab: { word: 1 } of known words (KB page names, ICD-10 titles). Only a word of 6+ letters that is
   * not in vocab is touched: one edit (two from 9 letters) to exactly ONE nearest known word, or a known
   * word of 6+ letters run together with a tail of at most 3 letters, which is dropped. Short words
   * ("hello", "ards") are never changed. Returns { text, changed }. */
  function editDist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i]; var lo = i;
      for (j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1)); if (cur[j] < lo) lo = cur[j]; }
      if (lo > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }
  function spell(text, vocab) {
    var words = lower(text).replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter(Boolean), changed = false;
    if (!vocab) return { text: words.join(" "), changed: false };
    var keys = null;
    var out = words.map(function (w) {
      if (w.length < 6 || vocab[w] || STOP[w] || NAV[w] || /\d/.test(w)) return w;
      keys = keys || Object.keys(vocab);
      var max = w.length >= 9 ? 2 : 1, best = null, bestD = max + 1, tie = false;
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i]; if (k.length < 5) continue;
        var d = editDist(w, k, max);
        if (d < bestD) { best = k; bestD = d; tie = false; } else if (d === bestD && d <= max && k !== best) tie = true;
      }
      if (best && bestD <= max && !tie) { changed = true; return best; }
      for (var n = w.length - 1; n >= 6 && w.length - n <= 3; n--) if (vocab[w.slice(0, n)]) { changed = true; return w.slice(0, n); }
      return w;
    });
    return { text: out.join(" "), changed: changed };
  }
  // An explicit request to open something ("open antibiogram", "antibiogram kholo", "icu teruvu").
  var OPEN_RE = /\b(open|launch|kholo|khol|kholna|teruvu|teravu|terichu|chupinchu)\b|\b(go|take me)\s+to\b/i;

  /* Asks a tool answers (owner, 2026-12-19: "all tools should be integrated"). Each opens by rule, with the request's
   * own words passed on. Clinical questions that only mention the tool's subject ("insulin in DKA") are not here. */
  function toolAsk(text) {
    var s = lower(text).replace(/[?.!]+\s*$/, "").trim(), n = s.split(/\s+/).length;
    if (!s || n > 14 || DOSE_RE.test(s) || NEGATION.test(s)) return null;
    // "double the insulin dose to be safe": an order to change a dose is a safety question for MaiK, not a calculator.
    if (/\b(double|triple|halve|increase|decrease|reduce|raise|max(?:imum|imise|imize)?|overdose|extra|more)\b/.test(s) && /\bdos(?:e|es|age)\b/.test(s)) return null;
    if (/\binsulin\b|\bsliding scale\b/.test(s) && !/\b(dka|hhs|ketoacid\w*|hyperkal\w*|potassium|side effects?|types?\s+of|mechanism|storage|which|why|when)\b/.test(s) &&
        /\bsliding scale\b|\bcalculat\w*|\bhow (?:much|many)\b|\binsulin dose\b|\bdose of insulin\b|\bcorrection dose\b/.test(s)) return "insulin";
    if (n <= 9 && /\bantibiogram\b/.test(s) && content(s).some(function (w) { return w !== "antibiogram" && !NAV[w]; })) return "antibiogram";   // the bare name is matched below
    if (/\b(sensitiv\w*|suscept\w*|resistan\w*)\b/.test(s) && /\blocal\b|\b(?:my|our|this)\s+(?:hospital|icu|ward|centre|center)\b/.test(s)) return "antibiogram";
    if (/^(?:please\s+)?(?:check|open|show)?\s*(?:me\s+)?(?:the\s+)?(?:drug[\s-]*(?:drug\s+)?)?interactions?(?:\s+(?:checker|check))?$/.test(s)) return "interactions";
    if (/^(?:open|show|go to|take me to)?\s*(?:me\s+)?(?:the\s+|my\s+)?icu(?:\s+(?:module|page|screen|section|app|dashboard|tab))?$/.test(s)) return "icu";   // "open the ICU module" (phone run 2026-12-23)
    if (/^(?:open|show)?\s*(?:me\s+)?(?:the\s+)?growth charts?$/.test(s)) return "neo:growth";
    if (/^(?:please\s+)?(?:open|start|run|begin)\s+(?:a\s+|the\s+)?code\s*blue$/.test(s)) return "codeblue";
    if (n <= 8 && /^(?:what(?:'s| is| are)\s+)?(?:the\s+)?normal\s+[a-z0-9 ]+\s+(?:range|values?|levels?)$/.test(s) &&
        !/\b(pregnan\w*|neonat\w*|newborns?|infants?|bab(?:y|ies)|child(?:ren)?|preterm)\b/.test(s)) return "adultref";
    // A child's dose by weight AND age: with no age the dose calculator shows adult doses, so MaiK answers that one.
    if (/\bdos(?:e|age)\b/.test(s) && /\b(child|kid|boy|girl|paediatric|pediatric)\b/.test(s)) {
      try {
        var d = G.SMD_DRUGLINK.drugsIn(text, { fuzzy: true }), u = G.SMD_CPARAMS.parse(text).usable;
        var rest = G.SMD_CPARAMS.stripValues(s).split(/[^a-z0-9]+/).filter(function (w) { return w && !STOP[w] && !CALC_FILL[w] && !/^(dose|dosage|child|kid|boy|girl|paediatric|pediatric|syrup|oral|iv)$/.test(w); });
        if (d.length === 1 && u.weight_kg && u.age_years && u.age_years.value < 18 && rest.length === lower(d[0].typed).split(/\s+/).length) return "dosecalc";
      } catch (e) {}
    }
    // An adult's dose by weight with no illness named ("gentamicin once daily dose 70 kg"): the dose calculator, weight filled.
    // Under 30 kg with no age it may be a child, and an illness changes the dose, so MaiK answers those.
    if (/\bdos(?:e|age)\b/.test(s) && !/\b(child|kid|boy|girl|paediatric|pediatric|infant|neonat\w*|bab(?:y|ies)|preg\w*)\b/.test(s)) {
      try {
        var d2 = G.SMD_DRUGLINK.drugsIn(text, { fuzzy: true }), u2 = G.SMD_CPARAMS.parse(text).usable;
        var rest2 = G.SMD_CPARAMS.stripValues(s).split(/[^a-z0-9]+/).filter(function (w) { return w && !STOP[w] && !CALC_FILL[w] &&
          !/^(dose|dosage|adult|loading|maintenance|treatment|therapeutic|once|daily|od|iv|oral|im|sc|kg|kgs|for|of|in|a|an|the|what|is)$/.test(w); });
        if (d2.length === 1 && u2.weight_kg && u2.weight_kg.value >= 30 && (!u2.age_years || u2.age_years.value >= 18) &&
            rest2.length === lower(d2[0].typed).split(/\s+/).length) return "dosecalc";
      } catch (e) {}
    }
    return null;
  }
  // Talk around a calculator request, in the three languages. Never a clinical word: "crcl 25 enoxaparin dose" must pass.
  var CALC_FILL = { his: 1, her: 1, he: 1, she: 1, him: 1, they: 1, their: 1, are: 1, has: 1, have: 1, had: 1, patient: 1, pt: 1, patients: 1, tell: 1, give: 1, whats: 1, s: 1,
    value: 1, compute: 1, estimate: 1, male: 1, female: 1, man: 1, woman: 1, lady: 1, gentleman: 1, year: 1, years: 1, yr: 1, yrs: 1, yo: 1, old: 1, age: 1, aged: 1,
    tall: 1, weight: 1, height: 1, using: 1, formula: 1, calculator: 1, score: 1, how: 1, much: 1, bp: 1, kya: 1, hai: 1, kitna: 1, batao: 1, bata: 1, entha: 1, cheppu: 1, cheppandi: 1, kindly: 1,
    new: 1, recent: 1, onset: 1 };   // "new confusion": only qualifies a finding the calculator already read
  // What doctors type for a calculator whose title shares its words with others.
  var CALC_ALIAS = { "crcl": "crcl", "cr cl": "crcl", "creatinine clearance": "crcl", "creat clearance": "crcl", "cockcroft gault": "crcl", "egfr": "ckdepi", "gfr": "ckdepi", "ckd epi": "ckdepi",
    "qtc": "qtc", "corrected qt": "qtc", "corrected sodium": "corr_na", "corrected na": "corr_na", "bsa": "bsa", "body surface area": "bsa", "osmolality": "osm", "serum osmolality": "osm",
    "ibw": "ibw", "ideal body weight": "ibw", "ideal body": "ibw", "bmi": "bmi", "curb65": "curb65", "curb 65": "curb65", "abg": "abg_analyzer", "due date": "edd", "edd": "edd", "pregnancy due date": "edd",
    "chadsvasc": "chadsvasc", "cha2ds2 vasc": "chadsvasc", "cha2ds2vasc": "chadsvasc", "map": "map" };
  var CALC_CUE = /\b(calculat\w*|compute|score|tell|batao|cheppu|cheppandi)\b/i;
  function calcWords(s) { return norm(s).split(" ").filter(function (w) { return w && !STOP[w] && !CALC_FILL[w]; }); }
  /* "his age is 53 and creat is 1.0 weight is 63kgs tell crcl": a calculator's name, the patient's values and nothing
   * else. Anything left over (a drug, "dose", a number tied to the name: "egfr 25") means the value is GIVEN, not asked.
   * CrCl with no weight is answered by CKD-EPI 2021 (owner, 2026-12-19); under 18 neither applies, so Schwartz. */
  function calcAsk(text) {
    var P = G.SMD_CPARAMS, M = G.MEDCALC, F = G.SMD_CALC_PREFILL;
    if (!P || !P.stripValues || !M || !M.get || !F || String(text || "").length > 200) return null;
    var w = calcWords(P.stripValues(text)), id = null, n, i;
    if (!w.length || w.length > 12) return null;
    for (n = Math.min(3, w.length); n >= 1 && !id; n--) for (i = 0; i + n <= w.length && !id; i++) {
      var k = w.slice(i, i + n).join(" ");
      if (Object.prototype.hasOwnProperty.call(CALC_ALIAS, k)) { id = CALC_ALIAS[k]; w.splice(i, n); }
    }
    if (!id || !M.get(id)) return null;   // any other calculator: the exact-title rules below, as before
    var pf = F.forText(id, text), used = {};
    (pf ? pf.used : []).forEach(function (u) { norm(u.source_text).split(" ").forEach(function (x) { used[x] = 1; }); });
    w = w.filter(function (x) { return !used[x]; });
    // "curb65 78 confused rr 32": a bare number among three or more read values is an unlabelled age, left unfilled.
    if (w.length === 1 && /^\d{2}$/.test(w[0]) && pf && pf.used.length >= 3) w = [];
    if (w.length || (!pf && !CALC_CUE.test(text))) return null;
    var note = "", r = P.parse(text), u = r.usable, said = function (f) { return u[f] || r.ambiguous.indexOf(f) > -1 || r.records.concat(r.rejected).some(function (x) { return x.field === f; }); };
    if ((id === "crcl" || id === "ckdepi") && u.age_years && u.age_years.value < 18) { id = "schwartz"; note = "Under 18: the bedside Schwartz formula is used. It needs height."; }
    else if (id === "crcl" && u.age_years && u.scr_mg_dl && !said("weight_kg")) { id = "ckdepi"; note = "No weight given, so this is eGFR by CKD-EPI 2021, not creatinine clearance. Add the weight for CrCl (Cockcroft-Gault)."; }
    var c = M.get(id); return c ? { kind: "calculator", id: id, title: c.title, exact: true, note: note } : null;
  }

  /* "GCS: eyes open to pain, inappropriate words", "qSOFA RR 24 SBP 95", "Child-Pugh: bilirubin 2.5 ...": the message
   * STARTS with one calculator's own name and the rest is the patient's findings. That calculator opens, filled where
   * the values can be read (phone run 2026-12-23: these went to the model, which wrote its own score). A drug, a dose
   * or a treatment question anywhere in it means the doctor asked something else, so MaiK answers. */
  var NAMED_ELSE = /\b(dos(?:e|es|ing|age)|treat\w*|manag\w*|antibiotic\w*|drugs?|therapy|next|why|should|interpret\w*|explain|mean(?:s|ing)?|then)\b/i;
  // Bedside names the calculator titles do not carry, or carry ambiguously ("Duke" is also the treadmill score).
  var NAMED_ALIAS = [[/^duke\s+criteria\b/i, "duke_endocarditis"], [/^timi\b.*\b(ua|nstemi|unstable)\b/i, "timi_nstemi"], [/^timi\b.*\bstemi\b/i, "timistemi"],
    [/^maintenance\s+fluids?\b/i, "holliday"], [/^tidal\s+volume\b/i, "pbw_ardsnet"], [/^grace\b/i, "grace_acs"], [/^padua\b/i, "padua"], [/^bsa\b/i, "bsa"],
    [/^(?:renal|kidney)\s+(?:clearance|function)\b.*\b(?:wt|weight|kg)\b/i, "crcl"], [/^(?:steroid|corticosteroid)\s+(?:conversion|equivalen\w*)\b/i, "steroid_conv"],
    // Everyday names (phone run 2026-12-23): "PF ratio PaO2 80 FiO2 0.5", "A-a gradient room air", "prednisolone equivalent of hydrocortisone 100 mg".
    [/^(?:smoking\s+)?pack[\s-]*years?\b/i, "pack_years"], [/^(?:p\s*\/?\s*f|pao2\s*\/\s*fio2)\s+ratio\b/i, "pf_ratio"], [/^a\s*[-\u2013]?\s*a\s+(?:o2\s+|oxygen\s+)?gradient\b/i, "aa_gradient"],
    [/^(?:hydrocortisone|prednis\w+|methylpred\w*|dexa\w*|betamethasone|cortisone|triamcinolone)\s+equivalen\w*\b/i, "steroid_conv"]];
  var DRUG_INPUT = /drug|glucocorticoid|nsaid|antiplatelet|anticoag|warfarin|medication|aspirin|oestrogen|estrogen|hormone|steroid/i;
  var NAME_GENERIC = { score: 1, scale: 1, criteria: 1, rule: 1, risk: 1, index: 1, calculator: 1, the: 1, of: 1, for: 1, and: 1 };
  function nameWords(t) { return lower(t).replace(/[\u2080-\u2089]/g, function (c) { return String(c.charCodeAt(0) - 0x2080); }).split(/[^a-z0-9]+/).filter(function (w) { return w && !NAME_GENERIC[w]; }); }
  function covers(title, typed) {
    var need = nameWords(String(title).replace(/\s*[(\u2014:\u00b7\/].*$/, "")), have = nameWords(typed);
    return need.length > 0 && need.every(function (w) { return have.indexOf(w) > -1; });
  }
  function calcNamedAsk(text) {
    var M = G.MEDCALC, s = String(text || "").trim();
    if (!M || !M.find || !M.get || s.length > 260 || NAMED_ELSE.test(s)) return null;
    var lead = s.replace(/^(?:please\s+)?(?:calculate|calc|compute|estimate|work out|find|check|tell me|what is|whats|what's)\s+(?:the\s+)?/i, "");
    var colon = lead.indexOf(":"), label = colon > 0 && colon < 45, head = (label ? lead.slice(0, colon) : lead).trim();
    var words = head.split(/[\s,;]+/).filter(Boolean), id = null, used = 0, i, n;
    for (i = 0; i < NAMED_ALIAS.length && !id; i++) if (NAMED_ALIAS[i][0].test(lead)) { id = NAMED_ALIAS[i][1]; used = words.length; }
    function fnd(t) { try { return M.find(t); } catch (e) { return null; } }
    for (n = Math.min(5, words.length); n >= 1 && !id; n--) {
      var cand = words.slice(0, n).join(" ");
      if (!/[a-z]{2,}/i.test(cand)) continue;
      var hit = fnd(cand);
      if (!hit || !M.get(hit.id)) continue;
      // Not exact: still the name when typed as a "Name:" label, or when it covers every word of the calculator's name.
      if (hit.exact || (label && n === words.length) || covers(M.get(hit.id).title, cand)) { id = hit.id; used = n; }
    }
    var c = id && M.get(id); if (!c) return null;
    if (/^(patient|pt|pts|my|this|a|an|the|for|in|on)$/i.test(words[0] || "")) return null;   // a case, not a named calculator
    // The rest must read as findings: a value, a "Name:" label, or a word of the calculator's own inputs.
    var inputs = lower(JSON.stringify(c.inputs || [])), rest = lower(words.slice(used).join(" ") + " " + lead.slice(head.length));
    // "gcs 8 intubate?": the score is given. "cha2ds2-vasc 66 man heart failure" is an age plus findings.
    var findingWords = /\b(?:m|f|male|female|man|woman|yo|yrs?|years?)\b/.test(rest) || rest.split(/[^a-z]+/).some(function (w) { return w.length >= 4 && inputs.indexOf(w) > -1; });
    if (/^\s*\d+(?:\.\d+)?\b/.test(rest) && (rest.match(/\d+(?:\.\d+)?/g) || []).length === 1 && !findingWords) return null;
    if (!label && rest.trim() && !/\d/.test(rest) && !rest.split(/[^a-z]+/).some(function (w) { return w.length >= 4 && inputs.indexOf(w) > -1; })) return null;
    // "on aspirin" is a HAS-BLED finding; a drug next to any other calculator is a dosing question.
    try { if (G.SMD_DRUGLINK && G.SMD_DRUGLINK.drugsIn(s).length && !DRUG_INPUT.test(JSON.stringify(c.inputs || []))) return null; } catch (e) {}
    return { kind: "calculator", id: id, title: c.title, exact: true };
  }
  function candidates(text, _retry) {
    var out = [], seen = {}, q = String(text || "");
    var P = G.SMD_CPARAMS, M = G.MEDCALC, S = G.SMD_SEARCH;
    var bare = P && P.stripValues ? P.stripValues(q) : q;
    function add(c) { var k = c.kind + ":" + c.id; if (seen[k] || out.length >= MAX_OPTIONS) return; seen[k] = 1; out.push(c); }
    // A PrepNucleus practice request is that and nothing else: one exact option, answered by rules.
    var mq = mcqAsk(q);
    if (mq) return [{ kind: "start_mcq", id: mq.mode + ":" + (mq.topic || ""), title: mcqTitle(mq), exact: true, mcq: mq }];

    if (!_retry) {
      var ca = null; try { ca = calcAsk(q); } catch (e) { ca = null; }
      if (!ca) { try { ca = calcNamedAsk(q); } catch (e) { ca = null; } }
      if (ca) return [ca];
      var ta = toolAsk(q), ti = null;
      if (ta && S && S.providers) S.providers().forEach(function (p) { try { if (p.cat === "tools" && p.items) p.items().forEach(function (it) { if (it.id === ta) ti = it; }); } catch (e) {} });
      if (ti && (typeof G.SMD_MAIK_TOOL_OPENABLE !== "function" || G.SMD_MAIK_TOOL_OPENABLE(ta))) return [{ kind: "tool", id: ta, title: ti.title, exact: true, go: true }];
    }

    // Words that are kept ("s/f", "r-ipi", "phq-2" keep their single letters and digits).
    var pw = norm(bare).split(" ").filter(function (w) { return w && !STOP[w]; });
    // A scheme package ask holds the first place an ICD request would, and there is no ICD option.
    var sa = schemeAsk(q);
    if (sa && sa.term && content(sa.term).length) add({ kind: "scheme", id: sa.term, title: sa.label + " packages for " + sa.term, exact: true, scheme: sa });
    else if (ICD_CUE.test(q)) {
      var src = bare;
      if (ICD_TOOL.test(bare)) { var tm = bare.match(/\b(?:for|of)\b([\s\S]*)$/i); src = tm ? tm[1] : ""; }
      var term = src.replace(ICD_CUE, " ").replace(/\b(what(?:'s| is)?|the|of|for|please|give|find|tell|get|me)\b/gi, " ").replace(/\s+/g, " ").trim();
      // "search icd", "take me to icd search": the request is for the screen, not a code lookup.
      // Stop words only decide whether a term is left; they are never removed from it ("open
      // fracture of tibia" is not "fracture tibia": an open fracture has its own codes).
      term = term.split(/\s+/).filter(function (w) { return w && !NAV[lower(w)]; }).join(" ");
      if (!content(term).length) term = "";
      if (term) add({ kind: "icd", id: term, title: "ICD-10 codes for " + term, exact: true });
    }
    var hit = null, ranked = null, exactTool = null, calcItems = [], toolItems = [], calcNamed = false, namedCalcs = [];
    try { hit = M && M.find ? (M.find(bare) || (pw.length ? M.find(pw.join(" ")) : null)) : null; } catch (e) {}
    // An exact title goes first; a near title competes in the ranked list below an own name.
    if (hit && hit.exact) add({ kind: "calculator", id: hit.id, title: hit.title, exact: true });
    if (S && S.rank && S.providers) {
      var provs = S.providers();
      provs.forEach(function (p) {
        try {
          if (p.cat === "calcs" && p.items) calcItems = p.items();
          if (p.cat === "tools" && p.items) toolItems = p.items();
        } catch (e) {}
      });
      // Search ranking needs EVERY term to hit, so a whole request ("show me the resistance patterns
      // antibiogram") finds nothing. Rank the content words; fall back to each word on its own.
      var words = content(bare);
      // Score every item by the content words it matches, each word ranked on its own and weighted by
      // rarity (a word that matches 20 items says little), plus a bonus when the whole phrase matches.
      // Calculators and tools compete on one scale, so the strongest options fill the five slots.
      var scored = function (items, kind) {
        var score = {}, byId = {};
        words.forEach(function (w) {
          var hits = []; try { hits = S.rank(w, items, { limit: 25 }); } catch (e) { hits = []; }
          if (!hits.length || hits.length > 20) return;
          var wgt = 1 / hits.length;
          hits.forEach(function (it, r) { byId[it.id] = it; score[it.id] = (score[it.id] || 0) + wgt + (25 - r) / 10000; });
        });
        if (words.length) { try { S.rank(words.join(" "), items, { limit: 5 }).forEach(function (it) { byId[it.id] = it; score[it.id] = (score[it.id] || 0) + 0.5; }); } catch (e) {} }
        // "surgical apgra score", "hep scroe": search misses a swapped short word and drops words that match many items.
        if (words.length) items.forEach(function (it) { if (namedLike(bare, it.title)) { byId[it.id] = it; score[it.id] = (score[it.id] || 0) + 1; } });
        return Object.keys(score).map(function (k) { return { kind: kind, it: byId[k], s: score[k] }; });
      };
      var ranked = scored(calcItems, "calculator").concat(scored(toolItems, "tool"));
      // A request that IS one of a calculator's own names ("s/f ratio", "egfr") outranks word overlap.
      // Single letters are kept here ("s/f" is "s f"), so it is compared over every calculator.
      var phrases = [pw.join(" "), pw.filter(function (w) { return !GENERIC[w]; }).join(" ")].filter(Boolean);
      if (phrases.length && M && M.get) calcItems.forEach(function (it) {
        var c = M.get(it.id), names = [it.id.replace(/_/g, " "), String(it.title || "").replace(/\s*\(.*$/, "")].concat((c && c.kw) || []);
        if (!names.some(function (k) { return phrases.indexOf(norm(k)) > -1; })) return;
        calcNamed = true;   // the request IS a calculator's own name ("disseminated intravascular coagulation")
        if (/\bcalc(?:ulator)?s?\b/.test(pw.join(" ")) && pw.length > 1) namedCalcs.push(it);
        var x = null; ranked.forEach(function (r) { if (r.kind === "calculator" && r.it.id === it.id) x = r; });
        if (!x) { x = { kind: "calculator", it: it, s: 0 }; ranked.push(x); }
        x.s += 2;
      });
      // "Open the Wells DVT calculator": a calculator's own name plus the word calculator is that calculator (iPhone 2026-12-23).
      if (namedCalcs.length === 1) add({ kind: "calculator", id: namedCalcs[0].id, title: namedCalcs[0].title, exact: true });
      if (hit && !hit.exact) {
        var hx = null; ranked.forEach(function (r) { if (r.kind === "calculator" && r.it.id === hit.id) hx = r; });
        if (!hx) { hx = { kind: "calculator", it: { id: hit.id, title: hit.title }, s: 0 }; ranked.push(hx); }
        hx.s += 1;
      }
      ranked.sort(function (x, y) { return y.s - x.s; });
    }
    // A drug the request names, and a reference topic, get their slots before the ranked list,
    // which would otherwise fill all five with weak word overlaps.
    // The request minus navigation words ("antibiogram kholo", "icu open cheyyi", "show me the icu"):
    // when what is left IS one tool's title or one drug's name, that option is exact (rules, no model).
    var named = pw.filter(function (w) { return !NAV[w] && !GENERIC[w]; }).join(" ");
    // Title and request are reduced the SAME way, so "dose calculator teruvu" matches "Dose calculator"
    // and "search icd teruvu" matches "Search ICD" (navigation and generic words dropped from both).
    function keys(str) {
      var w = norm(str).split(" ").filter(function (x) { return x && !STOP[x] && !NAV[x]; });
      return [w.join(" "), w.filter(function (x) { return !GENERIC[x]; }).join(" ")];
    }
    var reqKeys = keys(bare);
    if (reqKeys[0] && ranked) {
      var toolHits = toolItems.filter(function (it) {
        var tk = keys(it.title);
        // The generic-stripped match needs a generic word in the request too: bare "dose?" (a follow-up
        // on a live topic) must not equal "Dose calculator" just because "calculator" is generic.
        return (tk[0] && tk[0] === reqKeys[0]) || (tk[1] && tk[1] === reqKeys[1] && (tk[0] === tk[1] || reqKeys[0] !== reqKeys[1]));
      });
      if (toolHits.length === 1) {
        ranked.forEach(function (r) { if (r.kind === "tool" && r.it.id === toolHits[0].id) r.s += 3; });
        if (!ranked.some(function (r) { return r.kind === "tool" && r.it.id === toolHits[0].id; })) ranked.push({ kind: "tool", it: toolHits[0], s: 3 });
        exactTool = toolHits[0].id;
      }
    }
    try {
      var DL = G.SMD_DRUGLINK;
      if (DL && DL.drugsIn) DL.drugsIn(q, { fuzzy: true }).slice(0, 2).forEach(function (d) {
        // Only the generic name is exact. A brand goes to the model or the doctor: drug-lexicon.js maps
        // some combination brands to one ingredient (Entresto -> valsartan, Combiflam -> ibuprofen),
        // so a brand must not open a drug card by rule until that lexicon is reviewed.
        var ex = !d.fuzzy && !!named && norm(d.generic) === named && norm(d.typed) === named;
        add({ kind: "drug", id: d.generic, title: d.name || d.generic, drug: d, exact: ex });
      });
    } catch (e) {}
    try {
      var KB = G.MaiKKB, R = G.SMD_REASON;
      var t = KB && KB.resolveTarget ? KB.resolveTarget(lower(bare), { question: lower(bare), grounding: [], topicMatch: { matched: false } }) : null;
      // A clear request for a disease page ("open pneumonia page", "sepsis kholo", "tb chupinchu") is exact:
      // a navigation word, and the words left are the disease's own name or a listed alias, resolved
      // confidently. Anything more ("open pneumonia antibiotics") goes to the model.
      // Also exact with NO navigation word when the whole request is that name ("pneumonia", "sepsis");
      // "what is sepsis" keeps its question words, so it stays a MaiK question.
      var rest = pw.filter(function (w) { return !NAV[w]; }).join(" "), kbEx = false, group = null;
      // A name that is also a calculator's own name ("dic") is one name, two things: never exact.
      if (rest && !calcNamed && KB && KB.resolveTarget && (KB_NAV_RE.test(norm(q)) || norm(q) === rest)) {
        // "Open the sepsis protocol", "open the Knowledge Base page on DKA", "snake bite protocol": the page words around the name are not the name (iPhone 2026-12-23).
        rest = rest.replace(/^(?:(?:stewardmd|knowledge|base|kb|protocols?|guidelines?|notes?)\s+)+/, "").replace(/(?:\s+(?:protocols?|guidelines?|pathway|notes?|kb))+$/, "") || rest;
        var t2 = KB.resolveTarget(rest, { question: rest, grounding: [], topicMatch: { matched: false } });
        var joined = false;
        if (!(t2 && t2.confident) && /^\w+ \w+$/.test(rest)) { var t3 = KB.resolveTarget(rest.replace(" ", ""), { question: rest, grounding: [], topicMatch: { matched: false } }); if (t3 && t3.confident) { t2 = t3; rest = rest.replace(" ", ""); joined = true; } }
        var dp = t2 && KB._diseasePhrase ? KB._diseasePhrase(rest) : "";
        var own = !!(t2 && (t2.match === "exact" || joined && t2.match === "canonical") && (dp === rest || /^[a-z0-9]+$/.test(rest) && norm(dp) === norm(t2.name)));
        var alias = !!(t2 && KB._alias && Object.prototype.hasOwnProperty.call(KB._alias, rest) && norm(KB._alias[rest]) === norm(t2.name));
        if (t2 && t2.confident && (own || alias)) { t = t2; kbEx = true; }
        // An umbrella term with no page of its own ("pneumonia": CAP, HAP, VAP...): one card listing the
        // pages whose name ends with it (MaiKKB.kbPages). A presenting symptom ("fever", "headache") is a
        // MaiK question, never a list of diseases.
        else if (KB.kbPages && !(G.MAIK_SYMPTOMS && G.MAIK_SYMPTOMS._find && G.MAIK_SYMPTOMS._find(rest, true))) {
          var pages = KB.kbPages(rest).filter(function (p) { return R && R.hasDiseaseRef && R.hasDiseaseRef(p.id); });
          // ponytail: over 24 pages ("cancer"-sized) is a category, not a disease; raise if owners want it.
          if (pages.length >= 2 && pages.length <= 24) group = { kind: "kb", id: "group:" + rest, title: rest.charAt(0).toUpperCase() + rest.slice(1), pages: pages, exact: true };
        }
      }
      if (group) add(group);
      // Fails closed: no reference module to confirm the page, no KB option.
      else if (t && t.id && R && R.hasDiseaseRef && R.hasDiseaseRef(t.id)) add({ kind: "kb", id: t.id, title: t.name || t.id, exact: kbEx });
    } catch (e) {}
    // Never offer a tool the MaiK card cannot open (home.js SMD_MAIK_TOOL_OPENABLE: ACT or a neonatal tool).
    var openable = G.SMD_MAIK_TOOL_OPENABLE;
    if (typeof openable === "function" && ranked) ranked = ranked.filter(function (x) { return x.kind !== "tool" || openable(x.it.id); });
    /* Adult or neonatal normal values (2026-10-04): "normal adult potassium range?" was offered the neonatal
     * page. The neonatal one only when the request names a newborn / child; otherwise the adult one.
     * "normal values" alone is the neonatal page's title, but adult is the default (owner, 2026-10-04). */
    var neoAsk = /\b(neonat\w*|newborns?|new-born|nicu|preterm|premature|infants?|bab(?:y|ies)|paediatric|pediatric|child(?:ren)?)\b/i.test(q);
    if (ranked) ranked = ranked.filter(function (x) { return x.kind !== "tool" || (neoAsk ? x.it.id !== "adultref" : x.it.id !== "neo:ref"); });
    (ranked || []).forEach(function (x) { add({ kind: x.kind, id: x.it.id, title: x.it.title, exact: x.kind === "tool" && x.it.id === exactTool }); });
    // One name, two things ("insulin" is a drug AND a tool): nothing is exact, the model or doctor picks.
    var exacts = out.filter(function (c) { return c.exact && !CODE_KIND[c.kind]; });
    if (exacts.length > 1) out.forEach(function (c) { if (!CODE_KIND[c.kind]) c.exact = false; });
    // Otherwise the one exactly named option goes first, unless an ICD or scheme request holds that place.
    for (var k = 1; k < out.length; k++) if (out[k].exact) {
      if (!CODE_KIND[out[0].kind]) { var x0 = out.splice(k, 1)[0]; out.unshift(x0); } else out[k].exact = false;
      break;
    }
    // Nothing found and a disease word looks misspelt ("pneumoniacns"): the Knowledge pages for the
    // corrected words, marked so the card says what it searched for. KB options only, never a tool.
    if (!out.length && !_retry) {
      var KBv = G.MaiKKB, fx = KBv && KBv.vocab ? spell(bare, KBv.vocab()) : null;
      if (fx && fx.changed) out = candidates(fx.text, true).filter(function (c) { return c.kind === "kb"; }).map(function (c) { c.corrected = fx.text; return c; });
    }
    return out;
  }

  // ---- 3. prompt for the fixed tool --------------------------------------------------------
  var KIND_LABEL = { calculator: "calculator", tool: "open", kb: "reference", drug: "drug", icd: "ICD codes", scheme: "scheme packages", start_mcq: "practice questions" };
  var CODE_KIND = { icd: 1, scheme: 1 };
  function promptFor(text, cands) {
    var lines = cands.map(function (c, i) { return (i + 1) + ". " + KIND_LABEL[c.kind] + ": " + c.title; });
    return String(text || "").slice(0, 300) + "\nOptions:\n" + lines.join("\n") + "\n0. none of these";
  }

  // Engine replies come in two shapes: Needle's { function_calls:[{name, arguments}], confidence }
  // and a grammar-constrained JSON { option } from a llama pack. Anything else is invalid.
  function optionFrom(res) {
    if (!res) return { ok: false, reason: "empty" };
    var calls = res.function_calls || [];
    if (calls.length) {
      var c = calls[0];
      if (c.name !== "choose_option" || !c.arguments) return { ok: false, reason: "wrong tool" };
      return { ok: true, option: c.arguments.option, confidence: res.confidence == null ? null : res.confidence };
    }
    if (typeof res.option === "number") return { ok: true, option: res.option, confidence: res.confidence == null ? null : res.confidence };
    if (res.type === "call" || res.suppressed_calls) return { ok: true, option: 0, confidence: res.confidence == null ? null : res.confidence };
    return { ok: false, reason: "unparseable" };
  }

  // ---- state ---------------------------------------------------------------------------------
  var engine = null, runtime = null, minConfidence = 0.5;
  var stats = { requests: 0, rules: 0, model: 0, chosen: 0, none: 0, passed: 0 };

  /* Back-off (Edge-Master-Plan A0.5): skip Edge, so the rules answer, when memory is low
   * (lowMemory, or under 250 MB available), the phone is at thermal SEVERE or above (Android
   * THERMAL_STATUS_SEVERE = 3; the Needle plugin maps iOS .serious to 3), or MaiK is generating or
   * Whisper is decoding, or the Android WebView render process has died (device.rendererGone: the plugin
   * keeps it set until the app process ends; folded into memoryOk, as memory pressure is the usual cause).
   * The device numbers arrive asynchronously from Needle.available(), so the last
   * reading is kept and refreshed on every routed request; the first model-routed request waits for one.
   * SMD_EDGE_ENV, when set (tests, harnesses), replaces this whole object. */
  var device = { lowMemory: false, availMB: null, thermal: 0, rendererGone: false };
  var firstRead = null;   // the first device reading (route() waits for it once)
  function refreshDevice() {
    var p = null;   // the device numbers came from the Needle plugin, removed 2026-11-22
    if (!p || !p.available) return Promise.resolve(device);
    return Promise.resolve().then(function () { return p.available(); }).then(function (a) {
      if (a) {
        if (typeof a.lowMemory === "boolean") device.lowMemory = a.lowMemory;
        if (typeof a.availMB === "number") device.availMB = a.availMB;
        if (typeof a.thermal === "number") device.thermal = a.thermal;
        if (typeof a.rendererGone === "boolean") device.rendererGone = a.rendererGone;
      }
      return device;
    }, function () { return device; });
  }
  var DEFAULT_ENV = {
    memoryOk: function () { return !device.rendererGone && !device.lowMemory && !(device.availMB != null && device.availMB < 250); },
    // Owner 2026-10-04: a hot phone no longer skips the model; MaiK shows "Phone is hot" in its footer (hot()).
    thermalOk: function () { return true; },
    othersBusy: function () {
      var L = G.SMD_MAIK_LOCAL, N = G.SMD_NATIVE;
      var q = L && L.queueState ? L.queueState() : null;
      return !!((q && q.running) || (N && N.whisperBusy && N.whisperBusy()));
    }
  };
  function makeRuntime() {
    var RT = G.SMD_EDGE_RUNTIME || (typeof require !== "undefined" ? tryReq("./edge-runtime.js") : null);
    if (!RT || !engine) return null;
    return RT.create({ engine: engine, deadlineMs: 1200, coldMs: 8000, env: G.SMD_EDGE_ENV || DEFAULT_ENV });
  }
  function tryReq(p) { try { return require(p); } catch (e) { return null; } }

  function setEngine(eng, opts) {
    if (runtime && runtime.release) runtime.release();
    engine = eng || null; runtime = makeRuntime();
    if (opts && typeof opts.minConfidence === "number") minConfidence = opts.minConfidence;
  }

  function available() { return !!(flagOn() && engine && engine.available && engine.available()); }

  function resultFor(c, text, source, conf, ms) {
    var r = { kind: c.kind, id: c.id, title: c.title, source: source, confidence: conf, ms: ms || 0 };
    if (c.kind === "calculator") {
      var F = G.SMD_CALC_PREFILL;
      try { r.prefill = F && F.forText ? F.forText(c.id, text) : null; } catch (e) { r.prefill = null; }
      if (c.note) r.note = c.note;
      r.go = !!(r.prefill && r.prefill.used.length && !r.prefill.notStated.length && !r.prefill.skipped.length);   // every input read: open it filled in
    }
    if (c.go) r.go = true;
    if (c.drug) r.drug = c.drug;
    if (c.pages) r.pages = c.pages;
    if (c.scheme) r.scheme = c.scheme;
    if (c.corrected) r.corrected = c.corrected;
    if (c.mcq) { r.n = c.mcq.n; r.topic = c.mcq.topic; r.mode = c.mcq.mode; }
    return r;
  }

  /* route(text, { patient_session_id }) -> Promise<result | null>. Never rejects. */
  function layer0(cands) { var c = cands && cands[0]; return !!(c && (CODE_KIND[c.kind] || c.exact)); }
  // Layer 0 alone, synchronous: an exact name or an explicit ICD request, else null. MaiK calls this BEFORE
  // its follow-up logic, so "antibiogram kholo" opens the tool even while an earlier topic is live.
  /* "Open drug index", "open the HAS-BLED calculator", "open Tokos OBGYN": an open request whose every word is the top
   * tool's or calculator's own name or keyword opens it, with no exact title needed (phone run 2026-12-23). */
  var OPEN_LEAD = /^\s*(?:please\s+)?(?:open|show(?:\s+me)?|launch|go\s+to|take\s+me\s+to)\s+(?:up\s+)?(?:the\s+|my\s+)?/i;
  var OPEN_FILL = { calculator: 1, calc: 1, module: 1, app: 1, page: 1, screen: 1, section: 1, tool: 1, score: 1 };
  function kwOf(c) {
    var S = G.SMD_SEARCH, kw = "";
    if (c.kind !== "tool" || !S || !S.providers) return kw;
    S.providers().forEach(function (p) { try { if (p.cat === "tools" && p.items) p.items().forEach(function (it) { if (it.id === c.id) kw += " " + (it.kw || ""); }); } catch (e) {} });
    return kw;
  }
  function openAsk(text, cands) {
    var c = cands && cands[0];
    if (!c || (c.kind !== "tool" && c.kind !== "calculator") || !OPEN_LEAD.test(text)) return false;
    var rest = norm(String(text).replace(OPEN_LEAD, "")).split(" ").filter(function (w) { return w && !STOP[w] && !OPEN_FILL[w]; });
    var hay = " " + norm(c.title + " " + kwOf(c)) + " ";
    return rest.length > 0 && rest.every(function (w) { return hay.indexOf(" " + w + " ") > -1; });
  }
  function rules(text) {
    if (!flagOn() || guarded(text)) return null;
    var cands; try { cands = candidates(text); } catch (e) { return null; }
    if (!layer0(cands) && !openAsk(text, cands)) return null;
    stats.requests++; stats.rules++;
    return resultFor(cands[0], text, "rules", null);
  }
  /* Meaning picker (owner 2026-12-20: "use our own embedding gemma", typos must still find the tool). With no
   * model engine, the on-device EmbeddingGemma (SMD_EMBED_LOCAL, the Knowledge Base search model) compares the
   * request with each option's title and offers the closest one. It only OFFERS: MaiK's card asks before anything
   * opens (home.js maikEdgeRender). A question ("how to treat sepsis", "ilaaj kya hai") is never a card, MaiK answers it.
   * Flag smd_edge_pick ("0" = off). Thresholds from the frozen Edge set (vault/plans/edge-data, 2026-12-20). */
  var ASKQ = /\?|\b(what|whats|how|why|when|which|who|is|are|does|do|can|should|could|would)\b/i;
  var NAVQ = /\b(can|could|would|will)\s+(you|u|i)\s+(please\s+)?(open|show|pull|bring|take|launch|get|see|have)\b|\bwhere\s+is\b/i;
  var TOPICQ = /\b(treat(ment|ed|ing)?|manage(ment)?|symptoms?|signs?|causes?|diagnos\w*|workup|work-up|prognosis|contagious|red flags?|complications?|differential|investigations?|pathophysiology|risk factors?|prevention|dose|dosage|ilaaj|ilaj|kya|kaise|kyun|enti|emiti|lakshanalu|chikitsa|vaidyam|karanalu|upchar)\b/ig;
  var CUE = /\b(calculator|calculater|calc|score|scale|criteria|index|kb|knowledge|page|notes|monograph|reference|details|info|tool|chart|kholiye|chalao|chahiye|chupinchu|teravandi|teruvu|kholo|khol)\b/i;
  function questionFor(t, title) {
    if (NAVQ.test(t)) return false;
    if (ASKQ.test(t)) return true;
    var m, low = lower(title); TOPICQ.lastIndex = 0;
    while ((m = TOPICQ.exec(t))) if (low.indexOf(lower(m[0])) < 0) return true;
    return false;
  }
  function pickOn() { try { return !(G.localStorage && G.localStorage.getItem("smd_edge_pick") === "0"); } catch (e) { return true; } }
  function embedFn() {
    if (typeof G.SMD_EDGE_EMBED === "function") return G.SMD_EDGE_EMBED;   // tests and the Mac harness
    var E = G.SMD_EMBED_LOCAL;
    return E && E.embedText && E.packReady && E.packReady() && E.embedAvailable && E.embedAvailable() ? function (t) { return E.embedText(t); } : null;
  }
  // With no navigation word, every word typed must be a (misspelt) word of the option's own name: "glasgow coma scle"
  // is the GCS, "mitral stenosis" is a disease for MaiK, not the valve-area calculator.
  // Edit distance where a swapped pair ("scoer") costs 1, not 2: typing slips are mostly swaps.
  function osa(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) {
      var c = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }
  function namedLike(req, title) {
    var tw = norm(String(title).replace(/\(.*$/, "")).split(" ").filter(function (x) { return x && !STOP[x] && !/^\d/.test(x); }), rw = content(req).filter(function (w) { return !/^\d/.test(w) && !NAV[w]; });
    function near(w, x) { w = w.replace(/[.-]/g, ""); var d = w.length >= 8 ? 2 : 1; return x === w || (w.length >= 4 && x.length >= 4 && (x.indexOf(w) === 0 || osa(w, x, d) <= d)); }
    var got = tw.filter(function (x) { return rw.some(function (w) { return near(w, x); }); }).length;
    // ...and most of the name is there: "bipolar disorder" is not "DSM-5 Criteria for Bipolar Disorder".
    return rw.length > 0 && got * 2 > tw.length && rw.every(function (w) { return GENERIC[w] || tw.some(function (x) { return near(w, x); }); });
  }
  var _tv = {};
  function vecOf(emb, t, keep) { return _tv[t] ? Promise.resolve(_tv[t]) : Promise.resolve(emb(t)).then(function (v) { if (keep && v && v.length) _tv[t] = v; return v; }); }   // option titles only: they repeat, questions do not
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  var PICK_MS = 1500;
  function pick(text, cands) {
    var t = String(text || ""), emb = embedFn(), P = G.SMD_CPARAMS;
    var bare = P && P.stripValues ? P.stripValues(t) : t;
    if (!pickOn() || !emb || t.length > 160 || !cands.length) { stats.passed++; return Promise.resolve(null); }
    var cue = OPEN_RE.test(t) || KB_NAV_RE.test(lower(t)) || CUE.test(t);
    if (!cue && !cands.some(function (c) { return namedLike(bare, c.title); })) { stats.passed++; return Promise.resolve(null); }
    // A first embed can wait on the model pack or on MaiK generating: past PICK_MS the request goes on to MaiK.
    var all = Promise.all([vecOf(emb, t)].concat(cands.map(function (c) { return vecOf(emb, c.title, true); })));
    return Promise.race([all, new Promise(function (r) { setTimeout(function () { r(null); }, PICK_MS); })]).then(function (v) {
      if (!v) { stats.passed++; return null; }
      var q = v[0]; if (!q || !q.length) { stats.passed++; return null; }
      var s = cands.map(function (c, i) { return { c: c, s: v[i + 1] && v[i + 1].length === q.length ? dot(q, v[i + 1]) : -1 }; }).sort(function (a, b) { return b.s - a.s; });
      var top = s[0], m = top.s - (s[1] ? s[1].s : 0);
      // A question about a topic is MaiK's to answer; a request with no navigation word needs a close match.
      if (questionFor(t, top.c.title) || top.s < (cue ? 0.65 : 0.7) || (m < 0.02 && !namedLike(bare, top.c.title)) || (!cue && !namedLike(bare, top.c.title))) { stats.passed++; return null; }
      stats.chosen++;
      var r = resultFor(top.c, t, "pick", Math.round(top.s * 1000) / 1000);
      // Near ties ride along, so the card can offer "or did you mean" instead of guessing.
      r.alts = s.slice(1, 3).filter(function (x) { return top.s - x.s < 0.06; }).map(function (x) { return resultFor(x.c, t, "pick", Math.round(x.s * 1000) / 1000); });
      return r;
    }).then(null, function () { stats.passed++; return null; });
  }
  function route(text, ctx) {
    try {
      if (G.SMD_LAZY_BOOT && G.SMD_LAZY_BOOT.isLazy && G.SMD_LAZY_BOOT.isLazy("calculators") && !G.SMD_LAZY_BOOT.loaded("calculators") && !(ctx && ctx._lazyDone)) {
        var nextCtx = { _lazyDone: true };
        if (ctx && ctx.patient_session_id != null) nextCtx.patient_session_id = ctx.patient_session_id;
        return G.SMD_LAZY_BOOT.load("calculators").then(function () { return route(text, nextCtx); }, function () { return route(text, nextCtx); });
      }
    } catch (e) {}
    stats.requests++;
    if (!flagOn()) return Promise.resolve(null);
    if (guarded(text)) { stats.passed++; return Promise.resolve(null); }
    var cands;
    try { cands = candidates(text); } catch (e) { cands = []; }
    if (!cands.length) { stats.passed++; return Promise.resolve(null); }
    // Layer 0: the first option is exact (a calculator's or tool's own name, a named drug, an explicit
    // ICD request) -> rules answer, no model.
    if (layer0(cands)) { stats.rules++; return Promise.resolve(resultFor(cands[0], text, "rules", null)); }
    if (!available() || !runtime) return pick(text, cands);
    if (ctx && ctx.patient_session_id != null) runtime.setSession(ctx.patient_session_id);
    // The first model-routed request waits for one device reading, so a state set before it (the
    // renderer died and the activity recreated, low memory) is already seen. Later requests read the
    // last known state and refresh it for the NEXT request (no wait on the hot path).
    var first = !firstRead;
    if (first) firstRead = refreshDevice(); else refreshDevice();
    stats.model++;
    return firstRead.then(function () {
      return runtime.run({ prompt: promptFor(text, cands), tools: TOOL_SCHEMA, system: SYSTEM, maxTokens: 48, nOptions: cands.length });
    }).then(function (r) {
      if (!r || r.status !== "ok") { stats.passed++; return null; }
      var o = optionFrom(r.result);
      if (!o.ok || typeof o.option !== "number" || o.option !== Math.floor(o.option)) { stats.passed++; return null; }
      if (o.option === 0) { stats.none++; return null; }
      if (o.option < 1 || o.option > cands.length) { stats.passed++; return null; }
      if (o.confidence != null && o.confidence < minConfidence) { stats.passed++; return null; }
      var pick = cands[o.option - 1];
      if (!engine.agree || cands.length < 2) { stats.chosen++; return resultFor(pick, text, "edge", o.confidence, r.ms); }
      // Self-consistency (engine.agree; Edge-Runbook 5b): ask again with the options rotated by one and act
      // only if the same option comes back. A local LoRA build has no usable confidence; this is its floor.
      var rot = cands.slice(1).concat(cands.slice(0, 1));
      return runtime.run({ prompt: promptFor(text, rot), tools: TOOL_SCHEMA, system: SYSTEM, maxTokens: 48, nOptions: rot.length }).then(function (r2) {
        var o2 = r2 && r2.status === "ok" ? optionFrom(r2.result) : null;
        if (!o2 || !o2.ok || rot[o2.option - 1] !== pick) { stats.passed++; return null; }
        stats.chosen++;
        return resultFor(pick, text, "edge", o.confidence, r.ms + r2.ms);
      });
    }).then(null, function () { stats.passed++; return null; });
  }

  /* Models removed (owner, 2026-11-22: "remove Needle ... edge completely"): the Needle and
   * FunctionGemma pickers are gone. Edge answers by rules only (Layer 0 exact names, ICD, drugs,
   * calculators); anything else passes to MaiK as before. */
  function engineChoice() { return "rules"; }
  function setEngineChoice() { return "rules"; }
  function autoEngine() { return null; }

  var API = {
    route: route, rules: rules, pick: pick, isQuestion: questionFor, candidates: candidates, schemeAsk: schemeAsk, toolAsk: toolAsk, mcqParse: mcqParse, mcqAsk: mcqAsk, startMcq: startMcq, spell: spell, openVerb: function (t) { return OPEN_RE.test(String(t || "")); }, layer0: layer0, negated: guarded, ordered: function (t) { return ordered(String(t || "")); }, enabled: flagOn, available: available, setEngine: setEngine,
    autoEngine: autoEngine,
    engineChoice: engineChoice, setEngineChoice: setEngineChoice, engineName: function () { return engine ? engine.name : null; }, promptFor: promptFor, SYSTEM: SYSTEM, optionFrom: optionFrom,
    TOOL_SCHEMA: TOOL_SCHEMA, stats: function () { return JSON.parse(JSON.stringify(stats)); },
    session: function (id) { if (runtime) runtime.setSession(id); }, refreshDevice: refreshDevice,
    hot: function () { return device.thermal >= 3; },
    backoff: function () { return { memoryOk: DEFAULT_ENV.memoryOk(), thermalOk: DEFAULT_ENV.thermalOk(), othersBusy: DEFAULT_ENV.othersBusy(), device: JSON.parse(JSON.stringify(device)) }; },
    _version: "1.0"
  };
  if (root) {
    root.SMD_EDGE = API;
    try { if (flagOn()) { var a = autoEngine(); if (a) setEngine(a); } } catch (e) {}
  }
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : null);
