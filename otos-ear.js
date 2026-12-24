/* Otós Ear Lab: straighten the canal, steer the otoscope, find the landmarks, name the finding. ES5.
   Findings and landmarks: otos/ear/findings.json, given for the right ear. The view is otos-3d.mjs earView. */
(function (G) {
  "use strict";
  var host = G.OTOS, L = host && host._labs;
  if (!L) return;
  var I = host._internal, A = I.ACTIONS, esc = I.esc, T = L.T, s = L.s, h = L.h;
  function M() { return G.OTOS_MODELS && G.OTOS_MODELS.scope; }
  var S = {
    title: T("Ear Lab", "कान लैब"), line: T("Straighten the canal, find the landmarks, name the drum", "नली सीधी करें, निशान खोजें, पर्दा पहचानें"),
    intro: T("Hold the pinna, pass the speculum, and look at the whole drum before you decide.", "पिन्ना पकड़ें, स्पेकुलम डालें, और तय करने से पहले पूरा पर्दा देखें।"),
    caseN: T("Ear {n}", "कान {n}"), marks: T("Find the landmarks", "निशान खोजें"), marksLine: T("Tap the part that is named, on both ears", "जिसका नाम आए उसे छुएँ, दोनों कानों पर"),
    R: T("Right ear", "दायाँ कान"), L: T("Left ear", "बायाँ कान"), adult: T("Adult", "वयस्क"), y2: T("2 years old", "2 वर्ष"), y4: T("4 years old", "4 वर्ष"), y5: T("5 years old", "5 वर्ष"),
    pull: T("The canal bends. Which way do you pull the pinna?", "नली मुड़ी है। पिन्ना किस ओर खींचेंगे?"), up: T("Up and back", "ऊपर और पीछे"), down: T("Down and back", "नीचे और पीछे"),
    pullUp: T("Right. In an adult or older child, up and back straightens the canal.", "सही। वयस्क या बड़े बच्चे में ऊपर और पीछे खींचने से नली सीधी होती है।"), pullDown: T("Right. In a child under about 3, down and back straightens the canal.", "सही। लगभग 3 साल से छोटे बच्चे में नीचे और पीछे खींचने से नली सीधी होती है।"), pullNo: T("The canal closes over the drum. Try the other way.", "नली पर्दे को ढक लेती है। दूसरी ओर खींचें।"),
    puff: T("Puff air", "हवा दें"), normal: T("The drum moves briskly.", "पर्दा अच्छे से हिलता है।"), reduced: T("The drum moves a little.", "पर्दा थोड़ा हिलता है।"), absent: T("The drum does not move.", "पर्दा नहीं हिलता।"), increased: T("The drum moves too much.", "पर्दा बहुत ज़्यादा हिलता है।"), blocked: T("The canal is blocked, so the drum cannot be tested.", "नली बंद है, इसलिए पर्दे की जाँच नहीं हो सकती।"),
    q: T("What do you see?", "आप क्या देखते हैं?"), part: T("the ear", "कान"), aria: T("Otoscope view. Drag or use the arrow keys to look round.", "ओटोस्कोप दृश्य। देखने के लिए खींचें या तीर कुंजी दबाएँ।"),
    tapThe: T("Tap: {t}", "छुएँ: {t}"), found: T("Yes.", "सही।"), miss: T("Not there. The dot shows it.", "वहाँ नहीं। बिंदु उसे दिखाता है।"), score: T("{d} of {n} found", "{n} में से {d} मिले"), nextM: T("Next", "अगला"), again: T("Do it again", "फिर से करें"), clock: T("On this ear it is at {c} o'clock.", "इस कान में यह {c} बजे की स्थिति पर है।"), other: T("Now the other ear", "अब दूसरा कान")
  };
  var D = null, f = null, U = null, V = null, W = null, Q = null, AGE = { aom_bulging: 2, foreign_body: 4, ome_amber: 5, glue_ear: 5 };
  function stop() { if (V) { V.dispose(); V = null; } W = null; }
  function open(id) { L.withData("oel", s(S.title), ["ear/findings.json"], function (d) { D = d; L.levels(D.findings); L.reals().then(function () { if (!host.isOpen()) return; if (id) start(id); else list(); }); }); }
  function list(focus) {
    stop();
    L.screen({ view: "oel", title: s(S.title), again: list, back: function () { L.toLabs("ear"); }, focus: focus, html: '<p class="ol-lede">' + h(S.intro) + '</p><ul class="sp-rows ov-man">' + I.row("oemarks", "", I.tile("target"), h(S.marks), h(S.marksLine)) + "</ul>" +
      L.caseList("ear", D.findings, { act: "oecase", name: function (x, r) { return r ? I.t(x.label) : s(S.caseN, { n: D.findings.indexOf(x) + 1 }); }, line: function (x) { return s(ageKey(x)) + ", " + s(S[side(x)]).toLowerCase(); } }) });
  }
  function ageKey(x) { return S[AGE[x.id] ? "y" + AGE[x.id] : "adult"]; }
  function side(x) { return x.id === "aom_bulging" || D.findings.indexOf(x) % 2 === 0 ? "R" : "L"; }
  function mount(fn) {
    var cv = G.document.getElementById("olView");
    L.view3d().then(function (m) { if (!cv || !cv.isConnected) return; if (V) V.dispose(); V = m.earView(cv); fn(V); }).then(null, function () { flat(cv); });
  }
  // No WebGL: the drum as a flat painting (the same picture the 3D drum wears).
  function flat(cv) { if (!cv || !cv.isConnected || !f && !Q) return; L.view3d().then(function (m) { var n = cv.cloneNode(false); cv.parentNode.replaceChild(n, cv); n.width = n.height = 640; var g = n.getContext("2d"), sd = Q ? Q.side : side(f); g.fillStyle = "#7c4a3a"; g.fillRect(0, 0, 640, 640); if (sd === "L") { g.translate(640, 0); g.scale(-1, 1); } var c = G.document.createElement("canvas"); c.width = c.height = 640; m.paintDrum(c.getContext("2d"), 640, (Q ? D.findings[0] : f).draw); g.drawImage(c, 0, 0); }).then(null, L.noView); }

  /* ---------- a finding ---------- */
  A.oecase = function (b) { start(b.getAttribute("data-t")); };
  function start(id) { f = D.findings.filter(function (x) { return x.id === id; })[0]; Q = null; if (!f) return list(); U = { pulled: false, msg: null, chosen: null, depth: 0.25 }; show(); }
  function show(focus) {
    stop(); var ch = L.choices(f, D.findings), done = U.chosen != null, nx = L.nextOf(D.findings, f.id);
    L.screen({ view: "oec", title: s(S.caseN, { n: D.findings.indexOf(f) + 1 }), sub: s(ageKey(f)) + ", " + s(S[side(f)]).toLowerCase(), again: show, leave: stop, focus: focus, backLabel: s("allCases"), back: function () { list('[data-act=oecase][data-t="' + f.id + '"]'); },
      html: '<div class="os-lab"><div class="os-see">' + L.real(L.plate({ label: s(S.aria), depth: U.depth }), { key: "ear", lab: "ear", id: f.id, tab: "look", side: side(f), done: done, part: S.part, word: "3d" }) + '</div><div class="os-ctl"><p class="ol-story os-story">' + esc(I.t(f.story)) + "</p>" +
        (U.pulled ? '<p class="os-msg" role="status" id="oeMsg">' + (U.msg ? h(U.msg) : "") + '</p><button type="button" class="sp-btn sec" data-act="oepuff">' + h(S.puff) + "</button>" + '<h2 class="ol-q">' + h(S.q) + "</h2>" + L.options("oeans", ch.opts, f.id, U.chosen, f.look, ch.whyNot)
          : '<h2 class="ol-q">' + h(S.pull) + '</h2><div class="ol-btns os-pull"><button type="button" class="sp-btn sec" data-act="oepull" data-v="up">' + h(S.up) + '</button><button type="button" class="sp-btn sec" data-act="oepull" data-v="down">' + h(S.down) + '</button></div><p class="os-msg" role="status" id="oeMsg"></p>') +
        (done ? L.notes([["whyL", f.why], ["nextStep", f.next]]) + '<div class="ol-btns">' + (nx ? '<button type="button" class="sp-btn pri" data-act="oecase" data-t="' + nx.id + '">' + h("next") + "</button>" : "") + L.lessonBtn(LESSON[f.group] || "en2-external-ear-wax-foreign-body") + "</div>" + L.sources(f.sources) : "") + "</div></div>" });
    mount(function (v) { v.set(f.draw, { side: side(f), straight: U.pulled, depth: U.depth }); W = L.wirePlate({ steer: v.steer, depth: function (x) { U.depth = x; v.depth(x); } }); });
  }
  var LESSON = { "middle-ear": "en2-acute-otitis-media", canal: "en2-external-ear-wax-foreign-body", drum: "en2-csom-mucosal", normal: "en1-external-middle-ear" };
  A.oepull = function (b) {
    var ok = b.getAttribute("data-v") === M().pull(AGE[f.id] || 30); I.haptic(ok ? "success" : "warning"); if (V) V.pull(ok);
    if (!ok) { G.document.getElementById("oeMsg").textContent = s(S.pullNo); return; }
    U.msg = S[M().pull(AGE[f.id] || 30) === "down" ? "pullDown" : "pullUp"]; U.pulled = true; U.depth = /clear|normal|debris/.test(f.draw.canal) ? 0.62 : 0.34; G.document.getElementById("oeMsg").textContent = s(U.msg); if (V) V.depth(U.depth); if (W) W.depth(U.depth);
    G.setTimeout(function () { if (host._st.view === "oec" && U.pulled) show("[data-act=oepuff]"); }, L.reduced() ? 0 : 1100);
  };
  A.oepuff = function () { var bl = /wax|foreign-body|fungal/.test(f.draw.canal); if (V && !bl) V.puff(f.mobility); U.msg = bl ? S.blocked : S[f.mobility]; G.document.getElementById("oeMsg").textContent = s(U.msg); };
  A.oeans = function (b) { if (U.chosen != null) return; U.chosen = b.getAttribute("data-o"); L.record("ear", f.id, U.chosen === f.id); show('[data-act=oeans][data-o="' + U.chosen + '"]'); };

  /* ---------- landmarks ---------- */
  var ASK = ["umbo", "malleus_handle", "malleus_lateral_process", "cone_of_light", "pars_flaccida", "incus_stapes", "quadrant_pi", "quadrant_ps"];
  A.oemarks = function () { f = null; quiz("R"); };
  function quiz(sd) { Q = { side: sd, i: 0, right: 0, hit: null }; marks(); }
  function mk() { return D.landmarks.filter(function (x) { return x.id === ASK[Q.i]; })[0]; }
  function marks(focus) {
    stop();
    L.screen({ view: "oem", title: s(S.marks), sub: s(S[Q.side]), again: marks, leave: stop, focus: focus, backLabel: s("allCases"), back: function () { Q = null; list("[data-act=oemarks]"); },
      html: '<div class="os-lab"><div class="os-see">' + L.plate({ label: s(S.aria), depth: 0.95 }) + '</div><div class="os-ctl" id="oeAsk">' + ask() + "</div></div>" });
    mount(function (v) { v.set(D.findings[0].draw, { side: Q.side, straight: true, depth: 0.95 }); W = L.wirePlate({ steer: function (x, y) { L.dot(null); v.steer(x, y); }, depth: function (x) { L.dot(null); v.depth(x); }, tap: tap }); });
  }
  function ask() {
    if (Q.i >= ASK.length) return '<h2 class="ol-q" role="status">' + h(S.score, { d: Q.right, n: ASK.length }) + '</h2><div class="ol-btns"><button type="button" class="sp-btn pri" data-act="oeside">' + h(S.other) + '</button><button type="button" class="sp-btn sec" data-act="oeagain">' + h(S.again) + "</button></div>";
    var m = mk(), c = m.clockR == null ? null : M().clock(Q.side, m.clockR);
    return '<h2 class="ol-q">' + h(S.tapThe, { t: I.t(m.label) }) + '</h2><div role="status">' + (Q.hit == null ? "" : '<p class="ov-end ' + (Q.hit ? "ok" : "no") + '">' + h(Q.hit ? S.found : S.miss) + '</p><p class="ol-p">' + esc(I.t(m.where || (Q.side === "R" ? m.note : /o'clock|बजे/.test(I.t(m.note)) ? T("", "") : m.note))) + (c && Math.round(c) === c && !/^quadrant/.test(m.id) ? " " + h(S.clock, { c: c }) : "") + "</p>") + "</div>" +
      (Q.hit == null ? "" : '<button type="button" class="sp-btn pri" data-act="oenext">' + h(S.nextM) + "</button>");
  }
  function redo(sel) { var e = G.document.getElementById("oeAsk"); if (!e) return; e.innerHTML = ask(); var b = sel && e.querySelector(sel); if (b) try { b.focus({ preventScroll: true }); } catch (x) {} }
  function tap(x, y) {
    if (!V || !Q || Q.hit != null || Q.i >= ASK.length) return; var p = V.pick(x, y); if (!p) return;
    var m = mk(), a = (m.clockR || 0) / 12 * 2 * Math.PI, tx = Math.sin(a) * m.r, ty = Math.cos(a) * m.r, d = Math.sqrt(Math.pow(p.x - tx, 2) + Math.pow(p.y - ty, 2)), quad = /^quadrant/.test(m.id);
    // The handle is a line and a quadrant an area, so they accept a tap anywhere on them.
    Q.hit = quad ? p.x * tx > 0 && p.y * ty > 0 && d < 0.7 : m.id === "malleus_handle" ? line(p) < 0.12 : m.id === "cone_of_light" ? d < 0.34 && p.y < 0 && p.x > -0.05 : m.id === "pars_flaccida" ? p.y > 0.62 && Math.abs(p.x) < 0.42 : d < 0.19;
    if (Q.hit) Q.right++; I.haptic(Q.hit ? "success" : "warning"); L.dot(V.where(m.clockR || 0, m.r), Q.hit); redo("[data-act=oenext]");
  }
  function line(p) { var t = Math.max(0, Math.min(1, (p.x * 0.32 + p.y * 0.555) / 0.41)); return Math.sqrt(Math.pow(p.x - 0.32 * t, 2) + Math.pow(p.y - 0.555 * t, 2)); }
  A.oenext = function () { Q.i++; Q.hit = null; L.dot(null); redo("[data-act=oeside]"); };
  A.oeside = function () { quiz(Q.side === "R" ? "L" : "R"); };
  A.oeagain = function () { quiz(Q.side); };

  L.add({ id: "ear", title: S.title, line: S.line, count: 25, open: open,
    thumb: '<svg viewBox="0 0 72 72"><circle cx="36" cy="36" r="36" fill="#a9705a" stroke="none"/><circle cx="36" cy="35" r="24" fill="#cfc8bf" stroke="#efe3cf"/><path d="M36 37 47 57 38 59z" fill="#fff" stroke="none"/><path stroke="#f7ecd6" stroke-width="3.4" d="M45 19 36 37"/><circle cx="45" cy="19" r="2.6" fill="#fff8e6"/></svg>' });
})(typeof window !== "undefined" ? window : this);
