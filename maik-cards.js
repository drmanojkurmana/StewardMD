/* maik-cards.js - CARD ANSWERS for the offline assistant (owner 2026-12-16: "larger books make it hard to run rag plus model", "no bold or no point wise").
 * A question that names a disease and asks for nothing narrower is answered by laying out its checked card: headings, bold, bullets, source
 * names. The model does not run, so there is no heat and nothing is made up. Anything narrower ("when to start potassium", "in pregnancy",
 * "he is allergic to X") returns null and the model answers as before. Data: kb/cards/names.json + kb/cards/NN.json (medgemma-train
 * lookup/enc_pack.py). ES5. */
(function (root) {
  "use strict";
  var SECT = [
    ["treatment", /\b(?:treat(?:ment|ments|ed|ing)?|rx|tx|mx|mgmt|manage(?:ment|d)?|managing|therapy|therapies|regimen|antibiotics?|drugs?|medicines?|medications?)\b/g],
    ["differentials", /\b(?:differentials?|ddx?|dds)\b(?: diagnos[ei]s)?/g],
    ["diagnosis", /\b(?:diagnos(?:is|e|ed|tic|tics)|dx|investigations?|workup|work up|tests?|ix|labs?)\b/g],
    ["features", /\b(?:clinical (?:features|presentation|picture)|features?|symptoms?|signs?|presentation|presents?)\b/g],
    ["causes", /\b(?:causes?|a?etiology|risk factors?|caused)\b/g],
    ["red_flags", /\b(?:red flags?|danger signs?|warning signs?)\b/g],
    ["monitoring", /\b(?:monitor(?:ing)?|follow ?up)\b/g]
  ];
  var DETAIL = /\b(?:details?|detailed|depth|elaborate|essay|everything|full|complete|comprehensive|more)\b/g;
  var FILL = /\b(?:tell|me|about|it|its|this|that|them|these|what|whats|is|are|the|a|an|of|for|in|on|to|and|with|how|do|does|i|we|you|should|can|please|pls|give|show|explain|describe|overview|summary|now|then|ok|okay|so|write|note|notes|initial|first|line|best|latest|current|guidelines?|india|indian|adults?|patients?|cases?|approach|know|want|need)\b/g;
  var HEAD = { causes: "Causes", features: "Clinical features", diagnosis: "Diagnosis", differentials: "Differential diagnosis", treatment: "Treatment", red_flags: "Red flags", monitoring: "Monitoring" };
  var SHORT = ["features", "diagnosis", "treatment", "red_flags"], LONG = ["causes", "features", "diagnosis", "differentials", "treatment", "red_flags", "monitoring"];
  var _names = null, _shards = {};

  function norm(s) {
    return String(s || "").toLowerCase().replace(/['’]s?\b/g, "").replace(/\b(in|more|about|explain)(details?|depth|brief)\b/g, "$1 $2").replace(/\bdet(?:ials?|alis|aile?|als?)\b/g, "detail")
      .replace(/aem/g, "em").replace(/oed/g, "ed").replace(/haem/g, "hem").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
  }
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return 99;
    var p = [], i, j, c; for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) { c = [i]; for (j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
    return p[b.length];
  }
  /** {subject, sections[], detail}: what is asked about, and which parts. */
  function parse(q) {
    var s = norm(q), sections = [], detail = false;
    SECT.forEach(function (x) { var t = s.replace(x[1], " "); if (t !== s) { sections.push(x[0]); s = t; } });
    var d = s.replace(DETAIL, " "); if (d !== s) { detail = true; s = d; }
    return { subject: s.replace(FILL, " ").replace(/\s+/g, " ").trim(), sections: sections, detail: detail };
  }
  /** Card id for a subject, or null. The whole subject must be a disease name: a word left over means a narrower question. */
  function match(subject, names) {
    if (!subject || subject.length < 2) return null;
    if (names[subject]) return names[subject];
    var bare = subject.replace(/^(?:(?:acute|severe|chronic|mild|moderate) )+/, "");
    if (bare !== subject && names[bare]) return names[bare];
    for (var w = 0, more = [" fever", " disease", " infection", " syndrome"]; w < more.length; w++) if (names[bare + more[w]]) return names[bare + more[w]];   // "dengue"
    if (subject.length < 8) return null;
    // One or two letters wrong in a long name; two different cards equally near means no guess.
    var max = subject.length >= 12 ? 2 : 1, best = 99, id = null, tie = false, k, d;
    for (k in names) {
      if (k.charAt(0) !== subject.charAt(0) || Math.abs(k.length - subject.length) > max) continue;
      d = lev(k, subject, max);
      if (d < best) { best = d; id = names[k]; tie = false; } else if (d === best && names[k] !== id) tie = true;
    }
    return best <= max && !tie ? id : null;
  }
  function lead(t) {   // bold the key words a doctor scans for: up to the first verb, comma or bracket, never through a number range
    var m = /^([A-Z0-9][^:;,.()]{2,70}?)(?=\s*[:;,(]|\s+[—–-]\s| (?:due|from|with|for|in|is|are|was|were|may|if|to|of at|at|by|as|has|have|had|should|can|must|given|ranging|showed|requiring|started|caused|when|or|and|on)\b|$)/.exec(t);
    return m && m[1].split(" ").length <= 8 && !/^(?:In|For|If|The|With|When|After|As|On|At|A|An)\b/.test(t) ? "**" + m[1] + "**" + t.slice(m[1].length) : t;
  }
  var LINE = ["First line", "Second line", "If there is no response", "Supportive care", "Special situations"];
  function treat(list) {   // [[line, text], ...] in line order
    var out = "", last = -1;
    list.forEach(function (t) { if (t[0] !== last) { out += (last < 0 ? "" : "\n") + "**" + LINE[t[0]] + "**\n"; last = t[0]; } out += "- " + lead(t[1]) + "\n"; });
    return out.trim();
  }
  function compose(c, ask) {
    var want = ask.sections.length ? ask.sections : ask.detail ? LONG : SHORT, cap = ask.detail || ask.sections.length ? 12 : 5, out = [], src = [], seen = {};
    for (var i = 0; i < ask.sections.length; i++) if (!c[ask.sections[i]]) return null;   // the card does not hold what was asked: let the book and model try
    want = want.filter(function (k) { return c[k]; });
    if (!want.length) return null;
    out.push(ask.sections.length ? "**" + c.n + "**" : ask.detail ? c.s : (/^.*?[a-z)][.](?=\s[A-Z]|$)/.exec(c.s) || [c.s])[0]);
    (ask.sections.length ? want : ["s"].concat(want)).forEach(function (k) { ((c.src || {})[k] || []).forEach(function (s) { if (!seen[s]) { seen[s] = 1; src.push(s); } }); });
    want.forEach(function (k) { out.push("## " + HEAD[k] + "\n" + (k === "treatment" ? treat(c[k]) : c[k].slice(0, cap).map(function (x) { return "- " + lead(x); }).join("\n"))); });
    if (want.indexOf("treatment") < 0 && !ask.sections.length) out.push("No checked treatment is stored for this condition.");
    if (src.length) out.push("Sources: " + src.slice(0, 8).join(", ") + ".");
    return out.filter(Boolean).join("\n\n");
  }
  function getJSON(path) { return root.fetch(path).then(function (r) { if (!r.ok) throw new Error("cards " + r.status); return r.json(); }); }
  function names() { return _names ? Promise.resolve(_names) : getJSON("/kb/cards/names.json").then(function (j) { return (_names = j); }); }
  function card(id) {
    var h = 0, i; for (i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 64;
    var p = _shards[h] ? Promise.resolve(_shards[h]) : getJSON("/kb/cards/" + (h < 10 ? "0" : "") + h + ".json").then(function (j) { _shards = {}; return (_shards[h] = j); });   // one shard kept
    return p.then(function (j) { return j[id] || null; });
  }
  /** {text, id, name} or null. history = [{q}] oldest first; a question with no subject of its own is about the last disease named.
   *  continues(q, earlier) says whether an unmatched earlier question ("duration?") was itself a follow-up, so it is looked past. */
  function answer(question, history, continues) {
    var ask = parse(question);
    return names().then(function (N) {
      var id = match(ask.subject, N), h = history || [], i, p;
      if (!id && ask.subject) return null;
      for (i = h.length - 1; !id && i >= 0; i--) { p = parse(h[i] && h[i].q); if (p.subject) { id = match(p.subject, N); if (!id && !(continues && continues(h[i].q, h.slice(0, i)))) return null; } }
      return id ? card(id).then(function (rec) { var t = rec && compose(rec, ask); return t ? { text: t, id: id, name: rec.n } : null; }) : null;
    }).catch(function () { return null; });   // no card data on this phone: the model answers
  }
  var API = { answer: answer, parse: parse, match: match, compose: compose, norm: norm };
  root.SMD_MAIK_CARDS = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
