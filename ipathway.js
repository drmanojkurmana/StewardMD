/* iPathway (window.SMD_IPATHWAY). ES5.
 * A Knowledge Library tab, right after Syndromes, that lists every pathway diagram in the KB in one place.
 * The catalogue is read from window.KB_ENRICHMENT.byId (each disease's algorithms[] rows that carry a `page`),
 * so it always matches what the disease pages show. Tap a card to open the diagram full screen (SMD_PATHVIEW).
 * Filters (owner 2026-12-01): search, specialty chips (multi-select), Infective / Non-infective, Recent, sort
 * (A to Z / By specialty / Most diseases), removable active-filter chips with Clear all, live count, empty state.
 *   SMD_IPATHWAY.open() -> SB.openRef("ipathway")
 * The tab button is added to the strip of every Knowledge Library page (like kb-protocols.js does for Protocols).
 */
(function (G) {
  "use strict";
  var D = G.document; if (!D) return;
  var st = { q: "", br: [], cls: "", recent: false, sort: "az", open: false }, cat = null, RKEY = "smd_ip_recent";
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function bodyEl() { return D.getElementById("sbrefBody"); }
  function norm(s) { var K = G.SMD_KBSEARCH; return K && K.norm ? K.norm(s) : String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
  function recent() { try { return JSON.parse(G.localStorage.getItem(RKEY) || "[]") || []; } catch (e) { return []; } }
  function pushRecent(page) { try { var r = recent().filter(function (x) { return x !== page; }); r.unshift(page); G.localStorage.setItem(RKEY, JSON.stringify(r.slice(0, 12))); } catch (e) {} }
  function branchOf(e) { var K = G.SMD_KB; var b = K && K.branch ? K.branch(e.system) : ""; return b || "Other"; }

  // one entry per distinct pathway page, with the diseases that show it, their specialties and infective/non-infective type
  function build() {
    var by = (G.KB_ENRICHMENT && G.KB_ENRICHMENT.byId) || null; if (!by) return null;
    // FASTUP 1.1b: every disease's pathways are in its full entry; until they are all loaded show "Loading"
    // and paint once they arrive
    var K = G.SMD_KBDATA;
    if (K && K.allFull && !K.allFull()) {
      K.full().then(function () { cat = null; if (list()) { var b = bodyEl(); if (b && b.classList.contains("kblib-tool-ipathway")) paint(b); } });
      return null;
    }
    var map = {}, out = [];
    Object.keys(by).forEach(function (id) {
      var e = by[id], al = (e && (e.algorithms || (e.harrison && e.harrison.algorithms))) || [];
      al.forEach(function (a) {
        if (!a || !a.page) return;
        var p = map[a.page];
        if (!p) { p = map[a.page] = { page: a.page, title: a.title || "Pathway", hosts: [], br: [], inf: false, ni: false }; out.push(p); }
        if (!p.hosts.some(function (h) { return h.id === id; })) {
          p.hosts.push({ id: id, name: e.name || id });
          var b = branchOf(e); if (p.br.indexOf(b) < 0) p.br.push(b);
          if (e.class === "infective") p.inf = true; else p.ni = true;
        }
      });
    });
    out.forEach(function (p) {
      p.key = norm(p.title + " " + p.hosts.map(function (h) { return h.name; }).join(" ") + " " + p.br.join(" "));
      p.main = p.br[0];
      p.label = p.title.replace(/\s*Total Management( Decision Tree)?.*$/i, "").replace(/\s*Decision Tree\s*$/i, "") || p.title;
    });
    out.sort(function (a, b) { return a.label < b.label ? -1 : a.label > b.label ? 1 : 0; });
    return out;
  }
  function list() { return cat || (cat = build()); }
  function branchCounts(l) {
    var c = {}; l.forEach(function (p) { p.br.forEach(function (b) { c[b] = (c[b] || 0) + 1; }); });
    var tail = function (b) { return /^(General \/ Other|Other)$/.test(b) ? 1 : 0; };   // catch-all buckets go last
    return Object.keys(c).sort(function (a, b) { return tail(a) - tail(b) || c[b] - c[a] || (a < b ? -1 : 1); }).map(function (b) { return [b, c[b]]; });
  }

  function brand() {
    if (typeof G.SMD_KB_BANNER === "function") return G.SMD_KB_BANNER();
    return '<div class="smd-kb-banner"><img class="smd-kb-logo" src="/logo.png" alt="" width="34" height="34"><div class="smd-kb-brand"><strong>Steward<b class="smd-md">MD</b></strong><span>Knowledge Base</span></div></div>';
  }
  function tabsHTML() {
    var T = [["syndromes", "Syndromes"], ["ipathway", "iPathway"], ["ilearn", "iLearn"], ["aware", "AWaRe"], ["guidelines", "Guidelines"]]; // Protocols is added by kb-protocols.js
    return '<div class="sbref-tabs kbp-5">' + T.map(function (t) {
      var on = t[0] === "ipathway";
      return '<button type="button" class="sbref-tab' + (on ? " active" : "") + '"' + (on ? ' aria-current="page" data-ip-tab' : ' data-ip-go="' + t[0] + '"') + ">" + t[1] + "</button>";
    }).join("") + "</div>";
  }
  function active() { return !!(st.q || st.br.length || st.cls || st.recent); }
  function shown() {
    var l = list() || [], q = norm(st.q), toks = q ? q.split(" ") : [], rec = st.recent ? recent() : null;
    var out = l.filter(function (p) {
      if (toks.length && !toks.every(function (t) { return p.key.indexOf(t) >= 0; })) return false;
      if (st.br.length && !p.br.some(function (b) { return st.br.indexOf(b) >= 0; })) return false;
      if (st.cls === "inf" && !p.inf) return false;
      if (st.cls === "ni" && !p.ni) return false;
      if (rec && rec.indexOf(p.page) < 0) return false;
      return true;
    });
    if (rec) out.sort(function (a, b) { return rec.indexOf(a.page) - rec.indexOf(b.page); });
    else if (st.sort === "most") out.sort(function (a, b) { return b.hosts.length - a.hosts.length || (a.label < b.label ? -1 : 1); });
    else if (st.sort === "spec") out.sort(function (a, b) { return a.main < b.main ? -1 : a.main > b.main ? 1 : a.label < b.label ? -1 : a.label > b.label ? 1 : 0; });
    return out;
  }
  function card(p, i) {
    var n = p.hosts.length;
    return '<button type="button" class="il-card ip-card" data-ip-i="' + i + '"><span class="il-play" aria-hidden="true">&#9654;</span><span class="il-body"><b>' + esc(p.label) + "</b>" +
      "<small>" + esc(p.hosts.slice(0, 3).map(function (h) { return h.name; }).join(", ") + (n > 3 ? " and " + (n - 3) + " more" : "")) + '</small><i class="il-tag">' + esc(p.main) + "</i></span></button>";
  }
  function cardsHTML(l) {
    if (!l.length) return '<div class="ipf-empty"><b>No pathways match</b><span>' + (active() ? "Remove a filter or search with fewer words." : "Nothing to show yet.") + '</span>' + (active() ? '<button type="button" class="ipf-clear" data-ip-clear>Clear all filters</button>' : "") + "</div>";
    if (st.sort === "spec" && !st.recent) {
      var html = "", last = null, open = false;
      l.forEach(function (p, i) {
        if (p.main !== last) { if (open) html += "</div>"; last = p.main; open = true; var n = l.filter(function (x) { return x.main === last; }).length; html += '<h2 class="ipf-gh">' + esc(last) + " <small>" + n + '</small></h2><div class="il-grid ip-grid">'; }
        html += card(p, i);
      });
      return html + (open ? "</div>" : "");
    }
    return '<div class="il-grid ip-grid">' + l.map(card).join("") + "</div>";
  }
  function chip(on, attr, val, label, n) {
    return '<button type="button" class="ipf-chip' + (on ? " on" : "") + '" aria-pressed="' + (on ? "true" : "false") + '" data-' + attr + '="' + esc(val) + '">' + esc(label) + (n != null ? " <small>" + n + "</small>" : "") + "</button>";
  }
  function filtersHTML(l) {
    var rec = recent().length, h = '<div class="ipf" id="ipFilters">';
    h += '<div class="ipf-row" role="group" aria-label="Specialty"><span class="ipf-lbl">Specialty</span><div class="ipf-chips">' +
      chip(!st.br.length, "ip-br", "", "All", l.length) +
      branchCounts(l).map(function (b) { return chip(st.br.indexOf(b[0]) >= 0, "ip-br", b[0], b[0], b[1]); }).join("") + "</div></div>";
    h += '<div class="ipf-row" role="group" aria-label="Type"><span class="ipf-lbl">Type</span><div class="ipf-chips">' +
      chip(!st.cls, "ip-cls", "", "All") + chip(st.cls === "inf", "ip-cls", "inf", "Infective") + chip(st.cls === "ni", "ip-cls", "ni", "Non-infective") +
      (rec ? chip(st.recent, "ip-recent", "1", "Recently opened", rec) : "") + "</div></div>";
    h += '<div class="ipf-row ipf-sortrow" role="group" aria-label="Sort"><span class="ipf-lbl">Sort</span><div class="ipf-seg">' +
      [["az", "A to Z"], ["spec", "By specialty"], ["most", "Most diseases"]].map(function (s) { return '<button type="button" class="' + (st.sort === s[0] ? "on" : "") + '" aria-pressed="' + (st.sort === s[0] ? "true" : "false") + '" data-ip-sort="' + s[0] + '">' + s[1] + "</button>"; }).join("") + "</div></div>";
    return h + "</div>";
  }
  function activeHTML() {
    if (!active()) return "";
    var c = [];
    if (st.q) c.push(["q", 'Search: "' + st.q + '"']);
    st.br.forEach(function (b) { c.push(["br:" + b, b]); });
    if (st.cls) c.push(["cls", st.cls === "inf" ? "Infective" : "Non-infective"]);
    if (st.recent) c.push(["recent", "Recently opened"]);
    return c.map(function (x) { return '<button type="button" class="ipf-act" data-ip-rm="' + esc(x[0]) + '" aria-label="Remove filter ' + esc(x[1]) + '">' + esc(x[1]) + ' <span aria-hidden="true">&times;</span></button>'; }).join("") +
      '<button type="button" class="ipf-clear" data-ip-clear>Clear all</button>';
  }
  var cur = [];
  function paint(body) {
    cur = shown();
    var l = list() || [], host = body.querySelector("#ipList"), cnt = body.querySelector("#ipCount"), act = body.querySelector("#ipActive"), fl = body.querySelector("#ipFilters");
    if (host) host.innerHTML = cardsHTML(cur);
    if (cnt) cnt.textContent = (active() ? cur.length + " of " + l.length : l.length) + (l.length === 1 ? " pathway" : " pathways");
    if (act) { act.innerHTML = activeHTML(); act.hidden = !active(); }
    var bd = body.querySelector("#ipBadge"), nf0 = st.br.length + (st.cls ? 1 : 0) + (st.recent ? 1 : 0);   // filters set behind the fold (the search text is visible in the field)
    if (bd) { bd.textContent = nf0; bd.hidden = !nf0; }
    if (fl) {
      var sl = [].map.call(fl.querySelectorAll(".ipf-chips"), function (c) { return c.scrollLeft; });   // keep each chip row where the thumb left it
      var tmp = D.createElement("div"); tmp.innerHTML = filtersHTML(l); var nf = tmp.firstChild; fl.parentNode.replaceChild(nf, fl);
      [].forEach.call(nf.querySelectorAll(".ipf-chips"), function (c, i) { c.scrollLeft = sl[i] || 0; });
    }
  }
  function fitTabs(tabs) {
    if (!tabs) return;
    var act = tabs.querySelector(".sbref-tab.active");
    if (act && tabs.scrollWidth > tabs.clientWidth + 1) tabs.scrollLeft = Math.max(0, act.offsetLeft - (tabs.clientWidth - act.offsetWidth) / 2);
    var sc = tabs.scrollWidth > tabs.clientWidth + 1;
    tabs.classList.toggle("can-scroll", sc);
    tabs.classList.toggle("at-end", sc && tabs.scrollLeft + tabs.clientWidth >= tabs.scrollWidth - 2);
  }
  function render() {
    var body = bodyEl(); if (!body) return;
    var l = list();
    body.className = "sbref-body kblib-tool-page kblib-tool-ipathway";
    body.scrollTop = 0;
    var title = D.getElementById("sbrefTitle"); if (title) title.textContent = "Knowledge Library";
    // Search + a one-line Filters bar are pinned (sticky) so they stay on screen while the results scroll under them; the chip
    // panel is folded behind "Filters" (it filled the whole screen above the keyboard), and the intro and panel are hidden
    // while the search field has focus so the results get the room (owner 2026-12-02, Android keyboard screenshot).
    body.innerHTML = tabsHTML() + '<div class="kblib-tool-intro il-intro ip-intro">' + brand() + "<h1>iPathway</h1>" +
      "<p>Every pathway diagram in one place. Filter by specialty, pick one and read the plan. Tap a pathway to open it full screen.</p></div>" +
      '<div class="ip-sticky"><label class="sr-only" for="ipSearch">Search pathways</label><div class="kblib-searchbox"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>' +
      '<input id="ipSearch" class="kblib-tool-search" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Search pathways or diseases" value="' + esc(st.q) + '"></div>' +
      '<div class="ip-bar"><button type="button" class="ip-ftoggle" id="ipToggle" data-ip-toggle aria-expanded="' + (st.open ? "true" : "false") + '" aria-controls="ipPanel"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4"/></svg>Filters <span class="ip-badge" id="ipBadge" hidden></span></button>' +
      '<div id="ipCount" class="kblib-tool-count" role="status" aria-live="polite"></div></div></div>' +
      '<div id="ipPanel" class="ip-panel"' + (st.open ? "" : " hidden") + '><div id="ipFilters"></div></div>' +
      '<div class="ipf-actrow"><div id="ipActive" class="ipf-actives" hidden></div></div>' +
      (l ? '<div id="ipList"></div>' : '<div id="ipList"><p class="il-empty" aria-busy="true">Loading pathways…</p></div>');
    fitTabs(body.querySelector(".sbref-tabs"));
    if (l) paint(body); else setTimeout(function () { cat = null; if (list()) { var b = bodyEl(); if (b && b.classList.contains("kblib-tool-ipathway")) paint(b); } }, 800);
  }
  function show() {
    try { if (G.SB && G.SB.close) G.SB.close(); } catch (e) {}
    var o = D.getElementById("sbrefOverlay"); if (!o) return false;
    o.classList.add("open"); o.scrollTop = 0; D.body.style.overflow = "hidden";
    return true;
  }
  function open() { if (G.SB && G.SB.openRef) G.SB.openRef("ipathway"); }

  function ensureTab() {
    var body = bodyEl(); if (!body) return;
    var tabs = body.querySelector(".sbref-tabs");
    if (!tabs || tabs.querySelector("[data-ip-tab]")) return;
    var b = D.createElement("button");
    b.type = "button"; b.className = "sbref-tab"; b.setAttribute("data-ip-tab", ""); b.textContent = "iPathway";
    var first = tabs.firstElementChild; // Syndromes
    if (first && first.nextSibling) tabs.insertBefore(b, first.nextSibling); else tabs.appendChild(b);
    tabs.classList.add("kbp-5");
    fitTabs(tabs);
  }
  function wrapOpenRef() {
    var SB = G.SB;
    if (!SB || typeof SB.openRef !== "function" || SB.__smdIpWrapped) return !!(SB && SB.__smdIpWrapped);
    var orig = SB.openRef;
    SB.__smdIpWrapped = true;
    SB.openRef = function (tab) {
      if (tab === "ipathway") { if (show()) render(); return; }
      var r = orig.apply(this, arguments);
      try { ensureTab(); } catch (e) {}
      return r;
    };
    return true;
  }
  function wire() {
    var body = bodyEl();
    if (body && G.MutationObserver && !body.__ipObserved) {
      body.__ipObserved = true;
      new G.MutationObserver(function () { try { ensureTab(); } catch (e) {} }).observe(body, { childList: true });
    }
    return wrapOpenRef() && !!body;
  }
  var tries = 0;
  (function boot() { if (!wire() && tries++ < 80) setTimeout(boot, 250); })();

  function repaint() { var b = bodyEl(); if (b) paint(b); }
  D.addEventListener("click", function (e) {
    var t = e.target; if (!t || !t.closest) return;
    if (t.closest("[data-ip-tab]")) { e.preventDefault(); open(); return; }
    var body = bodyEl(); if (!body || !body.classList.contains("kblib-tool-ipathway") || !body.contains(t)) return;
    var go = t.closest("[data-ip-go]");
    if (go) { if (G.SB && G.SB.openRef) G.SB.openRef(go.getAttribute("data-ip-go")); return; }
    var card = t.closest(".ip-card");
    if (card) { var q = cur[+card.getAttribute("data-ip-i")]; if (q && G.SMD_PATHVIEW) { pushRecent(q.page); G.SMD_PATHVIEW.open(q.page, q.title); } return; }
    if (t.closest("[data-ip-toggle]")) {
      st.open = !st.open;
      var pn = D.getElementById("ipPanel"), tg = D.getElementById("ipToggle");
      if (pn) pn.hidden = !st.open;
      if (tg) tg.setAttribute("aria-expanded", st.open ? "true" : "false");
      return;
    }
    var br = t.closest("[data-ip-br]");
    if (br) { var v = br.getAttribute("data-ip-br"), k; if (!v) st.br = []; else { k = st.br.indexOf(v); if (k >= 0) st.br.splice(k, 1); else st.br.push(v); } repaint(); return; }
    var cl = t.closest("[data-ip-cls]");
    if (cl) { st.cls = cl.getAttribute("data-ip-cls"); repaint(); return; }
    if (t.closest("[data-ip-recent]")) { st.recent = !st.recent; repaint(); return; }
    var so = t.closest("[data-ip-sort]");
    if (so) { st.sort = so.getAttribute("data-ip-sort"); st.recent = false; repaint(); return; }
    var rm = t.closest("[data-ip-rm]");
    if (rm) {
      var w = rm.getAttribute("data-ip-rm");
      if (w === "q") { st.q = ""; var inp = D.getElementById("ipSearch"); if (inp) inp.value = ""; }
      else if (w === "cls") st.cls = "";
      else if (w === "recent") st.recent = false;
      else if (w.indexOf("br:") === 0) { var i = st.br.indexOf(w.slice(3)); if (i >= 0) st.br.splice(i, 1); }
      repaint(); return;
    }
    if (t.closest("[data-ip-clear]")) { st.q = ""; st.br = []; st.cls = ""; st.recent = false; var inp2 = D.getElementById("ipSearch"); if (inp2) inp2.value = ""; repaint(); return; }
  });
  D.addEventListener("input", function (e) {
    var t = e.target; if (!t || t.id !== "ipSearch") return;
    var body = bodyEl(); st.q = t.value || ""; if (body) paint(body);
  });
  // the keyboard's search/enter key closes the keyboard so the results are fully visible
  D.addEventListener("keydown", function (e) {
    var t = e.target; if (!t || t.id !== "ipSearch" || (e.key !== "Enter" && e.keyCode !== 13)) return;
    e.preventDefault(); t.blur();
  });
  G.SMD_IPATHWAY = { open: open, render: render };
})(typeof window !== "undefined" ? window : this);
