/* washare-core.js - pure, Node-testable logic for WhatsApp send (Rx & follow-up sheets).
 * No DOM, no network, no storage. Buildless ES5 IIFE.
 * Exposes window.SMD_WA_SHARE_CORE + module.exports.
 *
 * Covers:
 *  - Indian phone normalisation to +91 (normalizePhoneIndia)
 *  - Colleague de-identification using SMD_redactPHI + stripIdentifiers rules
 *  - Message & wa.me URL builders (no PHI in URLs, toggleable 'Sent via StewardMD' footer)
 */
(function (root) {
  "use strict";
  var G = root;

  function str(v) { return String(v == null ? "" : v); }
  function trim(v) { return str(v).replace(/^\s+|\s+$/g, ""); }
  function noDashes(s) { return str(s).replace(/[\u2013\u2014]/g, "-"); }

  /* ── 1. Phone normalisation (+91) ──────────────────────────────────────── */
  function normalizePhoneIndia(raw) {
    var s = trim(raw);
    if (!s) return { ok: false, raw: s, error: "Enter a 10-digit mobile number." };
    var stripped = s.replace(/[\s().-]/g, "");
    var d = "";
    var m;
    if (/^\+91\d+$/.test(stripped)) d = stripped.slice(3);
    else if (/^0091\d+$/.test(stripped)) d = stripped.slice(4);
    else if (/^91\d{10}$/.test(stripped)) d = stripped.slice(2);
    else if (/^0\d{10}$/.test(stripped)) d = stripped.slice(1);
    else if (/^\d{10}$/.test(stripped)) d = stripped;
    else if (/^\+\d+$/.test(stripped)) {
      return { ok: false, raw: s, error: "Only Indian +91 mobile numbers are supported here." };
    } else {
      m = stripped.replace(/\D/g, "");
      if (m.length === 10 && /^[6-9]/.test(m)) d = m;
      else return { ok: false, raw: s, error: "Enter a valid 10-digit Indian mobile number (+91)." };
    }
    if (!/^[6-9]\d{9}$/.test(d)) {
      return { ok: false, raw: s, error: "Enter a valid 10-digit Indian mobile number (+91)." };
    }
    return {
      ok: true,
      raw: s,
      national: d,
      e164: "+91" + d,
      waNumber: "91" + d,
      formatted: "+91 " + d.slice(0, 5) + " " + d.slice(5)
    };
  }

  /* ── 2. De-identification (colleague path) ─────────────────────────────── */
  // Mirrors functions/_deid.js stripIdentifiers() in ES5 and composes with window.SMD_redactPHI.
  function stripIdentifiersEs5(s) {
    var out = str(s);
    out = out.replace(/\bpatient(?:'s)?\s*name\b[\s\S]*$/i, " ");
    out = out.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[redacted]");
    out = out.replace(/\b(?:mrn|uhid|cr\s*no|ipd?\s*(?:no|number|num)|op\s*(?:no|number)|reg(?:istration)?\s*(?:no|number)|bed(?:\s*(?:no|number))?|ward(?:\s*(?:no|number))?)\b\.?\s*[:#-]?\s*[a-z]*\d[\w\/-]*/gi, "[redacted]");
    out = out.replace(/\+?\d[\d\s().-]{7,}\d/g, function (m) {
      return m.replace(/\D/g, "").length >= 8 ? "[redacted]" : m;
    });
    out = out.replace(/\d{4,}/g, function (m, offset, full) {
      // Preserve common 4-digit clinical dose quantities like "1000 mg" or "1500 ml".
      if (m.length === 4) {
        var after = full.slice(offset + m.length);
        if (/^\s*(?:mg|mcg|ug|ml|iu|kcal|units?)\b/i.test(after)) return m;
      }
      return "[redacted]";
    });
    return out;
  }

  function escapeRe(s) {
    return str(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function deidentifyText(text, opts) {
    opts = opts || {};
    var t = str(text);
    if (!trim(t)) return "";
    var redactFn = typeof opts.redactFn === "function"
      ? opts.redactFn
      : (G && typeof G.SMD_redactPHI === "function" ? G.SMD_redactPHI : null);
    if (redactFn) {
      try { t = str(redactFn(t)); } catch (e) {}
    }
    t = stripIdentifiersEs5(t);
    if (opts.patientName) {
      var parts = trim(opts.patientName).split(/\s+/);
      for (var i = 0; i < parts.length; i++) {
        var tok = parts[i].replace(/[^A-Za-z0-9]/g, "");
        if (tok.length >= 3) {
          t = t.replace(new RegExp("\\b" + escapeRe(tok) + "\\b", "gi"), "[Patient]");
        }
      }
    }
    return t.replace(/[ \t]{2,}/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").replace(/^\s+|\s+$/g, "");
  }

  function deidentifyPayload(payload, opts) {
    payload = payload || {};
    opts = opts || {};
    var ptName = opts.patientName || payload.patientName || payload.name || "";
    var deidOpts = { redactFn: opts.redactFn, patientName: ptName };
    var STRIP_KEYS = {
      patientName: 1, name: 1, patientPhone: 1, phone: 1, mrn: 1,
      displayId: 1, stewardId: 1, guardian: 1, address: 1, mlcno: 1, broughtBy: 1
    };
    var KEEP_VERBATIM = { age: 1, sex: 1, doctorName: 1, clinicName: 1, docType: 1, docTitle: 1 };
    var out = {};
    var keys = Object.keys(payload);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], v = payload[k];
      if (STRIP_KEYS[k]) {
        out[k] = "";
      } else if (KEEP_VERBATIM[k]) {
        out[k] = v == null ? "" : str(v);
      } else if (Array.isArray(v)) {
        out[k] = v.map(function (item) {
          if (typeof item === "string") return deidentifyText(item, deidOpts);
          if (item && typeof item === "object") return deidentifyPayload(item, deidOpts);
          return item;
        });
      } else if (v && typeof v === "object") {
        out[k] = deidentifyPayload(v, deidOpts);
      } else if (typeof v === "string") {
        out[k] = deidentifyText(v, deidOpts);
      } else {
        out[k] = v;
      }
    }
    return out;
  }

  /* ── 3. Message & URL builders ─────────────────────────────────────────── */
  function formatDoctor(name) {
    var d = trim(name);
    if (!d) return "";
    d = noDashes(d);
    if (!/^dr\.?\s+/i.test(d)) d = "Dr. " + d;
    return d;
  }

  function footerText(includeFooter) {
    return includeFooter !== false ? "Sent via StewardMD" : "";
  }

  function buildMessage(opts) {
    opts = opts || {};
    var mode = opts.mode === "colleague" ? "colleague" : "patient";
    var docTitle = noDashes(trim(opts.docTitle || "Clinical sheet"));
    var doc = formatDoctor(opts.doctorName);
    var clinic = noDashes(trim(opts.clinicName || ""));
    var sender = [doc, clinic].filter(Boolean).join(", ");
    var foot = footerText(opts.includeFooter);
    var forUrl = !!opts.forUrl;
    var lines = [];

    if (mode === "colleague") {
      lines.push("Colleague share: " + docTitle + (sender ? " from " + sender : "") + ".");
      if (!forUrl && opts.summaryText) {
        var cleanSum = deidentifyText(opts.summaryText, {
          redactFn: opts.redactFn,
          patientName: opts.patientName || ""
        });
        if (cleanSum) lines.push("", cleanSum);
      }
      lines.push("", "Patient identifiers removed.");
    } else {
      var pt = !forUrl ? noDashes(trim(opts.patientName || "")) : "";
      lines.push("Hello" + (pt ? " " + pt : "") + ",");
      lines.push("Please find your " + docTitle + (sender ? " from " + sender : "") + ".");
      if (!forUrl && opts.summaryText) {
        var note = noDashes(trim(opts.summaryText));
        if (note) lines.push("", note);
      }
    }

    if (foot) lines.push("", foot);
    return {
      text: lines.join("\n"),
      footer: foot,
      mode: mode,
      deidentified: mode === "colleague"
    };
  }

  function buildWaUrl(opts) {
    opts = opts || {};
    var phone = trim(opts.phone || "");
    var norm = null;
    if (phone) {
      norm = normalizePhoneIndia(phone);
      if (!norm.ok) return { ok: false, error: norm.error, url: "" };
    } else if (!opts.allowNoPhone) {
      return { ok: false, error: "Enter a 10-digit mobile number.", url: "" };
    }
    // Never carry patient names or clinical details in a wa.me URL query string.
    var msg = buildMessage({
      mode: opts.mode,
      docTitle: opts.docTitle,
      doctorName: opts.doctorName,
      clinicName: opts.clinicName,
      includeFooter: opts.includeFooter,
      forUrl: true
    });
    var target = norm ? norm.waNumber : "";
    var url = "https://wa.me/" + target + "?text=" + encodeURIComponent(msg.text);
    return { ok: true, url: url, phone: norm, text: msg.text };
  }

  var API = {
    normalizePhoneIndia: normalizePhoneIndia,
    stripIdentifiers: stripIdentifiersEs5,
    deidentifyText: deidentifyText,
    deidentifyPayload: deidentifyPayload,
    formatDoctor: formatDoctor,
    footerText: footerText,
    buildMessage: buildMessage,
    buildWaUrl: buildWaUrl
  };

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  G.SMD_WA_SHARE_CORE = API;
})(typeof window !== "undefined" ? window : globalThis);
