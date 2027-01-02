/* StewardMD Drugs safety gate + trust labels (drg10v3).
   Pure logic first: fail closed outside validated adult use. No invented
   clinical rules, prices or sign-offs — unsigned/unknown is shown honestly. */
(function (root) {
  "use strict";
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function num(v) { var n = Number(v); return (v === "" || v == null || !isFinite(n)) ? null : n; }
  /* patient: {age, weightKg, pregnancy:'yes'|'no'|'unknown', lactation, egfr, hepatic:'none'|'mild'|'severe'|'unknown'} */
  function gate(p) {
    p = p || {}; var block = [], caution = [];
    var age = num(p.age), wt = num(p.weightKg), egfr = num(p.egfr);
    if (age == null) block.push("Enter age. Adult dosing cannot be checked without it.");
    else if (age < 18) block.push("Child: adult dose blocked. Use the paediatric dose and local protocol.");
    else if (age >= 75) caution.push("Age 75 or over: start low, check falls, kidney function and interacting medicines.");
    if (wt == null || wt <= 0) block.push("Enter weight in kg.");
    else if (wt < 40) caution.push("Low body weight: check weight-based maximum dose.");
    if (p.pregnancy !== "no") block.push(p.pregnancy === "yes"
      ? "Pregnancy: adult dose blocked. Check pregnancy section and specialist guidance first."
      : "Pregnancy status not answered. Answer it before dosing.");
    if (p.lactation === "yes") caution.push("Breastfeeding: check lactation section before prescribing.");
    if (egfr == null) block.push("Enter eGFR or CrCl. Kidney function must be known before patient dosing.");
    else if (egfr < 30) block.push("Severe kidney impairment (eGFR/CrCl under 30): standard adult dose blocked. Use renal dosing / specialist advice.");
    else if (egfr < 60) caution.push("Reduced kidney function: check renal adjustment before prescribing.");
    if (p.hepatic === "severe") block.push("Severe liver impairment: standard adult dose blocked. Check hepatic section / specialist advice.");
    else if (p.hepatic !== "none" && p.hepatic !== "mild") block.push("Liver status not answered. Answer it before dosing.");
    else if (p.hepatic === "mild") caution.push("Liver impairment: check hepatic adjustment.");
    return { ok: block.length === 0, block: block, caution: caution };
  }
  function coverage(rules) {
    var list = Array.isArray(rules) ? rules : ((rules && rules.rules) || []);
    // Count only rules that can actually fire: dead taxonomy duplicate rules
    // (epc:* subjects, stripped by the engine) never counted as coverage.
    var active = list.filter(function (r) {
      if (!r || r.active === false || r.status === "inactive") return false;
      return !(r.subjects || []).some(function (s) { return s.kind === "class" && String(s.value).indexOf("epc:") === 0; });
    });
    var high = active.filter(function (r) { return /contraindicated|major|critical|high/i.test(String(r.severity || "")); });
    function signed(r) { return !!(r && (r.signoffStatus === "signed" || r.signoffStatus === "grandfathered" || r.signedBy || r.reviewer || r.signOff)); }
    function sourced(r) { return !!(r && (r.source || r.sourceId || r.sourceUrl || (r.sources && r.sources.length))); }
    var cov = (!Array.isArray(rules) && rules && rules.coverage) || {};
    return { total: list.length, active: active.length, high: high.length,
      highSigned: high.filter(signed).length, highUnsigned: high.filter(function (r) { return !signed(r); }).length,
      sourced: active.filter(sourced).length,
      classifiedGenerics: cov.classifiedGenerics || null, genericsListed: cov.genericsListed || null };
  }
  function coverageText(c) {
    if (!c || !c.active) return "Interaction coverage unknown. Absence of a finding is not safety.";
    return "Checked against " + c.active + " firing interaction rules" +
      (c.classifiedGenerics ? " covering " + c.classifiedGenerics + " classified medicines" : "") +
      (c.highUnsigned ? " (" + c.highUnsigned + " high-severity rules awaiting clinician sign-off)" : "") +
      ". No matching rule is not a guarantee of safety.";
  }
  function freshness(dateStr, now) {
    if (!dateStr) return "Price date not recorded — verify MRP at pharmacy.";
    var d = new Date(dateStr); if (isNaN(d)) return "Price as of " + dateStr + ". Verify MRP at pharmacy.";
    return "Price as of " + d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) + ". MRP includes taxes unless pack states otherwise; NPPA ceiling, where shown, is the legal maximum.";
  }
  function countLabel(n, dateStr) {
    if (!n) return "Live brand count unavailable — not showing a stale number.";
    return Number(n).toLocaleString("en-IN") + " Indian brands" + (dateStr ? " · updated " + dateStr : " · live count");
  }
  function severityLabel(sev) {
    var s = String(sev || "").toLowerCase();
    if (/contraindicated|critical/.test(s)) return { icon: "⛔", word: "Critical — do not combine" };
    if (/major|high/.test(s)) return { icon: "⚠", word: "Major — review before prescribing" };
    if (/moderate|monitor/.test(s)) return { icon: "◐", word: "Review — monitor" };
    return { icon: "○", word: "Minor — note" };
  }

  /* ---- monograph emphasis (rendering only; data text never changed) ----
     Escape FIRST, then wrap clinically important points: dose/frequency/max
     and danger/severity phrases in <strong>, monitoring parameters/timing
     in <em>. Numbers are copied character-for-character, never animated.
     Placeholder tokens prevent nested wrapping. */
  function emphasise(text, section) {
    var s = esc(text == null ? "" : text).replace(/[\u0001\u0002]/g, "");
    if (!s) return s;
    var sec = String(section || "").toLowerCase();
    var doseSec = /dose|dosage|administration|admin|forms|quick|adult|ped|geriatric|infusion/.test(sec);
    var dangerSec = /contra|boxed|precaution|warning|pregnan|lactat|renal|hepatic|specific|serious|emergency|overdose|screen/.test(sec);
    var monSec = /monitor|warning|lab|screen/.test(sec);
    var ixSec = /interaction/.test(sec);
    var store = [];
    function wrap(tag) {
      return function (m) { store.push("<" + tag + ">" + m + "</" + tag + ">"); return "\u0001" + (store.length - 1) + "\u0002"; };
    }
    function pass(re, tag) { s = s.replace(re, wrap(tag)); }
    /* labels: Pregnancy: / Renal: / Monitoring: ... */
    s = s.replace(/(^|[\n.;]\s*)(Pregnancy|Lactation|Renal|Hepatic|Kidney|Liver|Monitoring|Contraindications?|Boxed warning|Warning|Caution|Maximum dose|Max dose)(\s*:)/gi,
      function (m, pre, lab, colon) { store.push("<strong>" + lab + colon + "</strong>"); return pre + "\u0001" + (store.length - 1) + "\u0002"; });
    /* monitoring timing + parameters italic (before frequency bold) */
    if (monSec) {
      pass(/\b(?:at baseline|baseline|every\s+\d+(?:\s*[-–]\s*\d+)?\s*(?:days?|weeks?|months?)|weekly|monthly|daily)\b/gi, "em");
      pass(/\b(?:eGFR|CrCl|creatinine|potassium|sodium|magnesium|calcium|LFTs?|liver function(?: tests?)?|CBC|full blood count|INR|aPTT|blood pressure|BP|heart rate|ECG|QTc? interval|QTc|blood glucose|HbA1c|lipids?|cholesterol|triglycerides|thyroid function|TSH|serum levels?|drug levels?|body weight|temperature|respiratory rate|oxygen saturation|SpO2|urine output|platelets?|haemoglobin|hemoglobin|neutrophils?|ALT|AST|bilirubin|albumin)\b/gi, "em");
    }
    /* danger phrases: hard stops everywhere, softer cautions in danger/interaction sections */
    pass(/\b(?:contraindicated|do not (?:use|give|administer|combine|exceed|stop abruptly)|must not|never (?:use|give|combine|exceed)|boxed warning)\b/gi, "strong");
    if (dangerSec || ixSec) pass(/\b(?:avoid(?: combination| concomitant use| use)?|not recommended|use with caution|stop immediately|seek (?:immediate|emergency) (?:medical )?(?:attention|care|help)|discontinue (?:immediately|if))\b/gi, "strong");
    /* interaction severity + action */
    if (ixSec) pass(/\b(?:major|moderate|minor|critical|monitor closely|dose adjustment|adjust (?:the )?dose|reduce (?:the )?dose|increase (?:the )?dose|separate administration)\b/gi, "strong");
    /* maximum wording */
    if (doseSec || dangerSec) pass(/\b(?:maximum|max\.|not to exceed|upper limit)\b/gi, "strong");
    /* dose numbers with units, ranges, fractions, percentages — values unchanged */
    pass(/\b\d+\/\d+\s*(?:tablets?|capsules?)\b|\b\d+(?:\.\d+)?(?:\s*(?:[-–]|to)\s*\d+(?:\.\d+)?)?\s*(?:mg\/kg\/day|mg\/kg|mcg\/kg|µg\/kg|units\/kg|mg\/m2|mg\/m²|mg|mcg|µg|ug|g|mL|ml|L|IU|units?|mEq|mmol\/L|mmol|tablets?|capsules?|drops?|puffs?|%)(?:\s*\/\s*(?:day|dose|kg|m2|m²|hour|hr|min))?(?![A-Za-z])/gi, "strong");
    /* frequency */
    pass(/\b(?:once|twice|three times|four times|\d+\s*(?:[-–]\s*\d+\s*)?times)\s+(?:daily|a day|per day|weekly)\b|\bevery\s+\d+(?:\s*[-–]\s*\d+)?\s*(?:hours?|hrs?|days?|weeks?|months?)\b/gi, "strong");
    if (doseSec) pass(/\b(?:OD|BD|TDS|QID|HS|PRN|STAT)\b/g, "strong");
    return s.replace(/\u0001(\d+)\u0002/g, function (m, i) { return store[Number(i)]; });
  }
  function matchWhy(q, name, kind) {
    q = String(q || "").toLowerCase().trim(); name = String(name || "").toLowerCase();
    if (q && name === q) return "Exact " + kind + " match";
    if (q && name.indexOf(q) === 0) return kind + " starts with your search";
    if (q && name.indexOf(q) >= 0) return kind + " contains your search";
    return "Matched by synonym or class";
  }
  if (typeof document !== "undefined" && !document.getElementById("drg10-css")) {
    var st = document.createElement("style"); st.id = "drg10-css";
    st.textContent = ".db-kind{display:inline-block;vertical-align:2px;font:700 10.5px/1 var(--sans,system-ui);color:var(--db-acc,#4338ca);background:var(--db-soft,#eef0ff);border-radius:999px;padding:3px 7px}" +
    ".db-comp{min-height:56px}.db-azb,.db-tier,.db-sort-btn{min-height:44px}" +
    ".db-msec-b strong,.gd-sec strong,.gd-qv strong,.db-qf-v strong{font-weight:800}" +
    ".db-msec-b em,.gd-sec em{font-style:italic}" +
    "@media(prefers-reduced-motion:reduce){.db-comp{animation:none!important}}";
    (document.head || document.documentElement).appendChild(st);
  }
  /* ---- UI sheet (browser only) ---- */
  function openGate(drug, onPass) {
    if (typeof document === "undefined") return;
    closeGate();
    var wrap = document.createElement("div"); wrap.id = "drgGate"; wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true"); wrap.setAttribute("aria-label", "Patient safety check before dosing " + (drug || ""));
    // z-index: above the Drugs page (1000), which opens it. At 900 it opened BEHIND that page and only showed over Home once
    // the page was closed (owner note "Background", iPad 2027-01-01); the Renal dose sheet that follows sits at 2147482000.
    wrap.innerHTML =
      '<style>#drgGate{position:fixed;inset:0;z-index:2147481900;background:rgba(10,15,20,.45);display:flex;align-items:flex-end;justify-content:center}' +
      '#drgGate .dg-card{background:var(--panel,#fff);color:var(--ink,#14202b);width:min(560px,100%);max-height:92dvh;overflow:auto;border-radius:24px 24px 0 0;padding:20px;font-family:var(--sans,system-ui)}' +
      '#drgGate h2{font-size:20px;margin:0 0 4px}#drgGate .dg-sub{padding:0;font-size:13.5px;color:var(--slate,#43566a);margin-bottom:14px;line-height:1.45}' +
      '#drgGate label{display:block;font-size:13px;font-weight:650;margin:12px 0 5px}' +
      '#drgGate input,#drgGate select{width:100%;min-height:48px;border:1px solid var(--line,#cfd8df);border-radius:12px;padding:10px 12px;font-size:16px;background:var(--panel,#fff);color:inherit;box-sizing:border-box}' +
      '#drgGate .dg-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;margin:0;padding:0;border:0;background:none}' +
      '#drgGate .dg-block{background:#fdecec;border:1px solid #e5a3a3;color:#7a1414;border-radius:14px;padding:12px 14px;font-size:14px;line-height:1.5;margin-top:14px}' +
      '#drgGate .dg-caution{background:#fff6dd;border:1px solid #e3cf8f;color:#5c4a08;border-radius:14px;padding:12px 14px;font-size:14px;line-height:1.5;margin-top:10px}' +
      'body.dark #drgGate .dg-block{background:#3a1717;color:#ffb4b4}body.dark #drgGate .dg-caution{background:#38300f;color:#f2dd9a}' +
      'body.dark #drgGate .dg-go{color:#071318}#drgGate .dg-actions{display:flex;gap:10px;margin:18px 0 0;padding:0;border:0;background:none}#drgGate button{min-height:50px;border-radius:14px;font-size:15px;font-weight:700;cursor:pointer}' +
      '#drgGate .dg-go{flex:1;background:var(--teal,#0e6e63);color:#fff;border:0}#drgGate .dg-cancel{padding:0 18px;background:transparent;border:1px solid var(--line,#cfd8df);color:inherit}</style>' +
      '<div class="dg-card"><h2>Patient check first</h2><div class="dg-sub">Adult dosing only for <b>' + esc(drug || "this drug") +
      '</b>. Answer these — if the patient is outside validated adult use, dosing stops here.</div>' +
      '<div class="dg-row"><div><label for="dgAge">Age (years)</label><input id="dgAge" type="number" inputmode="numeric" min="0" placeholder="e.g. 54"></div>' +
      '<div><label for="dgWt">Weight (kg)</label><input id="dgWt" type="number" inputmode="decimal" min="0" placeholder="e.g. 68"></div></div>' +
      '<label for="dgPreg">Pregnant?</label><select id="dgPreg"><option value="unknown">Not answered</option><option value="no">No</option><option value="yes">Yes</option></select>' +
      '<label for="dgEgfr">eGFR or CrCl (mL/min)</label><input id="dgEgfr" type="number" inputmode="decimal" min="0" placeholder="e.g. 72">' +
      '<label for="dgHep">Liver impairment?</label><select id="dgHep"><option value="unknown">Not answered</option><option value="none">None</option><option value="mild">Mild / moderate</option><option value="severe">Severe</option></select>' +
      '<div id="dgOut" aria-live="polite"></div>' +
      '<div class="dg-actions"><button type="button" class="dg-cancel" id="dgCancel">Cancel</button>' +
      '<button type="button" class="dg-go" id="dgGo">Check and continue</button></div></div>';
    document.body.appendChild(wrap);
    wrap.querySelector("#dgCancel").addEventListener("click", closeGate);
    wrap.addEventListener("click", function (e) { if (e.target === wrap) closeGate(); });
    wrap.querySelector("#dgGo").addEventListener("click", function () {
      var p = { age: wrap.querySelector("#dgAge").value, weightKg: wrap.querySelector("#dgWt").value,
        pregnancy: wrap.querySelector("#dgPreg").value, egfr: wrap.querySelector("#dgEgfr").value,
        hepatic: wrap.querySelector("#dgHep").value };
      var r = gate(p), out = wrap.querySelector("#dgOut");
      out.innerHTML = (r.block.length ? '<div class="dg-block" role="alert"><b>⛔ Stopped.</b><br>' + r.block.map(esc).join("<br>") + '</div>' : "") +
        (r.caution.length ? '<div class="dg-caution"><b>⚠ Caution.</b><br>' + r.caution.map(esc).join("<br>") + '</div>' : "");
      if (r.ok) { closeGate(); if (onPass) onPass(p, r); }
    });
    var first = wrap.querySelector("#dgAge"); if (first) first.focus();
  }
  function closeGate() { var w = typeof document !== "undefined" && document.getElementById("drgGate"); if (w) w.remove(); }
  var api = { esc: esc, gate: gate, coverage: coverage, coverageText: coverageText, freshness: freshness,
    countLabel: countLabel, severityLabel: severityLabel, matchWhy: matchWhy, emphasise: emphasise, openGate: openGate, closeGate: closeGate };
  root.SMD_DRUGS_SAFETY = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
