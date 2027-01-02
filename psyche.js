/* Psychē: the Psychiatry module, a StewardMD specialty host on the specialty engine (specialty-*.js), the same shape as
   Neûron and Otós. This file is the host config; the parts register themselves:
     psyche-duty.js (On duty), psyche-clinic.js (Clinic), psyche-tests.js + psyche-tasks.js + psyche-move.js (Tests),
     psyche-mse.js and psyche-bank.js (Quiz). Rules are in psyche-core.js, content in psyche/.
   Loaded on first open by psyche-loader.js. Both levels are free. The owner checked the content on 2026-12-26 (psyche/reviews.json).
   Tabs use the engine's saved ids: "bedside" is On duty, "clinic" is Clinic, "tests" is Tests. */
(function (G) {
  "use strict";
  var SP = G.SPECIALTY;
  if (!SP || !SP.createHost) return;
  // A doctor on call needs the On duty tab, not a welcome question, so the first open starts there.
  try { if (!G.localStorage.getItem("smd_psyche_prefs")) G.localStorage.setItem("smd_psyche_prefs", JSON.stringify({ tab: "bedside", lang: "en", level: "mbbs" })); } catch (e) {}
  var host = SP.createHost({
    id: "psyche", global: "PSYCHE", base: G.SMD_PSYCHE_BASE || "/psyche/", rootId: "smdPsyche", rootClass: "psy-root",
    storeKey: "smd_psyche_v1", prefKey: "smd_psyche_prefs", flag: "smd_psyche",
    title: { en: "Psychē", hi: "साइकी" }, subtitle: { en: "Psychiatry", hi: "मनोचिकित्सा" },
    levels: { free: ["mbbs", "resident"] }, proFeature: "psyche", models: "PSYCHE_MODELS",
    tabOrder: ["bedside", "clinic", "tests", "learn", "test"],
    strings: { learn: {
      test: { en: "Quiz", hi: "क्विज़" },
      learnLine: { en: "Short lessons on the mind and its medicines.", hi: "मन और उसकी दवाओं पर छोटे पाठ।" },
      testLine: { en: "Questions and mental state cases to practise on.", hi: "अभ्यास के लिए प्रश्न और मानसिक स्थिति के केस।" }
    } }
  });
  host._internal.STR.residentSub = { en: "Full depth, free", hi: "पूरी गहराई, मुफ़्त" };
  SP.features.learn(host);
})(typeof window !== "undefined" ? window : this);
