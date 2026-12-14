/* StewardMD - Ask MaiK in Ward Sync (window.SMD_WARD_ASKMAIK). ES5 only.
 * Summarises labs, cultures, radiology and meds for the open Ward Sync patient,
 * answers quick asks and free follow-up questions through the existing MaiK
 * pipeline (StewardRAG.buildPackage -> SMD_AI.explainGrounded, fallback SMD_AI.explain).
 *
 * PHI INVARIANT: buildDeidPacket(input) is the ONLY source of clinical text sent
 * to MaiK. Names, IDs, episodes, beds, wards, doctors, hospital names/hosts,
 * phones, emails, addresses, Aadhaar-like numbers and absolute dates/years are
 * stripped and verified fail-closed by checkNoIdentifiers() before any AI call.
 * Conversations are strictly in-memory for the open patient and never persisted. */
(function (G) {
  "use strict";

  var MAX_PACKET_CHARS = 6000;
  var MAX_QUESTION_CHARS = 500;
  var REPORT_WAIT_MS = 10000;

  var MON_MAP = {
    JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5,
    JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11,
    JANUARY: 0, FEBRUARY: 1, MARCH: 2, APRIL: 3, JUNE: 5,
    JULY: 6, AUGUST: 7, SEPTEMBER: 8, OCTOBER: 9, NOVEMBER: 10, DECEMBER: 11
  };

  var HONORIFICS = {
    mr: 1, mrs: 1, ms: 1, miss: 1, dr: 1, prof: 1, shri: 1, smt: 1, km: 1, kumari: 1,
    master: 1, baby: 1, sir: 1, madam: 1, pt: 1, patient: 1, consultant: 1, doctor: 1
  };

  var NON_PERSON_ROLE = {
    radiology: 1, pathology: 1, microbiology: 1, biochemistry: 1, haematology: 1, hematology: 1,
    laboratory: 1, lab: 1, pharmacy: 1, nursing: 1, medicine: 1, surgery: 1,
    unknown: 1, none: 1, na: 1, nil: 1, department: 1, hospital: 1, clinic: 1
  };

  var CLINICAL_SPECIALTY = {
    "general medicine": 1, "general surgery": 1, "internal medicine": 1,
    "cardiology": 1, "nephrology": 1, "neurology": 1, "pulmonology": 1,
    "gastroenterology": 1, "endocrinology": 1, "rheumatology": 1,
    "haematology": 1, "hematology": 1, "oncology": 1, "urology": 1,
    "orthopaedics": 1, "orthopedics": 1, "paediatrics": 1, "pediatrics": 1,
    "obstetrics": 1, "gynaecology": 1, "gynecology": 1, "obstetrics and gynaecology": 1,
    "psychiatry": 1, "dermatology": 1, "ophthalmology": 1, "ent": 1,
    "anaesthesia": 1, "anesthesia": 1, "emergency medicine": 1, "critical care": 1
  };

  var ADDRESS_STOP = {
    road: 1, street: 1, lane: 1, near: 1, opposite: 1, behind: 1, flat: 1,
    house: 1, floor: 1, block: 1, phase: 1, sector: 1, colony: 1, nagar: 1,
    city: 1, town: 1, village: 1, district: 1, dist: 1, state: 1, india: 1,
    main: 1, cross: 1, east: 1, west: 1, north: 1, south: 1, post: 1, pin: 1
  };

  function str(v) { return v == null ? "" : String(v); }
  function trim(v) { return str(v).replace(/^\s+|\s+$/g, ""); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  function escHtml(s) {
    return str(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function htmlToText(s) {
    var t = str(s);
    if (!/[<&]/.test(t)) return trim(t);
    t = t.replace(/<\s*br\s*\/?>/gi, "\n").replace(/<\/\s*(div|p|li|tr|h[1-6])\s*>/gi, "\n");
    if (typeof DOMParser !== "undefined") {
      try {
        var doc = new DOMParser().parseFromString(t, "text/html");
        t = (doc && doc.body && doc.body.textContent) || t.replace(/<[^>]*>/g, "");
      } catch (e) {
        t = t.replace(/<[^>]*>/g, "");
      }
    } else {
      t = t.replace(/<[^>]*>/g, "")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'");
    }
    t = t.replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ");
    var lines = t.split("\n"), out = [], i, line;
    for (i = 0; i < lines.length; i++) {
      line = trim(lines[i]);
      if (line || (out.length && out[out.length - 1])) out.push(line);
    }
    return out.join("\n").replace(/\n{3,}/g, "\n\n").replace(/^\s+|\s+$/g, "");
  }

  // ---- Flag check (mirrors icu.js icuAskMaikOn + master switch) ----
  function askMaikMasterOn() {
    try {
      if (G.SMD_AI && typeof G.SMD_AI.on === "function") return !!G.SMD_AI.on();
      var v = G.localStorage && G.localStorage.getItem("smd_ai");
      return v === null || v === undefined ? true : v === "1";
    } catch (e) { return true; }
  }

  function wardAskMaikOn() {
    if (!askMaikMasterOn()) return false;
    try {
      var search = (G.location && G.location.search) || "";
      var m = search.match(/[?&]wardaskmaik=([^&]+)/);
      if (m && m[1] != null) {
        var q = String(m[1]).toLowerCase();
        return q === "1" || q === "on" || q === "true";
      }
      var v = G.localStorage && G.localStorage.getItem("smd_ward_askmaik");
      return v === null || v === undefined ? true : v === "1";
    } catch (e) { return true; }
  }

  // ---- Identifier extraction & exact whole-token scrubbing ----
  function addToken(map, list, raw) {
    var v = trim(raw);
    if (!v || v.length < 2) return;
    var k = v.toLowerCase();
    if (map[k]) return;
    map[k] = 1;
    list.push(v);
  }

  function addPersonField(map, list, raw) {
    var full = trim(raw);
    if (!full || full.length < 2) return;
    var lowFull = full.toLowerCase();
    if (NON_PERSON_ROLE[lowFull] || HONORIFICS[lowFull]) return;
    addToken(map, list, full);
    var parts = full.split(/[\s.,;:()\/]+/), i, tok, low;
    for (i = 0; i < parts.length; i++) {
      tok = trim(parts[i]);
      low = tok.toLowerCase();
      if (tok.length >= 2 && !HONORIFICS[low] && !NON_PERSON_ROLE[low]) {
        addToken(map, list, tok);
      }
    }
  }

  function addIdField(map, list, raw) {
    var full = trim(raw);
    if (!full || full.length < 2) return;
    addToken(map, list, full);
    // Also capture compound alphanumeric prefix segments like "IP2026" in "IP2026-7788"
    var parts = full.split(/[-\/\s]+/), i, p;
    if (parts.length > 1) {
      for (i = 0; i < parts.length; i++) {
        p = trim(parts[i]);
        if ((/[A-Za-z]/.test(p) && /\d/.test(p) && p.length >= 3) || /^\d{5,}$/.test(p)) {
          addToken(map, list, p);
        }
      }
    }
  }

  function extractIdentifiers(patient, extra) {
    patient = patient || {};
    extra = extra || {};
    var seen = {}, list = [];

    // Names
    ["patientFirstName", "patientLastName", "patientMiddleName", "name", "patientName", "fullName"].forEach(function (k) {
      if (patient[k]) addPersonField(seen, list, patient[k]);
    });

    // IDs
    ["patientId", "mrn", "uhid", "ipNo", "ipNumber", "regNo", "episodeId", "visitId", "uid", "id", "aadhaar", "abha"].forEach(function (k) {
      if (patient[k] != null && patient[k] !== "") addIdField(seen, list, patient[k]);
    });

    // Bed (skip bare 1-2 digit numbers as standalone tokens to avoid eating lab numbers)
    ["bedName", "bed", "bedNo"].forEach(function (k) {
      var b = trim(patient[k]);
      if (!b) return;
      if (/^\d{1,2}$/.test(b)) {
        addToken(seen, list, "bed " + b);
        addToken(seen, list, "bed:" + b);
        addToken(seen, list, "bed#" + b);
      } else if (b.length >= 2) {
        addToken(seen, list, b);
      }
    });

    // Ward / unit / floor
    ["wardName", "wardDescription", "ward", "unit", "unitName", "floorName", "floorDescription", "floor"].forEach(function (k) {
      var w = trim(patient[k]);
      if (w.length >= 2 && !/^\d{1,2}$/.test(w)) addToken(seen, list, w);
    });

    // Dept: scrub only if it looks like a unit code or hospital-specific label, never generic specialties
    ["deptDescription", "dept"].forEach(function (k) {
      var d = trim(patient[k]);
      if (!d || d.length < 2) return;
      if (!CLINICAL_SPECIALTY[d.toLowerCase()]) addToken(seen, list, d);
    });

    // Doctors / consultants / staff on patient
    ["employeeFirstName", "doctor", "consultant", "treatingDoctor", "attending", "staffName"].forEach(function (k) {
      if (patient[k]) addPersonField(seen, list, patient[k]);
    });

    // Contact & location
    ["phone", "mobile", "contact", "tel"].forEach(function (k) {
      var ph = trim(patient[k]);
      if (!ph) return;
      addToken(seen, list, ph);
      var digits = ph.replace(/\D/g, "");
      if (digits.length >= 6) addToken(seen, list, digits);
    });
    if (patient.email) addToken(seen, list, patient.email);
    if (patient.address) {
      var addr = trim(patient.address);
      if (addr.length >= 3) addToken(seen, list, addr);
      addr.split(/[\s,;\/]+/).forEach(function (w) {
        var t = trim(w);
        if (t.length >= 4 && !ADDRESS_STOP[t.toLowerCase()]) addToken(seen, list, t);
      });
    }

    // Hospital name / host
    [patient.hospital, patient.hospitalName, patient.host, extra.hospital, extra.host].forEach(function (h) {
      var v = trim(h);
      if (v.length >= 3 && !/^(localhost|127\.0\.0\.1)$/i.test(v)) addToken(seen, list, v);
    });

    // Person names attached to imaging / labs metadata
    (extra.imaging || []).forEach(function (im) {
      if (!im) return;
      if (im.doctor) addPersonField(seen, list, im.doctor);
      if (im.enteredBy) addPersonField(seen, list, im.enteredBy);
      if (im.radiologist) addPersonField(seen, list, im.radiologist);
    });
    (extra.labs || []).forEach(function (lb) {
      if (!lb) return;
      if (lb.doctor) addPersonField(seen, list, lb.doctor);
      if (lb.enteredBy) addPersonField(seen, list, lb.enteredBy);
    });

    list.sort(function (a, b) { return b.length - a.length; });
    return list;
  }

  function makeBoundaryRegex(tok) {
    // No ES2018 lookbehind so iOS 15 WebKit never throws SyntaxError.
    return new RegExp("(^|[^A-Za-z0-9])(" + escRe(tok) + ")(?=$|[^A-Za-z0-9])", "gi");
  }

  function scrubKnownIdentifiers(text, identifiers) {
    var t = str(text);
    if (!t || !identifiers || !identifiers.length) return t;
    var i;
    for (i = 0; i < identifiers.length; i++) {
      if (!identifiers[i]) continue;
      t = t.replace(makeBoundaryRegex(identifiers[i]), "$1[removed]");
    }
    t = t.replace(/\[removed\](?:\s*\[removed\])+/g, "[removed]");
    return t;
  }

  // ---- Dates -> relative days ("Day 0 08:00", "Day +3 08:00") ----
  function makeDateInfo(y, m, d, hh, mm, hasTime) {
    if (y < 1900 || y > 2099 || m < 0 || m > 11 || d < 1 || d > 31) return null;
    var mid = new Date(y, m, d, 0, 0, 0, 0);
    if (mid.getFullYear() !== y || mid.getMonth() !== m || mid.getDate() !== d) return null;
    var full = new Date(y, m, d, hh || 0, mm || 0, 0, 0);
    return {
      midMs: mid.getTime(),
      ms: full.getTime(),
      hasTime: !!hasTime,
      hh: hh || 0,
      mm: mm || 0
    };
  }

  function parseDateInfo(raw) {
    var s = trim(raw);
    if (!s) return null;
    var m;
    // 1) yyyy-mm-dd or yyyy/mm/dd with optional time
    m = /^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2}))?/.exec(s);
    if (m) return makeDateInfo(+m[1], +m[2] - 1, +m[3], m[4] != null ? +m[4] : 0, m[5] != null ? +m[5] : 0, m[4] != null);

    // 2) dd-MON-yyyy (GHIS: 21-NOV-2026 07:51)
    m = /^(\d{1,2})[-\/\s]([A-Za-z]{3,9})[-\/\s](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(s);
    if (m && MON_MAP[m[2].toUpperCase()] != null) {
      return makeDateInfo(+m[3], MON_MAP[m[2].toUpperCase()], +m[1], m[4] != null ? +m[4] : 0, m[5] != null ? +m[5] : 0, m[4] != null);
    }

    // 3) Month dd, yyyy (Dec 10, 2026)
    m = /^([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?(?:,\s*|\s+)(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(s);
    if (m && MON_MAP[m[1].toUpperCase()] != null) {
      return makeDateInfo(+m[3], MON_MAP[m[1].toUpperCase()], +m[2], m[4] != null ? +m[4] : 0, m[5] != null ? +m[5] : 0, m[4] != null);
    }

    // 4) dd/mm/yyyy or dd-mm-yyyy or dd.mm.yyyy (India/GHIS DMY)
    m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})(?:[T\s]+(\d{1,2}):(\d{2}))?/.exec(s);
    if (m) {
      var a = +m[1], b = +m[2], y = +m[3];
      var day = a, mon = b - 1;
      if (b > 12 && a <= 12) { mon = a - 1; day = b; }
      return makeDateInfo(y, mon, day, m[4] != null ? +m[4] : 0, m[5] != null ? +m[5] : 0, m[4] != null);
    }

    // 5) Fallback Date.parse for ISO with timezone etc.
    if (/^\d{4}-/.test(s)) {
      var ts = Date.parse(s);
      if (!isNaN(ts)) {
        var dt = new Date(ts);
        return makeDateInfo(dt.getFullYear(), dt.getMonth(), dt.getDate(), dt.getHours(), dt.getMinutes(), /T|\d:\d{2}/.test(s));
      }
    }
    return null;
  }

  function formatRelativeDate(raw, day0Ms) {
    var info = parseDateInfo(raw);
    if (!info || day0Ms == null) return "";
    var days = Math.round((info.midMs - day0Ms) / 86400000);
    var label = days === 0 ? "Day 0" : (days > 0 ? "Day +" + days : "Day " + days);
    if (info.hasTime) label += " " + pad2(info.hh) + ":" + pad2(info.mm);
    return label;
  }

  function convertInlineDates(text, day0Ms) {
    var t = str(text);
    if (!t) return t;
    var MON_RE = "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";
    function rep(m) {
      var r = day0Ms != null ? formatRelativeDate(m, day0Ms) : "";
      return r || "[date]";
    }
    t = t.replace(/\b(?:19|20)\d{2}[\/-](?:0?[1-9]|1[0-2])[\/-](?:0?[1-9]|[12]\d|3[01])(?:[T\s]+\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?Z?)?\b/g, rep);
    t = t.replace(/\b(?:0?[1-9]|[12]\d|3[01])([\/.\-])(?:0?[1-9]|1[0-2])\1(?:19|20)\d{2}(?:\s+\d{1,2}:\d{2})?\b/g, rep);
    t = t.replace(new RegExp("\\b(?:0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?[-\\s]+(?:" + MON_RE + ")[-\\s]+(?:19|20)\\d{2}(?:\\s+\\d{1,2}:\\d{2})?\\b", "gi"), rep);
    t = t.replace(new RegExp("\\b(?:" + MON_RE + ")[-\\s]+(?:0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?(?:,\\s*|[-\\s]+)(?:19|20)\\d{2}(?:\\s+\\d{1,2}:\\d{2})?\\b", "gi"), rep);
    return t;
  }

  function scrubFreeText(text, identifiers, day0Ms) {
    var t = htmlToText(text);
    if (!t) return "";
    // Convert parseable dates to relative days BEFORE SMD_redactPHI turns them into generic [date]
    t = convertInlineDates(t, day0Ms);
    try {
      if (typeof G !== "undefined" && G.SMD_redactPHI) t = G.SMD_redactPHI(t);
    } catch (e) {}

    // Built-in fallback redactions (also protects when running standalone without reasoning.js)
    t = t.replace(/\b[\w.+-]+@[\w.-]+\.\w{2,}\b/g, "[redacted]");
    t = t.replace(/\b(Registration\s*(?:Number|No\.?)|Hospital\s*(?:Number|No\.?)|Hosp\s*(?:Number|No\.?)|Reg\s*(?:Number|No\.?)|OPD\s*(?:Number|No\.?)|OP\s*(?:Number|No\.?)|IPD\s*(?:Number|No\.?)|IP\s*(?:Number|No\.?)|CR\s*(?:Number|No\.?)|UHID(?:\s*(?:Number|No\.?))?|MRN(?:\s*(?:Number|No\.?))?|UID|Episode(?:\s*ID)?)\b\s*[:#.]?\s*(?=[A-Za-z0-9\/-]*\d)[A-Za-z0-9\/-]{3,20}\b/gi, "$1: [redacted]");
    t = t.replace(/\b(Name|Patient|Pt\.?\s?Name|Father|Mother|Guardian|Husband|Wife|Address|Addr)\b\s*:\s*[^\n]+/gi, "$1: [redacted]");
    t = t.replace(/\b(DOB|D\.?O\.?B|Date of Birth)\b\s*[:]?\s*\S+/gi, "$1: [redacted]");
    t = t.replace(/\b(?:\d{4}[ -]\d{4}[ -]\d{4}|[Xx*]{4}[ -]?[Xx*]{4}[ -]?\d{4}|\d{12})\b/g, "[redacted]");
    t = t.replace(/(\+?\d[\d\s-]{8,}\d)/g, function (m) {
      return m.replace(/\D/g, "").length >= 10 ? "[redacted]" : m;
    });
    // Remaining 2-digit-year dates and month-year phrases
    t = t.replace(/(^|[^0-9.])\b(?:0?[1-9]|[12]\d|3[01])([\/.])(?:0?[1-9]|1[0-2])\2\d{2}\b(?![0-9.])/g, "$1[date]");
    t = t.replace(/\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[-\s]+(?:19|20)\d{2}\b/gi, "[date]");
    // Year mentions in non-measurement contexts (never strip WBC/dose numbers like "WBC 2050" or "2000 mg")
    t = t.replace(/\b(in|since|from|on|year|born|admitted|dated)\s+(?:19|20)\d{2}\b/gi, "$1 [year]");
    t = t.replace(/\((?:19|20)\d{2}\)/g, "([year])");

    // Exact whole-token scrub of every known identifier for THIS patient
    t = scrubKnownIdentifiers(t, identifiers);
    return trim(t);
  }

  function ageBandOf(dobOrAge) {
    var s = trim(dobOrAge);
    if (!s) return "";
    var a = NaN;
    var m = /^(\d{1,3})\s*(?:y|yr|yrs|years?)?$/i.exec(s);
    if (m) {
      a = parseInt(m[1], 10);
    } else {
      var info = parseDateInfo(s);
      if (info) {
        var now = new Date();
        var birth = new Date(info.midMs);
        a = now.getFullYear() - birth.getFullYear();
        var md = now.getMonth() - birth.getMonth();
        if (md < 0 || (md === 0 && now.getDate() < birth.getDate())) a--;
      }
    }
    if (isNaN(a) || a < 0 || a > 129) return "";
    var lo = Math.floor(a / 10) * 10;
    return lo + "-" + (lo + 9);
  }

  function normSex(g) {
    var s = trim(g).toLowerCase();
    if (!s) return "";
    if (s.charAt(0) === "m") return "M";
    if (s.charAt(0) === "f") return "F";
    if (s === "other" || s === "o") return "Other";
    return trim(g);
  }

  // ---- Fail-closed verifier ----
  function checkNoIdentifiers(text, identifiersOrPatient) {
    var t = str(text);
    var ids = Array.isArray(identifiersOrPatient)
      ? identifiersOrPatient
      : extractIdentifiers(identifiersOrPatient || {});
    var found = [], seen = {}, i, tok;

    function flag(v) {
      var k = String(v).toLowerCase();
      if (!seen[k]) { seen[k] = 1; found.push(v); }
    }

    for (i = 0; i < ids.length; i++) {
      tok = ids[i];
      if (!tok) continue;
      if (makeBoundaryRegex(tok).test(t)) flag(tok);
    }

    // Generic leak checks: emails, 10+ digit phones/Aadhaar, absolute dates with 4-digit years
    var em = t.match(/\b[\w.+-]+@[\w.-]+\.\w{2,}\b/g);
    if (em) for (i = 0; i < em.length; i++) flag(em[i]);

    var nums = t.match(/\+?\d[\d\s-]{8,}\d/g);
    if (nums) {
      for (i = 0; i < nums.length; i++) {
        if (nums[i].replace(/\D/g, "").length >= 10) flag(nums[i]);
      }
    }

    var d1 = t.match(/\b(?:19|20)\d{2}[\/-](?:0?[1-9]|1[0-2])[\/-](?:0?[1-9]|[12]\d|3[01])\b/g);
    if (d1) for (i = 0; i < d1.length; i++) flag(d1[i]);

    var d2 = t.match(/\b(?:0?[1-9]|[12]\d|3[01])([\/.\-])(?:0?[1-9]|1[0-2])\1(?:19|20)\d{2}\b/g);
    if (d2) for (i = 0; i < d2.length; i++) flag(d2[i]);

    var d3 = t.match(/\b(?:0?[1-9]|[12]\d|3[01])[-\s]+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[-\s]+(?:19|20)\d{2}\b/gi);
    if (d3) for (i = 0; i < d3.length; i++) flag(d3[i]);

    return { ok: found.length === 0, found: found };
  }

  // ---- Pure packet builder (the ONLY source of clinical text sent to MaiK) ----
  function isCultureRow(r) {
    if (!r) return false;
    if (r.antibiogram && trim(r.antibiogram)) return true;
    var lbl = (str(r.order) + " " + str(r.test)).toLowerCase();
    if (/culture|sensitivit|bactec|gram\s*stain|afb|truenat|cbnaat|fungal|histopath/.test(lbl)) return true;
    var res = str(r.result);
    if (/<[a-z!/]/i.test(res) || res.length > 80) return true;
    return false;
  }

  function labFlag(r) {
    if (!r) return "";
    if (r.critical && trim(r.critical) && trim(r.critical) !== "0") return "CRITICAL";
    var v = parseFloat(str(r.result).replace(/[^\d.\-]/g, ""));
    var lo = parseFloat(r.low), hi = parseFloat(r.high);
    if (!isNaN(v)) {
      if (!isNaN(hi) && v > hi) return "HIGH";
      if (!isNaN(lo) && v < lo) return "LOW";
    }
    return "";
  }

  function collectAllDateStrings(patient, labs, imaging, meds) {
    var out = [];
    (labs || []).forEach(function (r) {
      if (!r) return;
      if (r.date) out.push(r.date);
      if (r.collected) out.push(r.collected);
      if (r.reported) out.push(r.reported);
    });
    (imaging || []).forEach(function (im) {
      if (!im) return;
      if (im.date) out.push(im.date);
      if (im.reported) out.push(im.reported);
      var txt = str(im.report);
      var m1 = txt.match(/\b(?:19|20)\d{2}[\/-]\d{1,2}[\/-]\d{1,2}\b/g);
      var m2 = txt.match(/\b\d{1,2}[\/.\-]\d{1,2}[\/.\-](?:19|20)\d{2}\b/g);
      if (m1) out = out.concat(m1);
      if (m2) out = out.concat(m2);
    });
    (meds || []).forEach(function (m) {
      if (m && m.dateTime) out.push(m.dateTime);
    });
    return out;
  }

  function computeDay0(patient, labs, imaging, meds) {
    patient = patient || {};
    var adm = patient.admissionDate || patient.admittedAt || patient.admission_date || patient.admitDate;
    if (adm) {
      var admInfo = parseDateInfo(adm);
      if (admInfo) return admInfo.midMs;
    }
    var dates = collectAllDateStrings(patient, labs, imaging, meds);
    var minMid = null, i, info;
    for (i = 0; i < dates.length; i++) {
      info = parseDateInfo(dates[i]);
      if (info && (minMid === null || info.midMs < minMid)) minMid = info.midMs;
    }
    return minMid;
  }

  function isConsumableMed(m) {
    var t = str(m && (m.drugText || m.genericName || m.name || ""));
    if (!t) return false;
    try {
      if (G.GHISMEDS && typeof G.GHISMEDS.isConsumable === "function") return G.GHISMEDS.isConsumable(t);
    } catch (e) {}
    return /\b(syringe|needle|cannula|catheter|dressing|gauze|glove|swab|bandage|diaper|underpad|electrode|tubing)\b/i.test(t);
  }

  function appendBudgeted(lines, maxChars) {
    var out = [], used = 0, i, line, addLen;
    for (i = 0; i < lines.length; i++) {
      line = lines[i];
      if (!line) continue;
      addLen = line.length + (out.length ? 1 : 0);
      if (used + addLen > maxChars) break;
      out.push(line);
      used += addLen;
    }
    return out.join("\n");
  }

  function buildDeidPacket(input) {
    // Accept either { patient, labs, imaging, meds, question, ... } or positional args
    var opts = input;
    if (!opts || (arguments.length > 1 && opts.patient === undefined && opts.labs === undefined)) {
      opts = {
        patient: arguments[0] || {},
        labs: arguments[1] || [],
        imaging: arguments[2] || [],
        meds: arguments[3] || [],
        question: arguments[4] || ""
      };
    }
    var patient = opts.patient || {};
    var labs = Array.isArray(opts.labs) ? opts.labs : [];
    var imaging = Array.isArray(opts.imaging) ? opts.imaging : [];
    var meds = Array.isArray(opts.meds) ? opts.meds : [];
    var labsLoaded = opts.labsLoaded !== false;
    var imagingLoaded = opts.imagingLoaded !== false;
    var medsLoaded = opts.medsLoaded !== false;

    var identifiers = extractIdentifiers(patient, { labs: labs, imaging: imaging, meds: meds, hospital: opts.hospital, host: opts.host });
    var day0Ms = computeDay0(patient, labs, imaging, meds);
    var ageBand = ageBandOf(patient.age != null ? patient.age : patient.dob);
    var sex = normSex(patient.sex || patient.gender);

    var headerParts = ["Ward inpatient"];
    headerParts.push("Age: " + (ageBand || "not stated"));
    if (sex) headerParts.push("Sex: " + sex);
    var header = headerParts.join(" | ");

    // 1) Separate culture/narrative rows from discrete numeric/short labs
    var cultureLines = [], discreteByTest = {}, testOrder = [];
    labs.forEach(function (r) {
      if (!r || !r.test) return;
      var rawDate = r.collected || r.date || r.reported || "";
      var rel = formatRelativeDate(rawDate, day0Ms);
      var info = parseDateInfo(rawDate);
      var ts = info ? info.ms : 0;
      if (isCultureRow(r)) {
        var title = scrubFreeText((r.order ? r.order + " - " : "") + r.test, identifiers, day0Ms);
        var body = scrubFreeText(r.result, identifiers, day0Ms);
        var abx = r.antibiogram ? scrubFreeText(r.antibiogram, identifiers, day0Ms) : "";
        var line = "- " + title + (rel ? " (" + rel + ")" : "") + (body ? ": " + body : "");
        if (abx) line += " | Antibiogram: " + abx.replace(/\n+/g, "; ");
        cultureLines.push(line);
        return;
      }
      var nm = trim(r.test), key = nm.toLowerCase();
      if (!discreteByTest[key]) { discreteByTest[key] = { name: nm, pts: [] }; testOrder.push(key); }
      discreteByTest[key].pts.push({
        result: trim(r.result),
        units: trim(r.units),
        low: r.low,
        high: r.high,
        range: trim(r.range),
        flag: labFlag(r),
        rel: rel,
        ts: ts
      });
    });

    var abnormalLines = [], normalLines = [], abnormalSummary = [];
    testOrder.forEach(function (k) {
      var grp = discreteByTest[k];
      grp.pts.sort(function (a, b) { return a.ts - b.ts; });
      var latest = grp.pts[grp.pts.length - 1];
      var earliest = grp.pts[0];
      var nameClean = scrubFreeText(grp.name, identifiers, day0Ms);
      var valStr = scrubFreeText(latest.result, identifiers, day0Ms) + (latest.units ? " " + latest.units : "");
      var refStr = latest.range ? scrubFreeText(latest.range, identifiers, day0Ms)
        : (latest.low != null && latest.high != null && latest.low !== "" && latest.high !== "" ? (latest.low + "-" + latest.high) : "");
      var trendStr = "";
      if (grp.pts.length > 1 && earliest.result !== latest.result) {
        trendStr = "; trend " + scrubFreeText(earliest.result, identifiers, day0Ms) + " -> " + scrubFreeText(latest.result, identifiers, day0Ms) +
          (earliest.rel ? " since " + earliest.rel : "");
      }
      var tag = latest.flag ? "[" + latest.flag + (refStr ? ", ref " + refStr : "") + "]" : (refStr ? "[ref " + refStr + "]" : "");
      var line = "- " + nameClean + " " + valStr + (tag ? " " + tag : "") + (latest.rel ? " (" + latest.rel + ")" : "") + trendStr;
      if (latest.flag) {
        abnormalLines.push(line);
        abnormalSummary.push(nameClean + " " + valStr);
      } else {
        normalLines.push(line);
      }
    });

    // 2) Radiology (impression first)
    var imgLines = [], imagingSummary = [];
    imaging.forEach(function (im) {
      if (!im) return;
      var study = scrubFreeText(im.studyName || im.testName || "Imaging", identifiers, day0Ms);
      var rel = formatRelativeDate(im.date || im.reported || "", day0Ms);
      var body = "";
      if (im.sections && im.sections.length) {
        var imp = null, rest = [];
        im.sections.forEach(function (s) {
          if (!s || !s.body) return;
          if (!imp && /impression|conclusion/i.test(s.heading || "")) imp = s.body;
          else rest.push(s.heading + ": " + s.body);
        });
        body = (imp ? "Impression: " + imp + (rest.length ? " | " + rest.join(" | ") : "") : rest.join(" | "));
      } else {
        body = str(im.report);
      }
      body = scrubFreeText(body, identifiers, day0Ms).replace(/\n+/g, " ");
      if (body.length > 420) body = body.slice(0, 417) + "...";
      imgLines.push("- " + study + (rel ? " (" + rel + ")" : "") + ": " + (body || "No report text."));
      imagingSummary.push(study + (body ? ": " + body.slice(0, 140) : ""));
    });

    // 3) Medications (exclude obvious consumables)
    var medLines = [];
    meds.forEach(function (m) {
      if (!m || isConsumableMed(m)) return;
      var nm = scrubFreeText(m.drugText || m.genericName || m.name || "", identifiers, day0Ms);
      if (!nm) return;
      var det = [m.dosage, m.route, m.frequency, m.duration].map(function (x) { return scrubFreeText(x, identifiers, day0Ms); }).filter(Boolean).join(" ");
      var rel = formatRelativeDate(m.dateTime || "", day0Ms);
      medLines.push("- " + nm + (det ? " (" + det + ")" : "") + (rel ? " [" + rel + "]" : ""));
    });

    var scrubbedQ = opts.question ? scrubFreeText(opts.question, identifiers, day0Ms).slice(0, MAX_QUESTION_CHARS) : "";
    var missingSections = [];
    if (!labsLoaded) missingSections.push("Labs");
    if (!imagingLoaded) missingSections.push("Radiology");
    if (!medsLoaded) missingSections.push("Medications");

    // Assemble sections within MAX_PACKET_CHARS, prioritising abnormal labs, cultures, radiology, meds
    var qSection = scrubbedQ ? ("Clinician question: " + scrubbedQ) : "";
    var reserveQ = qSection ? qSection.length + 2 : 0;
    var avail = MAX_PACKET_CHARS - header.length - 2 - reserveQ;

    var secLabs = !labsLoaded
      ? "Labs: not loaded"
      : (abnormalLines.length
          ? "Abnormal labs:\n" + appendBudgeted(abnormalLines, Math.min(1800, Math.floor(avail * 0.36)))
          : (normalLines.length ? "Abnormal labs: none" : "Labs: none recorded"));

    var secCultures = cultureLines.length
      ? "Cultures and narrative results:\n" + appendBudgeted(cultureLines, Math.min(1200, Math.floor(avail * 0.24)))
      : "";

    var secImg = !imagingLoaded
      ? "Radiology: not loaded"
      : (imgLines.length
          ? "Radiology:\n" + appendBudgeted(imgLines, Math.min(1400, Math.floor(avail * 0.28)))
          : "Radiology: none recorded");

    var secMeds = !medsLoaded
      ? "Medications: not loaded"
      : (medLines.length
          ? "Medications:\n" + appendBudgeted(medLines, Math.min(900, Math.floor(avail * 0.18)))
          : "Medications: none recorded");

    var coreParts = [header, secLabs];
    if (secCultures) coreParts.push(secCultures);
    coreParts.push(secImg);
    coreParts.push(secMeds);

    var coreText = coreParts.join("\n\n");
    var rem = MAX_PACKET_CHARS - coreText.length - reserveQ - 2;
    if (labsLoaded && normalLines.length && rem > 120) {
      var normBlock = "Other recent labs:\n" + appendBudgeted(normalLines, rem - 20);
      if (normBlock.length > 22) coreParts.push(normBlock);
    }
    if (qSection) coreParts.push(qSection);

    var finalText = coreParts.join("\n\n").slice(0, MAX_PACKET_CHARS);

    return {
      text: finalText,
      question: scrubbedQ,
      identifiers: identifiers,
      day0Ms: day0Ms,
      meta: {
        ageBand: ageBand,
        sex: sex,
        labCount: labs.length,
        abnormalCount: abnormalLines.length,
        cultureCount: cultureLines.length,
        imagingCount: imaging.length,
        medCount: medLines.length,
        missingSections: missingSections,
        abnormalSummary: abnormalSummary.slice(0, 8),
        imagingSummary: imagingSummary.slice(0, 4)
      }
    };
  }

  // ---- Runtime state (strictly in-memory for the open patient, never persisted) ----
  var _state = {
    patientId: null,
    log: [],
    busy: false,
    busyMsg: "",
    err: null,
    errMsg: "",
    lastAsk: null,
    data: {
      patient: null,
      labs: [],
      imaging: [],
      meds: [],
      labsLoaded: false,
      imagingLoaded: false,
      medsLoaded: false,
      labsLoading: false,
      imagingLoading: false,
      medsLoading: false
    },
    fetchPromises: null
  };

  function resetPatientState(pid) {
    _state.patientId = pid ? String(pid) : null;
    _state.log = [];
    _state.busy = false;
    _state.busyMsg = "";
    _state.err = null;
    _state.errMsg = "";
    _state.lastAsk = null;
    _state.data = {
      patient: null,
      labs: [],
      imaging: [],
      meds: [],
      labsLoaded: false,
      imagingLoaded: false,
      medsLoaded: false,
      labsLoading: false,
      imagingLoading: false,
      medsLoading: false
    };
    _state.fetchPromises = null;
  }

  // ---- Loading patient reports (reuses GHIS drawer cache, awaits when in-flight) ----
  function withTimeout(p, ms) {
    return new Promise(function (resolve) {
      var settled = false;
      var t = setTimeout(function () { if (!settled) { settled = true; resolve({ timedOut: true }); } }, ms);
      Promise.resolve(p).then(function (v) {
        if (!settled) { settled = true; clearTimeout(t); resolve({ ok: true, value: v }); }
      }, function () {
        if (!settled) { settled = true; clearTimeout(t); resolve({ failed: true }); }
      });
    });
  }

  function ensurePatientLoads(pid) {
    var GHIS = G.GHIS;
    if (!GHIS || !pid) return Promise.resolve();
    var targetPid = String(pid);
    if (_state.fetchPromises && _state.fetchPromises.pid === targetPid) return _state.fetchPromises.all;

    if (GHIS.getPatientRecord) {
      _state.data.patient = GHIS.getPatientRecord(targetPid) || { patientId: targetPid };
    } else if (GHIS.getPatients) {
      var list = GHIS.getPatients() || [], i;
      for (i = 0; i < list.length; i++) {
        if (String(list[i].patientId) === targetPid) { _state.data.patient = list[i]; break; }
      }
    }

    var cache = GHIS.getDrawerCache ? GHIS.getDrawerCache(targetPid) : null;
    _state.data.labsLoading = true;
    _state.data.imagingLoading = true;
    _state.data.medsLoading = true;

    var labsRawP = (cache && cache.labs) || (GHIS.fetchLabTests ? GHIS.fetchLabTests(targetPid) : Promise.resolve([]));
    var imgRawP = (cache && cache.imaging) || (GHIS.fetchImaging ? GHIS.fetchImaging(targetPid) : Promise.resolve([]));
    if (cache && !cache.imaging) cache.imaging = imgRawP;
    var medsRawP = (cache && cache.meds) || (GHIS.fetchMedications ? GHIS.fetchMedications(targetPid) : Promise.resolve({ rows: [], failed: false }));

    var labsP = Promise.resolve(labsRawP).then(function (rows) {
      if (_state.patientId !== targetPid) return;
      _state.data.labs = Array.isArray(rows) ? rows : [];
      _state.data.labsLoaded = true;
      _state.data.labsLoading = false;
      updatePreviewUI();
    }, function () {
      if (_state.patientId !== targetPid) return;
      _state.data.labsLoaded = false;
      _state.data.labsLoading = false;
      updatePreviewUI();
    });

    var imgP = Promise.resolve(imgRawP).then(function (recs) {
      if (_state.patientId !== targetPid) return;
      _state.data.imaging = Array.isArray(recs) ? recs : [];
      _state.data.imagingLoaded = true;
      _state.data.imagingLoading = false;
      updatePreviewUI();
    }, function () {
      if (_state.patientId !== targetPid) return;
      _state.data.imagingLoaded = false;
      _state.data.imagingLoading = false;
      updatePreviewUI();
    });

    var medsP = Promise.resolve(medsRawP).then(function (res) {
      if (_state.patientId !== targetPid) return;
      var rows = Array.isArray(res) ? res : (res && Array.isArray(res.rows) ? res.rows : []);
      var failed = !!(res && res.failed);
      _state.data.meds = rows;
      _state.data.medsLoaded = !failed;
      _state.data.medsLoading = false;
      updatePreviewUI();
    }, function () {
      if (_state.patientId !== targetPid) return;
      _state.data.medsLoaded = false;
      _state.data.medsLoading = false;
      updatePreviewUI();
    });

    var allP = withTimeout(Promise.all([labsP, imgP, medsP]), REPORT_WAIT_MS);
    _state.fetchPromises = { pid: targetPid, all: allP };
    return allP;
  }

  function anyReportsLoading() {
    return !!(_state.data.labsLoading || _state.data.imagingLoading || _state.data.medsLoading);
  }

  // ---- Prompt presets & AI pipeline ----
  var QUICK_ASKS = [
    {
      id: "summarise",
      label: "Summarise all reports",
      prompt: "Summarise all available reports for this ward patient clearly for a clinician: (1) Abnormal labs and trends, (2) Cultures and antibiotic sensitivities, (3) Radiology impressions, (4) Current medications, and (5) Needs attention (key findings or gaps to verify). Advisory only, clinician decides. Never state a definitive diagnosis or instruct stopping medications."
    },
    {
      id: "labs",
      label: "Explain abnormal labs",
      prompt: "Explain the abnormal laboratory values and trends in this patient's context, noting clinical significance and what to check next. Advisory only, clinician decides."
    },
    {
      id: "cultures",
      label: "Cultures and antibiotics",
      prompt: "Summarise any culture and sensitivity or antibiogram results alongside current medications, noting alignment or gaps to review (or note if no cultures are recorded). Advisory only, clinician decides; never instruct stopping medications."
    },
    {
      id: "radiology",
      label: "Radiology in plain words",
      prompt: "Explain the radiology report findings and impressions in plain, clear clinical words and highlight what needs attention. Advisory only, clinician decides."
    },
    {
      id: "plan",
      label: "Plan for today",
      prompt: "Draft an advisory plan for today organised problem-wise: (1) Investigations to consider, (2) Monitoring parameters, and (3) Treatment considerations to review. Advisory draft only, the clinician decides; never state a definitive diagnosis or instruct stopping medications."
    }
  ];

  function buildHistoryText(log, identifiers, day0Ms) {
    var recent = (log || []).slice(-3);
    if (!recent.length) return "";
    return recent.map(function (t) {
      var q = scrubFreeText(t.q, identifiers, day0Ms);
      var a = scrubFreeText(String(t.a || "").slice(0, 600), identifiers, day0Ms);
      return "Q: " + q + "\nA: " + a;
    }).join("\n\n");
  }

  function stripMarkers(txt) {
    return str(txt)
      .replace(/@@\s*FOLLOWUP:[\s\S]*?(?:@@|$)/gi, "")
      .replace(/@@REFINE:[\s\S]*?@@/gi, "")
      .replace(/@@\s*MORE\s*@@/gi, "\n\n")
      .replace(/^\s+|\s+$/g, "");
  }

  function buildFinalPrompt(displayQuestion, aiInstruction, pkt, historyLog) {
    var hist = buildHistoryText(historyLog, pkt.identifiers, pkt.day0Ms);
    var qClean = scrubFreeText(aiInstruction || displayQuestion, pkt.identifiers, pkt.day0Ms).slice(0, MAX_QUESTION_CHARS);
    var prompt = "You are answering a clinical question about the de-identified ward inpatient below. " +
      "Use only the patient context provided; if a section is marked not loaded or missing, note that explicitly. " +
      "Advisory only, the clinician decides; never give a definitive diagnosis or instruct stopping medications.\n\n" +
      "PATIENT CONTEXT (de-identified)\n" + pkt.text +
      (hist ? "\n\nEARLIER IN THIS CONVERSATION\n" + hist : "") +
      "\n\nCLINICIAN QUESTION: " + qClean;
    return prompt;
  }

  function sendAsk(displayLabel, aiInstruction, opts) {
    opts = opts || {};
    if (!wardAskMaikOn()) return Promise.resolve({ ok: false, error: "ai-off" });
    var rawQ = trim(displayLabel);
    if (!rawQ || _state.busy) return Promise.resolve({ ok: false, error: "busy" });

    var pid = _state.patientId || (G.GHIS && G.GHIS._patientId);
    if (!pid) return Promise.resolve({ ok: false, error: "no-patient" });
    pid = String(pid);

    _state.err = null;
    _state.errMsg = "";
    _state.busy = true;
    _state.lastAsk = { label: rawQ, prompt: aiInstruction || rawQ };

    var needFetch = !_state.fetchPromises || _state.fetchPromises.pid !== pid;
    var needWait = needFetch || anyReportsLoading();
    _state.busyMsg = needWait ? "Waiting for ward reports..." : "Reviewing de-identified reports...";
    renderBody();

    return (needWait ? ensurePatientLoads(pid) : Promise.resolve()).then(function () {
      if (_state.patientId !== pid) return { ok: false, error: "switched" };
      _state.busyMsg = "Reviewing de-identified reports...";
      renderBody();

      var pkt = buildDeidPacket({
        patient: _state.data.patient || {},
        labs: _state.data.labs,
        imaging: _state.data.imaging,
        meds: _state.data.meds,
        question: "",
        labsLoaded: _state.data.labsLoaded,
        imagingLoaded: _state.data.imagingLoaded,
        medsLoaded: _state.data.medsLoaded
      });

      var shownQ = scrubFreeText(rawQ, pkt.identifiers, pkt.day0Ms).slice(0, MAX_QUESTION_CHARS);
      var priorTurns = _state.log.slice(-3);
      var prompt = typeof opts.overridePrompt === "string"
        ? opts.overridePrompt
        : buildFinalPrompt(rawQ, aiInstruction || rawQ, pkt, priorTurns);

      var caseData = {
        age: pkt.meta.ageBand || undefined,
        sex: pkt.meta.sex || undefined,
        abnormalLabs: pkt.meta.abnormalSummary || [],
        radiologyImpressions: pkt.meta.imagingSummary || []
      };
      // FAIL CLOSED: scan EVERYTHING that can leave the phone (prompt, grounding caseData, the
      // fallback explain() context) for any surviving identifier, not only the prompt string.
      var chk = checkNoIdentifiers(prompt + "\n" + str(pkt.text) + "\n" + JSON.stringify(caseData), pkt.identifiers);
      if (!chk.ok) {
        _state.busy = false;
        _state.err = "phi-blocked";
        _state.errMsg = "Could not remove all identifiers. Nothing was sent.";
        try { if (G.SMD_HAPTICS && G.SMD_HAPTICS.error) G.SMD_HAPTICS.error(); } catch (e) {}
        renderBody();
        return { ok: false, error: "phi-blocked", blocked: true };
      }

      _state.log.push({ q: shownQ || rawQ, a: "" });
      renderBody();

      var assess = { infectious: [], nonInfectious: [] };

      var call;
      if (G.StewardRAG && G.StewardRAG.buildPackage && G.SMD_AI && G.SMD_AI.explainGrounded) {
        call = Promise.resolve(G.StewardRAG.buildPackage(assess, { question: prompt, caseData: caseData }))
          .then(function (pkg) {
            if (!pkg) {
              return G.SMD_AI.explain ? G.SMD_AI.explain(pkt.text, shownQ) : { error: "no-package" };
            }
            pkg.question = prompt;
            return G.SMD_AI.explainGrounded(pkg, { depth: "concise" });
          })
          .catch(function () { return { error: "server" }; });
      } else if (G.SMD_AI && G.SMD_AI.explain) {
        call = Promise.resolve(G.SMD_AI.explain(pkt.text, prompt)).catch(function () { return { error: "server" }; });
      } else {
        call = Promise.resolve({ error: "ai-off" });
      }

      return Promise.resolve(call).then(function (r) {
        if (_state.patientId !== pid) return { ok: false, error: "switched" };
        _state.busy = false;
        var txt = r && r.text ? stripMarkers(r.text) : "";
        if (txt) {
          _state.log[_state.log.length - 1].a = txt;
          try { if (G.SMD_HAPTICS && G.SMD_HAPTICS.success) G.SMD_HAPTICS.success(); } catch (e) {}
          renderBody();
          return { ok: true, text: txt, prompt: prompt };
        }
        _state.log.pop();
        var code = (r && r.error) || "server";
        _state.err = code;
        _state.errMsg = errorMessageFor(code, r && r.message);
        try { if (G.SMD_HAPTICS && G.SMD_HAPTICS.error) G.SMD_HAPTICS.error(); } catch (e) {}
        renderBody();
        return { ok: false, error: code };
      });
    });
  }

  function errorMessageFor(code, customMsg) {
    if (code === "phi-blocked") return "Could not remove all identifiers. Nothing was sent.";
    if (code === "ai-off") return "MaiK is turned off in Settings.";
    if (code === "quota") return "AI usage limit reached. Try again later.";
    if (code === "timeout") return "MaiK took too long to answer. Tap Retry.";
    if (code === "LOCAL_CAPABILITY_REQUIRED" && customMsg) return String(customMsg);
    return "MaiK could not answer right now. Tap Retry.";
  }

  // ---- CSS (restrained dark green #071318 / #0D1D23 / #42CDB5 + light tokens, no glows/gradients) ----
  function ensureCss() {
    if (typeof document === "undefined" || document.getElementById("ward-askmaik-css")) return;
    var css = ""
      + ":root{--wam-bg:#f6f7f5;--wam-surf:#ffffff;--wam-inset:#eef2f0;--wam-ink:#14202b;--wam-mut:#5a7184;--wam-bd:#d7dee3;--wam-acc:#0e6e63;--wam-acc-ink:#ffffff;--wam-acc-soft:#e3f1ee;--wam-bad:#ab1c2c;--wam-bad-bg:#fbe7e9}"
      + "body.dark,body.v3-dark{--wam-bg:#071318;--wam-surf:#0D1D23;--wam-inset:#071318;--wam-ink:#e8f1f2;--wam-mut:#9bb0bd;--wam-bd:rgba(255,255,255,0.12);--wam-acc:#42CDB5;--wam-acc-ink:#071318;--wam-acc-soft:rgba(66,205,181,0.14);--wam-bad:#f08a7e;--wam-bad-bg:rgba(240,138,126,0.14)}"
      + ".ghis-askmaik-btn{position:relative;margin-left:auto;display:inline-flex;align-items:center;gap:6px;min-height:46px;padding:0 14px;border-radius:11px;border:1px solid var(--wam-acc);background:var(--wam-surf);color:var(--wam-acc);font:700 13.5px/1 var(--sans,system-ui);box-sizing:border-box;cursor:pointer;flex:0 0 auto;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),background-color 140ms ease}"
      + ".ghis-askmaik-btn::after{content:'';position:absolute;inset:-4px}"
      + ".ghis-askmaik-btn:active{transform:scale(0.97)}"
      + ".ghis-askmaik-btn:focus-visible{outline:2px solid var(--wam-acc);outline-offset:2px}"
      + ".ghis-askmaik-btn[hidden]{display:none}"
      + "dialog.wam-dlg{border:0;padding:0;background:var(--wam-bg);color:var(--wam-ink);overscroll-behavior:contain;font-family:var(--sans,system-ui)}"
      + "dialog.wam-dlg::backdrop{background:rgba(7,19,24,0.58);overflow:hidden;overscroll-behavior:contain}"
      + "dialog.wam-dlg:not([open]):not(.wam-dlg-open){display:none}"
      + "dialog.wam-dlg-sheet{position:fixed;inset:auto 0 0 0;margin:0;width:auto;max-width:none;max-height:90dvh;max-height:90vh;border-radius:20px 20px 0 0;border-top:1px solid var(--wam-bd);overflow:hidden;box-shadow:0 -8px 28px rgba(7,19,24,0.22);animation:wamSheetIn 240ms cubic-bezier(0.32,0.72,0,1) both}"
      + "dialog.wam-dlg-sheet[open],dialog.wam-dlg-sheet.wam-dlg-open{display:flex;flex-direction:column}"
      + "@media (min-width:720px){dialog.wam-dlg-sheet{inset:0;margin:auto;width:min(600px,92vw);max-width:600px;max-height:min(86dvh,760px);border-radius:20px;border:1px solid var(--wam-bd);box-shadow:0 18px 48px rgba(7,19,24,0.34)}}"
      + "@keyframes wamSheetIn{from{opacity:0;transform:translate3d(0,24px,0)}to{opacity:1;transform:translate3d(0,0,0)}}"
      + ".wam-hd{flex:0 0 auto;background:var(--wam-surf);border-bottom:1px solid var(--wam-bd);padding:8px 16px 12px}"
      + ".wam-grab{width:36px;height:4px;border-radius:999px;background:var(--wam-bd);margin:0 auto 10px}"
      + "@media (min-width:720px){.wam-grab{display:none}}"
      + ".wam-hd-row{display:flex;align-items:center;gap:10px}"
      + ".wam-title{margin:0;font:700 17px/1.2 var(--sans,system-ui);color:var(--wam-ink);display:flex;align-items:center;gap:8px;flex:1;min-width:0}"
      + ".wam-deid-tag{font:600 11px/1 var(--sans,system-ui);color:var(--wam-acc);background:var(--wam-acc-soft);border:1px solid var(--wam-bd);border-radius:999px;padding:4px 8px;white-space:nowrap}"
      + ".wam-clr-btn{position:relative;min-height:44px;padding:0 12px;border-radius:10px;border:1px solid var(--wam-bd);background:transparent;color:var(--wam-mut);font:600 12.5px var(--sans,system-ui);cursor:pointer}"
      + ".wam-close{position:relative;width:44px;height:44px;border-radius:50%;border:1px solid var(--wam-bd);background:var(--wam-inset);color:var(--wam-ink);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:0 0 auto;transition:transform 120ms cubic-bezier(0.23,1,0.32,1)}"
      + ".wam-close:active{transform:scale(0.95)}"
      + ".wam-close:focus-visible,.wam-clr-btn:focus-visible{outline:2px solid var(--wam-acc);outline-offset:2px}"
      + ".wam-body{flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--wam-bd) transparent;padding:14px 16px;display:flex;flex-direction:column;gap:12px}"
      + ".wam-pri{width:100%;min-height:46px;padding:11px 16px;border:0;border-radius:12px;background:var(--wam-acc);color:var(--wam-acc-ink);font:700 15px/1.2 var(--sans,system-ui);display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),opacity 140ms ease}"
      + ".wam-pri:active{transform:scale(0.98)}"
      + ".wam-pri:disabled{opacity:0.55;cursor:not-allowed}"
      + ".wam-pri:focus-visible{outline:2px solid var(--wam-acc);outline-offset:2px}"
      + ".wam-chips{display:flex;flex-wrap:wrap;gap:8px}"
      + ".wam-chip{position:relative;min-height:44px;padding:8px 13px;border-radius:10px;border:1px solid var(--wam-bd);background:var(--wam-surf);color:var(--wam-ink);font:600 13px/1.25 var(--sans,system-ui);cursor:pointer;text-align:left;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),border-color 140ms ease}"
      + ".wam-chip:active{transform:scale(0.97)}"
      + ".wam-chip:disabled{opacity:0.55;cursor:not-allowed}"
      + ".wam-chip:focus-visible{outline:2px solid var(--wam-acc);outline-offset:2px}"
      + ".wam-preview{background:var(--wam-surf);border:1px solid var(--wam-bd);border-radius:12px;overflow:hidden}"
      + ".wam-preview summary{list-style:none;min-height:44px;padding:0 12px;display:flex;align-items:center;gap:8px;cursor:pointer;font:600 13px/1.3 var(--sans,system-ui);color:var(--wam-ink)}"
      + ".wam-preview summary::-webkit-details-marker{display:none}"
      + ".wam-preview summary:focus-visible{outline:2px solid var(--wam-acc);outline-offset:-2px}"
      + ".wam-preview-meta{margin-left:auto;font:500 11.5px var(--sans,system-ui);color:var(--wam-mut);font-variant-numeric:tabular-nums}"
      + ".wam-preview-chev{width:16px;height:16px;color:var(--wam-mut);transition:transform 180ms cubic-bezier(0.23,1,0.32,1);flex:0 0 auto}"
      + ".wam-preview[open] .wam-preview-chev{transform:rotate(90deg)}"
      + ".wam-pre{margin:0;padding:10px 12px 12px;border-top:1px solid var(--wam-bd);background:var(--wam-inset);color:var(--wam-ink);font:500 12px/1.5 var(--mono,ui-monospace,monospace);white-space:pre-wrap;word-break:break-word;max-height:220px;overflow-y:auto}"
      + ".wam-log{display:flex;flex-direction:column;gap:10px}"
      + ".wam-log:empty,#wamStatusSlot:empty{display:none}"
      + ".wam-turn-q{align-self:flex-end;max-width:86%;background:var(--wam-acc-soft);color:var(--wam-ink);border:1px solid var(--wam-bd);border-radius:14px 14px 4px 14px;padding:9px 12px;font:600 13.5px/1.4 var(--sans,system-ui)}"
      + ".wam-turn-a{align-self:flex-start;width:100%;background:var(--wam-surf);color:var(--wam-ink);border:1px solid var(--wam-bd);border-radius:14px 14px 14px 4px;padding:12px 14px;font:400 14px/1.55 var(--sans,system-ui);overflow-wrap:anywhere}"
      + ".wam-turn-a .maik-h{font:700 14px/1.3 var(--sans,system-ui);margin:10px 0 4px;color:var(--wam-ink)}"
      + ".wam-turn-a .maik-h:first-child{margin-top:0}"
      + ".wam-turn-a .maik-p{font:400 14px/1.55 var(--sans,system-ui);margin:4px 0}"
      + ".wam-turn-a .maik-ul{margin:6px 0;padding-left:0;display:flex;flex-direction:column;gap:5px}"
      + ".wam-turn-a .maik-li{display:flex;gap:7px;font:400 14px/1.5 var(--sans,system-ui)}"
      + ".wam-turn-a .maik-li .dot{color:var(--wam-acc);font-weight:700}"
      + ".wam-load{background:var(--wam-surf);border:1px solid var(--wam-bd);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:10px}"
      + ".wam-load-head{display:flex;align-items:center;gap:10px;font:600 13px var(--sans,system-ui);color:var(--wam-mut)}"
      + ".wam-breath-logo{width:28px;height:28px;border-radius:50%;object-fit:contain;flex:0 0 auto}"
      + "@media (prefers-reduced-motion:no-preference){.wam-breath-logo{animation:wamBreathe 2.4s ease-in-out infinite}}"
      + "@keyframes wamBreathe{0%,100%{transform:scale(1);opacity:.9}50%{transform:scale(1.08);opacity:1}}"
      + ".wam-skel{display:flex;flex-direction:column;gap:8px}"
      + ".wam-skel span{display:block;height:10px;border-radius:5px;background:var(--wam-inset)}"
      + ".wam-skel span:nth-child(1){width:96%}.wam-skel span:nth-child(2){width:82%}.wam-skel span:nth-child(3){width:58%}"
      + ".wam-err{background:var(--wam-bad-bg);border:1px solid var(--wam-bad);border-radius:12px;padding:11px 12px;color:var(--wam-bad);font:600 13.5px/1.4 var(--sans,system-ui);display:flex;align-items:center;justify-content:space-between;gap:10px}"
      + ".wam-retry{min-height:44px;padding:0 14px;border-radius:8px;border:1px solid var(--wam-bad);background:transparent;color:var(--wam-bad);font:700 13px var(--sans,system-ui);cursor:pointer;flex:0 0 auto}"
      + ".wam-retry:focus-visible{outline:2px solid var(--wam-bad);outline-offset:2px}"
      + ".wam-cmp{flex:0 0 auto;background:var(--wam-surf);border-top:1px solid var(--wam-bd);padding:10px 16px calc(10px + env(safe-area-inset-bottom,0px))}"
      + ".wam-form{display:flex;align-items:flex-end;gap:8px}"
      + ".wam-ta{flex:1;min-width:0;min-height:44px;height:44px;max-height:110px;resize:none;overflow-y:hidden;border:1px solid var(--wam-bd);border-radius:12px;background:var(--wam-inset);color:var(--wam-ink);padding:10px 12px;font:500 16px/1.35 var(--sans,system-ui);box-sizing:border-box}"
      + ".wam-ta:focus{outline:none;border-color:var(--wam-acc)}"
      + ".wam-ta:focus-visible{outline:2px solid var(--wam-acc);outline-offset:1px}"
      + ".wam-send{width:44px;height:44px;border:0;border-radius:12px;background:var(--wam-acc);color:var(--wam-acc-ink);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:0 0 auto;transition:transform 120ms cubic-bezier(0.23,1,0.32,1)}"
      + ".wam-send:active{transform:scale(0.95)}"
      + ".wam-send:disabled{opacity:0.5;cursor:not-allowed}"
      + ".wam-send:focus-visible{outline:2px solid var(--wam-acc);outline-offset:2px}"
      + ".wam-foot{margin-top:7px;font:500 11.5px/1.35 var(--sans,system-ui);color:var(--wam-mut);text-align:center}"
      + "@media (prefers-reduced-motion:reduce){dialog.wam-dlg-sheet{animation:none}.ghis-askmaik-btn,.wam-close,.wam-pri,.wam-chip,.wam-send,.wam-preview-chev{transition:none}.ghis-askmaik-btn:active,.wam-close:active,.wam-pri:active,.wam-chip:active,.wam-send:active{transform:none}}";
    var st = document.createElement("style");
    st.id = "ward-askmaik-css";
    st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }

  // ---- DOM helpers & rendering ----
  function markIconHtml(size) {
    if (G.SMD_MAIK_MARK && typeof G.SMD_MAIK_MARK.html === "function") {
      return G.SMD_MAIK_MARK.html("mark", { size: size || 18 });
    }
    return '<svg viewBox="0 0 24 24" width="' + (size || 18) + '" height="' + (size || 18) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/></svg>';
  }

  function markLabelHtml(txt) {
    if (G.SMD_MAIK_MARK && typeof G.SMD_MAIK_MARK.label === "function") {
      return G.SMD_MAIK_MARK.label(txt);
    }
    return escHtml(txt);
  }

  function answerHtml(txt) {
    try {
      if (G.SMD_MaiK && typeof G.SMD_MaiK.renderMarkdown === "function") {
        return G.SMD_MaiK.renderMarkdown(txt);
      }
    } catch (e) {}
    return '<div style="white-space:pre-wrap">' + escHtml(txt) + "</div>";
  }

  function ensureHeaderButton() {
    if (typeof document === "undefined") return null;
    var hdr = document.querySelector("#ghisLabDrawer .ghis-lab-header");
    if (!hdr) return null;
    var btn = document.getElementById("ghisAskMaikBtn");
    if (!wardAskMaikOn()) {
      if (btn) btn.hidden = true;
      return btn;
    }
    ensureCss();
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.id = "ghisAskMaikBtn";
      btn.className = "ghis-askmaik-btn";
      btn.setAttribute("aria-label", "Ask MaiK about this patient");
      btn.innerHTML = markIconHtml(18) + "<span>" + markLabelHtml("Ask MaiK") + "</span>";
      btn.addEventListener("click", function (e) {
        if (e && e.stopPropagation) e.stopPropagation();
        openSheet();
      });
      hdr.appendChild(btn);
    }
    btn.hidden = false;
    return btn;
  }

  function ensureDialog() {
    if (typeof document === "undefined") return null;
    ensureCss();
    var dlg = document.getElementById("wardAskMaikDlg");
    if (dlg) return dlg;

    dlg = document.createElement("dialog");
    dlg.id = "wardAskMaikDlg";
    dlg.className = "wam-dlg wam-dlg-sheet";
    dlg.setAttribute("closedby", "any");
    dlg.setAttribute("aria-labelledby", "wamTitle");
    dlg.innerHTML =
      '<div class="wam-hd">' +
        '<div class="wam-grab" aria-hidden="true"></div>' +
        '<div class="wam-hd-row">' +
          '<h2 id="wamTitle" class="wam-title">' + markIconHtml(22) + '<span>' + markLabelHtml("Ask MaiK") + '</span><span class="wam-deid-tag">De-identified</span></h2>' +
          '<button type="button" class="wam-clr-btn" id="wamClearBtn" hidden>Clear</button>' +
          '<button type="button" class="wam-close" id="wamCloseBtn" aria-label="Close Ask MaiK">' +
            '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>' +
          '</button>' +
        '</div>' +
      '</div>' +
      '<div class="wam-body" id="wamBody">' +
        '<button type="button" class="wam-pri" id="wamSumBtn">' +
          '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>' +
          '<span>Summarise all reports</span>' +
        '</button>' +
        '<div class="wam-chips" id="wamChips" role="group" aria-label="Quick clinical questions">' +
          QUICK_ASKS.slice(1).map(function (c) {
            return '<button type="button" class="wam-chip" data-wam-q="' + escHtml(c.id) + '">' + escHtml(c.label) + '</button>';
          }).join("") +
        '</div>' +
        '<details class="wam-preview" id="wamPreview">' +
          '<summary>' +
            '<svg class="wam-preview-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>' +
            '<span>What MaiK sees</span>' +
            '<span class="wam-preview-meta" id="wamPreviewMeta"></span>' +
          '</summary>' +
          '<pre class="wam-pre" id="wamPreviewText"></pre>' +
        '</details>' +
        '<div class="wam-log" id="wamLog" aria-live="polite"></div>' +
        '<div id="wamStatusSlot"></div>' +
      '</div>' +
      '<div class="wam-cmp">' +
        '<form class="wam-form" id="wamForm">' +
          '<label for="wamInput" class="sr-only">Ask a question about this patient</label>' +
          '<textarea id="wamInput" class="wam-ta" rows="1" placeholder="Ask about labs, scans, or meds..."></textarea>' +
          '<button type="submit" id="wamSendBtn" class="wam-send" aria-label="Send question">' +
            '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>' +
          '</button>' +
        '</form>' +
        '<div class="wam-foot">Advisory only. Names, IDs and dates are removed before anything is sent.</div>' +
      '</div>';

    document.body.appendChild(dlg);

    // Wire events once
    dlg.querySelector("#wamCloseBtn").addEventListener("click", closeSheet);
    dlg.querySelector("#wamClearBtn").addEventListener("click", function () {
      _state.log = [];
      _state.err = null;
      _state.errMsg = "";
      renderBody();
    });
    dlg.querySelector("#wamSumBtn").addEventListener("click", function () {
      sendAsk(QUICK_ASKS[0].label, QUICK_ASKS[0].prompt);
    });
    dlg.querySelector("#wamChips").addEventListener("click", function (e) {
      var btn = e.target && e.target.closest ? e.target.closest("[data-wam-q]") : null;
      if (!btn) return;
      var id = btn.getAttribute("data-wam-q"), i;
      for (i = 0; i < QUICK_ASKS.length; i++) {
        if (QUICK_ASKS[i].id === id) {
          sendAsk(QUICK_ASKS[i].label, QUICK_ASKS[i].prompt);
          break;
        }
      }
    });
    dlg.querySelector("#wamForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var inp = dlg.querySelector("#wamInput");
      var val = inp ? trim(inp.value) : "";
      if (!val || _state.busy) return;
      inp.value = "";
      inp.style.height = "44px";
      inp.style.overflowY = "hidden";
      sendAsk(val, val);
    });
    var ta = dlg.querySelector("#wamInput");
    ta.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        dlg.querySelector("#wamForm").dispatchEvent(new Event("submit", { cancelable: true }));
      }
    });
    ta.addEventListener("input", function () {
      ta.style.height = "44px";
      var sh = ta.scrollHeight;
      if (sh > 44) {
        ta.style.height = Math.min(110, sh) + "px";
        ta.style.overflowY = sh > 110 ? "auto" : "hidden";
      } else {
        ta.style.overflowY = "hidden";
      }
    });

    // Stop Esc from bubbling to ghis-ward.js's global Escape listener while closing dialog cleanly
    dlg.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (typeof dlg.showModal !== "function") closeSheet();
      }
    });
    dlg.addEventListener("cancel", function (e) {
      e.stopPropagation();
    });
    dlg.addEventListener("close", function () {
      dlg.classList.remove("wam-dlg-open");
      if (typeof dlg.returnValue === "string") dlg.returnValue = "";
    });

    // Light dismiss fallback for browsers lacking <dialog closedby="any"> (e.g. Safari/WKWebView)
    if (typeof HTMLDialogElement === "undefined" || !("closedBy" in HTMLDialogElement.prototype)) {
      var pressedOut = false;
      var outside = function (ev) {
        var r = dlg.getBoundingClientRect();
        return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
      };
      dlg.addEventListener("pointerdown", function (ev) { pressedOut = outside(ev); });
      dlg.addEventListener("pointerup", function (ev) { if (pressedOut && outside(ev)) closeSheet(); pressedOut = false; });
    }

    return dlg;
  }

  function updatePreviewUI() {
    if (typeof document === "undefined") return;
    var pre = document.getElementById("wamPreviewText");
    var metaEl = document.getElementById("wamPreviewMeta");
    if (!pre) return;
    var pkt = buildDeidPacket({
      patient: _state.data.patient || {},
      labs: _state.data.labs,
      imaging: _state.data.imaging,
      meds: _state.data.meds,
      question: "",
      labsLoaded: _state.data.labsLoaded,
      imagingLoaded: _state.data.imagingLoaded,
      medsLoaded: _state.data.medsLoaded
    });
    pre.textContent = pkt.text;
    if (metaEl) {
      if (anyReportsLoading()) {
        metaEl.textContent = "Loading reports...";
      } else {
        var parts = [];
        if (pkt.meta.abnormalCount) parts.push(pkt.meta.abnormalCount + " abnormal");
        if (pkt.meta.imagingCount) parts.push(pkt.meta.imagingCount + " imaging");
        if (pkt.meta.medCount) parts.push(pkt.meta.medCount + " meds");
        metaEl.textContent = parts.length ? parts.join(" | ") : "Ready";
      }
    }
  }

  function renderBody() {
    if (typeof document === "undefined") return;
    var dlg = document.getElementById("wardAskMaikDlg");
    if (!dlg) return;

    updatePreviewUI();

    var clr = dlg.querySelector("#wamClearBtn");
    if (clr) clr.hidden = _state.log.length === 0;

    var sumBtn = dlg.querySelector("#wamSumBtn");
    var sendBtn = dlg.querySelector("#wamSendBtn");
    if (sumBtn) sumBtn.disabled = _state.busy;
    if (sendBtn) sendBtn.disabled = _state.busy;
    Array.prototype.forEach.call(dlg.querySelectorAll(".wam-chip"), function (b) {
      b.disabled = _state.busy;
    });

    var logEl = dlg.querySelector("#wamLog");
    if (logEl) {
      logEl.innerHTML = _state.log.map(function (t) {
        return '<div class="wam-turn-q">' + escHtml(t.q) + "</div>" +
          (t.a ? '<div class="wam-turn-a">' + answerHtml(t.a) + "</div>" : "");
      }).join("");
    }

    var slot = dlg.querySelector("#wamStatusSlot");
    if (slot) {
      if (_state.busy) {
        slot.innerHTML =
          '<div class="wam-load" role="status" aria-live="polite">' +
            '<div class="wam-load-head">' +
              '<img class="wam-breath-logo" src="/assets/maik-logo-128.webp" width="28" height="28" alt="" aria-hidden="true">' +
              '<span>' + escHtml(_state.busyMsg || "Reviewing de-identified reports...") + '</span>' +
            '</div>' +
            '<div class="wam-skel" aria-hidden="true"><span></span><span></span><span></span></div>' +
          '</div>';
      } else if (_state.err) {
        slot.innerHTML =
          '<div class="wam-err" role="alert">' +
            '<span>' + escHtml(_state.errMsg || "MaiK could not answer right now. Tap Retry.") + '</span>' +
            (_state.err !== "phi-blocked" && _state.lastAsk ? '<button type="button" class="wam-retry" id="wamRetryBtn">Retry</button>' : '') +
          '</div>';
        var rBtn = slot.querySelector("#wamRetryBtn");
        if (rBtn) {
          rBtn.addEventListener("click", function () {
            if (_state.lastAsk) sendAsk(_state.lastAsk.label, _state.lastAsk.prompt);
          });
        }
      } else {
        slot.innerHTML = "";
      }
    }

    var body = dlg.querySelector("#wamBody");
    if (body && (_state.log.length || _state.busy || _state.err)) {
      try { body.scrollTop = body.scrollHeight; } catch (e) {}
    }
  }

  function openSheet() {
    if (!wardAskMaikOn()) return;
    var pid = _state.patientId || (G.GHIS && G.GHIS._patientId);
    if (!pid) return;
    if (String(pid) !== _state.patientId) resetPatientState(pid);
    ensurePatientLoads(pid);
    var dlg = ensureDialog();
    if (!dlg) return;
    renderBody();
    if (!isOpen()) {
      if (typeof dlg.showModal === "function") {
        try { dlg.showModal(); } catch (e) { dlg.classList.add("wam-dlg-open"); }
      } else {
        dlg.classList.add("wam-dlg-open");
      }
    }
    setTimeout(function () {
      try {
        var b = dlg.querySelector("#wamSumBtn");
        if (b && !b.disabled) b.focus();
      } catch (e) {}
    }, 40);
  }

  function closeSheet() {
    if (typeof document === "undefined") return;
    var dlg = document.getElementById("wardAskMaikDlg");
    if (!dlg) return;
    if (dlg.open && typeof dlg.close === "function") {
      try { dlg.close(); } catch (e) {}
    }
    dlg.classList.remove("wam-dlg-open");
  }

  function isOpen() {
    if (typeof document === "undefined") return false;
    var dlg = document.getElementById("wardAskMaikDlg");
    return !!(dlg && (dlg.open || dlg.classList.contains("wam-dlg-open")));
  }

  function onOpenPatient(pid) {
    resetPatientState(pid);
    ensureHeaderButton();
  }

  function onClosePatient() {
    closeSheet();
    resetPatientState(null);
  }

  // If ward-askmaik.js loads after the drawer is already open, attach cleanly.
  function initInDom() {
    if (typeof document === "undefined") return;
    var drawer = document.getElementById("ghisLabDrawer");
    if (drawer && drawer.style.display !== "none" && G.GHIS && G.GHIS._patientId) {
      onOpenPatient(G.GHIS._patientId);
    }
  }

  var API = {
    buildDeidPacket: buildDeidPacket,
    checkNoIdentifiers: checkNoIdentifiers,
    extractIdentifiers: extractIdentifiers,
    scrubFreeText: scrubFreeText,
    ageBandOf: ageBandOf,
    formatRelativeDate: formatRelativeDate,
    wardAskMaikOn: wardAskMaikOn,
    openSheet: openSheet,
    closeSheet: closeSheet,
    isOpen: isOpen,
    onOpenPatient: onOpenPatient,
    onClosePatient: onClosePatient,
    sendAsk: sendAsk,
    _getState: function () { return _state; }
  };

  if (G) G.SMD_WARD_ASKMAIK = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initInDom);
    else initInDom();
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
