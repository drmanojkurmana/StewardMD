/* StewardMD - ResearchMD AI Text Humanizer (window.SMD_RMD_HUMANIZER)
 * ES5 IIFE, buildless. Dual export: module.exports and browser global.
 *
 * Rewrite pattern list adapted from blader/humanizer (MIT License,
 * Copyright (c) 2025 Siqi Chen, https://github.com/blader/humanizer),
 * strictly constrained by ResearchMD hard rules:
 * - Never add, remove, or change any number, unit, p value, CI, statistic,
 *   drug name, dose, citation marker, {{run:...}} token, table/figure ref, or claim.
 * - Pre-lock protected spans into digit-free [[LK_...]] placeholders before calling
 *   the model, restore after, and reject output on any mismatch or added item.
 * - Preserve formal academic register; remove AI tells only.
 * - Readability tool only: does not hide AI use; preserves ICMJE AI disclosure.
 *
 * No em or en dashes in app text or output.
 */
(function (G) {
  "use strict";

  var ATTRIBUTION = {
    id: "blader-humanizer",
    name: "Humanizer (blader/humanizer)",
    author: "Siqi Chen",
    year: "2025",
    licence: "MIT License",
    repo: "https://github.com/blader/humanizer",
    summary: "AI-phrasing pattern list used for readability editing, restricted by ResearchMD's locked-value, no-new-facts, and academic-register rules."
  };

  var TELL_PATTERNS = [
    { id: "not_x_but_y", category: "Staging", label: "Not X but Y contrast" },
    { id: "one_line_closer", category: "Staging", label: "One-line closer or verdict restatement" },
    { id: "deep_saying", category: "Staging", label: "Pseudo-deep saying" },
    { id: "staged_runup", category: "Staging", label: "Staged run-up phrase" },
    { id: "straw_objection", category: "Staging", label: "Arguing with an unraised objection" },
    { id: "forced_triad", category: "Rhythm", label: "Forced triad (rule of three)" },
    { id: "repeated_opening", category: "Rhythm", label: "Repeated sentence openings" },
    { id: "em_dash", category: "Rhythm", label: "Dash overuse" },
    { id: "stacked_qualifier", category: "Rhythm", label: "Stacked hedges or qualifiers" },
    { id: "hyphen_padding", category: "Rhythm", label: "Hyphenated filler pair" },
    { id: "stock_ai_word", category: "Inflation", label: "Stock AI vocabulary" },
    { id: "inflated_significance", category: "Inflation", label: "Inflated significance" },
    { id: "shallow_ing", category: "Inflation", label: "Shallow participial (-ing) tail" },
    { id: "sales_language", category: "Inflation", label: "Promotional or sales phrasing" },
    { id: "borrowed_authority", category: "Inflation", label: "Vague unattributed authority" },
    { id: "avoiding_copula", category: "Inflation", label: "Circumlocution for is/are/has" },
    { id: "bold_decoration", category: "Formatting", label: "Decorative bold or title-case labels" },
    { id: "chatbot_residue", category: "Leftovers", label: "Chatbot or meta-commentary residue" }
  ];

  var REASON_MAP = {};
  for (var tp = 0; tp < TELL_PATTERNS.length; tp++) {
    REASON_MAP[TELL_PATTERNS[tp].id] = TELL_PATTERNS[tp].label;
  }

  /* Common clinical drugs (non-exhaustive dictionary paired with INN stem detector).
   * Locked so drug names and doses are never swapped, dropped, or invented. */
  var DRUG_WORDS = [
    "aspirin", "heparin", "warfarin", "insulin", "metformin", "isoniazid",
    "rifampicin", "rifampin", "ethambutol", "pyrazinamide", "streptomycin",
    "bcg", "noradrenaline", "norepinephrine", "epinephrine", "adrenaline",
    "dopamine", "dobutamine", "vasopressin", "terlipressin", "hydrocortisone",
    "dexamethasone", "methylprednisolone", "prednisolone", "prednisone",
    "vancomycin", "meropenem", "imipenem", "ertapenem", "piperacillin",
    "tazobactam", "ceftriaxone", "cefepime", "ceftazidime", "cefazolin",
    "cefuroxime", "amoxicillin", "ampicillin", "clavulanate", "sulbactam",
    "azithromycin", "clarithromycin", "erythromycin", "levofloxacin",
    "ciprofloxacin", "moxifloxacin", "linezolid", "colistin", "polymyxin",
    "tigecycline", "doxycycline", "minocycline", "fluconazole", "voriconazole",
    "caspofungin", "micafungin", "amphotericin", "acyclovir", "oseltamivir",
    "remdesivir", "paracetamol", "acetaminophen", "ibuprofen", "diclofenac",
    "ketorolac", "morphine", "fentanyl", "remifentanil", "propofol",
    "midazolam", "lorazepam", "diazepam", "ketamine", "dexmedetomidine",
    "etomidate", "rocuronium", "cisatracurium", "succinylcholine",
    "enoxaparin", "dalteparin", "fondaparinux", "rivaroxaban", "apixaban",
    "dabigatran", "clopidogrel", "ticagrelor", "prasugrel", "alteplase",
    "tenecteplase", "atorvastatin", "rosuvastatin", "simvastatin",
    "furosemide", "torsemide", "bumetanide", "spironolactone", "eplerenone",
    "amlodipine", "nifedipine", "nicardipine", "lisinopril", "enalapril",
    "ramipril", "losartan", "valsartan", "telmisartan", "metoprolol",
    "bisoprolol", "carvedilol", "esmolol", "labetalol", "amiodarone",
    "digoxin", "adenosine", "nitroglycerin", "nitroprusside", "omeprazole",
    "pantoprazole", "esomeprazole", "famotidine", "ondansetron", "metoclopramide",
    "albumin", "salbutamol", "albuterol", "budesonide", "fluticasone",
    "ipratropium", "tiotropium", "montelukast", "levothyroxine", "phenytoin",
    "levetiracetam", "valproate", "carbamazepine", "haloperidol", "quetiapine",
    "olanzapine", "tranexamic", "norethisterone", "oxytocin", "magnesium",
    "potassium", "calcium", "sodium", "bicarbonate", "tocilizumab", "baricitinib",
    "anakinra", "cyclosporine", "tacrolimus", "azathioprine", "methotrexate",
    "cyclophosphamide", "rituximab", "bevacizumab", "pembrolizumab", "nivolumab",
    "semaglutide", "liraglutide", "empagliflozin", "dapagliflozin", "sitagliptin"
  ];
  var DRUG_SET = {};
  for (var dw = 0; dw < DRUG_WORDS.length; dw++) {
    DRUG_SET[DRUG_WORDS[dw]] = true;
  }

  var INN_SUFFIX_RE = /\b[A-Za-z][a-z]{2,}(?:mab|nib|vir|mycin|cillin|statin|pril|sartan|olol|prazole|dipine|zepam|zolam|floxacin|cycline|conazole|parin|platin|rubicin|taxel|gliptin|flozin|glutide|tidine|setron|lukast|triptan|afil|asone|olone|fenac|profen|barbital|caine|phylline|thiazide|semide|penem|bactam|micin|fungin|lukin)\b/g;

  function trimStr(s) {
    return String(s == null ? "" : s).replace(/^\s+|\s+$/g, "");
  }

  function escapeRe(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  /* Encode 0 -> "AAA", 1 -> "AAB", ... (pure uppercase letters, zero digits). */
  function encodeLockId(index) {
    var n = Math.max(0, Number(index) || 0);
    var chars = [];
    var i;
    for (i = 0; i < 3; i++) {
      chars.unshift(String.fromCharCode(65 + (n % 26)));
      n = Math.floor(n / 26);
    }
    while (n > 0) {
      n -= 1;
      chars.unshift(String.fromCharCode(65 + (n % 26)));
      n = Math.floor(n / 26);
    }
    return "[[LK_" + chars.join("") + "]]";
  }

  function isLeftNumBoundary(src, idx) {
    if (idx <= 0) return true;
    var ch = src.charAt(idx - 1);
    return !/[A-Za-z0-9.]/.test(ch);
  }

  function isRightWordBoundary(src, endIdx) {
    if (endIdx >= src.length) return true;
    return !/[A-Za-z0-9_]/.test(src.charAt(endIdx));
  }

  function buildExtraDrugList(extraDrugs) {
    var list = [];
    var seen = {};
    if (!extraDrugs || !extraDrugs.length) return list;
    for (var i = 0; i < extraDrugs.length; i++) {
      var raw = trimStr(extraDrugs[i]);
      if (!raw || raw.length < 3) continue;
      var parts = raw.split(/[\s,;\/()+]+/);
      for (var j = 0; j < parts.length; j++) {
        var w = trimStr(parts[j]).toLowerCase();
        if (w.length >= 4 && /^[a-z][a-z0-9-]{2,}$/.test(w) && !seen[w]) {
          /* Skip generic non-drug clinical words if passed via intervention string */
          if (/^(?:placebo|control|standard|usual|care|group|cohort|therapy|treatment|intervention|study|trial|active|oral|daily|dose|high|low|none|with|plus|versus)$/.test(w)) continue;
          seen[w] = true;
          list.push(w);
        }
      }
    }
    return list;
  }

  function collectLockSpans(text, extraDrugs) {
    var src = String(text || "");
    var claimed = [];

    function overlaps(start, end) {
      for (var i = 0; i < claimed.length; i++) {
        if (start < claimed[i].end && end > claimed[i].start) return true;
      }
      return false;
    }

    function claim(start, end, kind) {
      if (end <= start) return false;
      if (overlaps(start, end)) return false;
      claimed.push({ start: start, end: end, kind: kind });
      return true;
    }

    function scanRegex(re, kind, checkLeftBoundary) {
      re.lastIndex = 0;
      var m;
      while ((m = re.exec(src)) !== null) {
        if (!m[0]) { re.lastIndex++; continue; }
        var st = m.index;
        var en = st + m[0].length;
        if (checkLeftBoundary && !isLeftNumBoundary(src, st)) continue;
        claim(st, en, kind);
      }
    }

    /* 1. Compound statistical spans (CIs, p values, effect ratios/heterogeneity with values/tokens) */
    scanRegex(/\b\d+(?:\.\d+)?%\s*(?:CI|confidence\s+interval)(?:\s*(?:[:=,]?\s*(?:-?\d+(?:\.\d+)?%?|\{\{run:[^}]+\}\})\s*(?:to|\u2013|-|,|;)\s*(?:-?\d+(?:\.\d+)?%?|\{\{run:[^}]+\}\}))|\s*\(\s*(?:-?\d+(?:\.\d+)?%?|\{\{run:[^}]+\}\})\s*(?:to|\u2013|-|,|;)\s*(?:-?\d+(?:\.\d+)?%?|\{\{run:[^}]+\}\})\s*\))/gi, "ci", true);
    scanRegex(/\b[pP](?:\s+value)?\s*(?:<=|>=|<|>|=)\s*(?:\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|\{\{run:[^}]+\}\})/g, "pvalue", false);
    scanRegex(/\b[pP]\s+\{\{run:[^}]+\}\}/g, "pvalue", false);
    scanRegex(/\b(?:RR|OR|aOR|HR|aHR|MD|WMD|SMD|RD|IRR|NNT|NNH|AUC|SE|SD|IQR|df|tau2|I2|n|k)\s*(?:=|<=|>=|<|>|:)\s*(?:-?\d+(?:\.\d+)?%?|\{\{run:[^}]+\}\})(?:\s*\/\s*(?:-?\d+(?:\.\d+)?%?|\{\{run:[^}]+\}\}))?/g, "stat", false);
    scanRegex(/\b(?:RR|OR|aOR|HR|aHR|MD|WMD|SMD|RD|IRR|I2|tau2)\s+(?:\{\{run:[^}]+\}\}|-?\d+(?:\.\d+)?%?)/g, "stat", false);

    /* 2. Run tokens */
    scanRegex(/\{\{run:[^}]*\}\}/g, "token", false);

    /* 3. Citation markers */
    scanRegex(/\[@[A-Za-z0-9_.:-]+(?:\s*[;,]\s*@?[A-Za-z0-9_.:-]+)*\]/g, "citation", false);
    scanRegex(/\\cite\{[^}]+\}/g, "citation", false);
    scanRegex(/\[[0-9]+(?:\s*[,;\-]\s*[0-9]+)*\]/g, "citation", false);
    scanRegex(/\([A-Z][A-Za-z'\-]+(?:\s+et\s+al\.?)?(?:\s+(?:and|&)\s+[A-Z][A-Za-z'\-]+)?,?\s+(?:19|20)\d{2}[a-z]?(?:\s*;\s*[A-Z][A-Za-z'\-]+(?:\s+et\s+al\.?)?(?:\s+(?:and|&)\s+[A-Z][A-Za-z'\-]+)?,?\s+(?:19|20)\d{2}[a-z]?)*\)/g, "citation", false);

    /* 4. Table, Figure, Appendix, Supplementary references */
    scanRegex(/\b(?:Supplementary\s+(?:Tables?|Figures?|Files?|Appendix|Data)|Tables?|Figures?|Figs?\.|Appendix|eTables?|eFigures?)\s+[A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*(?:\s*(?:and|,|-|to)\s*[A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*)*/g, "ref", false);

    /* 5. Numbers with units / doses */
    scanRegex(/(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\s*(?:to|-)\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)?(?:\s+|-)(?:mg\/kg\/day|mg\/kg\/h|mg\/kg|mcg\/kg\/min|mcg\/kg|ug\/kg|mg\/m2|mg\/dL|mmol\/L|mEq\/L|g\/dL|IU\/L|U\/L|mL\/min\/1\.73\s*m2|mL\/min|mm\s*Hg|mmHg|cmH2O|kPa|mg|mcg|ug|ng|pg|kg|g|mL|L|dL|IU|U|mEq|mmol|mol|mm|cm|km|%|percent|years?|months?|weeks?|days?|hours?|hrs?|minutes?|min|seconds?|sec|bpm|beats\/min|kcal)\b(?:\s*(?:once\s+daily|twice\s+daily|three\s+times\s+daily|daily|BD|TDS|OD|QID|IV|IM|PO|SC|subcutaneously|intravenously|orally)\b)?/gi, "dose_unit", true);

    /* 6. Drug names (dictionary + INN stems + project intervention words) */
    var extra = buildExtraDrugList(extraDrugs);
    var extraSet = {};
    for (var ei = 0; ei < extra.length; ei++) extraSet[extra[ei]] = true;
    var wordRe = /\b[A-Za-z][A-Za-z0-9-]{2,}\b/g;
    var wm;
    while ((wm = wordRe.exec(src)) !== null) {
      var low = wm[0].toLowerCase();
      if (DRUG_SET[low] || extraSet[low]) {
        claim(wm.index, wm.index + wm[0].length, "drug");
      }
    }
    scanRegex(INN_SUFFIX_RE, "drug", false);

    /* 7. Clinical alphanumeric identifiers containing digits (COVID-19, SARS-CoV-2, HbA1c, IL-6, I2, tau2) and any remaining numbers */
    scanRegex(/\b[A-Za-z]+(?:-[A-Za-z]+)*[-/]?\d+[A-Za-z0-9./-]*\b/g, "code", false);
    scanRegex(/(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?/g, "number", true);
    /* Any isolated stray digit inside words/symbols not yet claimed */
    scanRegex(/\d+/g, "number", false);

    claimed.sort(function (a, b) { return a.start - b.start; });
    return claimed;
  }

  function lockText(text, opts) {
    var src = String(text || "");
    var o = opts || {};
    var startIndex = typeof o.startIndex === "number" ? o.startIndex : 0;
    var spans = collectLockSpans(src, o.extraDrugs);
    var out = [];
    var items = [];
    var map = {};
    var order = [];
    var cursor = 0;
    var nextIdx = startIndex;

    for (var i = 0; i < spans.length; i++) {
      var sp = spans[i];
      if (sp.start > cursor) out.push(src.slice(cursor, sp.start));
      var ph = encodeLockId(nextIdx++);
      var val = src.slice(sp.start, sp.end);
      out.push(ph);
      items.push({ placeholder: ph, value: val, kind: sp.kind });
      map[ph] = val;
      order.push(ph);
      cursor = sp.end;
    }
    if (cursor < src.length) out.push(src.slice(cursor));

    return {
      original: src,
      masked: out.join(""),
      items: items,
      map: map,
      order: order,
      nextIndex: nextIdx
    };
  }

  function splitParagraphs(text) {
    var src = String(text == null ? "" : text);
    if (!src) return { paragraphs: [], separators: [], leading: "", trailing: "" };
    var leadM = src.match(/^(\s*\r?\n+)/);
    var leading = leadM ? leadM[1] : "";
    var body = leading ? src.slice(leading.length) : src;
    var trailM = body.match(/(\r?\n+\s*)$/);
    var trailing = trailM ? trailM[1] : "";
    if (trailing) body = body.slice(0, body.length - trailing.length);
    if (!body) return { paragraphs: [], separators: [], leading: leading, trailing: trailing };

    /* Prefer blank-line paragraph split when present; fall back to single-newline split
     * so structured Abstracts ("Objective: ...\nMethods: ...") diff per block cleanly. */
    var useBlank = /\r?\n[ \t]*\r?\n/.test(body);
    var re = useBlank ? /(\r?\n[ \t]*\r?\n+)/g : /(\r?\n+)/g;
    var parts = body.split(re);
    var paragraphs = [];
    var separators = [];
    for (var i = 0; i < parts.length; i++) {
      if (i % 2 === 0) paragraphs.push(parts[i]);
      else separators.push(parts[i]);
    }
    return {
      paragraphs: paragraphs,
      separators: separators,
      leading: leading,
      trailing: trailing
    };
  }

  function joinParagraphs(splitObj, paraTexts) {
    var list = paraTexts || [];
    var seps = splitObj.separators || [];
    var out = [splitObj.leading || ""];
    for (var i = 0; i < list.length; i++) {
      out.push(list[i]);
      if (i < seps.length) out.push(seps[i]);
    }
    out.push(splitObj.trailing || "");
    return out.join("");
  }

  function lockParagraphs(text, opts) {
    var o = opts || {};
    var splitObj = splitParagraphs(text);
    var nextIdx = typeof o.startIndex === "number" ? o.startIndex : 0;
    var lockedParas = [];
    var allMap = {};
    var allOrder = [];

    for (var i = 0; i < splitObj.paragraphs.length; i++) {
      var res = lockText(splitObj.paragraphs[i], {
        startIndex: nextIdx,
        extraDrugs: o.extraDrugs
      });
      nextIdx = res.nextIndex;
      lockedParas.push({
        index: i,
        original: res.original,
        masked: res.masked,
        items: res.items,
        map: res.map,
        order: res.order
      });
      for (var k = 0; k < res.order.length; k++) {
        var ph = res.order[k];
        allMap[ph] = res.map[ph];
        allOrder.push(ph);
      }
    }

    return {
      original: String(text == null ? "" : text),
      paragraphs: lockedParas,
      separators: splitObj.separators,
      leading: splitObj.leading,
      trailing: splitObj.trailing,
      allMap: allMap,
      allOrder: allOrder,
      nextIndex: nextIdx
    };
  }

  function maskRunTokensForCheck(text) {
    return String(text || "").replace(/\{\{run:[^}]*\}\}/g, " ");
  }

  function addBag(bag, key) {
    bag[key] = (bag[key] || 0) + 1;
  }

  function sameObjBag(a, b) {
    var ak = Object.keys(a);
    var bk = Object.keys(b);
    if (ak.length !== bk.length) return false;
    for (var i = 0; i < ak.length; i++) {
      if (a[ak[i]] !== b[ak[i]]) return false;
    }
    return true;
  }

  function tokenBagOf(text) {
    var bag = {};
    var re = /\{\{run:[^}]*\}\}/g;
    var s = String(text || "");
    var m;
    while ((m = re.exec(s)) !== null) addBag(bag, m[0]);
    return bag;
  }

  function numberBagOf(text) {
    var bag = {};
    var s = maskRunTokensForCheck(text);
    var re = /(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?/g;
    var m;
    while ((m = re.exec(s)) !== null) {
      if (!isLeftNumBoundary(s, m.index)) continue;
      addBag(bag, m[0]);
    }
    return bag;
  }

  function citeBagOf(text) {
    var bag = {};
    var s = maskRunTokensForCheck(text);
    var m;
    var keyRe = /\[@([A-Za-z0-9_.:-]+(?:\s*[;,]\s*@?[A-Za-z0-9_.:-]+)*)\]|\\cite\{([^}]+)\}/g;
    while ((m = keyRe.exec(s)) !== null) {
      var raw = m[1] || m[2] || "";
      var parts = raw.split(/[;,]/);
      for (var i = 0; i < parts.length; i++) {
        var k = trimStr(parts[i]).replace(/^@/, "");
        if (k) addBag(bag, "k:" + k);
      }
    }
    var numRe = /\[([0-9]+(?:\s*[,;\-]\s*[0-9]+)*)\]/g;
    while ((m = numRe.exec(s)) !== null) {
      addBag(bag, "n:" + m[1].replace(/\s+/g, ""));
    }
    var ayRe = /\(([A-Z][A-Za-z'\-]+(?:\s+et\s+al\.?)?(?:\s+(?:and|&)\s+[A-Z][A-Za-z'\-]+)?,?\s+(?:19|20)\d{2}[a-z]?)\)/g;
    while ((m = ayRe.exec(s)) !== null) {
      addBag(bag, "y:" + m[1].toLowerCase().replace(/\s+/g, " "));
    }
    return bag;
  }

  function tableFigBagOf(text) {
    var bag = {};
    var s = String(text || "");
    var re = /\b(?:Supplementary\s+(?:Tables?|Figures?|Files?|Appendix|Data)|Tables?|Figures?|Figs?\.|Appendix|eTables?|eFigures?)\s+[A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*/gi;
    var m;
    while ((m = re.exec(s)) !== null) {
      addBag(bag, m[0].toLowerCase().replace(/\s+/g, " "));
    }
    return bag;
  }

  function drugBagOf(text, extraDrugs) {
    var bag = {};
    var s = maskRunTokensForCheck(text);
    var extra = buildExtraDrugList(extraDrugs);
    var extraSet = {};
    for (var ei = 0; ei < extra.length; ei++) extraSet[extra[ei]] = true;
    var wordRe = /\b[A-Za-z][A-Za-z0-9-]{2,}\b/g;
    var wm;
    while ((wm = wordRe.exec(s)) !== null) {
      var low = wm[0].toLowerCase();
      if (DRUG_SET[low] || extraSet[low]) addBag(bag, low);
    }
    INN_SUFFIX_RE.lastIndex = 0;
    var sm;
    while ((sm = INN_SUFFIX_RE.exec(s)) !== null) {
      var slow = sm[0].toLowerCase();
      if (!DRUG_SET[slow] && !extraSet[slow]) addBag(bag, slow);
    }
    return bag;
  }

  function countWords(text) {
    var m = trimStr(text).match(/\S+/g);
    return m ? m.length : 0;
  }

  function stripEmDashesInProse(text) {
    return String(text || "")
      .replace(/\s*\u2014\s*/g, ", ")
      .replace(/\s*\u2013\s*/g, " - ");
  }

  function verifyAndRestoreOne(lockItem, rewrittenMasked, opts) {
    var o = opts || {};
    if (typeof rewrittenMasked !== "string") {
      return { ok: false, error: "The humanizer returned non-text output." };
    }
    var cleanMasked = stripEmDashesInProse(rewrittenMasked);
    var orig = String(lockItem.original || "");
    if (!orig.trim()) {
      return trimStr(cleanMasked) ? { ok: false, error: "The humanizer added text to an empty paragraph." } : { ok: true, text: orig };
    }
    if (!cleanMasked.trim()) {
      return { ok: false, error: "The humanizer returned an empty paragraph." };
    }

    /* 1. Zero digits may appear in masked output (all original numbers were locked in digit-free placeholders) */
    if (/\d/.test(cleanMasked)) {
      return { ok: false, error: "The humanizer output added or altered a number." };
    }

    /* 2. No raw run tokens, citations, or Table/Figure refs outside placeholders */
    if (/\{\{run:/i.test(cleanMasked) || /\[@[A-Za-z0-9_.:-]+/.test(cleanMasked) || /\\cite\{/.test(cleanMasked)) {
      return { ok: false, error: "The humanizer output altered or added a citation or result token." };
    }

    /* 3. Exact 1:1 placeholder check */
    var phRe = /\[\[LK_[A-Z]+\]\]/g;
    var seenCounts = {};
    var m;
    while ((m = phRe.exec(cleanMasked)) !== null) {
      var ph = m[0];
      if (!Object.prototype.hasOwnProperty.call(lockItem.map, ph)) {
        return { ok: false, error: "The humanizer output invented an unknown placeholder." };
      }
      seenCounts[ph] = (seenCounts[ph] || 0) + 1;
    }
    if (/\[\[LK_/i.test(cleanMasked.replace(/\[\[LK_[A-Z]+\]\]/g, ""))) {
      return { ok: false, error: "The humanizer output corrupted a locked placeholder." };
    }
    for (var i = 0; i < lockItem.order.length; i++) {
      var expected = lockItem.order[i];
      if (seenCounts[expected] !== 1) {
        return { ok: false, error: "The humanizer output dropped, changed, or duplicated a locked item (number, citation, token, drug, or reference)." };
      }
    }

    /* 4. Restore placeholders back to exact original substrings */
    var restored = cleanMasked.replace(/\[\[LK_[A-Z]+\]\]/g, function (phKey) {
      return lockItem.map[phKey];
    });

    /* 5. Belt-and-suspenders post-restoration invariant verification */
    if (!sameObjBag(tokenBagOf(orig), tokenBagOf(restored))) {
      return { ok: false, error: "A {{run:...}} result token changed after restoration." };
    }
    if (!sameObjBag(numberBagOf(orig), numberBagOf(restored))) {
      return { ok: false, error: "A number changed or was added after restoration." };
    }
    if (!sameObjBag(citeBagOf(orig), citeBagOf(restored))) {
      return { ok: false, error: "A citation marker changed or was added after restoration." };
    }
    if (!sameObjBag(tableFigBagOf(orig), tableFigBagOf(restored))) {
      return { ok: false, error: "A table or figure reference changed or was added." };
    }
    if (!sameObjBag(drugBagOf(orig, o.extraDrugs), drugBagOf(restored, o.extraDrugs))) {
      return { ok: false, error: "A drug name was dropped, changed, or added." };
    }

    /* 6. Academic register & content retention checks */
    if (/\b(?:I'm|let's|honestly|here's the thing|real talk|you might be wondering|certainly!|great question|of course!|let me know|would you like)\b/i.test(restored) &&
        !/\b(?:I'm|let's|honestly|here's the thing|real talk|you might be wondering|certainly!|great question|of course!|let me know|would you like)\b/i.test(orig)) {
      return { ok: false, error: "The humanizer output broke academic register with conversational phrasing." };
    }
    var origWords = countWords(orig);
    var newWords = countWords(restored);
    if (origWords >= 18 && newWords < Math.floor(origWords * 0.45)) {
      return { ok: false, error: "The humanizer output removed too much content from a paragraph." };
    }

    return { ok: true, text: restored };
  }

  function restoreAndVerify(locked, rewrittenInput, opts) {
    if (!locked) return { ok: false, error: "Missing lock state." };
    if (typeof locked.masked === "string" && typeof rewrittenInput === "string") {
      return verifyAndRestoreOne(locked, rewrittenInput, opts);
    }
    var paras = locked.paragraphs || [];
    var outArr = Array.isArray(rewrittenInput) ? rewrittenInput : (rewrittenInput && Array.isArray(rewrittenInput.paragraphs) ? rewrittenInput.paragraphs : null);
    if (!outArr || outArr.length !== paras.length) {
      return { ok: false, error: "The humanizer returned " + (outArr ? outArr.length : 0) + " paragraphs, expected " + paras.length + "." };
    }
    var restoredList = [];
    var tellsList = [];
    for (var i = 0; i < paras.length; i++) {
      var entry = outArr[i];
      var mText = typeof entry === "string" ? entry : (entry && typeof entry.after === "string" ? entry.after : (entry && typeof entry.text === "string" ? entry.text : null));
      var res = verifyAndRestoreOne(paras[i], mText, opts);
      if (!res.ok) {
        return { ok: false, error: "Paragraph " + (i + 1) + ": " + res.error, paragraphIndex: i };
      }
      restoredList.push(res.text);
      tellsList.push(entry && Array.isArray(entry.tellsRemoved) ? entry.tellsRemoved : []);
    }
    return {
      ok: true,
      text: joinParagraphs(locked, restoredList),
      paragraphs: restoredList,
      tellsByParagraph: tellsList
    };
  }

  /* Deterministic AI-tell detector (for UI preview & unit checks) */
  function detectAiTells(text) {
    var s = String(text || "");
    if (!s.trim()) return [];
    var found = [];
    var seen = {};
    function add(id, snippet) {
      if (seen[id]) return;
      seen[id] = true;
      found.push({ id: id, label: REASON_MAP[id] || id, snippet: snippet || "" });
    }
    var checks = [
      { id: "not_x_but_y", re: /\b(?:not\s+(?:just|only|merely)\s+[^.;:]{2,60}\s*,?\s*but\s+(?:also\s+)?[^.;:]{2,60}|this\s+does\s+not\s+mean\s+[^.]{2,60}\.\s*it\s+means\b)/i },
      { id: "one_line_closer", re: /(?:^|\n)\s*(?:Overall|Ultimately|In summary|Taken together),?\s+(?:these findings|this study|this work)\s+(?:highlight|underscore|demonstrate|show)\s+the\s+importance\b/i },
      { id: "deep_saying", re: /\b(?:at its core|what (?:truly|really) matters|the heart of the matter|the deeper issue|the real question is)\b/i },
      { id: "staged_runup", re: /\b(?:it is important to note that|it should be noted that|let us examine|let's dive in|without further ado|here is the thing)\b/i },
      { id: "straw_objection", re: /\b(?:while some might argue|one might be tempted to|this is not to say that|you might think)\b/i },
      { id: "stock_ai_word", re: /\b(?:delve|delving|tapestry|realm|leverage|leveraging|underscore|underscores|underscoring|pivotal|intricate|intricacies|testament|garner|garnered|foster|fostering|beacon|cornerstone|paradigm|holistic|multifaceted|meticulous|meticulously|showcase|showcasing)\b/i },
      { id: "inflated_significance", re: /\b(?:stands as a testament|pivotal moment|plays a key role|indelible mark|evolving landscape|groundbreaking|game-changer|step in the right direction|future outlook|exciting times ahead)\b/i },
      { id: "stacked_qualifier", re: /\b(?:could potentially|might arguably|it is also possible that|in some cases it may)\b/i },
      { id: "shallow_ing", re: /,\s*(?:highlighting|underscoring|emphasizing|reflecting|symbolizing|cultivating|fostering|showcasing)\s+(?:the|its|their|a)\b/i },
      { id: "borrowed_authority", re: /\b(?:experts agree that|it is widely (?:known|recognized|acknowledged) that|observers have cited)\b/i },
      { id: "avoiding_copula", re: /\b(?:serves as a|stands as a|functions as a|operates as a)\b/i },
      { id: "chatbot_residue", re: /\b(?:certainly!|of course!|here is the revised|hope this helps|let me know if)\b/i },
      { id: "em_dash", re: /[\u2014\u2013]/ }
    ];
    for (var i = 0; i < checks.length; i++) {
      var m = s.match(checks[i].re);
      if (m) add(checks[i].id, m[0]);
    }
    return found;
  }

  function buildSystemPrompt(spelling) {
    var sp = spelling === "American" ? "American" : "British";
    return [
      "You are an academic medical editor removing AI-writing tells for readability.",
      "Rules adapted from blader/humanizer (MIT), strictly constrained for clinical manuscripts:",
      "RETURN ONLY valid JSON: {\"paragraphs\":[{\"index\":0,\"after\":\"...\",\"tellsRemoved\":[\"...\"]}]}.",
      "HARD SAFETY RULES (violating ANY rule causes automatic rejection):",
      "1. Preserve every [[LK_...]] placeholder VERBATIM, in the exact same count, inside the exact same paragraph index.",
      "2. NEVER add, remove, round, or alter any number, digit, unit, p value, confidence interval, statistic, drug name, dose, citation, {{run:...}} token, or table/figure reference.",
      "3. NEVER invent facts, examples, mechanisms, opinions, or claims not already present in that paragraph.",
      "4. Preserve the exact number and order of paragraphs (1-to-1 with input). If a paragraph has no AI tells, return it unchanged with tellsRemoved: [].",
      "5. Keep formal academic medical register (" + sp + " English). NEVER use first-person chat ('I think', 'let us', 'honestly'), contractions, casual idioms, or exclamation marks.",
      "6. NEVER output em dashes or en dashes; use commas, parentheses, or split sentences.",
      "7. Do NOT alter or remove any AI-use disclosure statement.",
      "AI TELLS TO REMOVE (only when present; keep meaning intact):",
      "- Staging: 'not just X, but Y' contrasts, dramatic one-line summary closers that restate the prior sentence, pseudo-deep sayings ('at its core', 'what truly matters'), staged run-ups ('it is important to note that'), straw objections ('one might be tempted to').",
      "- Rhythm: forced triads (gratuitous 3-adjective lists), repeated identical sentence openings (3+ in a row), stacked hedges ('could potentially', 'might arguably'), hyphenated filler pairs.",
      "- Inflation: stock AI words (delve, tapestry, realm, leverage, pivotal, crucial, intricate, underscore, foster, garner, testament, paradigm, holistic, multifaceted, meticulous, showcase, landscape), inflated significance ('plays a key role', 'stands as a testament'), shallow '-ing' participial tails (', highlighting...', ', underscoring...'), sales phrasing, vague borrowed authority ('experts agree'), avoiding plain 'is/are/has' ('serves as').",
      "- Residue: any chatbot wrapper, decorative bolding inside prose, or meta-commentary about the document itself."
    ].join("\n");
  }

  function buildUserPrompt(lockedObj, opts) {
    var o = opts || {};
    var paras = (lockedObj && lockedObj.paragraphs) || [];
    var payload = [];
    for (var i = 0; i < paras.length; i++) {
      payload.push({ index: paras[i].index, text: paras[i].masked });
    }
    return [
      "Section: " + (o.sectionHeading || o.sectionId || "Manuscript passage"),
      "Journal: " + (o.journalId || "General medical journal"),
      "Input paragraphs (keep [[LK_...]] placeholders exact and unchanged inside each same index):",
      JSON.stringify(payload)
    ].join("\n");
  }

  var api = {
    ATTRIBUTION: ATTRIBUTION,
    TELL_PATTERNS: TELL_PATTERNS,
    REASON_MAP: REASON_MAP,
    DRUG_WORDS: DRUG_WORDS,
    lockText: lockText,
    lockParagraphs: lockParagraphs,
    splitParagraphs: splitParagraphs,
    joinParagraphs: joinParagraphs,
    restoreAndVerify: restoreAndVerify,
    detectAiTells: detectAiTells,
    buildSystemPrompt: buildSystemPrompt,
    buildUserPrompt: buildUserPrompt,
    tokenBagOf: tokenBagOf,
    numberBagOf: numberBagOf,
    citeBagOf: citeBagOf,
    tableFigBagOf: tableFigBagOf,
    drugBagOf: drugBagOf
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (G) {
    G.SMD_RMD_HUMANIZER = api;
    if (G.SMD_RESEARCH) G.SMD_RESEARCH.humanizer = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
