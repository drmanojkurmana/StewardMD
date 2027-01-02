/* Psychē Tests: the tab that lists every test, the public domain personality questionnaire, conversation starters, and a guide
   to the tests that need a licence (what they are for and who gives them, never their items). ES5. Data: psyche/tests.json.
   Tasks are in psyche-tasks.js and movement checks in psyche-move.js; they join the lists through host._tests.add. */
(function (G) {
  "use strict";
  var host = G.PSYCHE, P = host && host._p, C = G.PSYCHE_CORE;
  if (!P || !C) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, D = G.document, esc = I.esc, ico = I.ico, T = P.T, s = P.s, en = P.en, dat = null, tasks = [];
  var STR = {
    tab: T("Tests", "टेस्ट"), line: T("Personality, memory, attention and movement", "व्यक्तित्व, याददाश्त, ध्यान और गति"), sub: T("Tests you can do on this phone", "इस फ़ोन पर होने वाले टेस्ट"),
    lede: T("Hand the phone to your patient. A task shows change over time in the same person. It has no pass mark and does not make a diagnosis.", "फ़ोन मरीज़ को दें। टास्क एक ही व्यक्ति में समय के साथ बदलाव दिखाता है। इसमें पास या फ़ेल नहीं है और यह निदान नहीं करता।"),
    pers: T("Personality", "व्यक्तित्व"), big: T("Big Five personality", "बिग फ़ाइव व्यक्तित्व"), bigL: T("50 statements, about 8 minutes", "50 कथन, लगभग 8 मिनट"), sent: T("Finish the sentence", "वाक्य पूरा करें"), sentL: T("20 openings for a conversation, no score", "बातचीत के लिए 20 शुरुआतें, कोई स्कोर नहीं"), ink: T("Inkblots", "स्याही के धब्बे"), inkL: T("Original blots, to talk or teach with", "मूल धब्बे, बातचीत या पढ़ाने के लिए"),
    think: T("Memory and thinking", "याददाश्त और सोच"), move: T("Movement", "गति"), draw: T("Drawing and writing", "चित्र और लिखावट"), drawN: T("With a finger or an Apple Pencil. Draft: not yet signed by a neurologist.", "उँगली या Apple Pencil से। ड्राफ़्ट: न्यूरोलॉजिस्ट ने अभी जाँचा नहीं।"), scales: T("Scales free to use", "मुफ़्त स्केल"), guide: T("Tests that need a licence", "लाइसेंस वाले टेस्ट"), guideL: T("What each is for, who gives it, and what to use instead", "किस काम का, कौन देता है, और इसकी जगह क्या"),
    begin: T("Start", "शुरू करें"), tell: T("Read this to your patient", "मरीज़ को यह पढ़कर सुनाएँ"), q: T("{i} of {n}", "{n} में से {i}"), prev: T("Back one", "एक पीछे"), skip: T("Skip", "छोड़ें"), res: T("Result", "परिणाम"), again: T("Do it again", "फिर करें"), copy: T("Copy the result", "परिणाम कॉपी करें"),
    enOnly: T("The statements are in English only. No Hindi version of this questionnaire has been tested yet, so read them out and explain if you need to.", "कथन केवल अंग्रेज़ी में हैं। इसका जाँचा हुआ हिंदी रूप अभी नहीं है, इसलिए ज़रूरत हो तो पढ़कर समझाएँ।"),
    mid: T("Each bar runs from 10 to 50. There are no Indian norms, so read it as a picture of one person, not against a cut-off.", "हर पट्टी 10 से 50 तक है। भारतीय मानक नहीं हैं, इसलिए इसे एक व्यक्ति की तस्वीर की तरह पढ़ें, सीमा से तुलना न करें।"), careless: T("The answers came very fast or repeated one choice many times. Ask how they went about it before you use this.", "जवाब बहुत तेज़ आए या एक ही विकल्प बार-बार चुना गया। इस्तेमाल से पहले पूछें कि कैसे भरा।"), few: T("Too few answered", "बहुत कम जवाब"), notDx: T("This describes traits. It does not diagnose a personality disorder.", "यह स्वभाव बताता है। यह पर्सनैलिटी डिसऑर्डर का निदान नहीं करता।"),
    no: T("Needs a licence", "लाइसेंस चाहिए"), ask: T("Terms not confirmed", "शर्तें पक्की नहीं"), kit: T("Needs its kit", "किट चाहिए"), use: T("Use here instead", "इसकी जगह यहाँ"), who: T("Given by", "कौन देता है"), next: T("Next", "अगला"), newInk: T("New blot", "नया धब्बा"),
    inkQ: T("What might this be? What makes it look like that?", "यह क्या हो सकता है? ऐसा क्यों लगता है?"), inkN: T("These blots are drawn by the phone and are not the Rorschach cards. Use them to hear how someone thinks and speaks. They give no score.", "ये धब्बे फ़ोन बनाता है और ये रॉर्शाक कार्ड नहीं हैं। इनसे सुनें कि व्यक्ति कैसे सोचता और बोलता है। इनका कोई स्कोर नहीं है।"), sentN: T("Say the opening, let them finish it, and write their words. It is a way into a conversation, not a test.", "शुरुआत बोलें, उन्हें पूरा करने दें और उनके शब्द लिखें। यह बातचीत का रास्ता है, टेस्ट नहीं।")
  };
  Object.keys(STR).forEach(function (k) { P.STR["t_" + k] = STR[k]; });
  function S(k, v) { return s("t_" + k, v); }
  function H(k, v) { return esc(S(k, v)); }
  function row(act, t, icon, title, line) { return I.row(act, ' data-t="' + esc(t) + '"', I.tile(icon), title, line, ""); }

  function render(focusSel) { P.home("tests", STR.sub, "tests.json", function (d) { dat = d; return body(d); }, focusSel); }
  function group(g) { return tasks.filter(function (x) { return x.group === g; }).map(function (x) { return row("ttask", x.id, x.icon, esc(I.t(x.title)), esc(I.t(x.line))); }).join(""); }
  function body(d) {
    return '<p class="psy-lede">' + H("lede") + '</p><h2 class="sp-h2">' + H("pers") + '</h2><ul class="sp-rows">' + row("tpers", "big5", "user", H("big"), H("bigL")) + row("tpers", "sent", "edit", H("sent"), H("sentL")) + row("tpers", "ink", "droplet", H("ink"), H("inkL")) + "</ul>" +
      '<h2 class="sp-h2">' + H("think") + '</h2><ul class="sp-rows">' + group("think") + '</ul><h2 class="sp-h2">' + H("move") + '</h2><ul class="sp-rows">' + group("move") + "</ul>" + (group("draw") ? '<h2 class="sp-h2">' + H("draw") + '</h2><p class="sp-small">' + H("drawN") + '</p><ul class="sp-rows">' + group("draw") + "</ul>" : "") + '<h2 class="sp-h2">' + H("scales") + "</h2>" + d.scales.map(function (g) { return '<h3 class="psy-q">' + en(g[0]) + "</h3>" + P.links(g[1].map(function (x) { return ["calc", x[0], x[1]]; })); }).join("") +
      '<ul class="sp-rows psy-top">' + row("tpers", "guide", "lock", H("guide"), H("guideL")) + '</ul><p class="sp-note">' + P.h("unit") + "</p>";
  }
  function toTests(sel) { P.toHub("tests", sel); }
  function backTo(act, t) { return function () { toTests("[data-act=" + act + '][data-t="' + t + '"]'); }; }
  A.ttask = function (b) { var t = b.getAttribute("data-t"); openTask(t, backTo("ttask", t)); };
  A.tpers = function (b) { var t = b.getAttribute("data-t"); V[t](backTo("tpers", t)); };
  function openTask(t, back) { var x = tasks.filter(function (z) { return z.id === t; })[0]; if (x) x.open(back); }
  P.go.tests = function (t) { var a = st.again, back = function () { if (a) a(); else toTests(); }; P.load("tests.json").then(function (d) { dat = d; if (V[t]) V[t](back); else openTask(t, back); }, function () { I.toast(s("err")); }); };

  var V = {};
  /* ---------- Big Five ---------- */
  V.big5 = function (back) {
    var B = dat.big5, n = B.items.length, a = [], i = -1, ms = 0, t0 = 0;
    (function draw(f) {
      var intro = i < 0;
      if (i >= n) return result();
      P.screen({ view: "psy-big", keep: true, noNote: true, title: S("big"), sub: intro ? S("bigL") : S("q", { i: i + 1, n: n }), again: draw, back: function () { if (i > 0) { i--; draw(); } else back(); }, focus: typeof f === "string" ? f : null, html: intro
        ? '<h2 class="sp-h2">' + H("tell") + '</h2><p class="psy-tell">' + esc(I.t(B.tell)) + '</p><p class="sp-small">' + H("enOnly") + "</p>" + P.btn("tgo", STR.begin, { kind: "pri", icon: "play" }) + P.refList(dat.refs, ["ipip"])
        : '<div class="psy-bar" aria-hidden="true"><i style="width:' + Math.round(i * 100 / n) + '%"></i></div><p class="psy-item" lang="en">' + esc(B.items[i][0]) + '.</p><div class="psy-five">' + B.scale.map(function (x, k) { return '<button type="button" class="psy-opt" data-act="tans" data-v="' + (k + 1) + '" aria-pressed="' + (a[i] === k + 1) + '" lang="en">' + esc(x) + "</button>"; }).join("") + '</div><div class="psy-two">' + P.btn("tprev", STR.prev, { off: !i }) + P.btn("tskip", STR.skip) + "</div>" });
      A.tgo = function () { i = 0; t0 = Date.now(); draw(); };
      A.tans = function (b) { a[i] = +b.getAttribute("data-v"); I.haptic("light"); ms += Math.min(20000, Date.now() - t0); t0 = Date.now(); i++; draw(); };
      A.tprev = function () { if (i > 0) { i--; draw(); } }; A.tskip = function () { a[i] = 0; i++; draw(); };
    })();
    function result() {
      var r = C.bigFive(a, B.items), c = C.careless(a, ms), txt = [];
      var html = '<div class="psy-traits">' + Object.keys(B.factors).map(function (k) { var x = r[k], F = B.factors[k], v = x.score; txt.push(F[0] + ": " + (v == null ? "too few answered" : v + " of 50")); return "<div><p><b>" + en(F[0]) + "</b><span>" + (v == null ? H("few") : v) + '</span></p><div class="psy-bar" aria-hidden="true"><i style="width:' + (v == null ? 0 : (v - 10) / 40 * 100) + '%"></i></div><p class="psy-ends"><span>' + en(F[2]) + "</span><span>" + en(F[1]) + "</span></p></div>"; }).join("") + "</div>";
      P.screen({ view: "psy-bigr", fresh: true, title: S("res"), sub: S("big"), again: result, back: back, html: (c.flag ? '<div class="psy-warn" role="alert"><p>' + H("careless") + "</p></div>" : "") + html + '<p class="psy-say">' + H("notDx") + '</p><p class="sp-small">' + H("mid") + '</p><div class="psy-two">' + P.btn("tcopy", STR.copy, { icon: "copy", kind: "pri" }) + P.btn("tre", STR.again) + "</div>" + P.refList(dat.refs, ["ipip"]) });
      A.tcopy = function () { P.copy("Big Five personality (IPIP, 50 statements), " + P.dmy(Date.now()) + "\n" + txt.join("\n") + (c.flag ? "\nAnswers may be careless: very fast or repeated." : "") + "\nTraits only, not a diagnosis."); }; A.tre = function () { V.big5(back); };
    }
  };
  /* ---------- finish the sentence ---------- */
  V.sent = function (back) {
    var w = [];
    (function draw() {
      function keep() { dat.sent.forEach(function (x, i) { if (D.getElementById("se" + i)) w[i] = P.val("se" + i); }); }
      P.screen({ view: "psy-sent", keep: true, noNote: true, title: S("sent"), sub: S("sentL"), again: function () { keep(); draw(); }, back: back, html: '<p class="psy-say">' + H("sentN") + "</p>" + dat.sent.map(function (x, i) { return '<div class="psy-f"><label for="se' + i + '">' + esc(I.t(x)) + '...</label><textarea id="se' + i + '" rows="1">' + esc(w[i] || "") + "</textarea></div>"; }).join("") + P.btn("tcopy", "copy", { icon: "copy", kind: "pri" }) + P.refList(dat.refs, ["lil"]) });
      A.tcopy = function () { keep(); P.copy("Sentence openings, for conversation, no score\n\n" + dat.sent.map(function (x, i) { return w[i] ? I.t(x) + "... " + w[i] : ""; }).filter(Boolean).join("\n")); };
    })();
  };
  /* ---------- inkblots drawn by the phone: soft discs grown from a seed, mirrored down the middle ---------- */
  function blot(cv, seed) {
    var r = C.rng(seed), w = cv.width, hh = cv.height, x = cv.getContext("2d"), i, j, col = r() < 0.4 ? ["#1b1d24", "#7a2430"] : r() < 0.5 ? ["#1b1d24", "#3c3f4a"] : ["#22304f", "#7b5a2b"];
    x.fillStyle = "#f7f4ec"; x.fillRect(0, 0, w, hh);
    for (i = 0; i < 11; i++) {
      var cx = r() * r() * w * 0.42, cy = hh * (0.14 + r() * 0.72), a = r() * 6.28, big = 0.05 + r() * 0.075; x.fillStyle = col[r() < 0.74 ? 0 : 1];
      for (j = 0; j < 46; j++) {
        a += (r() - 0.5) * 1.5; cx = Math.max(-4, Math.min(w * 0.45, cx + Math.cos(a) * w * 0.02)); cy = Math.max(hh * 0.06, Math.min(hh * 0.94, cy + Math.sin(a) * hh * 0.02)); var R = w * big * (0.25 + r() * 0.75) * (1 - j / 70); x.globalAlpha = 0.5 + r() * 0.4;
        [1, -1].forEach(function (m) { x.beginPath(); x.arc(w / 2 + m * cx, cy, R, 0, 6.283); x.fill(); });
      }
    }
    x.globalAlpha = 1;
  }
  V.ink = function (back) {
    var seed = Math.floor(Math.random() * 1e6) + 1;
    (function draw() {
      P.screen({ view: "psy-ink", keep: true, noNote: true, title: S("ink"), sub: S("inkL"), again: draw, back: back, html: '<canvas id="psyInk" class="psy-ink" width="640" height="480" role="img" aria-label="' + H("ink") + '"></canvas><p class="psy-tell">' + H("inkQ") + "</p>" + P.btn("tink", STR.newInk, { icon: "refresh", kind: "pri" }) + '<p class="sp-small">' + H("inkN") + "</p>" + P.refList(dat.refs, ["mihura", "lil"]) });
      blot(D.getElementById("psyInk"), seed);
      A.tink = function () { seed++; draw(); };
    })();
  };
  /* ---------- the licence guide ---------- */
  V.guide = function (back) {
    P.screen({ view: "psy-lic", fresh: true, title: S("guide"), again: function () { V.guide(back); }, back: back, html: '<p class="psy-say">' + en(dat.who) + "</p>" + dat.catalogue.map(function (g) {
      return '<h2 class="sp-h2">' + esc(I.t(g.t)) + "</h2>" + g.i.map(function (x) { return '<div class="psy-lic"><div class="psy-inj-h"><b>' + en(x.n) + '</b><span class="psy-tag">' + H(x.lic) + "</span></div><p>" + en(x.w) + (x.ev ? ". " + en(x.ev) : "") + '</p><p class="sp-small">' + H("who") + ": " + en(x.who) + "</p>" + (x.alt ? '<button type="button" class="sp-link" data-act="psygo" data-k="' + (x.alt === "lor" ? "duty" : "tests") + '" data-t="' + (x.alt === "lor" ? "lorazepam" : x.alt === "pat" ? "patterns" : x.alt === "sort" ? "rules" : x.alt) + '">' + H("use") + "</button>" : "") + "</div>"; }).join("");
    }).join("") + P.refList(dat.refs, ["mihura", "lil", "norms", "rpwd", "nctb"]) });
  };
  host._tests = { add: function (x) { if (!tasks.some(function (y) { return y.id === x.id; })) tasks.push(x); }, list: tasks, S: S, H: H, data: function () { return P.load("tests.json").then(function (d) { dat = d; return d; }); } };
  host.registerHome({ id: "tests", icon: "psych", title: STR.tab, line: STR.line, render: render });
})(typeof window !== "undefined" ? window : this);
