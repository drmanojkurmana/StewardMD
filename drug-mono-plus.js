/* drug-mono-plus.js - richer drug monograph page (flag smd_mono_plus, DEFAULT ON).
 *
 * Adds, on top of api.js goldHTML():
 *   - boxed warning card + header badges (Boxed warning / Labs needed / IV infusion / N min read)
 *   - Strengths card (gold `forms`, else the label's "Dosage forms and strengths", else Indian brand forms)
 *   - "Before the first dose" screening checklist, stepped infusion timeline, week-by-week lab calendar
 *   - "Not checked against the label" note (gold `verify.unchecked`)
 *   - sticky jump chips + tap-to-fold sections, Save + Recently viewed, Check interactions button
 *
 * Off with localStorage smd_mono_plus = "0" or ?monoplus=0. With the flag off every helper
 * returns "" and the store writes nothing, so api.js renders exactly as before.
 * ES5 IIFE. No em or en dash in any string this file renders.
 */
(function (root) {
  "use strict";
  var FLAG = "smd_mono_plus", K_SAVED = "smd_drug_saved", K_RECENT = "smd_drug_recent", RECENT_MAX = 12;

  function on() {
    try { var m = (root.location && root.location.search || "").match(/[?&]monoplus=([^&]+)/); if (m) return m[1] === "1" || m[1] === "on" || m[1] === "true"; } catch (e) {}
    try { return root.localStorage.getItem(FLAG) !== "0"; } catch (e) { return true; }
  }

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function emph(v, sec) { return (typeof window !== "undefined" && window.SMD_DRUGS_SAFETY && SMD_DRUGS_SAFETY.emphasise) ? SMD_DRUGS_SAFETY.emphasise(v, sec) : esc(v); }
  // Label text is verbatim and can hold en/em dashes; anything this module renders must not.
  function nd(s) { return String(s == null ? "" : s).replace(/\s*[\u2013\u2014]\s*/g, " - "); }
  function arr(a) { return Array.isArray(a) ? a : []; }
  function label(g, k) { var l = g && g.label; return (l && typeof l === "object" && typeof l[k] === "string") ? l[k] : ""; }
  function firstSentence(s) {
    s = String(s || "").replace(/\s+/g, " ").trim();
    var m = s.match(/^(.+?[.!?])(\s|$)/);
    return m ? m[1] : s;
  }
  // Older labels set the whole boxed warning in capitals; read it as a sentence instead.
  function unshout(s) { s = String(s || ""); return (/[a-z]/.test(s) || !/[A-Z]{4}/.test(s)) ? s : s.charAt(0) + s.slice(1).toLowerCase(); }
  // Label sections often repeat their own heading ("3 DOSAGE FORMS AND STRENGTHS ...").
  function dropHeading(s) { return String(s || "").replace(/^\s*\d*\s*DOSAGE FORMS (AND|&) STRENGTHS\s*:?\s*/i, ""); }
  function clip(s, n) { s = String(s || ""); return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "..." : s; }

  /* ---- section keys + chip labels ---- */
  var SECS = [
    ["boxed", "Boxed warning", /^boxed/i],
    ["quick", "Quick facts", /^quick facts/i],
    ["forms", "Strengths", /^strengths/i],
    ["summary", "Summary", /^summary/i],
    ["ind", "Indications", /^indications/i],
    ["dose", "Dose", /^dosage/i],
    ["admin", "Give", /^administration/i],
    ["screen", "Screening", /^before the first dose/i],
    ["infusion", "Infusion", /^infusion/i],
    ["labcal", "Labs", /^lab calendar/i],
    ["moa", "Mechanism", /^mechanism/i],
    ["contra", "Avoid", /^contraindications/i],
    ["preg", "Pregnancy", /^pregnancy/i],
    ["organ", "Kidney/liver", /^renal/i],
    ["ix", "Interactions", /^interactions/i],
    ["se", "Side effects", /^side effects/i],
    ["mon", "Monitoring", /^monitoring/i],
    ["counsel", "Counselling", /^counselling/i],
    ["pk", "PK", /^pharmacokinetics/i],
    ["pearls", "Pearls", /^clinical pearls/i],
    ["label", "Label", /^full fda label/i],
    ["verify", "Unchecked", /^not checked/i],
    ["refs", "References", /^references/i]
  ];
  function secKey(title) {
    var t = String(title || "");
    for (var i = 0; i < SECS.length; i++) if (SECS[i][2].test(t)) return SECS[i][0];
    return t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sec";
  }
  function secLabel(key) { for (var i = 0; i < SECS.length; i++) if (SECS[i][0] === key) return SECS[i][1]; return key; }
  function sec(key, title, q, body, cls) {
    return '<div class="gd-sec mp-sec' + (cls ? " " + cls : "") + '" data-sec="' + key + '"><div class="gd-h">' + esc(title) + (q ? '<span class="gd-q">' + esc(q) + '</span>' : '') + '</div>' + body + '</div>';
  }

  /* ---- boxed warning ---- */
  function boxedLines(g) {
    if (!g) return [];
    var b = arr(g.boxed).filter(function (x) { return x && String(x).trim(); });
    if (b.length) return b.map(function (x) { return nd(String(x).trim()); });
    var out = [];
    arr(g.pearls).forEach(function (p) {
      var s = String(p || "");
      if (!/^\s*BOXED WARNING/i.test(s)) return;
      var rest = s.replace(/^\s*BOXED WARNING\s*[:\-\u2013\u2014]?\s*/i, "");
      var cut = rest.search(/:|\s-\s/);
      var title = (cut > 0 ? rest.slice(0, cut) : rest).trim();
      var tail = cut > 0 ? rest.slice(cut).replace(/^(:|\s-\s)\s*/, "") : "";
      tail = tail.split(/;\s*/)[0];
      if (title) out.push(nd(tail ? title + ": " + tail : title));
    });
    if (out.length) return out;
    var lb = label(g, "Boxed warning") || label(g, "Boxed Warning");
    if (lb) {
      lb.split(/\n+/).map(function (x) { return x.trim(); })
        // skip all-caps headings ("WARNING: SERIOUS INFECTIONS"), keep all-caps sentences (older labels)
        .filter(function (x) { return x && !(x === x.toUpperCase() && (/^WARNING\b/.test(x) || (!/[.!?]$/.test(x) && x.length < 120))); })
        .slice(0, 4).forEach(function (para) { var f = firstSentence(unshout(para)); if (f) out.push(nd(clip(f, 260))); });
    }
    return out;
  }
  function boxedCardHTML(g) {
    if (!on()) return "";
    var L = boxedLines(g); if (!L.length) return "";
    return '<div class="gd-sec mp-sec mp-boxed" data-sec="boxed" role="note"><div class="gd-h">Boxed warning<span class="gd-q">Read first</span></div><ul class="mp-bx">' +
      L.map(function (x) {
        var i = x.indexOf(": ");
        return '<li>' + (i > 0 && i < 60 ? '<b>' + esc(x.slice(0, i)) + '</b>' + emph(x.slice(i), "boxed_warning") : emph(x, "boxed_warning")) + '</li>';
      }).join("") + '</ul></div>';
  }

  /* ---- badges ---- */
  function nonEmpty(v) {
    if (!v) return false;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === "object") { if (Array.isArray(v.rows)) return v.rows.length > 0; if (Array.isArray(v.steps)) return v.steps.length > 0; return Object.keys(v).length > 0; }
    return !!String(v).trim();
  }
  var NOT_AUTHORED = { label: 1, refs: 1, footer: 1, verify: 1, generic: 1, tags: 1, src: 1, setid: 1, status: 1 };
  function words(v) {
    if (v == null) return 0;
    if (typeof v === "string") { var m = v.match(/\S+/g); return m ? m.length : 0; }
    if (typeof v === "number") return 1;
    if (Array.isArray(v)) return v.reduce(function (n, x) { return n + words(x); }, 0);
    if (typeof v === "object") return Object.keys(v).reduce(function (n, k) { return n + words(v[k]); }, 0);
    return 0;
  }
  function readMinutes(g) {
    if (!g) return 1;
    var n = 0; Object.keys(g).forEach(function (k) { if (!NOT_AUTHORED[k]) n += words(g[k]); });
    return Math.max(1, Math.round(n / 200));
  }
  function badgesHTML(g) {
    if (!on() || !g) return "";
    var h = "";
    if (boxedLines(g).length) h += '<button type="button" class="mp-badge mp-b-red" data-mp-jump="boxed">Boxed warning</button>';
    if (nonEmpty(g.screening) || nonEmpty(g.labcal) || nonEmpty(g.monitoring)) {
      var to = nonEmpty(g.screening) ? "screen" : nonEmpty(g.labcal) ? "labcal" : "mon";
      h += '<button type="button" class="mp-badge mp-b-amber" data-mp-jump="' + to + '">Labs needed</button>';
    }
    if (nonEmpty(g.infusion)) h += '<button type="button" class="mp-badge mp-b-blue" data-mp-jump="infusion">IV infusion</button>';
    // Read time is a fact about the page, not a status: plain meta text, not a chip.
    h += '<span class="mp-badge mp-b-grey mp-meta">' + IC_CLOCK + readMinutes(g) + ' min read</span>';
    return '<div class="mp-badges">' + h + '</div>';
  }

  /* ---- strengths ---- */
  function formsHTML(g, brands) {
    if (!on() || !g) return "";
    var body = "";
    var f = arr(g.forms).filter(function (r) { return r && (r[0] || r[1]); });
    if (f.length) {
      body = '<div class="mp-forms">' + f.map(function (r) { return '<div class="mp-form"><div class="mp-fk">' + esc(nd(r[0])) + '</div><div class="mp-fv">' + esc(nd(r[1])) + '</div></div>'; }).join("") + '</div>';
    } else if (label(g, "Dosage forms and strengths")) {
      body = '<div class="mp-fl">' + esc(nd(clip(dropHeading(label(g, "Dosage forms and strengths")).replace(/\s+/g, " ").trim(), 300))) + '</div><div class="mp-src">From the FDA label</div>';
    } else if (arr(brands).length) {
      var seen = {}, rows = [];
      arr(brands).forEach(function (b) {
        if (!b || rows.length >= 8) return;
        var v = [b.form, b.pack].filter(Boolean).join(", ").trim();
        if (!v || seen[v.toLowerCase()]) return;
        seen[v.toLowerCase()] = 1; rows.push(v);
      });
      if (rows.length) body = '<div class="mp-chips">' + rows.map(function (r) { return '<span class="mp-chip">' + esc(nd(r)) + '</span>'; }).join("") + '</div><div class="mp-src">From Indian brand listings</div>';
    }
    if (!body) return "";
    return sec("forms", "Strengths", "What it comes as", body);
  }

  /* ---- screening checklist ---- */
  function screeningHTML(g) {
    if (!on() || !g) return "";
    var S = arr(g.screening).filter(function (s) { return s && (s.t || s.w); });
    if (!S.length) return "";
    return sec("screen", "Before the first dose", "Check first", '<ul class="mp-scr">' + S.map(function (s) {
      return '<li><span class="mp-box" aria-hidden="true"></span><div class="mp-scr-b"><div class="mp-scr-t">' + esc(nd(s.t)) +
        (s.tag ? ' <span class="mp-tag">' + esc(nd(s.tag)) + '</span>' : '') + '</div>' +
        (s.w ? '<div class="mp-scr-w">' + emph(nd(s.w), "screening") + '</div>' : '') + '</div></li>';
    }).join("") + '</ul>');
  }

  /* ---- infusion steps ---- */
  function infusionHTML(g) {
    if (!on() || !g || !g.infusion) return "";
    var I = g.infusion, steps = arr(I.steps);
    if (!steps.length && !arr(I.notes).length) return "";
    var h = '';
    if (I.title || I.total) h += '<div class="mp-inf-h">' + (I.title ? '<b>' + esc(nd(I.title)) + '</b>' : '') + (I.total ? '<span class="mp-inf-tot">' + esc(nd(I.total)) + '</span>' : '') + '</div>';
    if (steps.length) h += '<ol class="mp-inf">' + steps.map(function (s, i) {
      return '<li><span class="mp-dot">' + (i + 1) + '</span><div class="mp-inf-b"><div class="mp-inf-at">' + esc(nd(s.at)) + '</div>' +
        (s.rate ? '<div class="mp-inf-rate">' + emph(nd(s.rate), "infusion") + '</div>' : '') +
        (s.act ? '<div class="mp-inf-act">' + emph(nd(s.act), "infusion") + '</div>' : '') + '</div></li>';
    }).join("") + '</ol>';
    if (arr(I.notes).length) h += '<ul class="gd-b mp-inf-n">' + arr(I.notes).map(function (n) { return '<li>' + emph(nd(n), "infusion") + '</li>'; }).join("") + '</ul>';
    return sec("infusion", "Infusion steps", "Rate by step", h);
  }

  /* ---- lab calendar ---- */
  function labcalHTML(g) {
    if (!on() || !g || !g.labcal) return "";
    var L = g.labcal, cols = arr(L.cols), rows = arr(L.rows);
    if (!cols.length || !rows.length) return "";
    var h = '<div class="mp-lc-wrap"><table class="mp-lc"><thead>';
    var ph = arr(L.phases);
    if (ph.length) {
      h += '<tr class="mp-lc-ph"><th class="mp-lc-s"></th>';
      var c = 0;
      while (c < cols.length) {
        var p = null;
        for (var j = 0; j < ph.length; j++) if (ph[j] && ph[j].from === c) { p = ph[j]; break; }
        if (p) { var span = Math.max(1, Math.min(cols.length, (p.to == null ? c : p.to)) - c + 1); h += '<th colspan="' + span + '"><span>' + esc(nd(p.label)) + '</span></th>'; c += span; }
        else { h += '<th></th>'; c++; }
      }
      h += '</tr>';
    }
    h += '<tr><th class="mp-lc-s">Test</th>' + cols.map(function (x) { return '<th>' + esc(nd(x)) + '</th>'; }).join("") + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      var at = arr(r.at);
      h += '<tr><th class="mp-lc-s" scope="row"><div>' + esc(nd(r.lab)) + '</div>' + (r.note ? '<div class="mp-lc-n">' + emph(nd(r.note), "monitoring") + '</div>' : '') + '</th>' +
        cols.map(function (x, i) { return at.indexOf(i) >= 0 ? '<td class="mp-on" data-col="' + i + '"><span class="mp-lcd" aria-label="due"></span></td>' : '<td data-col="' + i + '"></td>'; }).join("") + '</tr>';
    });
    h += '</tbody></table></div>';
    if (L.foot) h += '<div class="mp-lc-foot">' + esc(nd(L.foot)) + '</div>';
    return sec("labcal", "Lab calendar", "When to test", h);
  }

  /* ---- unchecked items ---- */
  function verifyHTML(g) {
    if (!on() || !g || !g.verify) return "";
    var U = arr(g.verify.unchecked).filter(Boolean);
    if (!U.length) return "";
    return sec("verify", "Not checked against the label", "Verify locally", '<ul class="gd-b">' + U.map(function (u) { return '<li>' + emph(nd(u), "warnings") + '</li>'; }).join("") + '</ul>', "mp-verify");
  }

  /* ---- jump bar + folding ---- */
  function jumpBarHTML(sections) {
    if (!on()) return "";
    var seen = {}, S = arr(sections).filter(function (s) { var k = s && (s.key || s); if (!k || seen[k]) return false; seen[k] = 1; return true; });
    if (S.length < 2) return "";
    // An underline tab bar (one row, no outlined pills) with a single fold toggle at its end.
    return '<nav class="mp-jump" aria-label="Jump to section"><div class="mp-jump-r">' + S.map(function (s, i) {
      var k = s.key || s, l = s.label || secLabel(k);
      return '<button type="button" class="mp-jc' + (k === "boxed" ? " mp-jc-red" : "") + (i === 0 ? " on" : "") + '" data-mp-jump="' + esc(k) + '"' + (i === 0 ? ' aria-current="true"' : '') + '>' + esc(l) + '</button>';
    }).join("") + '</div><div class="mp-jump-f">' + foldBtnHTML(true) + '</div></nav>';
  }
  function foldBtnHTML(fold) {
    return '<button type="button" class="mp-jf' + (fold ? "" : " mp-jf-open") + '" data-mp-fold="' + (fold ? "1" : "0") + '">' + (fold ? IC_FOLD : IC_OPEN) + '<span class="mp-vh">' + (fold ? "Fold all" : "Open all") + '</span></button>';
  }
  function sectionsIn(container) {
    var out = [];
    if (!container || !container.querySelectorAll) return out;
    var els = container.querySelectorAll(".gd-sec[data-sec]");
    for (var i = 0; i < els.length; i++) out.push({ key: els[i].getAttribute("data-sec"), label: secLabel(els[i].getAttribute("data-sec")) });
    return out;
  }
  function wire(container) {
    if (!on() || !container || !container.querySelectorAll) return;
    installCSS(); installDelegate();
    if (container.classList) container.classList.add("mp-wired");
    var hs = container.querySelectorAll(".gd-sec > .gd-h");
    for (var i = 0; i < hs.length; i++) {
      hs[i].setAttribute("role", "button"); hs[i].setAttribute("tabindex", "0");
      hs[i].setAttribute("aria-expanded", String(!hs[i].parentNode.classList.contains("gd-folded")));
    }
  }
  // Put the jump bar at the top of the monograph and wire folding. Safe to call again on re-render.
  function mount(container) {
    if (!on() || !container || !container.querySelector) return;
    var old = container.querySelector(".mp-jump"); if (old && old.parentNode) old.parentNode.removeChild(old);
    var html = jumpBarHTML(sectionsIn(container));
    if (html) container.insertAdjacentHTML("afterbegin", html);
    wire(container);
    var bar = container.querySelector(".mp-jump");
    if (bar) { gutter(bar); spy(bar); }
  }
  // Let the tab bar run edge to edge whatever padding the page uses.
  function gutter(bar) {
    try {
      var host = bar.closest && bar.closest(".db-body");
      var pl = host && root.getComputedStyle ? parseFloat(root.getComputedStyle(host).paddingLeft) : 0;
      if (pl > 0 && pl < 40) bar.style.setProperty("--mp-g", pl + "px");
    } catch (e) {}
  }
  // The tab for the section under the bar is the current one.
  function setActive(bar, key) {
    if (!bar || bar.getAttribute("data-on") === key) return;
    bar.setAttribute("data-on", key);
    var bs = bar.querySelectorAll(".mp-jc"), hit = null;
    for (var i = 0; i < bs.length; i++) {
      var on = bs[i].getAttribute("data-mp-jump") === key;
      bs[i].classList.toggle("on", on);
      if (on) { bs[i].setAttribute("aria-current", "true"); hit = bs[i]; } else bs[i].removeAttribute("aria-current");
    }
    var row = bar.querySelector(".mp-jump-r");
    if (hit && row) {
      var l = hit.offsetLeft, r = l + hit.offsetWidth;
      if (l < row.scrollLeft + 8 || r > row.scrollLeft + row.clientWidth - 28) {
        var x = Math.max(0, l - 24);
        try { row.scrollTo({ left: x, behavior: "smooth" }); } catch (e) { row.scrollLeft = x; }
      }
    }
  }
  function spy(bar) {
    if (!bar || !bar.isConnected || (bar._mpLock && bar._mpLock > Date.now())) return;
    var scope = bar.closest(".mp-wired") || bar.parentNode;
    var els = scope.querySelectorAll(".gd-sec[data-sec]"); if (!els.length) return;
    var edge = bar.getBoundingClientRect().bottom + 24, key = els[0].getAttribute("data-sec");
    for (var i = 0; i < els.length; i++) { if (els[i].getBoundingClientRect().top <= edge) key = els[i].getAttribute("data-sec"); else break; }
    var sp = scrollParent(bar);
    if (sp && sp.scrollTop > 0 && sp.scrollTop + sp.clientHeight >= sp.scrollHeight - 4) key = els[els.length - 1].getAttribute("data-sec");
    setActive(bar, key);
  }
  function syncFold(scope) {
    var b = scope && scope.querySelector(".mp-jf"); if (!b) return;
    var els = scope.querySelectorAll(".gd-sec[data-sec]"), all = els.length > 0;
    for (var i = 0; i < els.length; i++) if (!els[i].classList.contains("gd-folded")) { all = false; break; }
    if ((b.getAttribute("data-mp-fold") === "0") === all) return;
    b.outerHTML = foldBtnHTML(!all);
  }
  function scrollParent(el) {
    var p = el && el.parentNode;
    while (p && p.nodeType === 1) {
      var cs = root.getComputedStyle ? root.getComputedStyle(p) : null;
      if (cs && /(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight) return p;
      p = p.parentNode;
    }
    return root.document && (root.document.scrollingElement || root.document.documentElement);
  }
  function jumpTo(key, from) {
    var doc = root.document; if (!doc) return;
    var scope = (from && from.closest && (from.closest(".mp-wired") || from.closest("#dbOverlay"))) || doc;
    var t = scope.querySelector('.gd-sec[data-sec="' + key + '"]') || doc.querySelector('.gd-sec[data-sec="' + key + '"]');
    if (!t) return;
    if (t.classList.contains("gd-folded")) setFold(t, false);
    var sp = scrollParent(t); if (!sp) return;
    var bar = scope.querySelector && scope.querySelector(".mp-jump");
    var stick = 0; try { stick = bar && root.getComputedStyle ? (parseFloat(root.getComputedStyle(bar).top) || 0) : 0; } catch (e) {}
    var off = (bar ? bar.getBoundingClientRect().height : 0) + stick + 10;
    if (bar) { setActive(bar, key); bar._mpLock = Date.now() + 700; }
    var spTop = sp === doc.scrollingElement || sp === doc.documentElement ? 0 : sp.getBoundingClientRect().top;
    var y = sp.scrollTop + t.getBoundingClientRect().top - spTop - off;
    try { sp.scrollTo({ top: Math.max(0, y), behavior: "smooth" }); } catch (e) { sp.scrollTop = Math.max(0, y); }
  }
  function setFold(secEl, fold) {
    secEl.classList.toggle("gd-folded", !!fold);
    var h = secEl.querySelector(".gd-h"); if (h) h.setAttribute("aria-expanded", String(!fold));
  }
  function foldAll(scope, fold) {
    var els = scope.querySelectorAll(".gd-sec[data-sec]");
    for (var i = 0; i < els.length; i++) setFold(els[i], fold);
  }

  /* ---- saved + recent store ---- */
  function read(k) { try { var v = JSON.parse(root.localStorage.getItem(k) || "[]"); return Array.isArray(v) ? v.filter(function (x) { return typeof x === "string" && x; }) : []; } catch (e) { return []; } }
  function write(k, a) { try { root.localStorage.setItem(k, JSON.stringify(a)); } catch (e) {} }
  function same(a, b) { return String(a).toLowerCase() === String(b).toLowerCase(); }
  function saved() { return read(K_SAVED); }
  function recent() { return read(K_RECENT); }
  function isSaved(name) { return saved().some(function (x) { return same(x, name); }); }
  function toggleSave(name) {
    if (!on() || !name) return false;
    var a = saved(), was = a.some(function (x) { return same(x, name); });
    a = a.filter(function (x) { return !same(x, name); });
    if (!was) a.unshift(String(name));
    write(K_SAVED, a); return !was;
  }
  function pushRecent(name) {
    if (!on() || !name) return;
    var a = recent().filter(function (x) { return !same(x, name); });
    a.unshift(String(name));
    write(K_RECENT, a.slice(0, RECENT_MAX));
  }

  var IC_BM = '<svg class="mp-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>';
  var IC_IX = '<svg class="mp-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="12" r="5"/><circle cx="16" cy="12" r="5"/></svg>';
  var IC_CLOCK = '<svg class="mp-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
  var IC_FOLD = '<svg class="mp-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 20l5-5 5 5M7 4l5 5 5-5"/></svg>';
  var IC_OPEN = '<svg class="mp-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 15l5 5 5-5M7 9l5-5 5 5"/></svg>';
  var IC_CHEV = '<svg class="mp-ic mp-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  function saveBtnHTML(name) {
    if (!on() || !name) return "";
    var s = isSaved(name);
    return '<button type="button" class="mp-save' + (s ? " on" : "") + '" data-mp-save="' + esc(name) + '" aria-pressed="' + s + '">' + IC_BM + '<span class="mp-vh">' + (s ? "Saved" : "Save") + '</span></button>';
  }
  function interactBtnHTML(name) {
    if (!on() || !name) return "";
    return '<button type="button" class="mp-btn mp-ixb" data-mp-ix="' + esc(name) + '">' + IC_IX + '<span>Check interactions</span>' + IC_CHEV + '</button>';
  }
  function headHTML(name) {
    if (!on() || !name) return "";
    installCSS(); installDelegate();
    // Save lives in the top bar as a bookmark (mountChrome); the page keeps status tags and actions.
    return '<div class="mp-head"><div class="mp-badges-slot"></div><div class="mp-acts">' + interactBtnHTML(name) + '</div></div>';
  }
  // Drug page chrome: the bookmark beside Brands in the top bar, and the page's other actions
  // (Renal dose, Dose for a patient) gathered into the one action row. name null hides the bookmark.
  function mountChrome(overlay, name) {
    if (!overlay || !overlay.querySelector) return;
    var old = overlay.querySelector(".mp-save-top");
    if (!on() || !name) { if (old) old.hidden = true; return; }
    installCSS(); installDelegate();
    var bb = overlay.querySelector("#dbBrandBtn"); if (!bb || !bb.parentNode) return;
    var wrap = bb.parentNode;
    if (!wrap.classList.contains("mp-tr")) {
      wrap = root.document.createElement("div"); wrap.className = "mp-tr";
      bb.parentNode.insertBefore(wrap, bb); wrap.appendChild(bb);
    }
    var tmp = root.document.createElement("div"); tmp.innerHTML = saveBtnHTML(name);
    var btn = tmp.firstChild; btn.className += " mp-save-top";
    if (old && old.parentNode) old.parentNode.replaceChild(btn, old); else wrap.insertBefore(btn, bb);
    var acts = overlay.querySelector(".db-head .mp-acts");
    if (acts) {
      var extra = overlay.querySelectorAll(".db-head > .db-dose-btn, .db-head > .db-renal-btn");
      for (var i = 0; i < extra.length; i++) acts.insertBefore(extra[i], acts.querySelector(".mp-ixb"));
    }
  }
  function fillBadges(scope, g) {
    if (!on() || !scope || !scope.querySelector) return;
    var slot = scope.querySelector(".mp-badges-slot"); if (!slot) return;
    slot.innerHTML = g ? badgesHTML(g) : "";
  }
  function shelfHTML() {
    if (!on()) return "";
    installCSS(); installDelegate();
    var s = saved(), r = recent();
    if (!s.length && !r.length) return "";
    function row(t, a, cls) {
      if (!a.length) return "";
      return '<div class="mp-shelf-r ' + cls + '"><div class="mp-shelf-h">' + t + '</div><div class="mp-shelf-c">' + a.map(function (n) { return '<button type="button" class="mp-chip mp-open" data-mp-open="' + esc(n) + '">' + esc(n) + '</button>'; }).join("") + '</div></div>';
    }
    return '<div class="mp-shelf">' + row("Saved", s, "mp-shelf-saved") + row("Recently viewed", r, "mp-shelf-recent") + '</div>';
  }

  /* ---- interactions hand-off ---- */
  function openInteractions(name) {
    var ML = root.MEDLIST, MD = root.MEDDRUGS, doc = root.document;
    try {
      if (ML && ML.getList && ML.parseEntry && ML.add) {
        var have = ML.getList().some(function (m) { return [m.generic, m.name, m.raw].some(function (x) { return x && same(x, name); }); });
        if (!have) {
          var e = ML.parseEntry(name);
          var ek = e && (e.generic || e.name);
          if (ek) have = ML.getList().some(function (m) { return [m.generic, m.name].some(function (x) { return x && same(x, ek); }); });
          if (!have) ML.add(e, "drugdb");
        }
      }
    } catch (err) {}
    if (!MD || !MD.openInteractions) return false;
    // #miOverlay (z 872) sits under #dbOverlay (z 1000, or 2147480000 when drug-link lifted); lift above both.
    if (doc && doc.body) doc.body.classList.add("mp-ix-top");
    MD.openInteractions();
    try { if (ML && ML._rerender) ML._rerender(); } catch (err) {}
    return true;
  }

  /* ---- one document-level click handler ---- */
  var delegated = false;
  function installDelegate() {
    var doc = root.document; if (delegated || !doc || !doc.addEventListener) return; delegated = true;
    doc.addEventListener("click", function (ev) {
      var t = ev.target; if (!t || !t.closest) return;
      if (t.closest("#miClose") && doc.body) { doc.body.classList.remove("mp-ix-top"); return; }
      if (!on()) return;
      var b;
      if ((b = t.closest("[data-mp-jump]"))) { ev.preventDefault(); jumpTo(b.getAttribute("data-mp-jump"), b); return; }
      if ((b = t.closest("[data-mp-fold]"))) { ev.preventDefault(); var sc = b.closest(".mp-wired") || doc; foldAll(sc, b.getAttribute("data-mp-fold") === "1"); syncFold(sc); return; }
      if ((b = t.closest("[data-mp-save]"))) {
        ev.preventDefault();
        var n = b.getAttribute("data-mp-save"), s = toggleSave(n);
        b.classList.toggle("on", s); b.setAttribute("aria-pressed", String(s));
        var sp = b.querySelector("span"); if (sp) sp.textContent = s ? "Saved" : "Save";
        return;
      }
      if ((b = t.closest("[data-mp-ix]"))) { ev.preventDefault(); openInteractions(b.getAttribute("data-mp-ix")); return; }
      if ((b = t.closest("[data-mp-open]"))) { ev.preventDefault(); if (root.MEDDB && root.MEDDB.openComposition) root.MEDDB.openComposition(b.getAttribute("data-mp-open")); return; }
      if ((b = t.closest(".mp-wired .gd-sec > .gd-h"))) {
        if (t.closest("a,button,summary,details")) return;
        var s2 = b.parentNode; setFold(s2, !s2.classList.contains("gd-folded")); syncFold(b.closest(".mp-wired"));
      }
    });
    var pending = null;
    doc.addEventListener("scroll", function (ev) {
      var t = ev.target; if (pending || !on()) return;
      var el = t && t.nodeType === 1 ? t : doc.documentElement;
      var bar = el.querySelector && el.querySelector(".mp-wired .mp-jump"); if (!bar) return;
      pending = (root.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(function () { pending = null; spy(bar); });
    }, true);
    doc.addEventListener("keydown", function (ev) {
      if ((ev.key === "Enter" || ev.key === " ") && ev.target && ev.target.matches && ev.target.matches(".mp-wired .gd-sec > .gd-h")) {
        ev.preventDefault(); var s3 = ev.target.parentNode; setFold(s3, !s3.classList.contains("gd-folded")); syncFold(ev.target.closest(".mp-wired"));
      }
    });
  }

  /* ---- styles ---- */
  function installCSS() {
    var doc = root.document; if (!doc || !doc.head || doc.getElementById("smd-mono-plus-css")) return;
    var css = [
      /* Drug page header (owner 2026-12-16: "make them look premium, not vibe coded"). One system, three roles:
         status tags are small tinted labels with a dot, actions are 44 px tonal buttons, section navigation is an
         underline tab bar. The drug class reads as a subtitle, not a pill; Save is a bookmark in the top bar. */
      ".mp-vh{position:absolute!important;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}",
      ".mp-ic{width:16px;height:16px;flex:0 0 auto;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}",
      "html body #dbOverlay#dbOverlay .db-head .db-chips{display:block!important;margin-top:4px!important;gap:0!important}",
      "html body #dbOverlay#dbOverlay .db-head .db-chip{display:inline!important;background:none!important;border:0!important;border-radius:0!important;padding:0!important;font:500 14.5px/1.4 var(--sans,system-ui)!important;color:var(--slate,#2d4356)!important;letter-spacing:0!important;text-transform:capitalize}",
      "html body #dbOverlay#dbOverlay .db-head .db-chip+.db-chip::before{content:'\\00b7';margin:0 6px;color:var(--slate-soft,#5a7184)}",
      ".mp-head{display:flex;flex-direction:column;gap:10px;margin-top:10px}",
      ".mp-badges-slot:empty{display:none}",
      ".mp-badges{display:flex;flex-wrap:wrap;align-items:center;gap:6px}",
      "#dbOverlay .mp-badge{position:relative;display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 9px;margin:0;border:0;border-radius:7px;font:600 12.5px/1 var(--sans,system-ui);letter-spacing:0;white-space:nowrap;cursor:pointer;-webkit-tap-highlight-color:transparent}",
      "#dbOverlay .mp-badge[data-mp-jump]::before{content:'';width:6px;height:6px;border-radius:50%;background:currentColor}",
      "#dbOverlay .mp-badge[data-mp-jump]::after{content:'';position:absolute;inset:-9px -3px}",
      "#dbOverlay .mp-badge[data-mp-jump]:active{opacity:.7}",
      ".mp-b-red{background:var(--red-bg,#fbe7e9);color:var(--red,#ab1c2c)}",
      ".mp-b-amber{background:var(--yellow-bg,#fdf2de);color:var(--yellow,#92620a)}",
      ".mp-b-blue{background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63)}",
      "#dbOverlay .mp-meta{background:none;padding:0 2px;margin-left:4px;font-weight:500;color:var(--slate-soft,#5a7184);cursor:default;font-variant-numeric:tabular-nums}",
      "#dbOverlay .mp-meta .mp-ic{width:14px;height:14px}",
      ".mp-acts{display:grid;grid-template-columns:1fr 1fr;gap:8px}",
      "html body #dbOverlay#dbOverlay .mp-acts>button{min-width:0;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:48px;height:48px;margin:0;padding:0 10px;border:0;border-radius:12px;background:color-mix(in srgb,var(--teal,#0e6e63) 9%,var(--panel,#fff));color:var(--teal,#0e6e63);font:600 13.5px/1.15 var(--sans,system-ui);letter-spacing:0;box-shadow:none;animation:none;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform 120ms ease-out}",
      "html body #dbOverlay#dbOverlay .mp-acts>button svg{width:17px;height:17px}",
      "html body #dbOverlay#dbOverlay .mp-acts>button:active{transform:scale(.98);background:color-mix(in srgb,var(--teal,#0e6e63) 15%,var(--panel,#fff))}",
      "html body #dbOverlay#dbOverlay .mp-acts>button .mp-chev{width:16px;height:16px;margin-left:auto;opacity:.55}",
      "html body #dbOverlay#dbOverlay .mp-acts>.mp-ixb{justify-content:center}html body #dbOverlay#dbOverlay .mp-acts>button span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}html body #dbOverlay#dbOverlay .mp-acts>button .mp-chev{display:none}",
      "html body #dbOverlay#dbOverlay .mp-acts>button:focus-visible,html body #dbOverlay#dbOverlay .mp-save-top:focus-visible,.mp-jc:focus-visible,.mp-jf:focus-visible,.mp-badge:focus-visible{outline:2px solid var(--teal,#0e6e63);outline-offset:2px}",
      "body.dark #dbOverlay#dbOverlay .mp-acts>button{background:color-mix(in srgb,var(--teal,#2f9184) 16%,var(--panel,#132030));color:color-mix(in srgb,var(--teal,#2f9184) 55%,var(--ink,#e8edf2))}",
      ".mp-tr{grid-column:3;justify-self:end;display:flex;align-items:center;gap:8px;min-width:0}",
      "html body #dbOverlay#dbOverlay .mp-save-top{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;margin:0;padding:0;border:0;border-radius:10px;background:color-mix(in srgb,var(--teal,#0e6e63) 12%,var(--panel,#fff));color:var(--teal,#0e6e63);cursor:pointer;-webkit-tap-highlight-color:transparent}",
      "html body #dbOverlay#dbOverlay .mp-save-top[hidden]{display:none!important}",
      "html body #dbOverlay#dbOverlay .mp-save-top .mp-ic{width:19px;height:19px}",
      "html body #dbOverlay#dbOverlay .mp-save-top.on .mp-ic{fill:currentColor}",
      "html body #dbOverlay#dbOverlay .db-float .mp-save-top{width:40px;height:40px;border-radius:50%;background:rgba(255,255,255,.72);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);box-shadow:0 1px 2px rgba(16,48,59,.12),0 0 0 1px rgba(16,48,59,.06);color:var(--ink,#13262b)}",
      "html body #dbOverlay#dbOverlay .db-float .mp-save-top.on{color:var(--teal,#0a7c6b)}",
      "html body #dbOverlay#dbOverlay .db-float .mp-save-top:active{transform:scale(.94)}",
      "body.dark #dbOverlay#dbOverlay.db-float .mp-save-top{background:rgba(20,36,40,.72);box-shadow:0 0 0 1px rgba(255,255,255,.08);color:#e8f3ef}",
      "body.dark #dbOverlay#dbOverlay.db-float .mp-save-top.on{color:#8fe3c8}",
      "@media(prefers-reduced-transparency:reduce){html body #dbOverlay#dbOverlay .db-float .mp-save-top{background:var(--panel,#fff);-webkit-backdrop-filter:none;backdrop-filter:none}}",
      ".mp-jump{position:sticky;top:0;z-index:4;display:flex;align-items:stretch;margin:0 calc(-1 * var(--mp-g,0px)) 14px;padding:0 calc(var(--mp-g,0px) - 6px) 0 calc(var(--mp-g,0px) - 10px);background:var(--paper,#f6f7f5);border-bottom:1px solid color-mix(in srgb,var(--line,#d7dee3) 85%,transparent)}",
      "html body #dbOverlay#dbOverlay .db-float .mp-jump{top:calc(env(safe-area-inset-top) + 52px)}",
      ".mp-jump-r{flex:1 1 auto;min-width:0;display:flex;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent)}.mp-jump-r::-webkit-scrollbar{display:none}",
      "#dbOverlay .mp-jc{position:relative;flex:0 0 auto;display:inline-flex;align-items:center;gap:6px;height:44px;margin:0;padding:0 10px;border:0;border-radius:0;background:none;color:var(--slate-soft,#5a7184);font:600 14px/1 var(--sans,system-ui);letter-spacing:0;white-space:nowrap;cursor:pointer;-webkit-tap-highlight-color:transparent}",
      "#dbOverlay .mp-jc:active{opacity:.6}",
      "#dbOverlay .mp-jc.on{color:var(--ink,#14202b)}",
      "#dbOverlay .mp-jc.on::after{content:'';position:absolute;left:10px;right:10px;bottom:0;height:2px;border-radius:2px 2px 0 0;background:var(--teal,#0e6e63)}",
      "#dbOverlay .mp-jc-red::before{content:'';width:6px;height:6px;border-radius:50%;background:var(--red,#ab1c2c)}",
      ".mp-jump-f{flex:0 0 auto;display:flex;align-items:center;padding-left:4px}",
      "#dbOverlay .mp-jf{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;margin:0;padding:0;border:0;border-radius:10px;background:none;color:var(--slate-soft,#5a7184);cursor:pointer;-webkit-tap-highlight-color:transparent}",
      "#dbOverlay .mp-jf .mp-ic{width:18px;height:18px}",
      "#dbOverlay .mp-jf:active{background:color-mix(in srgb,var(--ink,#14202b) 7%,transparent)}",
      ".mp-wired .gd-sec>.gd-h{cursor:pointer;position:relative;padding-right:22px;-webkit-user-select:none;user-select:none}",
      ".mp-wired .gd-sec>.gd-h::after{content:'';position:absolute;right:4px;top:50%;width:7px;height:7px;border-right:2px solid var(--slate-soft,#888);border-bottom:2px solid var(--slate-soft,#888);transform:translateY(-70%) rotate(45deg);transition:transform .15s}",
      ".mp-wired .gd-sec.gd-folded>.gd-h::after{transform:translateY(-40%) rotate(-45deg)}",
      ".gd-sec.gd-folded>:not(.gd-h){display:none!important}",
      ".mp-boxed{border:1.5px solid rgba(220,38,38,.55)!important;background:rgba(220,38,38,.07)!important}",
      ".mp-boxed .gd-h{color:#b91c1c}",
      ".mp-bx{margin:6px 0 0;padding-left:18px;font:400 13px/1.5 var(--sans,system-ui)}.mp-bx li{margin:3px 0}",
      ".mp-forms{display:grid;grid-template-columns:minmax(0,1fr);gap:6px}@media(min-width:560px){.mp-forms{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}",
      ".mp-form{border:1px solid var(--line,#e5e5e0);border-radius:10px;padding:8px 10px;background:var(--panel,#fff)}",
      ".mp-fk{font:700 11px var(--sans,system-ui);color:var(--slate-soft,#888);text-transform:uppercase;letter-spacing:.03em}.mp-fv{font:600 13.5px var(--sans,system-ui);color:var(--ink,#1a1a1a);margin-top:2px}",
      ".mp-fl{font:400 13px/1.5 var(--sans,system-ui)}.mp-src{font:500 11px var(--sans,system-ui);color:var(--slate-soft,#888);margin-top:6px}",
      ".mp-chips,.mp-shelf-c{display:flex;flex-wrap:wrap;gap:6px}",
      ".mp-chip{border:1px solid var(--line,#e5e5e0);background:var(--panel,#fff);color:var(--ink,#1a1a1a);border-radius:999px;padding:5px 11px;font:600 12px var(--sans,system-ui)}",
      ".mp-open{cursor:pointer;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".mp-scr{list-style:none;margin:4px 0 0;padding:0}.mp-scr li{display:flex;gap:10px;padding:8px 0;border-top:1px solid var(--line,#e5e5e0)}.mp-scr li:first-child{border-top:none}",
      ".mp-box{flex:0 0 auto;width:16px;height:16px;border:2px solid var(--teal,#0a9396);border-radius:4px;margin-top:2px}",
      ".mp-scr-t{font:700 13.5px var(--sans,system-ui);color:var(--ink,#1a1a1a)}.mp-scr-w{font:400 12.5px/1.45 var(--sans,system-ui);color:var(--slate-soft,#666);margin-top:2px}",
      ".mp-tag{display:inline-block;margin-left:4px;padding:1px 7px;border-radius:6px;background:rgba(10,147,150,.12);color:var(--teal,#0a9396);font:700 10.5px var(--sans,system-ui);vertical-align:1px}",
      ".mp-inf-h{display:flex;flex-wrap:wrap;gap:8px;align-items:baseline;margin-bottom:6px;font:400 13px var(--sans,system-ui)}.mp-inf-tot{color:var(--slate-soft,#888);font-size:12px}",
      ".mp-inf{list-style:none;margin:0;padding:0}.mp-inf li{position:relative;display:flex;gap:10px;padding:0 0 12px}",
      ".mp-inf li:not(:last-child)::before{content:'';position:absolute;left:11px;top:24px;bottom:0;width:2px;background:var(--line,#e5e5e0)}",
      ".mp-dot{flex:0 0 auto;width:24px;height:24px;border-radius:50%;background:var(--teal,#0a9396);color:#fff;font:800 12px/24px var(--sans,system-ui);text-align:center}",
      ".mp-inf-at{font:700 13px var(--sans,system-ui);color:var(--ink,#1a1a1a)}.mp-inf-rate{font:700 13.5px var(--sans,system-ui);color:var(--teal,#0a9396);margin-top:1px}.mp-inf-act{font:400 12.5px/1.45 var(--sans,system-ui);color:var(--slate-soft,#666);margin-top:1px}",
      ".mp-lc-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--line,#e5e5e0);border-radius:10px;max-width:100%}",
      ".mp-lc{border-collapse:separate;border-spacing:0;font:500 12px var(--sans,system-ui);min-width:100%}",
      ".mp-lc th,.mp-lc td{padding:7px 8px;border-bottom:1px solid var(--line,#e5e5e0);text-align:center;white-space:nowrap;min-width:64px}",
      ".mp-lc thead th{font-weight:700;color:var(--slate-soft,#777);background:var(--panel,#fff)}",
      ".mp-lc .mp-lc-s{position:sticky;left:0;z-index:1;text-align:left;white-space:normal;min-width:120px;max-width:150px;background:var(--panel,#fff);border-right:1px solid var(--line,#e5e5e0);font-weight:700;color:var(--ink,#1a1a1a)}",
      ".mp-lc-n{font-weight:400;font-size:11px;color:var(--slate-soft,#888);margin-top:2px;line-height:1.35}",
      ".mp-lc-ph th span{display:block;border-radius:6px;background:rgba(10,147,150,.12);color:var(--teal,#0a9396);padding:2px 6px;font-size:11px}",
      ".mp-lcd{display:inline-block;width:12px;height:12px;border-radius:50%;background:var(--teal,#0a9396)}",
      ".mp-lc-foot{font:400 12px/1.45 var(--sans,system-ui);color:var(--slate-soft,#777);margin-top:8px}",
      ".mp-verify{border-style:dashed!important}",
      ".mp-shelf{margin:16px 0 14px;display:flex;flex-direction:column;gap:10px}",
      ".mp-shelf-h{font:800 11.5px var(--sans,system-ui);text-transform:uppercase;letter-spacing:.04em;color:var(--slate-soft,#888);margin:0 2px 6px}",
      "body.mp-ix-top #miOverlay{z-index:2147480500}",
      "html.dark .mp-boxed .gd-h,body.dark .mp-boxed .gd-h{color:#f87171}",
      "body.dark .mp-b-red{background:rgba(232,80,112,.16);color:#f4a0b2}body.dark .mp-b-amber{background:rgba(240,192,96,.14);color:#f0c060}body.dark .mp-b-blue{background:color-mix(in srgb,var(--teal,#2f9184) 18%,transparent);color:color-mix(in srgb,var(--teal,#2f9184) 55%,var(--ink,#e8edf2))}"
    ].join("\n");
    var s = doc.createElement("style"); s.id = "smd-mono-plus-css"; s.textContent = css; doc.head.appendChild(s);
  }

  var API = {
    on: on, secKey: secKey, secLabel: secLabel,
    boxedLines: boxedLines, boxedCardHTML: boxedCardHTML, badgesHTML: badgesHTML, readMinutes: readMinutes,
    formsHTML: formsHTML, screeningHTML: screeningHTML, infusionHTML: infusionHTML, labcalHTML: labcalHTML, verifyHTML: verifyHTML,
    jumpBarHTML: jumpBarHTML, sectionsIn: sectionsIn, wire: wire, mount: mount, jumpTo: jumpTo,
    isSaved: isSaved, toggleSave: toggleSave, saved: saved, pushRecent: pushRecent, recent: recent,
    saveBtnHTML: saveBtnHTML, interactBtnHTML: interactBtnHTML, headHTML: headHTML, fillBadges: fillBadges, mountChrome: mountChrome,
    shelfHTML: shelfHTML, openInteractions: openInteractions, installCSS: installCSS
  };
  root.SMD_MONO_PLUS = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
