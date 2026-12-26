/* Neûron Bedside: the hub tab for quick use on duty. ES5. Loaded after neuron-labs.js. Data: neuron/bedside.json.
   A score opens the app's calculator and a protocol opens the app's protocol page, both above Neûron (neuron-bedside.css
   lifts them); closing them, or going back, shows this tab where it was left. A check opens its steps here. */
(function (G) {
  "use strict";
  var host = G.NEURON, L = host && host._labs;
  if (!L || !G.document) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, D = G.document, esc = I.esc, T = L.T;
  var STR = {
    tab: T("Bedside", "बेडसाइड"), line: T("Scores, protocols and short checks", "स्कोर, प्रोटोकॉल और छोटी जाँचें"), back: T("Back to Bedside", "बेडसाइड पर वापस"),
    unit: T("Follow your own unit's protocol.", "अपनी यूनिट के प्रोटोकॉल का पालन करें।"),
    err: T("This page did not load. Check your connection and try again.", "यह पेज लोड नहीं हुआ। अपना कनेक्शन जाँचें और फिर कोशिश करें।"),
    off: T("This did not open. Close Neûron and open it from Home.", "यह नहीं खुला। Neûron बंद करके इसे होम से खोलें।")
  };
  var ICON = { calc: "calc", protocol: "book", check: "check" };
  var data = null, failed = false, top = 0, timer = 0;
  function h(v) { return esc(I.t(v)); }

  function load() {
    failed = false;
    I.getJSON("bedside.json").then(function (d) { data = d; }, function () { failed = true; }).then(function () {
      if (host.isOpen() && st.view === "hub" && st.prefs.tab === "bedside") render();
    });
  }
  function render(focusSel) {
    st.view = "hub"; st.onBack = null;
    if (!data && !failed) load();
    var body = data ? data.groups.map(function (g) {
      return '<h2 class="sp-h2">' + h(g.title) + "</h2>" + '<ul class="sp-rows">' + g.items.map(function (x) {
        return I.row("nbopen", ' data-t="' + esc(x.id) + '"', I.tile(ICON[x.kind]), h(x.title), h(x.line), "");
      }).join("") + "</ul>";
    }).join("") + '<p class="sp-note">' + h(STR.unit) + "</p>"
      : failed ? '<div class="ol-empty" role="alert"><p>' + h(STR.err) + '</p><button type="button" class="sp-btn sec" data-act="nbretry">' + L.h("retry") + "</button></div>"
      : '<p class="ol-empty" role="status">' + L.h("loading") + "</p>";
    I.paint(I.markTop(L.h("sub")) + '<div class="sp-scroll sp-pad"><div class="sp-col">' + host._learn.tabs("bedside") + (host._exam ? host._exam.row() : "") + body + "</div></div>", focusSel);
  }
  function find(id) { var r = null; data.groups.forEach(function (g) { g.items.forEach(function (x) { if (x.id === id) r = x; }); }); return r; }

  function check(x) {
    L.screen({
      view: "nb-check", title: I.t(x.title), sub: I.t(x.line), backLabel: I.t(STR.back), again: function () { check(x); },
      back: function () { I.leave(); I.renderHub('[data-act=nbopen][data-t="' + x.id + '"]'); I.root().querySelector(".sp-scroll").scrollTop = top; },
      html: '<ol class="ln-steps nb-steps">' + x.steps.map(function (s) { return "<li>" + h(s) + "</li>"; }).join("") + '</ol><p class="sp-note">' + h(STR.unit) + "</p>"
    });
  }

  /* ---------- the app's calculators and protocols, above Neûron ---------- */
  function calcOn() { return !!D.querySelector(".mc-overlay.on"); }
  function protoOn() { var o = D.getElementById("sbrefOverlay"); return !!o && o.classList.contains("open"); }
  function lifted() { return D.documentElement.classList.contains("nrn-lift"); }
  function drop() { G.clearInterval(timer); D.documentElement.classList.remove("nrn-lift"); }
  function openApp(x) {
    drop();
    D.documentElement.classList.add("nrn-lift");
    try { if (x.kind === "calc") G.MEDCALC.open(x.ref); else G.SMD_KBPROTO.open({ id: x.ref }); } catch (e) { drop(); I.toast(I.t(STR.off)); return; }
    // The lift stays until Neûron itself closes: these pages load late and have several ways to close.
    timer = G.setInterval(function () { if (!host.isOpen()) drop(); }, 1000);
  }
  // swipe-back.js hands every back step to Neûron while it is open: the page on top closes first.
  var hostBack = host.back;
  host.back = function () {
    if (lifted() && calcOn()) { G.MEDCALC.close(); return true; }
    if (lifted() && protoOn()) { G.SB.closeRef(); return true; }
    return hostBack.apply(host, arguments);
  };

  A.nbretry = function () { failed = false; render(); };
  A.nbopen = function (b) {
    var x = find(b.getAttribute("data-t"));
    if (!x) return;
    if (x.kind !== "check") return openApp(x);
    top = I.root().querySelector(".sp-scroll").scrollTop;
    check(x);
  };
  host.registerHome({ id: "bedside", icon: "pulse", title: STR.tab, line: STR.line, render: render });
})(typeof window !== "undefined" ? window : this);
