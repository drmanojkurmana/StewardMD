/* Neûron Labs: the hub tab that lists the labs, and the parts they share (case list, sources, progress). The same shape
   as otos-labs.js, and drawn by otos-labs.css. ES5. A lab registers with host._labs.add({id, title, line, count, thumb,
   open(caseId?)}); one with locked: {en, hi} is listed but does not open. Results are kept in store.neuron[lab][case] = 1 right, 0 wrong, and each finished case counts as an attempt (SPECIALTY_CORE.recordSim). */
(function (G) {
  "use strict";
  var host = G.NEURON, C = G.SPECIALTY_CORE;
  if (!host || !host.registerHome || !host._internal || !G.document) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, esc = I.esc, ico = I.ico;
  function T(en, hi) { return { en: en, hi: hi }; }
  var STR = {
    labs: T("Labs", "लैब"), labsLine: T("Make a lesion and watch the signs, or find the lesion from the signs", "घाव बनाएँ और संकेत देखें, या संकेतों से घाव खोजें"),
    sub: T("Neurology", "न्यूरोलॉजी"), of: T("{d} of {n} cases right", "{n} में से {d} केस सही"), fresh: T("{n} cases", "{n} केस"),
    loading: T("Loading", "लोड हो रहा है"), loadErr: T("This lab did not load. Check your connection and try again.", "यह लैब लोड नहीं हुई। अपना कनेक्शन जाँचें और फिर कोशिश करें।"), retry: T("Try again", "फिर कोशिश करें"),
    backLabs: T("Back to Labs", "लैब पर वापस"), cases: T("Cases", "केस"), mbbs: T("MBBS", "MBBS"), resident: T("Resident", "Resident"),
    right: T("Right", "सही"), notRight: T("Not right", "सही नहीं"), done: T("Done", "हो गया"), again: T("Try again", "फिर से करें"), age: T("{a} years, {s}", "{a} वर्ष, {s}"), m: T("male", "पुरुष"), f: T("female", "महिला"), months: T("{a} months, {s}", "{a} महीने, {s}"),
    next: T("Next patient", "अगला मरीज़"), allCases: T("All patients", "सभी मरीज़"), back: T("Back to the lab", "लैब पर वापस"),
    src: T("References", "संदर्भ"), lesson: T("Read the lesson", "पाठ पढ़ें")
  };
  function s(k, v) { return I.t(typeof k === "string" ? STR[k] || T(k, k) : k).replace(/\{(\w)\}/g, function (m, x) { return v && v[x] != null ? v[x] : m; }); }
  function h(k, v) { return esc(s(k, v)); }
  var labs = [], cache = {};

  function prog(id) { var o = st.store.neuron || (st.store.neuron = {}); return o[id] || (o[id] = {}); }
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
  function toLabs(id) { I.leave(); I.setPref("tab", "clinic"); I.renderHub(typeof id === "string" ? '[data-act=lab][data-t="' + id + '"]' : null); }

  /* ---------- hub tab ---------- */
  function render(focusSel) {
    st.view = "hub"; st.onBack = null;
    var rows = labs.map(function (l) {
      var d = rightCount(l.id);
      return '<li><button type="button" class="ol-lab" data-act="lab" data-t="' + l.id + '"' + (l.locked ? ' aria-disabled="true"' : "") + '><span class="ol-thumb" aria-hidden="true">' + l.thumb + '</span><span class="ol-lab-b"><b>' + h(l.title) + "</b><span>" + h(l.line) + "</span>" +
        '<span class="ol-n">' + (l.locked ? h(l.locked) : d ? h("of", { d: I.fmt(d), n: I.fmt(l.count) }) : h("fresh", { n: I.fmt(l.count) })) + '</span></span><span class="sp-chev" aria-hidden="true">' + ico(l.locked ? "lock" : "chev") + "</span></button></li>";
    }).join("");
    I.paint(I.markTop(h("sub")) + '<div class="sp-scroll sp-pad"><div class="sp-col">' + host._learn.tabs("clinic") + '<ul class="ol-labs">' + rows + "</ul>" + "</div></div>", focusSel);
  }
  A.lab = function (b) { var id = b.getAttribute("data-t"); labs.forEach(function (l) { if (l.id === id && !l.locked) l.open(); }); };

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

  host._labs = {
    add: function (l) { if (!labs.some(function (x) { return x.id === l.id; })) labs.push(l); }, list: labs, screen: screen, withData: withData, toLabs: toLabs, record: record, prog: prog,
    caseList: caseList, sources: sources, seg: seg, lessonBtn: lessonBtn, nextOf: nextOf, who: who, reduced: reduced, T: T, s: s, h: h, STR: STR
  };
  host.registerHome({ id: "clinic", icon: "steth", title: STR.labs, line: STR.labsLine, render: render });
})(typeof window !== "undefined" ? window : this);
