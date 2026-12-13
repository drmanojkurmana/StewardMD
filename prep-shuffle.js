/* PrepNucleus option shuffle: answer options are permuted per question at render time. ES5.
 *
 * Owner-approved audit P1 fix (2026-12-12, brief p1shuffle): in the bank the correct answer sat at
 * option A in about 44% of items because the stored order was never shuffled, so position alone
 * leaked the key. This module clones an item with its options permuted by a seeded shuffle and
 * every index-keyed field remapped (correct index a, per-option reasons r, letter-keyed x.others
 * and friends, and letter references inside explanation text). The stored item is never mutated.
 *
 * Stability: the seed is (attempt seed, question id), so one attempt always shows one order for a
 * question (re-renders and a resumed saved session included) and a new attempt gets a new order.
 *
 * Never shuffled: options whose meaning depends on their position (see isPinnedText) stay pinned
 * at the end in their original relative order ("All of the above" and kin), and a question whose
 * options form an ordinal sequence (1, 2, 3, 4 or 10 mg, 20 mg, ... or I, II, III) keeps its order.
 *
 * Flag smd_prep_shuffle, default ON (owner-approved P1 fix, brief exception to the default-off
 * rule): "0" in localStorage or ?shuffle=0 turns it off, "1" or ?shuffle=1 forces it on.
 * window.PREP_SHUFFLE. Pure helpers load under node for tests (same pattern as prep-expfmt.js).
 */
