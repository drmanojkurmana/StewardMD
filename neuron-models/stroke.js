/* Neûron Stroke Lab model: the 15 scored parts of the NIHSS, the marking, the numbers that move the drawn patient, and
   the clot-drug dose. Pure logic, no DOM. ES5 UMD. Browser: window.NEURON_MODELS.stroke.
   The wording is ours, not the NINDS form. Item ids match the app's own nihss calculator (calculators.js), and
   test/neuron-stroke.test.mjs runs every total through it. Doses and limits: kb/clinical-protocols/acute-ischaemic-stroke.json. */
(function (root, factory) {
  var m = factory();
  if (typeof module === "object" && module.exports) module.exports = m;
  if (root) { root.NEURON_MODELS = root.NEURON_MODELS || {}; root.NEURON_MODELS[m.id] = m; }
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";
  function T(en, hi) { return { en: en, hi: hi }; }
  var ARM = [T("Holds for 10 seconds", "10 सेकंड तक थामे रखता है"), T("Sinks but stays off the bed", "नीचे आता है पर बिस्तर नहीं छूता"), T("Lifts a little, then falls to the bed", "थोड़ा उठता है, फिर बिस्तर पर गिरता है"), T("Moves but cannot lift", "हिलता है पर उठता नहीं"), T("No movement", "कोई हरकत नहीं")];
  var LEG = [T("Holds for 5 seconds", "5 सेकंड तक थामे रखता है"), T("Sinks but stays off the bed", "नीचे आता है पर बिस्तर नहीं छूता"), ARM[2], ARM[3], ARM[4]];
  var ITEMS = [
    { id: "loc", name: T("Alertness", "सजगता"), lv: [T("Awake and quick to respond", "जागा हुआ, तुरंत जवाब देता है"), T("Sleepy, wakes to a voice or light touch", "उनींदा, आवाज़ या हल्के स्पर्श से जागता है"), T("Needs repeated or painful stimulation", "बार-बार या दर्द देकर जगाना पड़ता है"), T("No response, or reflex movement only", "कोई जवाब नहीं, या केवल reflex हरकत")] },
    { id: "locq", name: T("Month and age", "महीना और उम्र"), lv: [T("Both right", "दोनों सही"), T("One right", "एक सही"), T("Neither right", "कोई सही नहीं")] },
    { id: "locc", name: T("Two commands", "दो आदेश"), lv: [T("Does both", "दोनों करता है"), T("Does one", "एक करता है"), T("Does neither", "कोई नहीं करता")] },
    { id: "gaze", name: T("Sideways gaze", "बगल की ओर नज़र"), lv: [T("Full to both sides", "दोनों ओर पूरी"), T("Reduced, but can be overcome", "कम, पर पार कराई जा सकती है"), T("Fixed to one side", "एक ओर टिकी हुई")] },
    { id: "vis", name: T("Visual fields", "दृष्टि क्षेत्र"), lv: [T("Full", "पूरा"), T("Part of one half lost", "एक आधे का कुछ हिस्सा गया"), T("One whole half lost", "एक पूरा आधा गया"), T("Blind on both sides", "दोनों ओर नहीं दिखता")] },
    { id: "face", name: T("Face", "चेहरा"), lv: [T("Even", "बराबर"), T("Slightly uneven smile", "मुस्कान थोड़ी असमान"), T("Lower face clearly weak", "निचला चेहरा साफ़ कमज़ोर"), T("Upper and lower face weak", "ऊपर और नीचे दोनों चेहरा कमज़ोर")] },
    { id: "larm", name: T("Left arm", "बायाँ हाथ"), lv: ARM }, { id: "rarm", name: T("Right arm", "दायाँ हाथ"), lv: ARM },
    { id: "lleg", name: T("Left leg", "बायाँ पैर"), lv: LEG }, { id: "rleg", name: T("Right leg", "दायाँ पैर"), lv: LEG },
    { id: "ataxia", name: T("Clumsy limbs", "अनाड़ी हाथ-पैर"), lv: [T("None, or only as weak as the limb", "नहीं, या केवल कमज़ोरी जितना"), T("In one limb", "एक अंग में"), T("In two limbs", "दो अंगों में")] },
    { id: "sens", name: T("Pinprick", "सुई की चुभन"), lv: [T("Same on both sides", "दोनों ओर बराबर"), T("Duller on one side", "एक ओर कम"), T("Not felt on one side", "एक ओर महसूस नहीं होती")] },
    { id: "lang", name: T("Language", "भाषा"), lv: [T("Normal", "सामान्य"), T("Some words lost, still gets the message across", "कुछ शब्द नहीं मिलते, बात समझ आती है"), T("Only fragments", "केवल टूटे टुकड़े"), T("No usable speech or understanding", "न बोल पाता है, न समझता है")] },
    { id: "dys", name: T("Speech clarity", "बोली की स्पष्टता"), lv: [T("Clear", "साफ़"), T("Slurred, can be understood", "लड़खड़ाती, पर समझ आती है"), T("Cannot be understood", "समझ नहीं आती")] },
    { id: "ext", name: T("Neglect", "अनदेखी (neglect)"), lv: [T("Notices both sides", "दोनों ओर ध्यान देता है"), T("Misses one side when both are tested, in one sense", "दोनों ओर साथ जाँचने पर एक ओर चूकता है, एक इंद्रिय में"), T("Ignores one side in more than one sense", "एक से ज़्यादा इंद्रियों में एक ओर को अनदेखा करता है")] }
  ];
  var MAX = {}; ITEMS.forEach(function (i) { i.max = i.lv.length - 1; MAX[i.id] = i.max; });

  function valid(id, v) { return typeof v === "number" && v % 1 === 0 && v >= 0 && v <= MAX[id]; }
  function total(n) { return ITEMS.reduce(function (a, i) { if (!valid(i.id, n[i.id])) throw new Error("NIHSS " + i.id + ": " + n[i.id]); return a + n[i.id]; }, 0); }
  // Marks each part by itself. An unanswered part is wrong and adds nothing to the learner's total.
  function judge(given, truth) {
    var g = 0, items = ITEMS.map(function (i) { var v = given[i.id], ok = v === truth[i.id]; if (valid(i.id, v)) g += v; return { id: i.id, given: valid(i.id, v) ? v : null, truth: truth[i.id], ok: ok }; });
    var t = total(truth), right = items.filter(function (x) { return x.ok; }).length;
    return { items: items, given: g, truth: t, right: right, near: Math.abs(g - t) <= 2 };
  }

  // Height of a held limb, 1 = where it was placed, 0 = on the bed, t seconds after letting go.
  function hold(score, t, leg) {
    if (score >= 3) return 0;
    if (score === 0) return 1;
    var end = leg ? 5 : 10, k = Math.min(1, Math.max(0, t) / (score === 1 ? end : end * 0.4));
    return score === 1 ? 1 - 0.45 * k : 1 - k;
  }
  // What the drawing needs. Every side is the PATIENT'S. gazeTo and weak are "L", "R" or null.
  function pose(n, gazeTo) {
    var l = n.larm + n.lleg, r = n.rarm + n.rleg, weak = l === r ? null : l > r ? "L" : "R";
    return { weak: weak, eyes: n.gaze && gazeTo ? { to: gazeTo, by: n.gaze === 2 ? 1 : 0.5 } : null, lids: [1, 0.55, 0.2, 0][n.loc], mouth: [0, 0.35, 0.7, 1][n.face], brow: n.face === 3,
      limb: function (id, t) { return hold(n[id], t, /leg/.test(id)); }, still: function (id) { return n[id] === 4; } };
  }

  var DRUGS = { tenecteplase: { perKg: 0.25, max: 25 }, alteplase: { perKg: 0.9, max: 90, bolus: 0.1 } };
  function r1(x) { return Math.round(x * 10 + 1e-6) / 10; }
  function dose(drug, kg) {
    var d = DRUGS.hasOwnProperty(drug) ? DRUGS[drug] : null; if (!d || typeof kg !== "number" || !(kg >= 20 && kg <= 250)) return null;
    var mg = r1(Math.min(d.max, d.perKg * kg)), b = d.bolus ? r1(mg * d.bolus) : mg;
    return { drug: drug, mg: mg, bolus: b, rest: r1(mg - b), capped: d.perKg * kg > d.max };
  }
  // Blood pressure has to be below BOTH numbers before the clot drug.
  function bpBlocks(v) { return v.sbp >= 185 || v.dbp >= 110; }

  return { id: "stroke", kind: "lab", review: "ai_drafted", ITEMS: ITEMS, MAX: MAX, total: total, judge: judge, pose: pose, hold: hold, dose: dose, bpBlocks: bpBlocks };
});
