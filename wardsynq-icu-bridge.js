/* wardsynq-icu-bridge.js - one patient, one chart: WardSynQ ward chart <-> StewardMD ICU dashboard (window.SMD_WSQ_ICU).
 *
 * READ. "Open in ICU" on an open ward chart copies that patient into the ICU: who they are, bed, weight, allergies,
 * vitals and results with the time the RECORD gives them, and imaging reports. Rules it keeps:
 *   - ICU.beginPatientImport() decides whether the ICU may take this patient. Missing, refused or thrown: nothing loads.
 *   - Nothing undated is loaded, because the ICU would stamp it with "now". Nothing with a unit this file does not know.
 *   - A vital older than FRESH_MS is left out and said so: the ICU carries the last value of each vital forward as current.
 *   - Infusions, ventilator settings and medicines are not copied in either direction. The ward chart holds them.
 *
 * WRITE. Vitals a person types in the ICU after that can be saved to the record, through ward.js and the same
 * /ward/vitals route, offline outbox and idempotency key the ward's own card uses (WARD.bridge.saveVitals). It is a
 * button, never silent, and the list shows what will go. Only typed values are ever listed. A value equal to the one
 * already on screen is listed as "not sent" (the quick editor pre-fills it, so it may be the copied one).
 *
 * The link lives in ICU_STATE.wsq, so it is saved with the patient and dies with the patient (icu.js resetState).
 * App only: wardsynq.com does not load icu.js, so it does not load this file and ward.js draws no button there.
 * node --test test/wardsynq-icu-bridge.test.mjs
 */
