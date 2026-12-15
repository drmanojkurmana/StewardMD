/* Narkē calculator model: maximum local anaesthetic dose in mg and mL, reading the shared la-doses.js table. Pure logic, ES5 UMD. */
(function (root, factory) {
  var m = factory(root);
  if (typeof module === "object" && module.exports) module.exports = m;
  else (root.NARKE_MODELS = root.NARKE_MODELS || {})[m.id] = m;
})(typeof self !== "undefined" ? self : this, function (root) {
  function bad(en, hi) { return { ok: false, error: { en: en, hi: hi } }; }
  function num(v) { if (typeof v === "string" && v.replace(/\s/g, "") !== "") v = +v; return typeof v === "number" && isFinite(v) ? v : null; }
  function r1(x) { return Math.round(x * 10) / 10; }
  function o(v, en, hi) { return { value: v, label: { en: en, hi: hi } }; }
  function shared() {
    if (typeof module === "object" && module.exports) return require("../la-doses.js");
    return root.SMD_LA_DOSES || (typeof window !== "undefined" ? window.SMD_LA_DOSES : null);
  }
  var META = {
    lido:     { drugId: "lidocaine",      prep: "plain",          en: "Lidocaine plain",                hi: "लिडोकेन (सादा)" },
    lidoadr:  { drugId: "lidocaine",      prep: "withAdrenaline", en: "Lidocaine with adrenaline",      hi: "एड्रेनालिन के साथ लिडोकेन" },
    bupi:     { drugId: "bupivacaine",    prep: "plain",          en: "Bupivacaine plain",              hi: "बुपिवाकेन (सादा)" },
    bupiadr:  { drugId: "bupivacaine",    prep: "withAdrenaline", en: "Bupivacaine with adrenaline",    hi: "एड्रेनालिन के साथ बुपिवाकेन" },
    levo:     { drugId: "levobupivacaine",prep: "plain",          en: "Levobupivacaine",                hi: "लेवोबुपिवाकेन" },
    ropi:     { drugId: "ropivacaine",    prep: "plain",          en: "Ropivacaine plain",              hi: "रोपिवाकेन (सादा)" },
    ropiadr:  { drugId: "ropivacaine",    prep: "withAdrenaline", en: "Ropivacaine with adrenaline",    hi: "एड्रेनालिन के साथ रोपिवाकेन" },
    prilo:    { drugId: "prilocaine",     prep: "plain",          en: "Prilocaine plain",               hi: "प्रिलोकेन (सादा)" },
    priloadr: { drugId: "prilocaine",     prep: "withAdrenaline", en: "Prilocaine with adrenaline",     hi: "एड्रेनालिन के साथ प्रिलोकेन" }
  };
  return {
    id: "la-maxdose", kind: "tool", group: "anaesthesia", level: "mbbs", review: "pending_owner_review",
    title: { en: "Local anaesthetic maximum dose", hi: "लोकल एनेस्थेटिक की अधिकतम खुराक" },
    sources: [
      { label: "Taylor A, McLeod G. BJA Educ 2020; 20: 34 to 41 (corrigendum 20: 140) Table 1, alongside UK MHRA/emc SmPC product labels (section 4.2) and BNF", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7808059/" },
      { label: "Lidocaine 1% with Adrenaline 1:200,000 UK SmPC, section 4.2 (max 500 mg)", url: "https://www.medicines.org.uk/emc/product/2397/smpc" },
      { label: "Bupivacaine and Adrenaline 0.5% UK SmPC, section 4.2 (2 mg/kg, single dose max 150 mg)", url: "https://www.medicines.org.uk/emc/product/6621/smpc" },
      { label: "Levobupivacaine 5 mg/ml UK SmPC, section 4.2 (max 150 mg)", url: "https://www.medicines.org.uk/emc/product/13644/smpc" },
      { label: "US FDA DailyMed: Citanest Forte (prilocaine with epinephrine) label (8 mg/kg, max 600 mg)", url: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=60c8710b-ae55-4fdf-e053-2991aa0adc75" }
    ],
    inputs: [
      { id: "drug", label: { en: "Drug", hi: "दवा" }, type: "select", required: true,
        options: [
          o("lido", "Lidocaine plain, 3 mg/kg, max 200 mg (US/ASRA: 4.5 mg/kg, max 300 mg)", "लिडोकेन सादा, 3 mg/kg, अधिकतम 200 mg (US/ASRA: 4.5 mg/kg, अधिकतम 300 mg)"),
          o("lidoadr", "Lidocaine with adrenaline, 7 mg/kg, max 500 mg", "एड्रेनालिन के साथ लिडोकेन, 7 mg/kg, अधिकतम 500 mg"),
          o("bupi", "Bupivacaine plain, 2 mg/kg, max 150 mg", "बुपिवाकेन सादा, 2 mg/kg, अधिकतम 150 mg"),
          o("bupiadr", "Bupivacaine with adrenaline, 2 mg/kg, max 150 mg", "एड्रेनालिन के साथ बुपिवाकेन, 2 mg/kg, अधिकतम 150 mg"),
          o("levo", "Levobupivacaine, 2 mg/kg, max 150 mg", "लेवोबुपिवाकेन, 2 mg/kg, अधिकतम 150 mg"),
          o("ropi", "Ropivacaine plain, 3 mg/kg, max 200 mg", "रोपिवाकेन सादा, 3 mg/kg, अधिकतम 200 mg"),
          o("ropiadr", "Ropivacaine with adrenaline, 3 mg/kg, max 200 mg", "एड्रेनालिन के साथ रोपिवाकेन, 3 mg/kg, अधिकतम 200 mg"),
          o("prilo", "Prilocaine plain, 6 mg/kg, max 400 mg", "प्रिलोकेन सादा, 6 mg/kg, अधिकतम 400 mg"),
          o("priloadr", "Prilocaine with adrenaline, 8 mg/kg, max 600 mg", "एड्रेनालिन के साथ प्रिलोकेन, 8 mg/kg, अधिकतम 600 mg")
        ] },
      { id: "weight", label: { en: "Weight (lean body weight in obesity)", hi: "वज़न (मोटापे में लीन बॉडी वेट)" }, type: "number", unit: "kg", min: 2, max: 200, step: 0.5, required: true },
      { id: "conc", label: { en: "Concentration (optional, for mL)", hi: "सांद्रता (वैकल्पिक, mL के लिए)" }, type: "number", unit: "%", min: 0.1, max: 5, step: 0.05 }
    ],
    compute: function (v) {
      v = v || {};
      var meta = META[v.drug], w = num(v.weight), c = num(v.conc);
      if (!meta) return bad("Choose the drug.", "दवा चुनें।");
      if (w === null || w < 2 || w > 200) return bad("Weight must be 2 to 200 kg.", "वज़न 2 से 200 किग्रा हो।");
      if (c !== null && (c < 0.1 || c > 5)) return bad("Concentration must be 0.1 to 5%.", "सांद्रता 0.1 से 5% हो।");
      var sh = shared();
      if (!sh || typeof sh.calc !== "function") return bad("Local anaesthetic dosing table is not loaded.", "लोकल एनेस्थेटिक खुराक तालिका लोड नहीं है।");
      var res = sh.calc({ drugId: meta.drugId, prep: meta.prep, weightKg: w, strengthPct: c });
      if (!res) return bad("This drug dose could not be calculated.", "इस दवा की खुराक की गणना नहीं हो सकी।");
      var byKg = r1(res.p.mgPerKg * res.w), mg = res.mg, cap = res.p.maxMg, ml = res.ml, lines = [];
      lines.push(res.capped
        ? { en: res.p.mgPerKg + " mg/kg gives " + byKg + " mg, above the " + cap + " mg cap, so the cap applies.", hi: res.p.mgPerKg + " mg/kg से " + byKg + " mg आता है, जो " + cap + " mg की सीमा से अधिक है, इसलिए सीमा लागू।" }
        : { en: res.p.mgPerKg + " mg/kg x " + res.w + " kg = " + byKg + " mg, under the " + cap + " mg cap.", hi: res.p.mgPerKg + " mg/kg x " + res.w + " किग्रा = " + byKg + " mg, " + cap + " mg की सीमा से कम।" });
      if (ml !== null) lines.push({ en: c + "% is " + r1(c * 10) + " mg/mL, so at most " + ml + " mL.", hi: c + "% यानी " + r1(c * 10) + " mg/mL, इसलिए अधिकतम " + ml + " mL।" });
      else lines.push({ en: "Enter the concentration to see the volume in mL.", hi: "mL में मात्रा देखने के लिए सांद्रता भरें।" });
      if (meta.drugId === "lidocaine" && meta.prep === "plain") lines.push({ en: "This is the UK SmPC/BNF figure (3 mg/kg, max 200 mg); US/ASRA references allow 4.5 mg/kg, max 300 mg.", hi: "यह UK SmPC/BNF सीमा है (3 mg/kg, अधिकतम 200 mg); US/ASRA संदर्भ 4.5 mg/kg, अधिकतम 300 mg तक मानते हैं।" });
      if (meta.drugId === "bupivacaine") lines.push({ en: "The 2 mg/kg, 150 mg single-dose cap follows UK SmPC 6621/BNF; US FDA Marcaine labels allow 175 mg plain or 225 mg with epinephrine.", hi: "2 mg/kg व 150 mg एकल-खुराक सीमा UK SmPC/BNF अनुसार है; US FDA Marcaine लेबल 175 mg (सादा) या 225 mg (एड्रेनालिन सहित) तक मानते हैं।" });
      if (meta.drugId === "ropivacaine") lines.push({ en: "Single-dose ceiling 200 mg reflects UK/EU Naropin SmPC field block and 1% lumbar epidural limits (major brachial plexus block labels allow 225 to 300 mg).", hi: "200 mg एकल-खुराक सीमा UK/EU Naropin SmPC फील्ड ब्लॉक व 1% लम्बर एपिड्यूरल अनुसार है (बड़े ब्रेकियल प्लेक्सस ब्लॉक में 225 से 300 mg तक)।" });
      if (meta.drugId === "prilocaine") lines.push({ en: "Prilocaine doses above 400 mg increase the risk of methaemoglobinaemia (treated with methylene blue 1 to 2 mg/kg IV).", hi: "400 mg से अधिक प्रिलोकेन खुराक पर मेथेमोग्लोबिनेमिया का जोखिम बढ़ता है (उपचार: मेथिलीन ब्लू 1 से 2 mg/kg IV)।" });
      lines.push({ en: "Source: " + res.source + ".", hi: "स्रोत: " + res.source + "।" });
      lines.push({ en: "Use lean body weight in obesity; do not cap dosing weight separately at 70 kg. Doses of different local anaesthetics add up.", hi: "मोटापे में लीन बॉडी वेट लें; वज़न को 70 किग्रा पर अलग से सीमित नहीं किया जाता। विभिन्न लोकल एनेस्थेटिक की खुराक जुड़ती है।" });
      lines.push({ en: "Keep 20% lipid emulsion ready wherever blocks are done.", hi: "जहाँ ब्लॉक किए जाते हैं वहाँ 20% लिपिड इमल्शन तैयार रखें।" });
      return { ok: true, value: mg, unit: "mg", ml: ml,
        label: { en: meta.en + ": max " + mg + " mg" + (ml !== null ? " (" + ml + " mL)" : ""), hi: meta.hi + ": अधिकतम " + mg + " mg" + (ml !== null ? " (" + ml + " mL)" : "") },
        lines: lines,
        rule: { en: "Maximum dose = min(mg/kg x lean dosing weight, product-label absolute mg cap); no separate 70 kg weight cutoff. Volume (mL) = dose (mg) / (concentration % x 10).",
          hi: "अधिकतम खुराक = min(mg/kg x लीन बॉडी वेट, उत्पाद-लेबल mg सीमा); 70 किग्रा की अलग वज़न कटऑफ नहीं। मात्रा (mL) = खुराक (mg) / (सांद्रता % x 10)।" } };
    },
    examples: [
      { values: { drug: "lido", weight: 70, conc: 1 }, expect: { value: 200, ml: 20 } },
      { values: { drug: "bupi", weight: 50, conc: 0.5 }, expect: { value: 100, ml: 20 } },
      { values: { drug: "bupiadr", weight: 90, conc: 0.5 }, expect: { value: 150, ml: 30 } },
      { values: { drug: "ropi", weight: 60, conc: 0.75 }, expect: { value: 180, ml: 24 } },
      { values: { drug: "ropi", weight: 90, conc: 0.75 }, expect: { value: 200, ml: 26.7 } },
      { values: { drug: "lidoadr", weight: 80, conc: 2 }, expect: { value: 500, ml: 25 } },
      { values: { drug: "levo", weight: 20, conc: 0.25 }, expect: { value: 40, ml: 16 } },
      { values: { drug: "prilo", weight: 90, conc: 1 }, expect: { value: 400, ml: 40 } },
      { values: { drug: "priloadr", weight: 90, conc: 2 }, expect: { value: 600, ml: 30 } }
    ]
  };
});
