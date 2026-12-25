/* Otós Scope Lab: a walk through the nose, and the larynx breathing and speaking. ES5.
   Content: otos/scope/content.json. Views: otos-3d.mjs noseView and larynxView. Which way up the larynx appears depends on
   the instrument (otos-models/scope.js), so the learner can switch between the scope, the mirror and the theatre view. */
(function (G) {
  "use strict";
  var host = G.OTOS, L = host && host._labs;
  if (!L) return;
  var I = host._internal, A = I.ACTIONS, esc = I.esc, T = L.T, s = L.s, h = L.h;
  function M() { return G.OTOS_MODELS && G.OTOS_MODELS.scope; }
  var S = {
    title: T("Scope Lab", "स्कोप लैब"), line: T("Pass the nose, watch the cords breathe and speak", "नाक से गुज़रें, वोकल कॉर्ड को साँस और बोलते देखें"),
    intro: T("Learn the way through first. Then read what the scope shows.", "पहले रास्ता सीखें। फिर पढ़ें कि स्कोप क्या दिखाता है।"),
    walk: T("Walk through", "रास्ता"), nose: T("Nose", "नाक"), larynx: T("Larynx", "स्वरयंत्र"), caseN: T("View {n}", "दृश्य {n}"), stops: T("{n} stops", "{n} पड़ाव"),
    prev: T("Back", "पीछे"), nextS: T("Next stop", "अगला पड़ाव"), finish: T("Finish", "समाप्त"), ariaN: T("Nasal endoscope view, right side. Drag or use the arrow keys to look round.", "नाक का एंडोस्कोप दृश्य, दायाँ। देखने के लिए खींचें या तीर कुंजी दबाएँ।"), ariaL: T("Laryngoscope view. Drag or use the arrow keys to look round.", "लैरिंगोस्कोप दृश्य। देखने के लिए खींचें या तीर कुंजी दबाएँ।"),
    breathe: T("Breathe", "साँस"), say: T("Say ee", "ई बोलें"), slow: T("Slow motion", "स्लो मोशन"), voice: T("Voice", "आवाज़"),
    camera: T("Scope", "स्कोप"), mirror: T("Mirror", "मिरर"), theatre: T("Theatre", "थिएटर"), as: T("Seen by", "देखने का तरीका"),
    cameraN: T("Flexible scope from the front: the front of the larynx is at the bottom. The patient's right cord is on your left.", "सामने से फ़्लेक्सिबल स्कोप: स्वरयंत्र का अगला भाग नीचे है। मरीज़ की दाईं कॉर्ड आपके बाएँ है।"),
    mirrorN: T("Laryngeal mirror: one reflection puts the front at the top. The patient's right cord stays on your left.", "लैरिंजियल मिरर: एक परावर्तन से अगला भाग ऊपर दिखता है। मरीज़ की दाईं कॉर्ड आपके बाएँ ही रहती है।"),
    theatreN: T("From the head of the table: the front is at the top. The patient's right cord is on your right.", "मेज़ के सिरहाने से: अगला भाग ऊपर है। मरीज़ की दाईं कॉर्ड आपके दाएँ है।"),
    q: T("What do you see?", "आप क्या देखते हैं?"), red: T("Red flag", "ख़तरे का संकेत"), redN: T("This needs urgent action or specialist review.", "इसमें तुरंत कदम या विशेषज्ञ की समीक्षा चाहिए।"),
    gate: T("What do you do first?", "सबसे पहले क्या करेंगे?"), scopeNow: T("Scope the throat in clinic now", "अभी क्लिनिक में गले का स्कोप करें"), team: T("Keep the patient upright and call the airway team", "मरीज़ को सीधा बैठाए रखें और एयरवे टीम बुलाएँ"),
    gateNo: T("Stop. Touching or upsetting this airway can close it. Call ENT and anaesthesia, and look only where the airway can be secured.", "रुकें। इस वायुमार्ग को छूने या मरीज़ को परेशान करने से यह बंद हो सकता है। ENT और एनेस्थीसिया को बुलाएँ, और वहीं देखें जहाँ वायुमार्ग सुरक्षित किया जा सके।"), gateYes: T("Right. This is the view in theatre, with the airway team ready.", "सही। यह थिएटर का दृश्य है, एयरवे टीम तैयार है।")
  };
  var D = null, f = null, U = null, V = null, W = null;
  function stop() { if (V) { V.dispose(); V = null; } W = null; }
  function open(id) { L.withData("osl", s(S.title), ["scope/content.json"], function (d) { D = d; L.levels(D.nose); L.levels(D.larynx); L.reals().then(function () { if (!host.isOpen()) return; if (id) start(id); else list(); }); }); }
  function all() { return D.nose.concat(D.larynx); }
  function isL(x) { return D.larynx.indexOf(x) >= 0; }
  function group(lst) { return L.caseList("scope", lst, { act: "oscase", name: function (x, r) { return r ? I.t(x.label) : s(S.caseN, { n: lst.indexOf(x) + 1 }); }, line: function (x) { return I.t(x.story); } }); }
  function list(focus) {
    stop();
    L.screen({ view: "osl", title: s(S.title), again: list, back: function () { L.toLabs("scope"); }, focus: focus, html: '<p class="ol-lede">' + h(S.intro) + '</p><h2 class="os-h">' + h(S.walk) + '</h2><ul class="sp-rows">' +
      D.routes.map(function (r) { return I.row("osroute", ' data-t="' + r.id + '"', I.tile("compass"), esc(I.t(r.title)), h(S.stops, { n: r.steps.length })); }).join("") + '</ul><h2 class="os-h">' + h(S.nose) + "</h2>" + group(D.nose) + '<h2 class="os-h">' + h(S.larynx) + "</h2>" + group(D.larynx) });
  }
  function mount(which, fn) {
    var cv = G.document.getElementById("olView");
    L.view3d().then(function (m) { if (!cv || !cv.isConnected) return; if (V) V.dispose(); V = which === "larynx" ? m.larynxView(cv, M()) : m.noseView(cv); fn(V); }).then(null, L.noView);
  }

  /* ---------- walk through ---------- */
  A.osroute = function (b) { U = { route: D.routes.filter(function (r) { return r.id === b.getAttribute("data-t"); })[0], i: 0, mode: "breathe", view: "camera" }; walk(); };
  var LX = { lx_palate: [0, 0.02, 0, 15], lx_base_tongue: [0, 0.06, 4.6, 17.5], lx_epiglottis: [0, 0.14, 0, 12.2], lx_pyriform: [0, 0.08, 18, -2, 5], lx_glottis_rest: [0, 0.75, 0, 0], lx_glottis_phon: [1, 0.75, 0, 0] };
  function walk(focus) {
    stop(); var r = U.route, lx = r.id === "larynx";
    L.screen({ view: "osw", title: s(S.walk), sub: I.t(r.title), again: walk, leave: stop, focus: focus, backLabel: s("allCases"), back: function () { list('[data-act=osroute][data-t="' + r.id + '"]'); },
      html: '<div class="os-lab"><div class="os-see">' + L.plate({ label: s(lx ? S.ariaL : S.ariaN), depth: 0 }) + '</div><div class="os-ctl" id="osStop">' + stopHtml() + "</div></div>" });
    mount(lx ? "larynx" : "nose", function (v) {
      if (lx) v.set(D.larynx[0].draw, { mode: "breathe", view: U.view, still: L.reduced() }); else { v.set(D.nose[0].draw, { side: "R" }); v.route(r.id); }
      W = L.wirePlate({ steer: function (x, y) { L.dot(null); v.steer(x, y); }, depth: function (x) { L.dot(null); v.depth(x); } }); fly();
    });
  }
  function stopHtml() {
    var r = U.route, p = r.steps[U.i], end = U.i === r.steps.length - 1;
    return '<div role="status"><p class="os-n">' + (U.i + 1) + " / " + r.steps.length + '</p><h2 class="ol-q os-q">' + esc(I.t(p.label)) + '</h2><p class="ov-w">' + esc(I.t(p.where)) + '</p><p class="ol-p">' + esc(I.t(p.note)) + '</p></div><div class="ol-btns"><button type="button" class="sp-btn sec" data-act="osprev"' + (U.i ? "" : " disabled") + ">" + h(S.prev) + '</button><button type="button" class="sp-btn pri" data-act="osnext">' + h(end ? S.finish : S.nextS) + "</button></div>" + (r.id === "larynx" ? views() : "");
  }
  // Move to the stop, then mark it once the view has settled.
  function fly() {
    var p = U.route.steps[U.i], v = V, n = U.i; if (!v) return; L.dot(null);
    if (U.route.id === "larynx") { var q = LX[p.id] || [0, 0.5, 0, 0]; v.set(D.larynx[0].draw, { mode: q[0] ? "say" : "breathe", view: U.view, still: L.reduced() }); v.steer(0, 0); v.depth(q[1]); if (W) W.depth(q[1]); mark(function () { return v.where(q[2], q[3], q[4]); }); }
    else { var d = v.visit(p.id); if (W) W.depth(d); if (L.reduced()) v.snap(); mark(function () { return v.where(p.id); }); }
    function mark(at) { if (v.ready && v.ready.then) v.ready.then(function () { dot(at); }); else dot(at); }   // a model still loading has nowhere to put the dot yet
    function dot(at) { G.setTimeout(function () { if (V === v && U && U.i === n) { var z = at(); if (z && z.x > 0.04 && z.x < 0.96 && z.y > 0.04 && z.y < 0.96) L.dot(z); } }, L.reduced() ? 60 : 1500); }
  }
  function step(d, sel) { U.i += d; var e = G.document.getElementById("osStop"); e.innerHTML = stopHtml(); var b = e.querySelector(sel); if (b) try { b.focus({ preventScroll: true }); } catch (x) {} fly(); }
  A.osnext = function () { if (U.i === U.route.steps.length - 1) return list('[data-act=osroute][data-t="' + U.route.id + '"]'); step(1, "[data-act=osnext]"); };
  A.osprev = function () { if (U.i) step(-1, "[data-act=osprev]"); };

  /* ---------- a finding ---------- */
  A.oscase = function (b) { start(b.getAttribute("data-t")); };
  function start(id) { f = all().filter(function (x) { return x.id === id; })[0]; if (!f) return list(); U = { chosen: null, mode: "breathe", view: "camera", slow: false, gate: f.id === "supraglottitis" ? "ask" : null, side: "R" }; show(); }
  function views() { return '<div class="os-as"><span>' + h(S.as) + "</span>" + L.seg("osview", [["camera", s(S.camera)], ["mirror", s(S.mirror)], ["theatre", s(S.theatre)]], U.view, s(S.as)) + '<p class="ov-w" id="osViewN">' + h(S[U.view + "N"]) + "</p></div>"; }
  function show(focus) {
    stop(); var lx = isL(f), pool = lx ? D.larynx : D.nose, ch = L.choices(f, pool), done = U.chosen != null, nx = L.nextOf(pool, f.id), ask = U.gate === "ask" || U.gate === "no";
    L.screen({ view: "osc", title: s(lx ? S.larynx : S.nose) + " " + (pool.indexOf(f) + 1), sub: null, again: show, leave: stop, focus: focus, backLabel: s("allCases"), back: function () { list('[data-act=oscase][data-t="' + f.id + '"]'); },
      html: ask ? '<p class="ol-story">' + esc(I.t(f.story)) + '</p><h2 class="ol-q">' + h(S.gate) + "</h2>" + L.options("osgate", [{ id: "scope", label: S.scopeNow }, { id: "team", label: S.team }], "team", U.gate === "no" ? "scope" : null, S.gateYes, { scope: S.gateNo }) + (U.gate === "no" ? '<button type="button" class="sp-btn pri sp-wide ol-go" data-act="osgate" data-o="team">' + h(S.team) + "</button>" : "")
        : '<div class="os-lab"><div class="os-see">' + L.real(L.plate({ label: s(lx ? S.ariaL : S.ariaN), depth: lx ? 0.5 : 0.2 }) + (lx ? '<div class="os-modes">' + L.seg("osmode", [["breathe", s(S.breathe)], ["say", s(S.say)]], U.mode, s(S.breathe)) + '<button type="button" class="oh-toggle" data-act="osslow" aria-pressed="' + U.slow + '">' + h(S.slow) + "</button></div>" : ""), { key: "scope", lab: "scope", id: f.id, tab: "look", side: /^left/.test(f.id) ? "L" : /^right/.test(f.id) ? "R" : null, done: done, part: lx ? S.larynx : S.nose, word: "3d" }) + "</div>" +
          '<div class="os-ctl">' + (U.gate === "yes" ? '<p class="ov-end ok">' + h(S.gateYes) + "</p>" : "") + '<p class="ol-story os-story">' + esc(I.t(f.story)) + "</p>" + (f.voice ? '<p class="ov-w">' + h(S.voice) + ": " + esc(I.t(f.voice)) + "</p>" : "") + '<h2 class="ol-q">' + h(S.q) + "</h2>" + L.options("osans", ch.opts, f.id, U.chosen, f.look, ch.whyNot) +
          (done ? (f.redFlag ? '<p class="ol-warn"><b>' + h(S.red) + ".</b> " + h(S.redN) + "</p>" : "") + L.notes([["whyL", f.why], ["nextStep", f.next]]) + '<div class="ol-btns">' + (nx ? '<button type="button" class="sp-btn pri" data-act="oscase" data-t="' + nx.id + '">' + h("next") + "</button>" : "") + L.lessonBtn(lx ? "en5-hoarse-voice" : "en4-nose-sinus-anatomy") + "</div>" + L.sources(f.sources) : "") + (lx ? views() : "") + "</div></div>" });
    if (ask) return;
    mount(lx ? "larynx" : "nose", function (v) {
      if (lx) { setL(); v.depth(0.5); } else { v.set(f.draw, { side: "R" }); aim(v); }
      W = L.wirePlate({ steer: v.steer, depth: v.depth }); if (!lx) W.depth(U.d);
    });
  }
  function setL() { if (V) V.set(f.draw, { mode: U.mode, view: U.view, strobe: U.slow, still: L.reduced() }); }
  // Start where the finding can be seen; the learner can still move away.
  function aim(v) { var l = f.draw.lesion, at = l && l.at, k = l && l.kind; v.route(at === "nasopharynx" || k === "ac_polyp" || k === "spur" || k === "turbinate" ? "nose-floor" : "nose-middle"); U.d = at === "nasopharynx" ? 0.84 : k === "ac_polyp" ? 0.7 : k === "haematoma" ? 0.08 : 0.26; v.depth(U.d); if (/bleed|perforation/.test(k)) U.d = v.visit("nf_littles", 11); }
  A.osmode = function (b) { U.mode = b.getAttribute("data-v"); press("osmode", U.mode); setL(); };
  A.osslow = function (b) { U.slow = !U.slow; b.setAttribute("aria-pressed", U.slow); if (U.slow) { U.mode = "say"; press("osmode", "say"); } setL(); };
  A.osview = function (b) { U.view = b.getAttribute("data-v"); press("osview", U.view); var n = G.document.getElementById("osViewN"); if (n) n.textContent = s(S[U.view + "N"]); if (U.route) fly(); else setL(); };
  function press(act, v) { I.root().querySelectorAll("[data-act=" + act + "]").forEach(function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-v") === v); }); }
  A.osgate = function (b) { var ok = b.getAttribute("data-o") === "team"; U.gate = ok ? "yes" : "no"; I.haptic(ok ? "success" : "warning"); show(ok ? "[data-act=osans]" : "[data-act=osgate][data-o=team]"); };
  A.osans = function (b) { if (U.chosen != null) return; U.chosen = b.getAttribute("data-o"); L.record("scope", f.id, U.chosen === f.id); show('[data-act=osans][data-o="' + U.chosen + '"]'); };

  L.add({ id: "scope", title: S.title, line: S.line, count: 31, open: open,
    thumb: '<svg viewBox="0 0 72 72"><circle cx="36" cy="36" r="36" fill="#b9655c" stroke="none"/><path d="M36 60 22 26q14-10 28 0z" fill="#1a0807" stroke="none"/><path stroke="#f3e7da" stroke-width="7" d="M34 61 18 25M38 61l16-36"/><path stroke="#d98d82" stroke-width="4" d="M14 18q8-8 17-2M58 18q-8-8-17-2"/></svg>' });
})(typeof window !== "undefined" ? window : this);