(function (G) {
  "use strict";

  var LTRS = "ABCDEFGHIJ";
  function enabled() {
    try {
      var gt = typeof globalThis !== "undefined" ? globalThis : null;
      var loc = (G && G.location) || (gt && gt.location) || null;
      var store = (G && G.localStorage) || (gt && gt.localStorage) || null;
      var q = (loc && loc.search || "").match(/[?&]shuffle=([^&]+)/);
      if (q) return q[1] === "1" || q[1] === "on" || q[1] === "true";
      return !(store && store.getItem("smd_prep_shuffle") === "0");
    } catch (e) { return true; }
  }

  /* ---- seeded rng (hash of the string seed, then mulberry32) ---- */
  function hashStr(s) {
    s = String(s == null ? "" : s);
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    var a = hashStr(seed) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---- position-dependent options ---- */
  function norm(o) {
    return String(o == null ? "" : o).toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
  }
  /* "All of the above" style: the meaning points at the other options, so it must stay last.
     Also "both/neither ... of the above/these", bare "all/none of these", and letter pairing. */
  function isPinnedText(o) {
    var t = norm(o);
    if (!t) return false;
    if (/^(all|none|both|neither|either) of (the )?(above|these|them|options|choices)$/.test(t)) return true;
    if (/^(all|none|both|neither) of\b/.test(t) && /\b(above|these|them)\b/.test(t)) return true;
    if (/^(all|none) the above$/.test(t) || t === "both of the above" || t === "neither of the above") return true;
    if (/^[a-j]( and | & | \+ |, |\/)[a-j]( and [a-j])?( only)?$/.test(t)) return true;
    if (/^(both|neither|either) [a-j]\b/.test(t)) return true;
    return false;
  }
  function numVal(t) {
    var m = /^(\d+(?:\.\d+)?)(?:\s*[a-z%]*)$/.exec(t);
    return m ? parseFloat(m[1]) : null;
  }
  var ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
  var WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  function ordVal(t) {
    var v = numVal(t);
    if (v != null) return v;
    if (ROMAN[t] != null) return ROMAN[t];
    if (WORDNUM[t] != null) return WORDNUM[t];
    var m = /^(\d+)(st|nd|rd|th)$/.exec(t);
    return m ? +m[1] : null;
  }
  /* Every option reads as a step in one increasing (or decreasing) numeric sequence, following the
     printed labels (1..n in order) or a bare letter sequence (A, B, C, D as the option text).
     Shuffling would destroy the sequence the stem refers to, so the item keeps its order. */
  function isOrdinalSet(opts) {
    if (!opts || opts.length < 3) return false;
    var ts = opts.map(norm), i, vs = [];
    for (i = 0; i < ts.length; i++) { vs.push(ordVal(ts[i])); if (vs[i] == null) break; }
    if (i === ts.length) {
      var inc = true, dec = true;
      for (i = 1; i < vs.length; i++) { if (!(vs[i] > vs[i - 1])) inc = false; if (!(vs[i] < vs[i - 1])) dec = false; }
      if (inc || dec) return true;
    }
    var letters = true;
    for (i = 0; i < ts.length; i++) if (ts[i] !== LTRS.charAt(i).toLowerCase()) { letters = false; break; }
    return letters;
  }
  /* A letter-combination option ("A and B only") refers to the printed positions, so the whole
     question keeps its order instead of only pinning that one option. */
  function hasLetterCombo(opts) {
    for (var i = 0; i < (opts || []).length; i++) if (/^[a-j](\s*(and|&|\+|,|\/)\s*[a-j])+\s*(only)?\.?$/i.test(String(opts[i]).replace(/\s+/g, " ").replace(/^\s+|\s+$/g, ""))) return true;
    return false;
  }

  /* ---- explanation letter references ---- */
  /* remapExp(text, perm): perm is new index -> old index. Only clear letter references move:
     a keyword-led run ("option B", "Ans. (A)", "answers A and C") and a standalone parenthesised
     or bracketed letter ("(C)"). Bare letters never move: "vitamin A" and "hepatitis B" stay. */
  function remapExp(text, perm) {
    if (typeof text !== "string" || !text || !perm || perm.length < 2) return text;
    var inv = [];
    perm.forEach(function (old, k) { inv[old] = k; });
    function letter(old) {
      var at = inv[old], ch = at != null ? LTRS.charAt(at) : "";
      return ch || LTRS.charAt(old);
    }
    function run(s) {
      return s.replace(/[A-J](?![a-z])/g, function (m) { return letter(m.charCodeAt(0) - 65); });
    }
    var RX = /(\b(?:options?|opt\.?|ans\w*\.?|answer)[\s:\-]*\(?\s*)([A-J](?:\s*(?:,|\/|&|\band\b)\s*\(?\s*[A-J](?![a-z])\s*\)?)*)(?![a-z])|\((\s*)([A-J])(\s*)\)|\[(\s*)([A-J])(\s*)\]/gi;
    return text.replace(RX, function (m, pre, grp, psp, pl, psp2, bsp, bl, bsp2) {
      if (pre) return pre + run(grp);
      if (pl) { var oi = pl.charCodeAt(0) - 65; return oi < perm.length ? "(" + psp + letter(oi) + psp2 + ")" : m; }
      if (bl) { var bi = bl.charCodeAt(0) - 65; return bi < perm.length ? "[" + bsp + letter(bi) + bsp2 + "]" : m; }
      return m;
    });
  }

  /* ---- permutation ---- */
  /* permFor(item, seedKey) -> new index -> old index. Pinned options keep their relative order at
     the end; movable options are Fisher-Yates shuffled with the seeded rng. An identity draw is
     turned into a one-swap so a visible shuffle always visibly moves something when it can. */
  function permFor(item, seedKey) {
    var opts = item && item.o;
    if (!opts || opts.length < 2) return null;
    var n = opts.length, i, id = [];
    for (i = 0; i < n; i++) id.push(i);
    if (isOrdinalSet(opts) || hasLetterCombo(opts)) return id;
    var movable = [], pinned = [];
    for (i = 0; i < n; i++) (isPinnedText(opts[i]) ? pinned : movable).push(i);
    if (movable.length < 2) return id;
    var rnd = rng(String(seedKey == null ? "" : seedKey) + "|" + (item.id != null ? item.id : item.q));
    var sh = movable.slice();
    for (i = sh.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1)), t = sh[i]; sh[i] = sh[j]; sh[j] = t;
    }
    var ident = true;
    for (i = 0; i < sh.length; i++) if (sh[i] !== movable[i]) { ident = false; break; }
    if (ident && sh.length >= 2) { var t2 = sh[0]; sh[0] = sh[1]; sh[1] = t2; }
    return sh.concat(pinned);
  }
  function isIdentity(p) {
    for (var i = 0; i < p.length; i++) if (p[i] !== i) return false;
    return true;
  }
  /* Remap a letter-keyed map ({A: ..., B: ...}) or an index array to the shuffled order. */
  function remapKeyed(v, perm) {
    if (Array.isArray(v)) return perm.map(function (old) { return v[old]; });
    if (v && typeof v === "object") {
      var out = {}, k;
      for (k in v) {
        if (!Object.prototype.hasOwnProperty.call(v, k)) continue;
        var m = /^([A-Ja-j])$/.exec(k);
        if (m) {
          var old = m[1].toUpperCase().charCodeAt(0) - 65, at = perm.indexOf(old);
          if (at >= 0) out[m[1] === m[1].toLowerCase() ? LTRS.charAt(at).toLowerCase() : LTRS.charAt(at)] = v[k];
          else out[k] = v[k];
        } else out[k] = v[k];
      }
      return out;
    }
    return v;
  }
  function remapStrs(v, perm) {
    if (typeof v === "string") return remapExp(v, perm);
    if (Array.isArray(v)) return v.map(function (x) { return typeof x === "string" ? remapExp(x, perm) : x; });
    return v;
  }

  /* shuffleItem(item, seedKey) -> a clone with permuted options, or the item itself when nothing
     may move. Fields keyed by option position follow the options: a, r, others, optionNotes,
     opt_notes, and the letter-keyed parts of x (others/other, why_wrong/whyWrong). Explanation
     letter references in exp, x.key and x.notes are rewritten. _o0/_a0 keep the stored order and
     _shuf the permutation (new index -> old index), for callers that must report the stored index. */
  function shuffleItem(item, seedKey) {
    if (!item || !item.o || item.o.length < 2 || item._gone || item._shuf) return item;
    var perm = permFor(item, seedKey);
    if (!perm || isIdentity(perm)) return item;
    var c = {}, k;
    for (k in item) if (Object.prototype.hasOwnProperty.call(item, k)) c[k] = item[k];
    c.o = perm.map(function (old) { return item.o[old]; });
    if (typeof item.a === "number" && item.a >= 0) c.a = perm.indexOf(item.a);
    c._o0 = item.o.slice(); c._a0 = item.a; c._shuf = perm.slice();
    if (item.r != null) c.r = Array.isArray(item.r) ? remapStrs(remapKeyed(item.r, perm), perm) : remapKeyed(item.r, perm);
    if (item.others != null && !Array.isArray(item.others)) c.others = remapKeyed(item.others, perm);
    if (Array.isArray(item.optionNotes)) c.optionNotes = remapKeyed(item.optionNotes, perm);
    if (Array.isArray(item.opt_notes)) c.opt_notes = remapKeyed(item.opt_notes, perm);
    if (typeof item.exp === "string") c.exp = remapExp(item.exp, perm);
    if (item.x && typeof item.x === "object") {
      var x = {}, xk;
      for (xk in item.x) if (Object.prototype.hasOwnProperty.call(item.x, xk)) x[xk] = item.x[xk];
      ["others", "other", "why_wrong", "whyWrong"].forEach(function (f) {
        if (x[f] != null) x[f] = Array.isArray(x[f]) ? remapKeyed(x[f], perm) : remapKeyed(x[f], perm);
      });
      ["key", "ky", "notes", "pearl"].forEach(function (f) {
        if (typeof x[f] === "string") x[f] = remapExp(x[f], perm);
      });
      c.x = x;
    }
    return c;
  }
  function shuffleItems(items, seedKey) {
    return (items || []).map(function (it) { return shuffleItem(it, seedKey); });
  }
  /* KardiQ X quiz questions ({stem, options, correctIndex, explanation, ...}) use different field
     names from bank items. shuffleQuizQuestion maps one onto the bank shape, shuffles, and maps
     back, so the pinned-last, ordinal-set and letter-reference rules are shared. The stored
     question is never mutated; a question that may not move (or is broken) passes through. */
  function shuffleQuizQuestion(q, seedKey) {
    if (!q || !Array.isArray(q.options) || q.options.length < 2) return q;
    if (typeof q.correctIndex !== "number" || q.correctIndex < 0 || q.correctIndex >= q.options.length) return q;
    var it = { id: q.id != null ? q.id : q.stem, q: q.stem, o: q.options, a: q.correctIndex, exp: q.explanation };
    var c = shuffleItem(it, seedKey);
    if (c === it) return q;
    var out = {}, k;
    for (k in q) if (Object.prototype.hasOwnProperty.call(q, k)) out[k] = q[k];
    out.options = c.o;
    out.correctIndex = c.a;
    if (typeof q.explanation === "string") out.explanation = c.exp;
    return out;
  }
  function shuffleQuizQuestions(list, seedKey) {
    return (list || []).map(function (q) { return shuffleQuizQuestion(q, seedKey); });
  }
  /* unmapIndex(item, shownIndex): the stored-order index behind a shown index (for stats and
     Arena submits, which speak stored indices). The shown index itself when never shuffled. */
  function unmapIndex(item, shown) {
    if (!item || !item._shuf || shown == null || shown < 0) return shown;
    var old = item._shuf[shown];
    return old == null ? shown : old;
  }
  /* mapIndex(item, stored): the shown index behind a stored-order index (the inverse of
     unmapIndex; for saved answers and server keys). The stored index itself when never shuffled. */
  function mapIndex(item, stored) {
    if (!item || !item._shuf || stored == null || stored < 0) return stored;
    var at = item._shuf.indexOf(stored);
    return at >= 0 ? at : stored;
  }

  var PURE = { enabled: enabled, hashStr: hashStr, isPinnedText: isPinnedText, isOrdinalSet: isOrdinalSet,
    hasLetterCombo: hasLetterCombo, permFor: permFor, remapExp: remapExp, shuffleItem: shuffleItem,
    shuffleItems: shuffleItems, unmapIndex: unmapIndex, mapIndex: mapIndex,
    shuffleQuizQuestion: shuffleQuizQuestion, shuffleQuizQuestions: shuffleQuizQuestions };
  if (typeof module !== "undefined" && module.exports && !(G && G.document)) { module.exports = PURE; return; }
  G.PREP_SHUFFLE = PURE;
})(typeof window !== "undefined" ? window : this);
