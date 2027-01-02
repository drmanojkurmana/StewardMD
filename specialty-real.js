/* Specialty engine: one button on a figure that switches between the drawn view and a real picture. ES5, no dependencies.

   var R = SPECIALTY_REAL.create(host);   one per module; calling it again gives the same one
   R.load("real.json").then(show)         reads the picture list from the module's folder, then shows the case. A missing list means no
                                          buttons, never an error, and a slow one is waited for 3 seconds at most
   R.html(drawnHtml, o)                   gives back the figure with its button, or drawnHtml unchanged when no picture may be shown
   R.has({lab, id, spot, tab})            true when the case has any picture, also one that must wait for the answer
   R.show(key, on)                        switches a figure from code, for example before the drawing needs a tap

   o.key    name of the figure. The learner's choice is remembered under it from case to case
   o.lab, o.id, o.spot, o.tab   what the picture must match (spot is optional)
   o.side   "R" or "L": the PATIENT'S side of what THIS figure shows. A signs figure passes the side of the sign, a scan the
            side of the lesion. null when it is on both sides, in the middle or not known: then no side is claimed
   o.done   true once the learner has answered. Before that only safe pictures show, with a neutral text and no credit
   o.part   {en, hi} neutral words for the picture before the answer: "the face"
   o.word   what the button calls the other view: "drawn" (default), "3d" (only for a real 3D view) or {en, hi}
   o.keep   true for words such as a written report: they stay on the page under the picture
   o.note   {en, hi} one more line under the picture before the answer
   o.tested true for a test done on one side: the side line then says where the patient was tested
   o.wide   true lets the figure use the full width

   Nothing needs wiring after a redraw: clicks go through the module's own actions, and picture loading is heard on the document.
   A picture needs an https src or a path inside the module's folder, plus credit, licence and an https url, or it is not used.
   own: true is for a picture the owner has the rights to and that has no page of its own: credit and licence still show, without a link. */
