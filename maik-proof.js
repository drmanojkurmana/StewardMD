/* StewardMD - MaiK Proof client renderer & source sheet (ES5 IIFE).
 * Renders sentence-level superscript citations, quiet unsupported markers ("not in the cited references"),
 * and a bottom source sheet listing each source with exact matching words highlighted.
 * Pure helpers are exported via module.exports for Node unit tests.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.SMD_MAIK_PROOF = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var root = typeof window !== "undefined" ? window : globalThis;
  var CITE_RE = /\s*\[\s*\d+(?:\s*[,;&]\s*\d+)*\s*\]/g;
  var STOP = {};
  ("a an the of for in on to and or is are was were be been being with without that this these those it its as at by " +
   "from what which who whom how why when where do does did can could may might should would will shall have has had " +
   "not no nor but if then than so such into onto about also usually often typically generally commonly most more " +
   "very well both either each all any some other same first second next further given based include includes " +
   "including consider considered recommended recommend used use using patient patients adult adults").split(" ").forEach(function (w) { STOP[w] = 1; });

  var UK = [[/ae/g, "e"], [/oe/g, "e"], [/our\b/g, "or"], [/sulph/g, "sulf"], [/isation\b/g, "ization"], [/ise\b/g, "ize"]];
  var SUFFIX = ["ations", "ation", "tion", "ment", "ness", "ing", "ate", "ed", "ly", "es", "s"];
  var ABBR = {
    pe: "pulmonary embolism", dvt: "deep venous thrombosis", mi: "myocardial infarction",
    cap: "community acquired pneumonia", uti: "urinary tract infection", copd: "chronic obstructive pulmonary disease",
    chf: "heart failure", ckd: "chronic kidney disease", aki: "acute kidney injury",
    dka: "diabetic ketoacidosis", tb: "tuberculosis", af: "atrial fibrillation", htn: "hypertension",
    hb: "hemoglobin", hgb: "hemoglobin", bp: "blood pressure", ecg: "electrocardiogram",
    bd: "twice daily", bid: "twice daily", tds: "three times daily", tid: "three times daily",
    od: "once daily", qd: "once daily", iv: "intravenous", im: "intramuscular", po: "oral"
  };

  function escH(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function safeHttpUrl(u) {
    var s = String(u == null ? "" : u).trim();
    return /^https?:\/\//i.test(s) ? s : "";
  }

  function openExternal(url) {
    var safe = safeHttpUrl(url);
    if (!safe) return;
    try {
      var P = root.Capacitor && root.Capacitor.Plugins;
      if (P && P.Browser && P.Browser.open) { P.Browser.open({ url: safe }); return; }
    } catch (e) {}
    try { if (root.open) root.open(safe, "_blank", "noopener"); } catch (e) {}
  }

  function formatSection(sec) {
    var s = String(sec || "").trim();
    if (!s) return "";
    if (/^harrison\.pearl$/i.test(s) || /^pearl$/i.test(s) || /^clinical reference$/i.test(s)) return "";
    var clean = s.replace(/[._-]+/g, " ").replace(/\s+/g, " ").trim();
    return clean ? (clean.charAt(0).toUpperCase() + clean.slice(1)) : "";
  }

  function isGenericSourceTitle(t) {
    var s = String(t || "").trim();
    if (!s) return true;
    return /^(?:stewardmd(?:\s+knowledge\s+base|\s+management\s+protocol|\s+clinical\s+protocol)?|clinical\s+reference|standard\s+internal[\s-]medicine\s+reference|harrison\.pearl|pearl|note|source|reference)$/i.test(s);
  }

  function cite2KbTitle(title, ref) {
    var r = String(ref || "").trim().replace(/\s*·.*$/, "").replace(/\.\s*$/, "").trim();
    var t = String(title || "").trim();
    // A specific ref (a guideline name) still wins over a generic title. The two raw names
    // map to their neutral sourceTitle labels instead of reaching the sheet as-is.
    if (r && /harrison/i.test(r)) return "Standard internal-medicine reference";
    if (r && /^stewardmd drug index(?:\s*\/\s*protocol)?$/i.test(r)) return "StewardMD Drug Index";
    if (r && !isGenericSourceTitle(r)) return r;
    // Known neutral names (sourceTitle output server-side) are display titles, not generic
    // placeholders: they show as themselves instead of collapsing to the Knowledge Base label.
    if (/^(?:standard internal[\s-]medicine reference|stewardmd drug index|stewardmd management protocol|stewardmd knowledge base)$/i.test(t)) return t;
    if (t && !isGenericSourceTitle(t)) return t;
    return "StewardMD Knowledge Base";
  }

  function isHeadingLineText(txt) {
    var s = String(txt || "").trim();
    if (!s || !/:$/.test(s)) return false;
    if (/\d/.test(s)) return false;
    return !/\b(?:is|are|was|were|should|must|can|may|give|start|stop|avoid|use|consider|exclude|reduce|check|monitor|treat|offer|repeat|order|withhold|hold)\b/i.test(s);
  }

  function safeJsonEmbed(obj) {
    return JSON.stringify(obj).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
  }

  function stemWord(w) {
    var x = String(w || "").toLowerCase();
    for (var u = 0; u < UK.length; u++) x = x.replace(UK[u][0], UK[u][1]);
    x = x.replace(/ies$/, "y");
    for (var i = 0; i < SUFFIX.length; i++) {
      var sf = SUFFIX[i];
      if (x.length - sf.length >= 4 && x.slice(-sf.length) === sf) return x.slice(0, -sf.length);
    }
    return x;
  }

  function expandText(text) {
    return String(text || "").toLowerCase().replace(/\b[a-z]{2,4}\b/g, function (w) {
      return ABBR[w] || w;
    });
  }

  function tokenKeys(text) {
    var exp = expandText(text);
    var raw = exp.match(/[a-z0-9]+(?:\.[0-9]+)?/g) || [];
    var out = {};
    for (var i = 0; i < raw.length; i++) {
      var t = raw[i];
      if (/^\d/.test(t)) {
        out["n:" + t] = 1;
      } else if (t.length >= 3 && !STOP[t]) {
        out["w:" + t] = 1;
        out["s:" + stemWord(t)] = 1;
      }
    }
    return out;
  }

  function sharedTokenKeys(sentences, passageText) {
    var pKeys = tokenKeys(passageText);
    var matched = {};
    var arr = Array.isArray(sentences) ? sentences : [sentences];
    for (var i = 0; i < arr.length; i++) {
      var st = typeof arr[i] === "string" ? arr[i] : (arr[i] && arr[i].text);
      if (!st) continue;
      var sKeys = tokenKeys(st);
      for (var k in sKeys) {
        if (Object.prototype.hasOwnProperty.call(sKeys, k) && pKeys[k]) matched[k] = 1;
      }
    }
    return matched;
  }

  function tokenMatchesKeySet(rawTok, keySet) {
    if (!rawTok) return false;
    var low = rawTok.toLowerCase();
    if (/^\d/.test(low)) return !!keySet["n:" + low];
    if (low.length < 3 || STOP[low]) return false;
    if (keySet["w:" + low] || keySet["s:" + stemWord(low)]) return true;
    var exp = ABBR[low];
    if (exp) {
      var parts = exp.split(" ");
      for (var i = 0; i < parts.length; i++) {
        if (keySet["w:" + parts[i]] || keySet["s:" + stemWord(parts[i])]) return true;
      }
    }
    return false;
  }

  function highlightPassageHTML(passageText, sentencesOrKeySet) {
    var text = String(passageText == null ? "" : passageText);
    if (!text) return "";
    var keySet = (sentencesOrKeySet && !Array.isArray(sentencesOrKeySet) && typeof sentencesOrKeySet !== "string")
      ? sentencesOrKeySet
      : sharedTokenKeys(sentencesOrKeySet || [], text);

    // Split into alternating word/number tokens and separators so no character is lost
    var parts = text.split(/([A-Za-z0-9]+(?:\.[0-9]+)?)/);
    var hits = new Array(parts.length);
    for (var i = 1; i < parts.length; i += 2) {
      hits[i] = tokenMatchesKeySet(parts[i], keySet);
    }
    // Bridge single short separator (space, hyphen, slash) between two matched tokens
    for (var j = 2; j < parts.length - 1; j += 2) {
      if (hits[j - 1] && hits[j + 1] && /^[\s\-\/]+$/.test(parts[j]) && parts[j].length <= 3) {
        hits[j] = true;
      }
    }
    var out = [], open = false;
    for (var k = 0; k < parts.length; k++) {
      if (!parts[k]) continue;
      if (hits[k]) {
        if (!open) { out.push('<mark class="maik-proof-hl">'); open = true; }
        out.push(escH(parts[k]));
      } else {
        if (open) { out.push("</mark>"); open = false; }
        out.push(escH(parts[k]));
      }
    }
    if (open) out.push("</mark>");
    return out.join("");
  }

  function stripInlineCites(md) {
    var s = String(md == null ? "" : md);
    // Preserve code fences verbatim; strip [1] / [1, 2] outside fences
    var blocks = s.split(/(\x60\x60\x60[\s\S]*?\x60\x60\x60)/g);
    for (var i = 0; i < blocks.length; i += 2) {
      blocks[i] = blocks[i].replace(CITE_RE, function (m, idx, full) {
        var prev = idx > 0 ? full.charAt(idx - 1) : "";
        var next = full.charAt(idx + m.length) || "";
        return (prev && !/\s/.test(prev) && next && !/[\s.,;:!?)]/.test(next)) ? " " : "";
      }).replace(/ +([.,;:!?])/g, "$1");
    }
    return blocks.join("");
  }

  // Split plain text (e.g., <p>.textContent) into { start, end, text } using ES5 boundary rules.
  function splitTextRanges(body) {
    var s = String(body || "");
    if (!s.trim()) return [];
    var out = [], start = 0;
    for (var i = 1; i < s.length - 1; i++) {
      var decimalGap = s.charAt(i) === "." && /\d/.test(s.charAt(i - 1)) && s.charAt(i + 1) === " " && /\d/.test(s.charAt(i + 2) || "");
      if (/[.!?]/.test(s.charAt(i)) && /\s/.test(s.charAt(i + 1)) && i + 2 < s.length && /[A-Z0-9"(]/.test(s.charAt(i + 2)) && !decimalGap &&
          !/\b(?:e\.g|i\.e|vs|etc|approx|dr|mr|mrs|no|ca|fig|st|prof|al|sp|spp|dept|ref)$/i.test(s.slice(Math.max(0, i - 8), i))) {
        var seg = s.slice(start, i + 1).trim();
        if (seg) out.push({ start: start, end: i + 1, text: seg });
        start = i + 1;
      }
    }
    var tail = s.slice(start).trim();
    if (tail) out.push({ start: start, end: s.length, text: tail });
    return out;
  }

  function normMatch(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  function sentencesMatch(domText, srvText) {
    var a = normMatch(domText), b = normMatch(srvText);
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.length >= 20 && b.indexOf(a.slice(0, 20)) === 0) return true;
    if (b.length >= 20 && a.indexOf(b.slice(0, 20)) === 0) return true;
    var ta = a.split(" "), tb = b.split(" "), setB = {}, i, hit = 0;
    for (i = 0; i < tb.length; i++) setB[tb[i]] = 1;
    for (i = 0; i < ta.length; i++) if (setB[ta[i]]) hit++;
    var minLen = Math.min(ta.length, tb.length);
    return minLen > 0 && (hit / minLen) >= 0.65 && (hit >= 2 || minLen === 1);
  }

  function findSentenceMatch(domText, sentences, cursor) {
    var limit = Math.min(sentences.length, cursor + 5);
    for (var i = cursor; i < limit; i++) {
      if (sentencesMatch(domText, sentences[i] && sentences[i].text)) return i;
    }
    return -1;
  }

  // Insert an annotation node right after character offset `charEnd` inside `blockEl`,
  // walking text nodes so <b>, <i>, <code> stay intact.
  function insertAtCharOffset(blockEl, charEnd, nodesToInsert) {
    var doc = blockEl.ownerDocument;
    var walker = doc.createTreeWalker(blockEl, 4 /* NodeFilter.SHOW_TEXT */, null, false);
    var acc = 0, node, targetNode = null, localOffset = 0;
    while ((node = walker.nextNode())) {
      // Skip already-inserted markers
      if (node.parentNode && node.parentNode.classList &&
          (node.parentNode.classList.contains("maik-cite") || node.parentNode.classList.contains("maik-unsup") || node.parentNode.classList.contains("maik-cite-flag"))) {
        continue;
      }
      var len = node.nodeValue.length;
      if (acc + len >= charEnd) {
        targetNode = node;
        localOffset = charEnd - acc;
        break;
      }
      acc += len;
    }
    if (!targetNode) return;
    if (localOffset < targetNode.nodeValue.length) {
      targetNode.splitText(localOffset);
    }
    var parent = targetNode.parentNode;
    var after = targetNode.nextSibling;
    // If targetNode is the end of an inline formatting tag (<b>, <i>, <code>), place marker right after that inline tag
    if (!after && parent !== blockEl && /^(B|STRONG|I|EM|CODE|SPAN)$/.test(parent.tagName)) {
      after = parent.nextSibling;
      parent = parent.parentNode;
    }
    for (var i = 0; i < nodesToInsert.length; i++) {
      parent.insertBefore(nodesToInsert[i], after);
    }
  }

  // Job W: safety-flagged line. Text carries no em dash.
  function safetyWhy(sentObj) {
    var w = sentObj && sentObj.safety && sentObj.safety.why ? String(sentObj.safety.why) : "";
    return w.replace(/[\u2014\u2013]/g, ", ").replace(/\s+/g, " ").replace(/\s+([,.;])/g, "$1").trim();
  }
  function safetyText(sentObj) {
    var w = safetyWhy(sentObj);
    return w ? "Do not rely on this line: " + w : "";
  }

  function createCiteNodes(doc, sentIdx, sentObj, isCite2) {
    var nodes = [];
    var isPartial = sentObj.status === "partial";
    var safetyTx = safetyText(sentObj);
    if (safetyTx) {
      // Citation kept when present; the warning style carries the safety text.
      if (sentObj.sources && sentObj.sources.length && sentObj.status !== "conflict") {
        for (var si = 0; si < sentObj.sources.length; si++) {
          var ssup = doc.createElement("sup");
          ssup.className = "maik-cite maik-proof-cite" + (si > 0 ? " is-cont" : "");
          ssup.setAttribute("data-cite", String(sentObj.sources[si]));
          ssup.setAttribute("data-proof-sent", String(sentIdx));
          ssup.setAttribute("role", "button");
          ssup.setAttribute("tabindex", "0");
          ssup.setAttribute("aria-label", "Show reference " + sentObj.sources[si]);
          ssup.textContent = String(sentObj.sources[si]);
          nodes.push(ssup);
        }
      }
      var sf = doc.createElement("span");
      sf.className = "maik-cite-flag is-warn is-safety";
      sf.setAttribute("data-proof-sent", String(sentIdx));
      sf.setAttribute("aria-label", safetyTx);
      sf.textContent = safetyTx;
      nodes.push(sf);
      return nodes;
    }
    if ((sentObj.supported || isPartial) && sentObj.sources && sentObj.sources.length) {
      for (var i = 0; i < sentObj.sources.length; i++) {
        var n = sentObj.sources[i];
        var sup = doc.createElement("sup");
        sup.className = "maik-cite maik-proof-cite" + (i > 0 ? " is-cont" : "");
        sup.setAttribute("data-cite", String(n));
        sup.setAttribute("data-proof-sent", String(sentIdx));
        sup.setAttribute("role", "button");
        sup.setAttribute("tabindex", "0");
        sup.setAttribute("aria-label", "Show reference " + n);
        sup.textContent = String(n);
        nodes.push(sup);
      }
      if (isPartial) {
        var pt = doc.createElement("span");
        pt.className = "maik-cite-flag is-partly";
        pt.setAttribute("data-proof-sent", String(sentIdx));
        pt.textContent = "partly";
        nodes.push(pt);
      }
    } else if (isCite2) {
      if (sentObj.status === "conflict") {
        var hasSrc = !!(sentObj.sources && sentObj.sources.length);
        var cf = doc.createElement(hasSrc ? "button" : "span");
        if (hasSrc) cf.type = "button";
        cf.className = "maik-cite-flag is-conflict" + (hasSrc ? " maik-proof-cite-btn" : "");
        cf.setAttribute("data-proof-sent", String(sentIdx));
        if (hasSrc) {
          cf.setAttribute("data-cite", String(sentObj.sources[0]));
          cf.setAttribute("aria-label", "Reference disagrees, view reference " + sentObj.sources[0]);
        }
        cf.textContent = "Reference disagrees";
        nodes.push(cf);
      } else if (sentObj.warn) {
        var wn = doc.createElement("span");
        wn.className = "maik-cite-flag is-warn";
        wn.setAttribute("data-proof-sent", String(sentIdx));
        wn.textContent = "No reference found. Check before use.";
        nodes.push(wn);
      }
    } else if (!sentObj.supported) {
      var sp = doc.createElement("span");
      sp.className = "maik-unsup";
      sp.setAttribute("data-proof-sent", String(sentIdx));
      sp.textContent = "not in the cited references";
      nodes.push(sp);
    }
    return nodes;
  }

  function isExcludedBlock(el) {
    if (!el || !el.closest) return false;
    return !!el.closest(".maik-src,.maik-fb,.maik-refine,.maik-tools,.maik-attr,.maik-edu,.maik-assume,.maik-perf,.maik-diag,.maik-know,.maik-more,.maik-kbmore,.maik-figs,.maik-cutshort,.maik-tblwrap,.maik-proof-assumed,.maik-proof-grade,.maik-proof-strength,.maik-cite-pending,.maik-sec-hd");
  }

  function annotate(rootEl, sentences, startCursor, baseIdx, opts) {
    if (!rootEl || !Array.isArray(sentences) || !sentences.length) return 0;
    var doc = rootEl.ownerDocument;
    var isCite2 = !!(opts && opts.cite2);
    var blocks = rootEl.querySelectorAll("p, li");
    var cursor = startCursor || 0;
    var idxOffset = baseIdx || 0;
    for (var b = 0; b < blocks.length; b++) {
      var el = blocks[b];
      if (isExcludedBlock(el)) continue;
      if (el.querySelector(".maik-proof-cite, .maik-unsup, .maik-cite-flag")) continue;
      var txt = el.textContent || "";
      if (isHeadingLineText(txt)) continue;
      var ranges = splitTextRanges(txt);
      if (!ranges.length) continue;
      var ops = [];
      for (var r = 0; r < ranges.length; r++) {
        if (!/[a-z0-9]{2,}/i.test(ranges[r].text)) continue;
        if (isHeadingLineText(ranges[r].text)) continue;
        var idx = findSentenceMatch(ranges[r].text, sentences, cursor);
        if (idx >= 0) {
          ops.push({ end: ranges[r].end, idx: idx, sent: sentences[idx] });
          cursor = idx + 1;
        }
      }
      // Insert back-to-front so earlier character offsets remain exact
      for (var o = ops.length - 1; o >= 0; o--) {
        // Trim trailing whitespace from end offset so superscript sits snugly against punctuation
        var endPos = ops[o].end;
        while (endPos > 0 && /\s/.test(txt.charAt(endPos - 1))) endPos--;
        var nodes = createCiteNodes(doc, idxOffset + ops[o].idx, ops[o].sent, isCite2);
        if (nodes.length) insertAtCharOffset(el, endPos, nodes);
      }
    }
    // Job W: a flagged first line also shows the warning once at top of answer.
    if (!idxOffset && sentences[0] && safetyText(sentences[0])) {
      var topTx = safetyText(sentences[0]);
      var existingTop = rootEl.querySelector(".maik-proof-safety-top");
      if (existingTop) {
        existingTop.textContent = topTx;
        existingTop.setAttribute("aria-label", topTx);
      } else {
        var topEl = doc.createElement("div");
        topEl.className = "maik-proof-grade is-low maik-proof-safety-top";
        topEl.setAttribute("role", "alert");
        topEl.setAttribute("aria-label", topTx);
        topEl.textContent = topTx;
        var secsEl = rootEl.querySelector(".maik-secs");
        if (secsEl && secsEl.parentNode) secsEl.parentNode.insertBefore(topEl, secsEl);
        else rootEl.insertBefore(topEl, rootEl.firstChild);
      }
    }
    return cursor;
  }

  function buildSourcesFromPkg(pkg, fallbackTitles) {
    var out = [];
    if (pkg && Array.isArray(pkg.sources) && pkg.sources.length) {
      for (var i = 0; i < pkg.sources.length; i++) {
        out.push({ id: Number(pkg.sources[i].n) || (i + 1), title: String(pkg.sources[i].title || "Reference"), passages: [] });
      }
    } else if (Array.isArray(fallbackTitles) && fallbackTitles.length) {
      for (var j = 0; j < fallbackTitles.length; j++) {
        out.push({ id: j + 1, title: String(fallbackTitles[j]), passages: [] });
      }
    }
    return out;
  }

  function buildPayload(r, pkg, fallbackTitles) {
    var sents = (r && Array.isArray(r.sentences)) ? r.sentences : [];
    var srcs = (r && Array.isArray(r.proofSources) && r.proofSources.length)
      ? r.proofSources
      : buildSourcesFromPkg(pkg, fallbackTitles);
    // Keep payload compact for saved thread HTML
    var cleanSrcs = [];
    for (var i = 0; i < srcs.length; i++) {
      var s = srcs[i];
      if (!s) continue;
      var ps = [];
      var rawP = Array.isArray(s.passages) ? s.passages.slice(0, (r && r.cite2) ? 3 : 6) : [];
      for (var p = 0; p < rawP.length; p++) {
        if (!rawP[p] || !rawP[p].text) continue;
        ps.push({
          text: String(rawP[p].text).slice(0, 500),
          section: rawP[p].section ? String(rawP[p].section).slice(0, 50) : undefined,
          ref: rawP[p].ref ? String(rawP[p].ref).slice(0, 120) : undefined,
          page: rawP[p].page ? String(rawP[p].page).slice(0, 30) : undefined
        });
      }
      var entry = { id: Number(s.id) || (i + 1), title: String(s.title || "StewardMD Knowledge Base"), passages: ps };
      // Monograph refs as given (Job M point 1): [title, url] pairs, capped.
      if (Array.isArray(s.refs) && s.refs.length) {
        entry.refs = s.refs.slice(0, 6).map(function (x) {
          if (Array.isArray(x)) return [String(x[0] || "").slice(0, 200), String(x[1] || "").slice(0, 500)];
          if (x && typeof x === "object") return [String(x.title || "").slice(0, 200), String(x.url || "").slice(0, 500)];
          return [String(x || "").slice(0, 200), ""];
        }).filter(function (x) { return x[0] || x[1]; });
        if (!entry.refs.length) delete entry.refs;
      }
      // Guideline sources of a picked protocol (Job Q point 2): https only, cap 3.
      if (Array.isArray(s.guidelines) && s.guidelines.length) {
        var gl = [];
        for (var gi = 0; gi < s.guidelines.length && gl.length < 3; gi++) {
          var g = s.guidelines[gi];
          if (!g) continue;
          var gu = String(g.url || "").trim();
          if (!/^https:\/\//i.test(gu)) continue;
          var gorge = String(g.org || "").slice(0, 80), gtitle = String(g.title || "").slice(0, 200);
          if (!gorge && !gtitle) continue;
          gl.push({ org: gorge, title: gtitle, year: String(g.year || "").slice(0, 10), url: gu.slice(0, 500) });
        }
        if (gl.length) entry.guidelines = gl;
      }
      var safeU = safeHttpUrl(s.url);
      if (safeU) entry.url = safeU;
      if (s.pmid) entry.pmid = String(s.pmid).slice(0, 40);
      if (s.site) entry.site = String(s.site).slice(0, 120);
      if (s.year) entry.year = String(s.year).slice(0, 10);
      if (s.strength) entry.strength = String(s.strength).slice(0, 40);
      cleanSrcs.push(entry);
    }
    var out = {
      sentences: sents.map(function (x) {
        var row = {
          text: String((x && x.text) || ""),
          sources: Array.isArray(x && x.sources) ? x.sources.slice() : [],
          supported: !!(x && x.supported)
        };
        if (x && x.status) row.status = String(x.status);
        if (x && typeof x.warn === "boolean") row.warn = x.warn;
        if (x && x.safety && x.safety.why) {
          row.safety = {
            kind: String(x.safety.kind || "").slice(0, 24),
            why: String(x.safety.why).replace(/[\u2014\u2013]/g, ", ").replace(/\s+/g, " ").replace(/\s+([,.;])/g, "$1").trim().slice(0, 160),
            clashText: String(x.safety.clashText || "").replace(/\s+/g, " ").trim().slice(0, 400)
          };
          if (!row.safety.why) delete row.safety;
        }
        return row;
      }),
      sources: cleanSrcs
    };
    if (r && r.strength && typeof r.strength === "object") {
      out.strength = {
        label: r.strength.label ? String(r.strength.label).slice(0, 40) : null,
        counts: (r.strength.counts && typeof r.strength.counts === "object") ? r.strength.counts : {}
      };
    }
    if (r && r.cite2) out.cite2 = true;
    if (r && Array.isArray(r.conflicts) && r.conflicts.length) {
      out.conflicts = r.conflicts.filter(function (c) { return c && c.message; }).map(function (c) {
        return { measure: String(c.measure || "").slice(0, 40), message: String(c.message).slice(0, 160) };
      });
    }
    return out;
  }

  var STRENGTH_ORDER = ["Guideline", "Meta-analysis", "Systematic review", "Randomised trial", "Observational study", "Review", "Case report"];
  function renderBestEvidenceHTML(strength) {
    if (!strength || !strength.label || strength.label === "StewardMD Knowledge Base" || strength.label === "Drug label") return "";
    if (/\b(?:GRADE|proven)\b/i.test(strength.label)) return "";
    var text = "Best evidence: " + String(strength.label);
    if (strength.counts && typeof strength.counts === "object") {
      var parts = [];
      for (var oi = 0; oi < STRENGTH_ORDER.length; oi++) {
        var k = STRENGTH_ORDER[oi];
        if (Object.prototype.hasOwnProperty.call(strength.counts, k)) parts.push(k + " (" + strength.counts[k] + ")");
      }
      for (var ck in strength.counts) {
        if (!Object.prototype.hasOwnProperty.call(strength.counts, ck)) continue;
        if (STRENGTH_ORDER.indexOf(ck) >= 0 || /\b(?:GRADE|proven)\b/i.test(ck)) continue;
        parts.push(ck + " (" + strength.counts[ck] + ")");
      }
      if (parts.length) text = "Best evidence: " + parts.join(", ");
    }
    return '<div class="maik-proof-grade maik-proof-strength is-high" role="note" aria-label="' + escH(text) + '">' +
      '<span class="maik-proof-grade-dot" aria-hidden="true"></span>' +
      '<span class="maik-proof-grade-tx">' + escH(text) + '</span>' +
    '</div>';
  }

  // Job L point 2: the free threshold check found two different limits for one
  // measure and action in this answer. Shown at the top of the answer.
  function renderContradictionHTML(conflicts) {
    var list = (Array.isArray(conflicts) ? conflicts : []).filter(function (c) { return c && c.message; });
    if (!list.length) return "";
    return list.map(function (c) {
      var text = String(c.message);
      return '<div class="maik-proof-grade maik-proof-contradiction is-mid" role="alert">' +
        '<span class="maik-proof-grade-dot" aria-hidden="true"></span>' +
        '<span class="maik-proof-grade-tx">' + escH(text) + '</span>' +
      '</div>';
    }).join("");
  }

  // Job W: top-of-answer warning when the first line is safety-flagged.
  function renderSafetyTopHTML(sentences) {
    if (!Array.isArray(sentences) || !sentences[0]) return "";
    var tx = safetyText(sentences[0]);
    if (!tx) return "";
    return '<div class="maik-proof-grade is-low maik-proof-safety-top" role="alert" aria-label="' + escH(tx) + '">' +
      '<span class="maik-proof-grade-tx">' + escH(tx) + '</span>' +
    '</div>';
  }

  function renderCitePendingHTML() {
    return '<div class="maik-src maik-proof-src maik-cite-pending" role="status" aria-live="polite">' +
      '<span class="maik-cite-pending-tx">Checking references</span>' +
    '</div>';
  }

  function shouldRunCite2(r, flags, opts) {
    if (!flags || !flags.cite2On || !flags.cite2On()) return false;
    if (!r || r.error || !r.text) return false;
    if (r.kb || r.mode === "kb" || r.mode === "clinix-tutor" || r.mode === "surgx-mentor") return false;
    if (r.engine === "local" || r.engine === "drugdb" || r.engine === "codedb") return false;
    if (opts && (opts.isLocal || opts.isTutor)) return false;
    return true;
  }

  function shouldApplyCite2Reply(state, currentConvId, isStopped) {
    if (!state || state.cancelled || isStopped) return false;
    if (state.convId != null && currentConvId != null && state.convId !== currentConvId) return false;
    return true;
  }

  function computeCoverage(sentences) {
    if (!Array.isArray(sentences) || !sentences.length) return null;
    // "Not in our sources" statements (status general) are not counted as
    // unsourced (Job M point 2); one carrying a dose (warn) still counts.
    var total = 0, supported = 0;
    for (var i = 0; i < sentences.length; i++) {
      var sn = sentences[i];
      if (sn && sn.status === "general" && !sn.warn) continue;
      total++;
      if (sn && sn.supported && !sn.safety) supported++;
    }
    if (!total) return null;
    var pct = Math.round((supported / total) * 100);
    var level, label;
    if (pct >= 75 && supported >= 1) {
      level = "high"; label = "High reference coverage";
    } else if (pct >= 40 && supported >= 1) {
      level = "mid"; label = "Moderate reference coverage";
    } else if (supported > 0) {
      level = "low"; label = "Limited reference coverage";
    } else {
      level = "none"; label = "No direct reference match";
    }
    return {
      supported: supported,
      total: total,
      pct: pct,
      level: level,
      label: label,
      text: label + " · " + supported + "/" + total + " sentence" + (total === 1 ? "" : "s")
    };
  }

  function renderCoverageHTML(sentences, hasSources) {
    if (!hasSources) return "";
    var cov = computeCoverage(sentences);
    if (!cov) return "";
    return '<div class="maik-proof-grade is-' + cov.level + '" role="note" aria-label="' + escH(cov.text + ". Based on reference overlap only; verify clinically.") + '" title="Share of answer sentences matched to cited references; verify clinically">' +
      '<span class="maik-proof-grade-dot" aria-hidden="true"></span>' +
      '<span class="maik-proof-grade-tx">' + escH(cov.text) + '</span>' +
    '</div>';
  }

  function stripFollowups(md) {
    return String(md == null ? "" : md)
      .replace(/@@\s*FOLLOWUP:[\s\S]*?@@/gi, "")
      .replace(/@@\s*FOLLOWUP:[\s\S]*$/i, "")
      .replace(/\s+$/, "");
  }

  function cleanFollowupItems(rawList) {
    var seen = {}, out = [];
    for (var i = 0; i < rawList.length; i++) {
      var item = String(rawList[i] == null ? "" : rawList[i])
        .trim()
        .replace(/^(?:\d+[.)]\s*|[-*•]\s*)/, "")
        .replace(/^["'\x60]+|["'\x60]+$/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!item || item.length < 4 || item.length > 140) continue;
      if (/^(?:none|n\/a|not applicable)$/i.test(item)) continue;
      var k = item.toLowerCase();
      if (seen[k]) continue;
      seen[k] = 1;
      out.push(item);
      if (out.length >= 3) break;
    }
    return out;
  }

  function parseFollowups(md, serverFollowups) {
    var s = String(md == null ? "" : md);
    var items = [];
    if (Array.isArray(serverFollowups) && serverFollowups.length) {
      items = cleanFollowupItems(serverFollowups);
    }
    if (!items.length) {
      var re = /@@\s*FOLLOWUP:\s*([\s\S]*?)(?:@@|$)/gi, m, last = null;
      while ((m = re.exec(s)) !== null) {
        if (m[1] && m[1].trim()) last = m[1];
      }
      if (last) {
        items = cleanFollowupItems(last.split(/\r?\n/)[0].split("|"));
      }
    }
    return { text: stripFollowups(s), followups: items };
  }

  function arrowIconSVG() {
    return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>';
  }

  function renderFollowupsHTML(followups, opts) {
    var list = cleanFollowupItems(Array.isArray(followups) ? followups : []);
    if (!list.length) return "";
    var topic = opts && opts.topic ? String(opts.topic).trim() : "";
    var active = !!(opts && opts.active);
    var h = '<div class="maik-proof-fu" role="region" aria-label="Follow-up questions">' +
      '<div class="maik-proof-fu-lbl">Follow-up questions</div>' +
      '<div class="maik-proof-fu-list">';
    for (var i = 0; i < list.length; i++) {
      var q = list[i];
      h += '<button type="button" class="maik-proof-fu-btn" data-maik-q="' + escH(q) + '" data-maik-proof-fu="1"' +
        (topic ? ' data-maik-fu-topic="' + escH(topic) + '"' : '') +
        (active ? ' data-maik-fu-active="1"' : '') + '>' +
        '<span class="maik-proof-fu-tx">' + escH(q) + '</span>' +
        '<span class="maik-proof-fu-ic" aria-hidden="true">' + arrowIconSVG() + '</span>' +
      '</button>';
    }
    return h + '</div></div>';
  }

  function classifySectionHeading(rawHeading) {
    var clean = String(rawHeading || "").replace(/^\s*#{1,6}\s+/, "").replace(/\*\*|__|\x60/g, "").replace(/:\s*$/, "").trim();
    if (/^(?:danger\s+signs?|red\s+flags?)$/i.test(clean)) return { kind: "danger", title: "Danger signs" };
    if (/^not\s+in\s+our\s+(?:sources|references)$/i.test(clean)) return { kind: "general", title: "Not in our references" };
    if (/^(?:direct\s+)?answer$/i.test(clean)) return { kind: "answer", title: "Answer" };
    if (/^check\s+first$/i.test(clean)) return { kind: "check", title: "Check first" };
    if (/^(?:(?:next|management)\s+)?steps$/i.test(clean)) return { kind: "steps", title: "Steps" };
    if (/^(?:do\s+not(?:\s+do)?|avoid)$/i.test(clean)) return { kind: "donot", title: "Do not" };
    return { kind: "other", title: clean };
  }

  function isBlankOrNoneDanger(bodyMd) {
    var t = String(bodyMd || "").replace(/^[\s\-*•]+/gm, "").replace(/[*_\x60]/g, "").trim().toLowerCase();
    return !t || /^(?:none(?:\s+(?:identified|reported|present|expected|applicable))?|no\s+(?:immediate\s+)?(?:danger\s+signs|red\s+flags)(?:\s+(?:identified|present))?|n\/a|not\s+applicable)\.?$/.test(t);
  }

  function parseClinicalStructure(md, opts) {
    var raw = String(md == null ? "" : md).replace(/\r/g, "");
    var lines = raw.split("\n");
    var inFence = false;
    var assumed = "";
    var introLines = [];
    var sections = [];
    var cur = null;

    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      var tr = ln.trim();
      if (/^\x60\x60\x60/.test(tr)) {
        inFence = !inFence;
        if (cur) cur.lines.push(ln); else introLines.push(ln);
        continue;
      }
      if (!inFence) {
        var am = tr.match(/^(?:\*\*|__)?Assumed:(?:\*\*|__)?\s*(.+?)\s*$/i);
        if (am && am[1]) {
          var aVal = am[1].replace(/^(?:\*\*|__)+|(?:\*\*|__)+$/g, "").trim();
          if (aVal && !assumed) assumed = aVal;
          continue;
        }
        if (/^\**From MaiK's own knowledge\b.*:\**$/.test(tr)) {   // offline part the Knowledge Base does not cover: its own sheet, label kept
          if (cur) sections.push(cur);
          cur = { kind: "other", title: "From MaiK's own knowledge", lines: ["Not in the StewardMD Knowledge Base.", ""] };
          continue;
        }
        var hm = ln.match(/^\s*#{1,6}\s+(.+?)\s*$/);
        if (hm) {
          if (cur) sections.push(cur);
          var cls = classifySectionHeading(hm[1]);
          cur = { kind: cls.kind, title: cls.title, lines: [] };
          continue;
        }
      }
      if (cur) cur.lines.push(ln); else introLines.push(ln);
    }
    if (cur) sections.push(cur);

    var cleanSections = [];
    var hasClinical = false;
    for (var s = 0; s < sections.length; s++) {
      var sec = sections[s];
      var bodyMd = sec.lines.join("\n").trim();
      if (!bodyMd) continue;
      if (sec.kind === "danger" && isBlankOrNoneDanger(bodyMd)) continue;
      hasClinical = true;   // every heading is a sheet (owner 2026-12-17: "any answer should be like this")
      cleanSections.push({ kind: sec.kind, title: sec.title, md: bodyMd });
    }

    // Job L point 3 (cite2 answers only, opts.dangerFirst): Danger signs leads the
    // sections, before Answer, whatever order the model emitted.
    if (opts && opts.dangerFirst) {
      for (var di = 0; di < cleanSections.length; di++) {
        if (cleanSections[di].kind === "danger" && di > 0) {
          cleanSections.unshift(cleanSections.splice(di, 1)[0]);
          break;
        }
      }
      // Job M point 2: the general-knowledge section always shows last.
      for (var gi = 0; gi < cleanSections.length - 1; gi++) {
        if (cleanSections[gi].kind === "general") {
          cleanSections.push(cleanSections.splice(gi, 1)[0]);
          gi--;
        }
      }
    }

    var introMd = introLines.join("\n").trim();
    // Points before the first heading get a sheet too; the opening paragraph stays above it. Small talk and short answers stay plain.
    var open = /^([^\n]+)\n+([\s\S]+)$/.exec(introMd), listFirst = /^\s*(?:[-*\u2022]|\d+[.)])\s/.test(introMd), rest = listFirst ? introMd : open ? open[2] : "";
    if ((rest.match(/^\s*(?:[-*\u2022]|\d+[.)])\s+\S/gm) || []).length >= 2) {
      cleanSections.unshift({ kind: "other", title: "Key points", md: rest.trim() });
      introMd = listFirst ? "" : open[1];
      hasClinical = true;
    }
    return {
      hasStructure: hasClinical || !!assumed,
      hasClinicalSections: hasClinical,
      assumed: assumed,
      introMd: introMd,
      sections: cleanSections
    };
  }

  function sectionIconSVG(kind) {
    if (kind === "danger") {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
    }
    if (kind === "answer") {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
    }
    if (kind === "check") {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>';
    }
    if (kind === "steps") {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>';
    }
    if (kind === "donot") {
      return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>';
  }

  function renderStructuredHTML(md, renderMdFn, opts) {
    var fn = typeof renderMdFn === "function" ? renderMdFn : function (x) { return "<p>" + escH(x) + "</p>"; };
    var parsed = parseClinicalStructure(md, opts);
    if (!parsed.hasStructure) return fn(md);

    var out = [];
    if (parsed.assumed) {
      out.push(
        '<div class="maik-proof-assumed">' +
          '<span class="maik-proof-assumed-k">Assumed:</span> ' +
          '<span class="maik-proof-assumed-v">' + escH(parsed.assumed) + '</span>' +
        '</div>'
      );
    }

    if (!parsed.hasClinicalSections) {
      var proseParts = [];
      if (parsed.introMd) proseParts.push(parsed.introMd);
      for (var i = 0; i < parsed.sections.length; i++) {
        proseParts.push("### " + parsed.sections[i].title + "\n" + parsed.sections[i].md);
      }
      var restMd = proseParts.join("\n\n");
      if (restMd) out.push(fn(restMd));
      return out.join("");
    }

    if (parsed.introMd) {
      out.push('<div class="maik-proof-intro">' + fn(parsed.introMd) + '</div>');
    }
    out.push('<div class="maik-secs">');
    for (var j = 0; j < parsed.sections.length; j++) {
      var sec = parsed.sections[j];
      out.push(
        '<section class="maik-sec maik-sec--' + escH(sec.kind) + '">' +
          '<div class="maik-sec-hd">' +
            '<span class="maik-sec-ic">' + sectionIconSVG(sec.kind) + '</span>' +
            '<span class="maik-sec-title">' + escH(sec.title) + '</span>' +
          '</div>' +
          '<div class="maik-sec-body">' + (sec.kind === "general" ? '<p class="maik-sec-note">From general knowledge. Check before use.</p>' : '') + fn(sec.md) + '</div>' +
        '</section>'
      );
    }
    out.push('</div>');
    return out.join("");
  }

  function updateCoverageBadge(bubbleEl) {
    if (!bubbleEl) return;
    var gradeEl = bubbleEl.querySelector(".maik-proof-grade");
    if (!gradeEl) return;
    var payload = readPayloadFromBubble(bubbleEl);
    if (!payload || !Array.isArray(payload.sentences) || !payload.sentences.length) return;
    var cov = computeCoverage(payload.sentences);
    if (!cov) return;
    gradeEl.className = "maik-proof-grade is-" + cov.level;
    gradeEl.setAttribute("aria-label", cov.text + ". Based on reference overlap only; verify clinically.");
    var tx = gradeEl.querySelector(".maik-proof-grade-tx");
    if (tx) tx.textContent = cov.text;
  }

  function bookIconSVG() {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>';
  }

  function renderSourcesControl(payload) {
    if (!payload) return "";
    var warnN = 0;
    if (Array.isArray(payload.sentences)) {
      for (var wi = 0; wi < payload.sentences.length; wi++) {
        var w = payload.sentences[wi];
        if (w && w.warn && !w.supported && w.status !== "conflict") warnN++;
      }
    }
    if ((!payload.sources || !payload.sources.length) && !warnN) return "";
    var n = payload.sources ? payload.sources.length : 0;
    var label = n
      ? n + " reference" + (n > 1 ? "s" : "") + " · View passages"
      : warnN + " without a reference · View passages";
    return '<div class="maik-src maik-proof-src">' +
      '<button type="button" class="maik-src-trigger" data-proof-open="1">' +
        bookIconSVG() +
        '<span class="maik-src-lbl">' + escH(label) + '</span>' +
        '<span class="maik-src-chev" aria-hidden="true">&#8250;</span>' +
      '</button>' +
      '<script type="application/json" class="maik-proof-data">' + safeJsonEmbed(payload) + '</script>' +
    '</div>';
  }

  function mergePayloadIntoBubble(bubbleEl, extraSents, extraSources) {
    if (!bubbleEl) return;
    var dataEl = bubbleEl.querySelector(".maik-proof-data");
    if (!dataEl) return;
    try {
      var cur = JSON.parse(dataEl.textContent || "{}");
      if (Array.isArray(extraSents) && extraSents.length) {
        cur.sentences = (cur.sentences || []).concat(extraSents);
      }
      if (Array.isArray(extraSources) && extraSources.length && (!cur.sources || !cur.sources.length)) {
        cur.sources = extraSources;
      }
      dataEl.textContent = safeJsonEmbed(cur);
    } catch (e) {}
  }

  // ── Source Sheet modal/bottom-sheet ──
  var _prevFocus = null;
  var _activeBubble = null;

  function sheetEls() {
    if (typeof document === "undefined") return null;
    var scrim = document.getElementById("maikProofScrim");
    var sheet = document.getElementById("maikProofSheet");
    if (scrim && sheet) return { scrim: scrim, sheet: sheet };

    scrim = document.createElement("div");
    scrim.id = "maikProofScrim";
    scrim.className = "maik-proof-scrim";
    scrim.hidden = true;

    sheet = document.createElement("div");
    sheet.id = "maikProofSheet";
    sheet.className = "maik-proof-sheet smd-books-keep";
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-labelledby", "maikProofTitle");
    sheet.hidden = true;
    sheet.innerHTML =
      '<div class="maik-proof-grab" aria-hidden="true"></div>' +
      '<div class="maik-proof-hd">' +
        '<div class="maik-proof-hd-tx">' +
          '<h2 id="maikProofTitle" class="maik-proof-title">References</h2>' +
          '<div id="maikProofMeta" class="maik-proof-meta"></div>' +
        '</div>' +
        '<button type="button" id="maikProofClose" class="maik-proof-close" aria-label="Close references">' +
          '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>' +
        '</button>' +
      '</div>' +
      '<div id="maikProofFocus" class="maik-proof-focus" hidden></div>' +
      '<div id="maikProofList" class="maik-proof-list"></div>';

    document.body.appendChild(scrim);
    document.body.appendChild(sheet);

    scrim.addEventListener("click", closeSheet);
    sheet.querySelector("#maikProofClose").addEventListener("click", closeSheet);
    sheet.addEventListener("click", function (ev) {
      var showAll = ev.target && ev.target.closest ? ev.target.closest("[data-proof-all]") : null;
      if (showAll && _activeBubble) {
        ev.preventDefault();
        openSheet(_activeBubble, null, null);
        return;
      }
      var ext = ev.target && ev.target.closest ? ev.target.closest("[data-proof-ext]") : null;
      if (ext) {
        var P = root.Capacitor && root.Capacitor.Plugins;
        if (P && P.Browser && P.Browser.open) {
          ev.preventDefault();
          openExternal(ext.getAttribute("data-proof-ext"));
        }
      }
    });
    return { scrim: scrim, sheet: sheet };
  }

  function isOpen() {
    if (typeof document === "undefined") return false;
    var s = document.getElementById("maikProofSheet");
    return !!(s && !s.hidden && s.classList.contains("on"));
  }

  function closeSheet() {
    if (typeof document === "undefined") return;
    var scrim = document.getElementById("maikProofScrim");
    var sheet = document.getElementById("maikProofSheet");
    if (!sheet) return;
    sheet.classList.remove("on");
    if (scrim) scrim.classList.remove("on");
    setTimeout(function () {
      if (!sheet.classList.contains("on")) {
        sheet.hidden = true;
        if (scrim) scrim.hidden = true;
      }
    }, 210);
    if (_prevFocus && _prevFocus.focus) {
      try { _prevFocus.focus(); } catch (e) {}
    }
    _prevFocus = null;
  }

  function readPayloadFromBubble(bubbleEl) {
    if (!bubbleEl) return null;
    var dataEl = bubbleEl.querySelector(".maik-proof-data");
    if (!dataEl) return null;
    try { return JSON.parse(dataEl.textContent || "{}"); } catch (e) { return null; }
  }

  function renderSheetContent(els, payload, focusSourceId, focusSentenceIdx) {
    var sents = (payload && Array.isArray(payload.sentences)) ? payload.sentences : [];
    var srcs = (payload && Array.isArray(payload.sources)) ? payload.sources : [];
    var focusSent = (focusSentenceIdx != null && sents[focusSentenceIdx]) ? sents[focusSentenceIdx] : null;

    var supCount = 0, countedTotal = 0;
    for (var i = 0; i < sents.length; i++) {
      if (sents[i] && sents[i].status === "general" && !sents[i].warn) continue;
      countedTotal++;
      if (sents[i] && sents[i].supported && !sents[i].safety) supCount++;
    }
    var isCite2 = !!(payload && payload.cite2);
    var metaText;
    if (isCite2) {
      metaText = srcs.length + " reference" + (srcs.length === 1 ? "" : "s");
      if (countedTotal > 0) metaText += ", " + supCount + " of " + countedTotal + " statement" + (countedTotal === 1 ? "" : "s") + " referenced";
    } else {
      metaText = srcs.length + " reference" + (srcs.length === 1 ? "" : "s");
      if (sents.length > 0) metaText += " · " + supCount + " of " + sents.length + " sentences matched";
    }
    var metaEl = els.sheet.querySelector("#maikProofMeta");
    metaEl.textContent = metaText;
    var existingCounts = els.sheet.querySelector(".maik-proof-counts");
    if (existingCounts && existingCounts.parentNode) existingCounts.parentNode.removeChild(existingCounts);
    if (isCite2 && payload && payload.strength && payload.strength.counts) {
      var cParts = [];
      for (var ck in payload.strength.counts) {
        if (!Object.prototype.hasOwnProperty.call(payload.strength.counts, ck)) continue;
        if (/\b(?:GRADE|proven)\b/i.test(ck)) continue;
        cParts.push(ck + ": " + payload.strength.counts[ck]);
      }
      if (cParts.length) {
        var cDiv = document.createElement("div");
        cDiv.className = "maik-proof-counts";
        cDiv.textContent = cParts.join(" · ");
        metaEl.parentNode.appendChild(cDiv);
      }
    }

    var focusEl = els.sheet.querySelector("#maikProofFocus");
    if (focusSent) {
      focusEl.hidden = false;
      focusEl.innerHTML =
        '<div class="maik-proof-focus-txt">' + escH(focusSent.text) + '</div>' +
        '<button type="button" class="maik-proof-all-btn" data-proof-all="1">Show all matches</button>';
    } else {
      focusEl.hidden = true;
      focusEl.innerHTML = "";
    }

    var supportedSents = [];
    for (var j = 0; j < sents.length; j++) if (sents[j] && sents[j].supported && !sents[j].safety) supportedSents.push(sents[j]);

    var listEl = els.sheet.querySelector("#maikProofList");

    // Job W: safety-flagged lines lead the sheet, each with its clashing line under it.
    var safetySents = [];
    for (var sf2 = 0; sf2 < sents.length; sf2++) {
      if (sents[sf2] && sents[sf2].safety && safetyText(sents[sf2])) safetySents.push(sents[sf2]);
    }
    var safetyHtml = "";
    if (safetySents.length) {
      var sItems = safetySents.map(function (x) {
        var clash = x.safety && x.safety.clashText ? String(x.safety.clashText) : "";
        return '<li class="maik-proof-nosrc-item maik-proof-safety-item">' +
          '<div>' + escH(x.text) + '</div>' +
          '<div class="maik-proof-safety-why">' + escH(safetyText(x)) + '</div>' +
          (clash ? '<div class="maik-proof-safety-clash">Clashes with: ' + escH(clash) + '</div>' : '') +
        '</li>';
      }).join("");
      safetyHtml = '<section class="maik-proof-nosrc maik-proof-safety" role="note" aria-label="Do not rely on these lines">' +
        '<div class="maik-proof-nosrc-hd">Do not rely on these lines</div>' +
        '<ul class="maik-proof-nosrc-list">' + sItems + '</ul></section>';
    }

    // Statements with a dose but no source after the owned-line lookup lead the sheet
    // (Job K step 3). The model's sentence is shown as written, never rewritten.
    var warnSents = [];
    for (var w = 0; w < sents.length; w++) {
      var ws = sents[w];
      if (ws && ws.warn && !ws.supported && ws.status !== "conflict" && !ws.safety) warnSents.push(ws);
    }
    var warnHtml = "";
    if (warnSents.length) {
      var wItems = warnSents.map(function (x) { return '<li class="maik-proof-nosrc-item">' + escH(x.text) + '</li>'; }).join("");
      warnHtml = '<section class="maik-proof-nosrc" role="note" aria-label="No reference found. Check before use.">' +
        '<div class="maik-proof-nosrc-hd">No reference found. Check before use.</div>' +
        '<ul class="maik-proof-nosrc-list">' + wItems + '</ul></section>';
    }
    var leadHtml = safetyHtml + warnHtml;

    if (!srcs.length) {
      listEl.innerHTML = leadHtml + '<div class="maik-proof-empty">No cited reference passages were attached to this answer.</div>';
      return;
    }

    var html = leadHtml ? [leadHtml] : [];
    for (var s = 0; s < srcs.length; s++) {
      var src = srcs[s];
      var isFocused = focusSourceId != null && Number(src.id) === Number(focusSourceId);
      var targetSents = focusSent ? [focusSent] : [];
      if (!focusSent) {
        for (var k = 0; k < supportedSents.length; k++) {
          if (supportedSents[k].sources && supportedSents[k].sources.indexOf(src.id) >= 0) {
            targetSents.push(supportedSents[k]);
          }
        }
        if (!targetSents.length) targetSents = supportedSents;
      }

      // Score passages by how many matching words they have so matched passages appear first
      var passages = (src.passages || []).slice().map(function (p, idx) {
        var keys = sharedTokenKeys(targetSents, p.text);
        var count = Object.keys(keys).length;
        return { p: p, keys: keys, count: count, idx: idx };
      }).sort(function (a, b) { return (b.count - a.count) || (a.idx - b.idx); });

      var pHtml = [];
      if (!passages.length) {
        pHtml.push('<div class="maik-proof-nopass">No direct passage excerpt available for this reference.</div>');
      } else {
        for (var pi = 0; pi < passages.length; pi++) {
          var item = passages[pi];
          var metaBits = [];
          var secLbl = formatSection(item.p.section);
          if (secLbl) metaBits.push(secLbl);
          if (item.p.page) metaBits.push(item.p.page);
          var hl = highlightPassageHTML(item.p.text, item.keys);
          pHtml.push(
            '<div class="maik-proof-pass' + (item.count === 0 ? ' is-dim' : '') + '">' +
              (metaBits.length ? '<div class="maik-proof-pass-meta">' + escH(metaBits.join(" · ")) + '</div>' : '') +
              '<p class="maik-proof-pass-txt">' + hl + '</p>' +
            '</div>'
          );
        }
      }

      var cardUrl = safeHttpUrl(src.url);
      var displayTitle = isCite2 ? cite2KbTitle(src.title, passages[0] && passages[0].p && passages[0].p.ref) : src.title;
      var subParts = [];
      if (src.site) subParts.push(String(src.site));
      if (src.year) subParts.push(String(src.year));
      var strengthLabel = (isCite2 && src.strength && src.strength !== displayTitle && !isGenericSourceTitle(src.strength) && !/\b(?:GRADE|proven)\b/i.test(src.strength))
        ? String(src.strength)
        : "";
      var badgeHtml = strengthLabel
        ? '<span class="maik-proof-badge">' + escH(strengthLabel) + '</span>'
        : '';
      var hdBody = (subParts.length || badgeHtml)
        ? '<div class="maik-proof-card-htx">' +
            '<span class="maik-proof-card-title">' + escH(displayTitle) + '</span>' +
            (subParts.length ? '<div class="maik-proof-card-sub">' + escH(subParts.join(" · ")) + '</div>' : '') +
            badgeHtml +
          '</div>'
        : '<span class="maik-proof-card-title">' + escH(displayTitle) + '</span>';
      var extLink = cardUrl
        ? '<a class="maik-proof-ext" href="' + escH(cardUrl) + '" target="_blank" rel="noopener noreferrer" data-proof-ext="' + escH(cardUrl) + '">' + (src.pmid ? "Open on PubMed" : "Open reference") + '</a>'
        : '';
      // Monograph refs shown as given (Job M point 1).
      var refsHtml = "";
      if (Array.isArray(src.refs) && src.refs.length) {
        var refItems = src.refs.map(function (r) {
          var rt = Array.isArray(r) ? String(r[0] || "") : String((r && r.title) || r || "");
          var ru = safeHttpUrl(Array.isArray(r) ? r[1] : (r && r.url));
          if (!rt && !ru) return "";
          return '<li>' + (ru ? '<a href="' + escH(ru) + '" target="_blank" rel="noopener noreferrer">' + escH(rt || "Reference") + '</a>' : escH(rt)) + '</li>';
        }).filter(Boolean).join("");
        if (refItems) refsHtml = '<ul class="maik-proof-refs">' + refItems + '</ul>';
      }

      // "Based on:" guideline sources of a picked protocol (Job Q point 2).
      // Our protocol summarises them; the passages above stay ours, not quotes.
      var basedOnHtml = "";
      if (Array.isArray(src.guidelines) && src.guidelines.length) {
        var bItems = src.guidelines.slice(0, 3).map(function (g) {
          var gu2 = safeHttpUrl(g.url);
          if (!/^https:\/\//i.test(gu2)) return "";
          var label = [g.org, g.title, g.year].filter(function (x) { return x && String(x).trim(); }).map(function (x) { return String(x); }).join(" · ");
          if (!label) return "";
          return '<li><a class="maik-proof-ext maik-proof-basedon-link" href="' + escH(gu2) + '" target="_blank" rel="noopener noreferrer" data-proof-ext="' + escH(gu2) + '">' + escH(label) + '</a></li>';
        }).filter(Boolean).join("");
        if (bItems) basedOnHtml = '<div class="maik-proof-basedon"><div class="maik-proof-basedon-hd">Based on:</div><ul>' + bItems + '</ul></div>';
      }

      html.push(
        '<section class="maik-proof-card' + (isFocused ? ' is-focus' : '') + '" data-proof-src-id="' + escH(src.id) + '">' +
          '<header class="maik-proof-card-hd">' +
            '<span class="maik-proof-num">' + escH(src.id) + '</span>' +
            hdBody +
          '</header>' +
          '<div class="maik-proof-passages">' + pHtml.join("") + '</div>' +
          basedOnHtml +
          refsHtml +
          extLink +
        '</section>'
      );
    }
    listEl.innerHTML = html.join("");

    if (focusSourceId != null) {
      var targetCard = listEl.querySelector('[data-proof-src-id="' + String(focusSourceId).replace(/[^0-9]/g, "") + '"]');
      if (targetCard) {
        setTimeout(function () {
          try { listEl.scrollTop = Math.max(0, targetCard.offsetTop - listEl.offsetTop - 12); } catch (e) {}
        }, 40);
      }
    } else {
      listEl.scrollTop = 0;
    }
  }

  function openSheet(bubbleEl, focusSourceId, focusSentenceIdx) {
    if (typeof document === "undefined") return false;
    var payload = readPayloadFromBubble(bubbleEl);
    if (!payload) return false;
    _activeBubble = bubbleEl;
    if (!isOpen()) _prevFocus = document.activeElement;
    var els = sheetEls();
    renderSheetContent(els, payload, focusSourceId, focusSentenceIdx);
    els.scrim.hidden = false;
    els.sheet.hidden = false;
    // Force layout before adding .on so CSS transition runs reliably
    void els.sheet.offsetHeight;
    els.scrim.classList.add("on");
    els.sheet.classList.add("on");
    try { els.sheet.querySelector("#maikProofClose").focus(); } catch (e) {}
    return true;
  }

  return {
    stripInlineCites: stripInlineCites,
    splitTextRanges: splitTextRanges,
    annotate: annotate,
    sharedTokenKeys: sharedTokenKeys,
    highlightPassageHTML: highlightPassageHTML,
    buildPayload: buildPayload,
    renderSourcesControl: renderSourcesControl,
    mergePayloadIntoBubble: mergePayloadIntoBubble,
    computeCoverage: computeCoverage,
    renderCoverageHTML: renderCoverageHTML,
    stripFollowups: stripFollowups,
    parseFollowups: parseFollowups,
    renderFollowupsHTML: renderFollowupsHTML,
    parseClinicalStructure: parseClinicalStructure,
    renderStructuredHTML: renderStructuredHTML,
    updateCoverageBadge: updateCoverageBadge,
    renderBestEvidenceHTML: renderBestEvidenceHTML,
    renderContradictionHTML: renderContradictionHTML,
    renderSafetyTopHTML: renderSafetyTopHTML,
    safetyText: safetyText,
    renderCitePendingHTML: renderCitePendingHTML,
    createCiteNodes: createCiteNodes,
    shouldRunCite2: shouldRunCite2,
    shouldApplyCite2Reply: shouldApplyCite2Reply,
    cite2KbTitle: cite2KbTitle,
    formatSection: formatSection,
    openSheet: openSheet,
    closeSheet: closeSheet,
    isOpen: isOpen
  };
});
