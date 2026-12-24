/* Neûron: the Neurology module, a StewardMD specialty host on the specialty engine (specialty-*.js), the same shape as
   Otós. This file is the host config; the labs register themselves (neuron-labs.js, neuron-lesion.js). Content lives in
   neuron/, pure models in neuron-models/ (window.NEURON_MODELS).
   Loaded on first open by neuron-loader.js, the only Neûron file the app loads at boot.
   Owner only for now, and the kill switch: see enabled() in neuron-loader.js.
   Both levels are listed as free while the app is in testing. Content is ai_drafted and every screen carries the draft
   footer. Stage 1 is the Lesion Lab; the Stroke Lab stays closed until its protocols are approved. */
(function (G) {
  "use strict";
  var SP = G.SPECIALTY;
  if (!SP || !SP.createHost) return;
  var host = SP.createHost({
    id: "neuron", global: "NEURON", base: G.SMD_NEURON_BASE || "/neuron/", rootId: "smdNeuron", rootClass: "ots-root nrn-root",
    storeKey: "smd_neuron_v1", prefKey: "smd_neuron_prefs", flag: "smd_neuron",
    title: { en: "Neûron", hi: "न्यूरॉन" }, subtitle: { en: "Neurology", hi: "न्यूरोलॉजी" },
    levels: { free: ["mbbs", "resident"] }, proFeature: "neuron", models: "NEURON_MODELS",
    draft: true,
    strings: { learn: {
      learnLine: { en: "Short lessons on the brain, cord and nerves.", hi: "दिमाग, cord और नर्व पर छोटे पाठ।" },
      testLine: { en: "Questions and emergency drills to practise on.", hi: "अभ्यास के लिए प्रश्न और आपात ड्रिल।" }
    } }
  });
  host._internal.STR.residentSub = { en: "Full depth, free", hi: "पूरी गहराई, मुफ़्त" };
  SP.features.learn(host);
  SP.features.drills(host);
  SP.features.notes(host);
})(typeof window !== "undefined" ? window : this);
