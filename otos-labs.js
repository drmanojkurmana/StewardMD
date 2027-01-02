/* Otós Labs: the hub tab that lists the four labs, and the parts they share (case lists, answer options, progress).
   ES5. A lab registers with host._labs.add({id, title, line, count, thumb, open(caseId?)}). Results are kept in
   store.otos[lab][case] = 1 right, 0 wrong, and each finished case counts as an attempt (SPECIALTY_CORE.recordSim). */
(function (G) {
  "use strict";
  var host = G.OTOS, C = G.SPECIALTY_CORE;
  if (!host || !host.registerHome || !host._internal || !G.document) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, esc = I.esc, ico = I.ico;
  function T(en, hi) { return { en: en, hi: hi }; }
  var STR = {
    labs: T("Labs", "लैब"), labsLine: T("Test hearing, read eye movements, steer the scope", "सुनने की जाँच, आँखों की गति, स्कोप चलाना"),
    sub: T("Ear, Nose and Throat", "कान, नाक और गला"), of: T("{d} of {n} cases right", "{n} में से {d} केस सही"), fresh: T("{n} cases", "{n} केस"),
    drills: T("Emergencies", "आपात स्थिति"), drillsLine: T("Timed drills: bleeding, airway, button battery", "समय के साथ ड्रिल: रक्तस्राव, वायुमार्ग, बटन बैटरी"),
    ops: T("Operations", "ऑपरेशन"), opsLine: T("Tonsillectomy, mastoidectomy, septoplasty and more in SURGˣ", "SURGˣ में टॉन्सिलेक्टॉमी, मास्टॉइडेक्टॉमी, सेप्टोप्लास्टी और अन्य"),
    loading: T("Loading", "लोड हो रहा है"), loadErr: T("This lab did not load. Check your connection and try again.", "यह लैब लोड नहीं हुई। अपना कनेक्शन जाँचें और फिर कोशिश करें।"), retry: T("Try again", "फिर कोशिश करें"),
    backLabs: T("Back to Labs", "लैब पर वापस"), cases: T("Cases", "केस"), mbbs: T("MBBS", "MBBS"), resident: T("Resident", "Resident"),
    right: T("Right", "सही"), notRight: T("Not right", "सही नहीं"), done: T("Done", "हो गया"), again: T("Try again", "फिर से करें"), age: T("{a} years, {s}", "{a} वर्ष, {s}"), m: T("male", "पुरुष"), f: T("female", "महिला"), months: T("{a} months, {s}", "{a} महीने, {s}"),
    yourAnswer: T("Your answer", "आपका उत्तर"), answer: T("Answer", "उत्तर"), next: T("Next case", "अगला केस"), allCases: T("All cases", "सभी केस"), back: T("Back to the lab", "लैब पर वापस"),
    nextStep: T("What to do next", "आगे क्या करें"), remember: T("Remember", "याद रखें"), whyNot: T("Why not", "क्यों नहीं"), src: T("References", "संदर्भ"), lesson: T("Read the lesson", "पाठ पढ़ें"), depth: T("Depth", "गहराई"), noView: T("The 3D view is not available on this device.", "इस डिवाइस पर 3D दृश्य उपलब्ध नहीं।"), look: T("What you see", "क्या दिखता है"), whyL: T("Why", "क्यों")
  };
  function s(k, v) { return I.t(typeof k === "string" ? STR[k] || T(k, k) : k).replace(/\{(\w)\}/g, function (m, x) { return v && v[x] != null ? v[x] : m; }); }
  function h(k, v) { return esc(s(k, v)); }
  var labs = [], cache = {};

  function prog(id) { var o = st.store.otos || (st.store.otos = {}); return o[id] || (o[id] = {}); }
  function rightCount(id) { var p = prog(id), n = 0; Object.keys(p).forEach(function (k) { if (p[k]) n++; }); return n; }
  function record(id, caseId, ok) {
    var p = prog(id); if (!p[caseId]) p[caseId] = ok ? 1 : 0;
    try { C.recordSim(st.store, "lab-" + id, ok, ok ? null : caseId, I.today()); } catch (e) {}
    I.save(); I.haptic(ok ? "success" : "warning");
  }
  function load(path) {
    if (!cache[path]) cache[path] = I.getJSON(path).then(null, function (e) { delete cache[path]; throw e; });
    return cache[path];
  }

  /* One screen. o: {view, title, sub, html, focus, back: fn, again: fn, leave: fn}. */
  function screen(o) {
    if (st.view !== o.view) I.leave();
    st.view = o.view; st.again = o.again || null; st.onBack = o.back ? function () { o.back(); return true; } : null; if (o.leave) st.onLeave = o.leave;
    I.paint(I.top(o.backLabel || s("backLabs"), esc(o.title), o.sub ? esc(o.sub) : "", I.langBtn()) + '<div class="sp-scroll"><div class="ol-wrap' + (o.cls ? " " + o.cls : "") + '">' + o.html + "</div></div>", o.focus || null);
  }
  // Waits for files behind one screen: load line, then run(); a failure shows a retry.
  function withData(view, title, files, run, back) {
    var ready = false;
    function wait(err) {
      screen({ view: view, title: title, back: back || toLabs, again: function () { wait(err); }, html: err ? '<div class="ol-empty"><p>' + h("loadErr") + '</p><button type="button" class="sp-btn sec" data-act="olretry">' + h("retry") + "</button></div>" : '<p class="ol-empty" role="status">' + h("loading") + "</p>" });
    }
    function go() { Promise.all(files.map(load)).then(function (d) { ready = true; if (host.isOpen()) run.apply(null, d); }, function () { if (host.isOpen()) wait(true); }); }
    A.olretry = function () { wait(); go(); };
    go();
    G.setTimeout(function () { if (!ready && host.isOpen()) wait(); }, 120);
  }
  function toLabs(id) { I.leave(); I.setPref("tab", "clinic"); I.renderHub(typeof id === "string" ? '.ol-lab[data-t="' + id + '"]' : null); }

  /* ---------- hub tab ---------- */
  function render(focusSel) {
    st.view = "hub"; st.onBack = null;
    var rows = labs.map(function (l) {
      var d = rightCount(l.id);
      return '<li><button type="button" class="ol-lab" data-act="lab" data-t="' + l.id + '"><span class="ol-thumb" aria-hidden="true">' + l.thumb + '</span><span class="ol-lab-b"><b>' + h(l.title) + "</b><span>" + h(l.line) + "</span>" +
        '<span class="ol-n">' + (d ? h("of", { d: I.fmt(d), n: I.fmt(l.count) }) : l.count ? h("fresh", { n: I.fmt(l.count) }) : "") + '</span></span><span class="sp-chev" aria-hidden="true">' + ico("chev") + "</span></button></li>";
    }).join("");
    var K = host._labs.check; // testing a real patient comes first
    if (K) rows = '<li><button type="button" class="ol-lab ol-check" data-act="olcheck" data-t="check"><span class="ol-thumb" aria-hidden="true"><svg viewBox="0 0 72 72"><path class="th-t" d="M20 40V34a16 16 0 0 1 32 0v6"/><rect class="th-f" x="15" y="38" width="9" height="15" rx="4"/><rect class="th-f" x="48" y="38" width="9" height="15" rx="4"/><path class="th-t" d="M31 46v-6M36 50V36M41 46v-6"/></svg></span><span class="ol-lab-b"><b>' + h(K.title) + "</b><span>" + h(K.line) + '</span></span><span class="sp-chev" aria-hidden="true">' + ico("chev") + "</span></button></li>" + rows;
    var drill = host._sims.length ? I.row("oldrills", "", I.tile("siren"), h("drills"), h("drillsLine")) : "";
    var ops = G.SURGX && G.SURGX.open ? I.row("olops", "", I.tile("scalpel"), h("ops"), h("opsLine")) : "";
    I.paint(I.markTop(h("sub")) + '<div class="sp-scroll sp-pad"><div class="sp-col">' + host._learn.tabs("clinic") + '<ul class="ol-labs">' + rows + "</ul>" +
      (drill || ops ? '<ul class="sp-rows ol-more">' + drill + ops + "</ul>" : "") + "</div></div>", focusSel);
  }
  A.lab = function (b) { var id = b.getAttribute("data-t"); labs.forEach(function (l) { if (l.id === id) l.open(); }); };
  A.olcheck = function () { host._labs.check.open(); };
  A.oldrills = function () { I.setPref("tab", "test"); I.renderHub("[data-act=sim]"); };
  A.olops = function () { try { G.SURGX.open(); } catch (e) {} };

  /* ---------- shared pieces ---------- */
  function who(c) {
    var sx = s(c.sex === "f" ? "f" : "m");
    return c.age < 1 ? s("months", { a: Math.round(c.age * 12), s: sx }) : s("age", { a: c.age, s: sx });
  }
  // Case list by level; name(c, i) must not give the diagnosis away before the case is solved.
  function caseList(lab, cases, o) {
    var p = prog(lab), out = "";
    ["mbbs", "resident"].forEach(function (lv) {
      var list = cases.filter(function (c) { return c.level === lv; });
      if (!list.length) return;
      out += '<h2 class="sp-h2">' + h(lv) + '</h2><ul class="ol-cases">' + list.map(function (c) {
        var i = cases.indexOf(c), r = p[c.id];
        return '<li><button type="button" class="ol-case" data-act="' + o.act + '" data-t="' + esc(c.id) + '"><span class="ol-num" aria-hidden="true">' + (i + 1) + '</span><span class="ol-case-b"><b>' + esc(o.name(c, r)) + "</b><span>" + esc(o.line(c, r)) + "</span></span>" +
          (r == null ? "" : '<span class="ol-mark ' + (r ? "ok" : "no") + '">' + ico(r ? "check" : "refresh") + '<span class="sp-sr">' + h(r ? "right" : "again") + "</span></span>") + "</button></li>";
      }).join("") + "</ul>";
    });
    return out;
  }
  // Answer options. st0: {chosen}. After a choice every option stays, marked, with its reason.
  function options(act, opts, right, chosen, why, whyNot) {
    return '<div class="ol-opts" role="group">' + opts.map(function (o) {
      var on = chosen === o.id, ok = o.id === right, cls = chosen == null ? "" : ok ? " ok" : on ? " no" : " off", note = chosen == null ? null : ok ? why : (whyNot || {})[o.id];
      return '<button type="button" class="ol-opt' + cls + '" data-act="' + act + '" data-o="' + esc(o.id) + '"' + (chosen == null ? "" : ' aria-disabled="true"') + '><span class="ol-opt-h">' + esc(I.t(o.label)) +
        (chosen == null || !(ok || on) ? "" : '<span class="ol-tag">' + (ok ? ico("check") + h("answer") : h("yourAnswer")) + "</span>") + "</span>" + (note ? '<span class="ol-opt-n">' + esc(I.t(note)) + "</span>" : "") + "</button>";
    }).join("") + "</div>";
  }
  // A reference is "text, url", {label, url} or {org, title, year, url}.
  function refOf(x) {
    if (typeof x === "string") { var m = /^(.*?),?\s*(https?:\/\/\S+)$/.exec(x); return m && m[1] ? { label: m[1], url: m[2] } : { label: x }; }
    if (x.label) return x;
    var t = x.title || "";
    return { label: (x.org && t.indexOf(x.org) !== 0 ? x.org + ": " : "") + t + (x.year && t.indexOf(x.year) < 0 ? ", " + x.year : ""), url: x.url };
  }
  function sources(list) {
    if (!list || !list.length) return "";
    return '<details class="ol-src"><summary>' + h("src") + "</summary><ul>" + list.map(refOf).map(function (x) { return "<li>" + (x.url ? '<a href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">' + esc(x.label) + "</a>" : esc(x.label)) + "</li>"; }).join("") + "</ul></details>";
  }
  function notes(rows) { return '<dl class="ol-notes">' + rows.filter(function (r) { return r[1]; }).map(function (r) { return "<dt>" + h(r[0]) + "</dt><dd>" + esc(I.t(r[1])) + "</dd>"; }).join("") + "</dl>"; }
  function seg(act, items, cur, label) {
    return '<div class="sp-seg ol-seg" role="group" aria-label="' + esc(label) + '">' + items.map(function (x) { return '<button type="button" data-act="' + act + '" data-v="' + x[0] + '" aria-pressed="' + (x[0] === cur) + '">' + esc(x[1]) + "</button>"; }).join("") + "</div>";
  }
  function lessonBtn(id) { return host._learn && host._learn.meta && host._learn.meta(id) ? '<button type="button" class="sp-btn sec" data-act="ollesson" data-t="' + id + '">' + ico("book") + " " + h("lesson") + "</button>" : ""; }
  A.ollesson = function (b) { // Opening a lesson clears the way back, and its file loads first, so the return to this lab is set once the lesson shows.
    var again = st.again, id = b.getAttribute("data-t"), n = 0;
    A.lesson({ getAttribute: function (k) { return k === "data-l" ? id : null; } });
    (function ret() { if (st.view === "lesson-load" && n++ < 200) return G.setTimeout(ret, 50); if (/^lesson/.test(st.view) && again) I.setRet(function () { again(); }, s("back")); })();
  };
  function nextOf(cases, id) { var i, p = cases.map(function (c) { return c.id; }).indexOf(id); for (i = p + 1; i < cases.length; i++) return cases[i]; return null; }
  function reduced() { try { return G.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }

  /* ---------- the 3D views (otos-3d.mjs, three.js): loaded by the first lab that needs them ---------- */
  var three = null;
  function view3d() {
    if (!three) {
      var V = (G.OTOS_LOADER && G.OTOS_LOADER.V) || "1", p;
      try { p = (new Function("u", "return import(u)"))("/otos-3d.mjs?v=" + V); } catch (e) { p = Promise.reject(e); }
      three = p.then(function (m) { return m; }, function (e) { three = null; throw e; });
    }
    return three;
  }

  // The shared realistic patient (specialty-patient.mjs), loaded the same way.
  var pat = null;
  function patient3d() {
    if (!pat) {
      var V = (G.OTOS_LOADER && G.OTOS_LOADER.V) || "1", p;
      try { p = (new Function("u", "return import(u)"))("/specialty-patient.mjs?v=" + V); } catch (e) { p = Promise.reject(e); }
      pat = p.then(null, function (e) { pat = null; throw e; });
    }
    return pat;
  }

  // A real photograph beside the 3D view (specialty-real.js, otos/real.json). Without a picture the figure is unchanged.
  function real(html, o) { return G.SPECIALTY_REAL.create(host).html(html, o); }
  function reals() { return G.SPECIALTY_REAL.create(host).load("real.json"); }

  /* The round view through a scope: a clock ring, drag or arrow keys to look round, and a depth slider. */
  function plate(o) { // o: {label, cls, extra}
    var t = "", i, q; for (i = 0; i < 60; i++) { q = i * 6 * Math.PI / 180; t += '<path d="M' + (100 + Math.sin(q) * 98.6).toFixed(1) + " " + (100 - Math.cos(q) * 98.6).toFixed(1) + "L" + (100 + Math.sin(q) * (i % 5 ? 97 : 94.6)).toFixed(1) + " " + (100 - Math.cos(q) * (i % 5 ? 97 : 94.6)).toFixed(1) + '"' + (i % 5 ? "" : ' class="h"') + "/>"; }
    return '<div class="ol-plate ' + (o.cls || "") + '" id="olPlate" tabindex="0" role="application" aria-label="' + esc(o.label) + '"><canvas id="olView" aria-hidden="true"></canvas><svg class="ol-ring" viewBox="0 0 200 200" aria-hidden="true">' + t + '</svg><i class="ol-dot" id="olDot" hidden></i>' + (o.extra || "") + '</div><label class="ol-depth"><span>' + h(STR.depth) + '</span><input type="range" id="olDepth" min="0" max="100" value="' + Math.round((o.depth || 0) * 100) + '"></label>';
  }
  // v: {steer(x, y), depth(0..1), tap(x, y)?}. x and y run from -1 to 1 across the plate.
  function wirePlate(v) {
    var p = G.document.getElementById("olPlate"), d = G.document.getElementById("olDepth"), at = [0, 0], from = null; if (!p) return;
    function lim(x) { return Math.max(-1, Math.min(1, x)); }
    p.addEventListener("pointerdown", function (e) { if (from) return; from = { id: e.pointerId, x: e.clientX, y: e.clientY, a: at.slice(), moved: false }; try { p.setPointerCapture(e.pointerId); } catch (x) {} });
    p.addEventListener("pointermove", function (e) { if (!from || e.pointerId !== from.id) return; var w = p.clientWidth / 2, dx = e.clientX - from.x, dy = e.clientY - from.y; if (Math.abs(dx) + Math.abs(dy) > 8) from.moved = true; if (from.moved) { at = [lim(from.a[0] - dx / w), lim(from.a[1] + dy / w)]; v.steer(at[0], at[1]); } });
    function up(e) { if (!from || e.pointerId !== from.id) return; var f = from; from = null; if (!f.moved && e.type === "pointerup" && v.tap) { var r = p.getBoundingClientRect(); v.tap((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); } }
    p.addEventListener("pointerup", up); p.addEventListener("pointercancel", up);
    p.addEventListener("keydown", function (e) { var k = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.15], ArrowDown: [0, -0.15] }[e.key]; if (k) { e.preventDefault(); at = [lim(at[0] + k[0]), lim(at[1] + k[1])]; v.steer(at[0], at[1]); } else if (/^[+=-]$/.test(e.key)) { e.preventDefault(); d.value = +d.value + (e.key === "-" ? -8 : 8); v.depth(d.value / 100); } });
    d.addEventListener("input", function () { v.depth(d.value / 100); });
    return { centre: function () { at = [0, 0]; }, depth: function (x) { d.value = Math.round(x * 100); } };
  }
  function dot(pt, ok) { var e = G.document.getElementById("olDot"); if (!e) return; if (!pt) { e.hidden = true; return; } e.hidden = false; e.className = "ol-dot" + (ok === false ? " no" : ""); e.style.left = pt.x * 100 + "%"; e.style.top = pt.y * 100 + "%"; }
  function noView() { var c = G.document.getElementById("olView"); if (c && c.parentNode) { c.parentNode.classList.add("none"); c.parentNode.setAttribute("data-msg", s("noView")); } }
  // Findings carry core / intermediate / advanced; the hub groups by MBBS and Resident.
  function levels(list) { list.forEach(function (f) { f.level = f.level === "core" || f.level === "mbbs" ? "mbbs" : "resident"; }); return list; }
  // Four answers: the finding, what it is confused with, then others from the list. The order depends only on the id.
  function choices(f, list) {
    var ids = [f.id].concat(f.confusedWith).slice(0, 4), i, sum = 0, by = {}; list.forEach(function (x) { by[x.id] = x; });
    for (i = 0; i < list.length && ids.length < 4; i++) if (ids.indexOf(list[i].id) < 0) ids.push(list[i].id);
    for (i = 0; i < f.id.length; i++) sum += f.id.charCodeAt(i); ids = ids.sort(); ids = ids.slice(sum % 4).concat(ids.slice(0, sum % 4));
    var why = {}; ids.forEach(function (x) { if (x !== f.id) why[x] = { en: "It would show: " + by[x].look.en, hi: "उसमें यह दिखता: " + (by[x].look.hi || by[x].look.en) }; });
    return { opts: ids.map(function (x) { return { id: x, label: by[x].label }; }), whyNot: why };
  }

  host._labs = {
    plate: plate, wirePlate: wirePlate, dot: dot, noView: noView, levels: levels, choices: choices,
    add: function (l) { if (!labs.some(function (x) { return x.id === l.id; })) labs.push(l); }, list: labs, screen: screen, withData: withData, toLabs: toLabs, record: record, prog: prog,
    caseList: caseList, options: options, sources: sources, notes: notes, seg: seg, lessonBtn: lessonBtn, nextOf: nextOf, who: who, view3d: view3d, patient3d: patient3d, real: real, reals: reals, reduced: reduced, T: T, s: s, h: h, STR: STR
  };
  host.registerHome({ id: "clinic", icon: "steth", title: STR.labs, line: STR.labsLine, render: render });
})(typeof window !== "undefined" ? window : this);
