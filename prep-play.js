/* PrepNucleus play (owner 2026-10-30): swipe feed, spot diagnosis of the day, boss battles, voice mode, focus room,
   wrapped, seasons, mnemonic lab, earned streak freezes and quick fire. window.PREP_PLAY. ES5.
   Loaded by prep-loader.js after prep.js (optional: without it nothing changes); draws through PREP._host. prep.js
   forwards every data-act starting "v-" here, asks back() first, calls homeHtml() for the Play section, mnHtml(it)
   under an explained question, noteAnswer() from record() and leave() on close. Flag smd_prep_play, default ON
   (localStorage "0" or ?play=0: PREP_PLAY stays undefined).

   Honest by rule (vault/decisions/Decisions.md 2026-10-06 "every line true"): live counts, boards and seasons come
   from the server (functions/api/prep/play) and show nothing when there is nothing real; no fake urgency, no paid
   streaks. Store (smd_prep_v1): hr[0..23] answers by hour; wm["YYYY-MM"][subject] answers this month; frz = { bank,
   used: [day], earned: day }; boss[subject] = { won, best, tries }; spot = { day, ok, ms }, spoth[day] = 1|0;
   fxm["YYYY-MM"] = focus minutes. Pure helpers load under node for tests. */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);
  var FREEZE_MAX = 2, FREEZE_EXTRA = 50, BOSS_N = 20, BOSS_LIVES = 3, SPOT_MS = 10000, FEED_BATCH = 24;
  var L = ["A", "B", "C", "D", "E", "F"];

  /* ================= pure ================= */
  function hashStr(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
  function rng(seed) { var x = hashStr(seed) || 1; return function () { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
  function shuffled(a, seed) { var r = rng(seed), o = a.slice(); for (var i = o.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = o[i]; o[i] = o[j]; o[j] = t; } return o; }
  function ym(ms) { var d = new Date(ms); return d.getFullYear() + "-" + (d.getMonth() < 9 ? "0" : "") + (d.getMonth() + 1); }

  /* Spot diagnosis of the day: one image item for everyone on an IST day, the right diagnosis and three others from
     the same deck (the whole set when the deck has fewer than 4 diagnoses), options in a seeded order. */
  function spotPick(pool, day) {
    if (!pool || !pool.length) return null;
    var it = pool[hashStr("spot:" + day) % pool.length];
    var same = pool.filter(function (x) { return x.set === it.set && x.deck === it.deck; }), dxs = uniq(same.map(function (x) { return x.dx; }));
    if (dxs.length < 4) dxs = uniq(pool.filter(function (x) { return x.set === it.set; }).map(function (x) { return x.dx; }));
    if (dxs.length < 4) dxs = uniq(pool.map(function (x) { return x.dx; }));
    var others = shuffled(dxs.filter(function (d) { return d !== it.dx; }), "spot-o:" + day).slice(0, 3);
    var opts = shuffled([it.dx].concat(others), "spot-k:" + day);
    return { item: it, o: opts, a: opts.indexOf(it.dx), day: day };
  }
  // The first sentence of an explanation, for the feed and voice mode.
  // Strip per-user watermark zero-width marks so TTS/compare never see them (marks stay in the stored/HTML text).
  function firstSentence(t, max) { t = String(t || "").replace(/[\u200b\u200c\u200d\u2060\ufeff]/g, "").replace(/\s+/g, " ").trim(); var m = /^.*?[.!?](\s|$)/.exec(t); return (m ? m[0] : t).trim().slice(0, max || 220); }
  function uniq(a) { var seen = {}, o = []; a.forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; o.push(x); } }); return o; }
  // The IST day "YYYY-MM-DD" of a time (the server's day for the board).
  function istDay(t) { return new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10); }

  /* Voice answers: "B", "option b", "answer bee", "two", "the second", or most of an option's words. Commands: skip,
     repeat, stop. -> { k } | { cmd } | null.
     Letter words are split by risk. SAFE homophones (bee, cee, dee) may count in a short phrase or after a strong
     cue ("option", "answer", "letter", "choice"); RISKY ones are ordinary English words too, so they count only
     as the whole utterance (RISKY_WHOLE, plus every risky word) or after a strong cue (RISKY_CUE only). The bare
     article-like "a" and the word after "is" never count on their own: "it is a beta blocker" is the option's own
     words, not A. No Telugu/Hindi variants are added: none is attested from the recognisers, and a guessed word
     here costs a false answer. */
  var LET_SAFE = { ay: 0, aye: 0, eh: 0, ae: 0, hey: 0, bee: 1, bea: 1, bi: 1, cee: 2, si: 2, dee: 3, de: 3, di: 3, ee: 4 };
  var LET_RISKY_CUE = { a: 0, be: 1, to: 1, too: 1, see: 2, sea: 2, the: 3, for: 3 };
  var LET_RISKY_WHOLE = { eight: 0, pee: 1, p: 1, she: 2, t: 3, tee: 3 };
  var NUMW = { one: 0, first: 0, two: 1, second: 1, three: 2, third: 2, four: 3, fourth: 3, five: 4, fifth: 4 };
  var CUEW = { option: 1, answer: 1, letter: 1, choice: 1 };
  var SKIP_AFTER_CUE = { is: 1, its: 1, s: 1, would: 1, be: 1, number: 1 };
  var PHRASE_LEAD = { i: 1, ill: 1, ll: 1, im: 1, think: 1, thinks: 1, go: 1, going: 1, with: 1, definitely: 1, my: 1, would: 1, be: 1, it: 1, its: 1, s: 1, is: 1, choose: 1, pick: 1, say: 1, want: 1, the: 1, probably: 1, maybe: 1, just: 1, answer: 1 };
  var PARTIAL_MS = 500, SETTLE_MS = 1200;
  // Greek symbols are spoken as words (β heard as "beta"); hyphens already become spaces below.
  function words(s) { return String(s || "").toLowerCase().replace(/[\u03b1\u0391]/g, " alpha ").replace(/[\u03b2\u0392]/g, " beta ").replace(/[\u03b3\u0393]/g, " gamma ").replace(/[\u03b4\u0394]/g, " delta ").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean); }
  /* Unambiguous spoken letter forms. The NATO/example words alone count only as the whole utterance and
     only when no option contains that word (an option's own words win); "A for apple" is handled in
     parseVoice before the "for" homophone can be read as D. */
  var APPLE_W = { apple: 0, ball: 1, cat: 2, dog: 3, elephant: 4 };
  var NATO_W = { alpha: 0, bravo: 1, charlie: 2, delta: 3, echo: 4 };
  /* Whole-utterance commands (after "please"/"kindly" are dropped): natural phrasing, still one exact
     phrase, so a longer sentence that merely contains the word never fires. Speed returns slower/faster. */
  var CMD_W = {};
  ["repeat", "repeat that", "repeat the question", "repeat it", "say again", "say that again", "say it again", "read again", "read it again", "again", "one more time", "once more", "come again", "pardon", "sorry what", "can you repeat", "can you repeat that", "could you repeat", "could you repeat that", "what was the question"].forEach(function (p) { CMD_W[p] = "repeat"; });
  ["skip", "skip this", "skip it", "skip question", "skip this question", "skip this one", "next", "next question", "next one", "pass", "move on", "go next", "i don t know", "don t know", "dont know", "no idea"].forEach(function (p) { CMD_W[p] = "skip"; });
  ["stop", "stop voice", "stop voice mode", "stop listening", "stop reading", "voice off", "exit voice", "quit", "end voice mode"].forEach(function (p) { CMD_W[p] = "stop"; });
  ["slower", "go slower", "slow down", "read slower"].forEach(function (p) { CMD_W[p] = "slower"; });
  ["faster", "go faster", "speed up", "read faster"].forEach(function (p) { CMD_W[p] = "faster"; });
  function cmdKey(c) { return c.filter(function (t) { return t !== "please" && t !== "kindly"; }).join(" "); }
  // Joined cue forms ("optionb") become two tokens; brackets and stops already became spaces in words().
  function voiceTokens(text) {
    var out = [];
    words(text).forEach(function (t) { var m = /^option([a-f1-5])$/.exec(t); if (m) { out.push("option", m[1]); } else out.push(t); });
    return out;
  }
  function stripPlease(w) { var o = w.slice(); while (o.length && o[0] === "please") o.shift(); while (o.length && o[o.length - 1] === "please") o.pop(); return o; }
  // mode: "whole" (the utterance is just this), "cue" (right after a strong cue), "mid" (a short phrase).
  function letterOf(t, mode) {
    if (/^[a-f]$/.test(t)) return t.charCodeAt(0) - 97;
    if (LET_SAFE[t] != null) return LET_SAFE[t];
    if (mode === "whole" && LET_RISKY_WHOLE[t] != null) return LET_RISKY_WHOLE[t];
    if (mode !== "mid" && LET_RISKY_CUE[t] != null) return LET_RISKY_CUE[t];
    return null;
  }
  function numOf(t) { if (/^[1-6]$/.test(t)) return +t - 1; return NUMW[t] != null ? NUMW[t] : null; }
  function letterOrNum(t, mode) { var k = letterOf(t, mode); return k != null ? k : numOf(t); }
  function lev(a, b, cap) {
    var m = a.length, n = b.length, i, j, prev = [], cur = [];
    if (Math.abs(m - n) > cap) return cap + 1;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i; var lo = cap + 1;
      for (j = 1; j <= n; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1)); if (cur[j] < lo) lo = cur[j]; }
      if (lo > cap) return cap + 1;
      var t = prev; prev = cur; cur = t;
    }
    return prev[n];
  }
  /* Option words, normalised on both sides the same way: Greek symbols as words (words()), hyphens as
     spaces, number words as digits ("five"/"twenty five" -> "5"/"25"), "%" as "percent". Content tokens
     are 3+ letter words, numbers, single letters an option needs ("Vitamin D", "ACE" spelled out joins to
     "ace") and dose units. Matching: most of an option's words (over 60%, one clear winner), or one word
     found in only one option ("beta" with Beta/Calcium channel blocker; shared "blocker" picks nothing).
     Exact wins first: near-identical medical words (hypo/hyperkalemia, ileum/ilium) are within fuzzy
     distance of each other, so fuzzy runs only when exact matching has no winner, and still needs one
     clear winner. Identical options or a full tie return null. */
  var NUM_ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
  var NUM_TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  var UNIT_W = { mg: 1, ml: 1, kg: 1, mcg: 1, iu: 1, percent: 1, g: 1, dl: 1, meq: 1 };
  function numTokens(toks) {
    var out = [], cur = 0, has = false;
    function flush() { if (has) out.push(String(cur)); cur = 0; has = false; }
    (toks || []).forEach(function (t) {
      if (NUM_ONES[t] != null || NUM_TENS[t] != null || t === "hundred" || t === "thousand") {
        has = true;
        if (NUM_TENS[t] != null) cur += NUM_TENS[t]; else if (t === "hundred") cur = (cur || 1) * 100; else if (t === "thousand") cur = (cur || 1) * 1000; else cur += NUM_ONES[t];
      } else { flush(); out.push(t); }
    });
    flush();
    return out;
  }
  function optionTokens(o) { return numTokens(words(String(o || "").replace(/%/g, " percent "))).filter(function (t) { return t.length >= 3 || /^[0-9]+$/.test(t) || /^[a-z]$/.test(t) || UNIT_W[t]; }); }
  // An option word is heard when spoken whole, or when adjacent spoken words join to it ("met forming",
  // spelled out "a c e" for "ace").
  function tokenHit(x, w) {
    if (w.indexOf(x) >= 0) return true;
    for (var i = 0; i < w.length; i++) { var acc = ""; for (var j = i; j < Math.min(w.length, i + 4); j++) { acc += w[j]; if (j > i && acc === x) return true; if (acc.length > x.length) break; } }
    return false;
  }
  function optionScores(w, options, fuzzy) {
    var wn = numTokens(w), scores = [];
    (options || []).forEach(function (o, k) {
      var ow = optionTokens(o); if (!ow.length) { scores[k] = 0; return; }
      var hit = 0;
      ow.forEach(function (x) {
        if (tokenHit(x, wn)) { hit++; return; }
        if (!fuzzy || x.length < 5 || /^[0-9]+$/.test(x)) return;
        var cap = x.length >= 8 ? 2 : 1, i;
        for (i = 0; i < wn.length; i++) { if (lev(x, wn[i], cap) <= cap || (i + 1 < wn.length && lev(x, wn[i] + wn[i + 1], cap) <= cap)) { hit++; return; } }
      });
      scores[k] = hit / ow.length;
    });
    return scores;
  }
  function clearWinner(scores) {
    var best = -1, bs = 0, ss = 0;
    scores.forEach(function (sc, k) { if (sc > bs) { ss = bs; bs = sc; best = k; } else if (sc > ss) ss = sc; });
    return bs >= 0.6 && bs > ss ? best : null;
  }
  // Every spoken word is part of this option (spoken whole, or joined into one of its words): a fragment
  // like "a beta" (of "a beta blocker") is not covered, so it never commits on its own.
  function spokenCovered(wn, ow) {
    for (var i = 0; i < wn.length; i++) {
      if (ow.indexOf(wn[i]) >= 0) continue;
      var ok = false, acc = "";
      for (var a = Math.max(0, i - 3); a <= i && !ok; a++) { acc = ""; for (var b = a; b < Math.min(wn.length, a + 4); b++) { acc += wn[b]; if (b >= i && ow.indexOf(acc) >= 0) { ok = true; break; } if (acc.length > 24) break; } }
      if (!ok) return false;
    }
    return true;
  }
  // A heard word (never a bare unit) that lives in exactly one option picks that option, when everything
  // heard belongs to that option; words pointing at two different options cancel out.
  function uniqueWinner(w, options) {
    var wn = numTokens(w), lists = (options || []).map(optionTokens), votes = {};
    lists.forEach(function (ow, k) { if (!spokenCovered(wn, ow)) return; ow.forEach(function (x) { if (UNIT_W[x] || !tokenHit(x, wn)) return; for (var j = 0; j < lists.length; j++) if (j !== k && lists[j].indexOf(x) >= 0) return; votes[k] = 1; }); });
    var ks = Object.keys(votes);
    return ks.length === 1 ? +ks[0] : null;
  }
  function optionHasWord(options, word) { return (options || []).some(function (o) { return optionTokens(o).indexOf(word) >= 0; }); }
  function matchOptionsExact(w, options) { return clearWinner(optionScores(w, options, false)); }
  function matchOptions(w, options) {
    var ex = matchOptionsExact(w, options);
    if (ex != null) return ex;
    var uq = uniqueWinner(w, options);
    return uq != null ? uq : clearWinner(optionScores(w, options, true));
  }
  // A word in LET_RISKY_CUE that got its letter only from that risky table (not a bare b-f letter, not a safe
  // homophone): it is an ordinary English word too, so after a cue it counts only when nothing but a closing
  // phrase ("is correct", "is right") follows it.
  function riskyCueWord(t) { return LET_RISKY_CUE[t] != null && LET_SAFE[t] == null && !/^[b-f]$/.test(t); }
  function closingOnly(rest) {
    if (!rest.length) return true;
    if (rest.length === 1) return rest[0] === "correct" || rest[0] === "right";
    return rest.length === 2 && rest[0] === "is" && (rest[1] === "correct" || rest[1] === "right");
  }
  /* Live listening (owner 2026-12-07): the always-on mic catches ONLY the programmed words, or a near spelling of
     them: next, skip, repeat, stop, slower, faster, and "option" with a letter or number. Anything else (the reader's
     own voice, chatter, Whisper's "Thank you." on silence) is no command. Short utterances only, so a sentence that
     merely contains "next" never fires. Returns { cmd } or { k } or null. */
  var LIVE_CMD = { next: "next", nex: "next", necks: "next", nest: "next", nexts: "next", skip: "skip", skips: "skip", skipped: "skip", skep: "skip", pass: "skip",
    repeat: "repeat", repeats: "repeat", repeated: "repeat", repeal: "repeat", again: "repeat", stop: "stop", stops: "stop", stopp: "stop",
    slower: "slower", slow: "slower", faster: "faster", fast: "faster" };
  var LIVE_CUE = { option: 1, options: 1, opshun: 1, opsion: 1, auction: 1, optio: 1, oction: 1, ption: 1, answer: 1, number: 1 };
  var LIVE_LET = { a: 0, ay: 0, eh: 0, b: 1, be: 1, bee: 1, bi: 1, c: 2, see: 2, sea: 2, si: 2, d: 3, dee: 3, de: 3, di: 3, e: 4, ee: 4,
    "1": 0, one: 0, won: 0, "2": 1, two: 1, to: 1, too: 1, "3": 2, three: 2, tree: 2, "4": 3, four: 3, for: 3, "5": 4, five: 4 };
  var LIVE_FILL = { please: 1, um: 1, uh: 1, uhh: 1, hmm: 1, okay: 1, ok: 1, so: 1, the: 1, go: 1, its: 1, it: 1, s: 1, is: 1, i: 1, say: 1, my: 1, and: 1, yes: 1 };
  var SETUP_PH = [{ say: "yes", label: "Yes", prompt: "Let\u2019s set up your voice. It takes half a minute, once. This is how I will read your questions: turn the volume up if it is too quiet. Say yes if you can hear me." },
    { say: "option A", label: "Option A", tgt: "k0" }, { say: "option C", label: "Option C", tgt: "k2" },
    { say: "next", label: "Next", tgt: "next" }, { say: "repeat", label: "Repeat", tgt: "repeat" }];
  var SETUP_HALL = { "thank you": 1, thanks: 1, you: 1, bye: 1, "thank you for watching": 1, "thanks for watching": 1, "thank you very much": 1 };
  var SETUP_YES = { yes: 1, yeah: 1, yep: 1, yup: 1, ya: 1, yah: 1, yea: 1, haan: 1, han: 1, ha: 1, ok: 1, okay: 1, sure: 1, i: 1, can: 1, hear: 1 };
  /* Talking normally (live conversation): whole-utterance phrases beyond the answer words. "I don't know" tells the
     answer here (in turn mode it skips), "why" explains, "go back" returns to the last question. */
  var TALK_W = {}, TALK_FILL = { um: 1, uh: 1, uhh: 1, hmm: 1, okay: 1, ok: 1, so: 1, well: 1, please: 1, kindly: 1, hey: 1, alright: 1, right: 1 };
  ["why", "why is that", "why is it", "why that", "explain", "explain that", "explain it", "explain this", "explain the answer", "tell me more", "tell me why", "more", "how come"].forEach(function (p) { TALK_W[p] = "explain"; });
  ["back", "go back", "previous", "previous question", "last question", "the last one", "go to the previous question", "go back one"].forEach(function (p) { TALK_W[p] = "back"; });
  ["i don t know", "don t know", "dont know", "i dont know", "no idea", "not sure", "i m not sure", "im not sure", "tell me the answer", "what is the answer", "what s the answer", "whats the answer", "show the answer", "show me the answer", "give up", "i give up", "reveal", "reveal the answer"].forEach(function (p) { TALK_W[p] = "reveal"; });
  function talkWords(t) { return voiceTokens(t).filter(function (w) { return !TALK_FILL[w]; }); }
  function talkCmd(t) { return TALK_W[talkWords(t).join(" ")] || null; }
  // Content words in an utterance (filler dropped): two or more is someone talking, not a cough or an "um".
  function contentN(t) { return words(t).filter(function (w) { return !LIVE_FILL[w] && !TALK_FILL[w]; }).length; }
  function lev1(a, b) {   // true when a and b differ by at most one edit
    if (a === b) return true;
    var la = a.length, lb = b.length; if (Math.abs(la - lb) > 1) return false;
    var i = 0, j = 0, e = 0;
    while (i < la && j < lb) {
      if (a.charAt(i) === b.charAt(j)) { i++; j++; continue; }
      if (++e > 1) return false;
      if (la > lb) i++; else if (lb > la) j++; else { i++; j++; }
    }
    return e + (la - i) + (lb - j) <= 1;
  }
  function liveCmdOf(t) {
    if (LIVE_CMD[t]) return LIVE_CMD[t];
    if (t.length < 4) return null;
    var ks = ["next", "skip", "repeat", "stop", "slower", "faster"];
    for (var i = 0; i < ks.length; i++) if (lev1(t, ks[i])) return ks[i] === "next" ? "next" : ks[i];
    return null;
  }
  function liveCue(t) { return !!LIVE_CUE[t] || (t.length >= 5 && lev1(t, "option")) || (t.length >= 6 && lev1(t, "options")); }
  function livePick(text, n) {
    n = Math.max(1, Math.min(5, n || 4));
    var w = words(text).reduce(function (o, t) { var m = /^(option|options)([a-e1-5])$/.exec(t); if (m) o.push(m[1], m[2]); else o.push(t); return o; }, []);
    var c = w.filter(function (t) { return !LIVE_FILL[t]; });
    if (!c.length || c.length > 4) return null;
    // "option B", "option two": the cue then a letter or number (the last such pair wins: "option A no option C").
    var k = null;
    for (var i = 0; i < c.length - 1; i++) if (liveCue(c[i]) && LIVE_LET[c[i + 1]] != null) k = LIVE_LET[c[i + 1]];
    if (k != null) return k < n ? { k: k } : null;
    if (c.length <= 2) {
      // A lone letter or digit ("B.", "3"): never a word like "to" or "for" on its own.
      if (c.length === 1 && /^([a-e]|[1-5])$/.test(c[0])) { k = LIVE_LET[c[0]]; return k < n ? { k: k } : null; }
      for (var j = 0; j < c.length; j++) { var cm = liveCmdOf(c[j]); if (cm) return { cmd: cm }; }
    }
    return null;
  }
  /* The reader's own voice comes back through the mic (no echo cancelling): a transcript made mostly of the words
     just read aloud is that echo, and an answer the reader itself just said ("Option B.") is never taken from it. */
  function echoOf(heard, said) {
    var h = words(heard); if (!h.length || !said) return false;
    var set = {}; words(said).forEach(function (t) { set[t] = 1; });
    var hit = h.filter(function (t) { return set[t]; }).length;
    return hit / h.length >= 0.6;
  }
  function saidOption(said, k) { return new RegExp("\\boption\\s+" + "abcde".charAt(k) + "\\b").test(words(said).join(" ")); }
  function parseVoice(text, options) {
    var n = (options || []).length || 4, w = voiceTokens(text);
    if (!w.length) return null;
    // A correction replaces everything before it: "B no wait C" is C. A trailing "wait" alone is no answer.
    var wi = w.lastIndexOf("wait");
    if (wi >= 0) return wi === w.length - 1 ? null : parseVoice(w.slice(wi + 1).join(" "), options);
    var c = stripPlease(w);
    if (!c.length) return null;
    // A negation never guesses an answer: "not A", "not metformin". The one exception is an option whose own
    // words contain "not" ("Not indicated") matched exactly: that option wins, the negation is its name.
    if (c.indexOf("not") >= 0) {
      var nk = matchOptionsExact(c, options);
      return nk != null && words((options || [])[nk]).indexOf("not") >= 0 ? { k: nk } : null;
    }
    // A strong cue, then the letter or number (filler between them is skipped: "answer is dee", "option number two").
    for (var i = 0; i < c.length; i++) {
      if (!CUEW[c[i]]) continue;
      var j = i + 1; while (j < c.length && SKIP_AFTER_CUE[c[j]]) j++;
      if (j >= c.length) {
        // Skipping ran out of words ("option be"): the last skipped word is the candidate.
        if (j > i + 1) { var ek = letterOrNum(c[c.length - 1], "cue"); if (ek != null && ek < n) return { k: ek }; }
        break;
      }
      // A risky word after a cue followed by more than a closing phrase is not a letter ("answer is the
      // liver" is the option Liver): fall through to the option's own words. Safe letters keep counting here.
      if (riskyCueWord(c[j]) && !closingOnly(c.slice(j + 1))) break;
      var ck = letterOrNum(c[j], "cue"); if (ck != null && ck < n) return { k: ck };
      break;
    }
    // The whole utterance is one letter (risky words count here), or one letter said twice ("A A", "B B").
    if (c.length === 1 || (c.length === 2 && c[0] === c[1])) { var wk = letterOrNum(c[0], "whole"); if (wk != null && wk < n) return { k: wk }; }
    // "A for apple": the letter before "for" answers, so "for" is never read as D.
    if (c.length === 3 && c[1] === "for") { var fk = letterOf(c[0], "whole"); if (fk != null && fk < n) return { k: fk }; }
    // A natural short phrase ending in the answer: "I'll go with B", "I think C", "definitely A".
    if (c.length >= 2 && c.length <= 6) {
      var lk = letterOrNum(c[c.length - 1], "mid"), lead = lk != null;
      for (var li = 0; lk != null && li < c.length - 1; li++) if (!PHRASE_LEAD[c[li]] && !CUEW[c[li]]) lead = false;
      if (lead && lk < n) return { k: lk };
    }
    // The option's own words beat a command word inside them: "stop codon" is the option, not Stop.
    // A leading "I think" or a trailing "is the answer" must not stop the option matching either.
    var mw = c.slice();
    if (mw[0] === "i" && mw[1] === "think") mw = mw.slice(2);
    if (mw.length >= 3 && mw[mw.length - 3] === "is" && mw[mw.length - 2] === "the" && mw[mw.length - 1] === "answer") mw = mw.slice(0, -3);
    var om = matchOptions(mw, options);
    if (om != null) return { k: om };
    // Bare example/NATO words ("apple", "bravo") as the whole utterance, only when no option uses the word.
    if (c.length === 1) { var bw = APPLE_W[c[0]] != null ? APPLE_W[c[0]] : NATO_W[c[0]]; if (bw != null && bw < n && !optionHasWord(options, c[0])) return { k: bw }; }
    // A command is the whole utterance (CMD_W phrases, "please" dropped): a longer sentence that merely
    // contains the word never fires. Before the number scan, so "next one" is Skip, not option one.
    var cmd = CMD_W[cmdKey(c)];
    if (cmd) return { cmd: cmd };
    // Two words at most: a safe homophone, a number or a B-F letter (never the article "a", never a risky word).
    if (c.length <= 2) {
      var seen = {}, cnt = 0;
      for (var s2 = 0; s2 < c.length; s2++) { var sk = /^[b-f]$/.test(c[s2]) ? letterOf(c[s2], "mid") : (LET_SAFE[c[s2]] != null ? LET_SAFE[c[s2]] : numOf(c[s2])); if (sk != null && sk < n && !seen[sk]) { seen[sk] = 1; cnt++; } }
      if (cnt === 1) return { k: +Object.keys(seen)[0] };
      if (cnt > 1) return null;
    }
    return null;
  }
  // A clear standalone letter answer: just the letter, the letter twice, or a strong cue plus the letter.
  function standaloneLetter(text, options) {
    var n = (options || []).length || 4, c = stripPlease(voiceTokens(text));
    if (!c.length) return null;
    if (c.length === 1 || (c.length === 2 && c[0] === c[1])) { var k = letterOf(c[0], "whole"); return k != null && k < n ? k : null; }
    if (c.length <= 3 && CUEW[c[0]]) {
      var j = 1; while (j < c.length && SKIP_AFTER_CUE[c[j]]) j++;
      if (j === c.length - 1) { var ck = letterOf(c[j], "cue"); return ck != null && ck < n ? ck : null; }
      // Skipping ran out of words ("option be"): the last skipped word is the candidate.
      if (j >= c.length && c.length > 1) { var ek = letterOf(c[c.length - 1], "cue"); return ek != null && ek < n ? ek : null; }
    }
    return null;
  }
  // The fast settle set: a true letter or a safe homophone as the whole utterance ("a", "bee", "dee", "B B").
  function fastLetter(text, options) {
    var n = (options || []).length || 4, c = stripPlease(voiceTokens(text));
    if (!c.length || c.length > 2 || (c.length === 2 && c[0] !== c[1])) return false;
    var t = c[0], k = /^[a-f]$/.test(t) ? t.charCodeAt(0) - 97 : (LET_SAFE[t] != null ? LET_SAFE[t] : null);
    return k != null && k < n;
  }
  /* A partial result commits only when the whole transcript has stayed unchanged: a bare letter or safe
     homophone for PARTIAL_MS, anything else that parses (a phrase, option words, a command, a risky word as
     the whole utterance) for SETTLE_MS. iOS sends no final on silence, so this settle is what answers there.
     The vote compares the whole normalised text, not only the parsed k: "a" followed by "a beta blocker"
     restarts the clock even though both parse to A, and a transcript that stops parsing clears the vote.
     Pure timeline: seen = { k, text, at, ms } | null, now in ms. */
  function partialVote(seen, text, options, now) {
    var p = parseVoice(text, options);
    if (!p) return { seen: null, commit: null };
    var norm = voiceTokens(text).join(" "), ms = (p.cmd || fastLetter(text, options)) ? PARTIAL_MS : SETTLE_MS;
    if (!seen || seen.text !== norm) return { seen: { k: p.k != null ? p.k : null, text: norm, at: now, ms: ms }, commit: null };
    return now - seen.at >= (seen.ms || ms) ? { seen: seen, commit: p } : { seen: seen, commit: null };
  }
  // Ranked recogniser alternatives: the first that gives a letter wins; else the first that parses at all.
  function pickAlternative(list, options) {
    if (!list || !list.length) return "";
    var cmd = "";
    for (var i = 0; i < list.length; i++) {
      var t = String(list[i] || ""), p = parseVoice(t, options);
      if (p && p.k != null) return t;
      if (p && !cmd) cmd = t;
    }
    return cmd || String(list[0] || "");
  }
  function choicePrompt(n) {
    n = Math.max(1, Math.min(L.length, n || 4));
    var ls = L.slice(0, n);
    return "say " + (ls.length === 1 ? ls[0] : ls.slice(0, -1).join(", ") + " or " + ls[ls.length - 1]);
  }
  // "option B" is recognised far better than a lone "B" (owner benchmark): every prompt steers to it,
  // following the real option count.
  function optionRange(n) { n = Math.max(1, Math.min(L.length, n || 4)); return n === 1 ? L[0] : L[0] + " to " + L[n - 1]; }
  function listenText(n) { return "Listening\u2026 say option " + optionRange(n) + ", or read it"; }
  function missSay(n) { return "Sorry, say option " + optionRange(n) + ", or read the option."; }
  function missHeard(t, n) { var x = String(t || "").trim().slice(0, 80); return x ? "Heard \u201C" + x + "\u201D. Say option " + optionRange(n) + ", or read it" : "Nothing heard. Say option " + optionRange(n) + ", or read it"; }
  // Which voice reads: Phonon when ready and fast enough, the system voice otherwise, "wait" while it loads.
  function voiceChoice(v) {
    if (!v || !v.available) return "system";
    if (v.state === "error") return "system";
    if (v.state === "ready") return v.usable ? "phonon" : "system";
    return "wait";
  }
  // No say() may hang the session: allow the spoken time (longer at slow rates) plus rendering slack.
  function sayWatchdogMs(text, rate) { var ms = 6000 + String(text || "").length * 150 / (rate > 0 ? rate : 1); return ms > 60000 ? 60000 : ms; }
  // sayChunks may end a piece at "Option B."; keep the letter with its option text.
  function joinOptionChunks(chunks) {
    var out = [];
    (chunks || []).forEach(function (c) { if (out.length && /^option [a-f]\.?$/i.test(String(out[out.length - 1]).trim())) out[out.length - 1] += " " + c; else out.push(c); });
    return out;
  }

  /* Streak freezes, earned and never bought: one for every day with FREEZE_EXTRA answers beyond the daily goal, at most
     FREEZE_MAX banked. applyFreezes covers a gap of missed days right before today when the streak stood before it and
     the bank holds enough; it returns how many it used. specialty-core.js streak() treats used days as links. */
  function earnFreeze(s, td, goal) {
    var f = s.frz || (s.frz = { bank: 0, used: [], earned: null });
    if (f.earned === td || (s.days[td] || 0) < (goal || 30) + FREEZE_EXTRA || f.bank >= FREEZE_MAX) return false;
    f.bank++; f.earned = td; return true;
  }
  function applyFreezes(s, td) {
    var f = s.frz; if (!f || !f.bank) return 0;
    var used = f.used || (f.used = []), on = function (d) { return !!(s.days[d] || used.indexOf(d) >= 0); }, gap = [];
    for (var d = td - 1; !on(d) && gap.length <= f.bank; d--) gap.push(d);
    if (!gap.length || gap.length > f.bank || !on(td - 1 - gap.length)) return 0;
    gap.forEach(function (x) { used.push(x); });
    f.used = used.slice(-30); f.bank -= gap.length;
    return gap.length;
  }

  /* Boss battle questions: the hard ones (d 3, very hard) first, then medium, seeded per attempt; BOSS_N at most. */
  function bossPick(items, seed) {
    var hard = items.filter(function (x) { return x.vh === true || x.d >= 3; }), mid = items.filter(function (x) { return !(x.vh === true || x.d >= 3) && x.d === 2; });
    return shuffled(hard, seed).concat(shuffled(mid, seed + ":m")).slice(0, BOSS_N);
  }
  function livesLeft(r) { var w = 0; r.items.forEach(function (it, i) { if (r.ans[i] >= 0 && r.ans[i] !== it.a) w++; }); return BOSS_LIVES - w; }

  /* Study hour persona from hr[0..23]. */
  function persona(hr) {
    var b = { "Night owl": [22, 23, 0, 1, 2, 3], "Early bird": [4, 5, 6, 7, 8], "Day scholar": [9, 10, 11, 12, 13, 14, 15, 16], "Evening grinder": [17, 18, 19, 20, 21] };
    var best = null, n = 0, tot = 0;
    Object.keys(b).forEach(function (k) { var c = b[k].reduce(function (a, h) { return a + ((hr && hr[h]) || 0); }, 0); tot += c; if (c > n) { n = c; best = k; } });
    if (!best || tot < 20) return null;
    var peak = 0; for (var h = 1; h < 24; h++) if ((hr[h] || 0) > (hr[peak] || 0)) peak = h;
    return { name: best, share: Math.round(n * 100 / tot), peak: peak };
  }
  /* Wrapped for a month "YYYY-MM": counts from the store only. dayNum(ms) maps a time to the store's day numbers. */
  function wrapped(s, month, dayNum, subjectOfModule) {
    var y = +month.slice(0, 4), m = +month.slice(5, 7) - 1, d0 = dayNum(new Date(y, m, 1, 12).getTime()), d1 = dayNum(new Date(y, m + 1, 1, 12).getTime()) - 1;
    var n = 0, active = 0, run = 0, best = 0;
    for (var d = d0; d <= d1; d++) { var c = (s.days && s.days[d]) || 0; n += c; if (c) { active++; run++; if (run > best) best = run; } else run = 0; }
    var wm = (s.wm && s.wm[month]) || {}, top = null;
    Object.keys(wm).forEach(function (k) { if (!top || wm[k] > wm[top]) top = k; });
    var strong = null;
    var by = {}; Object.keys(s.mod || {}).forEach(function (mid) { var sid = subjectOfModule(mid), x = s.mod[mid]; if (!sid || !x || !x.t) return; var b = by[sid] || (by[sid] = { t: 0, ok: 0 }); b.t += x.t; b.ok += x.ok; });
    Object.keys(by).forEach(function (k) { if (by[k].t >= 20 && (!strong || by[k].ok / by[k].t > by[strong].ok / by[strong].t)) strong = k; });
    var spot = 0; Object.keys(s.spoth || {}).forEach(function (k) { if (k.slice(0, 7) === month && s.spoth[k]) spot++; });
    var bosses = 0; Object.keys(s.boss || {}).forEach(function (k) { if (s.boss[k].won && ym(s.boss[k].won) === month) bosses++; });
    return { month: month, n: n, active: active, days: d1 - d0 + 1, best: best, top: top, topN: top ? wm[top] : 0, strong: strong, strongPct: strong ? Math.round(by[strong].ok * 100 / by[strong].t) : 0,
      persona: persona(s.hr), spot: spot, bosses: bosses, focus: (s.fxm && s.fxm[month]) || 0 };
  }

  var PURE = { textPick: textPick, talkCmd: talkCmd, contentN: contentN, aliasKey: aliasKey, setupMatch: setupMatch, setupLearn: setupLearn, aliasPick: aliasPick, SETUP_PH: SETUP_PH, livePick: livePick, echoOf: echoOf, saidOption: saidOption, hashStr: hashStr, shuffled: shuffled, spotPick: spotPick, istDay: istDay, parseVoice: parseVoice, standaloneLetter: standaloneLetter, partialVote: partialVote, pickAlternative: pickAlternative, choicePrompt: choicePrompt, optionRange: optionRange, listenText: listenText, missSay: missSay, missHeard: missHeard, voiceChoice: voiceChoice, sayWatchdogMs: sayWatchdogMs, joinOptionChunks: joinOptionChunks, PARTIAL_MS: PARTIAL_MS, SETTLE_MS: SETTLE_MS, earnFreeze: earnFreeze, applyFreezes: applyFreezes,
    bossPick: bossPick, livesLeft: livesLeft, firstSentence: firstSentence, feedCards: feedCards, persona: persona, wrapped: wrapped, ym: ym, FREEZE_MAX: FREEZE_MAX, FREEZE_EXTRA: FREEZE_EXTRA, BOSS_N: BOSS_N, BOSS_LIVES: BOSS_LIVES };
  if (NODE) { module.exports = PURE; return; }

  /* ================= browser ================= */
  try { var qf = (G.location.search.match(/[?&]play=([^&]+)/) || [])[1]; if (qf === "0" || (qf == null && G.localStorage.getItem("smd_prep_play") === "0")) return; } catch (e) {}
  var D = G.document, H = null;
  var P = { sheet: null, prev: null, feed: null, spot: null, spotT: 0, focusT: 0, focusN: null, mn: {}, mnAsk: {}, voice: null, season: null, wrap: null, freezeDay: null, bossSid: null };
  var API = G.SMD_PREP_PLAY_API || "/api/prep/play/";
  function esc(s) { return H.esc(s); }
  function store() { return H.store(); }
  function ic(path, size) { return '<svg viewBox="0 0 24 24" width="' + (size || 20) + '" height="' + (size || 20) + '" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + path + "</svg>"; }
  var IC = { feed: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M10 9l4 3-4 3z"/>', spot: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    boss: '<path d="M4 20h16M6 20l-1-11 4 3 3-6 3 6 4-3-1 11"/>', voice: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    focus: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>', wrap: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 15l3-3 2 2 3-4"/>',
    season: '<path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>', ice: '<path d="M12 2v20M4 6l16 12M20 6L4 18"/>', bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>' };
  /* Play cards as small media cards (owner 2026-11-29, "like PrepReels", option 2): each card has its own colours and a
     scene that acts out its game. Dark in both themes on purpose, like the PrepReels card. CSS: prep-play.css .pl-*;
     the scenes stop where they rest under reduced motion and Low Power Mode. */
  var SC = {
    feed: '<rect class="pl-ln" x="44" y="3" width="32" height="50" rx="6"/><g class="pl-up"><rect class="pl-fa" x="49" y="9" width="22" height="16" rx="3"/><rect class="pl-fb" x="49" y="29" width="22" height="16" rx="3"/></g>',
    spot: '<rect class="pl-film" x="20" y="3" width="80" height="50" rx="6"/>' +
      '<path class="pl-ln" d="M60 9v38M60 15c-9 0-19 2-25 7M60 22c-9 0-19 2-25 7M60 29c-9 0-17 2-23 7M60 15c9 0 19 2 25 7M60 22c9 0 19 2 25 7M60 29c9 0 17 2 23 7"/>' +
      '<circle class="pl-les" cx="76" cy="32" r="3.2"/><rect class="pl-scan" x="20" y="3" width="2.5" height="50" rx="1"/>' +
      '<g class="pl-ret"><circle cx="76" cy="32" r="7.5"/><path d="M76 20.5v5M76 38.5v5M64.5 32h5M82.5 32h5"/></g>',
    boss: '<path class="pl-crown" d="M45 34h30M47 34l-2.5-17 8.5 7 7-12 7 12 8.5-7L73 34"/>' +
      '<rect class="pl-trk" x="34" y="41" width="52" height="5" rx="2.5"/><rect class="pl-hp" x="34" y="41" width="52" height="5" rx="2.5"/>' +
      '<g class="pl-lives"><path class="pl-h h1" d="M89 12a2.3 2.3 0 0 1 4.6 0a2.3 2.3 0 0 1 4.6 0c0 2.8-4.6 5.6-4.6 5.6S89 14.8 89 12z"/><path class="pl-h h2" d="M89 21a2.3 2.3 0 0 1 4.6 0a2.3 2.3 0 0 1 4.6 0c0 2.8-4.6 5.6-4.6 5.6S89 23.8 89 21z"/><path class="pl-h h3" d="M89 30a2.3 2.3 0 0 1 4.6 0a2.3 2.3 0 0 1 4.6 0c0 2.8-4.6 5.6-4.6 5.6S89 32.8 89 30z"/></g>',
    quick: '<circle class="pl-trk2" cx="60" cy="28" r="22"/><circle class="pl-cd" cx="60" cy="28" r="22" pathLength="100"/>' +
      '<path class="pl-bolt" d="M63 12L50 31h9l-2 13 13-19h-9z"/><path class="pl-spk" d="M30 16l6 4M28 30h7M31 43l6-4M90 16l-6 4M92 30h-7M89 43l-6-4"/>',
    voice: '<rect class="pl-ln" x="14" y="14" width="10" height="18" rx="5"/><path class="pl-ln" d="M10 27a9 9 0 0 0 18 0M19 36v6"/>' +
      '<g class="pl-wave"><rect x="38" y="20" width="4" height="16" rx="2"/><rect x="46" y="14" width="4" height="28" rx="2"/><rect x="54" y="8" width="4" height="40" rx="2"/><rect x="62" y="16" width="4" height="24" rx="2"/><rect x="70" y="10" width="4" height="36" rx="2"/><rect x="78" y="18" width="4" height="20" rx="2"/><rect x="86" y="13" width="4" height="30" rx="2"/><rect x="94" y="21" width="4" height="14" rx="2"/><rect x="102" y="24" width="4" height="8" rx="2"/></g>',
    focus: '<circle class="pl-trk2" cx="60" cy="29" r="21"/><circle class="pl-fill" cx="60" cy="29" r="21" pathLength="100"/>' +
      '<path class="pl-ln" d="M55 4h10M60 4v4"/><path class="pl-hand" d="M60 29V15"/><circle class="pl-dot" cx="60" cy="29" r="2.4"/>',
    wrap: '<g class="pl-bars"><rect x="36" y="3" width="14" height="2.4" rx="1.2"/><rect x="53" y="3" width="14" height="2.4" rx="1.2"/><rect x="70" y="3" width="14" height="2.4" rx="1.2"/></g>' +
      '<g class="pl-prog"><rect class="p1" x="36" y="3" width="14" height="2.4" rx="1.2"/><rect class="p2" x="53" y="3" width="14" height="2.4" rx="1.2"/><rect class="p3" x="70" y="3" width="14" height="2.4" rx="1.2"/></g>' +
      '<rect class="pl-cb" x="47" y="11" width="32" height="42" rx="5"/><g class="pl-cf"><rect x="41" y="9" width="32" height="44" rx="5"/><path d="M47 42l6-7 5 4 8-11"/></g>',
    season: '<rect class="pl-t t1" x="30" y="38" width="12" height="15" rx="2"/><rect class="pl-t t2" x="46" y="30" width="12" height="23" rx="2"/><rect class="pl-t t3" x="62" y="22" width="12" height="31" rx="2"/>' +
      '<rect class="pl-t t4" x="78" y="14" width="12" height="39" rx="2"/><path class="pl-gem" d="M84 2l5 5-5 5-5-5z"/>'
  };
  function scene(k) {
    return '<span class="pl-sc" aria-hidden="true"><span class="pl-glow"></span><svg viewBox="0 0 120 56" preserveAspectRatio="xMidYMid meet" fill="none" stroke-linecap="round" stroke-linejoin="round">' + SC[k] + "</svg></span>";
  }
  // One Play card: the shared row (same act, title, text), its icon swapped for the scene.
  function card(k, act, title, sub) {
    return H.row(act, "", title, sub).replace('class="pn-row', 'class="pn-row pn-pl pl-' + k).replace('<span class="pn-ri" aria-hidden="true"></span>', scene(k));
  }
  /* The strip slides itself, a card every 2.6 s and back to the start, so a student sees every game, until they touch it
     (owner 2026-11-29). Once touched it stays still until PrepNucleus is opened again. Not under reduced motion (Low Power
     Mode no longer stops it, owner 2026-11-29), not while the strip is off screen or the app is in the background. */
  var SLIDE = { touched: false, t: 0 };
  function still() {
    try { return !!(G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
  }
  function homeMounted(h) {
    H = h;
    if (SLIDE.t) { clearInterval(SLIDE.t); SLIDE.t = 0; }
    var doc = G.document, root = doc && doc.getElementById("smdPrep"), strip = root && root.querySelector(".pn-home > .pn-strip");
    if (!strip || SLIDE.touched || still()) return;
    var vis = true, io = null;
    function stop() { SLIDE.touched = true; if (SLIDE.t) { clearInterval(SLIDE.t); SLIDE.t = 0; } if (io) io.disconnect(); }
    ["pointerdown", "touchstart", "wheel", "keydown"].forEach(function (e) { strip.addEventListener(e, stop, { passive: true }); });
    if (G.IntersectionObserver) { io = new G.IntersectionObserver(function (es) { vis = es[es.length - 1].isIntersecting; }, { threshold: 0.6 }); io.observe(strip); }
    SLIDE.t = setInterval(function () {
      if (!strip.isConnected) { clearInterval(SLIDE.t); SLIDE.t = 0; if (io) io.disconnect(); return; }
      if (!vis || doc.hidden || still()) return;
      var c = strip.children, max = strip.scrollWidth - strip.clientWidth, x = strip.scrollLeft;
      if (max <= 4 || c.length < 2) return;
      var step = c[1].offsetLeft - c[0].offsetLeft, to = x >= max - 4 ? 0 : Math.min(max, x + step);
      try { strip.scrollTo({ left: to, behavior: "smooth" }); } catch (e) { strip.scrollLeft = to; }
    }, 2600);
  }
  function user() { try { var a = G.SMD_AUTH || (G.firebase && G.firebase.auth && G.firebase.auth()); return a && a.currentUser; } catch (e) { return null; } }
  function joinedHere() { try { return G.localStorage.getItem("smd_prep_arena_in") === "1"; } catch (e) { return false; } }
  function api(method, path, body) {
    var u = user();
    return Promise.resolve(u && u.getIdToken ? u.getIdToken() : null).then(function (tok) {
      if (!tok) { var e0 = new Error("signin"); e0.status = 401; throw e0; }
      var o = { method: method, headers: { Authorization: "Bearer " + tok }, cache: "no-store" };
      if (body) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); }
      return G.fetch(API + path, o);
    }).then(function (r) { return r.json().then(null, function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error((j && j.error) || "HTTP " + r.status); e.status = r.status; e.body = j; throw e; } return j; }); });
  }
  function onScreen(view) { if (H.stackTop() === view) H.rerender(); }
  function planSubs() { var s = H.planSubjects ? H.planSubjects() : []; return s && s.length ? s : H.subjectsOf(H.exam().id); }
  function subjName(sid) { var sb = H.subjectById(sid); return sb ? H.tx(sb.name) : sid; }
  function imgUrl(f) { var u = (H.bankApi || "/api/prep/bank/") + "img/maikimg/" + f; return u.charAt(0) === "/" && G.SMD_API_BASE ? G.SMD_API_BASE + u : u; }
  function proOk() { if (G.PrepPro && G.PrepPro.can && !G.PrepPro.can("questions", { items: [] })) { G.PrepPro.openLimit("questions"); return false; } return true; }

  // Questions from the plan's subjects: k random modules that have questions, their usable items, shuffled.
  function draw(k, seed) {
    var subs = planSubs(), ex = H.exam().id;
    return Promise.all(subs.map(function (sb) { return H.loadIndex(sb.id).then(function (ix) { return { sid: sb.id, ix: ix }; }, function () { return null; }); })).then(function (xs) {
      var mods = [];
      xs.forEach(function (x) { if (x && x.ix && x.ix.topics) x.ix.topics.forEach(function (t) { if (t.group !== "mixed" && H.countFor(t, ex) > 0) mods.push({ s: x.sid, m: t.id }); }); });
      mods = H.shuffle(mods).slice(0, k);
      return Promise.all(mods.map(function (x) { return H.loadModule(x.s, x.m).then(function (items) { return H.pool(H.poolFor(items, ex, null)); }, function () { return []; }); }));
    }).then(function (lists) { var all = []; lists.forEach(function (l) { all = all.concat(l); }); return H.shuffle(all); });
  }

  /* ---------- record hook ---------- */
  function noteAnswer(s, it, ok, td) {
    var h = new Date().getHours(), hr = s.hr || (s.hr = []);
    hr[h] = (hr[h] || 0) + 1;
    var m = ym(Date.now()), wm = s.wm || (s.wm = {}), row = wm[m] || (wm[m] = {}), sid = it._s;
    if (sid && sid !== "deck") row[sid] = (row[sid] || 0) + 1;
    Object.keys(wm).sort().slice(0, -13).forEach(function (k) { delete wm[k]; });
    if (earnFreeze(s, td, s.goal)) { try { H && H.toast("Streak freeze earned. " + s.frz.bank + " of " + FREEZE_MAX + " banked."); } catch (e) {} }
  }

  /* ---------- home ---------- */
  /* lean (prep.js leanHome, owner 2026-12-13 "cut Play to 3"): Spot diagnosis, Boss, 1v1 battle and a More games card
     that brings back the full strip for this visit. The weekly league (prep-goal.js) replaces Season there. */
  function homeHtml(h, lean) {
    H = h;
    var s = freezeTick(), sp = s.spot && s.spot.day === istDay(Date.now()) ? s.spot : null;
    var beaten = Object.keys(s.boss || {}).filter(function (k) { return s.boss[k].won; }).length;
    var arena = !!(G.PREP_ARENA && G.PREP_ARENA.enabled && G.PREP_ARENA.enabled());
    if (lean && !P.allGames) return '<h2 class="pn-h">Play</h2><div class="pn-group pn-strip">' +
      card("spot", "v-spot", "Daily case", sp ? (sp.ok ? "Right in " + (sp.ms / 1000).toFixed(1) + " s today" : "Done for today") + " · see the board" : "One image, 10 seconds, everyone gets the same") +
      card("boss", "v-boss", "Boss battles", (beaten ? beaten + " beaten · " : "") + BOSS_N + " hard questions, " + BOSS_LIVES + " lives") +
      (arena ? card("season", "a-battle", "1v1 battle", "7 questions, 20 seconds each, live") : "") +
      card("quick", "v-all", "More games", "Quick fire, Voice mode, Focus, Wrapped") + "</div>";
    // A sideways strip of cards (prep.css .pn-strip). Swipe feed is PrepReels now (reels()); its row stays only without it.
    return '<h2 class="pn-h">Play</h2><div class="pn-group pn-strip">' +
      (reels() ? "" : card("feed", "v-feed", "Swipe feed", "Questions, pearls and images, one swipe each")) +
      card("spot", "v-spot", "Spot diagnosis of the day", sp ? (sp.ok ? "Right in " + (sp.ms / 1000).toFixed(1) + " s today" : "Done for today") + " · see the board" : "One image, 10 seconds") +
      card("boss", "v-boss", "Boss battles", (beaten ? beaten + " beaten · " : "") + BOSS_N + " hard questions, " + BOSS_LIVES + " lives") +
      card("quick", "v-quick", "Quick fire", "One question, right now") +
      card("voice", "v-voice", "Voice mode", "Hear the question, say the answer") +
      (G.PREP_FOCUS ? card("focus", "v-focus", "Focus", G.PREP_FOCUS.rowSub(H)) : card("focus", "v-focus", "Focus room", focusOn() ? "In session: " + focusLeft() + " min left" : "A timed session with others studying now")) +
      card("wrap", "v-wrap", "Wrapped", "Your month in cards, ready to share") +
      (arena ? card("season", "v-season", "Season", "8-week league, Bronze to Diamond") : "") + "</div>";
  }
  // Streak freezes are a status, not a game: home shows the row with the progress figures.
  function freezeTick() {
    var s = store(), td = H.today();
    if (P.freezeDay !== td) { P.freezeDay = td; var used = applyFreezes(s, td); if (used) { H.save(); H.toast(used === 1 ? "A streak freeze kept your streak." : used + " streak freezes kept your streak."); } }
    return s;
  }
  function freezeRow(h) {
    H = h; var f = freezeTick().frz || { bank: 0 };
    return H.row("v-freeze", ic(IC.ice), "Streak freezes", f.bank + " of " + FREEZE_MAX + " banked · earn one with " + FREEZE_EXTRA + " extra questions in a day");
  }
  // PrepReels (prep-medigram.js) is the swipe feed (owner 2026-11-17: "Swipe feed and PrepReels are same, unite them").
  // openFeed below stays for when PrepReels is switched off (smd_prep_medigram=0).
  function reels() { var M = G.PREP_MEDIGRAM; return M && M._flags && (M._flags.study || M._flags.discovery) ? M : null; }
  function feed() { var M = reels(); return M ? M.open(H, "study") : openFeed(); }

  /* ---------- swipe feed ---------- */
  function feedCard(c, i) {
    if (c.kind === "pearl") return '<article class="vf-c vf-pearl" data-i="' + i + '"><p class="pn-eb">Remember</p><p class="vf-big">' + esc(c.text) + '</p><p class="pn-mut pn-small">' + esc(subjName(c.s)) + "</p></article>";
    if (c.kind === "img") return '<article class="vf-c vf-img" data-i="' + i + '"><figure><img src="' + esc(imgUrl(c.it.img)) + '" alt="' + esc(c.it.dx) + '" loading="lazy" decoding="async"></figure><p class="pn-eb">' + esc(c.it.modality || c.it.deck || "Image") + '</p><p class="vf-big">' + esc(c.it.dx) + "</p>" + (c.it.finding ? '<p class="vf-why">' + esc(c.it.finding) + "</p>" : "") + "</article>";
    var it = c.it;
    return '<article class="vf-c vf-q" data-i="' + i + '"><p class="pn-eb">' + esc(subjName(it._s)) + '</p><p class="vf-stem">' + esc(it.q) + '</p><ol class="vf-opts">' + it.o.map(function (o, k) {
      return '<li><button type="button" class="pn-opt" data-act="v-fa" data-i="' + i + '" data-k="' + k + '"><span class="pn-l">' + L[k] + "</span><span>" + esc(o) + "</span></button></li>";
    }).join("") + '</ol><p class="vf-why" hidden></p></article>';
  }
  // The feed's rhythm: after every 3rd question a pearl from a question already passed (never one still to come, which
  // would give its answer away), after every 5th an image card.
  function feedCards(items, imgs, pearlsSeen) {
    var out = [], pearls = [];
    items.forEach(function (it, i) {
      out.push({ kind: "q", it: it });
      if (it.kp && !pearlsSeen[it.id]) pearls.push(it);
      if (i % 3 === 2 && pearls.length) { var pe = pearls.shift(); pearlsSeen[pe.id] = 1; out.push({ kind: "pearl", text: pe.kp, s: pe._s }); }
      if (imgs.length && i % 5 === 4) out.push({ kind: "img", it: imgs[Math.floor(Math.random() * imgs.length)] });
    });
    return out;
  }
  // Option shuffle for the feed own-render cards (phase 2): one seed per feed session, so a card keeps
  // its order across re-renders and a new feed reshuffles. Answers record through H.record, which unmaps.
  function feedSeed() {
    var own = "";
    try { own = G.localStorage.getItem("smd_prep_owner") || ""; } catch (e) {}
    return own + ":feed:" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
  }
  function shufCards(cards, seed) {
    if (!G.PREP_SHUFFLE || !G.PREP_SHUFFLE.enabled || !G.PREP_SHUFFLE.enabled()) return cards;
    (cards || []).forEach(function (c) { if (c.kind === "q") c.it = G.PREP_SHUFFLE.shuffleItem(c.it, seed); });
    return cards;
  }
  function openFeed() {
    if (!proOk()) return;
    P.feed = { cards: [], seen: {}, imgs: [], loading: true, done: 0, right: 0, seed: feedSeed() };
    H.push(renderFeed);
    Promise.all([draw(4, "feed"), spotPool()]).then(function (x) {
      var f = P.feed; if (!f) return;
      f.imgs = x[1] || []; f.cards = shufCards(feedCards(x[0].slice(0, FEED_BATCH), f.imgs, f.seen), f.seed); f.loading = false;
      onScreen(renderFeed);
    }, function () { if (P.feed) { P.feed.loading = false; P.feed.err = true; onScreen(renderFeed); } });
  }
  function renderFeed() {
    var f = P.feed;
    var body = !f || f.loading ? '<p class="pn-load" role="status">Building your feed…</p>' : f.err || !f.cards.length ? '<p class="pn-err" role="alert">The feed needs a connection the first time. Try again online.</p>' :
      '<div class="vf" id="pvFeed" tabindex="-1" aria-label="Swipe feed">' + f.cards.map(feedCard).join("") + '<article class="vf-c vf-end"><p class="vf-big">That is ' + f.cards.length + ' cards.</p><button type="button" class="pn-btn pri" data-act="v-more">Keep going</button></article></div>';
    H.paint(H.bar("Swipe feed", f && f.done ? f.right + " of " + f.done + " right" : "Swipe up for the next", "back") + '<div class="pn-body pv-feed">' + body + "</div>");
  }
  function feedAnswer(b) {
    var f = P.feed, i = Number(b.getAttribute("data-i")), k = Number(b.getAttribute("data-k")), c = f && f.cards[i];
    if (!c || c.kind !== "q" || c.ans != null) return;
    if (!proOk()) return;
    c.ans = k; f.done++; if (k === c.it.a) f.right++;
    H.record(c.it, k, { ms: 0 });
    var card = b.closest(".vf-c");
    [].forEach.call(card.querySelectorAll(".pn-opt"), function (o) {
      var kk = Number(o.getAttribute("data-k")); o.setAttribute("aria-disabled", "true");
      if (kk === c.it.a) o.classList.add("right"); else if (kk === k) o.classList.add("wrong");
    });
    var why = card.querySelector(".vf-why"), ex = firstSentence(c.it.exp || (c.it.x && c.it.x.key), 220);
    why.hidden = false; why.textContent = (k === c.it.a ? "Right. " : "The answer is " + L[c.it.a] + ". ") + ex;
    var sub = H.root().querySelector(".pn-bar .pn-t p"); if (sub) sub.textContent = f.right + " of " + f.done + " right";
  }
  function feedMore() {
    var f = P.feed; if (!f || f.loading) return;
    f.loading = true;
    draw(4, "feed" + Date.now()).then(function (items) {
      var box = H.root().querySelector("#pvFeed"), start = f.cards.length, more = shufCards(feedCards(items.slice(0, FEED_BATCH), f.imgs, f.seen), f.seed || (f.seed = feedSeed()));
      f.cards = f.cards.concat(more); f.loading = false;
      if (!box) return onScreen(renderFeed);
      var end = box.querySelector(".vf-end");
      end.insertAdjacentHTML("beforebegin", more.map(function (c, j) { return feedCard(c, start + j); }).join(""));
      end.querySelector(".vf-big").textContent = "That is " + f.cards.length + " cards.";
      var next = box.querySelectorAll(".vf-c")[start]; if (next) next.scrollIntoView({ behavior: "smooth", block: "start" });
    }, function () { f.loading = false; H.toast("More cards need a connection."); });
  }

  /* ---------- spot diagnosis ---------- */
  var SPOT_POOL = null;
  function spotPool() {
    if (SPOT_POOL) return Promise.resolve(SPOT_POOL);
    var base = (H.staticBase || "/prep/").replace(/bank\/?$/, "");
    var get = function (f) { return H.getJSON(base + "imglearn/" + f).then(function (m) { return ((m && m.items) || []).filter(function (x) { return x.img && x.dx; }).map(function (x) { var y = {}, k; for (k in x) y[k] = x[k]; y.set = m.set || f; return y; }); }, function () { return []; }); };
    return Promise.all([get("eye.json"), get("psm.json")]).then(function (x) { return (SPOT_POOL = x[0].concat(x[1])); });
  }
  function openSpot() {
    var day = istDay(Date.now()), s = store();
    P.spot = { day: day, pick: null, t0: 0, ans: null, ms: 0, board: null, done: !!(s.spot && s.spot.day === day) };
    H.push(renderSpot);
    spotPool().then(function (pool) { if (!P.spot) return; P.spot.pick = spotPick(pool, day); P.spot.empty = !P.spot.pick; onScreen(renderSpot); if (P.spot.done) loadBoard(); });
  }
  function renderSpot() {
    var x = P.spot, s = store(); if (!x) return;
    var body;
    if (!x.pick) body = x.empty ? '<p class="pn-err" role="alert">The image set did not load. Try again online.</p>' : '<p class="pn-load" role="status">Loading today\'s image…</p>';
    else if (!x.t0 && !x.done) body = '<section class="pn-panel pv-spot-intro"><p class="vf-big">One image. Four diagnoses. 10 seconds.</p><p class="pn-mut">Everyone gets the same image today. The fastest right answers top the board.</p><button type="button" class="pn-btn pri" data-act="v-spotgo">' + H.ico("play") + " Start</button></section>";
    else {
      var it = x.pick.item, shown = x.ans != null || x.done, mine = x.done && s.spot ? s.spot : null;
      body = '<figure class="pv-spot-fig"><img src="' + esc(imgUrl(it.img)) + '" alt="Today\'s image' + (shown ? ": " + esc(it.dx) : "") + '"></figure>' +
        (shown ? "" : '<div class="pv-tbar" aria-hidden="true"><i style="animation-duration:' + SPOT_MS + 'ms"></i></div>') +
        '<ol class="pn-opts">' + x.pick.o.map(function (o, k) {
          var cls = "pn-opt" + (shown ? (k === x.pick.a ? " right" : k === x.ans ? " wrong" : "") : "");
          return '<li><button type="button" class="' + cls + '" data-act="v-spota" data-k="' + k + '"' + (shown ? ' aria-disabled="true"' : "") + '><span class="pn-l">' + L[k] + "</span><span>" + esc(o) + "</span></button></li>";
        }).join("") + "</ol>" +
        (shown ? '<section class="pn-fb ' + ((mine ? mine.ok : x.ans === x.pick.a) ? "ok" : "no") + '" role="status"><p class="pn-verdict"><b>' + ((mine ? mine.ok : x.ans === x.pick.a) ? "Right" + (mine ? " in " + (mine.ms / 1000).toFixed(1) + " s" : "") : x.ans === -1 ? "Time up" : "Not this time") + "</b></p>" +
          "<p><b>" + esc(it.dx) + "</b></p>" + (it.finding ? "<p>" + esc(it.finding) + "</p>" : "") + (it.reason ? '<p class="pn-mut">' + esc(it.reason) + "</p>" : "") +
          (it.credit && G.SMD_ATTRIB ? '<p class="pn-mut pn-small">' + G.SMD_ATTRIB.link({ cr: it.credit, li: it.licence, u: it.sourceUrl || "" }) + "</p>" : "") + "</section>" + boardHtml() : "");
    }
    H.paint(H.bar("Spot diagnosis", esc(x.day), "back") + '<div class="pn-body pv-spot">' + body + "</div>");
  }
  function boardHtml() {
    var x = P.spot;
    if (!user() || !joinedHere()) return '<p class="pn-mut pn-small">Join the Arena (Compete on home) to see today\'s board.</p>';
    if (!x.board) return '<p class="pn-load" role="status">Loading today\'s board…</p>';
    if (x.board.err) return '<p class="pn-mut pn-small">' + esc(x.board.err) + "</p>";
    var b = x.board;
    return '<h2 class="pn-sec">Today\'s board</h2>' + (b.rows.length ? '<ol class="pv-board">' + b.rows.map(function (r) { return '<li class="' + (r.me ? "me" : "") + '"><span>' + r.rank + "</span><b>" + esc(r.name) + "</b><span>" + (r.ms / 1000).toFixed(1) + " s</span></li>"; }).join("") + "</ol>" : '<p class="pn-mut">No right answers yet today.</p>') +
      '<p class="pn-mut pn-small">' + b.n + (b.n === 1 ? " doctor has" : " doctors have") + " played today." + (b.me && b.me.rank ? " You are " + b.me.rank + "." : "") + "</p>";
  }
  function loadBoard(post) {
    var x = P.spot; if (!x || !user() || !joinedHere()) return;
    (post ? api("POST", "spot", post) : api("GET", "spot")).then(function (j) { if (P.spot === x) { x.board = j; onScreen(renderSpot); } }, function (e) {
      if (e && e.status === 409) return loadBoard();
      if (P.spot === x) { x.board = { err: e && e.status === 403 ? "Join the Arena to see today's board." : "The board needs a connection." }; onScreen(renderSpot); }
    });
  }
  function spotGo() {
    var x = P.spot; if (!x || !x.pick || x.t0) return;
    x.t0 = Date.now(); H.rerender();
    G.clearTimeout(P.spotT);
    P.spotT = G.setTimeout(function () { if (P.spot === x && x.ans == null) spotAnswer(-1); }, SPOT_MS);
  }
  function spotAnswer(k) {
    var x = P.spot; if (!x || !x.t0 || x.ans != null || x.done) return;
    G.clearTimeout(P.spotT);
    x.ans = k; x.ms = Math.min(SPOT_MS, Date.now() - x.t0);
    var ok = k === x.pick.a, s = store();
    s.spot = { day: x.day, ok: ok, ms: x.ms }; (s.spoth || (s.spoth = {}))[x.day] = ok ? 1 : 0; H.save();
    x.done = true; H.rerender();
    loadBoard({ day: x.day, ok: ok, ms: x.ms });
  }

  /* ---------- boss battles ---------- */
  function renderBossList() {
    var s = store(), subs = planSubs();
    H.paint(H.bar("Boss battles", BOSS_N + " hard questions, " + BOSS_LIVES + " lives", "back") + '<div class="pn-body pv-boss">' +
      '<p class="pn-mut">Each subject has a boss. Three wrong answers and it beats you. Get through all ' + BOSS_N + " and it is yours.</p>" +
      '<div class="pn-group">' + subs.map(function (sb) {
        var b = (s.boss || {})[sb.id] || {};
        return H.row("v-bossgo", H.subjIco ? H.subjIco(sb.id) : ic(IC.boss), esc(H.tx(sb.name)) + " boss", b.won ? "Beaten " + esc(new Date(b.won).toLocaleDateString("en-IN", { day: "numeric", month: "short" })) + (b.best != null ? " · best " + b.best + "/" + BOSS_N : "") : b.tries ? b.tries + (b.tries === 1 ? " try" : " tries") + " · best " + (b.best || 0) + "/" + BOSS_N : "Not fought yet", ' data-v="' + esc(sb.id) + '"');
      }).join("") + "</div></div>");
  }
  function startBoss(sid) {
    if (!proOk()) return;
    H.loadingScreen(subjName(sid) + " boss", "Summoning the boss…");
    var ex = H.exam().id;
    H.loadIndex(sid).then(function (ix) {
      var mods = H.shuffle(((ix && ix.topics) || []).filter(function (t) { return t.group !== "mixed" && H.countFor(t, ex) > 0; })).slice(0, 10);
      return Promise.all(mods.map(function (t) { return H.loadModule(sid, t.id).then(function (items) { return H.pool(H.poolFor(items, ex, null)); }, function () { return []; }); }));
    }).then(function (lists) {
      var all = []; lists.forEach(function (l) { all = all.concat(l); });
      var items = bossPick(all, sid + ":" + Date.now());
      if (items.length < 10) { H.toast("Not enough hard questions here yet. Try another subject."); return H.rerender(); }
      var title = subjName(sid) + " boss";
      H.run(items, "study", title + " · " + BOSS_LIVES + " lives", { custom: { submit: bossDone, render: bossResult }, onAnswer: function (r) {
        var left = livesLeft(r);
        r.title = title + " · " + Math.max(0, left) + (left === 1 ? " life" : " lives");
        if (left <= 0) { r.bossLost = true; H.finish(); }
      }, sid: sid });
      var r = H.run_(); if (r) r.bossSid = sid;
    }, function () { H.toast("The boss needs a connection the first time."); H.rerender(); });
  }
  function bossDone(r) {
    var s = store(), sid = r.bossSid, b = (s.boss || (s.boss = {}))[sid] || (s.boss[sid] = { tries: 0 });
    var right = r.items.filter(function (it, i) { return r.ans[i] === it.a; }).length, answered = r.ans.filter(function (x) { return x >= 0; }).length;
    r.bossWon = !r.bossLost && answered === r.items.length;
    b.tries = (b.tries || 0) + 1; b.best = Math.max(b.best || 0, right); if (r.bossWon && !b.won) b.won = Date.now();
    if (r.bossWon) { try { if (G.PREP_GOAL) G.PREP_GOAL.add("boss"); } catch (e) {} }
    r.bossRight = right; H.save();
    bossResult(r);
    // Owner 2026-11-11: beating a boss is a full celebration (card, big confetti, celebration buzz), once per fight.
    if (r.bossWon) {
      var bk = "prepboss:" + sid + ":" + (r.t0 || Date.now()), bd = right + " of " + r.items.length + " right, " + livesLeft(r) + (livesLeft(r) === 1 ? " life" : " lives") + " to spare";
      try {
        if (G.SMD_BOSS_CELE) G.SMD_BOSS_CELE.play({ eyebrow: subjName(sid) + " boss beaten", title: "You are the boss", detail: bd, key: bk });
        else if (G.SMD_CELEBRATE) G.SMD_CELEBRATE.show({ title: subjName(sid) + " boss beaten", detail: bd, key: bk, big: true });
      } catch (e) {}
    }
  }
  function bossResult(r) {
    var won = r.bossWon, sid = r.bossSid;
    H.paint(H.bar(esc(subjName(sid)) + " boss", "", "back") + '<div class="pn-body"><section class="pn-panel pn-score pv-boss-end ' + (won ? "won" : "lost") + '"' + (won ? ' data-cele="balloons" data-big="1"' : "") + ">" +
      '<p class="pn-big">' + (won ? "Boss beaten" : "The boss won") + "</p><p>" + r.bossRight + " of " + r.items.length + " right" + (won ? ", " + livesLeft(r) + (livesLeft(r) === 1 ? " life" : " lives") + " to spare." : ". Three wrong ends the fight.") + "</p></section>" +
      '<div class="pn-navrow"><button type="button" class="pn-btn" data-act="back">Done</button><button type="button" class="pn-btn pri" data-act="v-bossgo" data-v="' + esc(sid) + '">' + (won ? "Fight again" : "Try again") + "</button></div></div>");
  }

  /* ---------- quick fire ---------- */
  function quick() {
    if (!proOk()) return;
    H.loadingScreen("Quick fire", "Finding one question…");
    draw(2, "quick" + Date.now()).then(function (items) {
      var s = store(), td = H.today(), C = H.core && H.core();
      // Prefer one already due for review; else any.
      var due = items.filter(function (it) { var c = s.cards["p:" + (it._m || it.t) + ":" + it.id]; return c && c[3] <= td; });
      var it = (due.length ? due : items)[0];
      if (!it) { H.toast("Quick fire needs a connection the first time."); return H.rerender(); }
      H.run([it], "study", "Quick fire");
    }, function () { H.toast("Quick fire needs a connection the first time."); H.rerender(); });
  }

  /* ---------- voice mode ----------
     All speech goes through the lessons' natural voice (window.PREP_VOICE, Phonon 31M) when it can run on this
     phone, with the system voice as the fallback from the first word when it cannot, and for any single sentence
     it fails on. Text is shaped by the lessons' own sayText/sayChunks and the system voice is chosen by their
     bestVoice (prep-lessons.js PURE, loaded before this file), so Voice mode sounds like a lesson. */
  function tts() { try { var C = G.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.TextToSpeech || null; } catch (e) { return null; } }
  function phonon() { try { return G.PREP_VOICE || null; } catch (e) { return null; } }
  function phononOk() { var V = phonon(); try { return !!(V && V.available && V.available()); } catch (e) { return false; } }
  function canSpeak() { return !!(phononOk() || tts() || (G.speechSynthesis && G.SpeechSynthesisUtterance)); }
  // On-device speech: the native SpeechRecognition plugin through SMD_NATIVE.transcribe (it throws without the plugin),
  // else the Web Speech recognizer where the WebView has one.
  function nativeListen() { try { var C = G.Capacitor; return !!(G.SMD_NATIVE && G.SMD_NATIVE.transcribe && C && C.Plugins && C.Plugins.SpeechRecognition); } catch (e) { return false; } }
  function canListen() { return !!(nativeListen() || G.SpeechRecognition || G.webkitSpeechRecognition); }
  /* Whisper tiny, always listening (owner 2026-12-07). The Whisper plugin is in the iOS store build with continuous
     capture (flushTranscribe); Android and older builds use the system recogniser in turns. Each session decides ONCE,
     after the readiness check, which reader and which listener it uses, and keeps them: no switching mid-session. */
  var WH_MODEL = "tiny-q5_1";
  function whPlugin() { try { var C = G.Capacitor; return !!(G.SMD_NATIVE && G.SMD_NATIVE.transcribeWhisper && G.SMD_NATIVE.whisperCanFlush && G.SMD_NATIVE.whisperCanFlush() && C && C.getPlatform && C.getPlatform() === "ios"); } catch (e) { return false; } }
  // Resolves true when the listening model is on the phone (downloading it first, with progress, if needed).
  function whReady(V) {
    if (!whPlugin()) return Promise.resolve(false);
    var N = G.SMD_NATIVE;
    return N.whisperModelInstalled(WH_MODEL).then(function (r) {
      if (r && r.installed) return true;
      V.whPct = 0; dockPaint();
      return N.downloadWhisperModel(WH_MODEL, { onProgress: function (p) { if (P.voice === V) { V.whPct = p; dockPaint(); } } }).then(function () { V.whPct = null; return true; });
    }).then(null, function () { V.whPct = null; return false; });
  }
  function readyAll(V) {
    V.readyP = prepareVoice(V);
    // Live conversation first (store builds with the live engine), then Whisper turns, then the system recogniser.
    var lis = dupReady().then(function (d) { return d ? dupOpen(V).then(function (ok) { return ok ? "duplex" : whReady(V).then(function (w) { return w ? "live" : ""; }); }) : whReady(V).then(function (w) { return w ? "live" : ""; }); });
    V.allP = Promise.all([V.readyP, lis]).then(function (a) {
      if (P.voice !== V) return;
      V.mode = a[1] || (canListen() ? "turn" : "none");
      vlog("mode " + V.mode + " · voice " + (V.usePhonon ? "natural" : "system"));
      V.ready = true;
    });
  }
  /* The live mic (owner 2026-12-08, "shouting, nothing heard"): one Whisper turn at a time, ended by the plugin's own
     end-of-speech detector (the path MaiK Ask uses on the phone), so a whole "option A" is transcribed at once instead of
     one-second slices. After each phrase the mic opens again. A turn that never ends (steady noise) is closed at 8 s. */
  var LIVE_END = 700, LIVE_MAX = 8000;
  function liveStart(V) {
    if (V.mode !== "live" || P.voice !== V || V.lv || V.speaking) return;
    var N = G.SMD_NATIVE, lv = V.lv = { on: false, prev: V.lvPrev || "", prevAt: V.lvPrevAt || 0, cut: Date.now() };
    function alive() { return P.voice === V && V.lv === lv; }
    function again() { if (V.lv === lv) V.lv = null; G.clearTimeout(lv.max); if (P.voice === V && !V.speaking && V.mode === "live") G.setTimeout(function () { liveStart(V); }, 120); }
    try {
      N.transcribeWhisper({ model: WH_MODEL, language: "en", silenceEndpointMs: LIVE_END,
        onStateChange: function (st) { if (!alive()) return; if (st === "listening") { lv.on = true; lv.cut = Date.now(); V.lvFails = 0; dockPaint(); lv.max = G.setTimeout(function () { if (alive()) { try { N.stopWhisper(); } catch (e) {} } }, LIVE_MAX); } },
        onFinal: function (t) { if (!alive()) return; V.lvFails = 0; liveHeard(V, t, lv.cut); V.lvPrev = lv.prev; V.lvPrevAt = lv.prevAt; again(); },
        // One restart; a second failure in a row hands the session to the tap (said once, never flipping back and forth).
        onError: function () { if (!alive()) return; G.clearTimeout(lv.max); var f = (V.lvFails || 0) + 1; liveStop(V); if (f < 2) { V.lvFails = f; G.setTimeout(function () { liveStart(V); }, 400); } else { V.mode = "none"; dockPaint(); H.toast("The microphone stopped. Tap your answers, or tap Repeat to try again."); } } });
    } catch (e) { V.lv = null; V.mode = "none"; dockPaint(); return; }
  }
  function liveStop(V) {
    var lv = V && V.lv; if (!lv) return;
    V.lv = null; G.clearTimeout(lv.max);
    try { G.SMD_NATIVE.cancelWhisper(); } catch (e) {}
  }
  /* The mic is closed while the reader speaks (owner 2026-12-08): an open mic keeps iOS in its call mode, which sends
     the voice to the earpiece and lets the recogniser hear the reader. It re-opens as soon as reading ends. */
  // The mic opens a moment after reading, so back-to-back sentences never open and close it in between: that churn let a
  // stale "listening" from the closed session mark the new one open before it was (owner 2026-12-08: shouting, nothing heard).
  function liveFresh(V) { if (V.mode === "live") { liveStop(V); G.clearTimeout(V.lfT); V.lfT = G.setTimeout(function () { if (P.voice === V && !V.speaking) liveStart(V); }, 150); V.afterMic = true; } }
  /* Live conversation (owner 2026-12-08: "like live voice mode on Claude or Gemini, where people converse normally").
     Store builds with the live engine (Whisper plugin's LiveVoiceEngine, iOS 26+): the mic stays open for the whole
     session behind Apple's echo cancelling, the reader's voice plays through that same engine (so it is cancelled, and
     comes out of the loud speaker), and Apple's on-device recogniser streams words as they are spoken. Talking while it
     reads stops the reading (barge-in). A phrase is acted on when it settles (final) or holds still for DUP_SETTLE. */
  var DUP_SETTLE = 650, VLOG = [];
  function vlog(m) {
    VLOG.push(new Date().toISOString().slice(11, 23) + " " + m); if (VLOG.length > 400) VLOG.shift();
    try { if (G.console && G.console.info) G.console.info("[PN-voice] " + m); } catch (e) {}
  }
  function lvW() { try { var C = G.Capacitor; return C && C.getPlatform && C.getPlatform() === "ios" && C.Plugins && C.Plugins.Whisper || null; } catch (e) { return null; } }
  function dupReady() {
    var W = lvW(); if (!W || typeof W.liveAvailable !== "function") return Promise.resolve(false);
    try { return W.liveAvailable().then(function (r) { return !!(r && r.available); }, function () { return false; }); } catch (e) { return Promise.resolve(false); }
  }
  // Opens the engine; resolves true once it is listening (nothing is read before, or it would be lost), false on failure.
  function dupOpen(V) {
    return new Promise(function (res) {
      var done = false, to = G.setTimeout(function () { fin(false, "timeout"); }, 45000);
      function fin(ok, why) { if (done) return; done = true; G.clearTimeout(to); if (!ok) { vlog("live engine did not open: " + why); dupStop(V); } res(ok); }
      V.dupOpen = fin;
      dupStart(V);
    });
  }
  function dupStart(V) {
    var W = lvW(); if (!W || V.dup) return;
    var D = V.dup = { subs: [] }, lv = V.lv = { on: false, prev: "", prevAt: 0, cut: Date.now() };
    function cur() { return P.voice === V && V.dup === D; }
    function on(ev, fn) { try { var h = W.addListener(ev, function (d) { if (cur()) fn(d || {}); }); D.subs.push(h); } catch (e) {} }
    on("liveState", function (d) {
      vlog("state " + d.state);
      if (d.state === "listening") { lv.on = true; V.dupFails = 0; V.dupDl = false; if (V.dupOpen) { V.dupOpen(true); V.dupOpen = null; } }
      else if (d.state === "downloading") V.dupDl = true;
      else if (d.state === "interrupted" || d.state === "idle") { lv.on = false; if (d.state === "interrupted") dupRevive(V, D); }
      dockPaint();
    });
    on("liveText", function (d) { dupHeard(V, String(d.text || ""), !!d.final); });
    on("liveLevel", function (d) { V.micLvl = +d.level || 0; V.micAt = Date.now(); });
    on("liveError", function (d) { dupFail(V, d.code || "error", d.message || ""); });
    vlog("live engine start");
    try { W.liveStart({ locale: "en-IN" }).then(null, function (e) { dupFail(V, (e && e.code) || "start", String(e && e.message || "")); }); } catch (e) { dupFail(V, "start", String(e)); }
  }
  // An interruption (another app's voice prompt, a call) may never send its end: reopen the engine ourselves.
  function dupRevive(V, D) {
    G.clearTimeout(V.dupRv);
    V.dupRv = G.setTimeout(function () {
      if (P.voice !== V || V.dup !== D || V.muted || (V.lv && V.lv.on)) return;
      if (G.document && G.document.visibilityState === "hidden") return;
      vlog("reopening after an interruption"); dupStop(V); dupStart(V);
    }, 2500);
  }
  function dupStop(V) {
    var D = V && V.dup; if (!D) return;
    V.dup = null; V.lv = null; G.clearTimeout(V.dupT);
    D.subs.forEach(function (h) { try { if (h && h.remove) h.remove(); else if (h && h.then) h.then(function (x) { try { x.remove(); } catch (e) {} }); } catch (e) {} });
    try { lvW().liveStop(); } catch (e) {}
  }
  // A failed start or a dead recogniser: two restarts, then the session falls back to the tap (said once).
  function dupFail(V, code, msg) {
    vlog("error " + code + (msg ? " " + msg : ""));
    if (P.voice !== V) return;
    if (V.dupOpen) { var o = V.dupOpen; V.dupOpen = null; return o(false, code); }
    dupStop(V);
    if (code === "mic-permission-denied") { V.mode = "none"; dockPaint(); return H.toast("StewardMD may not use the microphone. Allow it in Settings, or tap your answers."); }
    var f = (V.dupFails || 0) + 1; V.dupFails = f;
    if (f < 3) { G.setTimeout(function () { if (P.voice === V && V.mode === "duplex" && !V.muted) dupStart(V); }, 700 * f); return; }
    V.mode = "none"; dockPaint(); H.toast("The microphone stopped. Tap your answers, or tap Repeat to try again.");
  }
  // Words as they stream in. While reading, real talk stops the reading; what the canceller leaves of the reader's own
  // sentence is never taken. A phrase acts when final, or when it has held still for DUP_SETTLE (the final then only
  // confirms it, so the same "next" never moves twice).
  var DUP_TAIL = 1500;
  function dupHeard(V, raw, fin) {
    var t = String(raw || "").replace(/\[[^\]]*\]|\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    if (fin) vlog("heard " + JSON.stringify(t));
    if (!t || V.muted) return;
    // The reader's own words leak past the canceller, during reading and as late finals just after: an echo is
    // dropped, and a barge-in is judged only on words it did not just say ("next step" read aloud is not "next").
    var said = (V.said || "") + " " + (V.cap || ""), tail = !V.speaking && Date.now() - (V.saidAt || 0) < DUP_TAIL;
    if ((V.speaking || tail) && echoOf(t, said)) return;
    if (V.speaking) {
      var own = {}; words(said).forEach(function (w) { own[w] = 1; });
      var rest = words(t).filter(function (w) { return !own[w]; }).join(" ");
      if (!rest) return;
      var r0 = V.r, it0 = r0 && r0.items[r0.i];
      if (!(it0 && talkPick(rest, it0)) && contentN(rest) < 2) return;
      vlog("barge-in " + JSON.stringify(t) + " during " + (V.speakingBlock || "speech"));
      V.barged = V.speakingBlock || "speech";
      V.tok++; hush(); V.speaking = false; V.speakingBlock = null; vst("listen");
    }
    V.heardTx = t.replace(/[.!?,]+$/, "").slice(-60); V.heardTxAt = Date.now(); V.live = !fin; dockPaint();
    G.clearTimeout(V.dupT);
    if (fin) {
      var k = dupKey(V, t);
      if (V.dupSkip && Date.now() - V.dupSkip.at < 3000 && V.dupSkip.k === k) { V.dupSkip = null; return; }
      V.dupSkip = null; dupAct(V, t); return;
    }
    V.dupT = G.setTimeout(function () { if (P.voice !== V) return; var k = dupAct(V, t); if (k) V.dupSkip = { at: Date.now(), k: k }; }, DUP_SETTLE);
  }
  function dupKey(V, t) {
    if (V.setup) return "s";
    var r = V.r, it = r && r.items[r.i], p = it && talkPick(t, it);
    return p ? (p.cmd || "k" + p.k) : null;
  }
  // Acts on one phrase; returns what it did (for the final's de-duplication) or null.
  function dupAct(V, t) {
    if (V.setup) { var S = V.setup; if (!S.wait) return null; setupHeard(V, t); return "s"; }
    var r = V.r; if (!r || r.done) return null;
    var i = r.i, it = r.items[i]; if (!it) return null;
    var p = talkPick(t, it);
    vlog("act " + JSON.stringify(t) + " -> " + (p ? (p.cmd || "option " + L[p.k]) : "nothing"));
    if (!p) {
      // Someone spoke over the reader and it was not a command: say what works, then carry on where it was.
      if (V.barged && contentN(t) >= 2) { var b = V.barged; V.barged = null; dupHelp(V, r, i, b); }
      return null;
    }
    V.barged = null;
    heardPaint(t);
    liveAct(V, r, i, p);
    return p.cmd || "k" + p.k;
  }
  function dupHelp(V, r, i, block) {
    var n = r.items[i].o.length;
    speak("Sorry, I did not get that. Say option " + optionRange(n) + ", next, why, or repeat.", function () {
      if (P.voice !== V || V.r !== r || r.i !== i) return;
      if (block === "fb" && r.ans[i] >= 0) voiceNext(V, r);
    }, "help");
  }
  // Everything a person might say to the question in front of them.
  function talkPick(t, it) {
    var c = talkCmd(t); if (c) return { cmd: c };
    var n = it.o.length, w = talkWords(t).join(" ");
    return textPick(t, it.o) || aliasPick(setupAl(), t, n) || (w ? parseVoice(w, it.o) : null) || livePick(t, n);
  }
  /* Said the option's own words: "3%" is the option "Approximately 3%", not option 3 (owner 2026-12-08). Only when
     the words carry content beyond a bare letter or number (a %, a unit, two or more words) and fit exactly one option. */
  function optWords(x) { return words(String(x || "").replace(/%/g, " percent ")); }
  function textPick(t, opts) {
    var h = optWords(t).filter(function (w) { return !LIVE_FILL[w] && !TALK_FILL[w] && w !== "is" && w !== "its" && w !== "it" && w !== "the" && w !== "answer"; });
    if (!h.length || h.some(function (w) { return liveCue(w) || LIVE_CMD[w]; })) return null;
    if (h.length === 1 && /^([a-e]|[0-9]+|one|two|three|four|five)$/.test(h[0])) return null;
    var hit = [];
    (opts || []).forEach(function (o, k) { var set = {}; optWords(o).forEach(function (w) { set[w] = 1; }); if (h.every(function (w) { return set[w]; })) hit.push(k); });
    return hit.length === 1 ? { k: hit[0] } : null;
  }
  function voiceNext(V, r) {
    V.tok++; hush();
    if (r.ans[r.i] !== -1) V.lastFb = { r: r, i: r.i, at: Date.now() };
    // Coming forward to a question read before (after "go back"), it is read again rather than left silent.
    var j = r.i + 1; if (V.step[j] && r.ans[j] < 0) V.step[j].asked = false; var nx = H.root().querySelector("[data-act=next]"); if (nx) return nx.click();
    // Study mode shows no Next button before an answer: move on directly.
    if (r.i < r.items.length - 1) { r.i++; H.rerender(); } else H.finish();
  }
  function explainText(it) {
    var ex = String(it.exp || (it.x && it.x.key) || "").replace(/\s+/g, " ").trim();
    var ss = ex.match(/[^.!?]+[.!?]+/g) || (ex ? [ex] : []);
    return ss.slice(0, 3).join(" ").trim();
  }
  function explainVoice(V, r, i) {
    var it = r.items[i];
    if (r.ans[i] < 0) {
      // Just moved on from an answered question: "why" means that one.
      var lf = V.lastFb;
      if (lf && lf.r === r && lf.i === i - 1 && Date.now() - lf.at < 30000 && r.ans[i - 1] !== -1) {
        var px = explainText(r.items[i - 1]); V.lastFb = null; V.tok++; hush(); sayStatus("Why");
        return speak([px ? "On the last question. " + px : "There is no explanation for the last question."], function () {
          if (P.voice !== V || V.r !== r || r.i !== i) return;
          var st = V.step[i] || (V.step[i] = {}); st.asked = false; voiceStep(r);
        }, "fb");
      }
      return speak("Please answer the question first.", function () {}, "help");
    }
    var ex = explainText(it);
    V.tok++; hush();
    sayStatus("Why");
    speak(ex ? [ex] : ["There is no explanation for this one."], function () { if (P.voice === V && V.r === r && r.i === i) voiceNext(V, r); }, "fb");
  }
  function revealVoice(V, r, i) {
    var it = r.items[i];
    if (r.ans[i] >= 0) return explainVoice(V, r, i);
    r.ans[i] = -2;
    V.tok++; hush();
    sayStatus("The answer is " + L[it.a]);
    var ex = explainText(it);
    speak(["The answer is " + L[it.a] + ", " + it.o[it.a] + "."].concat(ex ? [ex] : []), function () { if (P.voice === V && V.r === r && r.i === i) voiceNext(V, r); }, "fb");
  }
  function backVoice(V, r) {
    if (r.i <= 0) return speak("This is the first question.", function () {}, "help");
    V.tok++; hush();
    r.i--; V.step[r.i] = { asked: false, told: false };
    H.rerender();
  }
  // The reader's sentence through the live engine: Phonon's own rendering when it is the session's voice, else the
  // system voice rendered natively. Either way it is the engine that plays it, so the canceller can remove it.
  function dupSay(V, part, rate, after, live, sys) {
    var W = lvW(), PV = phonon(), over = false;
    if (!W || !V.lv || !V.lv.on) return sys();   // engine not listening (a call, a restart): say it the old way
    var wd = G.setTimeout(function () { vlog("say watchdog"); ok(); }, sayWatchdogMs(part, rate) + 5000);
    function ok() { if (over) return; over = true; G.clearTimeout(wd); V.sayEnv = null; after(); }
    function native() { try { W.liveSay({ text: part, rate: rate }).then(ok, ok); } catch (e) { ok(); } }
    if (V.usePhonon && PV && PV.render && PV.usable && PV.usable()) {
      PV.render(part).then(function (wave) {
        if (!live()) return ok();
        var Pu = PV._pure; V.sayEnv = Pu.envOf(wave); V.sayAt = Date.now(); V.sayRate = rate;
        return W.livePlay({ pcm: Pu.pcmB64(wave), sampleRate: Pu.SR, rate: rate }).then(ok, native);
      }).then(null, function () { if (!over) native(); });
    } else native();
  }
  // Five quick taps on the dock text copy the voice log (what was heard, when, and what it did) to send for debugging.
  function copyVoiceLog() {
    var V = P.voice, head = "StewardMD voice log " + new Date().toISOString() + " · mode " + (V ? V.mode : "off") + " · " + (G.navigator ? G.navigator.userAgent : "");
    var txt = head + "\n" + VLOG.join("\n");
    function ok() { try { G.SMD_HAPTICS && G.SMD_HAPTICS.success(); } catch (e0) {} H.toast("Voice log copied. Paste it to send it."); }
    try { G.navigator.clipboard.writeText(txt).then(ok, function () { H.toast("Could not copy the voice log."); }); } catch (e) { H.toast("Could not copy the voice log."); }
  }
  function liveHeard(V, t, from) {
    t = String(t || "").replace(/\[[^\]]*\]|\([^)]*\)/g, " ").trim();
    if (t) vlog("heard " + JSON.stringify(t));
    if (V.setup) { if (t) setupHeard(V, t); return; }
    var r = V.r; if (!t || !r || r.done) return;
    var i = r.i, it = r.items[i], lv = V.lv; if (!it || !lv) return;
    // No echo filter: the mic is closed while the reader speaks, and the filter threw away real answers ("option D"
    // matched the reader's last words "Option D. C8", owner 2026-12-08: never listens after a question).
    var now = Date.now();
    var p = aliasPick(setupAl(), t, it.o.length) || livePick(t, it.o.length);
    if (!p && lv.prev && now - lv.prevAt < 2200) p = livePick(lv.prev + " " + t, it.o.length);
    lv.prev = p ? "" : t; lv.prevAt = now;
    if (!p) return;
    heardPaint(t);
    liveAct(V, r, i, p);
  }
  function liveAct(V, r, i, p) {
    var st = V.step[i] || (V.step[i] = { asked: false, told: false }), answered = r.ans[i] >= 0;
    function goNext() { voiceNext(V, r); }
    if (p.cmd === "stop") return userStopVoice();
    if (p.cmd === "explain") return explainVoice(V, r, i);
    if (p.cmd === "reveal") return revealVoice(V, r, i);
    if (p.cmd === "back") return backVoice(V, r);
    if (p.cmd === "repeat") { V.tok++; hush(); if (answered) st.told = false; else st.asked = false; return voiceStep(r); }
    if (p.cmd === "next" || p.cmd === "skip") { if (!answered) r.ans[i] = -2; return goNext(); }
    if (p.cmd === "slower" || p.cmd === "faster") return spokenSpeed(p.cmd, r, i);
    if (p.k != null && !answered) { V.tok++; hush(); var b = H.root().querySelector('.pn-opt[data-k="' + p.k + '"]'); if (b) b.click(); }
  }
  /* One-time voice setup (owner 2026-12-08, like setting up Siri): the reader says a sample, then the user says five
     practice words. A word Whisper hears as something else ("often sea" for option C) is learned as this user's way of
     saying it and accepted from then on. Whisper's words for silence are never learned. */
  function aliasKey(t) { return words(t).filter(function (w) { return !LIVE_FILL[w]; }).join(" "); }
  function setupMatch(ph, t) {
    if (!ph.tgt) return words(t).some(function (w) { return SETUP_YES[w]; });
    var p = livePick(t, 5); return !!p && (ph.tgt.charAt(0) === "k" ? p.k === +ph.tgt.slice(1) : p.cmd === ph.tgt);
  }
  // Learn what was heard as this phrase, if it is short, not silence-talk and not already another command.
  function setupLearn(al, ph, t) {
    var key = aliasKey(t); if (!ph.tgt || !key || SETUP_HALL[key] || key.split(" ").length > 4 || livePick(t, 5)) return false;
    if (al[key] && al[key] !== ph.tgt) { delete al[key]; return false; }   // heard the same for two words: not trusted
    al[key] = ph.tgt; return true;
  }
  function aliasPick(al, t, n) {
    var v = al && al[aliasKey(t)]; if (!v) return null;
    if (v.charAt(0) !== "k") return { cmd: v };
    var k = +v.slice(1); return k < n ? { k: k } : null;
  }
  function setupAl() { try { var v = store().vset; return (v && v.al) || null; } catch (e) { return null; } }
  function setupStart(V, r) {
    var S = V.setup = { i: 0, got: 0, al: {}, t: "Voice setup", s: "Once, about half a minute" };
    paintVoiceBar();
    setupStep(V, r, S, 0, 0);
  }
  function setupStep(V, r, S, i, tries) {
    if (P.voice !== V || V.setup !== S) return;
    var ph = SETUP_PH[i]; if (!ph) return setupEnd(V, r, S);
    S.i = i; S.wait = false; S.t = "Say \u201C" + ph.label + "\u201D"; S.s = "Voice setup \u00B7 " + (i + 1) + " of " + SETUP_PH.length; dockPaint();
    speak(tries ? "I did not catch that. Say " + ph.say + ", a little louder." : ph.prompt || "Say " + ph.say + ".", function () {
      if (P.voice !== V || V.setup !== S) return;
      S.wait = true; dockPaint();
      G.clearTimeout(S.tm);
      S.tm = G.setTimeout(function () { if (P.voice !== V || V.setup !== S || !S.wait) return; S.wait = false; if (tries < 1) setupStep(V, r, S, i, 1); else setupStep(V, r, S, i + 1, 0); }, 9000);
    }, "setup");
  }
  function setupHeard(V, t) {
    var S = V.setup, r = V.r; if (!S || !S.wait || V.speaking) return;
    var raw = words(t).join(" "); if (!raw || SETUP_HALL[raw]) return;   // silence-talk: keep waiting ("yes" is filler elsewhere, so not aliasKey)
    var ph = SETUP_PH[S.i]; S.wait = false; G.clearTimeout(S.tm);
    heardPaint(t);
    if (setupMatch(ph, t) || setupLearn(S.al, ph, t) || !ph.tgt) S.got++;
    G.setTimeout(function () { setupStep(V, r, S, S.i + 1, 0); }, 700);
  }
  function setupSave(S, skipped) {
    var s = store(), old = (s.vset && s.vset.al) || {}, al = {}, k;
    for (k in old) al[k] = old[k]; for (k in S.al) al[k] = S.al[k];
    s.vset = { at: Date.now(), got: S.got, of: SETUP_PH.length, al: al }; if (skipped) s.vset.skip = 1; H.save();
  }
  function setupEnd(V, r, S) {
    if (P.voice !== V || V.setup !== S) return;
    G.clearTimeout(S.tm); V.setup = null;
    if (S.got) setupSave(S);   // nothing heard at all: set up again next time
    paintVoiceBar(); V.hello = true;
    var n = (r.items[r.i] && r.items[r.i].o.length) || 4;
    speak(S.got ? (V.mode === "duplex" ? "All set. Talk to me any time, even while I read. Say an option, next, why, or go back." : "All set. I listen whenever I stop reading. Say option " + optionRange(n) + ", next, repeat or stop.") :
      "I could not hear you. Check that StewardMD may use the microphone. You can tap your answers.", function () { voiceStep(r); }, "hello");
  }
  function setupSkip() {
    var V = P.voice, S = V && V.setup; if (!S) return;
    G.clearTimeout(S.tm); V.tok++; hush(); V.speaking = false; V.setup = null;
    setupSave(S, true); paintVoiceBar();
    if (V.r) voiceStep(V.r);
  }
  function lessonPure() { try { return (G.PREP_LESSONS && G.PREP_LESSONS._pure) || null; } catch (e) { return null; } }
  function sayChunksOf(text) { var P = lessonPure(); try { if (P && P.sayChunks) return P.sayChunks(text); } catch (e) {} return text ? [String(text)] : []; }
  function bestVoiceOf(voices) { var P = lessonPure(); try { if (P && P.bestVoice) return P.bestVoice(voices); } catch (e) {} return -1; }
  var sysIx = null;
  function sysVoiceIx(T) {
    if (sysIx !== null) return Promise.resolve(sysIx);
    if (!T.getSupportedVoices) { sysIx = -1; return Promise.resolve(-1); }
    return T.getSupportedVoices().then(function (r) { sysIx = bestVoiceOf(r && r.voices); return sysIx; }, function () { sysIx = -1; return -1; });
  }
  function webVoicePick() { try { var vs = G.speechSynthesis.getVoices ? G.speechSynthesis.getVoices() : [], i = bestVoiceOf(vs); return i >= 0 ? vs[i] : null; } catch (e) { return null; } }
  // The lessons' speed helpers and saved rate (store lsp.r): one speed for lessons and Voice mode.
  function speedsOf() { var P = lessonPure(); return (P && P.SPEEDS) || [0.75, 1, 1.25, 1.5, 1.75, 2]; }
  function nextSpeedOf(r) { var P = lessonPure(); if (P && P.nextSpeed) return P.nextSpeed(r); var ss = speedsOf(), i = ss.indexOf(r); return ss[(i + 1) % ss.length]; }
  function speedLabelOf(r) { var P = lessonPure(); if (P && P.speedLabel) return P.speedLabel(r); return String(r).replace(/^0\./, ".") + "x"; }
  function voiceRate() { try { var s = store(); return (s && s.lsp && +s.lsp.r) || 1; } catch (e) { return 1; } }
  function setVoiceRate(r) { try { var s = store(); if (!s.lsp) s.lsp = { r: 1, au: 0 }; s.lsp.r = r; H.save(); } catch (e) {} }
  // The dock's dots follow what voice is doing: speak, listen, think, idle (owner 2026-12-07: Gemini-like, not a top bar).
  var vstLast = "idle";
  function vst(st) { vstLast = st; dockPaint(); }
  function sayStatus(t) { if (P.voice) P.voice.title = t; var el = H && H.root && H.root().querySelector("#pvVoiceT"); if (el) el.textContent = t; dockPaint(); }
  function hush() {
    try { if (P.voice && P.voice.dup) lvW().liveHush(); } catch (e) {}
    try { var V = phonon(); if (V && V.stop) V.stop(); } catch (e) {}
    try { var T = tts(); if (T && T.stop) T.stop().catch(function () {}); else if (G.speechSynthesis) G.speechSynthesis.cancel(); } catch (e) {}
  }
  /* Like the lessons' naturalStart: a voice saved before loads quietly; a first download shows its progress in
     Voice mode's own card and reading waits for it. Resolves true when Phonon will read. Leaving meanwhile
     (P.voice no longer V) resolves false and nothing is spoken afterwards. */
  function prepareVoice(V) {
    var PV = phonon();
    var snap = PV ? { available: phononOk(), state: PV.state ? PV.state() : "", usable: !!(PV.usable && PV.usable()) } : { available: false, state: "", usable: false };
    var choice = voiceChoice(snap);
    if (choice === "system") { V.usePhonon = false; return Promise.resolve(false); }
    if (choice === "phonon") { V.usePhonon = true; return Promise.resolve(true); }
    var show = !(PV.saved && PV.saved());
    if (show) V.dl = PV.progress ? PV.progress() : 0;
    return PV.download(show ? function (p) { if (P.voice === V) { V.dl = p; voiceDlPaint(); } } : null).then(function () {
      V.dl = null; voiceDlPaint();
      V.usePhonon = !!(PV.usable && PV.usable());
      return V.usePhonon;
    }, function () { V.dl = null; voiceDlPaint(); V.usePhonon = false; return false; });
  }
  function voiceDlPaint() { dockPaint(); }
  // One sentence on the system voice (the lessons' bestVoice choice); done runs on end, on error or on watchdog.
  // alive, when given, is checked again right before speaking: sysVoiceIx resolves async, and a session
  // stopped meanwhile must never start a sentence.
  function systemSay(part, done, alive, rate) {
    var settled = false, wd = G.setTimeout(fin, sayWatchdogMs(part, rate) + 4000);
    function fin() { if (settled) return; settled = true; G.clearTimeout(wd); done(); }
    try {
      var T = tts();
      if (T) { sysVoiceIx(T).then(function (vi) { if (alive && !alive()) { fin(); return; } var o = { text: part, lang: "en-IN", rate: rate || 1, pitch: 1, volume: 1, category: "playback" }; if (vi >= 0) o.voice = vi; return T.speak(o); }).then(fin, fin); return; }
      if (G.speechSynthesis && G.SpeechSynthesisUtterance) {
        if (alive && !alive()) { fin(); return; }
        var u = new G.SpeechSynthesisUtterance(part), wv = webVoicePick();
        u.lang = "en-IN"; u.rate = rate || 1; if (wv) { u.voice = wv; u.lang = wv.lang || u.lang; }
        u.onend = fin; u.onerror = fin;
        G.speechSynthesis.speak(u); return;
      }
    } catch (e) {}
    G.setTimeout(fin, 50);
  }
  /* Speak a text (or a list of segments, so "Option B." stays with its option) a chunk at a time through Phonon,
     the next chunk rendered ahead; a chunk Phonon fails on, or one that overruns its watchdog, is read by the
     system voice and reading carries on. done fires only while this speak is still the session's current one. */
  function speak(text, done, block) {
    var V = P.voice; if (!V) return;
    var tok = ++V.tok, rate = voiceRate();
    V.speakingBlock = block || null; V.speaking = true; vst("speak");
    var fin = function () {
      if (P.voice !== V || tok !== V.tok) return;
      V.speakingBlock = null; V.speaking = false; V.saidAt = Date.now();
      liveFresh(V); dockPaint(); done();
    };
    hush();
    var dup = V.mode === "duplex";
    G.clearTimeout(V.lfT); var micWas = !dup && !!V.lv; if (!dup) liveStop(V);
    var segs = Object.prototype.toString.call(text) === "[object Array]" ? text : [text], chunks = [];
    segs.forEach(function (s) { sayChunksOf(s).forEach(function (c) { chunks.push(c); }); });
    chunks = joinOptionChunks(chunks);
    if (!chunks.length) { G.setTimeout(fin, 30); return; }
    var idx = 0;
    function next() {
      if (P.voice !== V || tok !== V.tok) return;
      if (idx >= chunks.length) { fin(); return; }
      var part = chunks[idx++], settled = false, routed = false;
      V.said = (chunks[idx - 2] || "") + " " + part; V.saidAt = Date.now(); V.cap = part; dockPaint();
      function after() { if (settled) return; settled = true; G.setTimeout(next, idx >= chunks.length ? 0 : 120); }
      function sys() { if (routed) return; routed = true; systemSay(part, after, function () { return P.voice === V && tok === V.tok; }, rate); }
      var PV = phonon();
      if (dup) { try { if (chunks[idx] && V.usePhonon && PV && PV.prefetch) PV.prefetch(chunks[idx], rate); } catch (e) {} routed = true; return dupSay(V, part, rate, after, function () { return P.voice === V && tok === V.tok; }, function () { routed = false; sys(); }); }
      if (!V.usePhonon || !PV || !(PV.usable && PV.usable())) { sys(); return; }
      try { if (V.afterMic) { V.afterMic = false; PV.unlock(); } } catch (e) {}   // the mic session may have quieted <audio>; re-prime it
      try { if (chunks[idx]) PV.prefetch(chunks[idx], rate); } catch (e) {}
      // One voice per session (owner 2026-12-07: no switching to the phone voice and back). A stalled sentence is tried
      // once more on the natural voice; only a second failure moves the rest of the session to the phone voice.
      (function attempt(n) {
        var over = false, wd = G.setTimeout(function () { try { PV.stop(); } catch (e) {} bad(); }, sayWatchdogMs(part, rate));
        function ok() { if (over || routed) return; over = true; routed = true; G.clearTimeout(wd); after(); }
        function bad() {
          if (over || routed) return; over = true; G.clearTimeout(wd);
          if (P.voice !== V || tok !== V.tok) return;
          if (n < 1) return attempt(n + 1);
          V.usePhonon = false; sys();
        }
        try { PV.say(part, rate).then(ok, bad); } catch (e) { bad(); }
      })(0);
    }
    // A closed mic needs a moment to hand the audio back to the main speaker before the first sentence.
    function go() { if (V.usePhonon == null && V.readyP) V.readyP.then(function (ok) { if (P.voice !== V || tok !== V.tok) return; if (V.usePhonon == null) V.usePhonon = !!ok; next(); }); else next(); }
    if (micWas) { V.afterMic = true; G.setTimeout(go, 250); } else go();
  }
  function stopListen(V) { V.listening = false; G.clearTimeout(V.lt); G.clearTimeout(V.gt); G.clearTimeout(V.pt); if (V.stopL) { try { V.stopL(); } catch (e) {} V.stopL = null; } }
  function listen(done) {
    var V = P.voice; if (!V) return;
    var got = false, fin = function (t, err) { if (got) return; got = true; V.listening = false; stopListen(V); V.afterMic = true; vst("idle"); if (P.voice === V) done(String(t || ""), err || ""); };
    function hint(t) { var el = H.root().querySelector("#pvVoiceT"); if (el && t) el.textContent = "Listening… \u201C" + String(t).slice(0, 60) + "\u201D"; }
    // A partial commits only from its top-ranked text, never from a lower-ranked alternative, and only once
    // the whole transcript has settled (partialVote). The V.pt timer fires the commit with no further
    // partial arriving, which is the only answer path on iPhone, where silence sends no final.
    function partial(t) {
      if (got || !t) return;
      V.heard = t; V.heardAt = Date.now(); hint(t);
      var vote = partialVote(V.seen, t, V.opts, Date.now());
      V.seen = vote.seen;
      G.clearTimeout(V.pt);
      if (vote.commit) { fin(t); return; }
      if (vote.seen) armSettle((vote.seen.ms || PARTIAL_MS) + 30);
    }
    function armSettle(ms) {
      G.clearTimeout(V.pt);
      V.pt = G.setTimeout(function () {
        if (got || P.voice !== V) return;
        var v2 = partialVote(V.seen, V.heard, V.opts, Date.now());
        V.seen = v2.seen;
        if (v2.commit) { fin(V.heard); return; }
        if (v2.seen) armSettle(Math.max(10, (v2.seen.at + (v2.seen.ms || PARTIAL_MS)) - Date.now()));
      }, ms);
    }
    V.listening = true; vst("listen");
    try {
      if (nativeListen()) {
        V.stopL = G.SMD_NATIVE.transcribe({ language: "en-IN", onDevice: "prefer", partialResults: true, maxResults: 5,
          onPartial: function (t) { partial(t); },
          onMatches: function (ms) { if (ms && ms.length) partial(String(ms[0])); },
          // Only this final event's own text: alternatives from an earlier partial are stale and once
          // resurrected the wrong answer ("a kidney problem I think" + a stale "a" recorded A).
          onFinal: function (t) { fin(t); },
          // A recogniser error (permission, busy mic, no on-device en-IN) is not a heard-nothing miss:
          // it must not burn a miss or speak over a broken mic; the caller waits for a tap or Repeat.
          onError: function () { fin("", "error"); } });
      } else {
        var SR = G.SpeechRecognition || G.webkitSpeechRecognition, rec = new SR();
        rec.lang = "en-IN"; rec.interimResults = true; rec.maxAlternatives = 3;
        rec.onresult = function (e) {
          var res = e.results[e.results.length - 1], alts = [];
          for (var i = 0; i < res.length; i++) alts.push(res[i].transcript);
          if (res.isFinal === false) partial(alts[0]); else fin(pickAlternative(alts, V.opts));
        };
        rec.onerror = function () { fin(V.heard || ""); }; rec.onend = function () { fin(V.heard || ""); };
        V.stopL = function () { try { rec.stop(); } catch (e) {} };
        rec.start();
      }
    } catch (e) { return fin("", "error"); }
    // About 10 s to think; a word still arriving at the limit buys a little more rather than being cut off.
    V.lt = G.setTimeout(function check() {
      if (got) return;
      if (V.heard && Date.now() - (V.heardAt || 0) < 1000 && !V.extended) { V.extended = true; V.lt = G.setTimeout(check, 2000); return; }
      fin(V.heard || "");
    }, 10000);
  }
  /* Voice on any practice set (owner 2026-12-07: "voice mode for all with mic icon, any MCQ"): the mic in the question
     bar of a study-mode run turns this run into a voice run, from the question on screen, with the same reader and
     listener as Voice mode. Not in a timed test (no feedback to read) or a run already speaking. */
  var MIC = '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>';
  function micHtml(r) {
    if (!r || r.done || r.mode === "exam" || !canSpeak()) return "";
    if ((P.voice && P.voice.r === r) || (P.voiceOff && P.voiceOff.r === r)) return "";   // its voice bar is already there
    return '<button type="button" class="pn-ib" data-act="v-voicehere" aria-label="Voice: hear the question, say the answer">' + ic(MIC, 20) + "</button>";
  }
  function voiceHere() {
    var r = H && H.run_ && H.run_();
    if (!r || r.done || r.mode === "exam") return;
    if (P.voice) stopVoice();
    var was = r.onRender;
    if (was !== voiceStep) r.onRender = was ? function (x) { try { was(x); } catch (e) {} voiceStep(x); } : voiceStep;
    P.voiceOff = { r: r, step: {} };
    resumeVoice();   // unlocks audio inside this tap, reads the question on screen (or its feedback when answered)
    var root = H.root && H.root(), b = root && root.querySelector('[data-act="v-voicehere"]');
    if (b && P.voice) b.parentNode.removeChild(b);   // the voice bar takes over; the next paint leaves it out too
  }
  function startVoice() {
    // Synchronous inside the row's tap (prep.js forwards the click straight here): iOS only unlocks audio in the gesture.
    var PV0 = phonon();
    if (PV0 && PV0.available && PV0.available()) { try { PV0.unlock(); } catch (e) {} }
    if (!canSpeak()) return H.toast("Voice mode needs speech on this phone.");
    if (!proOk()) return;
    if (P.voice) stopVoice();
    var V = P.voice = { tok: 0, step: {}, listen: canListen(), heard: "", heardAt: 0, opts: [], dl: null, usePhonon: null, readyP: null, listening: false, speakingBlock: null };
    readyAll(V);
    H.loadingScreen("Voice mode", "Picking 10 questions…");
    draw(3, "voice" + Date.now()).then(function (items) {
      if (P.voice !== V) return;   // left while loading or downloading: nothing starts
      items = items.slice(0, 10);
      if (!items.length) { stopVoice(); H.toast("Voice mode needs a connection the first time."); return H.rerender(); }
      H.run(items, "study", "Voice mode", { onRender: voiceStep });
    }, function () { if (P.voice !== V) return; stopVoice(); H.toast("Voice mode needs a connection the first time."); H.rerender(); });
  }
  // Full clear (leaving or finishing): no voice bar on any later screen or run.
  function stopVoice() {
    var V = P.voice; P.voiceOff = null; vdockOff(); if (!V) return;
    P.voice = null;
    V.tok++; stopListen(V); liveStop(V); hush(); dupStop(V);
    try { var PV = phonon(); if (PV && PV.release) PV.release(); } catch (e) {}   // as the lessons do on leaving
  }
  // The Stop voice button / spoken "stop": the session ends (and release()s, like leaving), but the bar
  // stays for the rest of this run as "Voice off" with Start voice, across re-renders.
  function userStopVoice() {
    var V = P.voice; if (!V) return;
    P.voiceOff = { r: V.r || (H && H.run_ ? H.run_() : null), step: V.step || {} };
    P.voice = null;
    V.tok++; stopListen(V); liveStop(V); hush(); dupStop(V);
    try { var PV = phonon(); if (PV && PV.release) PV.release(); } catch (e) {}
    paintVoiceBar();
  }
  // Start voice after stopping: the same run and questions, answers kept. unlock() runs synchronously
  // in the tap; a saved voice loads again quietly through prepareVoice (no download card when saved).
  function resumeVoice() {
    var PV0 = phonon();
    if (PV0 && PV0.available && PV0.available()) { try { PV0.unlock(); } catch (e) {} }
    var off = P.voiceOff; if (!off || !off.r) return;
    var r = off.r;
    if ((H.run_ && H.run_()) !== r || r.done) { P.voiceOff = null; return; }
    if (!canSpeak()) return H.toast("Voice mode needs speech on this phone.");
    var V = P.voice = { tok: 0, step: off.step || {}, listen: canListen(), heard: "", heardAt: 0, opts: [], dl: null, usePhonon: null, readyP: null, r: r, listening: false, speakingBlock: null };
    P.voiceOff = null;
    readyAll(V);
    paintVoiceBar();
    var st = V.step[r.i] || (V.step[r.i] = { asked: false, told: false });
    if (r.ans[r.i] < 0) st.asked = false; else st.told = false;   // an unanswered question is read again; an answered one retells its feedback and moves on
    voiceStep(r);
  }
  // Repeat: stop speech and mic, clear the miss count, then re-read (the question, or the feedback after
  // answering, which advances as usual). Also the way back from "Tap your answer" after backgrounding.
  function repeatVoice() {
    var PV0 = phonon();
    if (PV0 && PV0.available && PV0.available()) { try { PV0.unlock(); } catch (e) {} }
    var V = P.voice; if (!V || !V.r) return;
    var r = V.r, i = r.i; if (r.done) return;
    var st = V.step[i] || (V.step[i] = { asked: false, told: false });
    V.muted = false;
    V.lgen = (V.lgen || 0) + 1;   // a final still owed by the stopped recogniser must not answer now
    V.tok++; stopListen(V); hush();
    st.miss = 0;
    if (V.ready && V.mode === "none" && whPlugin()) V.mode = "live";
    if (V.ready && V.mode === "live" && !V.lv) { V.lvFails = 0; liveStart(V); }
    if (V.ready && V.mode === "duplex" && !V.dup) { V.dupFails = 0; dupStart(V); }
    if (r.ans[i] < 0) st.asked = false; else st.told = false;
    voiceStep(r);
  }
  // The speed button: lessons' next step, same saved rate. Only saves while listening; during reading it
  // restarts the current block at the new speed (tok + hush, so nothing overlaps or goes stale).
  function cycleVoiceSpeed() {
    setVoiceRate(nextSpeedOf(voiceRate()));
    paintVoiceBar();
    var V = P.voice; if (!V || V.listening) return;
    if (V.speakingBlock === "ask" || V.speakingBlock === "fb") {
      var r = V.r, block = V.speakingBlock; if (!r) return;
      V.tok++; stopListen(V); hush();
      if (block === "ask") speakAsk(r, r.i); else speakFb(r, r.i);
    }
  }
  // Spoken slower/faster: one clamped step, a brief status only (no spoken sentence), then listen again.
  function spokenSpeed(cmd, r, i) {
    var ss = speedsOf(), ix = ss.indexOf(voiceRate()); if (ix < 0) ix = ss.indexOf(1);
    var n = cmd === "slower" ? Math.max(0, ix - 1) : Math.min(ss.length - 1, ix + 1);
    setVoiceRate(ss[n]);
    paintVoiceBar();
    sayStatus((cmd === "slower" ? "Slower \u00B7 " : "Faster \u00B7 ") + speedLabelOf(ss[n]));
    var V = P.voice; if (!V) return;
    if (V.mode === "live" || V.mode === "duplex") return;
    G.clearTimeout(V.gt);
    V.gt = G.setTimeout(function () { doListen(r, i); }, 900);
  }
  /* The voice dock (owner 2026-12-07, after Gemini Live): one dark pill at the foot of the screen. A light flows along its
     lower edge and follows the state (bright and quick while listening, gentle while reading, a shimmer while working
     out what was said, still when off). Inside: the state, then the words just heard. Speed, Repeat and Stop beside. */
  var VI = { rep: '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 9M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15M4 20v-5h5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>' };
  function dockText() {
    var V = P.voice;
    if (!V) return { t: "Voice off", s: "Tap the mic to start again", st: "off" };
    if (!V.ready) {
      var bits = [];
      if (V.dl != null) bits.push("Natural voice " + Math.round(V.dl * 100) + "%");
      if (V.whPct != null) bits.push("Listening model " + Math.round(V.whPct * 100) + "%");
      if (V.dupDl) bits.push("Downloading English speech for listening");
      return { t: "Getting voice ready", s: bits.length ? bits.join(" \u00B7 ") : "Checking the voice and the microphone", st: "think" };
    }
    if (V.setup) {
      var S = V.setup;
      if (!S.wait && V.heardTx && Date.now() - V.heardTxAt < 1500) return { t: "\u201C" + V.heardTx + "\u201D", s: "Got it", st: "heard" };
      if (V.speaking && V.cap) return { t: V.cap, s: S.s, st: "speak" };
      return { t: S.t, s: S.wait ? S.s + " \u00B7 listening" : S.s, st: S.wait && V.lv && V.lv.on ? "listen" : "think" };
    }
    var n = V.opts && V.opts.length || 4, hint = V.mode === "duplex" ? (V.lv && V.lv.on ? "Say an option, next, why, or just talk" : "Opening the microphone")
      : V.mode === "live" ? (V.lv && V.lv.on ? "Say option " + optionRange(n) + ", or next" : "Opening the microphone")
      : V.mode === "turn" ? "Say option " + optionRange(n) + " when asked" : "Tap your answer";
    var fresh = V.heardTx && Date.now() - V.heardTxAt < 4000, on = (V.mode === "live" || V.mode === "duplex") && V.lv && V.lv.on;
    // The words being said are the headline: the sentence as it is read, then what was heard; the state sits under it.
    if (fresh && !V.speaking) return { t: "\u201C" + V.heardTx + (V.live ? "\u2026" : "") + "\u201D", s: V.live ? "Listening" : "Heard you", st: V.live ? "listen" : "heard" };
    if (V.speaking && V.cap) return { t: V.cap, s: V.mode === "duplex" ? "Reading \u00B7 talk any time" : V.mode === "live" ? "Reading \u00B7 I listen when I pause" : "Reading", st: "speak" };
    return { t: V.title || "Voice mode", s: hint, st: V.speaking ? "speak" : on ? "listen" : vstLast };
  }
  function dockPaint() {
    var root = H && H.root && H.root(), d = root && root.querySelector("#pvVoice"); if (!d) return;
    var x = dockText(), t = d.querySelector("#pvVoiceT"), sb = d.querySelector("#pvVoiceS");
    if (t && t.textContent !== x.t) t.textContent = x.t;
    if (sb && sb.textContent !== x.s) sb.textContent = x.s;
    d.setAttribute("data-st", x.st);
    waveRun();
  }
  /* The sea at the foot (owner 2026-12-07: "moving like sea waves, high as per voice; if silent, a river, no waves").
     Three layered swells on a canvas behind the dock. Their height follows the voice: the natural voice's real loudness
     frame by frame (PREP_VOICE.level), a speech-like swell for the phone voice, a surge when your words are heard. The
     water rises with the voice and settles back to a still river in silence. Runs only while the dock is on screen. */
  var WV = { raf: 0, a: 0, ph: 0, last: 0 };
  function waveTarget(now) {
    var V = P.voice; if (!V) return 0;
    if (V.speaking) {
      var PV = phonon(), lv = V.mode === "duplex" ? (V.sayEnv ? V.sayEnv[Math.floor((now - V.sayAt) * (V.sayRate || 1) / 20)] || 0 : -1) : V.usePhonon && PV && PV.level ? PV.level() : -1, k = now / 1000;
      return lv >= 0 ? 0.12 + 0.8 * lv : 0.3 + 0.4 * Math.abs(Math.sin(k * 6.3) * Math.sin(k * 2.1 + 1));
    }
    if (V.heardTxAt && now - V.heardTxAt < 1600) return 0.85 * Math.exp(-(now - V.heardTxAt) / 650);
    if (V.mode === "duplex" && V.micAt && now - V.micAt < 400) return Math.min(0.85, 0.06 + V.micLvl * 9);   // the river follows your voice
    return V.ready ? 0.04 : 0.12;
  }
  // A medium-viscosity liquid: two canvases. The back one is blurred light (three colours blending additively, the glow);
  // the front one is the liquid itself, shaded deeper towards the floor, with a soft sheen along its crest.
  var WC = [["66,205,181", "74,140,255", "130,110,255"], ["74,140,255", "66,205,181", "120,230,210"], ["130,110,255", "74,140,255", "66,205,181"]];
  function waveY(u, q, ph, base, amp) { return base - amp * (0.7 * Math.sin(u * q + ph) + 0.3 * Math.sin(u * q * 1.7 - ph * 0.8 + 1.3)); }
  function waveShape(x, w, h, q, ph, base, amp) {
    x.beginPath(); x.moveTo(0, h);
    for (var px = 0; px <= w + 10; px += 10) x.lineTo(px, waveY(px / w * Math.PI * 2, q, ph, base, amp));
    x.lineTo(w, h); x.closePath();
  }
  function waveDraw(c) {
    var now = Date.now(), r = G.devicePixelRatio > 1 ? 2 : 1, w = c.clientWidth * r, h = c.clientHeight * r, f = c.nextSibling;
    if (!w || !h) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    if (f && (f.width !== w || f.height !== h)) { f.width = w; f.height = h; }
    var dark = G.document.body.classList.contains("dark"), dt = WV.last ? Math.min(64, now - WV.last) : 16, tg = waveTarget(now);
    WV.last = now;
    WV.a += (tg - WV.a) * (tg > WV.a ? 0.12 : 0.03);   // thick liquid: swells a little behind the voice, settles slowly
    WV.ph += dt / 1000 * (0.35 + 1.5 * WV.a);
    var a = WV.a, base = h * (0.94 - 0.4 * a), amp = h * (0.016 + 0.2 * a), x = c.getContext("2d"), j, k;
    x.clearRect(0, 0, w, h); x.globalCompositeOperation = dark ? "lighter" : "source-over";
    for (j = 0; j < 3; j++) {   // the glow: wide, blurred by CSS, colours sliding past each other
      var gl = x.createLinearGradient(0, 0, w, 0), sh = (WV.ph * 0.06 * (j + 1)) % 1;
      for (k = 0; k < 3; k++) gl.addColorStop((k / 2 + sh) % 1 || 0, "rgba(" + WC[j][k] + "," + (dark ? 0.36 : 0.4) + ")");
      x.fillStyle = gl; waveShape(x, w, h, 0.9 + j * 0.45, WV.ph * (0.8 + j * 0.25) + j * 2.1, base - h * 0.06 + j * h * 0.03, amp * 1.25);
      x.fill();
    }
    if (!f) return;
    var y = f.getContext("2d"), top = base - amp, body = y.createLinearGradient(0, top, 0, h), sheen = y.createLinearGradient(0, 0, w, 0), ph = WV.ph * 0.9;
    y.clearRect(0, 0, w, h);
    body.addColorStop(0, dark ? "rgba(90,200,215,.55)" : "rgba(120,215,225,.55)");
    body.addColorStop(0.5, dark ? "rgba(40,110,190,.5)" : "rgba(95,150,240,.42)");
    body.addColorStop(1, dark ? "rgba(20,40,90,.65)" : "rgba(70,110,220,.38)");
    y.fillStyle = body; waveShape(y, w, h, 1.15, ph, base, amp); y.fill();
    sheen.addColorStop(0, "rgba(255,255,255,0)"); sheen.addColorStop(0.3 + 0.2 * Math.sin(ph * 0.4), "rgba(255,255,255," + (0.35 + 0.4 * a) + ")"); sheen.addColorStop(1, "rgba(255,255,255,0)");
    y.strokeStyle = sheen; y.lineWidth = 1.5 * r; y.beginPath();
    for (var px = 0; px <= w + 10; px += 10) { var yy = waveY(px / w * Math.PI * 2, 1.15, ph, base, amp); if (px) y.lineTo(px, yy); else y.moveTo(px, yy); }
    y.stroke();
  }
  function waveRun() {
    var root0 = H && H.root && H.root(), c0 = root0 && root0.querySelector("#pvVoice .pv-vwave");
    if (c0 && !WV.raf) waveDraw(c0);   // paint now too, so the water shows even before the next frame
    if (WV.raf || !G.requestAnimationFrame) return;
    var still = G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches;
    WV.raf = G.requestAnimationFrame(function step() {
      var root = H && H.root && H.root(), c = root && root.querySelector("#pvVoice .pv-vwave");
      if (!c || G.document.hidden) { WV.raf = 0; WV.last = 0; return; }
      if (still) { WV.a = 0.04; WV.ph = 1; WV.last = 0; waveDraw(c); WV.raf = 0; return; }   // reduced motion: a still river
      waveDraw(c);
      WV.raf = G.requestAnimationFrame(step);
    });
  }
  function heardPaint(t) { var V = P.voice; if (!V) return; V.heardTx = String(t).replace(/[.!?,]+$/, "").slice(0, 60); V.heardTxAt = Date.now(); dockPaint(); G.setTimeout(dockPaint, 4100); }
  function paintVoiceBar() {
    var root = H && H.root && H.root(), d = root && root.querySelector("#pvVoice"); if (!d) return;
    var off = !P.voice, rate = voiceRate();
    root.classList.toggle("pv-von", !off);
    d.innerHTML = '<div class="pv-vpill pv-vbtns"><canvas class="pv-vwave" aria-hidden="true"></canvas><canvas class="pv-vwave pv-vliq" aria-hidden="true"></canvas>' +
      '<button type="button" class="pv-vb pv-vspd" data-act="v-voicespeed" aria-label="Reading speed ' + rate + ' times, change">' + esc(speedLabelOf(rate)) + "</button>" +
      '<span class="pv-vtx" role="status" aria-live="polite" data-act="v-vlog"><span id="pvVoiceT"></span><span id="pvVoiceS"></span></span>' +
      (off ? '<button type="button" class="pv-vb pv-vgo" data-act="v-voicestart" aria-label="Start voice">' + ic(VI.mic, 20) + "</button>"
        : P.voice.setup ? '<button type="button" class="pv-vb pv-vskip" data-act="v-vsetskip" aria-label="Skip voice setup">Skip</button><button type="button" class="pv-vb pv-vx" data-act="v-voicestop" aria-label="Stop voice">' + ic(VI.x, 20) + "</button>"
        : '<button type="button" class="pv-vb" data-act="v-voicerepeat" aria-label="Repeat">' + ic(VI.rep, 20) + '</button><button type="button" class="pv-vb pv-vx" data-act="v-voicestop" aria-label="Stop voice">' + ic(VI.x, 20) + "</button>") +
      "</div>";
    dockPaint();
  }
  function vdockOff() {
    var root = H && H.root && H.root(); if (!root) return;
    root.classList.remove("pv-von");
    var d = root.querySelector("#pvVoice"); if (d) d.parentNode.removeChild(d);
    try { if (G.PREP_BUDDY && G.PREP_BUDDY.place) G.PREP_BUDDY.place(); } catch (e) {}
  }
  function ensureVoiceBar() {
    var root = H.root();
    if (root.querySelector(".pn-bar") && !root.querySelector("#pvVoice")) {
      root.insertAdjacentHTML("beforeend", '<div class="pv-vdock" id="pvVoice"></div>');
      paintVoiceBar();
      try { if (G.PREP_BUDDY && G.PREP_BUDDY.place) G.PREP_BUDDY.place(); } catch (e) {}   // the MaiK buddy stands on the dock
    } else dockPaint();
  }
  function speakAsk(r, i) {
    var V = P.voice, it = r.items[i]; if (!V || !it) return;
    V.opts = it.o;
    sayStatus("Reading the question");
    speak([it.q + "."].concat(it.o.map(function (o, k) { return "Option " + L[k] + ". " + o + "."; })), function () {
      if (P.voice !== V || V.r !== r || r.i !== i) return;
      if (r.ans[i] >= 0) return;
      if (V.mode === "live" || V.mode === "duplex") return sayStatus("Listening");
      if (V.mode !== "turn") return sayStatus("Tap your answer");
      doListen(r, i);
    }, "ask");
  }
  function speakFb(r, i) {
    var V = P.voice, it = r.items[i]; if (!V || !it) return;
    stopListen(V);
    var ok = r.ans[i] === it.a, why = firstSentence(it.exp || (it.x && it.x.key), 240);
    sayStatus(ok ? "Right" : "The answer is " + L[it.a]);
    speak([(ok ? "Right. " : "Not quite. The answer is " + L[it.a] + ", " + it.o[it.a] + ". "), why], function () {
      if (P.voice !== V || V.r !== r || r.i !== i) return;
      V.lastFb = { r: r, i: i, at: Date.now() };
      var nx = H.root().querySelector("[data-act=next]"); if (nx) nx.click();
    }, "fb");
  }
  // The mic opens only once playback has fully ended, with a short gap so the voice's own tail is not heard.
  function doListen(r, i) {
    var V = P.voice; if (!V || V.muted) return;
    var it = r.items[i]; if (!it) return;
    var st = V.step[i] || (V.step[i] = { asked: false, told: false });
    if (V.r !== r || r.i !== i || r.ans[i] >= 0) return;
    sayStatus(listenText(it.o.length));
    V.heard = ""; V.seen = null; V.extended = false;
    var gen = (V.lgen = (V.lgen || 0) + 1);
    V.gt = G.setTimeout(function () {
      if (P.voice !== V || V.r !== r || r.i !== i || r.ans[i] >= 0) return;
      listen(function (t, err) {
        if (P.voice !== V || V.muted || V.lgen !== gen || V.r !== r || r.i !== i || r.ans[i] >= 0) return;
        if (err) return sayStatus("Tap your answer");
        var p = parseVoice(t, it.o);
        if (p && p.cmd === "stop") return userStopVoice();
        if (p && p.cmd === "repeat") { st.miss = 0; st.asked = false; return voiceStep(r); }
        if (p && p.cmd === "skip") { var nx = H.root().querySelector("[data-act=next]"); r.ans[i] = -2; return nx ? nx.click() : H.finish(); }
        if (p && (p.cmd === "slower" || p.cmd === "faster")) return spokenSpeed(p.cmd, r, i);
        if (!p) {
          // Two misses on a question: stop asking and wait for a tap (no endless "sorry" loop). A first
          // miss shows what was heard and repeats the short prompt; "repeat" re-reads the whole question.
          // The heard text is only ever shown here: never logged or sent anywhere.
          st.miss = (st.miss || 0) + 1;
          if (st.miss >= 2) return sayStatus("Tap your answer");
          sayStatus(missHeard(t, it.o.length));
          return speak(missSay(it.o.length), function () { doListen(r, i); });
        }
        var b = H.root().querySelector('.pn-opt[data-k="' + p.k + '"]'); if (b) b.click();
      });
    }, 250);
  }
  function voiceStep(r) {
    if (!P.voice) {
      // Stopped earlier in this run: the "Voice off" bar survives re-renders of this run only.
      var off = P.voiceOff;
      if (off && r && off.r === r && !r.done) ensureVoiceBar();
      else { if (off) P.voiceOff = null; vdockOff(); }
      return;
    }
    var V = P.voice;
    if (!V.r) V.r = r;   // the first paint happens inside H.run, before startVoice can note the run
    if (V.r !== r) return;
    if (r.done) return stopVoice();
    ensureVoiceBar();
    var i = r.i, it = r.items[i]; if (!it) return;
    V.opts = it.o;
    // Nothing is read until the reader and the listener are both ready; then one spoken confirmation.
    if (!V.ready) {
      if (!V.waitReady) { V.waitReady = true; V.allP.then(function () { if (P.voice !== V) return; dockPaint(); voiceStep(V.r); }); }
      return;
    }
    if (V.setup) return;
    if (!V.hello && (V.mode === "live" || V.mode === "duplex") && !store().vset) return setupStart(V, r);
    if (!V.hello) {
      V.hello = true;
      sayStatus("Voice ready");
      return speak(V.mode === "duplex" ? "Voice ready. Talk to me any time, even while I read. Say an option, next, why, or go back." :
        V.mode === "live" ? "Voice ready. I listen whenever I stop reading. Say option " + optionRange(it.o.length) + ", next, repeat or stop." :
        V.mode === "turn" ? "Voice ready. Say option " + optionRange(it.o.length) + " after each question." : "Voice ready. Tap your answers.", function () { voiceStep(r); }, "hello");
    }
    var st = V.step[i] || (V.step[i] = { asked: false, told: false });
    if (r.ans[i] < 0 && !st.asked) { st.asked = true; speakAsk(r, i); }
    else if (r.ans[i] >= 0 && !st.told) { st.told = true; speakFb(r, i); }
  }
  // Backgrounding must never leave audio or the mic running, nor fire a stale callback afterwards.
  if (G.document && G.document.addEventListener) G.document.addEventListener("visibilitychange", function () {
    // Back in the app: a live conversation picks up where it was instead of waiting for Repeat.
    if (G.document.visibilityState === "visible" && P.voice && P.voice.mode === "duplex" && P.voice.muted && !P.voice.setup) {
      var Vv = P.voice; return G.setTimeout(function () { if (P.voice === Vv && Vv.muted) { vlog("resumed on return"); repeatVoice(); } }, 400);
    }
    if (G.document.visibilityState !== "hidden" || !P.voice) return;
    var V = P.voice; V.tok++; V.muted = true; V.listening = false; V.speakingBlock = null; V.speaking = false;
    stopListen(V); liveStop(V);
    hush(); dupStop(V);
    // Nothing resumes while hidden, so do not leave a stale "Listening…" behind: the tap path is live.
    try { var el = H && H.root && H.root().querySelector("#pvVoiceT"); if (el) el.textContent = "Tap your answer"; } catch (e) {}
  });

  /* ---------- focus room ---------- */
  var FKEY = "smd_prep_focus";
  function focusState() { try { return JSON.parse(G.localStorage.getItem(FKEY) || "null"); } catch (e) { return null; } }
  function focusOn() { var f = focusState(); return !!(f && f.end > Date.now()); }
  function focusLeft() { var f = focusState(); return f ? Math.max(0, Math.ceil((f.end - Date.now()) / 60e3)) : 0; }
  function beat(on) { if (!user()) return; api("POST", "focus", { on: !!on }).then(function (j) { P.focusN = j.now; onScreen(renderFocus); }, function () {}); }
  function focusTick() {
    var f = focusState();
    if (!f) { G.clearInterval(P.focusT); P.focusT = 0; return; }
    if (f.end <= Date.now()) return endFocus(true);
    beat(true);
    var el = H && H.root() && H.root().querySelector("#pvFocusLeft"); if (el) el.textContent = focusLeft() + " min";
  }
  function startFocus(min) {
    try { G.localStorage.setItem(FKEY, JSON.stringify({ start: Date.now(), end: Date.now() + min * 60e3, min: min })); } catch (e) {}
    beat(true); G.clearInterval(P.focusT); P.focusT = G.setInterval(focusTick, 60e3);
    H.rerender();
  }
  function endFocus(done) {
    var f = focusState(); try { G.localStorage.removeItem(FKEY); } catch (e) {}
    G.clearInterval(P.focusT); P.focusT = 0; beat(false);
    if (f) {
      var mins = Math.round((Math.min(Date.now(), f.end) - f.start) / 60e3);
      if (mins < 1) H.toast("Session ended.");
      else { var s = store(), m = ym(Date.now()), x = s.fxm || (s.fxm = {}); x[m] = (x[m] || 0) + mins; H.save(); H.toast(done ? "Session done: " + mins + " focused minutes." : mins + " focused minutes saved."); }
    }
    if (H.stackTop() === renderFocus) H.rerender();
  }
  function renderFocus() {
    var on = focusOn(), s = store(), mins = (s.fxm && s.fxm[ym(Date.now())]) || 0;
    if (P.focusN == null && user()) api("GET", "focus").then(function (j) { P.focusN = j.now; onScreen(renderFocus); }, function () { P.focusN = -1; });
    var live = P.focusN > 0 ? '<p class="pv-live"><b>' + H.fmt(P.focusN) + "</b> " + (P.focusN === 1 ? "doctor is" : "doctors are") + " in a focus session now</p>" : "";
    H.paint(H.bar("Focus room", mins ? mins + " focused minutes this month" : "", "back") + '<div class="pn-body pv-focus">' +
      (on ? '<section class="pn-panel pv-fnow"><p class="pn-eb">In session</p><p class="pv-fbig" id="pvFocusLeft">' + focusLeft() + " min</p>" + live +
        '<button type="button" class="pn-btn pri" data-act="v-fpractise">' + H.ico("play") + ' Practise now</button><button type="button" class="pn-btn" data-act="v-fend">End session</button></section>'
        : '<section class="pn-panel"><p class="vf-big">Pick a session, put the phone on silent, and study.</p>' + live +
        '<div class="pn-wrap pn-seg4">' + [25, 50, 90].map(function (m) { return '<button type="button" class="pn-chip" data-act="v-fstart" data-v="' + m + '">' + m + " min</button>"; }).join("") + "</div>" +
        '<p class="pn-mut pn-small">' + (user() ? "Others see only the count, never your name." : "Sign in to see how many are studying with you.") + "</p></section>") + "</div>");
  }

  /* ---------- mnemonic lab ---------- */
  function mnHtml(it) {
    if (!H || !it || it.id == null || it._s === "deck" || it.qg || !user()) return "";
    var x = P.mn[it.id];
    if (x === undefined && !P.mnAsk[it.id]) {
      P.mnAsk[it.id] = 1;
      api("GET", "mn?item=" + encodeURIComponent(it.id)).then(function (j) { P.mn[it.id] = j.items || []; var r = H.run_(); if (r && !r.done && r.items[r.i] && r.items[r.i].id === it.id) H.rerender(); }, function () { P.mn[it.id] = null; });
    }
    if (!x) return x === null ? "" : '<section class="pv-mn" aria-busy="true"><h3>Memory aids</h3><p class="pn-mut pn-small">Loading…</p></section>';
    return '<section class="pv-mn"><h3>Memory aids from students</h3>' + (x.length ? '<ul class="pv-mnl">' + x.map(function (m) {
      return '<li><p>' + esc(m.text) + '</p><div class="pv-mnr">' + (m.mine ? '<span class="pn-mut pn-small">Yours · ' + m.up + ' up</span><button type="button" class="pn-link" data-act="v-mndel" data-v="' + esc(m.id) + '">Delete</button>' :
        '<button type="button" class="pn-chip sm' + (m.voted ? " on" : "") + '" data-act="v-mnup" data-v="' + esc(m.id) + '" aria-pressed="' + !!m.voted + '" aria-label="Helpful, ' + m.up + ' so far">Helpful · ' + m.up + '</button><button type="button" class="pn-link" data-act="v-mnrep" data-v="' + esc(m.id) + '">Report</button>') + "</div></li>";
    }).join("") + "</ul>" : '<p class="pn-mut pn-small">None yet. Be the first.</p>') +
      '<button type="button" class="pn-link" data-act="v-mnadd">' + H.ico("plus") + " Add your memory aid</button><p class=\"pn-mut pn-small\">Written by students and not checked by StewardMD.</p></section>";
  }
  function curItem() { var r = H.run_(); return r && r.items[r.i]; }
  function mnSheet() {
    var it = curItem(); if (!it) return;
    closeSheet(true);
    var el = D.createElement("div"); el.className = "pn-sheet-wrap"; el.id = "pvSheet";
    el.innerHTML = '<div class="pn-scrim" data-act="v-close"></div><section class="pn-sheet" role="dialog" aria-modal="true" aria-labelledby="pvMnT" tabindex="-1"><span class="pn-grab" aria-hidden="true"></span><h2 id="pvMnT">Your memory aid</h2>' +
      '<p class="pn-mut pn-small">A mnemonic or a one-line trick for this question. Plain text, no links. Others can mark it helpful.</p>' +
      '<label class="pn-sr" for="pvMnIn">Memory aid</label><textarea id="pvMnIn" class="pn-in px-ta" rows="4" maxlength="280"></textarea><p class="pn-mut pn-small" id="pvMnMsg" role="status"></p>' +
      '<div class="pn-sheet-act"><button type="button" class="pn-btn" data-act="v-close">Cancel</button><button type="button" class="pn-btn pri" data-act="v-mnsave">Post</button></div></section>';
    P.sheet = el; P.prev = D.activeElement; H.root().appendChild(el);
    try { el.querySelector("#pvMnIn").focus({ preventScroll: true }); } catch (e) {}
  }
  function mnSave() {
    var it = curItem(), el = P.sheet; if (!it || !el) return;
    var t = el.querySelector("#pvMnIn").value, msg = el.querySelector("#pvMnMsg");
    api("POST", "mn", { item: String(it.id), text: t }).then(function () { closeSheet(); delete P.mn[it.id]; delete P.mnAsk[it.id]; H.toast("Posted"); H.rerender(); }, function (e) {
      var c = e && e.body && e.body.error;
      msg.textContent = c === "length" ? "Write 6 to 280 characters." : c === "no-links" ? "Links, handles and phone numbers are not allowed." : c === "limit" ? "That is 5 today. Post more tomorrow." : "Could not post. Check the connection.";
    });
  }
  function mnAct(kind, id) {
    var it = curItem(); if (!it) return;
    var list = P.mn[it.id] || [], m = list.filter(function (x) { return x.id === id; })[0];
    if (kind === "up" && m) { var up = !m.voted; api("POST", "mn/vote", { id: id, up: up }).then(function (j) { m.voted = up; m.up = j.up; H.rerender(); }, function () { H.toast("Could not vote. Check the connection."); }); }
    if (kind === "rep") api("POST", "mn/report", { id: id }).then(function () { P.mn[it.id] = list.filter(function (x) { return x.id !== id; }); H.toast("Reported. Thank you."); H.rerender(); }, function () {});
    if (kind === "del") api("POST", "mn/delete", { id: id }).then(function () { P.mn[it.id] = list.filter(function (x) { return x.id !== id; }); H.rerender(); }, function () {});
  }
  function closeSheet(quiet) { if (!P.sheet) return false; if (P.sheet.parentNode) P.sheet.parentNode.removeChild(P.sheet); P.sheet = null; if (!quiet) try { if (P.prev && P.prev.isConnected) P.prev.focus({ preventScroll: true }); } catch (e) {} return true; }

  /* ---------- seasons ---------- */
  function openSeason() {
    var go = function () { P.season = null; H.push(renderSeason); api("GET", "season?exam=" + encodeURIComponent(H.exam().id)).then(function (j) { P.season = j; onScreen(renderSeason); }, function (e) { P.season = { err: e && e.status === 403 ? "Join the Arena first." : "The season needs a connection." }; onScreen(renderSeason); }); };
    if (G.PREP_ARENA && G.PREP_ARENA.joined) return G.PREP_ARENA.joined(go);
    go();
  }
  function renderSeason() {
    var j = P.season, body;
    if (!j) body = '<p class="pn-load" role="status">Loading the season…</p>';
    else if (j.err) body = '<p class="pn-err" role="alert">' + esc(j.err) + "</p>";
    else {
      var me = j.me, left = Math.max(0, Math.ceil((j.season.end - Date.now()) / 864e5)), nx = me.next;
      var pct = nx ? Math.max(0, Math.min(1, (me.points - me.at) / (nx.at - me.at))) : 1;
      body = '<section class="pn-panel pv-tier t-' + esc(me.tier.toLowerCase()) + '"><p class="pn-eb">Season ' + j.season.n + " · " + left + (left === 1 ? " day" : " days") + ' left</p><p class="pv-tname">' + esc(me.tier) + "</p>" +
        "<p><b>" + me.points + "</b> points" + (me.rank ? " · rank " + me.rank : "") + "</p>" +
        (nx ? '<span class="pn-prog" aria-hidden="true"><i style="transform:scaleX(' + pct.toFixed(3) + ')"></i></span><p class="pn-mut pn-small">' + (nx.at - me.points) + " more to " + esc(nx.tier) + "</p>" : '<p class="pn-mut pn-small">Top tier.</p>') + "</section>" +
        (j.last ? '<p class="pn-mut">Last season: ' + esc(j.last.tier) + ", " + j.last.points + " points.</p>" : "") +
        '<p class="pn-mut pn-small">Points: a battle win 3, a draw 1, each daily sprint or grand test 1. Everyone starts at zero each season.</p>' +
        '<h2 class="pn-sec">Top this season</h2>' + (j.rows.length ? '<ol class="pv-board">' + j.rows.map(function (r) { return '<li class="' + (r.me ? "me" : "") + '"><span>' + r.rank + "</span><b>" + esc(r.name) + "</b><span>" + r.points + " · " + esc(r.tier) + "</span></li>"; }).join("") + "</ol>" : '<p class="pn-mut">No points yet this season. Win a battle to open the board.</p>');
    }
    H.paint(H.bar("Season", esc(H.planExamLabel ? H.planExamLabel() : H.exam().label), "back") + '<div class="pn-body pv-season">' + body + "</div>");
  }

  /* ---------- wrapped ---------- */
  function wrapMonth() {
    var now = new Date(), cur = ym(now.getTime()), prev = ym(new Date(now.getFullYear(), now.getMonth() - 1, 15).getTime());
    return now.getDate() <= 5 ? prev : cur;
  }
  function openWrapped() {
    var dayNum = function (ms) { var C = H.core(); return C.dayNum(ms, new Date(ms).getTimezoneOffset()); };
    P.wrap = { i: 0, w: wrapped(store(), wrapMonth(), dayNum, function (m) { return H.subjectOfModule(m); }) };
    H.push(renderWrapped);
  }
  function monthName(m) { try { return new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 15).toLocaleDateString("en-IN", { month: "long" }); } catch (e) { return m; } }
  function slides(w) {
    var out = [];
    out.push(["Your " + monthName(w.month), H.fmt(w.n), w.n === 1 ? "question answered" : "questions answered", w.active + " of " + w.days + " days you showed up."]);
    out.push(["Longest run", String(w.best), w.best === 1 ? "day in a row" : "days in a row", w.best >= 7 ? "A full week and more without a break." : "Every day counts. Next month, longer."]);
    if (w.top) out.push(["Most time on", subjName(w.top), H.fmt(w.topN) + " questions", "Your go-to subject this month."]);
    if (w.strong) out.push(["Strongest", subjName(w.strong), w.strongPct + "% right", "Your best accuracy, over all your answers so far."]);
    if (w.persona) out.push(["You are a", w.persona.name, w.persona.share + "% of your answers", "Most active around " + (w.persona.peak % 12 || 12) + (w.persona.peak < 12 ? " am" : " pm") + "."]);
    if (w.bosses || w.spot || w.focus) out.push(["Extras", String(w.bosses), w.bosses === 1 ? "boss beaten" : "bosses beaten", w.spot + " spot diagnoses right · " + w.focus + " focused minutes"]);
    return out;
  }
  function renderWrapped() {
    var x = P.wrap; if (!x) return;
    var sl = slides(x.w), last = x.i >= sl.length, c = sl[Math.min(x.i, sl.length - 1)];
    var dots = '<div class="pv-dots" aria-hidden="true">' + sl.concat([0]).map(function (z, i) { return '<i class="' + (i <= x.i ? "on" : "") + '"></i>'; }).join("") + "</div>";
    var card = last ? '<section class="pv-slide pv-share"><p class="pv-eb">That was ' + esc(monthName(x.w.month)) + '</p><p class="pv-num">' + H.fmt(x.w.n) + '</p><p class="pv-unit">questions</p><button type="button" class="pn-btn pri" data-act="v-wshare">Share my Wrapped</button><button type="button" class="pn-btn" data-act="back">Done</button></section>' :
      '<button type="button" class="pv-slide s' + (x.i % 4) + '" data-act="v-wnext" aria-label="Next card"><p class="pv-eb">' + esc(c[0]) + '</p><p class="pv-num">' + esc(c[1]) + '</p><p class="pv-unit">' + esc(c[2]) + '</p><p class="pv-sub">' + esc(c[3]) + '</p><span class="pv-tap">Tap for the next</span></button>';
    H.paint(H.bar("Wrapped", esc(monthName(x.w.month)), "back") + '<div class="pn-body pv-wrap">' + dots + card + "</div>");
  }
  function shareWrapped(btn) {
    var w = P.wrap.w, W = 1080, HT = 1920, cv = D.createElement("canvas"); cv.width = W; cv.height = HT;
    var x = cv.getContext("2d"), F = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif', M = 96;
    x.fillStyle = "#1a1a2e"; x.fillRect(0, 0, W, HT);
    x.fillStyle = "#efc07b"; x.font = "700 52px " + F; x.fillText("PrepNucleus Wrapped", M, 180);
    x.fillStyle = "#f5f3ee"; x.font = "600 64px " + F; x.fillText(monthName(w.month), M, 270);
    var rows = [[H.fmt(w.n), "questions"], [String(w.active), "days studied"], [String(w.best), "day best run"]];
    if (w.top) rows.push([subjName(w.top), "most played"]);
    if (w.persona) rows.push([w.persona.name, "study style"]);
    rows.slice(0, 5).forEach(function (r, i) {
      var y = 480 + i * 260;
      x.fillStyle = "#f5f3ee"; x.font = "700 " + (r[0].length > 12 ? 84 : 140) + "px " + F; x.fillText(r[0], M, y);
      x.fillStyle = "#a9b1c7"; x.font = "600 44px " + F; x.fillText(r[1], M, y + 64);
    });
    x.fillStyle = "#8c95ae"; x.font = "600 34px " + F; x.fillText("StewardMD", M, HT - 110);
    btn.disabled = true;
    var Pl = G.Capacitor && G.Capacitor.Plugins, data = cv.toDataURL("image/png"), name = "prepnucleus-wrapped.png";
    var p = G.SMD_IS_NATIVE && Pl && Pl.Filesystem && Pl.Share ? Pl.Filesystem.writeFile({ path: name, data: data.split(",")[1], directory: "CACHE" }).then(function (wr) { try { G.SMD_HAPTICS && G.SMD_HAPTICS.light(); } catch (e0) {} return Pl.Share.share({ title: "My PrepNucleus Wrapped", url: wr.uri, dialogTitle: "Share Wrapped" }); }) :
      new Promise(function (res) { cv.toBlob(res, "image/png"); }).then(function (b) {
        var f = null; try { f = new G.File([b], name, { type: "image/png" }); } catch (e) {}
        if (f && G.navigator.canShare && G.navigator.canShare({ files: [f] })) { try { G.SMD_HAPTICS && G.SMD_HAPTICS.light(); } catch (e0) {} return G.navigator.share({ files: [f], title: "My PrepNucleus Wrapped" }); }
        var a = D.createElement("a"); a.href = data; a.download = name; D.body.appendChild(a); a.click(); a.remove();
      });
    P.lastShare = data.length;
    p.then(null, function (e) { if (!(e && e.name === "AbortError")) H.toast("Wrapped could not be shared."); }).then(function () { btn.disabled = false; });
  }

  /* ---------- actions ---------- */
  function act(a, b, h) {
    H = h;
    var v = b.getAttribute("data-v");
    if (a === "v-feed") return feed();
    if (a === "v-fa") return feedAnswer(b);
    if (a === "v-more") return feedMore();
    if (a === "v-all") { P.allGames = true; return H.rerender(); }
    if (a === "v-spot") return openSpot();
    if (a === "v-spotgo") return spotGo();
    if (a === "v-spota") return spotAnswer(Number(b.getAttribute("data-k")));
    if (a === "v-boss") return H.push(renderBossList);
    if (a === "v-bossgo") { if (H.stackTop() !== renderBossList) { var stk = H.stack(); while (stk.length > 1 && stk[stk.length - 1] !== renderBossList) stk.pop(); } return startBoss(v); }
    if (a === "v-quick") return quick();
    if (a === "v-voice") return startVoice();
    if (a === "v-voicestop") return userStopVoice();
    if (a === "v-voicestart") return resumeVoice();
    if (a === "v-voicehere") return voiceHere();
    if (a === "v-voicerepeat") return repeatVoice();
    if (a === "v-vsetskip") return setupSkip();
    if (a === "v-vlog") { var nw = Date.now(); P.vlogTaps = (P.vlogTaps || []).filter(function (x) { return nw - x < 3000; }).concat(nw); if (P.vlogTaps.length >= 5) { P.vlogTaps = []; copyVoiceLog(); } return; }
    if (a === "v-voicespeed") return cycleVoiceSpeed();
    // Focus (prep-focus.js, flag smd_prep_focus) replaces the Focus room when it is on.
    if (a === "v-focus" && G.PREP_FOCUS) return G.PREP_FOCUS.open(H);
    if (a === "v-focus") { P.focusN = null; return H.push(renderFocus); }
    if (a === "v-fstart") return startFocus(Number(v) || 25);
    if (a === "v-fend") return endFocus(false);
    if (a === "v-fpractise") return H.startPlan ? H.startPlan() : H.back();
    if (a === "v-wrap") return openWrapped();
    if (a === "v-wnext") { P.wrap.i++; return H.rerender(); }
    if (a === "v-wshare") return shareWrapped(b);
    if (a === "v-season") return openSeason();
    if (a === "v-freeze") return H.toast("Answer " + FREEZE_EXTRA + " more than your daily goal in a day to earn a freeze (" + FREEZE_MAX + " at most). A freeze covers a missed day on its own.");
    if (a === "v-mnadd") return mnSheet();
    if (a === "v-mnsave") return mnSave();
    if (a === "v-mnup") return mnAct("up", v);
    if (a === "v-mnrep") return mnAct("rep", v);
    if (a === "v-mndel") return mnAct("del", v);
    if (a === "v-close") return closeSheet();
  }
  function back() {
    if (closeSheet()) return true;
    if (P.voice) stopVoice();
    if (P.spot && H && H.stackTop() === renderSpot) { G.clearTimeout(P.spotT); if (P.spot.t0 && P.spot.ans == null && !P.spot.done) spotAnswer(-1); P.spot = null; }
    return false;
  }
  function leave() { stopVoice(); G.clearTimeout(P.spotT); closeSheet(true); P.feed = null; }
  function open(kind, h) {
    H = h;
    if (kind === "quick") return quick();
    if (kind === "spot") return openSpot();
    if (kind === "feed") return feed();
    if (kind === "focus") return G.PREP_FOCUS ? G.PREP_FOCUS.open(H) : H.push(renderFocus);
  }
  // A focus session that outlives a closed PrepNucleus picks its heartbeat back up on the next open.
  function bind(h) { H = h; if (focusOn() && !P.focusT) P.focusT = G.setInterval(focusTick, 60e3); if (G.PREP_FOCUS) G.PREP_FOCUS.bind(h); }

  G.PREP_PLAY = { voiceLog: function () { return VLOG.join("\n"); }, act: act, micHtml: micHtml, back: back, leave: leave, open: open, bind: bind, homeHtml: function (h) { bind(h); return homeHtml(h); }, homeMounted: homeMounted, freezeRow: freezeRow, mnHtml: mnHtml, noteAnswer: noteAnswer, _pure: PURE, _p: P };
})(typeof window !== "undefined" ? window : this);
