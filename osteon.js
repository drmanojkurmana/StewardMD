/* Ostéon: the Orthopaedics module, a StewardMD specialty host on the specialty engine (specialty-*.js), the same shape as
   Psychē and Neûron. This file is the host config; the parts register themselves:
     osteon-duty.js (Duty), osteon-bones.js (Fractures), osteon-clinic.js (Clinic), osteon-tools.js + osteon-measure.js (Tools),
     osteon-films.js and osteon-bank.js (Quiz, reached from Learn). Rules are in osteon-core.js, content in osteon/.
   The name shows in three places only: title below, the loader's messages and the app's tile (search "Ostéon").
   Loaded on first open by osteon-loader.js. Both levels are free. Content is ai_drafted and every screen says so.
   Tabs use the engine's saved ids: "bedside" is Duty, "bones" is Fractures, "clinic" is Clinic, "tests" is Tools. */
(function (G) {
  "use strict";
  var SP = G.SPECIALTY;
  if (!SP || !SP.createHost) return;
  // A doctor on call needs the Duty tab, not a welcome question, so the first open starts there.
  try { if (!G.localStorage.getItem("smd_osteon_prefs")) G.localStorage.setItem("smd_osteon_prefs", JSON.stringify({ tab: "bedside", lang: "en", level: "mbbs" })); } catch (e) {}
  var host = SP.createHost({
    id: "osteon", global: "OSTEON", base: G.SMD_OSTEON_BASE || "/osteon/", rootId: "smdOsteon", rootClass: "ost-root",
    storeKey: "smd_osteon_v1", prefKey: "smd_osteon_prefs", flag: "smd_osteon",
    title: { en: "Ostéon", hi: "ऑस्टिऑन" }, subtitle: { en: "Orthopaedics", hi: "हड्डी रोग" },
    levels: { free: ["mbbs", "resident"] }, proFeature: "osteon", models: "OSTEON_MODELS", draft: true,
    tabOrder: ["bedside", "bones", "clinic", "tests", "learn"], hideTabs: ["test"], // five tabs fit a phone; Quiz opens from Learn
    strings: { learn: {
      test: { en: "Quiz", hi: "क्विज़" },
      learnLine: { en: "Short lessons on bones, breaks and joints.", hi: "हड्डी, फ्रैक्चर और जोड़ों पर छोटे पाठ।" },
      testLine: { en: "Name the X-ray, and 3,200 questions to practise on.", hi: "एक्स-रे पहचानें, और अभ्यास के लिए 3,200 प्रश्न।" }
    } }
  });
  host._internal.STR.residentSub = { en: "Full depth, free", hi: "पूरी गहराई, मुफ़्त" };
  SP.features.learn(host);
})(typeof window !== "undefined" ? window : this);
