/* iPathway (window.SMD_IPATHWAY). ES5.
 * A Knowledge Library tab, right after Syndromes, that lists every pathway diagram in the KB in one place.
 * The catalogue is read from window.KB_ENRICHMENT.byId (each disease's algorithms[] rows that carry a `page`),
 * so it always matches what the disease pages show. Tap a row to open the same diagram unchanged in place.
 *   SMD_IPATHWAY.open() -> SB.openRef("ipathway")
 * The tab button is added to the strip of every Knowledge Library page (like kb-protocols.js does for Protocols).
 */
(function (G) {
  "use strict";
  var D = G.document; if (!D) return;
  var st = { q: "" }, cat = null;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function bodyEl() { return D.getElementById("sbrefBody"); }
  function norm(s) { var K = G.SMD_KBSEARCH; return K && K.norm ? K.norm(s) : String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }

  // one entry per distinct pathway page, with the diseases that show it
  function build() {
    var by = (G.KB_ENRICHMENT && G.KB_ENRICHMENT.byId) || null; if (!by) return null;
    var map = {}, out = [];
    Object.keys(by).forEach(function (id) {
      var e = by[id], al = (e && (e.algorithms || (e.harrison && e.harrison.algorithms))) || [];
      al.forEach(function (a) {
        if (!a || !a.page) return;
        var p = map[a.page];
        if (!p) { p = map[a.page] = { page: a.page, title: a.title || "Pathway", hosts: [] }; out.push(p); }
        if (!p.hosts.some(function (h) { return h.id === id; })) p.hosts.push({ id: id, name: e.name || id });
      });
    });
    out.forEach(function (p) { p.key = norm(p.title + " " + p.hosts.map(function (h) { return h.name; }).join(" ")); });
    out.sort(function (a, b) { return a.title < b.title ? -1 : a.title > b.title ? 1 : 0; });
    return out;
  }
  function list() { return cat || (cat = build()); }

  function brand() {
    if (typeof G.SMD_KB_BANNER === "function") return G.SMD_KB_BANNER();
    return '<div class="smd-kb-banner"><img class="smd-kb-logo" src="/logo.png" alt="" width="34" height="34"><div class="smd-kb-brand"><strong>StewardMD</strong><span>Knowledge Base</span></div></div>';
  }
  function tabsHTML() {
    var T = [["syndromes", "Syndromes"], ["ipathway", "iPathway"], ["ilearn", "iLearn"], ["aware", "AWaRe"], ["guidelines", "Guidelines"]]; // Protocols is added by kb-protocols.js
    return '<div class="sbref-tabs kbp-5">' + T.map(function (t) {
      var on = t[0] === "ipathway";
      return '<button type="button" class="sbref-tab' + (on ? " active" : "") + '"' + (on ? ' aria-current="page" data-ip-tab' : ' data-ip-go="' + t[0] + '"') + ">" + t[1] + "</button>";
    }).join("") + "</div>";
  }
  function shown() {
    var l = list() || [], q = norm(st.q);
    if (!q) return l;
    var toks = q.split(" ");
    return l.filter(function (p) { return toks.every(function (t) { return p.key.indexOf(t) >= 0; }); });
  }
  function cardsHTML(l) {
    if (!l.length) return '<p class="il-empty">No matching pathways. Try a broader search.</p>';
    return '<div class="il-grid ip-grid">' + l.map(function (p, i) {
      var n = p.hosts.length;
      return '<details class="ip-card" data-ip-i="' + i + '"><summary class="il-card"><span class="il-play" aria-hidden="true">&#9654;</span><span class="il-body"><b>' + esc(p.title) + "</b>" +
        "<small>" + esc(p.hosts.slice(0, 3).map(function (h) { return h.name; }).join(", ") + (n > 3 ? " and " + (n - 3) + " more" : "")) + '</small><i class="il-tag">Pathway</i></span></summary><div class="ip-slot"></div></details>';
    }).join("") + "</div>";
  }
  var cur = [];
  function paint(body) {
    cur = shown();
    var host = body.querySelector("#ipList"), cnt = body.querySelector("#ipCount");
    if (host) host.innerHTML = cardsHTML(cur);
    if (cnt) cnt.textContent = cur.length + (cur.length === 1 ? " pathway" : " pathways");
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
    body.innerHTML = tabsHTML() + '<div class="kblib-tool-intro il-intro">' + brand() + "<h1>iPathway</h1>" +
      "<p>Every pathway diagram in one place. Pick the disease branch, tick the biomarkers and read the plan. Tap a pathway to open it.</p>" +
      '<label class="kblib-search-label" for="ipSearch">Search pathways</label><div class="kblib-searchbox"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>' +
      '<input id="ipSearch" class="kblib-tool-search" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Search pathways" value="' + esc(st.q) + '"></div>' +
      '<div id="ipCount" class="kblib-tool-count" role="status"></div></div>' +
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

  D.addEventListener("click", function (e) {
    var t = e.target; if (!t || !t.closest) return;
    if (t.closest("[data-ip-tab]")) { e.preventDefault(); open(); return; }
    var body = bodyEl(); if (!body || !body.classList.contains("kblib-tool-ipathway") || !body.contains(t)) return;
    var go = t.closest("[data-ip-go]");
    if (go) { if (G.SB && G.SB.openRef) G.SB.openRef(go.getAttribute("data-ip-go")); return; }
    var host = t.closest("[data-ip-host]");
    if (host) { var id = host.getAttribute("data-ip-host"); if (G.DX && G.DX.openRef) G.DX.openRef(id, { from: "knowledge-library" }); return; }
  });
  // build the frame only when a row is opened, so 300+ diagrams are never loaded at once
  D.addEventListener("toggle", function (e) {
    var d = e.target; if (!d || !d.classList || !d.classList.contains("ip-card") || !d.open) return;
    var slot = d.querySelector(".ip-slot"); if (!slot || slot.firstChild) return;
    var p = cur[+d.getAttribute("data-ip-i")]; if (!p) return;
    slot.innerHTML = '<iframe class="kbr-page" src="' + esc(p.page) + '" title="' + esc(p.title) + '"></iframe>' +
      '<div class="ip-hosts">' + p.hosts.slice(0, 6).map(function (h) { return '<button type="button" class="il-chip" data-ip-host="' + esc(h.id) + '">' + esc(h.name) + "</button>"; }).join("") + "</div>";
  }, true);
  D.addEventListener("input", function (e) {
    var t = e.target; if (!t || t.id !== "ipSearch") return;
    var body = bodyEl(); st.q = t.value || ""; if (body) paint(body);
  });
  G.SMD_IPATHWAY = { open: open, render: render };
})(typeof window !== "undefined" ? window : this);