(function (G) {
  "use strict";
  function T(en, hi) { return { en: en, hi: hi }; }
  var STR = {
    real: T("Real picture", "असली तस्वीर"), drawn: T("Drawn view", "बना हुआ चित्र"), d3: T("3D view", "3D दृश्य"), change: T("Real picture, change to: {w}", "असली तस्वीर, बदलें: {w}"), now: T("Now showing: {w}", "अब सामने है: {w}"),
    wait: T("Loading the picture", "तस्वीर लोड हो रही है"), err: T("This picture did not load. Check your connection and try again.", "तस्वीर लोड नहीं हुई। अपना कनेक्शन जाँचें और फिर कोशिश करें।"), retry: T("Try again", "फिर कोशिश करें"),
    prev: T("Previous picture", "पिछली तस्वीर"), next: T("Next picture", "अगली तस्वीर"), count: T("{a} of {n}", "{n} में से {a}"), larger: T("Open larger: {x}", "बड़ा करके देखें: {x}"), tap: T("Tap the picture to see it larger.", "बड़ा देखने के लिए तस्वीर छुएँ।"),
    later: T("Credit after you answer", "श्रेय आपके उत्तर के बाद"), credit: T("Credit: {c}. Licence: {l}.", "श्रेय: {c}। लाइसेंस: {l}।"), source: T("Open the reference", "संदर्भ खोलें"), flipped: T("This picture is mirrored left to right.", "यह तस्वीर बाएँ से दाएँ पलटी हुई है।"),
    side: T("Here it is the {a} side. In this patient it is the {b} side.", "यहाँ यह {a} ओर है। इस मरीज़ में यह {b} ओर है।"), tested: T("This recording is from the {a} side. This patient was tested on the {b} side.", "यह recording {a} ओर की है। इस मरीज़ की जाँच {b} ओर हुई थी।"), R: T("right", "दाईं"), L: T("left", "बाईं"),
    photo: T("Real photograph of {x}, for you to read", "{x} की असली तस्वीर, आपके पढ़ने के लिए"), scan: T("Real scan of {x}, for you to read", "{x} का असली scan, आपके पढ़ने के लिए"), trace: T("Real recording of {x}, for you to read", "{x} की असली recording, आपके पढ़ने के लिए"), video: T("Real video of {x}, for you to read", "{x} का असली वीडियो, आपके पढ़ने के लिए"),
    big: T("Real picture", "असली तस्वीर"), close: T("Close picture", "तस्वीर बंद करें"), hint: T("Pinch, double-tap or + and -", "पिंच, डबल-टैप या + और -"), zin: T("Zoom in", "ज़ूम करें"), fit: T("Whole picture", "पूरी तस्वीर")
  };

  /* ---------- which pictures (pure, tested in node) ---------- */
  function usable(x) {
    var s = x && x.src;
    return !!(s && typeof s === "string" && (/^https:\/\//i.test(s) || !/^[a-z][a-z0-9+.\-]*:|^\/|\\|\.\./i.test(s)) && x.credit && x.licence && ((x.own === true && !x.url) || /^https:\/\//i.test(x.url || "")));
  }
  function holds(list, v) { return !!v && !!list && list.indexOf(v) >= 0; }
  function pick(items, o) {
    var all = (items || []).filter(function (x) { return usable(x) && x.lab === o.lab && x.tab === o.tab && (holds(x.cases, o.id) || holds(x.spots, o.spot)); });
    function same(x) { return !x.side || x.side === o.side; }
    if (!o.done) return all.filter(function (x) { return x.reveals === false && same(x); });
    return all.filter(same).concat(all.filter(function (x) { return !same(x); }));
  }

  function create(host) {
    if (host._real) return host._real;
    var I = host._internal, st = host._st, A = I.ACTIONS, esc = I.esc, items = [], loading = null, on = {}, figs = {}, Z = null;
    function s(k, v) { return I.t(typeof k === "string" ? STR[k] : k).replace(/\{(\w)\}/g, function (m, x) { return v && v[x] != null ? v[x] : m; }); }
    function h(k, v) { return esc(s(k, v)); }
    function word(f) { return s(f.o.word === "3d" ? "d3" : f.o.word || "drawn"); }
    function cur(f) { return f.list[f.i]; }
    function src(x) { return /^https:/i.test(x.src) ? x.src : I.imgUrl(x.src); }
    function alt(f) { var x = cur(f); return f.o.done && x.alt ? I.t(x.alt) : s(STR[x.kind] ? x.kind : "photo", { x: I.t(f.o.part) }); }
    function boxOf(key) { var r = I.root(); return r.querySelector('[data-sr="' + key + '"]'); }
    function figOf(b) { return figs[b.closest("[data-sr]").getAttribute("data-sr")]; }

    function load(path) {
      if (!loading) loading = I.getJSON(path).then(function (d) { items = d && d.items && d.items.filter ? d.items : []; }, function () { loading = null; }); // the next lab that opens tries again
      return new Promise(function (done) { (loading || Promise.resolve()).then(done); G.setTimeout(done, 3000); });
    }

    function creditHtml(f) {
      var x = cur(f);
      return '<p class="sr-cred">' + (f.o.done ? h("credit", { c: x.credit, l: x.licence }) + (x.url ? ' <a href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">' + h("source") + "</a>" : "") : h("later")) + "</p>";
    }
    function capHtml(f) {
      var x = cur(f), o = f.o, out = "";
      if (o.done) {
        if (x.caption) out += "<p>" + I.tx(x.caption) + "</p>";
        if (x.side && o.side && x.side !== o.side) out += '<p class="sr-side">' + h(o.tested ? "tested" : "side", { a: s(x.side), b: s(o.side) }) + "</p>";
        if (x.flipped) out += "<p>" + h("flipped") + "</p>";
      } else if (o.note) out += "<p>" + h(o.note) + "</p>";
      return out + (x.kind === "video" ? "" : '<p class="sr-tap">' + h("tap") + "</p>") + creditHtml(f);
    }
    function picHtml(f) {
      var x = cur(f), w = +x.w || 4, hh = +x.h || 3, size = ' width="' + w + '" height="' + hh + '"', a = esc(alt(f)), vid = x.kind === "video";
      return '<div class="sr-frame" data-state="' + (vid ? "ok" : "wait") + '" style="--sr-r:' + (hh / w).toFixed(4) + '">' +
        (vid ? '<video class="sr-m" controls playsinline preload="metadata"' + size + ' aria-label="' + a + '" src="' + esc(src(x)) + '"></video>'
          : '<button type="button" class="sr-open" data-act="sropen" aria-label="' + h("larger", { x: alt(f) }) + '"><img class="sr-m" alt="' + a + '"' + size + ' decoding="async" draggable="false" referrerpolicy="no-referrer" src="' + esc(src(x)) + '"></button>') +
        '<p class="sr-wait">' + h("wait") + '</p><div class="sr-err"><p>' + h("err") + '</p><button type="button" class="sp-btn sec" data-act="srretry">' + h("retry") + '</button></div></div><div class="sr-cap">' + capHtml(f) + "</div>";
    }
    function html(drawn, o) {
      var list = pick(items, o), was = figs[o.key], f, i, lit, w;
      if (!list.length) { delete figs[o.key]; return drawn; }
      f = figs[o.key] = { list: list, o: o, i: 0 };
      i = was ? list.indexOf(cur(was)) : -1; if (i > 0 && was.o.id === o.id) f.i = i;
      lit = !!on[o.key]; w = word(f);
      return '<div class="sr' + (lit ? " on" : "") + (o.keep ? " keep" : "") + (o.wide ? "" : " slim") + '" data-sr="' + esc(o.key) + '"><div class="sr-bar">' +
        (list.length > 1 ? '<div class="sr-nav"><button type="button" class="sr-step back" data-act="srstep" data-v="-1" aria-label="' + h("prev") + '">' + I.ico("chev") + '</button><span class="sr-n">' + h("count", { a: f.i + 1, n: list.length }) + '</span><button type="button" class="sr-step" data-act="srstep" data-v="1" aria-label="' + h("next") + '">' + I.ico("chev") + "</button></div>" : "") +
        '<button type="button" class="sr-btn" data-act="srview" data-k="' + esc(o.key) + '" aria-pressed="' + lit + '"' + (lit ? ' aria-label="' + h("change", { w: w }) + '"' : "") + ">" + esc(lit ? w : s("real")) + '</button></div><div class="sr-box"><div class="sr-drawn">' + drawn + '</div><div class="sr-real">' + (lit ? picHtml(f) : "") + '</div></div><span class="sp-sr sr-say" role="status"></span></div>';
    }

    /* ---------- switching, without redrawing the lab ---------- */
    function say(el, t) { el.querySelector(".sr-say").textContent = t; }
    function fill(key) {
      var el = boxOf(key), f = figs[key], lit = !!on[key], b, n;
      if (!el || !f) return;
      b = el.querySelector(".sr-btn"); n = el.querySelector(".sr-n");
      el.classList.toggle("on", lit); b.setAttribute("aria-pressed", String(lit)); b.textContent = lit ? word(f) : s("real");
      if (lit) b.setAttribute("aria-label", s("change", { w: word(f) })); else b.removeAttribute("aria-label");
      if (n) n.textContent = s("count", { a: f.i + 1, n: f.list.length });
      el.querySelector(".sr-real").innerHTML = lit ? picHtml(f) : "";
      say(el, s("now", { w: lit ? s("real") + (n ? ", " + n.textContent : "") : word(f) }));
    }
    function show(key, lit) { if (!!on[key] === !!lit) return; on[key] = !!lit; fill(key); }
    A.srview = function (b) { var k = b.getAttribute("data-k"); I.haptic("light"); show(k, !on[k]); };
    A.srstep = function (b) { var f = figOf(b), n = f.list.length; f.i = (f.i + +b.getAttribute("data-v") + n) % n; fill(f.o.key); };
    A.srretry = function (b) { var k = figOf(b).o.key; fill(k); boxOf(k).querySelector(".sr-btn").focus({ preventScroll: true }); };
    // load and error do not bubble, so they are caught on the way down; a redraw then needs no new listeners.
    function heard(e) {
      var m = e.target, fr = m && m.classList && m.classList.contains("sr-m") && I.root().contains(m) && m.closest(".sr-frame"), bad = e.type === "error";
      if (!fr) return;
      fr.setAttribute("data-state", bad ? "err" : "ok"); if (bad) say(fr.closest(".sr"), s("err"));
    }
    G.document.addEventListener("load", heard, true); G.document.addEventListener("error", heard, true);
    G.document.addEventListener("contextmenu", function (e) { if (e.target.closest && e.target.closest(".sr-frame") && I.root().contains(e.target)) e.preventDefault(); }); // a long press would show the file name

    /* ---------- larger, in the engine's own zoom stage ---------- */
    A.sropen = function (b) {
      var f = figOf(b), x = cur(f), r = I.root(), z, before = st.onBack, stage;
      if (Z && Z.isConnected) return;
      z = Z = G.document.createElement("div"); z.className = "sp-zoom sr-zoom pre";
      z.setAttribute("role", "dialog"); z.setAttribute("aria-modal", "true"); z.setAttribute("aria-label", s("big"));
      z.innerHTML = I.top(s("close"), h("big"), h("hint"), '<button type="button" class="sp-icon" data-act="srzin" aria-label="' + h("zin") + '">' + (I.ico("plus") || "+") + '</button><button type="button" class="sp-icon" data-act="srzfit" aria-label="' + h("fit") + '">' + (I.ico("target") || "=") + "</button>") +
        '<div class="sp-stage"><img src="' + esc(src(x)) + '" alt="' + esc(alt(f)) + '" width="' + (+x.w || 4) + '" height="' + (+x.h || 3) + '" draggable="false" referrerpolicy="no-referrer"></div><div class="sp-zcap sr-cap">' + (f.o.done && x.caption ? "<p>" + I.tx(x.caption) + "</p>" : "") + creditHtml(f) + "</div>";
      z.addEventListener("contextmenu", function (e) { e.preventDefault(); });
      z.addEventListener("keydown", function (e) { // the lab under it must not hear these
        if (e.key === "Escape" || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === "+" || e.key === "=") z._z.zoomBy(1.25); else if (e.key === "-") z._z.zoomBy(0.8); else if (e.key === "0") z._z.reset(); else { e.stopPropagation(); return; }
        e.preventDefault(); e.stopPropagation();
      });
      [].forEach.call(r.children, function (c) { c.inert = true; });
      r.appendChild(z); stage = z.querySelector(".sp-stage");
      // The app scales its pages (CSS zoom) and the zoom stage counts screen pixels: undone here, or the picture is off centre and cut on a tablet.
      stage.style.zoom = stage.offsetWidth / stage.getBoundingClientRect().width || 1;
      z._z = G.SPECIALTY_STAGE.attach(stage, z.querySelector("img"));
      st.onBack = function () {
        st.onBack = before; Z = null; [].forEach.call(r.children, function (c) { if (c !== z) c.inert = false; });
        z.classList.add("pre", "out"); G.setTimeout(function () { z.remove(); }, 150);
        var el = boxOf(f.o.key), q = el && (el.querySelector(".sr-open") || el.querySelector(".sr-btn")); if (q) q.focus({ preventScroll: true });
        return true;
      };
      G.requestAnimationFrame(function () { G.requestAnimationFrame(function () { if (Z === z) z.classList.remove("pre"); }); });
      z.querySelector(".sp-back").focus({ preventScroll: true });
    };
    A.srzin = function () { if (Z) Z._z.zoomBy(1.5); };
    A.srzfit = function () { if (Z) Z._z.reset(); };

    host._real = { load: load, html: html, show: show, has: function (o) { return pick(items, { lab: o.lab, id: o.id, spot: o.spot, tab: o.tab, done: true }).length > 0; } };
    return host._real;
  }

  var API = { create: create, pick: pick, usable: usable, STR: STR };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else G.SPECIALTY_REAL = API;
})(typeof window !== "undefined" ? window : this);
