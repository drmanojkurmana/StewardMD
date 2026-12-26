/* Ostéon question bank: the PrepNucleus orthopaedics questions (subject orthopaedics) in the specialty engine's bank
   (specialty-bank.js), the same screens Neûron uses. ES5. Loaded after osteon.js.
   No question text lives in osteon/: osteon/decks/mcq/index.json holds only topic names and counts
   (tools/osteon-build-mcq.mjs), and a topic is read through PrepNucleus when a set needs it. So its sign-in, corrections,
   withdrawn and held questions and its free daily limit all still apply here. PrepNucleus draws a question's picture and
   this engine does not, so questions with a picture stay out. */
(function (G) {
  "use strict";
  var SUBJECT = "orthopaedics", TOPIC = /^decks\/mcq\/(ort-[a-z0-9-]+)\.json$/;
  function T(en, hi) { return { en: en, hi: hi }; }

  /* pick(items, topic, usable, hidden) -> new items in the engine's shape, never PrepNucleus's own objects. Left out: what
     PrepNucleus holds back (usable), withdrawn ids, extra sets that the index does not count (_ov, _pub), pictures, and
     anything without four options. */
  function pick(items, topic, usable, hidden) {
    return (items || []).filter(function (it) {
      return usable(it, hidden) && !it._ov && !it._pub && !(it.img && it.img.length) && it.o && it.o.length === 4;
    }).map(function (it) {
      return { id: it.id, q: it.q, o: it.o.slice(), a: it.a, exp: it.exp || "", t: topic, d: Math.min(it.d || 2, 3) };
    });
  }
  if (typeof module !== "undefined" && module.exports) { module.exports = { pick: pick, TOPIC: TOPIC, SUBJECT: SUBJECT }; return; }

  var SP = G.SPECIALTY, host = G.OSTEON;
  if (!SP || !SP.features || !SP.features.bank || !host || !host._internal) return;
  var I = host._internal, withdrawn = null;

  // PrepNucleus asks for the withdrawn list only when it is opened, so Ostéon asks too. No answer and no saved list: no questions.
  function hiddenIds(P) {
    var saved = P._host.store().hid;
    if (!withdrawn) {
      withdrawn = G.fetch((G.SMD_PREP_FLAG_API || "/api/prep/flag") + "?hidden=1").then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        if (!j || !j.ids) throw new Error("withdrawn list");
        var m = {}; j.ids.forEach(function (id) { m[id] = 1; }); return m;
      });
      withdrawn.then(null, function () { withdrawn = null; });
    }
    return withdrawn.then(null, function (e) { if (saved && saved.ids) return saved.ids; throw e; });
  }
  // The free limit needs the subject list to know which topics are always open.
  function prep() {
    if (!G.PREP_LOADER || !G.PREP_LOADER.enabled()) return Promise.reject(new Error("PrepNucleus is off"));
    return G.PREP_LOADER.load().then(function (P) {
      if (P._st.tax) return P;
      return P._host.getJSON(P._host.staticBase + "taxonomy.json").then(function (t) { P._st.tax = t; return P; });
    });
  }
  function getJSON(path) {
    var m = TOPIC.exec(path);
    if (!m) return I.getJSON(path);
    return prep().then(function (P) {
      return Promise.all([P.loadItems(SUBJECT, m[1]), hiddenIds(P)]).then(function (r) {
        return { topic: m[1], items: pick(r[0], m[1], P._pure.usable, r[1]) };
      });
    });
  }
  var LIMIT = T("You have used today's free questions. They come back at midnight, and the first two topics stay open. If you have PrepNucleus Pro, open PrepNucleus once on this phone, then try again.",
    "आज के मुफ़्त प्रश्न पूरे हो गए। आधी रात को फिर मिलेंगे, और पहले दो विषय खुले रहते हैं। PrepNucleus Pro है तो इस फ़ोन पर एक बार PrepNucleus खोलें, फिर कोशिश करें।");

  host.cfg.strings.bank = {
    sub: T("PrepNucleus orthopaedics questions", "PrepNucleus के orthopaedics प्रश्न"),
    loadErr: T("The questions did not load. Check that you are signed in and online, then try again.", "प्रश्न लोड नहीं हुए। देखें कि आपने साइन इन किया है और इंटरनेट चालू है, फिर कोशिश करें।"),
    srcLine: T("The questions and explanations were written by AI for PrepNucleus and are still a draft. Flag any answer that looks wrong.", "प्रश्न और व्याख्याएँ AI ने PrepNucleus के लिए लिखी हैं और अभी ड्राफ़्ट हैं। जो उत्तर गलत लगे उसे चिह्नित करें।"),
    "ort-general": T("General and fracture healing", "सामान्य और हड्डी जुड़ना"), "ort-upper-limb": T("Arm and hand", "बाँह और हाथ"), "ort-lower-limb": T("Hip, leg and foot", "कूल्हा, पैर और पंजा"), "ort-spine": T("Spine", "रीढ़"),
    "ort-infections": T("Infection", "संक्रमण"), "ort-tumours": T("Tumours", "ट्यूमर"), "ort-paediatric": T("Children", "बच्चे"), "ort-metabolic-degenerative": T("Metabolic and wear", "Metabolic और घिसाव"), "ort-regional": T("Nerves, hand and regions", "नसें, हाथ और अंग"), mixed: T("Mixed practice", "मिला-जुला अभ्यास")
  };
  SP.features.bank(host, {
    id: "mcq", index: "decks/mcq/index.json", getJSON: getJSON,
    searchable: false, // PrepNucleus's search file also lists questions this bank leaves out
    examByLevel: true, // both levels are free here, so an MBBS exam keeps to easy and medium
    gate: function (items) { return G.PrepPro && !G.PrepPro.can("questions", { items: items }) ? LIMIT : null; },
    used: function (it) { if (G.PrepPro) G.PrepPro.use("questions", { items: [it] }); }
  });
})(typeof window !== "undefined" ? window : this);
