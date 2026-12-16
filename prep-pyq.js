/* PrepNucleus previous-year questions (PYQ). ES5. window.PREP_PYQ, loaded by prep-loader.js after prep.js; draws through
   PREP._host. prep.js forwards every data-act starting "y-" here, asks back() first, and calls chips(), figure() and
   prov() while drawing a question.
   Data (tools/prep-pyq.mjs, served from R2 through /api/prep/bank/v2/pyq/): index.json { papers, file, tags, mods } and
   the items file it names. Both are kept in IndexedDB prep-bank so papers open offline after the first time.
   Honesty: every paper here is a memory-based recall, labelled "recall" everywhere; NBEMS does not publish NEET-PG
   papers. Flagged items (key unclear, image missing, disputed, papers that disagree) and items under review in the
   quality sidecar (requires_review/rejected/retired) never show.
   Screens: Previous year papers (home row) -> a paper (timed test in the NEET-PG pattern from MOCKS, or practice);
   a PYQ chip on a module; "Asked in NEET-PG 2025 (recall)" chips on bank and PYQ items; question images with tap to
   enlarge (tap again for 2.2x; back or Escape closes). */
(function (G) {
  "use strict";
  /* Credits sit behind one small "Image attribution and license" line (smd-attrib.js, owner 2026-12-16). */
  function attribLine(info) { return G.SMD_ATTRIB ? G.SMD_ATTRIB.link(info) : ""; }

  var EXAM_LABEL = { "neet-pg": "NEET-PG", aipgmee: "AIPGMEE", "ini-cet": "INI-CET", "aiims-pg": "AIIMS PG", "neet-ss": "NEET-SS", "ini-ss": "INI-SS", usmle: "USMLE" };
  // AIPGMEE was the all-India PG entrance before NEET-PG (2017 session onwards): its papers sit on the NEET-PG tab.
  // INI-CET papers (owner 2026-11-13) share the list; AIIMS PG (2019, May 2020) was INI-CET's forerunner.
  var PG = { "neet-pg": 1, aipgmee: 1, "ini-cet": 1, "aiims-pg": 1, "neet-ss": 1, "ini-ss": 1 };
  // Papers screen tabs, one per exam family (owner 2026-11-13: NEET-SS and INI-SS joined NEET-PG and INI-CET).
  var TABS = [["pg", "NEET-PG", { "neet-pg": 1, aipgmee: 1 }], ["inicet", "INI-CET", { "ini-cet": 1, "aiims-pg": 1 }], ["neetss", "NEET-SS", { "neet-ss": 1 }], ["iniss", "INI-SS", { "ini-ss": 1 }]];
  function tabOf(exam) { for (var i = 0; i < TABS.length; i++) if (TABS[i][2][exam]) return TABS[i][0]; return "pg"; }
  // A paper's timed test follows its own exam's pattern (MOCKS: NEET-PG 200 Q / 210 min +4/-1, INI-CET 200 / 180 +1/-1/3).
  // INI-SS: 80 Q / 90 min, +1 and -1/3 (owner 2026-11-13); MOCKS has no INI-SS list, so its pattern lives here.
  var INI_SS = { id: "ini-ss", label: "INI-SS pattern", n: 80, min: 90, plus: 1, minus: 1 / 3 };
  function patternOf(p) { var e = p && p.exam; return e === "ini-cet" || e === "aiims-pg" ? "ini-cet" : e === "ini-ss" ? "ini-ss" : e === "neet-ss" ? "neet-ss" : "neet-pg"; }
  // Recall subjects with no app subject of their own (owner 2026-11-13), shown by name instead of "Not sorted yet".
  var EXTRA_SUBJ = { "general-paediatrics-feeder": "General Pediatrics Feeder PYQ" };

  /* ================= pure ================= */
  // [exam, year, kind] or { exam, year, kind } -> one line per exam and kind: "Asked in NEET-PG 2025, 2024 (recall)".
  function tagLabel(list) {
    var by = {}, order = [];
    (list || []).forEach(function (t) {
      var exam = t.exam || t[0], year = t.year || t[1], kind = t.kind || t[2], k = exam + "|" + kind;
      if (!by[k]) { by[k] = []; order.push(k); }
      if (by[k].indexOf(year) < 0) by[k].push(year);
    });
    return order.map(function (k) {
      var p = k.split("|"), ys = by[k].sort(function (a, b) { return b - a; });
      return "Asked in " + (EXAM_LABEL[p[0]] || p[0]) + " " + ys.join(", ") + (p[1] === "official" ? "" : " (recall)");
    });
  }
  function paperTitle(p) {
    var s = p.session ? " · " + String(p.session).replace(/^shift-(\d+)$/, "Shift $1") : "";
    return (EXAM_LABEL[p.exam] || p.exam) + " " + p.year + s;
  }
  // The timed test follows the exam's real pattern (MOCKS in prep.js): the pattern's time per question and marking.
  function paperScheme(mock, n) {
    return { limit: Math.round(n * mock.min * 60 / mock.n), plus: mock.plus, minus: mock.minus, label: mock.label };
  }
  var QUAL_BLOCKED = { requires_review: 1, rejected: 1, retired: 1 };
  // A sidecar record that keeps the item out of every paper (prep-assess.js eligible() blocks the same).
  function qualBlocked(q) {
    if (!q) return false;
    if (QUAL_BLOCKED[q.status]) return true;
    if (q.key && q.key.confidence === "disputed") return true;
    if (q.rubric) for (var k in q.rubric) if (q.rubric[k] === "fail") return true;
    return false;
  }
  // exp-pending (our explanation is not written yet) never hides a question; every other flag does.
  function usable(it, hidden, qual) { return !!it && !(it.flags && it.flags.some(function (f) { return f !== "exp-pending"; })) && !(hidden && hidden[it.id]) && !qualBlocked(qual && qual[it.id]); }
  // A paper's questions in paper order (an item asked in two papers carries both numbers in pyq).
  function paperItems(items, pid) {
    var out = [];
    (items || []).forEach(function (it) { (it.pyq || []).forEach(function (x) { if (x.src === pid) out.push({ it: it, n: x.n }); }); });
    out.sort(function (a, b) { return a.n - b.n; });
    var seen = {};
    return out.filter(function (x) { if (seen[x.it.id]) return false; seen[x.it.id] = 1; return true; }).map(function (x) { return x.it; });
  }
  // PYQ count of a module: recall items mapped to it (not copies of a bank item) + bank items tagged as asked.
  function moduleCount(ix, mid) {
    if (!ix) return 0;
    var n = (ix.mods && ix.mods[mid]) || 0;
    Object.keys(ix.tags || {}).forEach(function (id) { if (ix.tags[id][0] === mid) n++; });
    return n;
  }
  // A question that tests two subjects carries its second module in tt (owner 2026-11-13) and shows under both.
  function onMod(it, mid) { return it.t === mid || !!(it.tt && it.tt.indexOf(mid) >= 0); }
  function bySubject(items) { var c = {}; items.forEach(function (it) { var s = it.subject || "unsorted"; c[s] = (c[s] || 0) + 1; }); return c; }
  var PURE = { tagLabel: tagLabel, paperTitle: paperTitle, paperScheme: paperScheme, usable: usable, qualBlocked: qualBlocked, paperItems: paperItems, moduleCount: moduleCount, bySubject: bySubject, onMod: onMod, patternOf: patternOf, tabOf: tabOf };
  if (typeof module !== "undefined" && module.exports && !(G && G.document)) { module.exports = PURE; return; }

  /* ================= browser ================= */
  var P = { ix: null, ixP: null, items: null, itP: null, zoom: null, mf: {}, host: null };
  // PYQ files live under the bank version that last rebuilt them (v5: bank explanations copied onto matching PYQs);
  // host.pyqVer() (prep.js, SMD_PREP_PYQ_VER) names it.
  function base(host) { return (host.bankApi || "/api/prep/bank/") + (host.pyqVer ? host.pyqVer() : "v2") + "/pyq/"; }
  // Image folder of an item: a PYQ's own; an overlay item's set folder (img/<set>/, e.g. the owner's radiology notes
  // img/radnotes/); else the bank version's img/ (bank items may carry img + imgPlace too). A root path gets the API
  // origin on native (SMD_API_BASE, set by native-bridge.js): the app runs at https://localhost and an <img> is not
  // routed through the fetch bridge.
  function imgBase(it, host) {
    var api = host.bankApi || "/api/prep/bank/";
    var u = it._py ? base(host) + "img/" : it._ov && /^[a-z0-9-]{2,40}$/.test(it._ov) ? api + "img/" + it._ov.replace(/\d+$/, "") + "/" : api + (host.bankVer ? host.bankVer() : "v4") + "/img/";
    return u.charAt(0) === "/" && G.SMD_API_BASE ? G.SMD_API_BASE + u : u;
  }
  function getJSON(url, host) {
    if (host && host.getJSON) return host.getJSON(url);
    if (G.PREP_BANK_CLIENT && G.PREP_BANK_CLIENT.fetchBankJSON && url && url.indexOf("/api/prep/bank/") >= 0) {
      return G.PREP_BANK_CLIENT.fetchBankJSON(url);
    }
    return G.fetch(url, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  }
  function loadIndex(host) {
    if (P.ix) return Promise.resolve(P.ix);
    if (P.ixP) return P.ixP;
    P.ixP = getJSON(base(host) + "index.json", host).then(function (ix) {
      P.ix = ix; P.ixP = null; return ix;
    }, function (e) {
      P.ixP = null; throw e;
    });
    return P.ixP;
  }
  function loadItems(host) {
    if (P.items) return Promise.resolve(P.items);
    if (P.itP) return P.itP;
    P.itP = loadIndex(host).then(function (ix) {
      return getJSON(base(host) + ix.file, host);
    }).then(function (f) {
      // _s/_m: the subject and module FSRS and the mock analysis file it under; "pyq" until the mapping sorts it.
      // img-missing: the stem points at a picture the item does not carry (prep-assess needsImage); usable() then hides it.
      var AS = G.PREP_ASSESS;
      P.items = (f.items || []).map(function (it) {
        it._py = 1; it._s = it.ts || it.subject || "pyq"; it._m = it.t || "pyq";
        if (AS && AS.needsImage && AS.needsImage(it) && !(it.flags && it.flags.indexOf("img-missing") >= 0)) it.flags = (it.flags || []).concat("img-missing");
        return it;
      });
      P.itP = null; return P.items;
    }, function (e) { P.itP = null; throw e; });
    return P.itP;
  }
  function warm(host) { P.host = host; loadIndex(host).then(null, function () {}); }
  // The sidecar records for recall items (quality/v<n>/pyq.json), loaded once; none = {}.
  function qualOf(host) {
    if (!P.qualP) P.qualP = host.loadQuality ? host.loadQuality(["pyq"]).then(null, function () { return {}; }) : Promise.resolve({});
    return P.qualP;
  }

  var ICO = {
    papers: '<rect x="4" y="3" width="13" height="17" rx="2"/><path d="M8 8h5M8 12h5M8 16h3M20 7v12a2 2 0 0 1-2 2H8"/>',
    tag: '<path d="M12 7v5l3 2"/><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5M3.5 4v4.5H8"/>',
    lic: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82zM7 7h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    zoom: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5M11 8v6M8 11h6"/>'
  };
  function svg(n, size) { return '<svg viewBox="0 0 24 24" width="' + (size || 20) + '" height="' + (size || 20) + '" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ICO[n] + "</svg>"; }
  function icon() { return svg("papers"); }
  function mockFor(host, exam) { return exam === "ini-ss" ? INI_SS : host.mockOf(exam, exam); }

  // Home: one row in the Practise group (NEET-PG only: the papers we hold are NEET-PG).
  function homeRow(host) {
    warm(host);
    return host.row("y-home", icon(), "Previous year papers", "NEET-PG, INI-CET, NEET-SS and INI-SS recall papers by year");
  }

  var NOTE = '<section class="pn-yq-note" aria-label="About these papers"><span class="pn-yq-ni">' + svg("info", 18) + "</span><p><b>Recall papers, not official ones.</b> NBEMS does not publish NEET-PG or NEET-SS papers, AIPGMEE papers were not published either, and AIIMS does not publish INI-CET or INI-SS papers. These were put together from memory after each exam, so wording and options can differ from the real paper. Questions whose answer key is unclear or whose image is missing are held back.</p></section>";
  function renderPapers(host) {
    var esc = host.esc;
    host.paint(host.bar("Previous year papers", "Recall papers by exam and year", "back") + '<div class="pn-body" id="pnYq">' + NOTE + '<p class="pn-load" role="status">Loading papers…</p></div>');
    Promise.all([loadIndex(host), loadItems(host), qualOf(host)]).then(function (r) {
      var box = host.root() && host.root().querySelector("#pnYq"); if (!box) return;
      var ix = r[0], items = r[1], qual = r[2], hid = hiddenOf(host), years = {}, html = "";
      var has = {}; ix.papers.forEach(function (p) { if (PG[p.exam]) has[tabOf(p.exam)] = 1; });
      if (!has[P.tab]) P.tab = "pg";
      var tabs = TABS.filter(function (t) { return has[t[0]]; });
      var bar = tabs.length > 1 ? '<div class="pn-wrap pn-yq-tabs" role="group" aria-label="Exam">' + tabs.map(function (t) { var on = t[0] === P.tab; return '<button type="button" class="pn-chip' + (on ? " on" : "") + '" aria-pressed="' + on + '" data-act="y-tab" data-v="' + t[0] + '">' + t[1] + "</button>"; }).join("") + "</div>" : "";
      ix.papers.filter(function (p) { return PG[p.exam] && tabOf(p.exam) === P.tab; }).forEach(function (p) { (years[p.year] = years[p.year] || []).push(p); });
      var ys = Object.keys(years).sort(function (a, b) { return b - a; });
      if (!ys.length) { box.innerHTML = bar + NOTE + '<p class="pn-empty">No previous year papers for this exam yet.</p>'; return; }
      ys.forEach(function (y) {
        html += '<h2 class="pn-sec">' + esc(y) + '</h2><div class="pn-group">' + years[y].map(function (p) {
          var list = paperItems(items, p.id), ok = list.filter(function (it) { return usable(it, hid, qual); }), img = ok.filter(function (it) { return it.img; }).length;
          var dn = !!doneAt(host, "y:" + p.id);
          return '<button type="button" class="pn-row pn-yq-row' + (dn ? " pn-isdone" : "") + '" data-act="y-paper" data-v="' + esc(p.id) + '"><span class="pn-ri" aria-hidden="true">' + icon() + '</span><span class="pn-rb"><b>' + esc(paperTitle(p)) + "</b><small>" + host.fmt(ok.length) + " questions" + (img ? " · " + img + " with images" : "") + (dn ? " · Done" : "") + '</small></span><span class="pn-yq-kind">' + (p.kind === "official" ? "Official" : "Recall") + "</span>" + tick(host, dn) + host.ico("chev") + "</button>";
        }).join("") + "</div>";
      });
      box.innerHTML = bar + NOTE + html;
    }, function () {
      var box = host.root() && host.root().querySelector("#pnYq"); if (!box) return;
      box.innerHTML = NOTE + '<p class="pn-err" role="alert">Previous year papers need a connection the first time. Once opened they work offline.</p><button type="button" class="pn-btn" data-act="y-home-retry">Try again</button>';
    });
  }
  /* Done ticks (owner 2026-11-28): a paper, a subject of a paper or a module's PYQs is done once a run of it finishes
     complete (prep.js doneRun: a timed test submitted, or practice with every question answered). Keys in store.dn:
     "y:<paper>", "y:<paper>/<subject>", "ym:<module>". Done sets still open and can be redone. */
  function doneAt(host, key) { return host.doneAt ? host.doneAt(key) : 0; }
  function tick(host, on) { return on && host.doneTick ? host.doneTick(true) : ""; }
  function doneLine(host, key) {
    var t = doneAt(host, key); if (!t) return "";
    var d = new Date(t), M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return '<p class="pn-donel">' + host.ico("check") + "<span>Done on " + d.getDate() + " " + M[d.getMonth()] + ". You can redo it any time.</span></p>";
  }
  function hiddenOf(host) { try { var h = host.store().hid; return (h && h.ids) || {}; } catch (e) { return {}; } }
  function fmtMin(m) { var h = Math.floor(m / 60), r = m % 60; return (h ? h + " h" : "") + (h && r ? " " : "") + (r ? r + " min" : ""); }
  function fmtMark(x) { return Math.abs(x - 1 / 3) < 1e-9 ? "1/3" : String(x); }
  /* Owner 2026-10-10 (Tests 2, smd_prep_tests2 on): the AIPGMEE 2012-2016 sets hold 1,446 to 2,094 items each, more than
     any real paper, so they are topic sets only: no timed paper simulation, practice and per-subject sets stay. */
  function topicOnly(p) { return !!(p && p.exam === "aipgmee" && G.PREP_TESTS && G.PREP_TESTS.on && G.PREP_TESTS.on()); }
  function renderPaper(host, pid, qual) {
    var esc = host.esc, p = null;
    (P.ix ? P.ix.papers : []).forEach(function (x) { if (x.id === pid) p = x; });
    if (!p || !P.items) return;
    var tOnly = topicOnly(p);
    var list = paperItems(P.items, pid), hid = hiddenOf(host), ok = list.filter(function (it) { return usable(it, hid, qual); });
    // a compilation bigger than the real paper is timed as one real-size paper drawn at random from it
    var held = list.length - ok.length, mock = mockFor(host, patternOf(p)), tn = Math.min(ok.length, mock.n), sc = paperScheme(mock, tn), subj = bySubject(ok);
    // Round 6: each subject row carries its icon tile and a bar for its share of the paper.
    var top = 0; Object.keys(subj).forEach(function (k) { if (subj[k] > top) top = subj[k]; });
    var subs = Object.keys(subj).sort(function (a, b) { return subj[b] - subj[a]; }).map(function (sid) {
      var sb = host.subjectById(sid);
      // With the practice setup sheet each subject row opens it for that subject's questions in this paper.
      var su = G.PREP_SETUP && G.PREP_SETUP.enabled();
      return (su ? '<li><button type="button" class="pn-yq-subb" data-act="y-ssub" data-v="' + esc(pid) + '" data-s="' + esc(sid) + '" aria-label="Practise ' + (sb ? host.tx(sb.name) : EXTRA_SUBJ[sid] || "questions not sorted yet") + ' from this paper">' : "<li>") + (sb ? '<span class="pn-ic xs" style="--h:' + host.subjHue(sid) + '" aria-hidden="true">' + host.subjIco(sid) + "</span>" : '<span class="pn-ic xs pn-ic-none" aria-hidden="true">' + host.subjIco("") + "</span>") +
        '<span class="pn-yq-sn">' + (sb ? host.tx(sb.name) : EXTRA_SUBJ[sid] || "Not sorted yet") + '<span class="pn-yq-bar" aria-hidden="true"><i data-p="' + (subj[sid] / top).toFixed(3) + '" style="transform:scaleX(' + (subj[sid] / top).toFixed(3) + ')"></i></span></span><span class="pn-st">' + subj[sid] + "</span>" + tick(host, !!doneAt(host, "y:" + pid + "/" + sid)) + (su ? "</button>" : "") + "</li>";
    }).join("");
    host.paint(host.bar(esc(paperTitle(p)), "Recall paper", "back") + '<div class="pn-body"><section class="pn-panel pn-modp pn-yqp" style="--h:262">' +
      '<p class="pn-big">' + host.fmt(ok.length) + ' questions</p><p class="pn-mut">' + (held ? held + " held back (unclear key or missing image) · " : "") + "memory-based recall" + (tOnly ? " · a topic set, not a single paper" : "") + "</p>" + doneLine(host, "y:" + pid) +
      (tOnly ? "" : '<button type="button" class="pn-btn pri" data-act="y-start" data-v="' + esc(pid) + '" data-k="exam"' + (ok.length ? "" : " disabled") + ">" + host.ico("clock") + " Timed test: " + (tn < ok.length ? tn + " random questions, " : "") + fmtMin(Math.round(sc.limit / 60)) + ", +" + mock.plus + " / −" + fmtMark(mock.minus) + "</button>") +
      '<button type="button" class="pn-btn" data-act="y-start" data-v="' + esc(pid) + '" data-k="study"' + (ok.length ? "" : " disabled") + ">" + host.ico("play") + " Practice in paper order</button>" +
      (G.PREP_SETUP && G.PREP_SETUP.enabled() ? '<button type="button" class="pn-btn" data-act="y-setup" data-v="' + esc(pid) + '"' + (ok.length ? "" : " disabled") + ">" + host.ico("next") + " Choose questions</button>" : "") +
      '<p class="pn-mut pn-small">The timed test uses the ' + esc(mock.label) + " (" + mock.n + " questions in " + fmtMin(mock.min) + "), scaled to this paper. Practice shows each answer with its explanation.</p></section>" +
      (subs ? '<h2 class="pn-sec">By subject</h2><ul class="pn-yq-subs pn-fills">' + subs + "</ul>" : "") + "</div>");
  }
  function startPaper(host, pid, kind) {
    qualOf(host).then(function (qual) {
      var p = null; P.ix.papers.forEach(function (x) { if (x.id === pid) p = x; });
      var hid = hiddenOf(host), ok = paperItems(P.items, pid).filter(function (it) { return usable(it, hid, qual); });
      if (!p || !ok.length) return host.toast("This paper has no questions to show yet.");
      if (kind === "exam" && topicOnly(p)) kind = "study";
      var title = paperTitle(p) + " (recall)";
      if (kind === "exam") {
        var mock = mockFor(host, patternOf(p)), pick = ok.length > mock.n ? host.shuffle(ok.slice()).slice(0, mock.n) : ok.slice(), sc = paperScheme(mock, pick.length);
        return host.run(pick, "exam", title, { limit: sc.limit, scheme: { plus: sc.plus, minus: sc.minus, label: sc.label }, doneKey: "y:" + pid });
      }
      host.run(ok.slice(), "study", title, { doneKey: "y:" + pid });
    });
  }

  // Module screen: "All questions" / "PYQ n" chips; PYQ swaps the module's panel for its own.
  function mount(slot, sid, mid, host) {
    if (!slot) return;
    P.host = host;
    loadIndex(host).then(function (ix) {
      var n = moduleCount(ix, mid);
      if (!n || !slot.isConnected) return;
      drawSlot(slot, sid, mid, n, host);
    }, function () {});
  }
  function drawSlot(slot, sid, mid, n, host) {
    var on = P.mf[mid] === "pyq", main = host.root().querySelector("#pnModPanel");
    if (main) main.hidden = on;
    slot.innerHTML = '<div class="pn-wrap pn-yq-chips" role="group" aria-label="Show questions">' +
      '<button type="button" class="pn-chip' + (on ? "" : " on") + '" aria-pressed="' + !on + '" data-act="y-mf" data-v="all" data-s="' + host.esc(sid) + '" data-m="' + host.esc(mid) + '">All questions</button>' +
      '<button type="button" class="pn-chip' + (on ? " on" : "") + '" aria-pressed="' + on + '" data-act="y-mf" data-v="pyq" data-s="' + host.esc(sid) + '" data-m="' + host.esc(mid) + '">PYQ · ' + n + (doneAt(host, "ym:" + mid) ? " " + host.ico("check") : "") + "</button></div>" +
      (on ? '<section class="pn-panel pn-modp" style="--h:262"><p class="pn-big">' + n + ' PYQs</p><p class="pn-mut">Asked in NEET-PG and INI-CET, from recall papers</p>' + doneLine(host, "ym:" + mid) +
        '<button type="button" class="pn-btn pri" data-act="y-mstart" data-k="study" data-s="' + host.esc(sid) + '" data-m="' + host.esc(mid) + '">' + host.ico("play") + " Practice PYQs</button>" +
        '<button type="button" class="pn-btn" data-act="y-mstart" data-k="exam" data-s="' + host.esc(sid) + '" data-m="' + host.esc(mid) + '">' + host.ico("clock") + " Timed test of PYQs</button></section>" : "");
  }
  /* Practice setup sheet (prep-setup.js) over a paper, one subject of it, or a module's PYQs. A timed test from it keeps
     the paper's marking and time per question (NEET-PG pattern). */
  function setupRun(host, list, mode, title, ro) {
    if (mode !== "exam") return host.run(list, "study", title, ro);
    var sc = paperScheme(mockFor(host, "neet-pg"), list.length), o = {};
    for (var k in ro || {}) o[k] = ro[k];
    o.scheme = { plus: sc.plus, minus: sc.minus, label: sc.label };
    host.run(list, "exam", title, o);
  }
  // ro + doneKey (a copy; ro is the setup sheet's own options). Only a run of the whole set gets a key.
  function withDone(ro, key) { var o = {}, k; for (k in ro || {}) o[k] = ro[k]; if (key) o.doneKey = key; return o; }
  function setupPaper(host, pid, sid) {
    var p = null; (P.ix ? P.ix.papers : []).forEach(function (x) { if (x.id === pid) p = x; });
    if (!p || !P.items) return;
    var full = Infinity, sb = sid ? host.subjectById(sid) : null, title = paperTitle(p) + " (recall)", sname = sid ? (sb ? host.tx(sb.name) : EXTRA_SUBJ[sid] || "Not sorted yet") : "";
    return G.PREP_SETUP.open({ kind: "pyq", id: pid + (sid ? "/" + sid : ""), title: paperTitle(p), sub: sid ? sname : "Recall paper", hue: sb ? host.subjHue(sid) : 262,
      load: function () { var hid = hiddenOf(host); return qualOf(host).then(function (qual) { var l = paperItems(P.items, pid).filter(function (it) { return usable(it, hid, qual) && (!sid || (it.subject || "unsorted") === sid); }); full = l.length; return [l]; }); },
      start: function (list, mode, ro) { setupRun(host, list, mode, sid ? sname + " \u00b7 " + title : title, withDone(ro, list.length >= full ? "y:" + pid + (sid ? "/" + sid : "") : "")); } }, host);
  }
  function setupModulePyq(host, sid, mid, kind) {
    var t = host.subjectById(sid);
    return G.PREP_SETUP.open({ kind: "pyq-module", id: mid, title: "PYQs", sub: t ? host.tx(t.name) : "", hue: 262, mode: kind === "exam" ? "exam" : "study",
      load: function () { return modulePyqList(host, sid, mid).then(function (l) { return [l]; }); },
      start: function (list, mode, ro) { setupRun(host, list, mode, "PYQs" + (t ? " \u00b7 " + host.tx(t.name) : ""), ro); } }, host);
  }
  function modulePyqList(host, sid, mid) {
    return Promise.all([loadItems(host), host.loadModule(sid, mid).then(null, function () { return []; }), qualOf(host)]).then(function (r) {
      var hid = hiddenOf(host), tags = P.ix.tags || {}, qual = r[2];
      return host.pool(r[1]).filter(function (it) { return tags[it.id]; }).concat(r[0].filter(function (it) { return onMod(it, mid) && !it.bank && usable(it, hid, qual); }));
    });
  }
  function startModulePyq(host, sid, mid, kind) {
    Promise.all([loadItems(host), host.loadModule(sid, mid).then(null, function () { return []; }), qualOf(host)]).then(function (r) {
      var hid = hiddenOf(host), tags = P.ix.tags || {}, qual = r[2];
      var own = r[0].filter(function (it) { return onMod(it, mid) && !it.bank && usable(it, hid, qual); });
      var bank = host.pool(r[1]).filter(function (it) { return tags[it.id]; });
      var list = bank.concat(own);
      if (!list.length) return host.toast("No previous-year questions to show here yet.");
      var t = host.subjectById(sid), title = "PYQs" + (t ? " · " + host.tx(t.name) : "");
      host.run(list, kind === "exam" ? "exam" : "study", title, { doneKey: "ym:" + mid });
    }, function () { host.toast("The questions did not load. Check the connection and try again."); });
  }

  // While a question is drawn (prep.js renderRun / reviewQuestion).
  function chips(it, host) {
    if (host) P.host = host;
    var list = it._py ? it.pyq : (P.ix && P.ix.tags && P.ix.tags[it.id] ? P.ix.tags[it.id][1] : null);
    if (!list || !list.length) return "";
    var e = P.host ? P.host.esc : function (s) { return s; };
    return '<p class="pn-yq-tags">' + tagLabel(list).map(function (l) { return '<span class="pn-yq-tag">' + svg("tag", 14) + "<span>" + e(l) + "</span></span>"; }).join("") + "</p>";
  }
  // A question image: a file in the PYQ image folder, or a data: URL kept on the phone (a deck made from a PDF).
  function imgSrc(host, f) {
    var u = /^data:image\//.test(String(f)) ? String(f) : base(host) + "img/" + f;
    if (G.PREP_BANK_CLIENT && G.PREP_BANK_CLIENT.signImageUrl && !/^data:image\//.test(u)) {
      return G.PREP_BANK_CLIENT.signImageUrl(u);
    }
    return u;
  }
  // One image's URL: a data: URL as is; a name with a "/" is a bank path (e.g. "v6/ss-radiology/img/x.webp", PREP_RAD
  // items; PYQ names never have one), relative to the bank API; else the item's image folder (imgBase).
  function itemImg(it, host, f) {
    f = String(f);
    if (/^data:image\//.test(f)) return f;
    // App-bundled teaching illustrations (KardiqX ECGs, Ophthalmos, PSM charts): same-origin, no bank fetch.
    if (/^\/assets\/(kardiox-learn|ophthalmos|psm)\//.test(f)) return f;
    if (f.indexOf("/") >= 0) { var u = (host.bankApi || "/api/prep/bank/") + f; var uFull = u.charAt(0) === "/" && G.SMD_API_BASE ? G.SMD_API_BASE + u : u; return (G.PREP_BANK_CLIENT && G.PREP_BANK_CLIENT.signImageUrl) ? G.PREP_BANK_CLIENT.signImageUrl(uFull) : uFull; }
    var u2 = imgBase(it, host) + f;
    if (G.PREP_BANK_CLIENT && G.PREP_BANK_CLIENT.signImageUrl) return G.PREP_BANK_CLIENT.signImageUrl(u2);
    return u2;
  }
  /* figure(item, host, where) -> the item's images for one place: "stem" (default; next to the question) or "exp"
     (inside the feedback card, after the notes). An item's imgPlace says where its images go; none means "stem". */
  function figure(it, host, where) {
    if (host) P.host = host;
    // ximg: explanation images of an item whose img sits in the stem (tools/pyq-ss-pdf.mjs)
    var ex = where === "exp", list = ex && it.ximg && it.ximg.length ? it.ximg : (it.imgPlace === "exp") === ex ? it.img : null;
    if (!list || !list.length || !P.host) return "";
    var e = P.host.esc, of = where === "exp" ? "this explanation" : "this question";
    var W = (typeof window !== "undefined" ? window : globalThis).SMD_WM;   // brand watermark overlay (image-watermark.js)
    var figs = list.map(function (f, k) {
      return '<figure class="pn-vfig pn-yq-fig' + (where === "exp" ? " pn-xfig" : "") + '"><button type="button" class="pn-vimg" data-act="y-zoom" data-v="' + e(f) + '" data-u="' + e(itemImg(it, P.host, f)) + '" aria-label="Enlarge image ' + (k + 1) + " of " + of + '"><span class="smd-wm-host pn-wmh"><img src="' + e(itemImg(it, P.host, f)) + '" alt="Image for ' + of + " (" + (k + 1) + " of " + it.img.length + ')" draggable="false" loading="lazy" decoding="async" onload="this.naturalHeight&&this.parentNode.style.setProperty(\'--ar\',this.naturalWidth/this.naturalHeight)" onerror="window.PREP_BANK_CLIENT&&window.PREP_BANK_CLIENT.resignImg&&window.PREP_BANK_CLIENT.resignImg(this)">' +
        (W && W.html ? W.html(String(f)) : "") + "</span></button>" +
        '<figcaption><span class="pn-vzi" aria-hidden="true">' + svg("zoom", 16) + '</span><span>Tap to enlarge.</span></figcaption></figure>';
    }).join("");
    return figs;
  }
  /* The image credit (CC BY / CC BY-SA attribution), as a 10px footer line. Shown only once the question
     is answered, so it never sits between the picture and the options (owner: "once answered, not before"). */
  function creditFoot(it, host) {
    if (!it || !(it.credit || it.licence)) return "";
    var e = (host || P.host) ? (host || P.host).esc : function (s) { return s; };
    void e;
    var line = attribLine({ cr: it.credit || it.author || "", li: it.licence, u: it.sourceUrl || "" });
    return line ? '<p class="pn-img-credit-foot">' + line + "</p>" : "";
  }
  function prov(it) {
    var p = it.pyq && it.pyq[0], what = p ? (EXAM_LABEL[p.exam] || p.exam) + " " + p.year + " recall question (memory-based, not an official paper)" : "Recall question";
    return what + ".";
  }
  // Tap to enlarge: the shared viewer (prep-viewer.js: pinch, pan, double tap, swipe down to close). The older in-screen
  // enlargement below stays only for a build without prep-viewer.js.
  function zoomOpen(host, f, u, from) {
    if (G.PREP_VIEWER) {
      var im = from && from.querySelector ? from.querySelector("img") : null;
      return G.PREP_VIEWER.open({ src: u || imgSrc(host, f), alt: im ? im.getAttribute("alt") : "Question image", caption: from && from.closest && from.closest(".pn-xfig") ? "Explanation image" : "Question image", from: from });
    }
    zoomClose();
    var root = host.root(), e = host.esc, el = G.document.createElement("div");
    el.className = "pn-zoom"; el.id = "pnYqZoom"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Image, enlarged");
    el.innerHTML = '<div class="pn-zoom-top"><p>Question image</p><button type="button" class="pn-ib" data-act="y-unzoom" aria-label="Close image">' + host.ico("close") + "</button></div>" +
      '<div class="pn-zoom-sc"><button type="button" class="pn-zoom-b" data-act="y-zoom2" aria-pressed="false" aria-label="Enlarge further"><img src="' + e(u || imgSrc(host, f)) + '" alt="Image for this question, enlarged" draggable="false" onerror="window.PREP_BANK_CLIENT&&window.PREP_BANK_CLIENT.resignImg&&window.PREP_BANK_CLIENT.resignImg(this)"></button></div><p class="pn-zoom-h">Tap the image to enlarge it further</p>';
    root.appendChild(el);
    P.zoom = { el: el, from: f };
    var c = el.querySelector("[data-act=y-unzoom]"); if (c) c.focus();
  }
  function zoomClose() {
    if (!P.zoom) return false;
    var z = P.zoom; P.zoom = null;
    if (z.el.parentNode) z.el.parentNode.removeChild(z.el);
    var r = P.host && P.host.root(), t = r && r.querySelector('[data-act=y-zoom][data-v="' + z.from + '"]'); if (t) t.focus();
    return true;
  }

  function act(a, b, host) {
    P.host = host;
    var v = b.getAttribute("data-v");
    if (a === "y-home") return host.push(function () { renderPapers(host); });
    if (a === "y-home-retry") return renderPapers(host);
    if (a === "y-tab") { P.tab = v; return renderPapers(host); }
    if (a === "y-paper") return Promise.all([loadItems(host), qualOf(host)]).then(function (r) { host.push(function () { renderPaper(host, v, r[1]); }); }, function () { host.toast("The paper did not load. Check the connection and try again."); });
    if (a === "y-start") return startPaper(host, v, b.getAttribute("data-k"));
    if (a === "y-mf") { P.mf[b.getAttribute("data-m")] = v; var slot = host.root().querySelector("#pnPyqSlot"); return drawSlot(slot, b.getAttribute("data-s"), b.getAttribute("data-m"), moduleCount(P.ix, b.getAttribute("data-m")), host); }
    if (a === "y-setup") return setupPaper(host, v, null);
    if (a === "y-ssub") return setupPaper(host, v, b.getAttribute("data-s"));
    if (a === "y-mstart" && G.PREP_SETUP && G.PREP_SETUP.enabled()) return setupModulePyq(host, b.getAttribute("data-s"), b.getAttribute("data-m"), b.getAttribute("data-k"));
    if (a === "y-mstart") return startModulePyq(host, b.getAttribute("data-s"), b.getAttribute("data-m"), b.getAttribute("data-k"));
    if (a === "y-zoom") return zoomOpen(host, v, b.getAttribute("data-u"), b);
    if (a === "y-zoom2") { var big = b.classList.toggle("big"); b.setAttribute("aria-pressed", String(big)); return; }
    if (a === "y-unzoom") return zoomClose();
  }
  // back(): true when handled here (an enlarged image closes first).
  function back() { return zoomClose(); }
  function leave() { P.zoom = null; P.mf = {}; }

  // items(host): every previous-year item (a shared ID resolves one, prep-ids.js).
  G.PREP_PYQ = { items: loadItems, homeRow: homeRow, warm: warm, mount: mount, chips: chips, figure: figure, creditFoot: creditFoot, prov: prov, act: act, back: back, leave: leave, _pure: PURE, _st: P };
})(typeof window !== "undefined" ? window : this);