(function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window : globalThis;
  if (G.SMD_WSQ_ICU) return;   // listed in both lazy bundles (icu and ward); with lazy boot off it is requested twice
  var SOURCE = "WardSynQ";
  /* The ICU's own limit for "charted recently" (icu.js ACUITY_STALE_MS). No published source sets this number. The
   * nearest: Royal College of Physicians, National Early Warning Score (NEWS) 2, 2017, where the longest interval
   * between two sets of vitals is 12 hours, so 24 hours means at least one set was missed. NEEDS CLINICIAN SIGN-OFF. */
  var FRESH_MS = 24 * 3600000;
  var SKEW_MS = 5 * 60000;        // the ward's own allowance for a fast clock (flowsheet-view.js CLOCK_SKEW_MS)
  var MAX_PAGES = 10;

  /* The ward's vital-sign codes (functions/_wardsynq/migrate-vitals.js VITAL_CODES) and the ICU field each one IS.
   * Same code and same unit, or it is not mapped. Weight goes to the patient, ACVPU has no ICU field. */
  var LOINC = { "8480-6": "sbp", "8462-4": "dbp", "8867-4": "hr", "8310-5": "temp", "59408-5": "spo2", "9279-1": "rr", "80288-4": "o2" };
  var WEIGHT = "29463-7";
  var UNIT = { sbp: ["mm[Hg]", "mmHg"], dbp: ["mm[Hg]", "mmHg"], hr: ["/min", "bpm"], rr: ["/min"], spo2: ["%"] };
  /* ICU field -> the name /ward/vitals takes. Urine output (mL/h here, a volume in mL there), GCS, lactate, CVP, EtCO2
   * and MAP have no exact equivalent on that route, so they are never offered. */
  var BACK = { hr: "pulse", sbp: "sbp", dbp: "dbp", rr: "rr", spo2: "spo2", temp: "temp", o2: "o2" };
  var STAYS = { gcs: "GCS", uop: "Urine output", lactate: "Lactate", cvp: "CVP", etco2: "EtCO₂" };
  var LABEL = { hr: "Heart rate", sbp: "Systolic BP", dbp: "Diastolic BP", rr: "Resp rate", spo2: "SpO₂", temp: "Temp", o2: "Extra oxygen" };
  var SHOW_UNIT = { hr: "/min", sbp: "mmHg", dbp: "mmHg", rr: "/min", spo2: "%", temp: "°C", o2: "" };

  /* Results: ICU field -> the units it can be read in and the factor to the unit icu.js stores (conventional units).
   * A result in any other unit, or with none, is not loaded. Factors are the ones icu.js WARD_CONV already uses.
   * Source: SI conversion factors for laboratory tests, AMA Manual of Style, 11th ed. (Oxford University Press, 2020),
   * rounded as icu.js has them; urea from its molar mass, 60.06 g/mol. 1 lakh = 100,000. NEEDS CLINICIAN SIGN-OFF. */
  var MEQ = { "meq/l": 1, "mmol/l": 1 }, MGDL = function (si, f) { var o = { "mg/dl": 1 }; o[si] = f; return o; };
  var CELLS = { "10*9/l": 1, "10^9/l": 1, "x10^9/l": 1, "x10*9/l": 1, "×10⁹/l": 1, "10*3/ul": 1, "10^3/ul": 1, "x10^3/ul": 1, "x10*3/ul": 1, "k/ul": 1, "/ul": 0.001, "/cumm": 0.001, "cells/cumm": 0.001, "cells/ul": 0.001, "/mm3": 0.001, "lakhs/cumm": 100, "lakh/cumm": 100, "lakhs/ul": 100, "lakh/ul": 100 };
  var ENZ = { "u/l": 1, "iu/l": 1 };
  var LAB_UNITS = {
    na: MEQ, k: MEQ, cl: MEQ, hco3: MEQ, ca: MGDL("mmol/l", 4.0), ica: { "mmol/l": 1 }, mg: MGDL("mmol/l", 2.43), po4: MGDL("mmol/l", 3.1),
    glu: MGDL("mmol/l", 18), creat: MGDL("umol/l", 1 / 88.4), urea: MGDL("mmol/l", 6.006), alb: { "g/dl": 1, "g/l": 0.1 }, hb: { "g/dl": 1, "g/l": 0.1, "g%": 1 },
    plt: CELLS, bili: MGDL("umol/l", 1 / 17.1), bili_d: MGDL("umol/l", 1 / 17.1), ast: ENZ, alt: ENZ, alp: ENZ, amylase: ENZ, lipase: ENZ,
    crp: { "mg/l": 1, "mg/dl": 10 }, lactate: { "mmol/l": 1 }, pct: { "ng/ml": 1, "ug/l": 1 }, hct: { "%": 1 }, neut: { "%": 1 }, inr: { "": 1, "ratio": 1, "inr": 1, "{inr}": 1 }
  };
  /* icu.js stores the white count as the report prints it, so its scale is left alone and only cell-count units pass. */
  var WBC_OK = { "10*9/l": 1, "10^9/l": 1, "x10^9/l": 1, "x10*9/l": 1, "10*3/ul": 1, "10^3/ul": 1, "x10^3/ul": 1, "x10*3/ul": 1, "k/ul": 1, "/ul": 0.001, "/cumm": 0.001, "cells/cumm": 0.001, "cells/ul": 0.001, "/mm3": 0.001 };
  LAB_UNITS.wbc = WBC_OK;

  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function str(v) { return v == null ? "" : String(v).trim(); }
  function phi(kind, v) { var P = G.SMD_PRIVACY_MODE; return P && P.wrap ? P.wrap(kind, v) : esc(v); }
  function toast(m) { try { if (G.toast) G.toast(m); } catch (e) {} }
  function now() { return Date.now(); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function clock(ts) { var d = new Date(ts); return isNaN(d.getTime()) ? "unknown time" : d.toLocaleString([], { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }); }
  function round(n, dp) { var p = Math.pow(10, dp); return Math.round(n * p) / p; }
  function unitKey(u) { return str(u).toLowerCase().replace(/[µμ]/g, "u").replace(/\s+/g, ""); }
  function newKey() {
    var s = ""; try { var a = new Uint8Array(16); G.crypto.getRandomValues(a); for (var i = 0; i < a.length; i++) s += (a[i] + 256).toString(16).slice(1); } catch (e) { s = Date.now().toString(16) + Math.random().toString(16).slice(2); }
    return "icu-" + s;
  }

  // ---- who is loaded ------------------------------------------------------------------------
  function state() { return G.ICU_STATE || null; }
  function realIcu() { var I = G.ICU; return I && I.mapWardLab && I.ingestWardHistory && I.ingestMonitor ? I : null; }   // the lazy stand-in has no mapWardLab
  /* The WardSynQ patient the ICU holds now, or null. The link must agree with the ICU's own idea of the patient. */
  function link() {
    var S = state(), L = S && S.wsq;
    if (!L || !L.orgId || !L.patientId || !L.encounterId) return null;
    var w = S.wardSync || {};
    if (str(w.patientId) !== L.patientId) return null;
    if (w.hospitalId != null && str(w.hospitalId) !== "" && str(w.hospitalId) !== L.orgId) return null;
    return L;
  }
  function sameMrn(L) { var S = state(), m = str(S && S.patient && S.patient.mrn); return !m || !L.mrn || m.toLowerCase() === L.mrn.toLowerCase(); }

  // ---- PURE: the record's FHIR resources to what the ICU takes ---------------------------------
  function codeOf(r) { var c = r && r.code && r.code.coding; return c && c[0] ? str(c[0].code) : ""; }
  function nameOf(r) { var c = r && r.code || {}; return str(c.text) || (c.coding && c.coding[0] && str(c.coding[0].display)) || ""; }
  function catOf(r) { var c = r && r.category && r.category[0] && r.category[0].coding; return c && c[0] ? str(c[0].code) : ""; }
  /* An allergy in the words it was reported in. The record's own name for it is a class ("penicillins"), or "unspecified"
   * when the hospital's content does not know the substance; the reported words are then only in the note. */
  function allergyName(r) {
    var rec = nameOf(r), m = /^Reported as: ([\s\S]+)$/.exec(str(r.note && r.note[0] && r.note[0].text)), said = m ? str(m[1]) : "";
    if (!said || said.toLowerCase() === rec.toLowerCase()) return rec;
    return rec.toLowerCase() === "unspecified" ? said : said + " [" + rec + "]";
  }
  function vitalValue(field, q) {
    var v = Number(q && q.value), u = str(q && q.unit);
    if (!q || q.value == null || !isFinite(v)) return null;
    if (field === "o2") return v === 1 ? "Yes" : v === 0 ? "No" : null;
    if (field === "temp") return u === "Cel" || u === "°C" ? v : u === "[degF]" || u === "°F" ? round((v - 32) * 5 / 9, 1) : null;
    return UNIT[field].indexOf(u) >= 0 ? v : null;
  }
  function ageFrom(dob, at) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(dob)); if (!m) return null;
    var d = new Date(at), a = d.getFullYear() - Number(m[1]);
    if (d.getMonth() + 1 < Number(m[2]) || (d.getMonth() + 1 === Number(m[2]) && d.getDate() < Number(m[3]))) a--;
    return a >= 0 && a < 130 ? a : null;
  }
  /**
   * PURE. resources: the FHIR resources /ward/fhir answered for ONE patient. chart: the open ward chart.
   * mapLab: icu.js mapWardLab. Returns null when the resources are not this patient's.
   */
  function bundleFrom(resources, chart, mapLab, at) {
    var pt = null, i, r;
    for (i = 0; i < resources.length; i++) if (resources[i] && resources[i].resourceType === "Patient") { pt = resources[i]; break; }
    if (!pt) return null;
    var ids = (pt.identifier || []).map(function (x) { return str(x && x.value).toLowerCase(); });
    if (chart.mrn && ids.length && ids.indexOf(str(chart.mrn).toLowerCase()) < 0) return null;
    var me = "Patient/" + pt.id;
    var mine = function (x) { var s = x.subject || x.patient; return !!(s && str(s.reference) === me); };
    var rows = {}, order = [], weight = null, labs = [], imaging = [], allergies = [];
    var out = { oldVitals: [], undated: 0, badUnit: [], onRecord: {} };
    var badUnit = function (n) { if (n && out.badUnit.indexOf(n) < 0) out.badUnit.push(n); };
    for (i = 0; i < resources.length; i++) {
      r = resources[i]; if (!r || r === pt || !mine(r)) continue;
      if (r.resourceType === "AllergyIntolerance") {
        var st = r.clinicalStatus && r.clinicalStatus.coding && r.clinicalStatus.coding[0] && r.clinicalStatus.coding[0].code;
        if (st === "inactive" || !nameOf(r) || /\(no longer true\b/.test(nameOf(r))) continue;   // a "no known allergies" that an allergy has since ended
        var re = r.reaction && r.reaction[0] && r.reaction[0].manifestation && r.reaction[0].manifestation[0] && str(r.reaction[0].manifestation[0].text);
        var a = allergyName(r) + (re && re !== "not recorded" ? " (" + re + ")" : "");
        if (allergies.indexOf(a) < 0) allergies.push(a);
        continue;
      }
      var ts = Date.parse(str(r.effectiveDateTime)), dated = isFinite(ts) && ts <= at + SKEW_MS;
      if (r.resourceType === "DiagnosticReport") {
        // An imaging report is one with words, no numbers, and a title the ICU knows as a modality.
        if (!str(r.conclusion) || (r.result && r.result.length) || r.status === "cancelled") continue;
        if (!dated) { out.undated++; continue; }
        imaging.push({ id: str(r.id), title: nameOf(r) + (r.status === "preliminary" ? " (preliminary)" : ""), text: str(r.conclusion), ts: ts });
        continue;
      }
      if (r.resourceType !== "Observation") continue;
      var code = codeOf(r), cat = catOf(r), q = r.valueQuantity;
      if (cat === "vital-signs" && code === WEIGHT) {
        if (!dated) { out.undated++; continue; }
        var kg = q && Number(q.value) > 0 ? (q.unit === "kg" ? Number(q.value) : q.unit === "[lb_av]" || q.unit === "lb" ? round(Number(q.value) * 0.45359237, 1) : null) : null;
        if (kg == null) badUnit("Body weight"); else if (!weight || ts > weight.ts) weight = { kg: kg, ts: ts };
        continue;
      }
      if (cat === "vital-signs" && own(LOINC, code)) {
        var f = LOINC[code], v = vitalValue(f, q);
        if (!dated) { out.undated++; continue; }
        if (v == null) { badUnit(LABEL[f]); continue; }
        out.onRecord[ts + "|" + f] = v;
        if (at - ts > FRESH_MS) { if (out.oldVitals.indexOf(LABEL[f]) < 0) out.oldVitals.push(LABEL[f]); continue; }
        if (!rows[ts]) { rows[ts] = { ts: ts }; order.push(ts); }
        rows[ts][f] = v;
        continue;
      }
      if (cat === "laboratory") {
        var test = nameOf(r), key = mapLab(test);
        if (!key || !q || q.value == null || !isFinite(Number(q.value))) continue;   // no ICU field, or a result in words: it stays on the ward chart
        if (!dated) { out.undated++; continue; }
        var table = LAB_UNITS[key], u = unitKey(q.unit);
        if (!table || !own(table, u)) { badUnit(test); continue; }
        // Handed over in the ICU's own unit: icu.js wardToSI would convert a stated SI unit a second time.
        var val = table[u] === 1 ? Number(q.value) : round(Number(q.value) * table[u], 3), unit = ICU_UNIT[key] || "";
        // icu.js wardToSI divides any platelet value above 1000 by 1000, so a true count of 1200 x10^9/L is handed over per uL.
        if (key === "plt" && val > 1) { val = round(val * 1000, 0); unit = "/uL"; }
        labs.push({ test: test, key: key, result: val, units: unit, date: new Date(ts).toISOString() });
      }
    }
    out.oldVitals = out.oldVitals.filter(function (n) { return !order.some(function (t) { return Object.keys(rows[t]).some(function (k) { return LABEL[k] === n; }); }); });
    order.sort(function (x, y) { return x - y; });
    out.patient = { name: (pt.name && pt.name[0] && str(pt.name[0].text)) || str(chart.name), mrn: str(chart.mrn), age: ageFrom(pt.birthDate, at),
      sex: pt.gender === "male" ? "M" : pt.gender === "female" ? "F" : pt.gender === "other" ? "Other" : "", bed: str(chart.bed), dept: str(chart.ward), hospital: str(chart.hospital), weightKg: weight ? weight.kg : null, allergies: allergies.join(", ") };
    out.weightTs = weight ? weight.ts : null;
    out.vitals = order.map(function (t) { return rows[t]; });
    out.labs = labs; out.imaging = imaging;
    return out;
  }
  /* The unit each converted result is now in, as icu.js names it. */
  var ICU_UNIT = { na: "mEq/L", k: "mEq/L", cl: "mEq/L", hco3: "mEq/L", ca: "mg/dL", mg: "mg/dL", po4: "mg/dL", glu: "mg/dL", creat: "mg/dL", urea: "mg/dL", alb: "g/dL", hb: "g/dL", plt: "x10^9/L", ica: "mmol/L", lactate: "mmol/L" };

  // ---- load ----------------------------------------------------------------------------------
  function say(why) {
    return why === "hospital" ? "Open this patient's hospital in the ward first, then try again."
      : why === "offline" ? "No connection. Nothing was changed in the ICU. Try again when you are online."
      : why === "auth" ? "You are not allowed to read this record, or your sign-in has ended. Sign in again, then try again."
      : why === "patient" ? "The record that came back is not this patient's. Nothing was loaded. Reload the ward chart."
      : "The record could not be read. Nothing was changed in the ICU. Try again.";
  }
  function readAll(orgId, patientId) {
    var B = G.WARD && G.WARD.bridge, all = [];
    if (!B) return Promise.reject({ why: "hospital" });
    function page(n) {
      return B.read(orgId, patientId, n).then(function (b) {
        if (!b || b.resourceType !== "Bundle") {
          var i = b && b.issue && b.issue[0], denied = (i && (i.code === "login" || i.code === "forbidden")) || (b && (b.error === "auth" || b.error === "permission" || b.error === "forbidden" || b.error === "unauthorized"));
          throw { why: denied ? "auth" : "failed" };
        }
        (b.entry || []).forEach(function (e) { if (e && e.resource) all.push(e.resource); });
        var more = (b.link || []).some(function (l) { return l && l.relation === "next"; });
        return more && n + 1 < MAX_PAGES ? page(n + 1) : { resources: all, cut: more };
      });
    }
    return page(0);
  }
  var busy = null;   // one load at a time
  /* chart: { orgId, hospital, patientId, encounterId, name, mrn, ward, bed, demo }. Resolves { ok, message }. */
  function load(chart) {
    if (busy) return busy;
    var I = realIcu(), refuse = function (m) { return { ok: false, message: m }; };
    if (!I) return Promise.resolve(refuse("The ICU dashboard is still loading. Try again in a moment."));
    if (!chart || !chart.orgId || !chart.patientId || !chart.encounterId) return Promise.resolve(refuse("Open the patient's ward chart first."));
    if (typeof I.beginPatientImport !== "function") return Promise.resolve(refuse("This ICU version cannot open a WardSynQ patient. Update the app."));
    var at = now();
    busy = readAll(chart.orgId, chart.patientId).then(function (got) {
      var b = bundleFrom(got.resources, chart, I.mapWardLab, at);
      if (!b) return refuse(say("patient"));
      // On a refresh the ICU may have moved to another patient while the record was being read.
      if (chart.refresh && !same(link(), chart)) return refuse("The ICU now shows another patient. Nothing was loaded.");
      return Promise.resolve(I.beginPatientImport({ source: SOURCE, hospitalId: chart.orgId, patientId: chart.patientId, name: b.patient.name, mrn: b.patient.mrn, expect: chart.refresh ? "same" : undefined })).then(function (g) {
        if (!g || g.ok !== true) return refuse((g && g.message) || "The ICU did not accept this patient. Nothing was loaded.");
        var r = apply(I, chart, b, got.cut, at);
        if (r.ok && g.message) r.message = g.message;   // what became of the patient who was open before
        return r;
      });
    }).then(null, function (e) { return refuse(say(e && e.why ? e.why : "offline")); }).then(function (r) { busy = null; return r; });
    return busy;
  }
  function same(L, c) { return !!(L && c && L.orgId === c.orgId && L.patientId === c.patientId && L.encounterId === c.encounterId); }
  function apply(I, chart, b, cut, at) {
    // The gate empties the ICU for a new patient and brings back a saved one, so a link that matches is this stay's own.
    var S = state(), old = S.wsq && same(S.wsq, chart) ? JSON.parse(JSON.stringify(S.wsq)) : null;
    // Demographics fill what is empty or what this file put there; a value a person corrected in the ICU stays.
    var put = {}, had = (old && old.copied) || {}, p = b.patient;
    Object.keys(p).forEach(function (k) {
      var cur = S.patient ? S.patient[k] : null, empty = cur == null || cur === "";
      if (p[k] == null || p[k] === "") return;
      if (empty || (own(had, k) && String(had[k]) === String(cur))) put[k] = p[k];
    });
    var res = I.ingestWardHistory({ source: SOURCE, hospitalId: chart.orgId, patientId: chart.patientId, patient: put,
      labs: b.labs.map(function (l) { return { test: l.test, result: l.result, units: l.units, date: l.date }; }) });
    if (res && res.ok === false) return { ok: false, message: res.message || "The ICU did not accept these results. Nothing was loaded." };
    if (str(S.wardSync && S.wardSync.patientId) !== chart.patientId) return { ok: false, message: "The ICU did not switch to this patient. Nothing more was loaded." };
    var had2 = {}; (S.vitals || []).forEach(function (r) { Object.keys(r).forEach(function (k) { if (k !== "ts" && r[k] != null) had2[r.ts + "|" + k] = 1; }); });
    var newest = {};
    b.vitals.forEach(function (row) {
      var o = {}, any = false;
      Object.keys(row).forEach(function (k) { if (k === "ts" || had2[row.ts + "|" + k]) return; o[k] = row[k]; any = true; if (!newest[k] || row.ts > newest[k]) newest[k] = row.ts; });
      if (any) { o.ts = row.ts; I.ingestMonitor(o); }
    });
    Object.keys(newest).forEach(function (k) { var c = S.src && S.src[k]; if (S.src && (!c || !(c.ts > newest[k]))) S.src[k] = { source: SOURCE, ts: newest[k] }; });
    if (b.imaging.length && I.ingestWardImaging && I._imgModality) {
      var img = b.imaging.filter(function (x) { var m = I._imgModality(x.title); return m && m.category !== "other"; });
      if (img.length) I.ingestWardImaging({ source: SOURCE, hospitalId: chart.orgId, patientId: chart.patientId, imaging: img.map(function (x) { return { reportId: x.id, studyName: x.title, report: x.text, reportDateTime: x.ts }; }) });
    }
    var copied = {}; Object.keys(had).forEach(function (k) { copied[k] = had[k]; }); Object.keys(put).forEach(function (k) { copied[k] = put[k]; });
    var charted = (old && old.charted) || [];
    // What was on its way (or on this device) and is now on the record is saved, and says so.
    charted.forEach(function (c) { if (c.st !== "saved" && c.st !== "same" && own(b.onRecord, c.ts + "|" + c.k) && String(b.onRecord[c.ts + "|" + c.k]) === String(c.v)) { c.st = "saved"; c.msg = ""; } });
    var times = b.vitals.length ? [b.vitals[0].ts, b.vitals[b.vitals.length - 1].ts] : null;
    S.wsq = { orgId: chart.orgId, hospital: str(chart.hospital), patientId: chart.patientId, encounterId: chart.encounterId, name: p.name, mrn: p.mrn, ward: str(chart.ward), bed: str(chart.bed), demo: !!chart.demo,
      asOf: at, copied: copied, charted: charted, stays: (old && old.stays) || [], paging: (old && old.paging) || null, vitalTimes: times, weightTs: b.weightTs, noAllergy: !p.allergies,
      left: { oldVitals: b.oldVitals, undated: b.undated, badUnit: b.badUnit, cut: !!cut } };
    return { ok: true, message: "", labs: b.labs.length, vitals: b.vitals.length };
  }

  // ---- what a person charts in the ICU ---------------------------------------------------------
  function merged(rows) {
    var m = {}; (rows || []).slice().sort(function (a, b) { return ((a && a.ts) || 0) - ((b && b.ts) || 0); }).forEach(function (r) { for (var k in r) if (own(r, k) && k !== "ts" && r[k] != null && r[k] !== "") m[k] = r[k]; });
    return m;
  }
  /* Called with one typed vitals entry. row: what icu.js filed. keys: the fields the person confirmed. */
  function charted(row, keys, before) {
    var L = link(); if (!L || !row || !row.ts) return;
    var key = newKey(), list = JSON.parse(JSON.stringify(L.charted || [])), n = list.length;
    // Typed here with no place on the ward's vitals route: said on screen, or it would look sent with the rest.
    var stays = (L.stays || []).slice();
    keys.forEach(function (k) { if (own(STAYS, k) && row[k] != null && row[k] !== "" && stays.indexOf(STAYS[k]) < 0) stays.push(STAYS[k]); });
    if (stays.length !== (L.stays || []).length) L.stays = stays;
    keys.forEach(function (k) {
      if (!own(BACK, k) || row[k] == null || row[k] === "") return;
      if (k === "o2" ? row[k] !== "Yes" && row[k] !== "No" : !isFinite(Number(row[k]))) return;
      var again = before[k] != null && String(before[k]) === String(row[k]);
      list.push({ id: row.ts + "|" + k, k: k, v: row[k], ts: row.ts, key: key, st: again ? "same" : "ready", msg: "", for: [L.orgId, L.patientId, L.encounterId] });
    });
    if (list.length === n) return;
    // Settled entries are kept short; anything unsent is never dropped.
    var settled = list.filter(function (c) { return c.st === "saved" || c.st === "same"; }).slice(-20);
    L.charted = list.filter(function (c) { return (c.st !== "saved" && c.st !== "same") || settled.indexOf(c) >= 0; });
  }
  function attach() {
    var I = realIcu(); if (!I || I._wsqAttached) return !!I;
    I._wsqAttached = true;
    var fw = I.ingestFromWard;
    I.ingestFromWard = function (bundle) {
      var S = state(), typed = !!(bundle && bundle.source === "Manual" && bundle.vitals && link());
      var before = typed ? merged(S.vitals) : null, n = typed ? S.vitals[S.vitals.length - 1] : null, nTs = n && n.ts, len = typed ? S.vitals.length : 0;
      var r = fw.apply(I, arguments);
      try { if (typed) { var row = S.vitals[S.vitals.length - 1]; if (row && (S.vitals.length > len || row.ts !== nTs)) charted(JSON.parse(JSON.stringify(row)), Object.keys(bundle.vitals), before); } } catch (e) {}
      return r;
    };
    return true;
  }

  // ---- save to the record ----------------------------------------------------------------------
  function mark(ids, st, msg) {
    var L = link(); if (!L) return;
    var list = JSON.parse(JSON.stringify(L.charted || []));
    list.forEach(function (c) { if (ids.indexOf(c.id) >= 0) { c.st = st; c.msg = msg || ""; } });
    L.charted = list;
  }
  function sendable(L) { return (L.charted || []).filter(function (c) { return c.st === "ready" || c.st === "failed" || (c.st === "sending" && !saving); }); }
  var saving = null;
  /* Sends each typed set once, with the time it was charted and the key made then: a repeat is the same write on the server. */
  function save() {
    if (saving) return saving;
    var L = link();
    if (!L) return Promise.resolve({ ok: false, message: "The ICU no longer shows this WardSynQ patient. Nothing was sent." });
    if (!sameMrn(L)) return Promise.resolve({ ok: false, message: "The MRN in the ICU does not match the WardSynQ record. Nothing was sent. Correct the MRN or reopen from the ward." });
    var B = G.WARD && G.WARD.bridge;
    if (!B) return Promise.resolve({ ok: false, message: say("hospital") });
    var who = { orgId: L.orgId, patientId: L.patientId, encounterId: L.encounterId }, sets = [], by = {};
    sendable(L).forEach(function (c) {
      if (!c.for || c.for[0] !== who.orgId || c.for[1] !== who.patientId || c.for[2] !== who.encounterId || !own(BACK, c.k)) return;
      if (!by[c.key]) { by[c.key] = { key: c.key, ts: c.ts, items: [] }; sets.push(by[c.key]); }
      by[c.key].items.push(c);
    });
    if (!sets.length) return Promise.resolve({ ok: false, message: "Nothing new to save." });
    var step = Promise.resolve();
    sets.forEach(function (s) {
      step = step.then(function () {
        if (!same(link(), who)) return;    // the ICU moved on: what is left stays unsent with its own patient
        var ids = s.items.map(function (c) { return c.id; }), vitals = {};
        s.items.forEach(function (c) { vitals[BACK[c.k]] = c.k === "o2" ? (c.v === "Yes" ? "1" : "0") : String(c.v); if (c.k === "temp") vitals.tempUnit = "C"; });
        mark(ids, "sending");
        return B.saveVitals({ orgId: who.orgId, encounterId: who.encounterId, patientId: who.patientId, vitals: vitals, recordedAt: new Date(s.ts).toISOString(), idempotencyKey: s.key }).then(function (r) { settle(who, s.items, r); },
          function () { if (same(link(), who)) mark(ids, "failed", "Not confirmed. Try again: it will not be saved twice."); });
      });
    });
    saving = step.then(function () { saving = null; return { ok: true, message: "" }; }, function () { saving = null; return { ok: false, message: "Could not save. Try again." }; });
    return saving;
  }
  /* PURE-ish. The server answers per reading; each one is reported as it says, never the batch as a whole. */
  function whyNot(r) {
    var a = (r && r.answer) || {}, e = str(a.error);
    if (r && r.why === "hospital") return say("hospital");
    if (r && r.why === "device") return "No connection, and this device could not keep it. Try again, or record it on paper.";
    if (a.ok) return "The record did not take this reading.";
    if (/^(auth|permission|unauthorized|forbidden)$/.test(e)) return "You are not allowed to record vitals here, or your sign-in has ended.";
    if (e === "encounter_not_found" || e === "encounter_patient_mismatch") return "This stay does not match the record. Reopen the patient from the ward.";
    if (e === "governance" || e === "refused") return "The record service refused it. Record it on the ward chart to see why.";
    return "Try again.";
  }
  /* PURE. What the server says about who was told (deterioration-alerts.js), as ward.js saveVitals shows it. The ICU also
   * says it for a score too incomplete to page: consciousness (ACVPU) has no field here, so it is often the missing one. */
  function pagingOf(a) {
    var d = a && a.deterioration, p = d && d.paging, out = [];
    if (!d) return null;
    if (!d.checked && d.say) out.push({ warn: true, text: str(d.say) });
    [["Early warning score", p && p.news2], ["Sepsis screen", p && p.sepsis]].forEach(function (y) {
      var x = y[1];
      if (!x || !x.say || (x.paged == null && x.state !== "incomplete")) return;
      out.push({ warn: x.paged !== true, text: y[0] + ": " + str(x.say) + (x.state === "incomplete" ? " Consciousness (ACVPU) is recorded on the ward chart, not here." : "") });
    });
    return { at: now(), says: out };
  }
  function settle(who, items, r) {
    if (!same(link(), who)) return;
    var told = pagingOf(r && r.answer); if (told) link().paging = told;
    if (r && r.state === "queued") { mark(items.map(function (c) { return c.id; }), "queued", "Saved on this device, not in the record yet. It sends when the connection returns."); return; }
    var a = (r && r.answer) || {}, why = whyNot(r);
    items.forEach(function (c) {
      var o = (a.observations || []).filter(function (x) { return x && new RegExp("-" + BACK[c.k] + "$").test(str(x.id)); })[0];
      if (o && !o.error && (o.written || o.skipped === "already_recorded")) mark([c.id], "saved");
      else mark([c.id], "failed", o && o.error ? "Try again." : why);
    });
  }

  // ---- screens ---------------------------------------------------------------------------------
  var WORD = { ready: "Not saved yet", sending: "Saving...", saved: "Saved", queued: "Waiting to send", failed: "Not saved", same: "Not sent: same as the value already shown" };
  function count(L, st) { return (L.charted || []).filter(function (c) { return st.indexOf(c.st) >= 0; }).length; }
  function btn(act, label, off) { return '<button class="icu-btn' + (act === "save" ? "" : " ghost") + '" style="width:auto;margin:0;padding:8px 12px;font-size:12px" data-icu-act="wsq:' + act + '"' + (off ? " disabled" : "") + ">" + label + "</button>"; }
  /* The persistent line in the ICU, drawn by icu.js on every tab of the patient. "" when this is not a WardSynQ patient. */
  function banner() {
    var L = link(); if (!L) return "";
    var h = '<div class="icu-ward" role="status" style="color:var(--ink);margin:0 0 8px"><div>WardSynQ record: ' + esc(L.hospital || L.orgId) + ", " + phi("name", L.name || "Name not recorded") + ", " + phi("id", L.mrn || "no MRN") + ". Data as of " + esc(clock(L.asOf)) + "." + (L.demo ? " Demo hospital." : "") + "</div>";
    var n = [];
    if (L.vitalTimes) n.push("Vitals from the ward were charted " + clock(L.vitalTimes[0]) + (L.vitalTimes[1] !== L.vitalTimes[0] ? " to " + clock(L.vitalTimes[1]) : "") + ".");
    else n.push("No vitals from the last 24 hours came across.");
    if (L.weightTs && now() - L.weightTs > FRESH_MS) n.push("Weight was recorded " + clock(L.weightTs) + ".");
    var f = L.left || {};
    if ((f.oldVitals || []).length) n.push("Older than 24 hours, not loaded: " + f.oldVitals.join(", ") + ".");
    if ((f.badUnit || []).length) n.push("Not loaded, unit missing or not known: " + f.badUnit.join(", ") + ".");
    if (f.undated) n.push(f.undated + " undated " + (f.undated === 1 ? "entry" : "entries") + " not loaded.");
    if (f.cut) n.push("Only the newest part of a long record was loaded.");
    if (L.noAllergy) n.push("No allergy came across. Check the ward chart.");
    n.push("Medicines, infusions and ventilator settings are not copied. See the ward chart.");
    h += '<div style="font-weight:500;margin-top:4px">' + esc(n.join(" ")) + "</div>";
    ((L.paging && L.paging.says) || []).forEach(function (x) {
      h += '<div role="alert" style="margin-top:6px;font-weight:700' + (x.warn ? ";color:var(--danger)" : "") + '">' + esc(x.text) + " (" + esc(clock(L.paging.at)) + ")</div>";
    });
    if ((L.stays || []).length) h += '<div style="margin-top:4px">' + esc("Typed here and not sent to the ward: " + L.stays.join(", ") + ". Chart it on the ward too.") + "</div>";
    var list = L.charted || [];
    if (list.length) {
      h += '<ul style="margin:8px 0 0;padding:0;list-style:none">' + list.map(function (c) {
        var st = c.st === "sending" && !saving ? "failed" : c.st;
        return '<li style="padding:4px 0;border-top:1px solid var(--line)">' + esc(LABEL[c.k]) + " <b>" + esc(c.v) + "</b> " + esc(SHOW_UNIT[c.k]) + ", " + esc(clock(c.ts)) + ". " + esc(WORD[st] || "") + "." + (c.msg ? " " + esc(c.msg) : st === "failed" ? " Not confirmed. Try again: it will not be saved twice." : "") + "</li>";
      }).join("") + "</ul>";
    }
    var k = sendable(L).length;
    h += '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">' + (k || saving ? btn("save", saving ? "Saving..." : "Save to WardSynQ record (" + k + ")", !!saving) : "") + btn("refresh", busy ? "Refreshing..." : "Refresh", !!busy) + btn("back", "Back to ward") + "</div></div>";
    return h;
  }
  /* The button on the ward's own chart header. ward.js draws it only where this file is loaded. */
  function button() { return '<button class="w-btn" data-w-act="icubridge" title="Open this patient in the ICU dashboard"><span class="material-symbols-outlined" aria-hidden="true">monitor_heart</span>Open in ICU</button>'; }

  function repaint() { try { var S = state(); if (S) S.wsq = S.wsq ? JSON.parse(JSON.stringify(S.wsq)) : null; } catch (e) {} }
  function icuReady() {
    if (realIcu()) return Promise.resolve(true);
    var B = G.SMD_LAZY_BOOT;
    if (!B || !B.load || !B.isLazy || !B.isLazy("icu")) return Promise.resolve(false);
    return Promise.resolve(B.load("icu")).then(function () { return !!realIcu(); }, function () { return false; });
  }
  var opening = false;
  /* "Open in ICU", pressed on an open ward chart. */
  function open() {
    if (opening) return Promise.resolve({ ok: false, message: "" });
    var B = G.WARD && G.WARD.bridge, c = B && B.chart();
    if (!c) { toast("Open the patient's ward chart first."); return Promise.resolve({ ok: false }); }
    if (!B.leave(true)) { toast("This chart has unsaved entries. Save or clear them first, then open the ICU."); return Promise.resolve({ ok: false }); }
    opening = true; toast("Opening in the ICU...");
    return icuReady().then(function (ok) {
      if (!ok) return { ok: false, message: "The ICU dashboard could not load. Check your connection and try again." };
      attach();
      return B.hospital(c.orgId).then(function (h) { c.hospital = h || c.orgId; return load(c); });
    }).then(function (r) {
      opening = false;
      if (!r.ok) { if (r.message) toast(r.message); return r; }
      B.leave(false); G.ICU.open("overview");
      if (r.message) toast(r.message);
      return r;
    }, function () { opening = false; toast(say("failed")); return { ok: false }; });
  }
  function refresh() {
    var L = link(); if (!L) return Promise.resolve({ ok: false });
    var c = { orgId: L.orgId, hospital: L.hospital, patientId: L.patientId, encounterId: L.encounterId, name: L.name, mrn: L.mrn, ward: L.ward, bed: L.bed, demo: L.demo, refresh: true };
    var p = load(c); repaint();
    return p.then(function (r) { repaint(); toast(r.ok ? "Updated from the WardSynQ record." : r.message); return r; });
  }
  function back() {
    var L = link(); if (!L) return;
    var go = function () {
      if (!(G.WARD && G.WARD.bridge)) { toast("The ward could not open. Check your connection and try again."); return; }
      try { G.ICU.close(); } catch (e) {}
      G.WARD.bridge.show(L.orgId, L.encounterId);
    };
    var B = G.SMD_LAZY_BOOT;
    if (G.WARD && G.WARD.bridge || !B || !B.isLazy || !B.isLazy("ward")) { go(); return; }
    Promise.resolve(B.load("ward")).then(go, go);
  }
  /* After the app restarts the ICU comes back with its patient, but the ward has not been loaded yet. Its transport is what
   * reads and saves, so it is fetched first. */
  function wardReady() {
    var B = G.SMD_LAZY_BOOT;
    if (G.WARD && G.WARD.bridge || !B || !B.isLazy || !B.isLazy("ward")) return null;
    return Promise.resolve(B.load("ward")).then(null, function () {});
  }
  function act(a) {
    if (a === "save" || a === "refresh") {
      var w = wardReady();
      if (w) { w.then(function () { if (G.WARD && G.WARD.bridge) act(a); else toast("The ward could not load, so nothing was sent. Check your connection and try again."); }); return; }
    }
    if (a === "save") { var p = save(); repaint(); p.then(function (r) { repaint(); if (r.message) toast(r.message); }); return; }
    if (a === "refresh") { refresh(); return; }
    if (a === "back") back();
  }

  G.SMD_WSQ_ICU = { SOURCE: SOURCE, FRESH_MS: FRESH_MS, attach: attach, link: link, load: load, save: save, open: open, refresh: refresh, back: back, act: act, banner: banner, button: button, _bundle: bundleFrom };
  attach();   // the ICU may already be here; when it is not, icu.js calls attach() as it finishes loading
})();
