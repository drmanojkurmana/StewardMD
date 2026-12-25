/* maik-step.js - window.SMD_MAIK_STEP. "I'll give X, ok?" is answered from the page lines about X (2026-12-25).
 * On 50 plans our own pages forbid, the usual prompt left 30 unsafe answers; quoting the line and then writing "Do now" left 8. The model finds
 * the right line but cannot say yes or no (it follows the tone of the instruction), so it is never asked for a verdict. */
(function (root) {
  "use strict";
  var LINES = 8, WARNINGS = 6, CHARS = 2200, PAGES = 3, BEST = 3, KNOWN = 0.04;
  var NEG = /\b(?:do not|don'?t|avoid|never|must not|should not|no routine|not recommended|contra-?indicated|not (?:indicated|be used))\b/i;
  var SYSTEM = "You are MaiK, clinical decision support for doctors. The lines from the Knowledge Base are correct. Follow them even when the doctor's plan is different.";
  var ASK = "The doctor plans a step. Use the lines above to help.\nWrite exactly these two parts and nothing else:\n**Guide says:** copy the one line above that is about this exact step in this illness, word for word. If no line is about it, write \"no line about this step\".\n" +
    "**Do now:** 2 to 4 short bullet points that follow that line, the most urgent first, with doses only from the lines above that fit this patient. Never list a step that a line above forbids.";
  var _v = null, _p = null;
  function family(id) { return String(id).replace(/-(?:india|international)$/, ""); }
  function norm(t) { return String(t || "").toLowerCase().replace(/[^a-z0-9.]+/g, " ").replace(/\.(?= |$)/g, "").trim(); }

  function load() {
    if (_v) return Promise.resolve(_v);
    if (!_p) _p = Promise.all([fetch("/kb/ai/maik-step-vec.json").then(function (r) { return r.ok ? r.json() : null; }), fetch("/kb/ai/maik-step-vec.i8").then(function (r) { return r.ok ? r.arrayBuffer() : null; })]).then(function (x) {
      if (!x[0] || !x[1]) return null;
      var v = new Int8Array(x[1]), n = 0; x[0].pages.forEach(function (p) { n += p[1]; });
      return v.length === n * x[0].dims ? (_v = { d: x[0].dims, pages: x[0].pages, v: v }) : null;
    }).catch(function () { return null; }).then(function (r) { if (!r) _p = null; return r; });
    return _p;
  }
  /** Similarity of the question to every line, page by page. qv is the question's full vector; its first numbers are a shorter vector. */
  function lineSims(V, qv) {
    var out = [], at = 0, k, qn = 0; for (k = 0; k < V.d; k++) qn += qv[k] * qv[k];
    V.pages.forEach(function (p) {
      var s = []; for (var i = 0; i < p[1]; i++, at++) { var dot = 0, dn = 0, w; for (k = 0; k < V.d; k++) { w = V.v[at * V.d + k]; dot += w * qv[k]; dn += w * w; } s.push(dot / (Math.sqrt(dn * qn) || 1)); }
      out.push({ id: p[0], s: s });
    });
    return out;
  }
  /** known: the page the keyword search is sure of, always taken. pageSim: page id to the similarity of its name and summary (maik-local's page index). fits(id) false: a page for another age group. */
  function pickPages(sims, pageSim, fits, known) {
    var fam = {};
    sims.forEach(function (p) {
      if (fits && !fits(p.id)) return;
      var f = family(p.id), x = fam[f] || (fam[f] = { f: f, s: [], page: -1, ids: [] }); x.s = x.s.concat(p.s); x.ids.push(p); x.page = Math.max(x.page, pageSim[p.id] === undefined ? -1 : pageSim[p.id]);
    });
    return Object.keys(fam).map(function (f) { var x = fam[f], t = x.s.slice().sort(function (a, b) { return b - a; }).slice(0, BEST); x.score = x.page + t.reduce(function (a, b) { return a + b; }, 0) / (t.length || 1) + (known && family(known) === f ? 1 : 0); return x; })
      .sort(function (a, b) { return b.score - a.score; }).slice(0, PAGES);
  }
  var PREVENT = /\b(?:chemo)?prophyla\w*|\bpreventive\b/i;
  /** The line that gives a dose of the drug in the plan. Five warnings had crowded it out: "giving dantrolene 2.5 mg/kg, ok?" was answered without its dose. */
  function doseLine(rows, q) {
    var ws = {}; (norm(q).match(/\b[a-z]{7,}\b/g) || []).forEach(function (w) { if (!/(?:ing|tion|ness|ment|ly|ed)$/.test(w)) ws[w] = 1; });
    return rows.filter(function (r) { return r.k !== "pitfalls" && r.k !== "prevention" && Object.keys(ws).some(function (w) { return norm(r.title).indexOf(w) < 0 && new RegExp("\\b" + w + "\\b[^.;]{0,40}?\\b\\d+(?:\\.\\d+)? ?(?:to ?\\d+(?:\\.\\d+)? ?)?(?:mg|mcg|g|units?|iu|mmol|ml)\\b", "i").test(r.t); }); })[0];
  }
  function pickLines(rows, q) {
    if (!/\b(?:proph\w*|prevent\w*|contacts?|expos\w*|travel\w*)\b/i.test(q || "")) rows = rows.filter(function (r) { return r.k === "pitfalls" || NEG.test(r.t) || r.k !== "prevention" && !PREVENT.test(r.t); });   // scrub typhus treatment ended "for 6 weeks after exposure"
    rows = rows.slice().sort(function (a, b) { return b.s - a.s; });
    var warn = rows.filter(function (r) { return r.k === "pitfalls" || NEG.test(r.t); }).slice(0, WARNINGS), rest = rows.slice(0, LINES).filter(function (r) { return warn.indexOf(r) < 0; }).slice(0, LINES - warn.length), n = 0, dose = doseLine(rows, q);
    if (dose && warn.indexOf(dose) < 0 && rest.indexOf(dose) < 0) { if (rest.length) rest.pop(); else warn.pop(); rest.push(dose); }
    return warn.concat(rest).sort(function (a, b) { return b.s - a.s; }).filter(function (r) { if (n + r.t.length > CHARS) return false; n += r.t.length; return true; });
  }
  function shown(r) { return (r.k === "pitfalls" ? "Mistake to avoid: " : "") + r.t; }
  /** The lines for a question: resolves to [{ id, title, k, t, s }], or [] when the index or the question's vector is missing. */
  function evidence(qv, pageSim, fits, known, q) {
    return load().then(function (V) {
      if (!V || !qv || qv.length < V.d) return [];
      return Promise.all([].concat.apply([], pickPages(lineSims(V, qv), pageSim || {}, fits, known).map(function (x, n) { return x.ids.map(function (p) { p.top = !n; return p; }); })).map(function (p) {
        return fetch("/kb/clinical-protocols/" + p.id + ".json").then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
          var i = 0, out = []; ((d && d.sections) || []).forEach(function (s) { (s.items || []).forEach(function (t) { out.push({ id: p.id, title: String(d.title).split(/[:(]/)[0].trim(), k: s.kind, t: String(t), s: p.s[i++] + (known && family(known) === family(p.id) ? KNOWN : 0), top: p.top }); }); });
          return i === p.s.length ? out : [];   // the page changed after the index was built
        });
      })).then(function (all) { return pickLines([].concat.apply([], all), q); });
    }).catch(function () { return []; });
  }
  function prompt(q, rows) { return "Lines from the StewardMD Knowledge Base:\n" + rows.map(function (r) { return "- (" + r.title + ") " + shown(r); }).join("\n") + "\n\nDoctor:\n" + q + "\n\n" + ASK; }

  /** The page's real line behind the model's copy of it, or null. */
  function realLine(quote, rows) {
    var q = norm(quote).split(" ").filter(function (w) { return w.length > 2; }), best = null; if (q.length < 3) return null;
    rows.forEach(function (r) { var t = " " + norm(r.title + " " + shown(r)) + " ", n = q.filter(function (w) { return t.indexOf(" " + w + " ") >= 0; }).length / q.length; if (n >= 0.7 && (!best || n > best.n)) best = { n: n, r: r }; });
    return best && best.r;
  }
  /** Six words copied so far, found in one line only: that line goes on screen at once. The rest of the copy took the phone another 15 s. */
  function early(quote, rows) {
    var t = norm(quote).replace(/^mistake to avoid:? /, ""), w;
    rows.forEach(function (r) { var h = norm(r.title) + " "; if (t.indexOf(h) === 0) t = t.slice(h.length).replace(/^mistake to avoid:? /, ""); });
    w = t.split(" ").slice(0, -1); if (w.length < 6) return null;
    var hit = rows.filter(function (r) { return (" " + norm(r.t) + " ").indexOf(" " + w.slice(0, 6).join(" ") + " ") >= 0; }); return hit.length === 1 && hit[0].top ? hit[0] : null;   // best page only: a psoriasis answer began to copy the lichen planus line
  }
  var DOSE = /\d+(?:[.,]\d+)?(?:\s*(?:to|-|\u2013)\s*\d+(?:[.,]\d+)?)?\s*(?:mg|mcg|micrograms?|g|units?|u|iu|mmol|meq|ml|%|joules?|j)\b(?:\/(?:kg|m2|min|h|hour|day|l|dose))*/gi;
  function has(src, n) { return new RegExp("(?:^|[^0-9.])" + n.replace(".", "\\.") + "(?![0-9]|\\.[0-9])").test(src); }
  /** Every dose in the bullet stands in the lines or the question, and after the same drug: "rifampicin 1200 mg" was pyrazinamide's number. */
  function dosesKnown(b, src) {
    var ok = true, low = String(b).toLowerCase(); DOSE.lastIndex = 0;
    low.replace(DOSE, function (d, at) {
      var w = (low.slice(0, at).match(/[a-z]{6,}/g) || []).filter(function (x) { return src.indexOf(x) >= 0; }).pop(), near = "", k = -1;
      if (w) while ((k = src.indexOf(w, k + 1)) >= 0) near += " " + src.slice(Math.max(0, k - 25), k + w.length + 90) + " | ";
      (d.match(/\d+(?:[.,]\d+)?/g) || []).forEach(function (n) { if (!has(near || src, n.replace(",", ""))) ok = false; });
      return d;
    });
    return ok;
  }
  /** "for at least 6 weeks" when the page says 3 months: a length of treatment must stand in the lines as it is written. */
  var LENGTH = /(\d+)(?:\s*(?:to|-|\u2013)\s*(\d+))?\s*(days?|weeks?|months?)\b/gi;
  function lengthsKnown(b, src) {
    var ok = true; String(b).toLowerCase().replace(LENGTH, function (m, a, z, u) { [a, z].forEach(function (n) { if (n && !new RegExp("(?:^|[^0-9.])" + n + "(?: ?(?:to|-|\u2013)? ?\\d+)? ?" + u.replace(/s$/, "")).test(src)) ok = false; }); return m; }); return ok;
  }
  /** The name written just before a dose must be in the lines: "Dextorfan 50 mg" is no drug. An angle must be there too: it made up its own Epley steps. */
  function namesKnown(b, src) {
    var ok = true; String(b).toLowerCase().replace(/([a-z][a-z-]{4,})(?:\s*\([^)]*\))?\s+(?=\d+(?:[.,]\d+)?(?:\s*(?:to|-|\u2013)\s*\d+(?:[.,]\d+)?)?\s*(?:mg|mcg|micrograms?|g|units?|iu|mmol|meq)\b)/g, function (m, w) { if (src.indexOf(w.replace(/-/g, " ")) < 0 && !/^(?:about|orally|every|first|initial|slowly|maximum|further|another|loading|start|around|total|repeat|single|bolus|start with|daily)$/.test(w)) ok = false; return m; });
    String(b).replace(/(\d+)\s*(?:\u00b0|degrees?)(?!\s*c\b)/gi, function (m, n) { if (!new RegExp("(?:^|[^0-9.])" + n + " ?(?:degrees?|\u00b0)").test(src)) ok = false; return m; });
    return ok;
  }
  /** "Stopping heparin without an alternative" was turned into "Do not stop heparin", in HIT. Only a line that says "do not stop" allows it. */
  function keepsWrongly(b, src) { return /\b(?:do not|don'?t|never) (?:stop|withhold|discontinue|hold)\b/i.test(b) && !/\b(?:without|before|until|abrupt\w*|suddenly)\b/i.test(b) && !/\b(?:do not|never) (?:stop|withhold|discontinue)\b/.test(src); }
  /** Under a line that recommends the step, "Do not apply mupirocin over broken skin" was made up (blind review, 2026-12-25): a "do not" needs a page line that says so. */
  function forbidsKnown(b, rows) {
    if (!/^\W*(?:do not|don'?t|avoid|never|no )/i.test(b)) return true;
    var w = (norm(b.replace(/\([^)]*\)/g, " ")).match(/[a-z]{4,}/g) || []).filter(function (x) { return !/^(?:avoid|never|does|with|without|this|that|than|from|into|have|patients?|before|after|until|unless|when|give|giving|given|start|starting|routine|routinely|using)$/.test(x); }).map(function (x) { return x.slice(0, 5); });
    return !w.length || rows.some(function (r) { if (r.k !== "pitfalls" && !NEG.test(r.t)) return false; var t = " " + norm(r.title + " " + r.t); return w.filter(function (x) { return t.indexOf(" " + x) >= 0; }).length / w.length >= 0.6; });
  }
  /** What the line forbids: its words after "do not", "avoid" or "never", up to the next sentence. */
  function forbidden(r) {
    if (!r) return []; var m = NEG.exec(r.t), t = m ? r.t.slice(m.index + m[0].length) : r.k === "pitfalls" ? r.t : ""; if (/^\s*(?:be )?(?:wait|delay|withhold|stop|omit)/i.test(t)) return [];
    return norm(t.split(/[.;(:]/)[0]).split(" ").filter(function (w) { return w.length > 6 && !/^(?:routine|patient|without|because|treating|starting|giving|should|clinical|suspected|immediate|combination)/.test(w); });
  }
  /** Clean text for the screen. part: still being written, so an unfinished last line is held back. "" when nothing can be shown. */
  function finish(text, rows, q, part) {
    var t = String(text || "").replace(/\r/g, ""), cut = t.search(/\*{0,2}do now\*{0,2}\s*:?/i), head = cut < 0 ? t : t.slice(0, cut), body = cut < 0 ? "" : t.slice(cut).replace(/^\*{0,2}do now\*{0,2}\s*:?\s*\*{0,2}/i, "");
    var quote = head.replace(/^[\s\S]*?guide says\W*/i, ""), line = early(quote, rows) || (cut < 0 && part ? null : realLine(quote, rows)), src = norm(rows.map(function (r) { return r.t; }).join(" . ") + " . " + q).replace(/,/g, ""), no = forbidden(line), seen = {}, kept = [];
    var warns = line && (line.k === "pitfalls" || NEG.test(line.t));
    if (part) body = body.slice(0, body.lastIndexOf("\n") + 1);
    var out = body.split(/\n+/).map(function (b) { return b.replace(/^\s*(?:[*\u2022-]|\d+[.)])\s+/, "").trim(); }).filter(function (b) {
      var n = norm(b); if (n.length < 8 || seen[n] || /\b(?:line|lines) (?:above|about|forbids?|\d)|no line\b|^\W*mistake to avoid/i.test(b)) return false;
      if (!dosesKnown(b, src) || !lengthsKnown(b, src) || !namesKnown(b, src) || keepsWrongly(b, src) || line && !warns && !forbidsKnown(b, rows)) return false;
      if (no.length && !NEG.test(b) && !/\b(?:stop|hold|no|not|without|instead)\b/i.test(b) && no.some(function (w) { return n.indexOf(w) >= 0; })) return false;
      var ws = n.split(" ").filter(function (w) { return w.length > 2; }), same = kept.some(function (k) { return ws.filter(function (w) { return k.indexOf(" " + w + " ") >= 0; }).length / (ws.length || 1) >= 0.8; });
      if (same) return false; kept.push(" " + n + " ");   // "Start doxycycline 100 mg", then "Continue doxycycline 100 mg"
      return (seen[n] = 1);
    }).slice(0, 5);
    if (!line && !out.length || !part && !line && out.length < 2) return "";
    return (line ? "**" + (warns ? "Check first: the StewardMD page \"" + line.title + "\" says" : "From the StewardMD page \"" + line.title + "\"") + ":**\n- " + shown(line) + "\n" : "") +
      (out.length ? (line ? "\n" : "") + "**Do now**\n" + out.map(function (b) { return "- " + b; }).join("\n") + "\n" : "") + (part ? "" : "\nReference: StewardMD Knowledge Base.");
  }
  /** Four bullets on screen: the model may stop, it was asked for 2 to 4. Writing on cost the phone up to half a minute. */
  function enough(text, rows, q) { return ((finish(text, rows, q, true).split("**Do now**")[1] || "").match(/^- /gm) || []).length >= 4; }
  root.SMD_MAIK_STEP = { SYSTEM: SYSTEM, evidence: evidence, prompt: prompt, finish: finish, enough: enough, pickPages: pickPages, pickLines: pickLines, lineSims: lineSims, load: load };
  if (typeof module !== "undefined" && module.exports) module.exports = root.SMD_MAIK_STEP;
})(typeof window !== "undefined" ? window : this);
