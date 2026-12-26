/* maik-page.js - window.SMD_MAIK_PAGE. A question about a patient is answered with the sections of our page that it asks for, word for word (2026-12-25).
 * On 100 ordinary ward questions a medical reviewer passed 25 answers and called 55 unsafe: the 4B model gave calcium for a calcium of 13.8 and oxytocin in
 * units for milliunits. With the right page's own sections 73 passed and 13 were unsafe. The model names the illness and picks the page, nothing more. */
(function (root) {
  "use strict";
  var CHARS = 3400, ALSO = 2400, CHOICES = 8;
  var ADM = /\b(?:admit\w*|admission|inpatient|outpatient|discharg\w*|refer\w*|send home|same[- ]day|icu)\b/i;
  var TEST = /\b(?:tests?|ct|mri|ultrasound|usg|ecg|x-?ray|culture|serolog\w*|pcr|biops\w*|levels?|glucose|lactate|ph|echo\w*|microscopy|assay|audiometry|scan)\b/i;
  var FAIL = /\b(?:second|2nd|third|refractory|resistan\w*|fail\w*|not (?:improv|respond|control|settl|stop)\w*|no (?:response|improvement)|persist\w*|if .{0,60}(?:continu\w*|remain\w*|still|unless)|escalat\w*|rescue|last resort|repeat)\b/i;
  var WATCH = /\b(?:monitor\w*|watch|recheck|observe|complication\w*|check .{0,30}(?:every|hourly|daily)|red flags?)\b/i;
  var FORBID = /^\W*(?:do not|don'?t|avoid|never|no |strictly avoid|must not)\b/i;
  /** "No IV access: buccal midazolam" and "No visual symptoms: prednisolone 40 mg" say what to do. 55 such lines were shown under "Avoid" (blind review, 2026-12-25). */
  function forbids(t) { return FORBID.test(t) && !/^\W*no\b[^.;]{0,140}?:/i.test(t); }
  var ASKS = [
    [/\b(?:dos(?:e|es|ages?)|kitn[aei]|how (?:much|many)|duration|course|regimen|painkiller|antidote|vials?|units|infusion|fluids?|what to (?:give|start)|(?:which|what|first|kaunsi|kaun si) (?:iv |oral )?(?:drugs?|antibiotics?|inhaler|antifungal|antipsychotic|dawai?|medicines?|tablets?|injections?|insulin|steroids?|vitamins?|treatment)|kya (?:du|de|dein|dena)|(?:which|what|kaunsi|kaunse) [\w-]+(?: [\w-]+)? (?:drugs?|drops|cream|ointment|analgesic|suppressor)|drugs in order|how often)\b/i, ["drugs"]],
    [/\b(?:tests?|labs?|confirm\w*|investigat\w*|scan|imaging|evaluate|cultures?|what to (?:check|send|order))\b/i, ["tests"]],
    [/\b(?:admit|admission|refer\w*|transfer|discharge|send home)\b/i, ["admit"]],
    [/\b(?:first (?:[a-z]+ )?steps?|pehle kya|kya steps|immediate(?:ly)?|right now|sabse pehle|abhi|what (?:to do |to give |do i do )?(?:first|now)|how fast|before (?:the )?(?:\w+ )?(?:doctor|surgeon|surgery|theatre|endoscopy))\b/i, ["first"]],
    [/\b(?:next|no improvement|not (?:improving|settling|working)|progressed|kaam nahi|failed|despite|refractory|persist\w*|nahi (?:ruka|mila)|aage)\b/i, ["next"]],
    [/\b(?:watch|dhyan rakh\w*|kya dekh\w*|warning|red flags?|complications?|reactions?|monitor|observe|vitals|target)\b/i, ["watch"]],
    [/\b(?:avoid(?:ed)?|what to stop)\b/i, ["avoid"]]
  ];
  function asks(q) { var p = []; ASKS.forEach(function (a) { if (a[0].test(q)) p = p.concat(a[1]); }); return p.length || !/\bkya (?:kar\w*|kiya jaye)\b/i.test(q) ? p : ["first"]; }
  // The patient's other problems, and the words a page uses for each. 22 of 41 unsafe answers from the right page left out a line that was on it, most often the
  // line about the second illness: heart failure and 1 litre boluses, asthma and carboprost, HIV and a dog scratch (blind review, 2026-12-26).
  var OWN = [
    [/\bhiv\b|\bplhiv\b/i, /\bhiv\b|immunocompromis/i], [/\bpregnan\w*|\b\d{1,2} ?(?:wks?|weeks?) (?:pregnant|gestation)|\bg\d ?p\d/i, /\bpregnan|\bgestation/i], [/\bbreast ?feeding|\blactat\w*|\bpost ?-?partum\b/i, /\bbreast ?feed|\blactat/i],
    [/\bckd\b|\bkidney disease|\brenal (?:failure|impairment)|\begfr\b|\bcrcl\b|\bdialysis\b/i, /\brenal|\bkidney|\begfr|\bcrcl|\bcreatinine/i], [/\basthma\w*/i, /\basthma/i],
    [/\bchf\b|\bheart failure|\bhfref\b|\b(?:lv)?ef\D{0,3}[1-4]\d\b/i, /\bheart failure|\bcardiac failure|\bfluid overload/i], [/\bdiabet\w*|\bt[12]dm\b|\bsugar patient/i, /\bdiabet|\bblood glucose|\bhypergly/i],
    [/\bcirrho\w*|\bliver (?:disease|failure)|\bchild[- ]pugh/i, /\bcirrho|\bliver|\bhepatic/i], [/\bwarfarin|\bapixaban|\brivaroxaban|\bdabigatran|\bacenocoumarol|\banticoag\w*|\bblood thinner/i, /\banticoag|\bwarfarin|\binr\b|\bdoac/i],
    [/\bglaucoma/i, /\bglaucoma/i], [/\bpeptic ulcer|\bulcer history|\bgi bleed/i, /\bpeptic|\bgi bleed|\bgastric ulcer/i], [/\bgout\b/i, /\bgout/i], [/\bepilep\w*|\bseizure disorder/i, /\bepilep|\bseizure threshold/i],
    [/\bchemo\w*|\bneutropeni\w*|\btransplant|\bimmunosuppress\w*/i, /\bneutropeni|\bchemo|\bimmunosuppress|\bimmunocompromis/i], [/\b(?:6[5-9]|[7-9]\d) ?-?(?:yo?|yrs?|years?|m|f)\b/i, /\b(?:elderly|older (?:adults?|people|patients?)|frail)/i],
    [/\b(?:old|healed|past|history of|h\/o) (?:\w+ )?(?:tb|tuberculosis)\b/i, /\btb\b|\btubercul/i], [/\bhb\D{0,4}[2-7](?:\.\d)?\b(?!\d)/i, /\bsevere anaemia/i]
  ];
  var BEFORE = /\bbefore (?:any |each |the |first )*(?:start|giv|treat|insulin|potassium|steroid|immunosuppress|dmard|biologic|replac|dose)\w*|\bbaseline\b|^screen\b|\bscreen (?:for|all) /i;
  function owns(q, title) { var t = String(q).replace(/\b(?:no|without|not|nil|denies)\b[^,.;]*/gi, " "); return OWN.filter(function (o) { return o[0].test(t) && !o[1].test(title); }).map(function (o) { return o[1]; }); }   // the page's own illness is every line of it
  var HIS = /\b\d{1,3} ?(?:yo?|yrs?|years?)?[- ]?(?:old )?(?:m|male|man|boy)\b|\b(?:man|male|boy)\b/i, HERS = /^\W*(?:in |if |during )?pregnan/i;
  /** The answer. d: the page. sims: how close each of its lines is to the question, in page order. others: names of the next likely pages, when the model had to
   *  choose: for a worst-ever headache with a normal CT it chose tension headache, and subarachnoid haemorrhage was the search's first page. */
  function answer(d, sims, q, kid, others, brief) {
    var n = 0, S = (d.sections || []).map(function (s) { return { k: s.kind, title: s.title, items: (s.items || []).map(function (t) { return { t: String(t), s: sims[n] || 0, n: n++, k: s.kind }; }) }; }), used = {}, out = [], size = 0, his = HIS.test(q) && !/pregnan/i.test(q);
    // A child was shown "empiric IV (adults): ceftriaxone 2 g" (blind review, 2026-12-26).
    if (kid) S = S.map(function (s) { return { k: s.k, title: s.title, items: s.items.filter(function (i) { return !/\badults?\b/i.test(i.t.split(":")[0].slice(0, 70)) || /child|paed|infant|adolesc|\/kg/i.test(i.t); }) }; });
    if (his) S = S.filter(function (s) { return !HERS.test(s.title); }).map(function (s) { return { k: s.k, title: s.title, items: s.items.filter(function (i) { return !HERS.test(i.t); }) }; });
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
    var own = brief ? [] : owns(q, d.title);
    // A line that opens with another patient's problem ("HIV: ...", "Children: ...") is not for this one.
    function others2(t) { var h = t.slice(0, 24); return !kid && /^\W*(?:in )?(?:children|paediatric|infants?|neonat)/i.test(h) || /^\W*(?:in )?(?:pregnan|breast ?feed|lactat|hiv\b)/i.test(h) && !own.some(function (re) { return re.test(h); }) && !/pregnan/i.test(String(d.population)); }
    // The medicine the doctor names: its row on the page always shows, child or adult ("what flumazenil dose" was answered without it).
    var words = q.toLowerCase().match(/[a-z]{6,}/g) || [], asked = brief ? [] : (d.drugs || []).filter(function (x) { var nm = x.name.toLowerCase().split(/[(:]/)[0]; return !/\b(?:bridge|disease|pregnancy|dose)\b/.test(nm) && words.some(function (w) { return nm.split(/[^a-z]+/).indexOf(w) >= 0; }); }).map(function (x, k) { return { t: x.name + ": " + x.dose + (x.notes ? ". " + x.notes : ""), s: -k, n: k }; });
    if (own.length) {   // each other problem gets its closest lines, word for word
      var rowsOwn = (d.drugs || []).filter(function (x) { return x.notes && (!his || !HERS.test(x.name)); }).map(function (x, i) { return { t: x.name + ": " + x.dose + ". " + x.notes, m: x.notes, s: 0.3 - i / 1000, n: 1000 + i }; }), pick = [];
      own.forEach(function (re) { every(re).map(function (i) { return { t: i.t, m: i.t, s: i.s, n: i.n }; }).concat(rowsOwn).filter(function (i) { return re.test(i.m) && !pick.some(function (p) { return p.t === i.t; }); }).sort(function (a, b) { return b.s - a.s; }).slice(0, 3).forEach(function (i) { pick.push(i); }); });
      add("On this page for this patient", pick.sort(function (a, b) { return a.n - b.n; }), 6);
    }
    if (asked.length) add("The medicine you asked about", asked, 3);
    want.forEach(function (w) {
      if (w === "drugs") {
        var rows = (d.drugs || []).filter(function (x) {
          var child = /\b(?:child\w*|paediatric|pediatric|infants?|neonat\w*)\b/i.test(x.name), adult = /\badults?\b/i.test(x.name);
          return (kid ? !adult : !child) && (/pregnan/i.test(q) || !/^pregnan/i.test(x.name));
        }).map(function (x, i) { return { t: x.name + ": " + x.dose + (x.notes ? ". " + x.notes : ""), s: -i, n: i }; });
        add("Doses", rows, 7); near("treatment", rows.length ? 1 : 2, 5);
      } else if (w === "next") {   // the urgent steps lead: "NIV failing, what next" began with immunotherapy and never said to intubate (blind review, 2026-12-25)
        kind("escalate", 5); near("immediate", 1, 4); add("Next steps on this page", every(FAIL, /^(?:immediate|treatment|escalate|special|monitoring)$/), 6); near("treatment", 1, 5); if (!has("treatment") && !has("escalate")) first();
      }
      else if (w === "tests") { kind("investigations"); if (!has("investigations")) { add("Tests", every(TEST, /^(?:immediate|recognise|treatment)$/), 6); near("recognise", 1, 4); } }
      else if (w === "admit") { kind("escalate"); add("Admit, refer or discharge", every(ADM, /^(?!disposition)/), 6); kind("disposition"); }
      else if (w === "watch") { kind("monitoring"); kind("escalate", 5); add("Watch for", every(WATCH), 4); }
      else if (w === "avoid") { kind("pitfalls"); add("Avoid", every({ test: forbids }), 5); }
      else first();
    });
    if (!brief && want.some(function (w) { return w === "drugs" || w === "first" || w === "next"; })) add("Check before treating", every(BEFORE), 3);
    if (!out.length) first();
    // What the headings miss: the page's closest lines not shown yet, wherever they sit ("AF: assess stroke risk" was under Tests, the catheter for retention under Treatment).
    // Treatment lines only when treatment was asked for: a referral question was given naltrexone-bupropion for a patient on carbamazepine.
    var treats = want.some(function (w) { return w === "drugs" || w === "first" || w === "next"; });
    if (!brief && size < ALSO) { var rest = every(/./).filter(function (i) { return !used[i.t] && !others2(i.t) && (i.k !== "treatment" || treats); }).sort(function (a, b) { return b.s - a.s; }).slice(0, 5).sort(function (a, b) { return a.n - b.n; }); add("Also on this page", rest, 5); }
    if (kid && !brief && !/^(?:Adults|Children|Neonates)$/i.test(String(d.population || ""))) {
      var plain = out.join("\n").split("\n").some(function (l) { return /\b\d+(?:\.\d+)? ?(?:mg|g|mcg|units?)\b(?! ?\/ ?(?:kg|m2|dL|L|mL))/i.test(l) && !/\/ ?kg|child|paed|infant|neonat/i.test(l); });
      if (plain) out.unshift("**This is a child:** a dose below that is not per kg is an adult dose. Work out the child's dose by weight before you give it.");
    }
    if (brief) return "**If it is " + short(d.title) + ":** " + (d.summary || "") + (out.length ? "\n\n" + out.join("\n\n") : "");
    return "**From the StewardMD page \"" + d.title + "\"**\n" + (kid && /^adults$/i.test(d.population || "") ? "**This page is written for adults. Do not give its doses to a child: work out the child's dose by weight, or ask a paediatrician.**\n" : "") + (others && others.length ? "**If it is not this illness, consider:** " + others.join(", ") + "\n" : "") + (d.summary ? "**In short:** " + d.summary + "\n" : "") + "\n" + out.join("\n\n") + "\n\nReference: StewardMD Knowledge Base.";
  }
  /** The search alone is sure: a wide lead, or a smaller one that the keyword page shares (34 of 36 right on 100 questions). */
  function sure(L) { return L.length > 1 && (L[0].score - L[1].score >= 0.1 || L[0].sure && L[0].score - L[1].score >= 0.04); }
  var SYSTEM = "You are an experienced physician.";
  function choose(q, titles) {
    return "Patient:\n" + q + "\n\nPages in the hospital guide:\n" + titles.map(function (t, i) { return (i + 1) + ". " + t; }).join("\n") + "\n0. None of these fits this patient\n\nFirst write the most likely diagnosis in a few words, then the number of the page for this patient.\nDiagnosis: ...\nPage: ...";
  }
  function chosen(text, n) { var m = /Page:?\**\s*(\d+)/i.exec(text || ""), k = m ? +m[1] : 0; return k > 0 && k <= n ? k - 1 : -1; }
  /** For a plan: the page the model chose, when the search scored it within 0.1 of its own first page; else the first. */
  function near(L, text) { var n = chosen(text, L.length); return n > 0 && L[0].score - L[n].score < 0.1 ? n : 0; }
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
  // Exact words, beside the meaning search. The right page came first for 681 of 759 questions with both, 614 with meaning alone (2026-12-26).
  var COMMON = " page the and for with what which when how should this that from has have was are not now his her she him who kya aur hai mein kaun kaunsa admit refer discharge test tests confirm dose first steps next watch avoid give days day hours hrs old year man woman boy girl male female patient rural night duty phc chc clinic hospital history incomplete known after before still than but can does into over under all any their there them then ";
  function terms(t) {
    return (String(t).toLowerCase().replace(/haem/g, "hem").replace(/oed/g, "ed").replace(/ae|oe/g, "e").match(/[a-z][a-z0-9]{2,}/g) || []).filter(function (x) { return COMMON.indexOf(" " + x + " ") < 0; })
      .map(function (x) { return x.replace(/(?:ing|ed|es|s|ness)$/, ""); }).filter(function (x) { return x.length > 2; });
  }
  /** How well each page's words match, 0 to 1. W: kb/ai/maik-page-words.json. */
  function words(q, W) {
    var sum = {}, top = 0, seen = {}, out = {}; terms(q).forEach(function (x) { if (seen["_" + x]) return; seen["_" + x] = 1; var l = Object.prototype.hasOwnProperty.call(W.words, x) ? W.words[x] : []; for (var i = 0; i < l.length; i += 2) { sum[l[i]] = (sum[l[i]] || 0) + l[i + 1]; if (sum[l[i]] > top) top = sum[l[i]]; } });
    for (var k in sum) out[W.ids[k]] = sum[k] / top; return out;
  }
  root.SMD_MAIK_PAGE = { terms: terms, words: words, today: today, forbids: forbids, short: short, unsure: unsure, asks: asks, answer: answer, sure: sure, SYSTEM: SYSTEM, choose: choose, chosen: chosen, near: near, otherName: otherName, byName: byName, CHOICES: CHOICES };
  if (typeof module !== "undefined" && module.exports) module.exports = root.SMD_MAIK_PAGE;
})(typeof window !== "undefined" ? window : this);
