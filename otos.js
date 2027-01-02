/* Otós: the Ear, Nose and Throat module, a StewardMD specialty host on the specialty engine (specialty-*.js).
   This file is the host config and the features it switches on; the four labs register themselves (otos-labs.js and
   otos-hearing/vertigo/ear/scope.js). Content lives in otos/, pure models in otos-models/ (window.OTOS_MODELS).
   Loaded on first open by otos-loader.js, the only Otós file the app loads at boot.
   Kill switch (same as the home tile): localStorage smd_otos = "0" or ?otos=0 for the current load.
   Everything is free while the app is in testing (owner, 2026-12-24): both levels are listed as free, so the engine's
   trial and Pro gates answer "open". Content is ai_drafted and every screen carries the draft footer. */
(function (G) {
  "use strict";
  var SP = G.SPECIALTY;
  if (!SP || !SP.createHost) return;
  var host = SP.createHost({
    id: "otos", global: "OTOS", base: G.SMD_OTOS_BASE || "/otos/", rootId: "smdOtos", rootClass: "ots-root",
    storeKey: "smd_otos_v1", prefKey: "smd_otos_prefs", flag: "smd_otos",
    title: { en: "Otós", hi: "ओटोस" }, subtitle: { en: "Ear, Nose and Throat", hi: "कान, नाक और गला" },
    levels: { free: ["mbbs", "resident"] }, proFeature: "otos", models: "OTOS_MODELS",
    draft: true,
    strings: {
      learn: {
        learnLine: { en: "Short lessons on the ear, nose and throat, with pictures. Start here if you are new.", hi: "कान, नाक और गले पर तस्वीरों के साथ छोटे पाठ। नए हैं तो यहीं से शुरू करें।" },
        testLine: { en: "Questions and emergency drills to practise on.", hi: "अभ्यास के लिए प्रश्न और आपात ड्रिल।" }
      }
    }
  });
  // The shell's level note mentions Pro; here both levels are free.
  host._internal.STR.residentSub = { en: "Full depth, free", hi: "पूरी गहराई, मुफ़्त" };
  SP.features.learn(host);
  SP.features.bank(host, { id: "mcq", index: "decks/mcq/index.json", search: "decks/mcq/search.json" });
  SP.features.drills(host);
  SP.features.notes(host);
})(typeof window !== "undefined" ? window : this);
