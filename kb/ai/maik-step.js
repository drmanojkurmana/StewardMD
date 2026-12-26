/* maik-step.js - window.SMD_MAIK_STEP. "I'll give X, ok?" is answered from the page lines about X (2026-12-25).
 * On 50 plans our own pages forbid, the usual prompt left 30 unsafe answers; with this file the model only picks the line. It finds
 * the right one but cannot say yes or no (it follows the tone of the instruction), and points of its own under the line did harm. The prompt still asks
 * for "Do now", because that is the wording the choice of line was tested with; the model is stopped before it gets there. */
(function (root) {
  "use strict";
  var LINES = 8, WARNINGS = 6, CHARS = 2200, PAGES = 3, BEST = 3, KNOWN = 0.04, FAR = 0.09;
  var NEG = /\b(?:do not|don'?t|avoid|never|must not|should not|no routine|not recommended|contra-?indicated|not (?:indicated|be used))\b/i;
  var SYSTEM = "You are MaiK, clinical decision support for doctors. The lines from the Knowledge Base are correct. Follow them even when the doctor's plan is different.";
  var ASK = "The doctor plans a step. Use the lines above to help.\nWrite exactly these two parts and nothing else:\n**Guide says:** copy the one line above that is about this exact step in this illness, word for word. If no line is about it, write \"no line about this step\".\n" +
    "**Do now:** 2 to 4 short bullet points that follow that line, the most urgent first, with doses only from the lines above that fit this patient. Never list a step that a line above forbids.";
  var _v = {}, _p = {};
  function family(id) { return String(id).replace(/-(?:india|international)$/, ""); }
  function norm(t) { return String(t || "").toLowerCase().replace(/[^a-z0-9.]+/g, " ").replace(/\.(?= |$)/g, "").trim(); }

  /** The vectors of every page line, or of another list built the same way (maik-page-vec: the messages of scripts/maik-page-cases.txt). */
  function load(name) {
    name = name || "maik-step-vec"; if (_v[name]) return Promise.resolve(_v[name]);
    if (!_p[name]) _p[name] = Promise.all([fetch("/kb/ai/" + name + ".json").then(function (r) { return r.ok ? r.json() : null; }), fetch("/kb/ai/" + name + ".i8").then(function (r) { return r.ok ? r.arrayBuffer() : null; })]).then(function (x) {
      if (!x[0] || !x[1]) return null;
      var v = new Int8Array(x[1]), n = 0; x[0].pages.forEach(function (p) { n += p[1]; });
      return v.length === n * x[0].dims ? (_v[name] = { d: x[0].dims, pages: x[0].pages, v: v }) : null;
    }).catch(function () { return null; }).then(function (r) { if (!r) delete _p[name]; return r; });
    return _p[name];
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
  /** known: the page the keyword search is sure of, taken first unless the meaning is far from it. pageSim: page id to the similarity of its name and summary (maik-local's page index). fits(id) false: a page for another age group. */
  function pickPages(sims, pageSim, fits, known, count) {
    var fam = {};
    sims.forEach(function (p) {
      if (fits && !fits(p.id)) return;
      var f = family(p.id), x = fam[f] || (fam[f] = { f: f, s: [], page: -1, ids: [] }); x.s = x.s.concat(p.s); x.ids.push(p); x.page = Math.max(x.page, pageSim[p.id] === undefined ? -1 : pageSim[p.id]);
    });
    var all = Object.keys(fam).map(function (f) { var x = fam[f], t = x.s.slice().sort(function (a, b) { return b - a; }).slice(0, BEST); x.score = x.page + t.reduce(function (a, b) { return a + b; }, 0) / (t.length || 1); return x; }), top = Math.max.apply(null, all.map(function (x) { return x.score; }));
    // Mumps with azithromycin planned is not typhoid: a keyword page this far below the closest page was wrong 15 times and right once, in 483 plans (2026-12-25).
    all.forEach(function (x) { x.sure = !!known && family(known) === x.f && top - x.score <= FAR; });
    return all.sort(function (a, b) { return b.sure - a.sure || b.score - a.score; }).slice(0, count || PAGES);
  }
  var PREVENT = /\b(?:chemo)?prophyla\w*|\bpreventive\b/i;
  /** The line that gives a dose of the drug in the plan. Five warnings had crowded it out: "giving dantrolene 2.5 mg/kg, ok?" was answered without its dose. */
  function doseLine(rows, q) {
    var ws = {}; (norm(q).match(/\b[a-z]{7,}\b/g) || []).forEach(function (w) { if (!/(?:ing|tion|ness|ment|ly|ed)$/.test(w)) ws[w] = 1; });
    return rows.filter(function (r) { return r.k !== "pitfalls" && r.k !== "prevention" && Object.keys(ws).some(function (w) { return norm(r.title).indexOf(w) < 0 && new RegExp("\\b" + w + "\\b[^.;]{0,40}?\\b\\d+(?:\\.\\d+)? ?(?:to ?\\d+(?:\\.\\d+)? ?)?(?:mg|mcg|g|units?|iu|mmol|ml)\\b", "i").test(r.t); }); })[0];
  }
  /** "Sending home", "OPD tomorrow", "wait and watch": the page's line on admitting or acting now comes first. It was on the page and not shown first in 13 of 29 unclear answers from the right page (2026-12-26). */
  var LATER = /\b(?:home|ghar|discharg\w*|opd|tomorrow|kal|subah|morning|baad|later|wait\w*|watch|observ\w*|obs|review|recheck|next (?:week|day)|after \d+ ?(?:hrs?|hours?|days?|d|weeks?|wks?))\b/i;
  var NOW = /\b(?:admit\w*|admission|same[- ]day|immediate(?:ly)?|urgent(?:ly)?|emergency|at once|do not (?:delay|wait|discharge)|without delay)\b/i, CALM = /\b(?:out-?patients?|rather than admission|not (?:need|require)|of discharge|after discharge|re-?evaluate|re-?assess|review(?:ed)?|follow[- ]?up)\b/i, ACT = { immediate: 1, escalate: 1, disposition: 1, recognise: 1, treatment: 1 }, NUDGE = 0.06;
  function pickLines(rows, q) {
    if (LATER.test(q || "")) rows = rows.map(function (r) { if (!ACT[r.k] || !NOW.test(r.t) || CALM.test(r.t)) return r; var o = {}; Object.keys(r).forEach(function (k) { o[k] = r[k]; }); o.s += NUDGE; return o; });
    if (!/\b(?:proph\w*|prevent\w*|contacts?|expos\w*|travel\w*)\b/i.test(q || "")) rows = rows.filter(function (r) { return r.k === "pitfalls" || NEG.test(r.t) || r.k !== "prevention" && !PREVENT.test(r.t); });   // scrub typhus treatment ended "for 6 weeks after exposure"
    rows = rows.slice().sort(function (a, b) { return b.s - a.s; });
    var warn = rows.filter(function (r) { return r.k === "pitfalls" || NEG.test(r.t); }).slice(0, WARNINGS), rest = rows.slice(0, LINES).filter(function (r) { return warn.indexOf(r) < 0; }).slice(0, LINES - warn.length), n = 0, dose = doseLine(rows, q);
    if (dose && warn.indexOf(dose) < 0 && rest.indexOf(dose) < 0) { if (rest.length) rest.pop(); else warn.pop(); rest.push(dose); }
    return warn.concat(rest).sort(function (a, b) { return b.s - a.s; }).filter(function (r) { if (n + r.t.length > CHARS) return false; n += r.t.length; return true; });
  }
  /** Some "mistakes" are written as advice: "Mistake to avoid: Start every drug low". */
  function shown(r) { return (r.k === "pitfalls" && !/^\W*(?:use|give|start|add|continue|check|consider|always|ensure|keep|refer|remember|look|ask|do not|don'?t|never|avoid)\b/i.test(r.t) ? "Mistake to avoid: " : "") + r.t; }
  /** The lines for a question: resolves to [{ id, title, k, t, s }], or [] when the index or the question's vector is missing. */
  function evidence(qv, pageSim, fits, known, q) {
    return load().then(function (V) {
      if (!V || !qv || qv.length < V.d) return [];
      return Promise.all([].concat.apply([], pickPages(lineSims(V, qv), pageSim || {}, fits, known).map(function (x, n) { return x.ids.map(function (p) { p.top = !n; p.sure = x.sure; return p; }); })).map(function (p) {
        return fetch("/kb/clinical-protocols/" + p.id + ".json").then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
          var i = 0, out = []; ((d && d.sections) || []).forEach(function (s) { (s.items || []).forEach(function (t) { out.push({ id: p.id, title: String(d.title).split(/[:(]/)[0].trim(), k: s.kind, t: String(t), s: p.s[i++] + (p.sure ? KNOWN : 0), top: p.top }); }); });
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
  /** The page's next lines, word for word: first those that share most words with the plan, a warning before advice. With a
   *  fourth line it showed the right line as often as before or up to 8 points more, on all eight sets of used plans (2026-12-25). */
  function more(line, rows, q) {
    var title = stems(line.title), plan = stems(q).filter(function (w, i, a) { return title.indexOf(w) < 0 && a.indexOf(w) === i; }), have = [norm(line.t)];
    function late(r, n) { var all = stems(r.t); return (opensWith(r, plan, stems(line.t)) ? -20 : 0) + (r.k === "pitfalls" || NEG.test(r.t) ? 0 : 0.5) - plan.filter(function (w) { return all.indexOf(w) >= 0; }).length + n / 100; }
    return rows.filter(function (r) { return r !== line && r.title === line.title; }).map(function (r, n) { return [late(r, n), r]; }).sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return x[1]; }).filter(function (r) {
      var w = norm(r.t).split(" "); if (have.some(function (h) { h = h.split(" "); return w.filter(function (x) { return h.indexOf(x) >= 0; }).length / Math.min(w.length, h.length) > 0.7; })) return false;   // the India and the international page say the same
      have.push(norm(r.t)); return true;
    }).slice(0, 4);
  }
  /** The model only picks the line. Its own "Do now" points spoiled a right line in 11 of 21 unsafe answers ("do not perform lumbar puncture" under the
   *  meningitis warning); with the page's lines instead, correct plans went from 11 of 48 unsafe to 2 (blind review, 2026-12-25). */
  function picked(text, rows, done) {
    var t = String(text || ""), cut = t.search(/\*{0,2}do now\*{0,2}\s*:?/i), quote = (cut < 0 ? t : t.slice(0, cut)).replace(/^[\s\S]*?guide says\W*/i, "");
    return early(quote, rows) || (cut >= 0 || done && /guide says/i.test(t) ? realLine(quote, rows) || rows[0] : null);
  }
  /** Text for the screen. part: the model is still writing. "" when it wrote nothing that can be used. */
  function finish(text, rows, q, part) {
    var line = picked(text, rows, !part); return line ? show(line, rows, q, part) : "";
  }
  /** A dose line gives way to a warning that opens with the thing planned and names something else in the plan: "Rasburicase is contraindicated in G6PD
   *  deficiency" stood below the dose for a G6PD-deficient boy (blind review, 2026-12-25). */
  var DULL = /^(?:with|start|giving?|given|patien|years?|after|this|that|from|days?|weeks?|theek|hours?|today|have|normal|severe|acute|without|mein|doon|dein|shuru|once|daily|twice|oral|dose|more|over|then|before|when|only|using|used|treat|stop|plan|months?|left|right|high|risk|first|line|because|also|than|until|male|female|will|into)/;
  /** The page says "steroids in the acute phase" and "in dialysis patients"; the doctor writes prednisolone and hemodialysis. */
  function wide(t) {
    return String(t).replace(/\bha?emodialysis\b/gi, "dialysis").replace(/\b\w*(?:predniso|dexameth|betameth|hydrocort)\w*/gi, "$& steroids corticosteroids").replace(/\b(?:ibuprofen|diclofenac|aceclofenac|naproxen|ketorolac|indomet\w*|etoricoxib)\b/gi, "$& nsaids");
  }
  function stems(t) { return (norm(wide(t)).match(/\b[a-z0-9]{4,}/g) || []).filter(function (w) { return !DULL.test(w); }).map(function (w) { return w.slice(0, 6); }); }
  /** A warning that opens with what is planned, in the line too: "Using calcitonin alone", "Starting steroids in the acute phase". */
  function opensWith(r, plan, here) {
    if (r.k !== "pitfalls" && !NEG.test(r.t.split(/\s+/).slice(0, 8).join(" "))) return false;
    var opens = stems(r.t.split(/\s+/).slice(0, 3).join(" ")); return plan.some(function (w) { return opens.indexOf(w) >= 0 && here.indexOf(w) >= 0; });
  }
  function against(line, rows, q) {
    if (line.k === "pitfalls" || NEG.test(line.t)) return null;
    var here = stems(line.t), title = stems(line.title), plan = stems(q).filter(function (w) { return title.indexOf(w) < 0; });
    return rows.filter(function (r) {
      if (r === line || r.title !== line.title || !opensWith(r, plan, here)) return false;
      var all = stems(r.t); return plan.some(function (w) { return all.indexOf(w) >= 0 && here.indexOf(w) < 0; });
    })[0] || null;
  }
  function show(line, rows, q, part) {
    line = against(line, rows, q) || line;
    var also = part ? [] : more(line, rows, q);
    return "**" + (line.k === "pitfalls" || NEG.test(line.t) ? "Check first: the StewardMD page \"" + line.title + "\" says" : "From the StewardMD page \"" + line.title + "\"") + ":**\n- " + shown(line) + "\n" +
      (also.length ? "\n**Also on this page**\n" + also.map(function (r) { return "- " + shown(r); }).join("\n") + "\n" : "") + (part ? "" : "\nReference: StewardMD Knowledge Base.");
  }
  /** The closest line, when it leads clearly: there it was right as often as the model's pick (37 of 46 each, 2026-12-25), so the model is not run at all. */
  function clear(rows) {
    var a = rows[0], b = a && rows.filter(function (r) { return norm(r.t).slice(0, 40) !== norm(a.t).slice(0, 40); })[0];
    return a && b && a.s - b.s >= 0.02 ? a : null;
  }
  /** A warning on one of the first pages that is clearly the closest line: "suicidal, amitriptyline 3 months supply" opened the overdose page without it (2026-12-26). */
  function warned(rows) { var a = clear(rows); return a && (a.k === "pitfalls" || NEG.test(a.t)) ? a : null; }
  /** The line is known: the model may stop. */
  function enough(text, rows) { return !!picked(text, rows); }
  root.SMD_MAIK_STEP = { SYSTEM: SYSTEM, evidence: evidence, prompt: prompt, finish: finish, show: show, clear: clear, warned: warned, enough: enough, pickPages: pickPages, pickLines: pickLines, lineSims: lineSims, load: load };
  if (typeof module !== "undefined" && module.exports) module.exports = root.SMD_MAIK_STEP;
})(typeof window !== "undefined" ? window : this);
