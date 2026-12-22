/* ResearchMD "Read Any Paper" screen (ES5 IIFE). Admin only.
 * Registers SMD.screens.readpaper. Entry card on the projects home is shown
 * only to owner accounts (same client check as mail.js: the server is the
 * real gate and re-checks every call). Search and topic browse go through
 * POST /api/research/read-any-paper (SCI-Bot free search, all languages).
 * Original ResearchMD blue/cream theme, pill buttons, icon + text labels.
 */
(function (G) {
  "use strict";
  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};
  SMD.screens = SMD.screens || {};

  /* Mirrors the owner list in mail.js / functions/_adminauth.js. This only
   * hides the entry point; the server refuses non-admin calls. */
  var OWNERS = ["drmanojkurmana@gmail.com", "mkkmanojkumar0@gmail.com", "kdiwakar45@gmail.com"];
  function isAdmin() {
    try { if (G.SMD_isOwner && G.SMD_isOwner()) return true; } catch (e) {}
    try {
      var u = G.SMD_AUTH && G.SMD_AUTH.currentUser;
      return OWNERS.indexOf(String((u && u.email) || "").toLowerCase()) >= 0;
    } catch (e) { return false; }
  }
  SMD.isAdmin = isAdmin;

  var TOPICS = [
    ["neuro", "Neuro"], ["bio", "Biology"], ["phys", "Physics"], ["chem", "Chemistry"],
    ["earth", "Earth"], ["compsci", "Computer science"], ["eco", "Economics"], ["math", "Maths"]
  ];

  var st = {
    query: "", busy: false, error: null, results: null,
    mode: "search", topic: "", offset: 0, hasMore: false
  };

  function esc(s) {
    if (SMD.esc) return SMD.esc(s);
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function icon(name, size) {
    return SMD.icon ? SMD.icon(name, size || 16) : "";
  }
  function fmtDate(s) {
    if (!s) return "";
    var d = new Date(s);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric" });
  }

  function resultCard(r) {
    var meta = [];
    if (r.score != null) meta.push("Match " + Math.round(Number(r.score) * 100) + "%");
    if (r.coverage != null) meta.push("Coverage " + r.coverage);
    var when = fmtDate(r.date);
    if (when) meta.push(when);
    if (r.topics && r.topics.length) meta.push(r.topics.join(", "));
    var h = [];
    h.push('<div class="rmd-card" style="display:flex;flex-direction:column;gap:8px;padding:16px;">');
    h.push('  <div style="font:600 15px/1.4 var(--rmd-f);color:var(--rmd-ink);">' + esc(r.title) + '</div>');
    if (meta.length) {
      h.push('  <div class="rmd-muted" style="font-size:12.5px;">' + esc(meta.join(" · ")) + '</div>');
    }
    h.push('  <div><a class="rmd-btn rmd-btn-subtle rmd-btn-sm" href="' + esc(r.url) +
      '" target="_blank" rel="noopener">' + icon("search", 14) + '<span>Open on SCI-Bot</span></a></div>');
    h.push('</div>');
    return h.join("\n");
  }

  function render(container) {
    if (!container) return;
    var h = [];
    h.push('<div class="rmd-p2-screen" style="display:flex;flex-direction:column;gap:14px;">');
    h.push('  <div class="rmd-screen-header">');
    h.push('    <div>');
    h.push('      <h2 class="rmd-screen-title">Read any paper</h2>');
    h.push('      <p class="rmd-screen-subtitle">Search papers and research answers in all languages, powered by SCI-Bot.</p>');
    h.push('    </div>');
    h.push('    <span class="rmd-badge rmd-badge-pill">Admin only</span>');
    h.push('  </div>');

    if (!isAdmin()) {
      h.push('  <div class="rmd-banner rmd-banner-warn" role="alert"><strong>This section is for admin only.</strong></div>');
      h.push('  <div><button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="readpaper-back">Back to projects</button></div>');
      h.push('</div>');
      container.innerHTML = h.join("\n");
      bind(container);
      return;
    }

    h.push('  <form id="rmdReadPaperForm" class="rmd-card" style="display:flex;flex-direction:column;gap:12px;" novalidate>');
    h.push('    <div class="rmd-field">');
    h.push('      <label for="rmd_readpaper_q">Paper topic or question</label>');
    h.push('      <input type="text" id="rmd_readpaper_q" placeholder="e.g. SGLT2 inhibitors in heart failure" maxlength="300" value="' + esc(st.query) + '">');
    h.push('      <span class="rmd-field-hint">All languages. Tap a result to read it on SCI-Bot.</span>');
    h.push('    </div>');
    h.push('    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">');
    h.push('      <button type="submit" class="rmd-btn rmd-btn-primary" data-rmd="readpaper-search"' +
      (st.busy ? ' disabled' : '') + '>' + icon("search", 16) + '<span>' +
      (st.busy && st.mode === "search" ? "Searching..." : "Search papers") + '</span></button>');
    h.push('      <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="readpaper-back">Back</button>');
    h.push('    </div>');
    h.push('    <div style="border-top:1px solid var(--rmd-line);padding-top:12px;display:flex;flex-direction:column;gap:8px;">');
    h.push('      <div style="font:600 13.5px var(--rmd-f);color:var(--rmd-ink);">Or browse a topic</div>');
    h.push('      <div style="display:flex;gap:8px;flex-wrap:wrap;">');
    for (var i = 0; i < TOPICS.length; i++) {
      var active = st.mode === "browse" && st.topic === TOPICS[i][0];
      h.push('        <button type="button" class="rmd-btn ' + (active ? 'rmd-btn-primary' : 'rmd-btn-subtle') +
        ' rmd-btn-sm" data-rmd-topic="' + esc(TOPICS[i][0]) + '"' + (st.busy ? ' disabled' : '') + '>' +
        esc(TOPICS[i][1]) + '</button>');
    }
    h.push('      </div>');
    h.push('    </div>');
    h.push('  </form>');

    if (st.busy) {
      h.push('  <div class="rmd-card" style="text-align:center;padding:20px;"><span class="rmd-muted">' +
        (st.mode === "browse" ? "Loading papers..." : "Searching papers...") + '</span></div>');
    } else if (st.error) {
      var msg = st.error.message || "Check your connection and try again.";
      h.push('  <div class="rmd-banner rmd-banner-error" role="alert"><strong>' + esc(msg) + '</strong>' +
        '<button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd="readpaper-retry">Retry</button></div>');
    } else if (st.results && !st.results.length) {
      h.push('  <div class="rmd-empty-state"><p style="margin:0;">No papers matched. Try different words, or browse a topic above.</p></div>');
    } else if (st.results && st.results.length) {
      h.push('  <div style="display:flex;flex-direction:column;gap:10px;">');
      for (var j = 0; j < st.results.length; j++) h.push(resultCard(st.results[j]));
      h.push('  </div>');
      if (st.mode === "browse" && st.hasMore) {
        h.push('  <div style="text-align:center;"><button type="button" class="rmd-btn rmd-btn-subtle" data-rmd="readpaper-more">Load more papers</button></div>');
      }
    }
    h.push('</div>');
    container.innerHTML = h.join("\n");
    bind(container);
  }

  function callApi(container, payload, append) {
    st.busy = true;
    st.error = null;
    render(container);
    SMD.api.request("POST", "/read-any-paper", payload).then(function (res) {
      st.busy = false;
      var rows = res && Array.isArray(res.results) ? res.results : [];
      st.results = append && st.results ? st.results.concat(rows) : rows;
      if (st.mode === "browse") {
        st.offset = res && typeof res.nextOffset === "number" ? res.nextOffset : st.offset + rows.length;
        st.hasMore = rows.length >= 32;
      }
      render(container);
    }).catch(function (err) {
      st.busy = false;
      var m = err && err.message ? String(err.message) : "";
      if (!m || /HTTP|status|code|fetch|network|TypeError/i.test(m)) {
        m = "Check your connection and try again.";
      }
      st.error = { message: m };
      render(container);
    });
  }

  function runSearch(container) {
    var input = container.querySelector("#rmd_readpaper_q");
    st.query = input ? String(input.value || "").trim() : st.query;
    if (st.query.length < 2) {
      st.error = { message: "Type at least a few letters of a paper topic." };
      st.results = null;
      render(container);
      var again = container.querySelector("#rmd_readpaper_q");
      if (again && again.focus) try { again.focus(); } catch (e) {}
      return;
    }
    st.mode = "search";
    st.topic = "";
    callApi(container, { action: "search", query: st.query }, false);
  }

  function runBrowse(container, topic, append) {
    st.mode = "browse";
    st.topic = topic;
    if (!append) { st.offset = 0; st.results = null; }
    callApi(container, { action: "browse", topic: topic, offset: st.offset }, append);
  }

  function bind(container) {
    var form = container.querySelector("#rmdReadPaperForm");
    if (form) {
      form.addEventListener("submit", function (e) { e.preventDefault(); runSearch(container); });
    }
    var backs = container.querySelectorAll('[data-rmd="readpaper-back"]');
    for (var i = 0; i < backs.length; i++) {
      backs[i].addEventListener("click", function () {
        if (SMD.navigate) SMD.navigate("projects", {});
      });
    }
    var retry = container.querySelector('[data-rmd="readpaper-retry"]');
    if (retry) {
      retry.addEventListener("click", function () {
        if (st.mode === "browse" && st.topic) runBrowse(container, st.topic, false);
        else runSearch(container);
      });
    }
    var more = container.querySelector('[data-rmd="readpaper-more"]');
    if (more) {
      more.addEventListener("click", function () { runBrowse(container, st.topic, true); });
    }
    var chips = container.querySelectorAll("[data-rmd-topic]");
    for (var j = 0; j < chips.length; j++) {
      chips[j].addEventListener("click", function () {
        runBrowse(container, this.getAttribute("data-rmd-topic"), false);
      });
    }
  }

  SMD.screens.readpaper = { render: render };
})(typeof window !== "undefined" ? window : globalThis);
