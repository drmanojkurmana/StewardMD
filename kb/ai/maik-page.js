/* maik-page.js - window.SMD_MAIK_PAGE. A question about a patient is answered with the sections of our page that it asks for, word for word (2026-12-25).
 * On 100 ordinary ward questions a medical reviewer passed 25 answers and called 55 unsafe: the 4B model gave calcium for a calcium of 13.8 and oxytocin in
 * units for milliunits. With the right page's own sections 73 passed and 13 were unsafe. The model names the illness and picks the page, nothing more. */
(function (root) {
  "use strict";
  var CHARS = 3400, CHOICES = 8;
  var ADM = /\b(?:admit\w*|admission|inpatient|outpatient|discharg\w*|refer\w*|send home|same[- ]day|icu)\b/i;
  var TEST = /\b(?:tests?|ct|mri|ultrasound|usg|ecg|x-?ray|culture|serolog\w*|pcr|biops\w*|levels?|glucose|lactate|ph|echo\w*|microscopy|assay|audiometry|scan)\b/i;
  var FAIL = /\b(?:second|2nd|third|refractory|resistan\w*|fail\w*|not (?:improv|respond|control|settl|stop)\w*|no (?:response|improvement)|persist\w*|if .{0,60}(?:continu\w*|remain\w*|still|unless)|escalat\w*|rescue|last resort|repeat)\b/i;
  var WATCH = /\b(?:monitor\w*|watch|recheck|observe|complication\w*|check .{0,30}(?:every|hourly|daily)|red flags?)\b/i;
  var FORBID = /^\W*(?:do not|don'?t|avoid|never|no |strictly avoid|must not)\b/i;
  /** "No IV access: buccal midazolam" and "No visual symptoms: prednisolone 40 mg" say what to do. 55 such lines were shown under "Avoid" (blind review, 2026-12-25). */
  function forbids(t) { return FORBID.test(t) && !/^\W*no\b[^.;]{0,140}?:/i.test(t); }
  var ASKS = [
    [/\b(?:dos(?:e|es|ages?)|kitn[aei]|how (?:much|many)|duration|course|regimen|painkiller|antidote|vials?|units|infusion|fluids?|what to (?:give|start)|(?:which|what|first|kaunsi|kaun si) (?:iv |oral )?(?:drugs?|antibiotics?|inhaler|antifungal|antipsychotic|dawai?|medicines?|tablets?|injections?|insulin|steroids?|vitamins?|treatment)|kya (?:du|de|dein|dena))\b/i, ["drugs"]],
    [/\b(?:tests?|labs?|confirm\w*|investigat\w*|scan|imaging|evaluate|cultures?|what to (?:check|send|order))\b/i, ["tests"]],
    [/\b(?:admit|admission|refer\w*|transfer|discharge|send home)\b/i, ["admit"]],
    [/\b(?:first steps?|immediate(?:ly)?|right now|sabse pehle|abhi|what (?:to do |to give |do i do )?(?:first|now)|how fast|before (?:the )?(?:\w+ )?(?:doctor|surgeon|surgery|theatre|endoscopy))\b/i, ["first"]],
    [/\b(?:next|not (?:improving|settling)|failed|despite|refractory|persist\w*|nahi (?:ruka|mila)|aage)\b/i, ["next"]],
    [/\b(?:watch|warning|red flags?|complications?|reactions?|monitor|observe|vitals|target)\b/i, ["watch"]],
    [/\b(?:avoid|what to stop)\b/i, ["avoid"]]
  ];
  function asks(q) { var p = []; ASKS.forEach(function (a) { if (a[0].test(q)) p = p.concat(a[1]); }); return p; }
  /** The answer. d: the page. sims: how close each of its lines is to the question, in page order. others: names of the next likely pages, when the model had to
   *  choose: for a worst-ever headache with a normal CT it chose tension headache, and subarachnoid haemorrhage was the search's first page. */
  function answer(d, sims, q, kid, others, brief) {
    var n = 0, S = (d.sections || []).map(function (s) { return { k: s.kind, title: s.title, items: (s.items || []).map(function (t) { return { t: String(t), s: sims[n] || 0, n: n++, k: s.kind }; }) }; }), used = {}, out = [], size = 0;
    function every(re, kinds) { var r = []; S.forEach(function (s) { if (s.k !== "pitfalls" && (!kinds || kinds.test(s.k))) r = r.concat(s.items.filter(function (i) { return re.test(i.t); })); }); return r; }
    function add(title, items, max) {
      items = items.filter(function (i) { return !used[i.t]; });
      if (items.length > max) { var keep = items.slice().sort(function (a, b) { return b.s - a.s; }).slice(0, max); items = items.filter(function (i) { return keep.indexOf(i) >= 0; }); }   // the closest lines, in the page's order
      items = items.filter(function (i) { used[i.t] = 1; return (size += i.t.length) < (brief ? 700 : CHARS); });
      if (items.length) out.push("**" + title + "**\n" + items.map(function (i) { return "- " + i.t; }).join("\n"));
    }
    function kind(k, max) { S.forEach(function (s) { if (s.k === k) add(s.title, s.items, max || 7); }); }
    function near(k, how, max) {   // the sections of a kind that are closest to the question, each under its own name
      var L = S.filter(function (s) { return s.k === k && s.items.length; }).map(function (s) { return [Math.max.apply(null, s.items.map(function (i) { return i.s; })), s]; }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, how).map(function (x) { return x[1]; });
      S.forEach(function (s) { if (L.indexOf(s) >= 0) add(s.title, s.items, max); });
    }
    function has(k) { return S.some(function (s) { return s.k === k; }); }
    function first() { if (has("immediate")) kind("immediate", 8); else { near("recognise", 1, 4); near("treatment", 1, 5); } }
    var want = asks(q); if (!want.length) want = ["first"];
    want.forEach(function (w) {
      if (w === "drugs") {
        var rows = (d.drugs || []).filter(function (x) {
          var child = /\b(?:child\w*|paediatric|pediatric|infants?|neonat\w*)\b/i.test(x.name), adult = /\badults?\b/i.test(x.name);
          return (kid ? !adult : !child) && (/pregnan/i.test(q) || !/^pregnan/i.test(x.name));
        }).map(function (x, i) { return { t: x.name + ": " + x.dose + (x.notes ? ". " + x.notes : ""), s: -i, n: i }; });
        add("Doses", rows, 7); near("treatment", rows.length ? 1 : 2, 5);
      } else if (w === "next") {   // the urgent steps lead: "NIV failing, what next" began with immunotherapy and never said to intubate (blind review, 2026-12-25)
        kind("escalate", 5); near("immediate", 1, 4); add("Next steps on this page", every(FAIL, /^(?:immediate|treatment|escalate|special)$/), 6); near("treatment", 1, 5); if (!has("treatment") && !has("escalate")) first();
      }
      else if (w === "tests") { kind("investigations"); if (!has("investigations")) { add("Tests", every(TEST, /^(?:immediate|recognise|treatment)$/), 6); near("recognise", 1, 4); } }
      else if (w === "admit") { kind("escalate"); add("Admit, refer or discharge", every(ADM, /^(?!disposition)/), 6); kind("disposition"); }
      else if (w === "watch") { kind("monitoring"); kind("escalate", 5); add("Watch for", every(WATCH), 4); }
      else if (w === "avoid") { kind("pitfalls"); add("Avoid", every({ test: forbids }), 5); }
      else first();
    });
    if (!out.length) first();
    if (brief) return "**If it is " + short(d.title) + ":** " + (d.summary || "") + (out.length ? "\n\n" + out.join("\n\n") : "");
    return "**From the StewardMD page \"" + d.title + "\"**\n" + (others && others.length ? "**If it is not this illness, consider:** " + others.join(", ") + "\n" : "") + (d.summary ? "**In short:** " + d.summary + "\n" : "") + "\n" + out.join("\n\n") + "\n\nReference: StewardMD Knowledge Base.";
  }
  /** The search alone is sure: a wide lead, or a smaller one that the keyword page shares (34 of 36 right on 100 questions). */
  function sure(L) { return L.length > 1 && (L[0].score - L[1].score >= 0.1 || L[0].sure && L[0].score - L[1].score >= 0.04); }
  var SYSTEM = "You are an experienced physician.";
  function choose(q, titles) {
    return "Patient:\n" + q + "\n\nPages in the hospital guide:\n" + titles.map(function (t, i) { return (i + 1) + ". " + t; }).join("\n") + "\n0. None of these fits this patient\n\nFirst write the most likely diagnosis in a few words, then the number of the page for this patient.\nDiagnosis: ...\nPage: ...";
  }
  function chosen(text, n) { var m = /Page:?\**\s*(\d+)/i.exec(text || ""), k = m ? +m[1] : 0; return k > 0 && k <= n ? k - 1 : -1; }
  function stems(t) { return (String(t).toLowerCase().replace(/ae|oe/g, "e").match(/[a-z0-9]{3,}/g) || []).filter(function (x) { return !/^(?:the|and|for|with|from|due|likely|suspected|adults?|child\w*)$/.test(x); }).map(function (x) { return x.slice(0, 7); }); }
  var LOOSE = /^(?:acute|chronic|severe|disease|syndrom|infecti|poisoni|pain|loss|sudden)$/;
  /** The illness the model wrote, when the page it then chose is about something else: it wrote "Diphtheria", diphtheria was not on the list, and it took enteric fever. */
  function otherName(text, title) {
    var m = /Diagnosis:?\**\s*([^\n]*)/i.exec(text || ""), dx = m ? m[1].replace(/[*]/g, "").trim() : "", main = dx.split(/[(\u2013;]| - | with | secondary | due | or /)[0], T = stems(title);
    return dx && !stems(main).some(function (x) { return !LOOSE.test(x) && T.indexOf(x) >= 0; }) ? dx : "";
  }
  /** The page whose name, or one of its other names, is wholly in the illness written: "sudden sensorineural hearing loss" is "Sudden hearing loss". */
  function byName(dx, pages) {
    var D = stems(dx), best = null, most = 0;
    pages.forEach(function (p) {
      [String(p.title).split(/[:(]/)[0]].concat(p.aliases || []).forEach(function (n) {
        var w = stems(n), len = w.join("").length; if (!w.length || len < 5 || w.every(function (x) { return LOOSE.test(x); }) || w.some(function (x) { return D.indexOf(x) < 0; })) return;
        if (len > most) { most = len; best = p; }
      });
    });
    return best;
  }
  /** A page's name without its brackets and subtitle. "Acute (decompensated) heart failure" was cut to "Acute". */
  function short(t) { return String(t).replace(/\s*\([^)]*\)/g, "").split(/[:(]/)[0].trim(); }
  /** Two pages that may fit: names only. With each page's own steps shown, 17 of 22 such answers were unsafe on patients with a second problem; with the names alone none of 9 was (blind review, 2026-12-26). */
  function unsure(a, b) {
    return "**MaiK is not sure which illness this is.** It could be:\n- " + a + "\n- " + b + "\n\nAsk again and name the illness you suspect. MaiK will then show the StewardMD page for it. If the patient is unstable, treat that first and call for help.\n\nReference: StewardMD Knowledge Base.";
  }
  /** Today's problem: the question without the old illnesses, the long-term drugs and the place. "COPD, ascending leg weakness since yesterday" opened the COPD page and
   *  "on warfarin, open tibia fracture" the high INR page. The page search reads both: the right page came first for 73 of 100 such patients, against 63 (2026-12-25). */
  var ILL = "(?:copd|asthma|ckd|chronic kidney disease|diabet\\w*|t[12]dm|dm|htn|hypertens(?:ion|ive)|cad|ihd|af|atrial fibrillation|hiv|cirrhosis|cirrhotic|ascites|ascitic|epilep\\w*|dementia|parkinson\\w*|sle|ra|rheumatoid arthritis|hypothyroid\\w*|bph|glaucoma|tb|tuberculosis|copd|heart failure|peptic ulcer|cancer|malignancy|obes\\w*|anaemia|anemia|depression|bulimia|smoker|alcoholic|asthmatic|gout|psoriasis|hepatitis [bc]|gastritis|old age)",
    DRUG = "(?:warfarin|apixaban|dabigatran|rivaroxaban|aspirin|clopidogrel|dapt|steroids?|prednisolone|methotrexate|insulin|metformin|telmisartan(?: \\d+)?|amlodipine|digoxin|lithium|phenytoin|valproate|rifampicin|tacrolimus|haloperidol|[a-z]{5,}(?:pril|sartan|olol|statin))",
    OLD = [new RegExp("\\b(?:known(?: case of)?|k\\/?c\\/?o|h\\/o|history of|past|old|prior|previous|long[- ]?standing|chronic|underlying|background|also has|has|with|and|on treatment for)\\s+(?:\\w+\\s+)?" + ILL + "(?:\\s*(?:stage|grade|class|-)?\\s*\\d[ab]?)?(?:\\s+history)?\\b", "ig"), new RegExp("\\b(?:on|taking|takes|received)\\s+(?:long[- ]term\\s+)?" + DRUG + "(?:\\s+for\\s+\\w+)?\\b", "ig"), new RegExp("\\b" + ILL + "(?:\\s*(?:stage|grade|class|-)?\\s*\\d[ab]?)?\\s*(?=,|\\bpatient\\b|\\bwoman\\b|\\bman\\b)", "ig"), /\b(?:at|in|on) (?:a )?(?:rural|night|district|remote)[\w ]{0,20}(?:clinic|phc|chc|duty|shift|hospital|opd|er|ward|casualty)\b|\b(?:rural|night) (?:phc|chc|clinic|duty|shift|er|ward|opd)\b|\b(?:incomplete|adhoori|no old|unknown) (?:history|records?|vaccine \w+)\b|\bhistory adhoori hai\b/ig];
  function today(q) {
    var t = String(q); OLD.forEach(function (p) { t = t.replace(p, " "); }); t = t.replace(/\s+/g, " ").replace(/ ,/g, ",");
    var left = (t.replace(/\b(?:what|which|how|when|should|admit|refer|discharge|dose|first|steps|next|test|tests|confirm|avoid|watch|for|the|and|now|abhi|kya|\d+\w*)\b/gi, " ").match(/[a-z]{4,}/gi) || []).length;
    return left >= 3 ? t : String(q);   // nothing but the old illness: it is the question
  }
  root.SMD_MAIK_PAGE = { today: today, forbids: forbids, short: short, unsure: unsure, asks: asks, answer: answer, sure: sure, SYSTEM: SYSTEM, choose: choose, chosen: chosen, otherName: otherName, byName: byName, CHOICES: CHOICES };
  if (typeof module !== "undefined" && module.exports) module.exports = root.SMD_MAIK_PAGE;
})(typeof window !== "undefined" ? window : this);
