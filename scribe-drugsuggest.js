/* StewardMD - MaiK Scribe: suggest brand names for a word that sounds like a medicine but is not one we know.
 * ---------------------------------------------------------------------------
 * Suggest ONLY. Nothing is replaced until the doctor taps a name: about 1 suggestion in 3 has no right answer in it.
 * Names come from the drug database already downloaded to this phone (offline-db.js). Nothing leaves the phone.
 * A word is looked at only when it is not ordinary English, not a known medicine, and the text around it is prescribing.
 *
 * suspects(text, isKnown) -> [{ word, index, forms, strengths }]
 * rank(word, rows)        -> up to 3 names. rows: { name, n: brands with this name, st: same strength, fm: same form, generic }
 * suggest(text, opts)     -> Promise<[{ from, index, options: [name] }]>, opts: { isKnown, lookup(firstLetters, suspect) -> Promise<rows> }
 */
(function (root) {
  "use strict";
  var FORMS = { tablet: "tab", tab: "tab", tablets: "tab", capsule: "cap", cap: "cap", capsules: "cap", syrup: "syr", suspension: "sus", injection: "inj", inj: "inj", cream: "cre", gel: "gel", ointment: "oin", drop: "dro", drops: "dro" };
  var CONTEXT = /\b(take|start|stop|on|mg|daily|twice|once|medicine)\b/;
  var LIMIT = 0.7, SPOKEN = 1, STRENGTH = 0.2, FORM = 0.05, COMMON = 0.2, GENERIC = 0.2;

  function key(s) { return String(s == null ? "" : s).toLowerCase().replace(/[^a-z]/g, ""); }
  // Spellings that sound alike in Indian English share one key; vowels after the first letter count as one.
  var SAME = [["ph", "f"], ["ck", "k"], ["sch", "s"], ["sh", "s"], ["ch", "k"], ["th", "t"], ["dh", "d"], ["bh", "b"], ["gh", "g"], ["kh", "k"], ["x", "ks"], ["qu", "k"], ["q", "k"], ["z", "s"], ["j", "g"], ["w", "v"], ["y", "i"]];
  function sound(w) {
    w = key(w);
    for (var i = 0; i < SAME.length; i++) w = w.split(SAME[i][0]).join(SAME[i][1]);
    w = w.replace(/c(?=[ei])/g, "s").replace(/c/g, "k").replace(/(.)\1+/g, "$1");
    return w ? w.charAt(0) + w.slice(1).replace(/[aeiou]+/g, "a") : w;
  }
  // Every first letter a name with this sound can be written with.
  var LETTERS = { f: "fp", k: "kcqx", s: "szc", g: "gj", v: "vw", i: "iy" };
  function firstLetters(w) { var c = sound(w).charAt(0); return LETTERS[c] || c; }

  function distance(a, b) {
    var p = [], i, j, q;
    for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) {
      q = [i];
      for (j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      p = q;
    }
    return p[b.length];
  }
  function pairs(s) { var o = {}, n = 0; for (var i = 0; i < s.length - 1; i++) { var x = s.substr(i, 2); if (!o[x]) { o[x] = 1; n++; } } return { set: o, n: n }; }

  function suspects(text, isKnown) {
    var t = String(text == null ? "" : text), re = /[A-Za-z][A-Za-z'-]*/g, m, out = [];
    while ((m = re.exec(t))) {
      var k = key(m[0]), end = m.index + m[0].length;
      // "sugar-free", "non-tender": ordinary when every part is.
      if (k.length < 4 || isKnown(k) || (m[0].indexOf("-") > 0 && m[0].split("-").every(function (x) { return key(x).length < 4 || isKnown(key(x)); }))) continue;
      var near = t.slice(Math.max(0, m.index - 25), m.index).toLowerCase() + " | " + t.slice(end, end + 30).toLowerCase(), forms = {}, any = false;
      (near.match(/[a-z]+/g) || []).forEach(function (w) { if (FORMS.hasOwnProperty(w)) { forms[FORMS[w]] = 1; any = true; } });
      var strengths = t.slice(end, end + 14).match(/\d+(?:\.\d+)?/g) || [];
      if (any || strengths.length || CONTEXT.test(near)) out.push({ word: m[0], index: m.index, forms: Object.keys(forms), strengths: strengths });
    }
    return out;
  }

  function rank(word, rows) {
    var k = key(word), s = sound(k), q = pairs(s), need = Math.max(1, Math.floor(q.n / 4)), out = [];
    (rows || []).forEach(function (r) {
      var c = key(r.name), b = sound(c), both = 0, x;
      if (c.length < 4 || Math.abs(b.length - s.length) > 3) return;
      var h = pairs(b).set; for (x in q.set) if (h[x]) both++;
      if (both < need) return;
      var d = distance(k, c) / Math.max(k.length, c.length); if (d > 0.6) return;
      var near = d + SPOKEN * distance(s, b) / Math.max(s.length, b.length) - (r.st ? STRENGTH : 0) - (r.generic ? GENERIC : 0);
      out.push({ name: r.name, key: c, near: near, score: near - (r.fm ? FORM : 0) - COMMON * Math.min(Math.log(1 + (r.n || 0)) / Math.LN2, 6) / 6 });
    });
    out.sort(function (a, b) { return a.score - b.score; });
    if (!out.length || out[0].near > LIMIT) return [];
    return out.slice(0, 3).map(function (r) { return r.name; });
  }

  function suggest(text, opts) {
    var seen = {}, list = suspects(text, opts.isKnown).filter(function (s) { var k = key(s.word); if (seen[k]) return false; seen[k] = 1; return true; });
    return list.reduce(function (p, s) {
      return p.then(function (out) {
        return opts.lookup(firstLetters(s.word), s).then(function (rows) {
          var o = rank(s.word, rows);
          // A word that is itself a brand was most likely heard right: asking about it is mostly noise.
          if (o.length && key(o[0]) !== key(s.word)) out.push({ from: s.word, index: s.index, options: o });
          return out;
        });
      });
    }, Promise.resolve([]));
  }

  // One read of the phone's drug database per word: brands grouped by first word, for the letters this sound can start with.
  function lookupQuery(letters, suspect) {
    var like = [], where = [], len = key(suspect.word).length;
    function any(col, list) { if (!list.length) return "0"; return "MAX(" + list.map(function (v) { like.push("%" + v + "%"); return col + " LIKE ?"; }).join(" OR ") + ")"; }
    var st = any("brand", (suspect.strengths || []).slice(0, 4)), fm = any("form", (suspect.forms || []).slice(0, 4));
    var vals = String(letters).split("").map(function (c) { where.push("brand LIKE ?"); return c + "%"; });
    return { sql: "SELECT substr(brand,1,instr(brand||' ',' ')-1) AS w, COUNT(*) AS n, " + st + " AS st, " + fm + " AS fm FROM drugs WHERE " + where.join(" OR ") + " GROUP BY lower(w) HAVING length(w) BETWEEN ? AND ?", vals: like.concat(vals, [Math.max(4, len - 3), len + 4]) };
  }
  // "Telwake-CT" and "Telwake" are one name.
  function rowsFrom(raw, isGeneric) {
    var by = {}, out = [];
    (raw || []).forEach(function (r) {
      var m = /^[A-Za-z]{4,}/.exec(String(r.w || "")); if (!m) return;
      var k = key(m[0]), e = by[k]; if (!e) { e = by[k] = { name: m[0], n: 0, st: false, fm: false, generic: !!isGeneric(k) }; out.push(e); }
      e.n += +r.n || 0; if (+r.st) e.st = true; if (+r.fm) e.fm = true;
    });
    return out;
  }

  var API = { lookupQuery: lookupQuery, rowsFrom: rowsFrom, suggest: suggest, suspects: suspects, rank: rank, sound: sound, firstLetters: firstLetters, key: key };
  if (root) root.SMD_SCRIBEDRUGSUGGEST = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : null);
